from django.utils.translation import gettext as translate_message
from common.operator_access import operator_scoped, remember_operator_record
from common.permissions import OrganizationRolePermission
from rest_framework import viewsets, status, serializers
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.decorators import action
from django.db import IntegrityError, transaction
from django.db.models import Count, Prefetch, Q, Sum
from django.utils import timezone
import datetime
import hashlib
import json
import uuid
from django.shortcuts import get_object_or_404
from .models import AnimalBatch, Animal, Mating, Pregnancy, Birth, Litter, WeightRecord, VaccinationRecord, HealthRecord, FeedingRecord, HistoricoEvento, HeatRecord, LitterMedication, AcknowledgedOperationalAlert
from .selectors import with_batch_birth_date
from .serializers import (
    AnimalBatchSerializer, AnimalSerializer, MatingSerializer,
    PregnancySerializer, BirthSerializer, LitterSerializer,
    IncubationSerializer,
    HealthRecordSerializer, HeatRecordSerializer, LitterMedicationSerializer
)
from rest_framework.views import APIView
from decimal import Decimal

# ─── Helpers ──────────────────────────────────────────────────────────────────

from .operational_alerts import (_operational_alert_key, _event_alert_metadata, _heat_prediction_alerts,
    _scheduled_reproductive_alerts, _scheduled_birth_vaccine_alerts, _piglet_iron_alerts, _expected_birth_alerts)


@transaction.atomic
def _dar_baixa_vacina(vaccine_item, user, dosagem_ml=None,
                       observacao: str = "", destino: str = "Pecuária", farm=None) -> tuple:
    """Dá baixa da quantidade aplicada, convertida para a unidade do estoque.
    
    Returns:
        tuple: (quantidade baixada, custo_total calculado em Decimal)
    """
    from apps.inventory.choices import TipoMovimentacao
    from apps.inventory.services import registrar_movimentacao
    from .services import vaccination_inventory_quantity

    quantidade = vaccination_inventory_quantity(vaccine_item, dosagem_ml)
    lotes = list(vaccine_item.lotes.select_for_update().filter(
        ativo=True, quantidade_atual__gt=0
    ).order_by("data_validade", "data_entrada", "id"))
    disponivel = sum((lote.quantidade_atual for lote in lotes), Decimal("0"))
    if disponivel < quantidade:
        raise serializers.ValidationError({
            "dosage_ml": (
                f"Estoque insuficiente para esta aplicação. Disponível: "
                f"{disponivel} {vaccine_item.unidade_medida}."
            )
        })

    restante = quantidade
    custo_total = Decimal("0")
    for lote in lotes:
        if restante <= 0:
            break
        retirada = min(restante, lote.quantidade_atual)
        custo_unitario = lote.custo_unitario or Decimal("0")
        custo_total += retirada * custo_unitario
        registrar_movimentacao(
            item=vaccine_item,
            lote=lote,
            tipo=TipoMovimentacao.CONSUMO,
            quantidade=retirada,
            responsavel=user,
            destino=destino, farm=farm,
            observacao=observacao or "Consumo por vacinação",
        )
        restante -= retirada
    return quantidade, custo_total


def _dar_baixa_aplicacao_coletiva(item, quantidade, user, observacao, destino="Maternidade", farm=None):
    """Consume an exact inventory quantity from active lots using FEFO."""
    from apps.inventory.choices import TipoMovimentacao
    from apps.inventory.services import registrar_movimentacao

    lotes = list(item.lotes.select_for_update().filter(
        ativo=True, quantidade_atual__gt=0
    ).order_by("data_validade", "data_entrada", "id"))
    disponivel = sum((lote.quantidade_atual for lote in lotes), Decimal("0"))
    if disponivel < quantidade:
        raise serializers.ValidationError({
            "dose_per_animal": (
                f"Estoque insuficiente. Necessário: {quantidade} {item.unidade_medida}; "
                f"disponível: {disponivel} {item.unidade_medida}."
            )
        })

    restante = quantidade
    custo_total = Decimal("0")
    for lote in lotes:
        if restante <= 0:
            break
        retirada = min(restante, lote.quantidade_atual)
        custo_total += retirada * (lote.custo_unitario or Decimal("0"))
        registrar_movimentacao(
            item=item, lote=lote, tipo=TipoMovimentacao.CONSUMO,
            quantidade=retirada, responsavel=user, destino=destino, farm=farm,
            observacao=observacao,
        )
        restante -= retirada
    return quantidade, custo_total

# ─── Phase Dashboard Views ────────────────────────────────────────────────────

@operator_scoped
class BasePhaseView(APIView):
    """Shared helper for phase endpoints — provides org filter + pagination."""

    def get_org_filter(self, request):
        user = request.user
        if not (user.is_authenticated and hasattr(user, 'organization') and user.organization):
            return None
        return {'farm__organization': user.organization}

    def get_species_filter(self, request):
        species = request.query_params.get('species', 'suinos')
        org_f = self.get_org_filter(request)
        if org_f is None:
            return None, None
        return {**org_f, 'species__code': species}, species

    def get_page_spec(self, request):
        page = request.query_params.get('page', 1)
        page_size = request.query_params.get('page_size', 50)
        try:
            page = int(page)
            page_size = int(page_size)
        except (ValueError, TypeError):
            page = 1
            page_size = 50
        page = max(page, 1)
        page_size = min(max(page_size, 1), 100)
        return page, page_size

    def paginate_queryset(self, request, qs):
        page, page_size = self.get_page_spec(request)
        start = (page - 1) * page_size
        end = start + page_size
        return qs[start:end], qs.count()

    def mobile_pagination(self, request, count):
        if request.query_params.get('view') != 'mobile':
            return {}
        page, page_size = self.get_page_spec(request)
        return {
            "count": count,
            "page": page,
            "page_size": page_size,
            "next": page * page_size < count,
            "previous": page > 1,
        }


@operator_scoped
class SwinePhaseMobileDetailView(BasePhaseView):
    """Read-only operational detail for a row previously returned by a swine phase."""

    batch_phases = {"creche", "crescimento", "engorda"}
    animal_phases = {"marras", "matrizes"}

    def get(self, request, phase, pk):
        if request.query_params.get("view") != "mobile":
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        if phase not in {*self.batch_phases, *self.animal_phases, "gestacao", "maternidade"}:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        organization = getattr(request.user, "organization", None)
        if organization is None:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        target = None
        target_kind = None
        if phase in self.batch_phases:
            target = get_object_or_404(
                AnimalBatch.objects.select_related("farm"),
                pk=pk, farm__organization=organization, species__code="suinos", status="active", phase=phase,
            )
            target_kind = "batch"
        elif phase == "gestacao":
            target = get_object_or_404(
                Pregnancy.objects.select_related("female__farm"),
                pk=pk, female__farm__organization=organization, female__species__code="suinos", status=Pregnancy.Status.ONGOING,
            )
            target_kind = "pregnancy"
        elif phase == "maternidade":
            target = get_object_or_404(
                Birth.objects.select_related("female__farm", "litter").filter(maternity_open()),
                pk=pk, female__farm__organization=organization, female__species__code="suinos",
            )
            target_kind = "birth"
        else:
            category = "Marrã" if phase == "marras" else "Matriz"
            target = get_object_or_404(
                Animal.objects.select_related("farm"),
                pk=pk, farm__organization=organization, species__code="suinos", category=category, status="active",
            )
            target_kind = "animal"

        if target_kind == "batch":
            farm, label, events = target.farm, target.batch_code, target.historicos.all()
            dates = {"birth": target.birth_date, "entry": target.entry_date, "phase_start": target.entry_date, "forecast": None}
            state = target.status
        elif target_kind == "pregnancy":
            animal, farm = target.female, target.female.farm
            label, events = animal.identifier, animal.historicos.all()
            dates = {"birth": animal.birth_date, "entry": animal.entry_date, "phase_start": target.start_date, "forecast": target.expected_birth_date}
            state = animal.reproductive_status
        elif target_kind == "birth":
            animal, farm = target.female, target.female.farm
            label, events = animal.identifier, animal.historicos.all()
            dates = {"birth": animal.birth_date, "entry": animal.entry_date, "phase_start": target.birth_date, "forecast": target.birth_date + datetime.timedelta(days=target.expected_weaning_days)}
            state = animal.reproductive_status
        else:
            farm, label, events = target.farm, target.identifier, target.historicos.all()
            dates = {"birth": target.birth_date, "entry": target.entry_date, "phase_start": target.entry_date, "forecast": None}
            state = target.reproductive_status
        return Response({
            "id": str(target.pk), "phase": phase, "kind": target_kind, "identifier": label,
            "farm": {"id": str(farm.pk), "name": farm.name}, "status": state,
            "dates": {key: value.isoformat() if value else None for key, value in dates.items()},
            "events": [{"type": event.tipo_evento, "date": event.data_evento.isoformat(), "title": event.tipo_evento, "subtitle": event.descricao} for event in events.order_by("-data_evento", "-id")[:5]],
        })


class MarrasView(BasePhaseView):
    def get(self, request):
        filters, species = self.get_species_filter(request)
        if filters is None:
            return Response({"error": "Unauthorized"}, status=401)

        category = 'Marrã' if species == 'suinos' else 'Novilha'
        qs = Animal.objects.filter(**filters, gender='F', category=category).filter(
            reproductive_status__in=['vazia', 'em_preparo', 'pronta', 'aguardando_cobertura']
        )
        if request.query_params.get('view') == 'mobile':
            qs = qs.order_by('identifier', 'id')
        total = qs.count()
        prontas = qs.filter(reproductive_status__in=['pronta', 'aguardando_cobertura']).count()
        em_preparo = qs.filter(reproductive_status='em_preparo').count()
        disponiveis = qs.filter(reproductive_status='vazia').count()

        alerts = _heat_prediction_alerts(request.user.organization, species)
        if prontas > 0:
            alerts.append({"type": "info", "icon": "🎯", "text": f"{prontas} marrã{'s' if prontas > 1 else ''} pronta{'s' if prontas > 1 else ''} para cobertura.", "time": "Hoje"})

        ai_suggestions = []
        if prontas > 0:
            ai_suggestions.append({"text": f"{prontas} marrã{'s' if prontas > 1 else ''} em condições ideais para primeira cobertura."})

        animals, _ = self.paginate_queryset(request, qs)
        rows = []
        for a in animals:
            idade = (timezone.now().date() - a.birth_date).days if a.birth_date else None
            # Buscar dados de cio
            heats = list(a.heat_records.order_by('heat_number'))
            heat_map = {h.heat_number: h for h in heats}
            cio1 = heat_map.get(1)
            cio2 = heat_map.get(2)
            cio3 = heat_map.get(3)
            rows.append({
                "id": a.id,
                "identifier": a.identifier,
                "idade": idade,
                "peso": float(a.current_weight_kg) if a.current_weight_kg else None,
                "entrada": a.entry_date.isoformat() if a.entry_date else None,
                "status": a.reproductive_status,
                "cio1_data": cio1.heat_date.isoformat() if cio1 else None,
                "cio1_previsto": cio1.is_predicted if cio1 else None,
                "cio2_data": cio2.heat_date.isoformat() if cio2 else None,
                "cio2_previsto": cio2.is_predicted if cio2 else None,
                "cio3_data": cio3.heat_date.isoformat() if cio3 else None,
                "cio3_previsto": cio3.is_predicted if cio3 else None,
                "previsao_cobertura": cio3.heat_date.isoformat() if cio3 else None,
                **({"previsao_estimada": bool(cio3 and cio3.is_predicted)} if request.query_params.get('view') == 'mobile' else {}),
            })

        return Response({
            "kpis": {
                "total": total,
                "disponiveis": disponiveis,
                "em_preparo": em_preparo,
                "prontas": prontas,
            },
            "rows": rows,
            "alerts": alerts,
            "aiSuggestions": ai_suggestions,
            **self.mobile_pagination(request, total),
        })


class MatrizesView(BasePhaseView):
    def get(self, request):
        filters, species = self.get_species_filter(request)
        if filters is None:
            return Response({"error": "Unauthorized"}, status=401)

        category = 'Matriz' if species == 'suinos' else 'Vaca'
        qs = Animal.objects.filter(**filters, gender='F', category=category).filter(
            reproductive_status__in=['vazia', 'em_preparo', 'pronta', 'coberta', 'gestante', 'lactante', 'descanso', 'aguardando_cobertura']
        )
        total = qs.count()
        vazias = qs.filter(reproductive_status__in=['vazia', 'aguardando_cobertura']).count()
        cobertas = qs.filter(reproductive_status='coberta').count()
        lactantes = qs.filter(reproductive_status='lactante').count()
        gestantes = qs.filter(reproductive_status='gestante').count()

        alerts = []
        if vazias > 5:
            alerts.append({"type": "danger", "icon": "⚠️", "text": f"{vazias} matrizes vazias — acima do ideal.", "time": "Hoje"})
        if cobertas > 0:
            alerts.append({"type": "info", "icon": "ℹ️", "text": f"{cobertas} matrizes cobertas aguardando diagnóstico.", "time": "Hoje"})

        ai_suggestions = []
        if vazias > 5:
            ai_suggestions.append({"text": f"Há {vazias} matrizes vazias. Revise o manejo reprodutivo."})

        # Filtrar a tabela para exibir apenas matrizes que precisam de manejo reprodutivo
        qs_table = qs.filter(reproductive_status__in=['vazia', 'aguardando_cobertura', 'em_preparo', 'pronta', 'descanso', 'coberta'])
        if request.query_params.get('view') == 'mobile':
            qs_table = qs_table.order_by('identifier', 'id')
        
        qs_paged, rows_count = self.paginate_queryset(request, qs_table)
        rows = []
        for a in qs_paged:
            ultima_cob = a.matings_as_female.order_by('-mating_date').first()
            dias_abertos = (timezone.now().date() - ultima_cob.mating_date).days if ultima_cob and ultima_cob.mating_date else None
            rows.append({
                "id": a.id,
                "identifier": a.identifier,
                "op": (a.births.count() if hasattr(a, 'births') else 0) + 1,
                "dias_abertos": dias_abertos,
                "ultima_cobertura": ultima_cob.mating_date.isoformat() if ultima_cob and ultima_cob.mating_date else "—",
                "status": a.reproductive_status,
            })

        return Response({
            "kpis": {"total": total, "vazias": vazias, "cobertas": cobertas, "lactantes": lactantes, "gestantes": gestantes},
            "rows": rows,
            "alerts": alerts,
            "aiSuggestions": ai_suggestions,
            **self.mobile_pagination(request, rows_count),
        })


class GestacoesView(BasePhaseView):
    def get(self, request):
        filters, species = self.get_species_filter(request)
        if filters is None:
            return Response({"error": "Unauthorized"}, status=401)

        # 1. Gestantes confirmadas (Pregnancy ongoing)
        pregnancies = Pregnancy.objects.filter(
            female__farm__organization=request.user.organization,
            female__species__code=species,
            status=Pregnancy.Status.ONGOING,
            birth__isnull=True,
        ).select_related('female', 'mating')

        # 2. Cobertas aguardando diagnóstico (Animal status 'coberta')
        cobertas = Animal.objects.filter(
            **filters,
            reproductive_status='coberta'
        ).prefetch_related('matings_as_female')

        now = timezone.now().date()
        rows = []

        # Process Cobertas
        for a in cobertas:
            ultima_cob = a.matings_as_female.order_by('-mating_date').first()
            if ultima_cob:
                dias_desde_cob = (now - ultima_cob.mating_date).days
                dias_faltantes = max(0, 21 - dias_desde_cob)
                rows.append({
                    "id": f"cob_{a.id}",
                    "animal_id": a.id,
                    "identifier": a.identifier,
                    "cobertura": ultima_cob.mating_date.isoformat(),
                    "dias": dias_desde_cob,
                    "previsao": (ultima_cob.mating_date + datetime.timedelta(days=21)).isoformat(),
                    "dias_faltantes": f"{dias_faltantes} dias" if dias_faltantes > 0 else "Pronto!",
                    "status": "Confirmar Prenhez",
                    **({"previsao_estimada": True} if request.query_params.get('view') == 'mobile' else {}),
                })

        # Process Gestantes
        for p in pregnancies:
            dias_gestacao = (now - p.start_date).days if p.start_date else 0
            dias_para_parto = (p.expected_birth_date - now).days if p.expected_birth_date else None
            
            rows.append({
                "id": p.id,
                "animal_id": p.female.id,
                "identifier": p.female.identifier,
                "cobertura": p.mating.mating_date.isoformat() if p.mating and p.mating.mating_date else None,
                "dias": dias_gestacao,
                "previsao": p.expected_birth_date.isoformat() if p.expected_birth_date else None,
                "dias_faltantes": f"{dias_para_parto}d p/ Parto" if dias_para_parto is not None and dias_para_parto >= 0 else "Parto Hoje!",
                "status": "Parto próximo" if (p.expected_birth_date and (p.expected_birth_date - now).days <= 7) else "Gestante",
                **({"previsao_estimada": bool(p.expected_birth_date)} if request.query_params.get('view') == 'mobile' else {}),
            })

        # Totals
        total = len(rows)
        aguardando_dg = len([r for r in rows if r['status'] == "Confirmar Prenhez"])
        confirmar_hoje = len([r for r in rows if r['status'] == "Confirmar Prenhez" and r['dias_faltantes'] == "Pronto!"])
        parto_proximo = len([r for r in rows if r['status'] == "Parto próximo"])

        alerts = _scheduled_reproductive_alerts(
            request.user.organization, species, include_birth_vaccines=False
        )
        alerts.extend(_expected_birth_alerts(request.user.organization, species))
        if request.query_params.get('view') == 'mobile':
            rows.sort(key=lambda row: (row['previsao'] or '9999-12-31', row['identifier'] or ''))
            page, page_size = self.get_page_spec(request)
            start = (page - 1) * page_size
            rows = rows[start:start + page_size]

        return Response({
            "kpis": {
                "total": total,
                "aguardando_dg": aguardando_dg,
                "confirmadas": total - aguardando_dg,
                "parto_proximo": parto_proximo
            },
            "rows": rows,
            "alerts": alerts,
            "aiSuggestions": [{"text": f"Há {confirmar_hoje} animais prontos para diagnóstico de prenhez."}] if confirmar_hoje > 0 else [],
            **self.mobile_pagination(request, total),
        })


