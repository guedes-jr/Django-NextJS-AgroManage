"""Pecuária leiteira › Vendas: sale of one or more animals, history and undo (same revenue rule as the individual sale)."""
from decimal import Decimal, ROUND_DOWN

from django.db import transaction
from django.db.models import Q, Sum
from django.db.models.functions import Cast
from django.db.models import DecimalField
from django.db.models.fields.json import KT
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from common.pagination import StandardResultsPagination
from .cattle_serializers import past_date
from .cattle_views import CattlePermission
from .dairy_reproduction_commands import sell_animal
from .models import Animal, HistoricoEvento

SALE_EVENT = "Venda de Animais"
MAX_ANIMALS = 50
# Sale reasons of the prototype ("Motivo da venda"); "other" takes a free text.
REASONS = {
    "normal": "Venda normal", "cull": "Descarte", "low_production": "Baixa produção", "health": "Problema de saúde",
    "reproductive": "Problema reprodutivo (vaca vazia)", "surplus": "Excesso de animais", "age": "Idade avançada", "other": "Outro",
}
MANAGERS = {"admin", "manager"}


class SaleInput(serializers.Serializer):
    animals = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=MAX_ANIMALS)
    date = serializers.DateField(validators=[past_date])
    buyer = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    reason = serializers.ChoiceField(choices=list(REASONS))
    reason_other = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    notes = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")
    request_key = serializers.UUIDField()

    def validate(self, attrs):
        if len(set(attrs["animals"])) != len(attrs["animals"]):
            raise ValidationError({"animals": "Um animal aparece mais de uma vez."})
        if attrs["amount"] < Decimal("0.01") * len(attrs["animals"]):
            raise ValidationError({"amount": "O valor precisa cobrir ao menos R$ 0,01 por animal."})
        return attrs


class HistoryQuery(serializers.Serializer):
    farm = serializers.UUIDField(required=False)
    search = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")


def authorize(user):
    if getattr(user, "role", None) not in MANAGERS:
        raise PermissionDenied("Vendas e valores exigem gerente ou administrador.")


def reason_label(values):
    if values["reason"] == "other":
        return values["reason_other"].strip() or REASONS["other"]
    return REASONS[values["reason"]]


def sale_events(organization):
    """Individual dairy animal sales (lot sales have no animal and stay in the lot history)."""
    return HistoricoEvento.objects.filter(
        tipo_evento=SALE_EVENT, matriz__farm__organization=organization, metadata__mode="animal",
        matriz__species__code="bovinos", matriz__cattle_purpose__in=["dairy", "dual"],
    ).select_related("matriz", "matriz__farm", "matriz__batch", "matriz__cattle_profile")


@transaction.atomic
def sell(user, values):
    """Sell 1–50 animals at once: the total value is split evenly (the last animal takes the leftover cents)."""
    authorize(user)
    organization = user.organization
    key = str(values["request_key"])
    previous = sale_events(organization).filter(metadata__request_key=key)
    if previous.exists():
        return {"request_key": key, "animals": previous.count(), "amount": str(values["amount"]), "replayed": True}
    animals = list(Animal.objects.select_for_update(of=("self",)).filter(pk__in=values["animals"], farm__organization=organization).order_by("identifier", "id"))
    if len(animals) != len(values["animals"]):
        raise ValidationError({"animals": "Selecione animais ativos da organização."})
    count = len(animals)
    share = (values["amount"] / count).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
    reason = reason_label(values)
    notes = " · ".join(part for part in [f"Motivo: {reason}", values["notes"].strip()] if part)
    for index, animal in enumerate(animals):
        amount = values["amount"] - share * (count - 1) if index == count - 1 else share
        sell_animal(user, animal, {"date": values["date"], "buyer": values["buyer"].strip(), "amount": amount, "weight_kg": None,
                                   "price_per_kg": None, "due_date": None, "notes": notes[:2000], "reason": reason, "request_key": key})
    return {"request_key": key, "animals": count, "amount": str(values["amount"]), "replayed": False}