def maternity_open():
    return Q(litter__weaning_date__isnull=True) | Q(
        female__species__code="suinos", batch__phase=AnimalBatch.Phase.GESTACAO_MATERNIDADE,
        batch__status=AnimalBatch.Status.ACTIVE, batch__quantity__gt=0,
    )


class MaternidadeView(BasePhaseView):
    def get(self, request):
        filters, species = self.get_species_filter(request)
        if filters is None:
            return Response({"error": "Unauthorized"}, status=401)

        base_qs = Birth.objects.filter(
            female__farm__organization=request.user.organization,
            female__species__code=species
        ).select_related('female', 'litter', 'batch').order_by('-birth_date')

        # Considerar em lactação: todos os partos que não possuem desmame concluído
        lactating_qs = base_qs.filter(maternity_open())

        now = timezone.now().date()
        start_of_month = now.replace(day=1)

        em_lactacao = lactating_qs.count()

        nascidos_mes_qs = base_qs.filter(birth_date__gte=start_of_month)
        total_nascidos_mes = sum(b.total_born for b in nascidos_mes_qs)

        desmamados_mes_qs = base_qs.filter(
            litter__weaning_date__gte=start_of_month,
            litter__weaning_date__isnull=False
        )
        total_desmamados = sum(b.litter.weaned_quantity or 0 for b in desmamados_mes_qs)

        total_born_lactating = sum(b.total_born for b in lactating_qs)
        total_dead_birth = sum(b.stillborn + b.mummified + b.mortality for b in lactating_qs)
        mortalidade_pct = round((total_dead_birth / total_born_lactating * 100), 1) if total_born_lactating else 0

        alerts = _scheduled_birth_vaccine_alerts(request.user.organization, species)
        alerts.extend(_piglet_iron_alerts(request.user.organization, species))
        pendentes_desmame = sum(
            1
            for birth in lactating_qs
            if birth.birth_date + datetime.timedelta(days=birth.expected_weaning_days) <= now
        )
        if pendentes_desmame > 0:
            alerts.append({"type": "warning", "icon": "🔄", "text": f"{pendentes_desmame} leitegada{'s' if pendentes_desmame > 1 else ''} pronta{'s' if pendentes_desmame > 1 else ''} para desmame.", "time": "Hoje"})

        alta_mortalidade = [b for b in lactating_qs if b.total_born > 0 and (b.stillborn + b.mummified) / b.total_born > 0.15]
        if alta_mortalidade:
            alerts.append({"type": "error", "icon": "⚠️", "text": f"{len(alta_mortalidade)} leitegada{'s' if len(alta_mortalidade) > 1 else ''} com mortalidade ao nascer > 15%.", "time": "Hoje"})

        ai_suggestions = []
        if pendentes_desmame > 0:
            ai_suggestions.append({"text": f"{pendentes_desmame} leitegada{'s' if pendentes_desmame > 1 else ''} na data prevista de desmame — considerar avanço para a creche."})
        if mortalidade_pct > 10:
            ai_suggestions.append({"text": f"Mortalidade ao nascer de {mortalidade_pct}% — revisar manejo de matrizes no parto."})

        paged, _ = self.paginate_queryset(request, lactating_qs)
        rows = []
        for b in paged:
            idade = (now - b.birth_date).days if b.birth_date else None
            previsao_desmame = (
                b.birth_date + datetime.timedelta(days=b.expected_weaning_days)
            ).isoformat() if b.birth_date else None
            
            vivos_calculado = b.live_born - b.mortality
            vivos_atual = b.batch.quantity if species == "suinos" and b.batch_id else max(vivos_calculado, 0)
            status = "Pronto p/ Desmame" if idade is not None and idade >= b.expected_weaning_days else "Lactação"

            rows.append({
                "id": b.id,
                "animal_id": b.female.id,
                "identifier": b.female.identifier,
                "data_parto": b.birth_date.isoformat() if b.birth_date else None,
                "vivos": b.live_born,
                "obitos": b.stillborn + b.mortality,
                "mortalidade_pos": b.mortality,
                "mumificados": b.mummified,
                "idade": idade,
                "status": status,
                "previsao_desmame": previsao_desmame,
                "dias_para_desmame": b.expected_weaning_days,
                "vivos_atual": vivos_atual,
                **({"previsao_estimada": bool(previsao_desmame)} if request.query_params.get('view') == 'mobile' else {}),
            })

        return Response({
            "kpis": {
                "em_lactacao": em_lactacao,
                "nascidos_mes": total_nascidos_mes,
                "desmamados_mes": total_desmamados,
                "mortalidade": f"{mortalidade_pct}%",
                "media_nascidos": round(sum(b.live_born for b in nascidos_mes_qs) / nascidos_mes_qs.count(), 1) if nascidos_mes_qs.count() else 0,
            },
            "rows": rows,
            "alerts": alerts,
            "aiSuggestions": ai_suggestions,
            **self.mobile_pagination(request, em_lactacao),
        })


class CrecheView(BasePhaseView):
    def get(self, request):
        filters, species = self.get_species_filter(request)
        if filters is None:
            return Response({"error": "Unauthorized"}, status=401)

        # A leitegada da maternidade é um lote técnico para alimentação. Ela só
        # entra na creche depois que o desmame muda sua fase para ``creche``.
        qs = with_batch_birth_date(AnimalBatch.objects.filter(**filters, status='active', phase='creche'))
        if request.query_params.get('view') == 'mobile':
            qs = qs.order_by('batch_code', 'id')
        total = qs.count()
        today = timezone.localdate()
        prontos = qs.filter(resolved_birth_date__lte=today - datetime.timedelta(days=70))
        total_animais = sum(b.quantity for b in qs)
        pesos = [float(b.avg_weight_kg) for b in qs if b.avg_weight_kg]
        peso_medio = round(sum(pesos) / len(pesos), 1) if pesos else None

        growth_dates = {
            batch.id: batch.resolved_birth_date + datetime.timedelta(days=70)
            for batch in qs if batch.resolved_birth_date
        }

        alerts = []
        if prontos.exists():
            alerts.append({"type": "info", "icon": "ℹ️", "text": f"{prontos.count()} lote{'s' if prontos.count() > 1 else ''} pronto{'s' if prontos.count() > 1 else ''} para transferência ao crescimento.", "time": "Hoje"})
        for batch in qs:
            due_date = growth_dates.get(batch.id)
            if not due_date:
                continue
            days = (due_date - today).days
            formatted_date = due_date.strftime('%d/%m/%Y')
            if days < 0:
                alert_type = "danger"
                time_label = f"Há {abs(days)} dia{'s' if abs(days) != 1 else ''}"
                text = f"Transferência do lote {batch.batch_code} para crescimento está atrasada desde {formatted_date}."
            elif days == 0:
                alert_type = "warning"
                time_label = "Hoje"
                text = f"Transferir o lote {batch.batch_code} para crescimento hoje."
            else:
                alert_type = "info"
                time_label = f"Em {days} dia{'s' if days != 1 else ''}"
                text = f"Transferir o lote {batch.batch_code} para crescimento em {formatted_date}."
            alerts.append({
                "type": alert_type,
                "icon": "🔄",
                "text": text,
                "time": time_label,
                "alert_key": _operational_alert_key(
                    species, "nursery-to-growth", text, str(batch.id)
                ),
            })

        ai_suggestions = []
        if peso_medio and peso_medio >= 15:
            ai_suggestions.append({"text": "Lotes com peso médio acima de 15kg — aptos para crescimento."})

        paged, _ = self.paginate_queryset(request, qs)
        rows = []
        for b in paged:
            rows.append({
                "id": b.id,
                "lote": b.batch_code,
                "entrada": b.entry_date.isoformat() if b.entry_date else None,
                "qtd": b.quantity,
                "peso": f"{float(b.avg_weight_kg):.0f} kg" if b.avg_weight_kg else "—",
                "prev_crescimento": growth_dates[b.id].isoformat() if b.id in growth_dates else None,
                "idade": max(0, (today - b.resolved_birth_date).days) if b.resolved_birth_date else None,
                "status": "ready_for_growth" if b.id in growth_dates and growth_dates[b.id] <= today else b.status,
                **({"previsao_estimada": b.id in growth_dates} if request.query_params.get('view') == 'mobile' else {}),
            })

        return Response({
            "kpis": {"total": total, "animais_alojados": total_animais, "peso_medio": f"{peso_medio} kg" if peso_medio else "—"},
            "rows": rows,
            "alerts": alerts,
            "aiSuggestions": ai_suggestions,
            **self.mobile_pagination(request, total),
        })


class CrescimentoView(BasePhaseView):
    def get(self, request):
        filters, species = self.get_species_filter(request)
        if filters is None:
            return Response({"error": "Unauthorized"}, status=401)

        qs = with_batch_birth_date(AnimalBatch.objects.filter(**filters, phase='crescimento', status='active'))
        if request.query_params.get('view') == 'mobile':
            qs = qs.order_by('batch_code', 'id')
        total = qs.count()
        total_animais = sum(b.quantity for b in qs)
        now = timezone.localdate()

        pesos = []
        ganhos = []
        proximos_engorda = 0
        for b in qs:
            if b.avg_weight_kg:
                w = float(b.avg_weight_kg)
                pesos.append(w)
                if b.entry_date:
                    dias = (now - b.entry_date).days
                    if dias > 0:
                        ganhos.append(w / dias)
                if w >= 60:
                    proximos_engorda += 1

        peso_medio = round(sum(pesos) / len(pesos), 1) if pesos else None
        gpd_medio = round(sum(ganhos) / len(ganhos), 2) if ganhos else None

        alerts = []
        if proximos_engorda > 0:
            alerts.append({"type": "info", "icon": "📈", "text": f"{proximos_engorda} lote{'s' if proximos_engorda > 1 else ''} com peso ≥60kg — apto{'s' if proximos_engorda > 1 else ''} para transferência à engorda.", "time": "Hoje"})

        ai_suggestions = []
        if gpd_medio and gpd_medio < 0.7:
            ai_suggestions.append({"text": f"GPD médio de {gpd_medio}kg/dia abaixo do ideal (0.7-0.9kg). Revira a dieta ou qualidade da ração."})
        if peso_medio and peso_medio < 30:
            ai_suggestions.append({"text": "Peso médio baixo no crescimento — verifique manejo e sanidade dos lotes."})

        paged, _ = self.paginate_queryset(request, qs)
        rows = []
        for b in paged:
            dias = (now - b.entry_date).days if b.entry_date else None
            peso = float(b.avg_weight_kg) if b.avg_weight_kg else None
            gpd = round(peso / dias, 2) if peso and dias and dias > 0 else None
            dias_restantes = max(0, round((60 - peso) / (gpd or 0.7))) if peso is not None else None

            rows.append({
                "id": b.id,
                "lote": b.batch_code,
                "entrada": b.entry_date.isoformat() if b.entry_date else None,
                "dias": dias,
                "qtd": b.quantity,
                "peso": peso,
                "gpd": gpd,
                "idade": max(0, (now - b.resolved_birth_date).days) if b.resolved_birth_date else None,
                "previsao": (now + datetime.timedelta(days=dias_restantes)).isoformat() if dias_restantes is not None else None,
                "status": "Pronto p/ engorda" if peso and peso >= 60 else "Em crescimento",
                **({"previsao_estimada": dias_restantes is not None} if request.query_params.get('view') == 'mobile' else {}),
            })

        return Response({
            "kpis": {
                "total": total,
                "animais_alojados": total_animais,
                "peso_medio": peso_medio,
                "gpd_medio": gpd_medio,
                "proximos_engorda": proximos_engorda,
            },
            "rows": rows,
            "alerts": alerts,
            "aiSuggestions": ai_suggestions,
            **self.mobile_pagination(request, total),
        })


class EngordaView(BasePhaseView):
    def get(self, request):
        filters, species = self.get_species_filter(request)
        if filters is None:
            return Response({"error": "Unauthorized"}, status=401)

        TARGET_WEIGHT = 110
        qs = with_batch_birth_date(AnimalBatch.objects.filter(**filters, phase='engorda', status='active'))
        if request.query_params.get('view') == 'mobile':
            qs = qs.order_by('batch_code', 'id')
        total = qs.count()
        total_animais = sum(b.quantity for b in qs)
        now = timezone.localdate()

        pesos = []
        ganhos = []
        prontos = 0
        valor_estimado = 0
        for b in qs:
            if b.avg_weight_kg:
                w = float(b.avg_weight_kg)
                pesos.append(w)
                if b.entry_date:
                    dias = (now - b.entry_date).days
                    if dias > 0:
                        ganhos.append(w / dias)
                if w >= TARGET_WEIGHT:
                    prontos += 1
                    if b.quantity and b.sale_value:
                        valor_estimado += float(b.sale_value) * b.quantity
                    elif b.quantity:
                        valor_estimado += w * b.quantity * 8

        peso_medio = round(sum(pesos) / len(pesos), 1) if pesos else None
        gpd_medio = round(sum(ganhos) / len(ganhos), 2) if ganhos else None

        alerts = []
        if prontos > 0:
            alerts.append({"type": "success", "icon": "💰", "text": f"{prontos} lote{'s' if prontos > 1 else ''} pronto{'s' if prontos > 1 else ''} para venda (≥{TARGET_WEIGHT}kg).", "time": "Hoje"})
        dias_sem_peso = [b for b in qs if not b.avg_weight_kg]
        if dias_sem_peso:
            alerts.append({"type": "warning", "icon": "⚠️", "text": f"{len(dias_sem_peso)} lote{'s' if len(dias_sem_peso) > 1 else ''} sem peso registrado.", "time": "Hoje"})

        ai_suggestions = []
        if peso_medio and peso_medio < 70:
            ai_suggestions.append({"text": f"Peso médio de {peso_medio}kg — lotes ainda em fase inicial de engorda."})
        if prontos > 0:
            ai_suggestions.append({"text": f"{prontos} lote{'s' if prontos > 1 else ''} no peso de abate. Programar venda."})
        if valor_estimado > 0:
            ai_suggestions.append({"text": f"Valor estimado de lotes prontos: R$ {valor_estimado:,.2f}."})

        paged, _ = self.paginate_queryset(request, qs)
        rows = []
        for b in paged:
            peso = float(b.avg_weight_kg) if b.avg_weight_kg else None
            dias = (now - b.entry_date).days if b.entry_date else None
            gpd = round(peso / dias, 2) if peso and dias and dias > 0 else None
            dias_restantes = max(0, round((TARGET_WEIGHT - peso) / (gpd or 0.85))) if peso is not None else None
            pronto = peso and peso >= TARGET_WEIGHT

            rows.append({
                "id": b.id,
                "lote": b.batch_code,
                "qtd": b.quantity,
                "dias": dias,
                "peso": peso,
                "gpd": gpd,
                "idade": max(0, (now - b.resolved_birth_date).days) if b.resolved_birth_date else None,
                "previsao": b.exit_date.isoformat() if b.exit_date else ((now + datetime.timedelta(days=dias_restantes)).isoformat() if dias_restantes is not None else None),
                "status": "Pronto para venda" if pronto else "Em engorda",
                **({"previsao_estimada": not b.exit_date and dias_restantes is not None} if request.query_params.get('view') == 'mobile' else {}),
            })

        return Response({
            "kpis": {
                "total": total,
                "animais_alojados": total_animais,
                "peso_medio": peso_medio,
                "gpd_medio": gpd_medio,
                "prontos": prontos,
                "valor_estimado": valor_estimado,
            },
            "rows": rows,
            "alerts": alerts,
            "aiSuggestions": ai_suggestions,
            **self.mobile_pagination(request, total),
        })


def build_reproductive_cycles(animal):
    """
    Retorna uma lista estruturada de ciclos reprodutivos para uma Matriz fêmea,
    seguindo a cadeia: Cobertura ➔ Gestação ➔ Parto ➔ Desmame.
    """
    cycles = []
    
    # Se não for fêmea, retorna vazio
    if animal.gender != 'F':
        return cycles
        
    # Ordena as coberturas cronologicamente
    matings = animal.matings_as_female.all()
    if 'matings_as_female' not in getattr(animal, '_prefetched_objects_cache', {}):
        matings = matings.order_by('mating_date')
    
    for idx, m in enumerate(matings):
        cycle = {
            "cycle_number": idx + 1,
            "mating_date": m.mating_date.isoformat() if m.mating_date else None,
            "mating_type": m.mating_type,
            "mating_type_display": m.get_mating_type_display(),
            "sire_identifier": m.sire.identifier if m.sire else None,
            "sire_name": (
                m.sire.batch.name
                if m.sire and m.sire.batch and m.sire.batch.name
                else (m.sire.identifier if m.sire else None)
            ),
            "sire_info": m.sire_info,
            "status": m.status,
            "status_display": m.get_status_display(),
            "expected_birth_date": m.expected_birth_date.isoformat() if m.expected_birth_date else None,
            # Campos de Gestação
            "gestation_days": None,
            "pregnancy_confirmed": False,
            "pregnancy_status": None,
            # Campos de Parto
            "birth_date": None,
            "birth_id": None,
            "total_born": None,
            "live_born": None,
            "stillborn": None,
            "mummified": None,
            "mortality": 0,
            "avg_birth_weight_kg": None,
            # Campos de Desmame (Litter)
            "weaning_date": None,
            "weaned_quantity": None,
            "avg_weaning_weight_kg": None,
            "lactation_days": None,
            "notes": m.notes,
            # Retorno
            "heat_return_date": None,
        }
        
        # Verificar se há gestação associada
        if hasattr(m, 'pregnancy'):
            p = m.pregnancy
            cycle["pregnancy_confirmed"] = p.status not in ('failed', Pregnancy.Status.LOST)
            cycle["pregnancy_status"] = p.status
            if p.expected_birth_date:
                cycle["expected_birth_date"] = p.expected_birth_date.isoformat()
                
            # Verificar se há parto associado à gestação
            if hasattr(p, 'birth'):
                b = p.birth
                cycle["birth_id"] = str(b.id)
                cycle["birth_date"] = b.birth_date.isoformat() if b.birth_date else None
                cycle["total_born"] = b.total_born
                cycle["live_born"] = b.live_born
                cycle["stillborn"] = b.stillborn
                cycle["mummified"] = b.mummified
                cycle["mortality"] = b.mortality
                cycle["avg_birth_weight_kg"] = float(b.avg_weight_kg) if b.avg_weight_kg else None
                
                if b.birth_date and m.mating_date:
                    cycle["gestation_days"] = (b.birth_date - m.mating_date).days
                
                # Verificar se há desmame (Litter) associado ao parto
                if hasattr(b, 'litter'):
                    l = b.litter
                    if l.weaning_date:
                        cycle["weaning_date"] = l.weaning_date.isoformat()
                        cycle["weaned_quantity"] = l.weaned_quantity
                        cycle["avg_weaning_weight_kg"] = float(l.avg_weaning_weight_kg) if l.avg_weaning_weight_kg else None
                        
                        if b.birth_date:
                            cycle["lactation_days"] = (l.weaning_date - b.birth_date).days
                        if l.next_mating_notice_date:
                            cycle["heat_return_date"] = l.next_mating_notice_date.isoformat()
                            
        # Se a gestação ou a cobertura falhou, pode haver um evento de perda gestacional ou retorno ao cio
        next_mating = matings[idx+1] if idx + 1 < len(matings) else None
        
        # Filtrar históricos no intervalo deste ciclo
        historicos_ciclo = animal.historicos.filter(data_evento__gte=m.mating_date)
        if next_mating:
            historicos_ciclo = historicos_ciclo.filter(data_evento__lt=next_mating.mating_date)
            
        # Procurar por Diagnóstico de Gestação negativo ou Perda/Aborto
        for h in historicos_ciclo:
            if h.tipo_evento == 'Diagnóstico de Gestação' and h.metadata and h.metadata.get('resultado') == 'negative':
                cycle["notes"] = h.descricao
                cycle["heat_return_date"] = h.data_evento.isoformat()
            elif h.tipo_evento == 'Perda Gestacional':
                cycle["notes"] = h.descricao
                cycle["heat_return_date"] = h.data_evento.isoformat()
                
        cycles.append(cycle)
        
    return cycles


def build_animal_history(animal):
    """Retorna lista de eventos ordenados para um Animal individual."""
    events = []

    # 1. Matings
    matings_qs = animal.matings_as_sire.all() if animal.gender == 'M' else animal.matings_as_female.all()
    for m in matings_qs:
        partner_label = f"Matriz: {m.female.identifier}" if animal.gender == 'M' else f"Reprodutor: {m.sire_info or (m.sire.identifier if m.sire else 'N/A')}"
        events.append({
            "type": "mating",
            "date": m.mating_date.isoformat() if m.mating_date else None,
            "title": f"Cobertura / Inseminação ({m.get_mating_type_display()})",
            "subtitle": partner_label,
            "status": m.get_status_display(),
            "details": {
                "id": str(m.id),
                "mating_type": m.mating_type,
                "sire_identifier": m.sire.identifier if m.sire else None,
                "sire_info": m.sire_info,
                "female_identifier": m.female.identifier,
                "expected_birth_date": m.expected_birth_date.isoformat() if m.expected_birth_date else None,
                "status": m.status,
                "notes": m.notes,
            }
        })

    # 2. Pregnancies
    for p in animal.pregnancies.all():
        events.append({
            "type": "pregnancy",
            "date": p.start_date.isoformat() if p.start_date else None,
            "title": "Gestação Confirmada",
            "subtitle": f"Previsão de parto: {p.expected_birth_date}",
            "status": p.get_status_display(),
            "details": {
                "id": str(p.id),
                "start_date": p.start_date.isoformat() if p.start_date else None,
                "expected_birth_date": p.expected_birth_date.isoformat() if p.expected_birth_date else None,
                "status": p.status,
                "notes": p.notes,
            }
        })

    # 3. Births
    for b in animal.births.all():
        litter_info = None
        if hasattr(b, 'litter'):
            litter_info = {
                "id": str(b.litter.id),
                "weaning_date": b.litter.weaning_date.isoformat() if b.litter.weaning_date else None,
                "weaned_quantity": b.litter.weaned_quantity,
                "avg_weaning_weight_kg": float(b.litter.avg_weaning_weight_kg) if b.litter.avg_weaning_weight_kg else None,
                "notes": b.litter.notes,
            }
        events.append({
            "type": "birth",
            "date": b.birth_date.isoformat() if b.birth_date else None,
            "title": "Parto Realizado",
            "subtitle": f"Nascidos: {b.total_born} (Vivos: {b.live_born})",
            "status": "Concluído",
            "details": {
                "id": str(b.id),
                "birth_date": b.birth_date.isoformat() if b.birth_date else None,
                "birth_order": b.birth_order,
                "live_born": b.live_born,
                "stillborn": b.stillborn,
                "mummified": b.mummified,
                "total_born": b.total_born,
                "mortality": b.mortality,
                "avg_weight_kg": float(b.avg_weight_kg) if b.avg_weight_kg else None,
                "expected_weaning_days": b.expected_weaning_days,
                "expected_weaning_date": (
                    b.birth_date + datetime.timedelta(days=b.expected_weaning_days)
                ).isoformat() if b.birth_date else None,
                "notes": b.notes,
                "litter": litter_info,
            }
        })

    # 4. Weights
    for w in animal.weights.all():
        events.append({
            "type": "weight",
            "date": w.weighing_date.isoformat() if w.weighing_date else None,
            "title": "Registro de Peso",
            "subtitle": f"Peso: {w.weight_kg} kg",
            "status": "Medição",
            "details": {
                "id": str(w.id),
                "weight_kg": float(w.weight_kg),
                "weighing_date": w.weighing_date.isoformat() if w.weighing_date else None,
                "notes": w.notes,
            }
        })

    # 5. Vaccinations
    for v in animal.vaccinations.all():
        events.append({
            "type": "vaccination",
            "date": v.application_date.isoformat() if v.application_date else None,
            "title": f"Vacinação: {v.vaccine_name}",
            "subtitle": f"Dose: {v.get_dose_type_display()}",
            "status": "Aplicada",
            "details": {
                "id": str(v.id),
                "vaccine_name": v.vaccine_name,
                "application_date": v.application_date.isoformat() if v.application_date else None,
                "next_dose_date": v.next_dose_date.isoformat() if v.next_dose_date else None,
                "dose_type": v.dose_type,
                "dosage_ml": float(v.dosage_ml) if v.dosage_ml else None,
                "notes": v.notes,
            }
        })

    # 6. Health
    for h in animal.health_records.all():
        events.append({
            "type": "health",
            "date": h.application_date.isoformat() if h.application_date else None,
            "title": f"Clínico: {h.get_treatment_type_display()}",
            "subtitle": h.description,
            "status": "Registro",
            "details": {
                "id": str(h.id),
                "treatment_type": h.treatment_type,
                "treatment_type_display": h.get_treatment_type_display(),
                "description": h.description,
                "application_date": h.application_date.isoformat() if h.application_date else None,
                "veterinary": h.veterinary,
                "cost": float(h.cost) if h.cost else None,
                "notes": h.notes,
            }
        })

    # 7. Feeding
    for f in animal.feeding_records.all():
        events.append({
            "type": "feeding",
            "date": f.date.isoformat() if f.date else None,
            "title": f"Alimentação: {f.feed_type}",
            "subtitle": f"Quantidade: {f.quantity_kg} kg",
            "status": "Registro",
            "details": {
                "id": str(f.id),
                "feed_type": f.feed_type,
                "quantity_kg": float(f.quantity_kg),
                "date": f.date.isoformat() if f.date else None,
                "notes": f.notes,
            }
        })

    # 8. Histórico de cios
    # HeatRecord é a fonte canônica. O HistoricoEvento criado no cadastro é
    # apenas descritivo e usa outro formato, portanto não deve ser usado para
    # montar as datas da ficha técnica.
    heat_records = {
        heat.heat_number: heat
        for heat in animal.heat_records.all().order_by('heat_number')
    }
    first_heat = heat_records.get(1)
    if first_heat:
        second_heat = heat_records.get(2)
        third_heat = heat_records.get(3)
        events.append({
            "type": "registro_cio",
            "date": first_heat.heat_date.isoformat(),
            "title": "Registro de Cio",
            "subtitle": first_heat.notes or "Previsões reprodutivas calculadas automaticamente.",
            "status": "Real",
            "details": {
                "cio1": first_heat.heat_date.isoformat(),
                "cio2_previsto": second_heat.heat_date.isoformat() if second_heat else None,
                "cio3_previsto": third_heat.heat_date.isoformat() if third_heat else None,
                "notes": first_heat.notes,
            }
        })

    # 9. Histórico Genérico (Descartes, Perdas, etc)
    for he in animal.historicos.all():
        is_maternity_mortality = he.tipo_evento == 'Mortalidade Maternidade'
        events.append({
            "type": "mortality" if is_maternity_mortality else "historico_evento",
            "date": he.data_evento.isoformat() if he.data_evento else None,
            "title": "Óbito de leitão na maternidade" if is_maternity_mortality else he.tipo_evento,
            "subtitle": he.descricao,
            "status": "Mortalidade" if is_maternity_mortality else "Evento",
            "details": {
                "id": str(he.id),
                "tipo_evento": he.tipo_evento,
                "descricao": he.descricao,
                "data_evento": he.data_evento.isoformat() if he.data_evento else None,
                "metadata": he.metadata,
            }
        })

    # Sort events by date descending
    events.sort(key=lambda x: x['date'] if x['date'] else '0000-00-00', reverse=True)

    return events


# Relations that are part of an animal's own record, not history to preserve.
_ANIMAL_OWN_RECORDS = {"CattleAnimalProfile"}


def _animal_has_history(animal):
    for relation in Animal._meta.related_objects:
        if relation.related_model.__name__ in _ANIMAL_OWN_RECORDS:
            continue
        if getattr(animal, relation.get_accessor_name()).exists():
            return True
    return False


def remove_batch_animals(batch):
    """Take the individual animals of a deleted lot out of every module.

    Animals without any record are deleted with the lot. Animals with history
    (matings, births, health, weights, feed…) are written off instead, so the
    history stays but they no longer count as active or in a reproductive phase.
    """
    for animal in Animal.objects.select_for_update().filter(batch=batch):
        if _animal_has_history(animal):
            animal.status = AnimalBatch.Status.FINISHED
            animal.reproductive_status = ''
            animal.batch = None
            animal.save(update_fields=['status', 'reproductive_status', 'batch', 'updated_at'])
        else:
            animal.delete()