@transaction.atomic
def undo(user, event_id):
    """Delete a sale: the revenue title is cancelled and the animal returns to the active herd and to its lot."""
    from apps.finance.models import Transaction
    from .models import AnimalBatch
    authorize(user)
    event = sale_events(user.organization).select_for_update(of=("self",)).filter(pk=event_id).first()
    if not event:
        raise ValidationError("Venda não encontrada.")
    animal = Animal.objects.select_for_update(of=("self",)).get(pk=event.matriz_id)
    if animal.status != "sold":
        raise ValidationError("O animal desta venda não está mais como vendido. Confira o cadastro.")
    titles = Transaction.objects.select_for_update().filter(organization=user.organization)
    title_id = event.metadata.get("transaction")
    title = titles.filter(pk=title_id).first() if title_id else titles.filter(
        reference=event.metadata.get("transaction_reference", ""), category__category_type="revenue").exclude(status="cancelled").order_by("-created_at").first()
    if title:
        if title.status == "paid":
            raise ValidationError("A receita desta venda já foi recebida. Estorne o recebimento no Financeiro antes de excluir a venda.")
        title.status = "cancelled"
        title.save(update_fields=["status", "updated_at"])
    if animal.batch_id:
        batch = AnimalBatch.objects.select_for_update().get(pk=animal.batch_id)
        batch.quantity += 1
        batch.save(update_fields=["quantity", "updated_at"])
    animal.status = "active"
    animal.save(update_fields=["status", "updated_at"])
    HistoricoEvento.objects.create(farm=animal.farm, matriz=animal, tipo_evento="Venda excluída", data_evento=timezone.localdate(),
                                   descricao=f"Venda excluída: animal voltou para o rebanho ({event.descricao})",
                                   metadata={"sale": str(event.pk), "amount": event.metadata.get("amount", ""), "user": str(user.pk)})
    event.delete()
    return {"deleted": str(event_id), "animal": str(animal.pk)}


def row(event):
    animal, data = event.matriz, event.metadata
    profile = getattr(animal, "cattle_profile", None)
    return {"id": str(event.pk), "date": str(event.data_evento), "animal": str(animal.pk), "identifier": animal.identifier,
            "name": getattr(profile, "name", "") or "", "farm": str(animal.farm_id), "farm_name": animal.farm.name,
            "lot": data.get("lot") or (animal.batch.batch_code if animal.batch_id else ""), "category": data.get("category") or animal.category or "",
            "reason": data.get("reason", ""), "buyer": data.get("buyer", ""), "weight_kg": data.get("weight_kg") or None,
            "amount": data.get("amount", "0"), "notes": data.get("notes", "")}


def history(user, params, request, view):
    authorize(user)
    events = sale_events(user.organization)
    if params.get("farm"):
        events = events.filter(matriz__farm_id=params["farm"])
    search = params.get("search", "").strip()
    if search:
        events = events.filter(Q(matriz__identifier__icontains=search) | Q(matriz__cattle_profile__name__icontains=search)
                               | Q(metadata__buyer__icontains=search) | Q(metadata__category__icontains=search) | Q(matriz__category__icontains=search))
    events = events.order_by("-data_evento", "-created_at", "-id")
    money = DecimalField(max_digits=14, decimal_places=2)
    # The amount is stored as a JSON string: extract it as text, then cast (PostgreSQL cannot cast a jsonb string to numeric).
    amount = Cast(KT("metadata__amount"), money)
    today = timezone.localdate()
    all_events = sale_events(user.organization).filter(matriz__farm_id=params["farm"]) if params.get("farm") else sale_events(user.organization)
    total = all_events.aggregate(value=Sum(amount))["value"] or Decimal("0")
    month = all_events.filter(data_evento__year=today.year, data_evento__month=today.month).aggregate(value=Sum(amount))["value"] or Decimal("0")
    sold = all_events.count()
    pager = StandardResultsPagination()
    page = pager.paginate_queryset(events, request, view=view)
    response = pager.get_paginated_response([row(event) for event in page])
    filtered = events.aggregate(value=Sum(amount))["value"] or Decimal("0")
    response.data["totals"] = {"animals": sold, "value": str(total.quantize(Decimal("0.01"))),
                               "average": str((total / sold).quantize(Decimal("0.01"))) if sold else None,
                               "month": str(month.quantize(Decimal("0.01"))), "filtered_value": str(filtered.quantize(Decimal("0.01")))}
    response.data["reasons"] = REASONS
    return response


class DairySalesView(APIView):
    permission_classes = [CattlePermission]
    create_roles = MANAGERS
    delete_roles = MANAGERS

    def get(self, request):
        query = HistoryQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        return history(request.user, query.validated_data, request, self)

    def post(self, request):
        from .registration_replay import register_once

        return register_once(request, "dairy-sale", lambda: self._sell(request))

    def _sell(self, request):
        values = SaleInput(data=request.data)
        values.is_valid(raise_exception=True)
        return Response(sell(request.user, values.validated_data), status=201)


class DairySaleDetailView(APIView):
    permission_classes = [CattlePermission]
    delete_roles = MANAGERS

    def delete(self, request, pk):
        return Response(undo(request.user, pk))