@operator_scoped
class AnimalBatchViewSet(viewsets.ModelViewSet):
    search_fields = ['batch_code', 'name']
    action_operations = {"merge_batches": "edit", "close_balance": "edit"}
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = AnimalBatchSerializer

    @action(detail=True, methods=['get'], url_path='financial-details')
    def financial_details(self, request, pk=None):
        from .services import batch_financial_details
        return Response(batch_financial_details(self.get_object()))

    @transaction.atomic
    def perform_destroy(self, instance):
        from apps.finance.models import Transaction

        purchases = Transaction.objects.select_for_update().filter(
            organization_id=self.request.user.organization_id,
            reference=f"PURCHASE-BATCH-{instance.pk}",
        )
        titles = list(purchases)
        instance = AnimalBatch.objects.select_for_update().get(pk=instance.pk)
        if instance.status == AnimalBatch.Status.SOLD or instance.historicos.filter(tipo_evento='Venda de Animais').exists():
            raise serializers.ValidationError({'detail': translate_message('Lotes com vendas devem permanecer disponíveis no relatório geral.')})
        if any(title.status == Transaction.Status.PAID or title.payment_events.filter(
            kind="payment", reversal__isnull=True,
        ).exists() for title in titles):
            raise serializers.ValidationError({"detail": translate_message(
                "Estorne a baixa do título da compra no Financeiro antes de excluir o cadastro."
            )})
        purchases.exclude(status=Transaction.Status.CANCELLED).update(
            status=Transaction.Status.CANCELLED, updated_at=timezone.now(),
        )
        # Reproductive lots create one Animal per head (matrizes, marrãs, cachaços…). Their
        # FK to the lot is SET_NULL, so without this they stayed active in the dashboard and
        # in the reproductive phase after the registration was deleted.
        remove_batch_animals(instance)
        super().perform_destroy(instance)

    @action(detail=False, methods=['get'], url_path='sales')
    def sales(self, request):
        events = HistoricoEvento.objects.filter(
            lote__in=self.get_queryset().filter(species__code='suinos'),
            tipo_evento='Venda de Animais',
        ).order_by('-data_evento', '-created_at')[:100]
        rows = [dict({key: value for key, value in event.metadata.items() if key != 'mobile_sale'}, id=str(event.pk), date=str(event.data_evento)) for event in events]
        # Keep sales recorded before the detailed sale workflow visible.
        from apps.finance.models import Transaction
        from django.db.models.fields.json import KeyTextTransform
        recorded_references = HistoricoEvento.objects.filter(
            farm__organization=request.user.organization, tipo_evento='Venda de Animais',
        ).annotate(sale_reference=KeyTextTransform('transaction_reference', 'metadata')).filter(
            sale_reference__isnull=False,
        ).values_list('sale_reference', flat=True)
        legacy = Transaction.objects.filter(
            organization=request.user.organization,
            animal_batch__in=self.get_queryset().filter(species__code='suinos'),
            reference__startswith='SALE-BATCH-',
        ).exclude(reference__in=recorded_references).select_related('animal_batch').order_by('-due_date')[:100]
        rows.extend({
            'id': str(item.pk), 'date': str(item.due_date),
            'batch_code': item.animal_batch.batch_code, 'quantity': item.animal_batch.quantity,
            'weight_kg': None, 'price_per_kg': None, 'amount': str(item.amount),
            'buyer': 'Não informado', 'responsible': '',
        } for item in legacy)
        return Response(sorted(rows, key=lambda row: row['date'], reverse=True)[:100])

    @action(detail=True, methods=['get'], url_path='mobile-sale')
    def mobile_sale(self, request, pk=None):
        from . import mobile_swine_reproduction
        return Response(mobile_swine_reproduction.options(request.user, pk, request.query_params, "sale"))

    @action(detail=True, methods=['post'], url_path='register-sale')
    def register_sale(self, request, pk=None):
        if request.query_params.get('view') == 'mobile':
            from . import mobile_swine_reproduction
            values = mobile_swine_reproduction.SaleInput(data=request.data)
            values.is_valid(raise_exception=True)
            receipt, created = mobile_swine_reproduction.record(
                request.user, pk, request.query_params, "sale", values.validated_data,
            )
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        from .serializers import BatchSaleSerializer
        from .services import register_batch_sale
        batch = self.get_object()
        serializer = BatchSaleSerializer(data=request.data, context={'batch': batch})
        serializer.is_valid(raise_exception=True)
        return Response(register_batch_sale(batch, serializer.validated_data), status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='mobile-close')
    def mobile_close(self, request, pk=None):
        from . import mobile_swine_reproduction
        return Response(mobile_swine_reproduction.options(request.user, pk, request.query_params, "close"))

    @action(detail=True, methods=['post'], url_path='close-balance')
    def close_balance(self, request, pk=None):
        """Close the leftover balance of a lot whose animals were all sold or written off."""
        if request.query_params.get("view") == "mobile":
            from . import mobile_swine_reproduction
            values = mobile_swine_reproduction.CloseInput(data=request.data)
            values.is_valid(raise_exception=True)
            receipt, created = mobile_swine_reproduction.record(
                request.user, pk, request.query_params, "close", values.validated_data,
            )
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        from .services import close_batch_balance
        batch = self.get_object()
        try:
            closing_date = datetime.date.fromisoformat(request.data.get('date') or '')
        except (TypeError, ValueError):
            return Response({'date': translate_message('Informe uma data válida.')}, status=status.HTTP_400_BAD_REQUEST)
        reason = str(request.data.get('reason') or '')[:300]
        return Response(close_batch_balance(batch, closing_date, reason), status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='register-weight')
    @transaction.atomic
    def register_weight(self, request, pk=None):
        if request.query_params.get('view') == 'mobile':
            from rest_framework.exceptions import NotFound
            from .mobile_batch_weight import SwineBatchWeightSerializer, register_swine_batch_weight

            serializer = SwineBatchWeightSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            scoped_batch = self.get_object()
            batch = self.filter_queryset(self.get_queryset()).select_related(
                'farm', 'species',
            ).select_for_update(of=('self',)).filter(pk=scoped_batch.pk).first()
            if batch is None:
                raise NotFound()
            self.check_object_permissions(request, batch)
            receipt, created = register_swine_batch_weight(request.user, batch, serializer.validated_data)
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

        batch = self.get_object()
        try:
            weight = Decimal(str(request.data.get('weight_kg')))
        except (TypeError, ValueError, ArithmeticError):
            return Response({"error": translate_message("Informe um peso válido.")}, status=status.HTTP_400_BAD_REQUEST)
        if weight <= 0:
            return Response({"error": translate_message("O peso deve ser maior que zero.")}, status=status.HTTP_400_BAD_REQUEST)
        weighing_date = request.data.get('weighing_date') or timezone.localdate()
        record = WeightRecord.objects.create(
            farm=batch.farm,
            species=batch.species,
            batch=batch,
            weight_kg=weight,
            weighing_date=weighing_date,
            notes=request.data.get('notes', ''),
        )
        remember_operator_record(request.user, record)
        HistoricoEvento.objects.create(
            farm=batch.farm,
            tipo_evento='Pesagem de Lote',
            descricao=f'Peso médio: {weight} kg',
            data_evento=weighing_date,
            lote=batch,
            metadata={'weight_kg': str(weight), 'weight_record_id': str(record.id)},
        )
        return Response({
            "message": translate_message("Pesagem do lote registrada."),
            "weight_kg": float(weight),
            "weighing_date": str(weighing_date),
        }, status=status.HTTP_201_CREATED)

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            queryset = AnimalBatch.objects.filter(farm__organization=user.organization).prefetch_related(
                Prefetch('historicos', queryset=HistoricoEvento.objects.filter(
                    tipo_evento='Fechamento de Venda do Lote',
                ).order_by('-created_at'), to_attr='sale_closures')
            )
            include_maternity = self.request.query_params.get('include_maternity') == 'true'
            if not include_maternity:
                queryset = queryset.exclude(
                    phase=AnimalBatch.Phase.GESTACAO_MATERNIDADE,
                    category=AnimalBatch.Category.LEITAO,
                    origin=AnimalBatch.Origin.BORN,
                )
            species = self.request.query_params.get('species')
            if species:
                queryset = queryset.filter(species__code=species)
            return queryset
        return AnimalBatch.objects.none()

    @action(detail=False, methods=['post'])
    def bulk_create_batches(self, request):
        from .registration_replay import register_once

        return register_once(request, "bulk-batches", lambda: self._create_batch_group(request))

    def _create_batch_group(self, request):
        # Pass request context to serializer
        serializer = self.get_serializer(data=request.data, many=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        self.perform_bulk_create(serializer)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def perform_bulk_create(self, serializer):
        try:
            # Farm/Org injection happens in the serializer's create method
            serializer.save()
        except IntegrityError as e:
            # Handle any integrity errors that slip through validation
            error_msg = str(e)
            if "UNIQUE constraint failed" in error_msg:
                raise serializers.ValidationError(
                    translate_message("One or more batch codes already exist for the specified farm(s). "
                    "Please check your data and try again.")
                )
            raise

    @action(detail=True, methods=["post"], url_path="registrar-vacinacao")
    @transaction.atomic
    def registrar_vacinacao(self, request, pk=None):
        """Registra vacinação coletiva e baixa o estoque proporcional ao lote."""
        batches = self.get_queryset().select_for_update()
        try:
            uuid.UUID(str(pk))
            batch = batches.filter(pk=pk).first()
        except (TypeError, ValueError, AttributeError):
            batch = batches.filter(batch_code__iexact=str(pk).strip()).first()
        if batch is None:
            return Response(
                {"error": translate_message("Lote não encontrado ou sem permissão de acesso.")},
                status=status.HTTP_404_NOT_FOUND,
            )
        if batch.quantity < 1:
            return Response(
                {"error": translate_message("O lote não possui animais ativos para vacinar.")},
                status=status.HTTP_400_BAD_REQUEST,
            )

        vaccine_item_id = request.data.get("vaccine_item_id")
        if not vaccine_item_id:
            return Response(
                {"vaccine_item_id": "Selecione uma vacina."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        from apps.inventory.models import ItemEstoque
        from apps.inventory.selectors import vaccine_category_q
        try:
            vaccine_item = ItemEstoque.objects.get(
                vaccine_category_q(),
                id=vaccine_item_id,
                organization=request.user.organization,
                ativo=True,
            )
        except ItemEstoque.DoesNotExist:
            return Response(
                {"vaccine_item_id": "Vacina não encontrada no estoque."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        dosage_raw = request.data.get("dosage_ml")
        try:
            dosage_ml = Decimal(str(dosage_raw)) if dosage_raw not in (None, "") else None
            if (dosage_ml is None):
                return Response(
                    {"dosage_ml": "Informe a dose por animal para calcular a baixa do estoque."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        except (TypeError, ValueError, ArithmeticError):
            return Response(
                {"dosage_ml": "Informe uma dosagem válida."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if dosage_ml is not None and dosage_ml <= 0:
            return Response(
                {"dosage_ml": "A dosagem deve ser maior que zero."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        application_date_raw = request.data.get("application_date")
        try:
            application_date = (
                datetime.date.fromisoformat(application_date_raw)
                if application_date_raw
                else timezone.localdate()
            )
        except (TypeError, ValueError):
            return Response(
                {"application_date": "Informe uma data válida."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from .services import vaccination_inventory_quantity
        quantity_per_animal = vaccination_inventory_quantity(vaccine_item, dosage_ml)
        inventory_quantity = quantity_per_animal * batch.quantity
        try:
            _, inventory_cost = _dar_baixa_aplicacao_coletiva(
                vaccine_item,
                inventory_quantity,
                request.user,
                f"Vacinação coletiva do lote {batch.batch_code}",
                destino=f"Lote {batch.batch_code}", farm=batch.farm,
            )
        except serializers.ValidationError:
            available_inventory = sum(
                (lot.quantidade_atual for lot in vaccine_item.lotes.filter(
                    ativo=True, quantidade_atual__gt=0
                )),
                Decimal("0"),
            )
            message = (
                f"Estoque insuficiente para vacinar o lote {batch.batch_code}. "
                f"Produto: {vaccine_item.nome}. Necessário: {inventory_quantity} "
                f"{vaccine_item.unidade_medida} ({quantity_per_animal} por animal × "
                f"{batch.quantity} animais); disponível: {available_inventory} "
                f"{vaccine_item.unidade_medida}. Reduza a dose ou registre uma reposição."
            )
            return Response({"dosage_ml": [message]}, status=status.HTTP_400_BAD_REQUEST)
        vaccine_name = request.data.get("vaccine_name") or vaccine_item.nome
        record = VaccinationRecord.objects.create(
            farm=batch.farm,
            species=batch.species,
            batch=batch,
            vaccine_name=vaccine_name,
            vaccine_item=vaccine_item,
            application_date=application_date,
            dose_type=request.data.get("dose_type") or VaccinationRecord.DoseType.UNICA,
            dosage_ml=dosage_ml,
            notes=request.data.get("notes", ""),
            inventory_cost_snapshot=inventory_cost,
        )
        HistoricoEvento.objects.create(
            farm=batch.farm,
            lote=batch,
            tipo_evento="Vacinação de Lote",
            descricao=f"Vacina: {vaccine_name} | {batch.quantity} animais",
            data_evento=application_date,
            metadata={
                "vaccination_record_id": str(record.id),
                "vaccine_item_id": str(vaccine_item.id),
                "vaccine_name": vaccine_name,
                "animal_count": batch.quantity,
                "inventory_quantity": str(inventory_quantity),
                "inventory_unit": vaccine_item.unidade_medida,
            },
        )
        return Response(
            {
                "message": translate_message("Vacinação do lote registrada com sucesso."),
                "id": str(record.id),
                "inventory_quantity": str(inventory_quantity),
                "inventory_unit": vaccine_item.unidade_medida,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['get'], url_path='mobile-mortality')
    def mobile_mortality(self, request, pk=None):
        from . import mobile_swine_reproduction
        return Response(mobile_swine_reproduction.options(request.user, pk, request.query_params, "mortality"))

    @action(detail=True, methods=['post'], url_path='registrar-mortalidade')
    def registrar_mortalidade(self, request, pk=None):
        """Registra mortes em um lote e baixa a quantidade disponível."""
        if request.query_params.get('view') == 'mobile':
            from . import mobile_swine_reproduction
            values = mobile_swine_reproduction.MortalityInput(data=request.data)
            values.is_valid(raise_exception=True)
            receipt, created = mobile_swine_reproduction.record(
                request.user, pk, request.query_params, "mortality", values.validated_data,
            )
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        try:
            quantidade = int(request.data.get('quantidade', 0))
        except (TypeError, ValueError):
            return Response(
                {'quantidade': 'Informe uma quantidade válida.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if quantidade <= 0:
            return Response(
                {'quantidade': 'A quantidade deve ser maior que zero.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data_evento_raw = request.data.get('data')
        try:
            data_evento = (
                datetime.date.fromisoformat(data_evento_raw)
                if data_evento_raw
                else timezone.localdate()
            )
        except (TypeError, ValueError):
            return Response(
                {'data': 'Informe uma data válida.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            batch = self.get_queryset().select_for_update().filter(pk=pk).first()
            if batch is None:
                return Response(status=status.HTTP_404_NOT_FOUND)
            if quantidade > batch.quantity:
                return Response(
                    {'quantidade': f'O lote possui somente {batch.quantity} animais.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            from .services import record_batch_mortality
            causa = str(request.data.get('causa') or 'Não informada')
            observacao = str(request.data.get('observacao') or '').strip()
            record_batch_mortality(batch, quantidade, data_evento, causa, observacao)

        return Response({
            'message': translate_message('Mortalidade registrada com sucesso.'),
            'batch': AnimalBatchSerializer(batch).data,
        })

    @action(detail=True, methods=['get'])
    def history(self, request, pk=None):
        """Retorna o histórico completo do lote, incluindo fases, consumo de ração e pesagens reais."""
        batch = self.get_object()
        mobile_operator = request.query_params.get('view') == 'mobile' and request.user.role == 'operator'

        def get_batch_history(b):
            history_list = []

            # 1. Histórico recursivo de lotes de origem (merge)
            for source in b.source_batches.all():
                history_list.extend(get_batch_history(source))

            # Fases: o registro aberto preserva o peso e a quantidade de entrada.
            # Não duplicar a fase atual com um snapshot do peso já atualizado.
            from .services import batch_sale_summary
            sale_summary = batch_sale_summary(b)
            phases = list(b.phase_histories.all().order_by('entry_date', 'created_at'))
            entry_event = b.historicos.filter(tipo_evento="Entrada de Lote").order_by("data_evento", "created_at").first()
            entry_metadata = (entry_event.metadata or {}) if entry_event else {}
            for index, ph in enumerate(phases):
                previous = phases[index - 1] if index else None
                entry_weight = (
                    ph.avg_weight_kg if not ph.exit_date else
                    previous.avg_weight_kg if previous else
                    entry_metadata.get("peso_medio_entrada")
                )
                entry_quantity = (
                    ph.quantity if not ph.exit_date else
                    previous.quantity if previous else
                    entry_metadata.get("quantidade")
                )
                final_sale = sale_summary if sale_summary and sale_summary['phase'] == ph.phase and sale_summary['exit_date'] == str(ph.exit_date) else None
                if final_sale:
                    entry_weight = final_sale['entry_weight_kg']
                    entry_quantity = final_sale['entry_quantity']
                history_list.append({
                    'sale_summary': None if mobile_operator else final_sale,
                    'type': 'phase',
                    'batch_id': str(b.id),
                    'batch_code': b.batch_code,
                    'phase': ph.phase,
                    'quantity': ph.quantity,
                    'avg_weight_kg': float(final_sale['avg_weight_kg']) if final_sale else float(ph.avg_weight_kg) if ph.avg_weight_kg is not None else None,
                    'entry_weight_kg': float(entry_weight) if entry_weight is not None else None,
                    'entry_quantity': entry_quantity,
                    'entry_date': ph.entry_date.isoformat(),
                    'exit_date': ph.exit_date.isoformat() if ph.exit_date else None,
                    'is_current': not ph.exit_date and b.status == 'active' and ph.phase == b.phase,
                })

            if b.phase and not any(ph.phase == b.phase and (not ph.exit_date or b.status == 'sold') for ph in phases):
                history_list.append({
                    'type': 'phase', 'batch_id': str(b.id), 'batch_code': b.batch_code,
                    'phase': b.phase, 'quantity': b.quantity,
                    'avg_weight_kg': float(b.avg_weight_kg) if b.avg_weight_kg is not None else None,
                    'entry_weight_kg': None, 'entry_quantity': None,
                    'entry_date': b.entry_date.isoformat() if b.entry_date else None,
                    'exit_date': b.exit_date.isoformat() if b.exit_date else None,
                    'is_current': b.status == 'active',
                })

            # 4. Registros reais de consumo de ração vinculados ao lote
            for fr in b.feeding_records.all().order_by('date'):
                qty = sale_summary['quantity'] if sale_summary else b.quantity if b.quantity and b.quantity > 0 else None
                history_list.append({
                    'type': 'feed',
                    'batch_id': str(b.id),
                    'title': fr.feed_type,
                    'total_kg': float(fr.quantity_kg),
                    'cost': None,           # FeedingRecord não possui campo de custo
                    'avg_per_animal': round(float(fr.quantity_kg) / qty, 3) if qty else None,
                    'date': fr.date.isoformat() if fr.date else None,
                    'entry_date': fr.date.isoformat() if fr.date else None,
                    'notes': fr.notes,
                })

            # A tela atual de alimentação grava os lançamentos em ConsumoRacao.
            # Incluí-los aqui mantém a ficha técnica alinhada ao histórico exibido
            # no módulo de alimentação.
            for consumption in b.consumos.select_related('item_estoque').all().order_by('data_inicio'):
                qty = sale_summary['quantity'] if sale_summary else b.quantity if b.quantity and b.quantity > 0 else None
                total_kg = float(consumption.quantidade)
                history_list.append({
                    'type': 'feed',
                    'batch_id': str(b.id),
                    'title': consumption.item_estoque.nome,
                    'total_kg': total_kg,
                    'cost': None if mobile_operator else float(consumption.custo_total),
                    'avg_per_animal': round(total_kg / qty, 3) if qty else None,
                    'date': consumption.data_inicio.isoformat() if consumption.data_inicio else None,
                    'entry_date': consumption.data_inicio.isoformat() if consumption.data_inicio else None,
                    'end_date': consumption.data_fim.isoformat() if consumption.data_fim else None,
                    'notes': consumption.observacao,
                    'source': 'feed_consumption',
                })

            # 5. Registros reais de pesagem do lote
            for wr in b.weights.all().order_by('-weighing_date'):
                history_list.append({
                    'type': 'weight',
                    'batch_id': str(b.id),
                    'weight_kg': float(wr.weight_kg),
                    'date': wr.weighing_date.isoformat() if wr.weighing_date else None,
                    'entry_date': wr.weighing_date.isoformat() if wr.weighing_date else None,
                    'notes': wr.notes,
                })

            for event in b.historicos.filter(tipo_evento='Venda de Animais').order_by('data_evento'):
                details = {key: value for key, value in event.metadata.items() if key != 'mobile_sale'}
                if mobile_operator:
                    details = {key: details[key] for key in ('quantity', 'weight_kg', 'mode') if key in details}
                history_list.append(dict(details, type='sale', batch_id=str(b.id), date=str(event.data_evento)))

            for event in b.historicos.filter(tipo_evento="Encerramento de Saldo").order_by("data_evento"):
                history_list.append({
                    "type": "balance_close", "batch_id": str(b.pk),
                    "date": str(event.data_evento), "entry_date": str(event.data_evento),
                    "quantity": event.metadata.get("quantity"), "reason": event.metadata.get("reason"),
                })

            # 6. Mortalidades registradas diretamente no lote.
            # A ficha técnica espera eventos `death` para preencher a seção de
            # mortalidade e seus totais.
            for event in b.historicos.filter(tipo_evento="Mortalidade de Lote").order_by("data_evento"):
                metadata = event.metadata or {}
                history_list.append({
                    "type": "death",
                    "batch_id": str(b.id),
                    "date": event.data_evento.isoformat() if event.data_evento else None,
                    "entry_date": event.data_evento.isoformat() if event.data_evento else None,
                    "quantity": metadata.get("quantidade_mortes", 0),
                    "cause": metadata.get("causa") or "Não informada",
                    "notes": metadata.get("observacao") or "",
                    "subtitle": event.descricao,
                })

            # 7. Vacinas aplicadas diretamente ao lote.
            vaccination_events = {
                str((event.metadata or {}).get("vaccination_record_id")): event.metadata or {}
                for event in b.historicos.filter(tipo_evento="Vacinação de Lote")
                if (event.metadata or {}).get("vaccination_record_id")
            }
            for vaccination in b.vaccinations.select_related("vaccine_item").all().order_by("application_date"):
                vaccination_metadata = vaccination_events.get(str(vaccination.id), {})
                history_list.append({
                    "type": "vaccine",
                    "batch_id": str(b.id),
                    "name": vaccination.vaccine_name,
                    "dosage": str(vaccination.dosage_ml) if vaccination.dosage_ml is not None else None,
                    "animal_count": vaccination_metadata.get("animal_count", b.quantity),
                    "inventory_quantity": vaccination_metadata.get("inventory_quantity"),
                    "inventory_unit": vaccination.vaccine_item.unidade_medida if vaccination.vaccine_item else None,
                    "date": vaccination.application_date.isoformat() if vaccination.application_date else None,
                    "entry_date": vaccination.application_date.isoformat() if vaccination.application_date else None,
                    "reason": "Vacinação coletiva do lote",
                    "notes": vaccination.notes,
                })

            # 8. Vacinas aplicadas coletivamente na leitegada/lote.
            # Registros antigos podem ter sido gravados antes de o lote técnico da
            # maternidade ser vinculado diretamente à aplicação. Consultar também
            # pelo lote do parto mantém essas vacinações visíveis na ficha.
            for application in LitterMedication.objects.filter(
                Q(batch=b) | Q(batch__isnull=True, birth__batch=b)
            ).select_related('inventory_item').distinct():
                item = application.inventory_item
                categories = set(item.categorias or []) | {item.categoria} if item else set()
                if not categories.intersection({'vacina', 'medicamento_vacina'}):
                    continue
                history_list.append({
                    'type': 'vaccine',
                    'batch_id': str(b.id),
                    'name': application.medicamento,
                    'dosage': application.dosagem,
                    'animal_count': application.animal_count,
                    'inventory_quantity': float(application.inventory_quantity) if application.inventory_quantity is not None else None,
                    'inventory_unit': item.unidade_medida if item else None,
                    'date': application.data_aplicacao.isoformat() if application.data_aplicacao else None,
                    'entry_date': application.data_aplicacao.isoformat() if application.data_aplicacao else None,
                    'reason': application.motivo,
                    'responsible': application.responsavel,
                    'notes': application.notes,
                })

            return history_list

        full_history = get_batch_history(batch)

        if request.query_params.get('view') == 'mobile':
            full_history.sort(key=lambda row: (
                row.get('entry_date') or row.get('date') or '0000-00-00',
                row.get('type') or '',
                row.get('batch_id') or '',
                row.get('title') or row.get('name') or '',
            ))
            try:
                page = int(request.query_params.get('page', 1))
                page_size = int(request.query_params.get('page_size', 20))
            except (TypeError, ValueError):
                page, page_size = 1, 20
            page = max(page, 1)
            page_size = min(max(page_size, 1), 100)
            count = len(full_history)
            start = (page - 1) * page_size
            return Response({
                'count': count,
                'page': page,
                'page_size': page_size,
                'next': start + page_size < count,
                'previous': page > 1,
                'results': full_history[start:start + page_size],
            })

        # Preserve the legacy ordering and response shape.
        full_history.sort(key=lambda x: x.get('entry_date') or '0000-00-00')

        return Response(full_history)

    @action(detail=True, methods=['get'], url_path='mobile-transfer')
    def mobile_transfer(self, request, pk=None):
        from . import mobile_swine_reproduction
        return Response(mobile_swine_reproduction.options(request.user, pk, request.query_params, "transfer"))

    @action(detail=True, methods=['post'], url_path='change-phase')
    @transaction.atomic
    def change_phase(self, request, pk=None):
        """
        Transfere o lote para uma nova fase produtiva, consolidando os dados
        da fase anterior (quantidade final, peso médio de saída, data de saída).

        Payload esperado:
        {
            "new_phase": "crescimento",         // fase destino
            "exit_weight_kg": 25.5,             // peso médio de saída (kg)
            "exit_quantity": 18,                // quantidade final saindo da fase
            "exit_date": "2025-06-01",          // data da transição (ISO)
            "notes": "Texto opcional"
        }
        """
        if request.query_params.get('view') == 'mobile':
            from . import mobile_swine_reproduction
            values = mobile_swine_reproduction.TransferInput(data=request.data)
            values.is_valid(raise_exception=True)
            receipt, created = mobile_swine_reproduction.record(
                request.user, pk, request.query_params, "transfer", values.validated_data,
            )
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        batch = AnimalBatch.objects.select_for_update().get(pk=self.get_object().pk)
        old_phase = batch.phase
        new_phase = request.data.get('new_phase')
        exit_weight_kg = request.data.get('exit_weight_kg')
        exit_quantity = request.data.get('exit_quantity')
        exit_date_str = request.data.get('exit_date')
        notes = request.data.get('notes', '')

        # Validações básicas
        VALID_PHASES = ['creche', 'crescimento', 'engorda', 'gestacao_maternidade', 'reproducao', 'aguardando_cobertura', 'outro']
        if not new_phase or new_phase not in VALID_PHASES:
            return Response(
                {'error': f'new_phase inválido. Opções: {", ".join(VALID_PHASES)}'},
                status=status.HTTP_400_BAD_REQUEST
            )
        if new_phase == old_phase:
            return Response(
                {'error': translate_message('O lote já está nessa fase.')},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Parse da data de saída
        from datetime import date as date_type
        if exit_date_str:
            try:
                import datetime
                exit_date = datetime.date.fromisoformat(exit_date_str)
            except ValueError:
                return Response({'error': translate_message('exit_date inválido. Use o formato YYYY-MM-DD.')}, status=status.HTTP_400_BAD_REQUEST)
        else:
            exit_date = timezone.now().date()

        from .services import PHASE_LABELS, transfer_batch_phase

        transfer_batch_phase(
            batch,
            new_phase,
            exit_date,
            exit_quantity=int(exit_quantity) if exit_quantity is not None else None,
            exit_weight_kg=exit_weight_kg,
            notes=notes,
        )

        old_label = PHASE_LABELS.get(old_phase, old_phase or 'N/A')
        new_label = PHASE_LABELS.get(new_phase, new_phase)

        return Response({
            'message': f'Lote transferido de {old_label} para {new_label} com sucesso.',
            'batch_id': str(batch.id),
            'old_phase': old_phase,
            'new_phase': new_phase,
            'exit_date': exit_date.isoformat(),
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['get'], url_path='animal-detail')
    def animal_detail(self, request, pk=None):
        """Retorna o Animal individual associado a este lote, se houver."""
        batch = self.get_object()
        animal = Animal.objects.filter(batch=batch).first()
        if animal:
            serializer = AnimalSerializer(animal, context={'request': request})
            return Response(serializer.data)
        return Response({"detail": translate_message("Nenhum animal individual encontrado para este lote.")}, status=404)

    @action(detail=True, methods=['get'], url_path='animal-history')
    def animal_history(self, request, pk=None):
        """Retorna o full-history do Animal individual associado a este lote."""
        batch = self.get_object()
        animal = Animal.objects.filter(batch=batch).first()
        if animal:
            events = build_animal_history(animal)
            return Response(events)
        return Response({"detail": translate_message("Nenhum animal individual encontrado para este lote.")}, status=404)

    @action(detail=False, methods=['post'], url_path='merge_batches')
    def merge_batches(self, request):
        """
        Junta múltiplos lotes em um novo lote unificado.
        Encerra os lotes originais e cria novo lote herdando histórico.
        """
        from django.db import transaction as db_transaction

        batch_ids = request.data.get('batch_ids', [])
        new_batch_code = request.data.get('new_batch_code', '')
        entry_date = request.data.get('entry_date', timezone.now().date())
        quantity = request.data.get('quantity')
        avg_weight_kg = request.data.get('avg_weight_kg')
        notes = request.data.get('notes', '')

        if len(batch_ids) < 2:
            return Response(
                {"error": translate_message("Selecione pelo menos 2 lotes para juntar.")},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not new_batch_code:
            return Response(
                {"error": translate_message("Código do novo lote é obrigatório.")},
                status=status.HTTP_400_BAD_REQUEST
            )

        qs = self.get_queryset()
        source_batches = list(qs.filter(id__in=batch_ids))
        if len(source_batches) != len(batch_ids):
            return Response(
                {"error": translate_message("Um ou mais lotes não foram encontrados.")},
                status=status.HTTP_400_BAD_REQUEST
            )

        first = source_batches[0]
        total_qty = quantity or sum(b.quantity for b in source_batches)

        # Peso médio ponderado
        if avg_weight_kg:
            merged_weight = float(avg_weight_kg)
        else:
            weighted = sum(
                float(b.avg_weight_kg) * b.quantity
                for b in source_batches
                if b.avg_weight_kg and b.quantity
            )
            total_w_qty = sum(b.quantity for b in source_batches if b.avg_weight_kg)
            merged_weight = round(weighted / total_w_qty, 2) if total_w_qty else None

        source_codes = ", ".join(b.batch_code for b in source_batches)

        try:
            with db_transaction.atomic():
                # 1. Criar novo lote
                new_batch = AnimalBatch.objects.create(
                    farm=first.farm,
                    species=first.species,
                    breed=first.breed,
                    batch_code=new_batch_code,
                    quantity=total_qty,
                    avg_weight_kg=merged_weight,
                    phase=first.phase,
                    category=first.category,
                    status='active',
                    origin=first.origin,
                    entry_date=entry_date,
                    notes=notes or f"Lote formado pela junção dos lotes: {source_codes}",
                )
                # 2. Vincular lotes originais como source
                new_batch.source_batches.set(source_batches)

                # 3. Herdar histórico de medicamentos das leitegadas
                for sb in source_batches:
                    LitterMedication.objects.filter(birth__batch=sb).update(
                        batch=new_batch
                    )

                # 4. Encerrar lotes originais (congelando a fase atual antes)
                from .services import finalize_batch_current_phase
                for sb in source_batches:
                    finalize_batch_current_phase(sb, entry_date)
                    sb.status = 'finished'
                    sb.exit_date = entry_date
                    sb.save(update_fields=['status', 'exit_date'])

                # 5. Registrar histórico
                HistoricoEvento.objects.create(
                    farm=first.farm,
                    tipo_evento='Junção de Lotes',
                    descricao=(
                        f"Novo lote {new_batch_code} formado pela junção de: {source_codes}. "
                        f"Total: {total_qty} animais."
                    ),
                    data_evento=entry_date,
                    lote=new_batch,
                    metadata={
                        'source_batch_ids': batch_ids,
                        'source_codes': source_codes,
                        'source_quantities': {str(sb.pk): sb.quantity for sb in source_batches},
                        'source_available_quantities': {str(sb.pk): sb.quantity for sb in source_batches},
                        'total_quantity': total_qty,
                        'avg_weight_kg': str(merged_weight) if merged_weight else None,
                    }
                )

            serializer = AnimalBatchSerializer(new_batch)
            return Response(serializer.data, status=status.HTTP_201_CREATED)

        except Exception as e:
            return Response(
                {"error": f"Erro ao juntar lotes: {str(e)}"},
                status=status.HTTP_400_BAD_REQUEST
            )


@operator_scoped
class AnimalViewSet(viewsets.ModelViewSet):
    search_fields = ['identifier', 'batch__batch_code', 'batch__name']
    action_operations = {"descartar_matriz": "delete"}
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = AnimalSerializer

    @action(detail=False, methods=["get"], url_path="registration-sync")
    def registration_sync(self, request):
        return Response({"version": 1})

    def create(self, request, *args, **kwargs):
        from .registration_replay import register_once

        create = super().create
        return register_once(request, self.basename, lambda: create(request, *args, **kwargs))

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            queryset = Animal.objects.filter(
                farm__organization=user.organization
            ).select_related(
                'farm', 'species', 'breed', 'batch', 'sire_ref', 'dam_ref'
            ).prefetch_related(
                Prefetch(
                    'matings_as_female',
                    queryset=Mating.objects.select_related(
                        'sire__batch', 'pregnancy__birth__litter'
                    ).order_by('mating_date'),
                ),
            )
            species = self.request.query_params.get('species')
            if species:
                queryset = queryset.filter(species__code=species)
            # Exact ear tag lookup used by the reproduction forms (?identifier=M-1001). Without it the
            # parameter was ignored and callers that take the first row acted on the wrong animal.
            identifier = (self.request.query_params.get('identifier') or '').strip()
            if identifier:
                queryset = queryset.filter(identifier__iexact=identifier)
            return queryset
        return Animal.objects.none()

    def get_object(self):
        """Resolve tanto o UUID interno quanto o brinco informado nos formulários."""
        lookup = self.kwargs.get(self.lookup_url_kwarg or self.lookup_field)
        try:
            uuid.UUID(str(lookup))
        except (TypeError, ValueError, AttributeError):
            animal = get_object_or_404(
                self.filter_queryset(self.get_queryset()),
                identifier__iexact=str(lookup).strip(),
            )
            self.check_object_permissions(self.request, animal)
            return animal
        return super().get_object()

    @action(detail=True, methods=['get'], url_path='mobile-diagnosis')
    def mobile_diagnosis(self, request, pk=None):
        from . import mobile_swine_diagnosis
        return Response(mobile_swine_diagnosis.context(request.user, pk, request.query_params)[2])

    @action(detail=False, methods=['get'], url_path='reproducers')
    def reproducers(self, request):
        """Lista reprodutores (machos ativos) da espécie para seleção em coberturas."""
        user = request.user
        if not (user.is_authenticated and hasattr(user, 'organization') and user.organization):
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
        species = request.query_params.get('species', 'suinos')
        qs = self.get_queryset().filter(
            species__code=species,
            gender='M',
            status='active'
        ).select_related('batch').order_by('identifier')
        data = [
            {
                'id': a.id,
                'identifier': a.identifier,
                'name': a.batch.name if a.batch and a.batch.name else a.identifier,
                'category': a.category or '',
            }
            for a in qs
        ]
        return Response(data)

    @action(detail=True, methods=['post'], url_path='register-mating')
    def register_mating(self, request, pk=None):
        if request.query_params.get('view') == 'mobile':
            from rest_framework.exceptions import NotFound
            from .mobile_swine_mating import SwineMatingSerializer, register_swine_mating

            serializer = SwineMatingSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            with transaction.atomic():
                scoped_animal = self.get_object()
                animal = self.filter_queryset(self.get_queryset()).select_related(
                    'farm', 'species',
                ).select_for_update(of=('self',)).filter(pk=scoped_animal.pk).first()
                if animal is None:
                    raise NotFound()
                self.check_object_permissions(request, animal)
                receipt, created = register_swine_mating(request.user, animal, serializer.validated_data)
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

        animal = self.get_object()
        serializer = MatingSerializer(data=request.data, context={"request": request})
        if serializer.is_valid():
            mating = serializer.save(female=animal)
            remember_operator_record(request.user, mating)

            # Vincular reprodutor por FK se fornecido
            sire_id = request.data.get('sire_id')
            if sire_id:
                try:
                    sire_animal = Animal.objects.get(
                        pk=sire_id,
                        farm__organization=request.user.organization,
                        species=animal.species,
                        gender=Animal.Gender.MALE,
                        status=AnimalBatch.Status.ACTIVE,
                    )
                    mating.sire = sire_animal
                    mating.save(update_fields=['sire'])
                except Animal.DoesNotExist:
                    pass

            # Cálculo de previsão de parto
            if mating.mating_date:
                import datetime
                days_to_add = 0
                if animal.species.code == 'suinos':
                    days_to_add = 114
                elif animal.species.code == 'bovinos':
                    days_to_add = 283

                if days_to_add > 0:
                    mating.expected_birth_date = mating.mating_date + datetime.timedelta(days=days_to_add)
                    mating.save(update_fields=['expected_birth_date'])

            # Salvar fase anterior para retorno inteligente no DG negativo
            animal.previous_phase = animal.reproductive_status
            animal.reproductive_status = Animal.ReproductiveStatus.COBERTA
            animal.save(update_fields=['previous_phase', 'reproductive_status'])

            HistoricoEvento.objects.create(
                farm=animal.farm,
                tipo_evento='Cobertura',
                descricao=f"Tipo: {mating.get_mating_type_display()} | Reprodutor: {mating.sire_info or (mating.sire.identifier if mating.sire else 'N/A')}",
                data_evento=mating.mating_date,
                matriz=animal,
                metadata={
                    'mating_type': mating.mating_type,
                    'sire_info': mating.sire_info,
                    'sire_id': mating.sire_id,
                    'expected_birth_date': str(mating.expected_birth_date) if mating.expected_birth_date else None,
                }
            )
            return Response(MatingSerializer(mating).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'], url_path='register-weight')
    def register_weight(self, request, pk=None):
        animal = self.get_object()
        weight = request.data.get('weight_kg')
        date = request.data.get('weighing_date', timezone.now().date())
        
        if not weight:
            return Response({"error": translate_message("Peso é obrigatório")}, status=status.HTTP_400_BAD_REQUEST)
            
        record = WeightRecord.objects.create(
            farm=animal.farm,
            species=animal.species,
            animal=animal,
            weight_kg=weight,
            weighing_date=date,
            notes=request.data.get('notes', '')
        )
        remember_operator_record(request.user, record)
        HistoricoEvento.objects.create(
            farm=animal.farm,
            tipo_evento='Pesagem',
            descricao=f"Peso: {weight} kg",
            data_evento=date,
            matriz=animal,
            metadata={'weight_kg': str(weight)}
        )
        return Response({"message": translate_message("Peso registrado com sucesso"), "weight": weight}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='register-vaccination')
    @transaction.atomic
    def register_vaccination(self, request, pk=None):
        animal = self.get_object()
        vaccine_name = request.data.get('vaccine_name')
        vaccine_item_id = request.data.get('vaccine_item_id')
        date = request.data.get('application_date', timezone.now().date())

        if not vaccine_name and not vaccine_item_id:
            return Response({"error": translate_message("Nome da vacina ou vacina do estoque é obrigatório")}, status=status.HTTP_400_BAD_REQUEST)

        vaccine_item = None
        if vaccine_item_id:
            from apps.inventory.models import ItemEstoque
            from apps.inventory.selectors import vaccine_category_q
            try:
                vaccine_item = ItemEstoque.objects.filter(
                    vaccine_category_q(),
                    id=vaccine_item_id,
                    organization=request.user.organization,
                    ativo=True,
                ).get()
                if not vaccine_name:
                    vaccine_name = vaccine_item.nome
            except ItemEstoque.DoesNotExist:
                return Response({"error": translate_message("Vacina não encontrada no estoque.")}, status=status.HTTP_400_BAD_REQUEST)

        record = VaccinationRecord.objects.create(
            farm=animal.farm,
            species=animal.species,
            animal=animal,
            vaccine_name=vaccine_name,
            vaccine_item=vaccine_item,
            application_date=date,
            dose_type=request.data.get('dose_type', VaccinationRecord.DoseType.UNICA),
            dosage_ml=request.data.get('dosage_ml'),
            notes=request.data.get('notes', '')
        )

        remember_operator_record(request.user, record)
        HistoricoEvento.objects.create(
            farm=animal.farm,
            tipo_evento='Vacinação',
            descricao=f"Vacina: {vaccine_name} | Dose: {record.get_dose_type_display()} | Data: {date}",
            data_evento=date,
            matriz=animal,
            metadata={
                'vacina': vaccine_name,
                'vaccine_item_id': vaccine_item_id,
                'dosagem_ml': request.data.get('dosage_ml'),
                'dose_type': request.data.get('dose_type'),
            }
        )

        # Baixa de estoque e snapshot do custo real
        if vaccine_item:
            _, custo_real = _dar_baixa_vacina(
                vaccine_item, request.user, record.dosage_ml,
                observacao=f"Vacinação do animal {animal.identifier}", farm=animal.farm
            )
            record.inventory_cost_snapshot = custo_real
            record.save(update_fields=['inventory_cost_snapshot'])

        return Response({"message": translate_message("Vacina registrada com sucesso")}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='diagnose-pregnancy')
    def diagnose_pregnancy(self, request, pk=None):
        if request.query_params.get('view') == 'mobile':
            from . import mobile_swine_diagnosis
            values = mobile_swine_diagnosis.Input(data=request.data)
            values.is_valid(raise_exception=True)
            return Response(mobile_swine_diagnosis.record(request.user, pk, request.query_params, values.validated_data))

        animal = self.get_object()
        result = request.data.get('result')  # 'positive' or 'negative'
        date = request.data.get('diagnosis_date', timezone.now().date())

        if result == 'positive':
            animal.reproductive_status = Animal.ReproductiveStatus.GESTANTE
            animal.save(update_fields=['reproductive_status'])

            # Criar Pregnancy se ainda não existe para o último Mating
            latest_mating = animal.matings_as_female.order_by('-mating_date').first()
            if latest_mating:
                Pregnancy.objects.get_or_create(
                    female=animal,
                    mating=latest_mating,
                    defaults={
                        'start_date': latest_mating.mating_date,
                        'expected_birth_date': latest_mating.expected_birth_date,
                        'status': 'ongoing'
                    }
                )
            HistoricoEvento.objects.create(
                farm=animal.farm,
                tipo_evento='Diagnóstico de Gestação',
                descricao="Resultado: POSITIVO — Gestação confirmada.",
                data_evento=date,
                matriz=animal,
                metadata={'resultado': 'positive', 'data_diagnostico': str(date)}
            )
        elif result == 'negative':
            # Retornar para a fase anterior salva (Marrã ou Aguardando Cobertura)
            prev = animal.previous_phase or Animal.ReproductiveStatus.VAZIA
            animal.reproductive_status = prev
            animal.previous_phase = ''
            animal.save(update_fields=['reproductive_status', 'previous_phase'])

            # Marcar o Mating como falho
            latest_mating = animal.matings_as_female.order_by('-mating_date').first()
            if latest_mating and latest_mating.status == Mating.Status.PENDING_DG:
                latest_mating.status = Mating.Status.FAILED
                latest_mating.save(update_fields=['status'])

            HistoricoEvento.objects.create(
                farm=animal.farm,
                tipo_evento='Diagnóstico de Gestação',
                descricao=f"Resultado: NEGATIVO — Retorno para {prev}.",
                data_evento=date,
                matriz=animal,
                metadata={'resultado': 'negative', 'data_diagnostico': str(date), 'previous_phase': prev}
            )

        return Response({"message": f"Diagnóstico {result} registrado.", "status": animal.reproductive_status})

    @action(detail=True, methods=['post'], url_path='register-heat')
    def register_heat(self, request, pk=None):
        """
        Registra o 1º cio real da marrã.
        Automaticamente gera previsão do 2º e 3º cios (+21 e +42 dias).
        """
        animal = self.get_object()
        heat_date_str = request.data.get('heat_date')
        notes = request.data.get('notes', '')

        if not heat_date_str:
            return Response(
                {"error": translate_message("Data do cio é obrigatória.")},
                status=status.HTTP_400_BAD_REQUEST
            )

        import datetime
        try:
            heat_date = datetime.date.fromisoformat(str(heat_date_str))
        except ValueError:
            return Response(
                {"error": translate_message("Data inválida. Use formato YYYY-MM-DD.")},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Verificar se já existe 1º cio real registrado
        existing = HeatRecord.objects.filter(
            animal=animal, heat_number=1, is_predicted=False
        ).first()

        if existing:
            # Atualizar o cio existente e recriar previsões
            existing.heat_date = heat_date
            existing.notes = notes
            existing.save(update_fields=['heat_date', 'notes'])
            # Atualizar previsões do 2º e 3º cios
            HeatRecord.objects.filter(animal=animal, heat_number=2, is_predicted=True).update(
                heat_date=heat_date + datetime.timedelta(days=21)
            )
            HeatRecord.objects.filter(animal=animal, heat_number=3, is_predicted=True).update(
                heat_date=heat_date + datetime.timedelta(days=42)
            )
            heat = existing
        else:
            heat = HeatRecord.objects.create(
                animal=animal,
                heat_number=1,
                heat_date=heat_date,
                is_predicted=False,
                notes=notes,
            )

        HistoricoEvento.objects.create(
            farm=animal.farm,
            tipo_evento='Registro de Cio',
            descricao=f"1º Cio registrado em {heat_date.strftime('%d/%m/%Y')}. "
                      f"2º Cio previsto: {(heat_date + datetime.timedelta(days=21)).strftime('%d/%m/%Y')}. "
                      f"3º Cio (Cobertura) previsto: {(heat_date + datetime.timedelta(days=42)).strftime('%d/%m/%Y')}.",
            data_evento=heat_date,
            matriz=animal,
            metadata={
                'cio1': str(heat_date),
                'cio2_previsto': str(heat_date + datetime.timedelta(days=21)),
                'cio3_previsto': str(heat_date + datetime.timedelta(days=42)),
            }
        )

        heats = HeatRecord.objects.filter(animal=animal).order_by('heat_number')
        serializer = HeatRecordSerializer(heats, many=True)
        return Response({
            "message": translate_message("Cio registrado com sucesso. Previsões geradas automaticamente."),
            "heat_records": serializer.data,
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='heat-history')
    def heat_history(self, request, pk=None):
        """Retorna o histórico de cios do animal."""
        animal = self.get_object()
        heats = HeatRecord.objects.filter(animal=animal).order_by('heat_number')
        serializer = HeatRecordSerializer(heats, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['get'], url_path='mobile-discard')
    def mobile_discard(self, request, pk=None):
        from . import mobile_swine_reproduction
        return Response(mobile_swine_reproduction.options(request.user, pk, request.query_params, "discard"))

    @action(detail=True, methods=['post'], url_path='descartar-matriz')
    def descartar_matriz(self, request, pk=None):
        if request.query_params.get('view') == 'mobile':
            from . import mobile_swine_reproduction
            values = mobile_swine_reproduction.DiscardInput(data=request.data)
            values.is_valid(raise_exception=True)
            receipt, created = mobile_swine_reproduction.record(
                request.user, pk, request.query_params, "discard", values.validated_data,
            )
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        animal = self.get_object()
        data_descarte = request.data.get('data_descarte', timezone.now().date())
        motivo = request.data.get('motivo', '')
        peso = request.data.get('peso')
        valor_venda = request.data.get('valor_venda')
        tipo_descarte = request.data.get('tipo_descarte', 'OUTRO')
        observacao = request.data.get('observacao', '')

        status_map = {
            'VENDA': AnimalBatch.Status.SOLD,
            'MORTE': AnimalBatch.Status.DEAD,
            'DESCARTE_SANITARIO': AnimalBatch.Status.DEAD,
            'BAIXA_PRODUTIVA': AnimalBatch.Status.FINISHED,
        }
        animal.status = status_map.get(tipo_descarte, AnimalBatch.Status.FINISHED)
        animal.reproductive_status = ''
        animal.save(update_fields=['status', 'reproductive_status'])

        HistoricoEvento.objects.create(
            farm=animal.farm,
            tipo_evento='Descarte',
            descricao=f"Motivo: {motivo} | Tipo: {tipo_descarte} | Obs: {observacao}",
            data_evento=data_descarte,
            matriz=animal,
            metadata={
                'peso': peso,
                'valor_venda': valor_venda,
                'tipo_descarte': tipo_descarte,
                'motivo': motivo
            }
        )
        return Response({"message": translate_message("Matriz descartada com sucesso"), "status": animal.status})

    @action(detail=True, methods=['get'], url_path='full-history')
    def full_history(self, request, pk=None):
        animal = self.get_object()
        events = build_animal_history(animal)
        return Response(events)


@operator_scoped
class MatingViewSet(viewsets.ModelViewSet):
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = MatingSerializer

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            return Mating.objects.filter(female__farm__organization=user.organization)
        return Mating.objects.none()


@operator_scoped
class PregnancyViewSet(viewsets.ModelViewSet):
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = PregnancySerializer

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            queryset = Pregnancy.objects.filter(female__farm__organization=user.organization)
            species = self.request.query_params.get('species')
            if species:
                queryset = queryset.filter(female__species__code=species)
            return queryset
        return Pregnancy.objects.none()

    @action(detail=True, methods=['get'], url_path='mobile-birth')
    def mobile_birth(self, request, pk=None):
        from . import mobile_swine_birth
        return Response(mobile_swine_birth.context(request.user, pk, request.query_params)[2])

    @action(detail=True, methods=['post'], url_path='record-birth')
    def record_birth(self, request, pk=None):
        if request.query_params.get('view') != 'mobile':
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        from . import mobile_swine_birth
        values = mobile_swine_birth.Input(data=request.data)
        values.is_valid(raise_exception=True)
        receipt, created = mobile_swine_birth.record(request.user, pk, request.query_params, values.validated_data)
        return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @action(detail=True, methods=['get'], url_path='mobile-loss')
    def mobile_loss(self, request, pk=None):
        from . import mobile_swine_reproduction
        return Response(mobile_swine_reproduction.options(request.user, pk, request.query_params, "loss"))

    @action(detail=True, methods=['post'], url_path='registrar-perda')
    @transaction.atomic
    def registrar_perda(self, request, pk=None):
        if request.query_params.get('view') == 'mobile':
            from . import mobile_swine_reproduction
            values = mobile_swine_reproduction.LossInput(data=request.data)
            values.is_valid(raise_exception=True)
            receipt, created = mobile_swine_reproduction.record(
                request.user, pk, request.query_params, "loss", values.validated_data,
            )
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        pregnancy = self.get_object()
        if pregnancy.female.species.code == 'suinos':
            pregnancy = Pregnancy.objects.select_for_update().get(pk=pregnancy.pk)
            if pregnancy.status != Pregnancy.Status.ONGOING:
                return Response({"detail": "A gestação já foi encerrada."}, status=status.HTTP_409_CONFLICT)
        data = request.data.get('data', timezone.now().date())
        tipo_perda = request.data.get('tipo_perda', 'ABORTO')
        observacao = request.data.get('observacao', '')

        pregnancy.status = 'failed'
        pregnancy.save(update_fields=['status'])

        female = pregnancy.female
        if tipo_perda in ('RETORNO_CIO', 'REABSORCAO'):
            female.reproductive_status = Animal.ReproductiveStatus.AGUARDANDO_COBERTURA
        else:
            female.reproductive_status = Animal.ReproductiveStatus.VAZIA
        female.save(update_fields=['reproductive_status'])

        HistoricoEvento.objects.create(
            farm=female.farm,
            tipo_evento='Perda Gestacional',
            descricao=f"Tipo: {tipo_perda} | Obs: {observacao}",
            data_evento=data,
            matriz=female,
            metadata={'tipo_perda': tipo_perda}
        )
        return Response({"message": translate_message("Perda gestacional registrada.")})


@operator_scoped
class BirthViewSet(viewsets.ModelViewSet):
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = BirthSerializer

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            queryset = Birth.objects.filter(female__farm__organization=user.organization)
            species = self.request.query_params.get('species')
            if species:
                queryset = queryset.filter(female__species__code=species)
            return queryset
        return Birth.objects.none()

    def perform_create(self, serializer):
        birth = serializer.save()
        HistoricoEvento.objects.create(
            farm=birth.female.farm,
            tipo_evento='Parto',
            descricao=f"Nascidos: {birth.total_born} (Vivos: {birth.live_born}, Óbitos: {birth.stillborn})",
            data_evento=birth.birth_date,
            matriz=birth.female,
            metadata={
                'birth_id': str(birth.id),
                'live_born': birth.live_born,
                'stillborn': birth.stillborn,
                'mummified': birth.mummified,
                'total_born': birth.total_born,
                'avg_weight_kg': str(birth.avg_weight_kg) if birth.avg_weight_kg else None,
                'expected_weaning_days': birth.expected_weaning_days,
                'expected_weaning_date': str(
                    birth.birth_date + datetime.timedelta(days=birth.expected_weaning_days)
                ),
            }
        )

    @action(detail=True, methods=['get'], url_path='mobile-weaning')
    def mobile_weaning(self, request, pk=None):
        from . import mobile_swine_reproduction
        return Response(mobile_swine_reproduction.options(request.user, pk, request.query_params, "weaning"))

    @action(detail=True, methods=['post'], url_path='desmamar')
    def desmamar(self, request, pk=None):
        if request.query_params.get('view') == 'mobile':
            from . import mobile_swine_reproduction
            values = mobile_swine_reproduction.LitterWeaningInput(data=request.data)
            values.is_valid(raise_exception=True)
            receipt, created = mobile_swine_reproduction.record(
                request.user, pk, request.query_params, "weaning", values.validated_data,
            )
            return Response(receipt, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        birth = self.get_object()
        try:
            weaning_date = datetime.date.fromisoformat(request.data['weaning_date'])
            quantity = int(request.data['weaned_quantity'])
            weight = request.data.get('avg_weaning_weight_kg')
            weight = Decimal(str(weight)) if weight not in (None, '') else None
            notice_days = request.data.get('next_mating_notice_days')
            notice_days = int(notice_days) if notice_days not in (None, '') else None
            from .services import wean_birth
            litter, batch = wean_birth(
                birth,
                weaning_date=weaning_date,
                weaned_quantity=quantity,
                avg_weaning_weight_kg=weight,
                weaning_type=request.data.get('weaning_type', 'total'),
                batch_code=request.data.get('batch_code', ''),
                next_mating_notice_days=notice_days,
            )
        except (KeyError, TypeError, ValueError) as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({
            'litter': LitterSerializer(litter).data,
            'batch': AnimalBatchSerializer(batch).data,
        })

    @action(detail=True, methods=['post'], url_path='registrar-mortalidade')
    @transaction.atomic
    def registrar_mortalidade(self, request, pk=None):
        # ``batch`` é opcional. No PostgreSQL, FOR UPDATE não pode bloquear o
        # lado anulável do LEFT JOIN criado por select_related('batch').
        birth = Birth.objects.select_for_update().select_related(
            'female__farm'
        ).get(pk=self.get_object().pk)
        data = request.data.get('data', timezone.now().date())
        try:
            quantidade = int(request.data.get('quantidade', 1))
        except (TypeError, ValueError):
            return Response(
                {"error": translate_message("Informe uma quantidade válida.")},
                status=status.HTTP_400_BAD_REQUEST,
            )
        causa = request.data.get('causa', 'DESCONHECIDA')
        observacao = request.data.get('observacao', '')

        vivos_atual = birth.live_born - birth.mortality
        if quantidade < 1:
            return Response(
                {"error": translate_message("A quantidade deve ser maior que zero.")},
                status=status.HTTP_400_BAD_REQUEST
            )
        if quantidade > vivos_atual:
            return Response(
                {"error": f"Mortalidade ({quantidade}) não pode ser maior que leitões vivos ({vivos_atual})."},
                status=status.HTTP_400_BAD_REQUEST
            )

        from .services import ensure_birth_batch
        batch = ensure_birth_batch(birth)
        batch = AnimalBatch.objects.select_for_update().get(pk=batch.pk)
        if quantidade > batch.quantity:
            return Response(
                {"error": f"Mortalidade ({quantidade}) não pode ser maior que o saldo da leitegada ({batch.quantity})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        birth.mortality += quantidade
        birth.save(update_fields=['mortality'])
        batch.quantity -= quantidade
        batch.save(update_fields=['quantity'])

        HistoricoEvento.objects.create(
            farm=birth.female.farm,
            tipo_evento='Mortalidade Maternidade',
            descricao=f"Qtd: {quantidade} | Causa: {causa} | Obs: {observacao}",
            data_evento=data,
            matriz=birth.female,
            metadata={'quantidade': quantidade, 'causa': causa}
        )
        return Response({
            "message": translate_message("Mortalidade registrada."),
            "mortality": birth.mortality,
            "live_piglets": max(0, birth.live_born - birth.mortality),
            "batch_quantity": batch.quantity,
        })

    @action(detail=True, methods=['post'], url_path='registrar-procedimento')
    @transaction.atomic
    def registrar_procedimento(self, request, pk=None):
        birth = self.get_object()
        data = request.data.get('data', timezone.now().date())
        tipo = request.data.get('tipo', 'OBSERVACAO_GERAL')
        observacao = request.data.get('observacao', '')

        if tipo == 'TRANSFERENCIA_LEITAO':
            quantidade = request.data.get('quantidade')
            origem_identifier = request.data.get('origem_identifier', birth.female.identifier)
            destino_birth_id = request.data.get('destino_birth_id')
            destino_identifier = request.data.get('destino_identifier', '')
            qtd = int(quantidade or 0)
            vivos_origem = birth.live_born - birth.mortality
            if qtd < 1:
                return Response(
                    {"error": translate_message("A quantidade transferida deve ser maior que zero.")},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if qtd > vivos_origem:
                return Response(
                    {"error": f"Transferência ({qtd}) excede leitões vivos na origem ({vivos_origem})."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            destino_queryset = self.get_queryset().filter(
                female__farm=birth.female.farm,
                female__status=AnimalBatch.Status.ACTIVE,
            ).filter(maternity_open()).order_by('-birth_date')
            if destino_birth_id:
                destino_birth = destino_queryset.filter(pk=destino_birth_id).first()
            else:
                destino_birth = destino_queryset.filter(
                    female__identifier__iexact=str(destino_identifier).strip()
                ).first()
            if not destino_birth:
                return Response(
                    {"error": translate_message("Selecione uma matriz de destino que esteja na maternidade.")},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if destino_birth.pk == birth.pk:
                return Response(
                    {"error": translate_message("A matriz de destino deve ser diferente da matriz de origem.")},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            destino_identifier = destino_birth.female.identifier
            
            birth.live_born -= qtd
            birth.save(update_fields=['live_born'])
            
            destino_birth.live_born += qtd
            destino_birth.save(update_fields=['live_born'])
            
            from .services import ensure_birth_batch
            batch_origem = ensure_birth_batch(birth)
            batch_origem = AnimalBatch.objects.select_for_update().get(pk=batch_origem.pk)
            batch_origem.quantity -= qtd
            batch_origem.save(update_fields=['quantity'])
            
            batch_destino = ensure_birth_batch(destino_birth)
            batch_destino = AnimalBatch.objects.select_for_update().get(pk=batch_destino.pk)
            batch_destino.quantity += qtd
            batch_destino.save(update_fields=['quantity'])

            HistoricoEvento.objects.create(
                farm=destino_birth.female.farm,
                tipo_evento='Procedimento Maternidade',
                descricao=f"Recebimento de {qtd} leitões transferidos da matriz {origem_identifier}",
                data_evento=data,
                matriz=destino_birth.female,
                metadata={
                    'tipo': 'RECEBIMENTO_TRANSFERENCIA',
                    'birth_id': str(destino_birth.id),
                    'quantidade': qtd,
                    'origem_identifier': origem_identifier,
                    'destino_identifier': destino_identifier,
                }
            )

            HistoricoEvento.objects.create(
                farm=birth.female.farm,
                tipo_evento='Procedimento Maternidade',
                descricao=f"Transferência de {qtd} leitões para matriz {destino_identifier or 'N/A'}",
                data_evento=data,
                matriz=birth.female,
                metadata={
                    'tipo': tipo,
                    'birth_id': str(birth.id),
                    'quantidade': qtd,
                    'destino_identifier': destino_identifier,
                    'origem_identifier': origem_identifier,
                }
            )
            return Response({"message": translate_message("Transferência registrada com sucesso.")})

        elif tipo in ('APLICACAO_MEDICAMENTO', 'APLICACAO_VACINA'):
            from apps.inventory.models import ItemEstoque
            from .services import ensure_birth_batch
            permitidas = ({'vacina', 'medicamento_vacina'} if tipo == 'APLICACAO_VACINA'
                          else {'medicamento', 'medicamento_vacina'})
            vivos_atual = max(0, birth.live_born - birth.mortality)
            try:
                animal_count = int(request.data.get('animal_count') or vivos_atual)
            except (ValueError, TypeError):
                return Response(
                    {"error": translate_message("Informe uma quantidade de animais válida.")},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if animal_count < 1 or animal_count > vivos_atual:
                return Response(
                    {"error": f"A quantidade deve ficar entre 1 e {vivos_atual} leitões vivos."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            raw_applications = request.data.get('applications')
            if isinstance(raw_applications, str):
                try:
                    raw_applications = json.loads(raw_applications)
                except json.JSONDecodeError:
                    raw_applications = None
            if not raw_applications:
                # Compatibilidade com clientes anteriores à lista dinâmica.
                raw_applications = [{
                    'inventory_item': request.data.get('inventory_item'),
                    'dose_per_animal': request.data.get('dose_per_animal'),
                }]
            if not isinstance(raw_applications, list):
                return Response(
                    {"error": translate_message("A lista de medicamentos ou vacinas é inválida.")},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            applications = []
            for index, application in enumerate(raw_applications, start=1):
                try:
                    item = ItemEstoque.objects.get(
                        id=application.get('inventory_item'),
                        organization=request.user.organization,
                        ativo=True,
                    )
                    dose_per_animal = Decimal(str(application.get('dose_per_animal', '')))
                except (ItemEstoque.DoesNotExist, ValueError, TypeError, ArithmeticError, AttributeError):
                    return Response(
                        {"error": f"Revise o produto e a dose da aplicação {index}."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                categorias = set(item.categorias or []) | {item.categoria}
                if not categorias.intersection(permitidas):
                    return Response(
                        {"error": f"O item da aplicação {index} não corresponde ao tipo selecionado."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if dose_per_animal <= 0:
                    return Response(
                        {"error": f"A dose da aplicação {index} deve ser maior que zero."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                applications.append((item, dose_per_animal))

            motivo = request.data.get('motivo', '')
            responsavel = request.data.get('responsavel', '')
            batch = ensure_birth_batch(birth)
            results = []
            for item, dose_per_animal in applications:
                quantidade_estoque = (dose_per_animal * animal_count).quantize(Decimal("0.01"))
                dosagem = f"{dose_per_animal} {item.unidade_medida}/animal"
                _dar_baixa_aplicacao_coletiva(
                    item, quantidade_estoque, request.user,
                    f"{item.nome} aplicado em {animal_count} leitões da matriz {birth.female.identifier}",
                    farm=birth.female.farm,
                )
                med = LitterMedication.objects.create(
                    birth=birth, batch=batch, inventory_item=item,
                    medicamento=item.nome, dosagem=dosagem,
                    animal_count=animal_count, inventory_quantity=quantidade_estoque,
                    data_aplicacao=data, motivo=motivo, responsavel=responsavel,
                    notes=observacao,
                )
                HistoricoEvento.objects.create(
                    farm=birth.female.farm,
                    tipo_evento='Vacinação Maternidade' if tipo == 'APLICACAO_VACINA' else 'Medicação Maternidade',
                    descricao=f"Produto: {item.nome} | Dosagem: {dosagem} | Motivo: {motivo} | Responsável: {responsavel}",
                    data_evento=data, matriz=birth.female, lote=batch,
                    metadata={
                        'tipo': tipo, 'medicamento': item.nome, 'dosagem': dosagem,
                        'inventory_item_id': str(item.id), 'animal_count': animal_count,
                        'inventory_quantity': str(quantidade_estoque), 'motivo': motivo,
                        'responsavel': responsavel, 'litter_medication_id': str(med.id),
                    },
                )
                results.append({
                    "inventory_item": str(item.id), "name": item.nome,
                    "inventory_quantity": str(quantidade_estoque),
                    "inventory_unit": item.unidade_medida,
                })
            return Response({
                "message": f"{len(results)} aplicação(ões) registrada(s) e estoque atualizado.",
                "applications": results,
            })

        else:
            # Outros tipos genéricos
            quantidade = request.data.get('quantidade')
            HistoricoEvento.objects.create(
                farm=birth.female.farm,
                tipo_evento='Procedimento Maternidade',
                descricao=f"Tipo: {tipo} | Obs: {observacao}",
                data_evento=data,
                matriz=birth.female,
                metadata={'tipo': tipo, 'quantidade': quantidade}
            )
            return Response({"message": translate_message("Procedimento registrado.")})

    @action(detail=False, methods=['post'])
    def batch_wean(self, request):
        birth_ids = request.data.get('birth_ids', [])
        weaned_quantity = request.data.get('weaned_quantity')
        if not birth_ids:
            return Response({"error": translate_message("Nenhum parto selecionado.")}, status=status.HTTP_400_BAD_REQUEST)

        births = self.get_queryset().filter(id__in=birth_ids)
        now = timezone.now().date()
        weaned = 0
        for b in births:
            litter, created = Litter.objects.get_or_create(
                birth=b,
                defaults={'weaned_quantity': weaned_quantity or b.live_born, 'weaning_date': now}
            )
            if not created:
                litter.weaning_date = now
                if weaned_quantity is not None:
                    litter.weaned_quantity = weaned_quantity
                litter.save()

            # Mover a mãe para Aguardando Cobertura após desmame
            female = b.female
            female.reproductive_status = Animal.ReproductiveStatus.AGUARDANDO_COBERTURA
            female.previous_phase = ''  # limpar fase anterior
            female.save(update_fields=['reproductive_status', 'previous_phase'])

            # Mover o lote (AnimalBatch) para a fase de Creche e congelar maternidade
            if b.batch:
                from decimal import Decimal
                from .models import BatchPhaseHistory
                from .services import open_batch_phase, record_maternity_exit_on_weaning

                batch = b.batch
                weaned_qty = litter.weaned_quantity or b.live_born
                weaning_weight = litter.avg_weaning_weight_kg

                if not BatchPhaseHistory.objects.filter(batch=batch, phase='maternidade').exists():
                    BatchPhaseHistory.objects.create(
                        batch=batch,
                        phase='maternidade',
                        quantity=b.live_born,
                        avg_weight_kg=b.avg_weight_kg or batch.avg_weight_kg,
                        entry_date=b.birth_date or batch.entry_date,
                    )

                record_maternity_exit_on_weaning(
                    batch,
                    now,
                    weaned_quantity=weaned_qty,
                    avg_weaning_weight_kg=Decimal(str(weaning_weight)) if weaning_weight else None,
                )

                batch.phase = 'creche'
                batch.entry_date = now
                batch.quantity = weaned_qty
                if weaning_weight is not None:
                    batch.avg_weight_kg = weaning_weight
                batch.save(update_fields=['phase', 'entry_date', 'quantity', 'avg_weight_kg'])
                open_batch_phase(
                    batch,
                    'creche',
                    now,
                    quantity=weaned_qty,
                    avg_weight_kg=weaning_weight,
                )

            HistoricoEvento.objects.create(
                farm=b.female.farm,
                tipo_evento='Desmame',
                descricao=f"Qtd: {litter.weaned_quantity} leitões | Peso médio: {litter.avg_weaning_weight_kg or 'N/A'} kg",
                data_evento=now,
                matriz=b.female,
                metadata={
                    'weaned_quantity': litter.weaned_quantity,
                    'avg_weaning_weight_kg': str(litter.avg_weaning_weight_kg) if litter.avg_weaning_weight_kg else None,
                    'weaning_date': str(now),
                }
            )

            weaned += 1
        return Response({"message": f"{weaned} leitegada(s) desmamada(s) com sucesso."})


@operator_scoped
class LitterViewSet(viewsets.ModelViewSet):
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = LitterSerializer

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            return Litter.objects.filter(birth__female__farm__organization=user.organization)
        return Litter.objects.none()


@operator_scoped
class IncubationViewSet(viewsets.ModelViewSet):
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = IncubationSerializer

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            from .models import Incubation
            return Incubation.objects.filter(farm__organization=user.organization)
        from .models import Incubation
        return Incubation.objects.none()


@operator_scoped
class ReproductionDashboardView(APIView):
    """
    Endpoint for reproduction dashboard data.
    """
    def get(self, request, *args, **kwargs):
        species_code = request.query_params.get('species', 'suinos')
        user = request.user
        
        if not (user.is_authenticated and hasattr(user, 'organization')):
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)
            
        farm_filter = {'farm__organization': user.organization}
        
        if species_code == 'aves':
            from .models import AnimalBatch, Incubation
            batches = AnimalBatch.objects.filter(**farm_filter, species__code='aves')
            incubations = Incubation.objects.filter(batch__farm__organization=user.organization, batch__species__code=species_code)
            
            return Response({
                "species": species_code,
                "status": "connected",
                "kpis": {
                    "lotes": batches.count(),
                    "incubacoes_ativas": incubations.filter(status='incubating').count(),
                    "ovos_incubados": sum([i.eggs_incubated for i in incubations.filter(status='incubating')])
                },
                "message": translate_message("Dados de aves carregados com sucesso.")
            }, status=status.HTTP_200_OK)

        # For Suínos and Bovinos
        animals = Animal.objects.filter(**farm_filter, species__code=species_code)
        
        young_female_category = 'Marrã' if species_code == 'suinos' else 'Novilha'
        # A dashboard representa fases operacionais. Uma marrã coberta/gestante
        # pertence à fase de gestação e não deve permanecer simultaneamente no
        # total da fase Marrãs.
        marras_count = animals.filter(
            category=young_female_category,
            reproductive_status__in=[
                Animal.ReproductiveStatus.VAZIA,
                Animal.ReproductiveStatus.EM_PREPARO,
                Animal.ReproductiveStatus.PRONTA,
                Animal.ReproductiveStatus.AGUARDANDO_COBERTURA,
            ],
        ).count()
        matrizes_ativas = animals.filter(category='Matriz' if species_code == 'suinos' else 'Vaca', status='active').count()
        reprodutores_count = animals.filter(category='Cachaço' if species_code == 'suinos' else 'Touro', status='active').count()
        gestantes = animals.filter(reproductive_status=Animal.ReproductiveStatus.GESTANTE).count()
        aguardando_cobertura = animals.filter(reproductive_status=Animal.ReproductiveStatus.AGUARDANDO_COBERTURA).count()
        
        # Leitoes / Bezerros (Partos do mes)
        now = timezone.now()
        start_of_month = now.replace(day=1, hour=0, minute=0, second=0)
        
        births = Birth.objects.filter(female__farm__organization=user.organization, female__species__code=species_code, birth_date__gte=start_of_month)
        birth_totals = births.aggregate(
            live=Sum('live_born'), stillborn=Sum('stillborn'), mummified=Sum('mummified')
        )
        nascidos_mes = sum(value or 0 for value in birth_totals.values())
        
        # Tx Prenhez simplificada: Gestantes / (Matrizes Ativas) * 100
        tx_prenhez = 0
        total_produtivas = matrizes_ativas + marras_count
        if total_produtivas > 0:
            tx_prenhez = int((gestantes / total_produtivas) * 100)
            
        # IA Alerts (Simple rules)
        alerts = _heat_prediction_alerts(user.organization, species_code)
        alerts.extend(_scheduled_reproductive_alerts(user.organization, species_code))
        alerts.extend(_expected_birth_alerts(user.organization, species_code))
        alerts.extend(_piglet_iron_alerts(user.organization, species_code))
        alert_deadline = (timezone.localdate() + datetime.timedelta(days=3)).isoformat()
        if request.query_params.get("include_all_alerts") == "true":
            from .operational_alerts import operational_alerts
            alerts = operational_alerts(user.organization, species_code)
        else:
            alerts = [alert for alert in alerts if alert.get("due_date") and alert["due_date"] <= alert_deadline]
        ai_suggestions = []
        
        # Check close births
        close_pregnancies = Pregnancy.objects.filter(
            female__farm__organization=user.organization, 
            female__species__code=species_code,
            status='ongoing',
            expected_birth_date__lte=timezone.localdate() + datetime.timedelta(days=3)
        )
        if close_pregnancies.exists():
            text = "Prepare o setor de maternidade para os partos iminentes."
            pregnancy_signature = ",".join(
                str(value) for value in close_pregnancies.order_by("id").values_list("id", flat=True)
            )
            ai_suggestions.append({
                "text": text,
                "alert_key": _operational_alert_key(
                    species_code, "maternity-preparation", text, pregnancy_signature
                ),
            })
        
        # Check delayed matings
        empty_matrizes = animals.filter(reproductive_status=Animal.ReproductiveStatus.VAZIA)
        if empty_matrizes.count() > 5:
             ai_suggestions.append({"text": f"Há {empty_matrizes.count()} matrizes vazias. Revise o manejo reprodutivo."})

        for alert in alerts:
            alert.setdefault(
                "alert_key",
                _operational_alert_key(species_code, "alert", alert["text"]),
            )
        for suggestion in ai_suggestions:
            suggestion.setdefault(
                "alert_key",
                _operational_alert_key(species_code, "suggestion", suggestion["text"]),
            )

        acknowledged_keys = set(
            AcknowledgedOperationalAlert.objects.filter(
                user=user,
                organization=user.organization,
                alert_key__in=[
                    item["alert_key"] for item in [*alerts, *ai_suggestions]
                ],
            ).values_list("alert_key", flat=True)
        )
        alerts = [item for item in alerts if item["alert_key"] not in acknowledged_keys]
        ai_suggestions = [
            item for item in ai_suggestions if item["alert_key"] not in acknowledged_keys
        ]

        from apps.notifications.services import NotificationService
        from apps.notifications.categories import category_policy
        notifications_enabled = NotificationService.should_notify(user, "animal", "animal_cycle") and category_policy("animal_cycle").in_app_enabled

        return Response({
            "species": species_code,
            "status": "connected",
            "kpis": {
                "marras": marras_count,
                "matrizes_ativas": matrizes_ativas,
                "reprodutores": reprodutores_count,
                "gestantes": gestantes,
                "aguardando_cobertura": aguardando_cobertura,
                "nascidos_mes": nascidos_mes,
                "tx_prenhez": f"{tx_prenhez}%"
            },
            "notifications_enabled": notifications_enabled,
            "alerts": [{**item, "category": "animal_cycle"} for item in alerts],
            "aiSuggestions": ai_suggestions,
            "message": translate_message("Dashboard API is connected.")
        }, status=status.HTTP_200_OK)


@operator_scoped
class AcknowledgeOperationalAlertView(APIView):
    def post(self, request):
        organization = getattr(request.user, "organization", None)
        if not request.user.is_authenticated or not organization:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        alert_key = str(request.data.get("alert_key", "")).strip()
        alert_text = str(request.data.get("alert_text", "")).strip()[:500]
        if len(alert_key) != 64 or any(char not in "0123456789abcdef" for char in alert_key):
            return Response(
                {"alert_key": "Chave de alerta inválida."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        AcknowledgedOperationalAlert.objects.get_or_create(
            user=request.user,
            organization=organization,
            alert_key=alert_key,
            defaults={"alert_text": alert_text},
        )
        return Response({"detail": translate_message("Alerta confirmado.")}, status=status.HTTP_200_OK)


@operator_scoped
class SpeciesSummaryView(APIView):
    """Small, tenant-safe summary used by each livestock module landing page."""

    def get(self, request):
        organization = getattr(request.user, "organization", None)
        if not request.user.is_authenticated or not organization:
            return Response({"error": "Unauthorized"}, status=status.HTTP_401_UNAUTHORIZED)

        species_code = request.query_params.get("species", "suinos")
        base_filter = {"farm__organization": organization, "species__code": species_code}

        active_batches = AnimalBatch.objects.filter(
            **base_filter, status=AnimalBatch.Status.ACTIVE
        ).exclude(
            phase=AnimalBatch.Phase.GESTACAO_MATERNIDADE,
            category=AnimalBatch.Category.LEITAO,
            origin=AnimalBatch.Origin.BORN,
        )
        # An individual linked to a batch is already represented by that batch quantity.
        standalone_animals = Animal.objects.filter(
            **base_filter, status=AnimalBatch.Status.ACTIVE, batch__isnull=True
        )
        batch_total = active_batches.aggregate(total=Sum("quantity"))["total"] or 0

        female_categories = [AnimalBatch.Category.MATRIZ]
        if species_code == "bovinos":
            female_categories.append(AnimalBatch.Category.VACA)
        active_females = (
            active_batches.filter(category__in=female_categories).aggregate(total=Sum("quantity"))["total"] or 0
        ) + standalone_animals.filter(category__in=female_categories).count()

        reproductive_actions = 0
        if species_code in {"suinos", "bovinos"}:
            reproductive_actions = len(_heat_prediction_alerts(organization, species_code))
            reproductive_actions += len(_scheduled_reproductive_alerts(organization, species_code))
            reproductive_actions += len(_expected_birth_alerts(organization, species_code))
            if standalone_animals.filter(
                reproductive_status=Animal.ReproductiveStatus.AGUARDANDO_COBERTURA
            ).exists():
                reproductive_actions += 1

        from apps.inventory.models import ConsumoRacao, MovimentacaoEstoque
        month_start = timezone.localdate().replace(day=1)
        species_codes = ["suino", "suinos"] if species_code in {"suino", "suinos"} else [species_code]
        feed_consumption = ConsumoRacao.objects.filter(
            organization=organization,
            data_inicio__gte=month_start,
            data_inicio__lte=timezone.localdate(),
        ).filter(
            Q(lote_animal__species__code__in=species_codes)
            | Q(animais__species__code__in=species_codes)
        ).distinct()
        feed_totals = feed_consumption.aggregate(
            quantity=Sum("quantidade"), cost=Sum("custo_total")
        )
        semen_movements = MovimentacaoEstoque.objects.filter(
            item__organization=organization,
            item__categoria="semen",
            tipo="consumo",
            data_movimentacao__date__gte=month_start,
            data_movimentacao__date__lte=timezone.localdate(),
        ).select_related("item", "lote")
        semen_quantity = Decimal("0")
        semen_cost = Decimal("0")
        for movement in semen_movements:
            unit_cost = (
                movement.lote.custo_unitario
                if movement.lote and movement.lote.custo_unitario is not None
                else movement.item.custo_medio
            ) or Decimal("0")
            semen_quantity += movement.quantidade
            semen_cost += movement.quantidade * unit_cost

        return Response({
            "species": species_code,
            "total_animals": int(batch_total) + standalone_animals.count(),
            "active_females": int(active_females),
            "active_alerts": reproductive_actions,
            "feed_consumed_month": float(feed_totals["quantity"] or 0),
            "feed_cost_month": float(feed_totals["cost"] or 0),
            "semen_doses_month": float(semen_quantity),
            "semen_cost_month": float(semen_cost),
        })


@operator_scoped
class VaccinationRecordViewSet(viewsets.ModelViewSet):
    @action(detail=False, methods=['get'], url_path='mobile-options')
    def mobile_options(self, request):
        from .mobile_clinic import authorize
        authorize(request.user)
        from django.conf import settings
        return Response({'today':str(timezone.localdate()),'timezone':settings.TIME_ZONE,'dose_types':[{'value':value,'label':label} for value,label in VaccinationRecord.DoseType.choices]})

    @action(detail=False, methods=['get'], url_path='mobile-targets')
    def mobile_targets(self, request):
        from . import mobile_vaccination as vaccine
        values=vaccine.Query(data=request.query_params);values.is_valid(raise_exception=True)
        page=self.paginate_queryset(vaccine.targets(request.user,values.validated_data))
        return self.get_paginated_response([vaccine.target_data(obj,values.validated_data['kind']) for obj in page])

    @action(detail=False, methods=['get'], url_path='mobile-vaccines')
    def mobile_vaccines(self, request):
        from . import mobile_vaccination as vaccine
        values=vaccine.Query(data=request.query_params);values.is_valid(raise_exception=True)
        page=self.paginate_queryset(vaccine.catalog(request.user,values.validated_data))
        return self.get_paginated_response([vaccine.vaccine_data(obj) for obj in page])

    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    def get_serializer_class(self):
        from .serializers import VaccinationRecordSerializer
        return VaccinationRecordSerializer

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            queryset = VaccinationRecord.objects.filter(
                farm__organization=user.organization
            ).select_related('species', 'vaccine_item', 'animal', 'batch')
            species = self.request.query_params.get('species')
            if species:
                queryset = queryset.filter(species__code=species)
            return queryset
        return VaccinationRecord.objects.none()

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        mode=request.query_params.get('view')
        if mode in ('mobile-preview','mobile-confirm'):
            from . import mobile_vaccination as vaccine
            vaccine.writable(request.user)
            if mode=='mobile-preview':
                values=vaccine.Input(data=request.data);values.is_valid(raise_exception=True)
                return Response(vaccine.preview(request.user,values.validated_data))
            values=vaccine.ConfirmInput(data=request.data);values.is_valid(raise_exception=True)
            return Response(vaccine.confirm(request.user,values.validated_data['preview_token']),status=201)
        data = request.data.copy()
        
        # Resolve animal from animal_identifier (if passed)
        animal_identifier = data.get('animal_identifier')
        if animal_identifier:
            try:
                from .models import Animal
                animal = Animal.objects.filter(
                    identifier=animal_identifier,
                    farm__organization=request.user.organization
                ).first()
                if animal:
                    data['animal'] = animal.id
                    data['farm'] = animal.farm.id
                    data['species'] = animal.species.id
                else:
                    return Response(
                        {"detail": f"Animal com brinco '{animal_identifier}' não foi encontrado."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except Exception as e:
                return Response(
                    {"detail": f"Erro ao buscar animal: {str(e)}"},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Resolve batch from batch_code (if passed)
        batch_code = data.get('batch_code')
        if batch_code and not data.get('animal'):
            try:
                from .models import AnimalBatch
                batch = AnimalBatch.objects.filter(
                    batch_code=batch_code,
                    farm__organization=request.user.organization
                ).first()
                if batch:
                    data['batch'] = batch.id
                    data['farm'] = batch.farm.id
                    data['species'] = batch.species.id
                else:
                    return Response(
                        {"detail": f"Lote com código '{batch_code}' não foi encontrado."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except Exception as e:
                return Response(
                    {"detail": f"Erro ao buscar lote: {str(e)}"},
                    status=status.HTTP_400_BAD_REQUEST
                )
                
        # Set default farm if neither animal nor batch is specified
        if not data.get('farm'):
            from farms.models import Farm
            first_farm = Farm.objects.filter(organization=request.user.organization).first()
            if first_farm:
                data['farm'] = first_farm.id
                from .models import Species
                suinos_sp = Species.objects.filter(code='suinos').first()
                if suinos_sp:
                    data['species'] = suinos_sp.id
        
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)

        # Registrar no histórico operacional
        record = serializer.instance
        if record.animal:
            HistoricoEvento.objects.create(
                farm=record.farm,
                tipo_evento='Vacinação',
                descricao=f"Vacina: {record.vaccine_name} | Data: {record.application_date}",
                data_evento=record.application_date,
                matriz=record.animal,
                lote=record.batch,
                metadata={
                    'vacina': record.vaccine_name,
                    'dosagem_ml': str(record.dosage_ml) if record.dosage_ml else None,
                    'dose_type': record.dose_type,
                }
            )

        # Baixa de estoque e snapshot do custo real
        if record.vaccine_item:
            target_desc = record.animal.identifier if record.animal else record.batch.batch_code if record.batch else "desconhecido"
            _, custo_real = _dar_baixa_vacina(record.vaccine_item, request.user, record.dosage_ml,
                              observacao=f"Vacinação de {target_desc}", farm=record.farm)
            record.inventory_cost_snapshot = custo_real
            record.save(update_fields=['inventory_cost_snapshot'])

        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)


@operator_scoped
class WeightRecordViewSet(viewsets.ModelViewSet):
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    def get_serializer_class(self):
        from .serializers import WeightRecordSerializer
        return WeightRecordSerializer

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            return WeightRecord.objects.filter(farm__organization=user.organization)
        return WeightRecord.objects.none()

    def perform_create(self, serializer):
        record = serializer.save()
        if record.animal:
            HistoricoEvento.objects.create(
                farm=record.farm,
                tipo_evento='Pesagem',
                descricao=f"Peso: {record.weight_kg} kg",
                data_evento=record.weighing_date,
                matriz=record.animal,
                metadata={'weight_kg': str(record.weight_kg)}
            )


@operator_scoped
class ClinicalRecordViewSet(viewsets.GenericViewSet):
    """Mobile health and vaccination listings (the web clinic and its consultations were removed).

    The route keeps its historical prefix (``clinical/records``) for app compatibility.
    """
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        return HealthRecord.objects.none()

    @action(detail=False, methods=['get'], url_path='mobile')
    def mobile(self, request):
        from . import mobile_clinic as clinic
        value=clinic.Query(data=request.query_params);value.is_valid(raise_exception=True)
        kind=value.validated_data['kind']
        page=self.paginate_queryset(clinic.rows(request.user,value.validated_data))
        return self.get_paginated_response([clinic.data(obj,kind) for obj in page])

    @action(detail=True, methods=['get'], url_path='mobile')
    def mobile_detail(self, request, pk=None):
        from . import mobile_clinic as clinic
        from django.shortcuts import get_object_or_404
        value=clinic.Query(data=request.query_params);value.is_valid(raise_exception=True)
        obj=get_object_or_404(clinic.rows(request.user,value.validated_data),pk=pk)
        return Response(clinic.data(obj,value.validated_data['kind'],detail=True))

    @action(detail=False, methods=['get'], url_path='mobile-options')
    def mobile_options(self, request):
        from . import mobile_clinic as clinic
        return Response(clinic.options(request.user))

    @action(detail=False, methods=['get'], url_path='mobile-animals')
    def mobile_animals(self, request):
        from . import mobile_clinic as clinic
        value=clinic.Query(data=request.query_params);value.is_valid(raise_exception=True)
        page=self.paginate_queryset(clinic.animals(request.user,value.validated_data))
        return self.get_paginated_response([clinic.animal_data(obj) for obj in page])


@operator_scoped
class HealthRecordViewSet(viewsets.ModelViewSet):
    @action(detail=False, methods=['get'], url_path='mobile-options')
    def mobile_options(self, request):
        from . import mobile_health
        return Response(mobile_health.options(request.user))

    @transaction.atomic
    def _mobile_create(self, request):
        from . import mobile_health
        mobile_health.writable(request.user)
        value = mobile_health.HealthInput(data=request.data, context={'request': request})
        value.is_valid(raise_exception=True)
        self.perform_create(value)
        return Response({'id': str(value.instance.pk)}, status=201)

    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    serializer_class = HealthRecordSerializer
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ['farm', 'treatment_type', 'animal']
    
    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and hasattr(user, 'organization'):
            return HealthRecord.objects.filter(farm__organization=user.organization)
        return HealthRecord.objects.none()

    def create(self, request, *args, **kwargs):
        if request.query_params.get('view') == 'mobile':
            return self._mobile_create(request)
        data = request.data.copy()
        
        # Resolve animal from animal_identifier
        animal_identifier = data.get('animal_identifier')
        if animal_identifier:
            try:
                from .models import Animal
                animal = Animal.objects.filter(
                    identifier=animal_identifier,
                    farm__organization=request.user.organization
                ).first()
                if animal:
                    data['animal'] = animal.id
                    data['farm'] = animal.farm.id
                else:
                    return Response(
                        {"detail": f"Animal com brinco '{animal_identifier}' não foi encontrado."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except Exception as e:
                return Response(
                    {"detail": f"Erro ao buscar animal: {str(e)}"},
                    status=status.HTTP_400_BAD_REQUEST
                )
                
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)
