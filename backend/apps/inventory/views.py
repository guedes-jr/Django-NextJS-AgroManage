from django.utils.translation import gettext as translate_message
from common.operator_access import operator_scoped
from common.replay import ReplayableCreateMixin
"""
ViewSets for the inventory app.
"""
from decimal import Decimal
from django.db import models, transaction
from django.db.models import Case, IntegerField, Q, Sum, Value, When
from django.db.models.functions import Coalesce
from rest_framework import serializers
from rest_framework import viewsets, status, exceptions
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django.utils.text import slugify
from apps.organizations.models import Organization
from common.permissions import IsTenantAccessAllowed, OrganizationRolePermission

from .models import (
    AlertaEstoque,
    ConsumoRacao,
    FormulaRacao,
    Fornecedor,
    ItemEstoque,
    LoteEstoque,
    MovimentacaoEstoque,
    ProducaoRacao,
)
from .serializers import (
    ItemEstoqueSerializer, ItemEstoqueReceiptSerializer, FornecedorReceiptSerializer,
    LoteEstoqueSerializer,
    MovimentacaoEstoqueSerializer,
    FornecedorSerializer,
    AlertaEstoqueSerializer,
    ConsumoRacaoSerializer,
    FormulaRacaoSerializer,
    ProducaoRacaoSerializer,
    StockCountSerializer, OperationalMovementSerializer, MovementReadQuery, StockLaunchInput, StockLaunchConfirmInput,
)
from .choices import (
    CategoriaItem, UnidadeMedida, EspecieAnimal, TipoMovimentacao, TipoContratoFornecedor
)
from .selectors import vaccine_category_q


class OperationalInventoryProjection:
    operational_fields = set()

    def get_serializer(self, *args, **kwargs):
        serializer = super().get_serializer(*args, **kwargs)
        if self.request.method == "GET" and self.request.query_params.get("view") == "operational":
            target = serializer.child if hasattr(serializer, "child") else serializer
            for field in set(target.fields) - self.operational_fields:
                target.fields.pop(field)
            if "estoque_atual" in target.fields:
                target.fields["estoque_atual"] = serializers.DecimalField(source="operational_balance", max_digits=10, decimal_places=2, read_only=True)
                target.fields["estoque_baixo"] = serializers.BooleanField(source="operational_low", read_only=True)
        return serializer


def with_operational_balance(queryset):
    return queryset.annotate(operational_balance=Coalesce(
        Sum("lotes__quantidade_atual", filter=Q(lotes__ativo=True)),
        Value(Decimal("0")), output_field=models.DecimalField(max_digits=18, decimal_places=2),
    )).annotate(operational_low=Case(
        When(operational_balance__lt=models.F("estoque_minimo"), then=Value(True)),
        default=Value(False), output_field=models.BooleanField(),
    ))


@operator_scoped
class ItemEstoqueViewSet(OperationalInventoryProjection, viewsets.ModelViewSet):
    """
    CRUD for inventory items.
    Extra actions:
      POST /inventory/items/bulk_create/  — create multiple items at once
      GET  /inventory/items/choices/      — return all TextChoices for the front-end
    """
    operational_fields = {"id", "nome", "categoria", "categoria_display", "categorias", "categorias_display", "unidade_medida", "unidade_display", "descricao", "fabricante", "especie_animal", "segmento", "estoque_minimo", "prioridade", "ativo", "estoque_atual", "estoque_baixo", "updated_at"}
    permission_classes = [OrganizationRolePermission]

    queryset = (
        ItemEstoque.objects.select_related()
        .prefetch_related("lotes")
        .filter(ativo=True)
        .order_by("nome")
    )
    serializer_class = ItemEstoqueSerializer

    def get_serializer_class(self):
        if self.request.method in ("POST", "PATCH") and self.request.query_params.get("view") == "receipt":
            return ItemEstoqueReceiptSerializer
        return super().get_serializer_class()


    def get_queryset(self):
        qs = super().get_queryset()
        if not (self.request.user.is_authenticated and self.request.user.organization):
            return qs.none()
        qs = qs.filter(organization=self.request.user.organization)

        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(nome__icontains=search)

        categoria = self.request.query_params.get("categoria", "").strip()
        if categoria and categoria != "todas":
            qs = qs.filter(
                vaccine_category_q() if categoria == "vacina" else
                Q(categoria=categoria) | Q(categorias__contains=[categoria])
            )

        if self.request.query_params.get("view") == "operational":
            scope = self.request.query_params.get("scope")
            if scope in ("dairy-reproduction", "dairy-operations"):
                from .choices import Segmento, segment_items_q
                categories = Q(categoria__in=[
                    CategoriaItem.MEDICAMENTO, CategoriaItem.MEDICAMENTO_VACINA,
                    CategoriaItem.VACINA, CategoriaItem.SEMEN,
                ])
                if scope == "dairy-operations":
                    categories |= Q(categoria__in=[
                        CategoriaItem.RACAO, CategoriaItem.SUPLEMENTO, CategoriaItem.NUCLEO,
                    ], unidade_medida="kg")
                qs = qs.filter(
                    segment_items_q(Segmento.PECUARIA_LEITEIRA),
                    categories,
                    estoque_minimo__gt=0,
                )
            qs = with_operational_balance(qs.prefetch_related(None)).order_by("nome", "pk")
            state = self.request.query_params.get("status", "").strip()
            return qs.filter(operational_low=state == "baixo") if state in ("baixo", "normal") else qs

        status_filter = self.request.query_params.get("status", "").strip()
        if status_filter == "baixo":
            qs = qs.annotate(
                saldo_total=Sum("lotes__quantidade_atual", filter=Q(lotes__ativo=True))
            ).filter(estoque_minimo__gt=0, saldo_total__lt=models.F("estoque_minimo"))
        elif status_filter == "normal":
            qs = qs.annotate(
                saldo_total=Sum("lotes__quantidade_atual", filter=Q(lotes__ativo=True))
            ).exclude(estoque_minimo__gt=0, saldo_total__lt=models.F("estoque_minimo"))

        return qs

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["request"] = self.request
        return context

    def perform_create(self, serializer):
        organization = getattr(self.request.user, 'organization', None)
        if not organization:
            # Cria organização se não existir (mesmo código do FornecedorViewSet)
            from django.utils.text import slugify
            from apps.organizations.models import Organization
            user = self.request.user
            base_name = f"Organização de {user.full_name or user.email}"
            base_slug = slugify(user.full_name or user.email.split("@")[0] or "organizacao")
            slug = base_slug or "organizacao"
            suffix = 1
            while Organization.objects.filter(slug=slug).exists():
                suffix += 1
                slug = f"{base_slug}-{suffix}" if base_slug else f"organizacao-{suffix}"
            organization = Organization.objects.create(name=base_name[:255], slug=slug[:100])
            user.organization = organization
            user.save(update_fields=["organization", "updated_at"])
        
        serializer.save(organization=organization)

    @transaction.atomic
    def perform_destroy(self, instance):
        from .services import cancel_unused_purchases
        instance = ItemEstoque.objects.select_for_update().get(pk=instance.pk)
        instance.ativo = False
        instance.save(update_fields=["ativo", "updated_at"])
        # The stock value leaves with the product; its unused purchases must leave the finance too.
        cancel_unused_purchases(instance, self.request.user)

    @action(detail=False, methods=["post"], url_path="bulk_create")
    def bulk_create(self, request):
        """Create multiple items in a single request."""
        organization = request.user.organization
        if not organization:
             return Response({"error": translate_message("Usuário sem organização vinculada.")}, status=status.HTTP_400_BAD_REQUEST)
        
        data = request.data
        if isinstance(data, list):
            for item in data:
                item["organization"] = organization.id
        else:
            data["organization"] = organization.id

        serializer = self.get_serializer(data=data, many=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"], url_path="choices")
    def choices(self, request):
        """Return all TextChoices used by the front-end forms."""
        return Response({
            "categorias": [{"value": value, "label": label} for value, label in CategoriaItem.choices],
            "unidades": [{"value": value, "label": label} for value, label in UnidadeMedida.choices],
            "especies": [{"value": value, "label": label} for value, label in EspecieAnimal.choices],
            "tipos_movimentacao": [
                {"value": value, "label": label} for value, label in TipoMovimentacao.choices
            ],
            "tipos_contrato": [
                {"value": value, "label": label} for value, label in TipoContratoFornecedor.choices
            ],
        })

    @action(detail=False, methods=["get"], url_path="stats")
    def stats(self, request):
        """Return summary statistics for the dashboard."""
        organization = request.user.organization if request.user.is_authenticated else None
        if not organization:
            return Response({"error": translate_message("Usuário sem organização vinculada.")}, status=status.HTTP_400_BAD_REQUEST)

        items = ItemEstoque.objects.filter(organization=organization, ativo=True)
        if request.query_params.get("view") == "operational":
            rows = with_operational_balance(items)
            return Response({"total_items": rows.count(), "estoque_baixo": rows.filter(operational_low=True).count()})

        total_items = items.count()

        Estoque_Baixo = items.filter(estoque_minimo__gt=0).annotate(
            saldo_total=Sum("lotes__quantidade_atual", filter=Q(lotes__ativo=True))
        ).filter(saldo_total__lt=models.F("estoque_minimo")).count()

        vencidos = 0

        lotes = LoteEstoque.objects.filter(item__organization=organization, item__ativo=True, ativo=True)
        total_value = 0
        total_qty = 0
        for lote in lotes:
            qty = lote.quantidade_atual or Decimal("0")
            cost = lote.custo_unitario or Decimal("0")
            total_qty += qty
            total_value += qty * cost

        return Response({
            "total_items": total_items,
            "total_value": str(total_value),
            "total_qty": float(total_qty),
            "estoque_baixo": Estoque_Baixo,
            "itens_vencidos": vencidos,
        })

    @action(detail=False, methods=["get"], url_path="all_items")
    def all_items(self, request):
        """Return all items for the organization."""
        organization = request.user.organization if request.user.is_authenticated else None
        if not organization:
            return Response({"error": translate_message("Usuário sem organização vinculada.")}, status=status.HTTP_400_BAD_REQUEST)

        categoria = request.query_params.get("categoria")
        especie_animal = request.query_params.get("especie_animal")
        search = request.query_params.get("search", "").strip()

        items = ItemEstoque.objects.filter(organization=organization, ativo=True)
        if search:
            items = items.filter(nome__icontains=search).annotate(
                search_priority=Case(
                    When(nome__istartswith=search, then=Value(0)),
                    default=Value(1),
                    output_field=IntegerField(),
                )
            ).order_by("search_priority", "nome")
        if categoria:
            items = items.filter(
                vaccine_category_q() if categoria == "vacina" else
                Q(categoria__in=("medicamento", "medicamento_vacina")) if categoria == "medicamento" else
                (
                    Q(categoria="racao")
                    | Q(formulas_como_resultado__organization=organization, formulas_como_resultado__ativa=True)
                ) if categoria == "racao" else
                Q(categoria=categoria) | Q(categorias__contains=[categoria])
            ).distinct()
        if especie_animal:
            items = items.filter(especie_animal=especie_animal)
        segmento = request.query_params.get("segmento")
        if segmento:
            from .choices import segment_items_q
            items = items.filter(segment_items_q(segmento))

        serializer = self.get_serializer(items, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=["get"], url_path="low_stock")
    def low_stock(self, request):
        """Return items with low stock."""
        organization = request.user.organization if request.user.is_authenticated else None
        if not organization:
            return Response({"error": translate_message("Usuário sem organização vinculada.")}, status=status.HTTP_400_BAD_REQUEST)

        items = ItemEstoque.objects.filter(
            organization=organization, 
            ativo=True,
            estoque_minimo__gt=0
        ).prefetch_related("lotes")

        result = []
        for item in items:
            saldo = item.estoque_atual
            if saldo < item.estoque_minimo:
                result.append({
                    "id": item.id,
                    "nome": item.nome,
                    "estoque_atual": str(saldo),
                    "estoque_minimo": str(item.estoque_minimo),
                    "unidade_medida": item.unidade_medida,
                    "prioridade": item.prioridade,
                })

        return Response(result)

    @action(detail=False, methods=["get"], url_path="by_category")
    def by_category(self, request):
        """Return stock value grouped by category."""
        organization = request.user.organization if request.user.is_authenticated else None
        if not organization:
            return Response({"error": translate_message("Usuário sem organização vinculada.")}, status=status.HTTP_400_BAD_REQUEST)

        items = ItemEstoque.objects.filter(organization=organization, ativo=True).prefetch_related("lotes")

        category_data = {}
        for item in items:
            saldo = item.estoque_atual
            if saldo > 0:
                cat = item.get_categoria_display()
                if cat not in category_data:
                    category_data[cat] = 0
                for lote in item.lotes.filter(ativo=True):
                    cost = lote.custo_unitario or Decimal("0")
                    category_data[cat] += float(saldo) * float(cost)

        result = [
            {"name": cat, "value": value}
            for cat, value in category_data.items()
        ]

        return Response(result)

    @action(detail=True, methods=["get"], url_path="lots")
    def lots(self, request, pk=None):
        """Return active lots for an item sorted by expiration date (FEFO)."""
        item = self.get_object()
        lotes = item.lotes.filter(ativo=True, quantidade_atual__gt=0).order_by("data_validade", "created_at")
        serializer = LoteEstoqueSerializer(lotes, many=True)
        return Response(serializer.data)


@operator_scoped
class LoteEstoqueViewSet(OperationalInventoryProjection, viewsets.ModelViewSet):
    """CRUD for stock batches."""
    operational_fields = {"id", "item", "item_nome", "numero_lote", "data_fabricacao", "data_validade", "quantidade_inicial", "quantidade_atual", "local_armazenamento", "local_display", "fornecedor_nome", "data_entrada", "observacao", "ativo"}
    permission_classes = [OrganizationRolePermission]
    action_operations = {"adjust_stock": "edit"}

    queryset = LoteEstoque.objects.select_related("item", "fornecedor").order_by("-data_entrada", "pk")
    serializer_class = LoteEstoqueSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        organization = getattr(self.request.user, "organization", None)
        if not self.request.user.is_authenticated or not organization:
            return qs.none()
        qs = qs.filter(item__organization=organization)
        item_id = self.request.query_params.get("item")
        if item_id:
            qs = qs.filter(item_id=item_id)
        return qs

    @action(detail=True, methods=["post"], url_path="ajustar-estoque")
    def adjust_stock(self, request, pk=None):
        from .services import record_stock_count

        lot = self.get_object()
        data = StockCountSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        movement = record_stock_count(lot, request.user, **data.validated_data)
        return Response({"id": str(movement.pk)} if request.query_params.get("view") == "receipt" else MovimentacaoEstoqueSerializer(movement, context={"request": request}).data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def perform_destroy(self, instance):
        ItemEstoque.objects.select_for_update().get(pk=instance.item_id)
        lot = LoteEstoque.objects.select_for_update().get(pk=instance.pk)
        if lot.quantidade_atual != 0 or lot.movimentacoes.exists():
            raise exceptions.ValidationError(translate_message("Não é possível apagar um lote com saldo ou lançamentos. Preserve o histórico e registre um ajuste quando necessário."))
        lot.delete()


@operator_scoped
class MovimentacaoEstoqueViewSet(ReplayableCreateMixin, viewsets.ModelViewSet):
    action_operations = {"bulk_delete": "delete"}
    """CRUD for stock movements (mostly read + create)."""

    queryset = (
        MovimentacaoEstoque.objects.select_related("item", "lote", "responsavel", "farm")
        .order_by("-data_movimentacao", "-pk")
    )
    serializer_class = MovimentacaoEstoqueSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    @action(detail=False, methods=["get"], url_path="launch-options")
    def launch_options(self, request):
        from django.conf import settings
        from django.utils import timezone
        from .choices import LocalArmazenamento
        return Response({"today": timezone.localdate().isoformat(), "timezone": settings.TIME_ZONE,
                         "locais": [{"value": value, "label": label} for value, label in LocalArmazenamento.choices]})

    @action(detail=False, methods=["post"], url_path="preview")
    def launch_preview(self, request):
        from . import stock_launches
        stock_launches.authorize(request.user)
        data = StockLaunchInput(data=request.data, context={"request": request})
        data.is_valid(raise_exception=True)
        return Response(stock_launches.preview(request.user, data.validated_data))

    @action(detail=False, methods=["post"], url_path="confirm")
    def launch_confirm(self, request):
        from . import stock_launches
        token = StockLaunchConfirmInput(data=request.data)
        token.is_valid(raise_exception=True)
        intent = stock_launches.decode(request.user, token.validated_data["preview_token"])
        data = StockLaunchInput(data=intent["command"], context={"request": request})
        data.is_valid(raise_exception=True)
        return Response(stock_launches.confirm(request.user, intent, data.validated_data), status=status.HTTP_201_CREATED)

    def get_serializer_class(self):
        if self.request.method == "GET" and self.request.query_params.get("view") == "operational":
            return OperationalMovementSerializer
        return super().get_serializer_class()

    def get_queryset(self):
        qs = super().get_queryset()
        
        # Filter by organization
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = qs.filter(item__organization=self.request.user.organization)
        elif self.request.user.is_authenticated:
            # If authenticated but no org, return nothing to avoid data leakage or empty context
            return qs.none()

        if self.request.query_params.get("view") == "operational":
            from django.conf import settings
            from django.db.models.functions import TruncDate
            from zoneinfo import ZoneInfo
            query = MovementReadQuery(data=self.request.query_params)
            query.is_valid(raise_exception=True)
            filters = query.validated_data
            for key in ("item", "lote", "tipo"):
                if filters.get(key):
                    qs = qs.filter(**{key: filters[key]})
            if filters["search"]:
                term = filters["search"]
                qs = qs.filter(Q(item__nome__icontains=term) | Q(lote__numero_lote__icontains=term) | Q(destino__icontains=term) | Q(observacao__icontains=term))
            if filters.get("start"):
                qs = qs.annotate(_registered_day=TruncDate("data_movimentacao", tzinfo=ZoneInfo(settings.TIME_ZONE))).filter(_registered_day__range=(filters["start"], filters["end"]))
            return qs

        item_id = self.request.query_params.get("item")
        if item_id:
            qs = qs.filter(item_id=item_id)
        tipo = self.request.query_params.get("tipo")
        if tipo:
            qs = qs.filter(tipo=tipo)
        categoria = self.request.query_params.get("categoria")
        if categoria:
            category_item_ids = [
                item["id"]
                for item in ItemEstoque.objects.filter(
                    organization=self.request.user.organization
                ).values("id", "categoria", "categorias")
                if item["categoria"] == categoria
                or categoria in (item["categorias"] or [])
            ]
            qs = qs.filter(item_id__in=category_item_ids)
        item_filter = self.request.query_params.get("item_id")
        if item_filter:
            qs = qs.filter(item_id=item_filter)
        return qs

    @transaction.atomic
    def perform_create(self, serializer):
        from datetime import date
        from apps.farms.models import Farm
        
        user = self.request.user
        responsavel = user if user.is_authenticated else None
        
        tipo = serializer.validated_data.get("tipo")
        item = serializer.validated_data.get("item")
        ItemEstoque.objects.select_for_update().get(pk=item.pk)
        quantidade = serializer.validated_data.get("quantidade")
        lote = serializer.validated_data.get("lote")
        if lote:
            lote = LoteEstoque.objects.select_for_update().get(pk=lote.pk)
            serializer.validated_data["lote"] = lote
        
        # A shared stock purchase must keep its explicit property context.
        farm = serializer.validated_data.get("farm")
        
        # Save additional context
        save_kwargs = {"responsavel": responsavel}
        if farm:
            save_kwargs["farm"] = farm
        
        purchase = {
            "due_date": serializer.validated_data.pop("purchase_due_date", None),
            "paid": serializer.validated_data.pop("purchase_payment_status", "pending") == "paid",
            "bank_account": serializer.validated_data.pop("purchase_bank_account", None),
            "payment_date": serializer.validated_data.pop("purchase_payment_date", None),
            "payment_method": serializer.validated_data.pop("purchase_payment_method", "transfer"),
        }
        if purchase["paid"] and tipo != TipoMovimentacao.COMPRA:
            raise exceptions.ValidationError(translate_message("Somente compras podem registrar pagamento neste fluxo."))
        # Pop batch fields so they don't get passed to MovimentacaoEstoque.objects.create()
        batch_data = {
            "data_entrada": serializer.validated_data.pop("data_entrada", None),
            "numero_lote": serializer.validated_data.pop("numero_lote", ""),
            "data_fabricacao": serializer.validated_data.pop("data_fabricacao", None),
            "data_validade": serializer.validated_data.pop("data_validade", None),
            "custo_unitario": serializer.validated_data.pop("custo_unitario", None),
            "local_armazenamento": serializer.validated_data.pop("local_armazenamento", ""),
            "fornecedor": serializer.validated_data.pop("fornecedor", None),
            "nota_fiscal": serializer.validated_data.pop("nota_fiscal", ""),
        }
        
        # If it's a PURCHASE and no batch was provided, handle it
        if tipo in [TipoMovimentacao.COMPRA, TipoMovimentacao.ENTRADA, TipoMovimentacao.AJUSTE] and not lote:
            numero_lote = batch_data["numero_lote"]
            # Check if a batch with this number already exists for this item
            lote = LoteEstoque.objects.filter(item=item, numero_lote=numero_lote).first()
            
            if not lote:
                lote = LoteEstoque(
                    item=item,
                    numero_lote=numero_lote,
                    data_fabricacao=batch_data["data_fabricacao"],
                    data_validade=batch_data["data_validade"],
                    quantidade_inicial=quantidade,
                    quantidade_atual=Decimal("0"), # Start at zero, movement will add
                    custo_unitario=batch_data["custo_unitario"],
                    local_armazenamento=batch_data["local_armazenamento"],
                    fornecedor=batch_data["fornecedor"],
                    nota_fiscal=batch_data["nota_fiscal"],
                    data_entrada=batch_data["data_entrada"] or date.today(),
                )
                lote._purchase_farm = farm
                lote._skip_finance_transaction = True
                lote.save()
            else:
                if batch_data["data_entrada"] and batch_data["data_entrada"] != lote.data_entrada:
                    raise exceptions.ValidationError({"data_entrada": translate_message("Este lote já possui outra data de recebimento. Use um novo número de lote para uma nova entrada.")})
                # Update existing batch metadata if provided
                if batch_data["data_validade"]:
                    lote.data_validade = batch_data["data_validade"]
                if batch_data["custo_unitario"]:
                    lote.custo_unitario = batch_data["custo_unitario"]
                if batch_data["fornecedor"]:
                    lote.fornecedor = batch_data["fornecedor"]
                lote.save()
                
            instance = serializer.save(lote=lote, **save_kwargs)
        else:
            instance = serializer.save(**save_kwargs)
            lote = instance.lote
            
        if tipo == TipoMovimentacao.COMPRA:
            from apps.finance.services import record_stock_purchase
            record_stock_purchase(instance, user, **purchase)

        # Logic to find a batch for output if none was provided
        if not lote and tipo in [TipoMovimentacao.VENDA, TipoMovimentacao.CONSUMO, TipoMovimentacao.PERDA]:
            lote = item.lotes.filter(ativo=True, quantidade_atual__gt=0).order_by("data_validade", "created_at").first()
            if lote:
                instance.lote = lote
                instance.save(update_fields=["lote"])
        
        if lote:
            if tipo in [TipoMovimentacao.VENDA, TipoMovimentacao.CONSUMO, TipoMovimentacao.PERDA, TipoMovimentacao.SAIDA, TipoMovimentacao.VENCIMENTO]:
                lote.quantidade_atual = max(Decimal("0"), lote.quantidade_atual - quantidade)
                lote.save(update_fields=["quantidade_atual", "updated_at"])
            elif tipo in [TipoMovimentacao.COMPRA, TipoMovimentacao.ENTRADA, TipoMovimentacao.AJUSTE]:
                lote.quantidade_atual += quantidade
                lote.save(update_fields=["quantidade_atual", "updated_at"])

    @transaction.atomic
    def perform_update(self, serializer):
        # Serialize ordinary movement corrections with inventory counts.
        original = serializer.instance
        new_item = serializer.validated_data.get("item", original.item)
        list(ItemEstoque.objects.select_for_update().filter(pk__in=[original.item_id, new_item.pk]).order_by("pk"))
        instance = MovimentacaoEstoque.objects.select_for_update().get(pk=original.pk)
        new_lot = serializer.validated_data.get("lote", instance.lote)
        lots = {lot.pk: lot for lot in LoteEstoque.objects.select_for_update().filter(pk__in=[pk for pk in [instance.lote_id, getattr(new_lot, "pk", None)] if pk]).order_by("pk")}
        if instance.lote_id:
            instance.lote = lots[instance.lote_id]
        if new_lot:
            serializer.validated_data["lote"] = lots[new_lot.pk]
        serializer.instance = instance
        if instance.harvest_id:
            raise exceptions.ValidationError(translate_message("Corrija esta movimentação na colheita vinculada."))
        if instance.observacao.startswith("Sêmen da cobertura bovina "):
            raise exceptions.ValidationError(translate_message("Esta baixa pertence a uma cobertura bovina. Preserve o histórico e corrija o saldo por ajuste."))
        if instance.cattle_delivery_id:
            raise exceptions.ValidationError(translate_message("Este lançamento pertence a um fornecimento bovino e preserva seu histórico. Corrija o saldo por ajuste de inventário."))
        if instance.observacao.startswith(("Produção ", "Estorno de produção ", "Entrada por produção (Lote PROD-")):
            raise exceptions.ValidationError(translate_message("Use as ações da produção de ração para corrigir essa movimentação."))
        if instance.tipo == TipoMovimentacao.VENDA and instance.observacao.startswith("SALE-SEMEN-"):
            raise exceptions.ValidationError(translate_message("Esta movimentação está vinculada a uma venda de doses de sêmen."))
        from .services import movement_has_financial_origin
        if movement_has_financial_origin(instance):
            raise exceptions.ValidationError(translate_message("Esta compra possui título financeiro. Preserve a entrada e corrija o estoque por lançamento de ajuste."))
        if instance.tipo == TipoMovimentacao.AJUSTE:
            raise exceptions.ValidationError(translate_message("Ajustes de inventário preservam o histórico. Registre uma nova contagem para corrigir o saldo."))
        old_qty = instance.quantidade
        old_tipo = instance.tipo
        old_lote = instance.lote
        
        for field in ["purchase_due_date", "purchase_payment_status", "purchase_bank_account", "purchase_payment_date", "purchase_payment_method"]:
            serializer.validated_data.pop(field, None)
        # Save the new version
        updated_instance = serializer.save()
        new_qty = updated_instance.quantidade
        new_tipo = updated_instance.tipo
        new_lote = updated_instance.lote
        
        # If the batch didn't change, we just adjust the difference
        if old_lote == new_lote and old_lote:
            # Revert old movement
            if old_tipo in [TipoMovimentacao.VENDA, TipoMovimentacao.CONSUMO, TipoMovimentacao.PERDA, TipoMovimentacao.SAIDA, TipoMovimentacao.VENCIMENTO]:
                old_lote.quantidade_atual += old_qty
            else:
                old_lote.quantidade_atual -= old_qty
            
            # Apply new movement
            if new_tipo in [TipoMovimentacao.VENDA, TipoMovimentacao.CONSUMO, TipoMovimentacao.PERDA, TipoMovimentacao.SAIDA, TipoMovimentacao.VENCIMENTO]:
                old_lote.quantidade_atual -= new_qty
            else:
                old_lote.quantidade_atual += new_qty
            
            old_lote.quantidade_atual = max(Decimal("0"), old_lote.quantidade_atual)
            old_lote.save(update_fields=["quantidade_atual", "updated_at"])
            
        elif old_lote != new_lote:
            # Revert old movement in old batch
            if old_lote:
                if old_tipo in [TipoMovimentacao.VENDA, TipoMovimentacao.CONSUMO, TipoMovimentacao.PERDA, TipoMovimentacao.SAIDA, TipoMovimentacao.VENCIMENTO]:
                    old_lote.quantidade_atual += old_qty
                else:
                    old_lote.quantidade_atual -= old_qty
                old_lote.quantidade_atual = max(Decimal("0"), old_lote.quantidade_atual)
                old_lote.save(update_fields=["quantidade_atual", "updated_at"])
            
            # Apply new movement in new batch
            if new_lote:
                if new_tipo in [TipoMovimentacao.VENDA, TipoMovimentacao.CONSUMO, TipoMovimentacao.PERDA, TipoMovimentacao.SAIDA, TipoMovimentacao.VENCIMENTO]:
                    new_lote.quantidade_atual -= new_qty
                else:
                    new_lote.quantidade_atual += new_qty
                new_lote.quantidade_atual = max(Decimal("0"), new_lote.quantidade_atual)
                new_lote.save(update_fields=["quantidade_atual", "updated_at"])

    @transaction.atomic
    def perform_destroy(self, instance):
        ItemEstoque.objects.select_for_update().get(pk=instance.item_id)
        instance = MovimentacaoEstoque.objects.select_for_update().get(pk=instance.pk)
        if instance.lote_id:
            instance.lote = LoteEstoque.objects.select_for_update().get(pk=instance.lote_id)
        if instance.harvest_id:
            raise exceptions.ValidationError(translate_message("Corrija esta movimentação na colheita vinculada."))
        if instance.observacao.startswith("Sêmen da cobertura bovina "):
            raise exceptions.ValidationError(translate_message("Esta baixa pertence a uma cobertura bovina. Preserve o histórico e corrija o saldo por ajuste."))
        if instance.cattle_delivery_id:
            raise exceptions.ValidationError(translate_message("Este lançamento pertence a um fornecimento bovino e preserva seu histórico. Corrija o saldo por ajuste de inventário."))
        if instance.observacao.startswith(("Produção ", "Estorno de produção ", "Entrada por produção (Lote PROD-")):
            raise exceptions.ValidationError(translate_message("Use as ações da produção de ração para corrigir essa movimentação."))
        if instance.tipo == TipoMovimentacao.VENDA and instance.observacao.startswith("SALE-SEMEN-"):
            raise exceptions.ValidationError(translate_message("Esta movimentação está vinculada a uma venda de doses de sêmen."))
        from .services import movement_has_financial_origin
        if movement_has_financial_origin(instance):
            raise exceptions.ValidationError(translate_message("Esta compra possui título financeiro. Preserve a entrada e corrija o estoque por lançamento de ajuste."))
        if instance.tipo == TipoMovimentacao.AJUSTE:
            raise exceptions.ValidationError(translate_message("Ajustes de inventário não podem ser apagados. Registre uma nova contagem para corrigir o saldo."))
        lote = instance.lote
        tipo = instance.tipo
        quantidade = instance.quantidade
        
        if lote:
            # Revert the movement impact on stock
            if tipo in [TipoMovimentacao.VENDA, TipoMovimentacao.CONSUMO, TipoMovimentacao.PERDA, TipoMovimentacao.SAIDA, TipoMovimentacao.VENCIMENTO]:
                lote.quantidade_atual += quantidade
            else:
                lote.quantidade_atual -= quantidade
            
            lote.quantidade_atual = max(Decimal("0"), lote.quantidade_atual)
            lote.save(update_fields=["quantidade_atual", "updated_at"])
        
        instance.delete()
    
    @action(detail=False, methods=["post"], url_path="bulk-delete")
    def bulk_delete(self, request):
        ids = request.data.get("ids", [])

        if not isinstance(ids, list) or not ids:
            return Response(
                {"detail": translate_message("Informe uma lista de movimentações para remover.")},
                status=status.HTTP_400_BAD_REQUEST,
            )

        movements = list(
            self.get_queryset()
            .filter(id__in=ids)
            .select_related("lote")
        )
        if any(movement.tipo == TipoMovimentacao.AJUSTE for movement in movements):
            raise exceptions.ValidationError(translate_message("A seleção contém ajustes de inventário, que não podem ser apagados."))

        if not movements:
            return Response(
                {"detail": translate_message("Nenhuma movimentação encontrada para remoção.")},
                status=status.HTTP_404_NOT_FOUND,
            )

        with transaction.atomic():
            deleted_count = 0

            for movement in movements:
                self.perform_destroy(movement)
                deleted_count += 1

        return Response(
            {
                "deleted": deleted_count,
                "requested": len(ids),
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=["get"], url_path="stats")
    def stats(self, request):
        """Return movement statistics grouped by date range."""
        from django.db.models.functions import TruncDate
        from datetime import timedelta
        from django.utils import timezone

        organization = request.user.organization if request.user.is_authenticated else None
        if not organization:
            return Response({"error": translate_message("Usuário sem organização vinculada.")}, status=status.HTTP_400_BAD_REQUEST)

        period = request.query_params.get("period", "5")
        days_map = {
            "5": 5,
            "15": 15,
            "30": 30,
            "90": 90,
            "180": 180,
            "365": 365,
        }
        days = days_map.get(period, 5)

        start_date = timezone.now() - timedelta(days=days)

        qs = MovimentacaoEstoque.objects.filter(
            item__organization=organization,
            data_movimentacao__gte=start_date,
        )

        movements_by_date = qs.annotate(day=TruncDate("data_movimentacao")).values("day", "tipo").annotate(
            total_qty=Sum("quantidade")
        ).order_by("day")

        data_map = {}
        for m in movements_by_date:
            day_str = m["day"].strftime("%d/%m") if m["day"] else ""
            if day_str not in data_map:
                data_map[day_str] = {"entrada": 0, "saida": 0}
            if m["tipo"] == "entrada":
                data_map[day_str]["entrada"] = float(m["total_qty"] or 0)
            elif m["tipo"] == "saida":
                data_map[day_str]["saida"] = float(m["total_qty"] or 0)

        chart_data = [
            {"day": day, **values}
            for day, values in sorted(data_map.items())
        ]

        return Response({
            "chart_data": chart_data,
            "period": period,
        })


@operator_scoped
class FornecedorViewSet(viewsets.ModelViewSet):
    action_operations = {"upload_imagem": "edit"}
    """CRUD for suppliers."""
    permission_classes = [OrganizationRolePermission]

    serializer_class = FornecedorSerializer

    def get_serializer_class(self):
        if self.request.method in ("POST", "PATCH") and self.request.query_params.get("view") == "receipt":
            return FornecedorReceiptSerializer
        return super().get_serializer_class()

    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            rows = Fornecedor.objects.filter(organization=self.request.user.organization)
            search = self.request.query_params.get("search", "").strip()
            if search:
                rows = rows.filter(Q(nome__icontains=search) | Q(cnpj__icontains=search))
            return rows.prefetch_related("contatos", "enderecos").order_by("nome", "pk")
        return Fornecedor.objects.none()

    def _get_user_organization(self):
        organization = getattr(self.request.user, "organization", None)
        if organization:
            return organization

        user = self.request.user
        base_name = f"Organização de {user.full_name or user.email}"
        base_slug = slugify(user.full_name or user.email.split("@")[0] or "organizacao")
        slug = base_slug or "organizacao"
        suffix = 1
        while Organization.objects.filter(slug=slug).exists():
            suffix += 1
            slug = f"{base_slug}-{suffix}" if base_slug else f"organizacao-{suffix}"

        organization = Organization.objects.create(name=base_name[:255], slug=slug[:100])
        user.organization = organization
        user.save(update_fields=["organization", "updated_at"])
        return organization

    def perform_create(self, serializer):
        organization = self._get_user_organization()
        try:
            serializer.save(organization=organization)
        except Exception as e:
            print(f"[FornecedorViewSet] Error creating fornecedor: {str(e)}")
            raise

    def perform_update(self, serializer):
        organization = self._get_user_organization()
        try:
            serializer.save(organization=organization)
        except Exception as e:
            print(f"[FornecedorViewSet] Error updating fornecedor: {str(e)}")
            raise

    @action(detail=True, methods=["post"], url_path="upload_imagem")
    def upload_imagem(self, request, pk=None):
        """Upload image for supplier."""
        fornecedor = self.get_object()
        imagem = request.FILES.get("imagem")
        
        if not imagem:
            return Response({"error": translate_message("Nenhuma imagem enviada.")}, status=status.HTTP_400_BAD_REQUEST)
        
        fornecedor.imagem = imagem
        fornecedor.save()
        serializer = self.get_serializer(fornecedor)
        return Response(serializer.data)


@operator_scoped
class AlertaEstoqueViewSet(viewsets.ModelViewSet):
    serializer_class = AlertaEstoqueSerializer
    permission_classes = [OrganizationRolePermission]

    def _get_user_organization(self):
        organization = getattr(self.request.user, "organization", None)
        if organization:
            return organization

        user = self.request.user
        base_name = f"Organização de {user.full_name or user.email}"
        base_slug = slugify(user.full_name or user.email.split("@")[0] or "organizacao")
        slug = base_slug or "organizacao"
        suffix = 1
        while Organization.objects.filter(slug=slug).exists():
            suffix += 1
            slug = f"{base_slug}-{suffix}" if base_slug else f"organizacao-{suffix}"

        organization = Organization.objects.create(name=base_name[:255], slug=slug[:100])
        user.organization = organization
        user.save(update_fields=["organization", "updated_at"])
        return organization

    def get_queryset(self):
        if self.request.user.is_authenticated:
            organization = self._get_user_organization()
            return AlertaEstoque.objects.filter(
                organization=organization,
                resolvido=False
            ).select_related("item").order_by("-prioridade", "-created_at")
        return AlertaEstoque.objects.none()

    def perform_create(self, serializer):
        organization = self._get_user_organization()
        serializer.save(organization=organization)

    @action(detail=True, methods=["post"])
    def resolver(self, request, pk=None):
        alerta = self.get_object()
        alerta.resolvido = True
        alerta.save()
        return Response({"status": "alerta resolvido"})

    @action(detail=False, methods=["post"])
    def resolver_tudo(self, request):
        self.get_queryset().update(resolvido=True)
        return Response({"status": "todos os alertas resolvidos"})

    @action(detail=False, methods=["post"])
    def gerar_alertas(self, request):
        """Varre os itens e gera alertas se necessário."""
        from .models import ItemEstoque, AlertaEstoque
        organization = self._get_user_organization()
        if not organization:
            return Response({"error": translate_message("Usuário sem organização")}, status=400)
            
        items = ItemEstoque.objects.filter(organization=organization, ativo=True)
        print(f"[DEBUG] Gerando alertas para organização {organization.id}. Itens encontrados: {items.count()}")
        
        count = 0
        for item in items:
            atual = item.estoque_atual
            minimo = item.estoque_minimo
            print(f"[DEBUG] Item: {item.nome} | Atual: {atual} | Mínimo: {minimo} | Baixo: {item.estoque_baixo}")
            
            if item.estoque_baixo:
                # Check if there is already an active alert for this item
                if not AlertaEstoque.objects.filter(
                    organization=organization, 
                    item=item, 
                    tipo=AlertaEstoque.TipoAlerta.ESTOQUE_BAIXO,
                    resolvido=False
                ).exists():
                    AlertaEstoque.objects.create(
                        organization=organization,
                        item=item,
                        tipo=AlertaEstoque.TipoAlerta.ESTOQUE_BAIXO,
                        prioridade=item.prioridade,
                        titulo=f"Estoque Baixo: {item.nome}",
                        descricao=f"O item {item.nome} está com saldo de {atual} {item.unidade_medida}, abaixo do mínimo de {minimo}."
                    )
                    count += 1
        
        print(f"[DEBUG] Finalizado. Alertas criados: {count}")
        return Response({"status": "processamento concluído", "alertas_criados": count})


# ---------------------------------------------------------------------------
# Fórmulas e Produção
# ---------------------------------------------------------------------------

@operator_scoped
class FormulaRacaoViewSet(viewsets.ModelViewSet):
    @action(detail=False, methods=["get"], url_path="mobile")
    def mobile(self, request):
        from . import mobile_feed as feed
        feed.authorize(request.user)
        # Last used formula first, so the mobile list opens on it (same rule as the web factory).
        qs = feed.formulas(request.user).annotate(
            ultima_producao=models.Max('producoes__data_producao', filter=~Q(producoes__status='cancelada'))
        ).order_by(models.F('ultima_producao').desc(nulls_last=True), 'nome', 'id')
        search = request.query_params.get('search', '')[:100].strip()
        if search:
            qs = qs.filter(nome__icontains=search)
        page = self.paginate_queryset(qs)
        return self.get_paginated_response([feed.formula_data(obj) for obj in page])

    @action(detail=True, methods=["get"], url_path="mobile")
    def mobile_detail(self, request, pk=None):
        from . import mobile_feed as feed
        feed.authorize(request.user)
        obj = feed.formulas(request.user).filter(pk=pk).first()
        if not obj:
            raise exceptions.NotFound()
        return Response(feed.formula_data(obj))

    @action(detail=False, methods=["post"], url_path="mobile-save")
    def mobile_save(self, request):
        from . import mobile_feed as feed
        feed.authorize(request.user)
        value = feed.FormulaInput(data=request.data)
        value.is_valid(raise_exception=True)
        return Response(feed.save_formula(request.user, value.validated_data), status=200 if value.validated_data.get('id') else 201)

    serializer_class = FormulaRacaoSerializer
    permission_classes = [OrganizationRolePermission]

    def get_queryset(self):
        if self.request.user.is_authenticated and getattr(self.request.user, 'organization', None):
            qs = FormulaRacao.objects.filter(
                organization=self.request.user.organization
            ).select_related("item_final").prefetch_related("ingredientes__item__lotes")
            
            # Filter by species if provided: ?especie=suino | ave | bovino
            especie = self.request.query_params.get("especie")
            if especie:
                qs = qs.filter(especie_animal=especie)
            # Each segment sees only its own formulas (plus general ones): ?segmento=suinos
            segmento = self.request.query_params.get("segmento")
            if segmento:
                from .choices import segment_items_q
                qs = qs.filter(segment_items_q(segmento))
            
            return qs
        return FormulaRacao.objects.none()

    def perform_create(self, serializer):
        organization = getattr(self.request.user, 'organization', None)
        serializer.save(organization=organization)

    def perform_destroy(self, instance):
        if instance.producoes.exists():
            raise serializers.ValidationError({"detail": translate_message("Esta fórmula já tem produções registradas e não pode ser excluída.")})
        instance.delete()



@operator_scoped
class ProducaoRacaoViewSet(viewsets.ModelViewSet):
    @action(detail=True, methods=["post"], url_path="correct")
    def correct_production(self, request, pk=None):
        from . import feed_corrections
        values = feed_corrections.EditInput(data=request.data)
        values.is_valid(raise_exception=True)
        return Response(self.get_serializer(feed_corrections.correct(request.user, self.get_object().pk, values.validated_data)).data)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel_production(self, request, pk=None):
        from . import feed_corrections
        return Response(self.get_serializer(feed_corrections.correct(request.user, self.get_object().pk)).data)

    def perform_create(self, serializer):
        raise serializers.ValidationError({"detail": translate_message("Use a ação de produzir ração.")})

    def perform_update(self, serializer):
        raise serializers.ValidationError({"detail": "Use a ação de correção da produção."})

    def perform_destroy(self, instance):
        raise serializers.ValidationError({"detail": "Use a ação de cancelamento da produção."})

    @action(detail=False, methods=["get"], url_path="mobile")
    def mobile(self, request):
        from . import mobile_feed as feed
        feed.authorize(request.user)
        qs = self.get_queryset().filter(formula__organization_id=request.user.organization_id)
        if request.query_params.get('formula'):
            try:
                from uuid import UUID
                formula_id = UUID(request.query_params['formula'])
            except ValueError:
                raise serializers.ValidationError({'formula': 'UUID inválido.'})
            qs = qs.filter(formula_id=formula_id)
        page = self.paginate_queryset(qs)
        return self.get_paginated_response([feed.production_data(obj) for obj in page])

    @action(detail=True, methods=["get"], url_path="mobile")
    def mobile_detail(self, request, pk=None):
        from . import mobile_feed as feed
        feed.authorize(request.user)
        obj = self.get_object()
        if obj.formula.organization_id != request.user.organization_id:
            raise exceptions.NotFound()
        return Response(feed.production_data(obj))

    @action(detail=False, methods=["post"], url_path="mobile-preview")
    def mobile_preview(self, request):
        from . import mobile_feed as feed
        feed.authorize(request.user)
        value = feed.ProductionInput(data=request.data)
        value.is_valid(raise_exception=True)
        return Response(feed.preview(request.user, value.validated_data))

    @action(detail=False, methods=["post"], url_path="mobile-confirm")
    def mobile_confirm(self, request):
        from . import mobile_feed as feed
        feed.authorize(request.user)
        value = feed.ConfirmInput(data=request.data)
        value.is_valid(raise_exception=True)
        return Response(feed.confirm(request.user, value.validated_data['preview_token']), status=201)

    serializer_class = ProducaoRacaoSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and getattr(self.request.user, 'organization', None):
            qs = ProducaoRacao.objects.filter(organization=self.request.user.organization).select_related("formula", "responsavel").order_by("-data_producao")
            segmento = self.request.query_params.get("segmento")
            if segmento:
                from .choices import segment_items_q
                qs = qs.filter(segment_items_q(segmento, prefix="formula__"))
            return qs
        return ProducaoRacao.objects.none()

    @action(detail=False, methods=["post"], url_path="produzir")
    def produzir(self, request):
        organization = getattr(request.user, 'organization', None)
        if not organization:
            return Response({"error": translate_message("Usuário sem organização.")}, status=400)
            
        from django.utils import timezone
        from .feed_corrections import set_production_date
        production_date = serializers.DateField(required=False).run_validation(
            request.data["data_producao"]
        ) if "data_producao" in request.data else None
        if production_date and production_date > timezone.localdate():
            raise serializers.ValidationError({"data_producao": "A data da produção não pode ser futura."})
        formula_id = request.data.get("formula_id")
        try:
            quantidade_teorica = Decimal(str(request.data.get("quantidade_teorica", 0)))
            quantidade_real = Decimal(str(request.data.get("quantidade_real", 0)))
        except (ValueError, TypeError):
            return Response({"error": translate_message("Quantidade inválida.")}, status=400)
        
        if not formula_id or quantidade_teorica <= 0:
            return Response({"error": translate_message("Fórmula e quantidade teórica são obrigatórias.")}, status=400)
            
        try:
            formula = FormulaRacao.objects.get(id=formula_id, organization=organization)
        except FormulaRacao.DoesNotExist:
            return Response({"error": translate_message("Fórmula não encontrada.")}, status=404)
            
        from uuid import uuid4
        production_id = uuid4()
        custo_total_producao = Decimal("0")
        movimentacoes_para_criar = []
        lotes_para_atualizar = []
        
        # Validar estoque de todos os ingredientes antes de abater
        from django.db import transaction
        with transaction.atomic():
            formula = FormulaRacao.objects.select_for_update().get(
                id=formula.id, organization=organization
            )
            # Toda produção precisa gerar um item consumível. Fórmulas antigas
            # podiam ser produzidas sem produto final e, por isso, a ração não
            # aparecia no lançamento de alimentação.
            if not formula.item_final_id:
                formula.item_final = ItemEstoque.objects.create(
                    organization=organization,
                    nome=formula.nome,
                    categoria="racao",
                    categorias=["racao"],
                    unidade_medida="kg",
                    especie_animal=formula.especie_animal,
                    segmento=formula.segmento,
                    descricao=f"Ração produzida pela fórmula {formula.nome}",
                    ativo=True,
                )
                formula.save(update_fields=["item_final", "updated_at"])
            elif not formula.item_final.ativo:
                formula.item_final.ativo = True
                formula.item_final.save(update_fields=["ativo", "updated_at"])
            # The produced feed belongs to the formula's segment (e.g. only Suinocultura uses it).
            if formula.segmento and formula.item_final.segmento != formula.segmento:
                if formula.item_final.segmento:
                    return Response({"error": translate_message("O produto final da fórmula pertence a outro segmento.")}, status=400)
                formula.item_final.segmento = formula.segmento
                formula.item_final.save(update_fields=["segmento", "updated_at"])

            ingredient_ids = list(formula.ingredientes.values_list("item_id", flat=True))
            list(ItemEstoque.objects.select_for_update().filter(
                pk__in=[*ingredient_ids, formula.item_final_id],
            ).order_by("pk"))
            list(LoteEstoque.objects.select_for_update().filter(
                item_id__in=ingredient_ids,
            ).order_by("data_entrada", "id"))
            for ingrediente in formula.ingredientes.all():
                qtde_necessaria = (quantidade_teorica * ingrediente.percentual) / Decimal("100")
                item = ingrediente.item
                saldo_item = item.estoque_atual
                
                if saldo_item < qtde_necessaria:
                    transaction.set_rollback(True)
                    return Response({
                        "error": f"Estoque insuficiente para {item.nome}. Necessário: {qtde_necessaria}, Disponível: {saldo_item}"
                    }, status=400)
                    
                # Abater dos lotes (PEPS: Primeiro a Entrar, Primeiro a Sair)
                lotes = list(item.lotes.filter(ativo=True, quantidade_atual__gt=0).order_by("data_entrada", "id"))
                qtde_restante_abater = qtde_necessaria
                
                for lote in lotes:
                    if qtde_restante_abater <= 0:
                        break
                        
                    qtde_deste_lote = min(lote.quantidade_atual, qtde_restante_abater)
                    custo_lote = lote.custo_unitario if lote.custo_unitario is not None else (item.custo_medio or Decimal("0"))
                    custo_total_producao += qtde_deste_lote * custo_lote
                    
                    lote.quantidade_atual -= qtde_deste_lote
                    qtde_restante_abater -= qtde_deste_lote
                    lotes_para_atualizar.append(lote)
                    
                    movimentacoes_para_criar.append(
                        MovimentacaoEstoque(
                            item=item,
                            lote=lote,
                            tipo=TipoMovimentacao.CONSUMO,
                            quantidade=qtde_deste_lote,
                            responsavel=request.user,
                            destino="Produção de ração",
                            observacao=f"Produção {production_id}: {formula.nome}"
                        )
                    )
                    
            # Salvar as baixas de estoque
            for lote in lotes_para_atualizar:
                lote.save(update_fields=["quantidade_atual", "updated_at"])
            MovimentacaoEstoque.objects.bulk_create(movimentacoes_para_criar)
            
            # Registrar a Produção
            producao = ProducaoRacao.objects.create(
                id=production_id, organization=organization,
                formula=formula,
                quantidade_teorica=quantidade_teorica,
                quantidade_real=quantidade_real,
                custo_total=custo_total_producao,
                responsavel=request.user,
                status="concluida"
            )
            
            if production_date:
                set_production_date(producao, production_date)

            # Se a fórmula gera um novo item, dar entrada no estoque
            if formula.item_final and quantidade_real > 0:
                custo_unitario_final = custo_total_producao / quantidade_real
                novo_lote = LoteEstoque(
                    item=formula.item_final,
                    numero_lote=f"PROD-{producao.id}",
                    quantidade_inicial=quantidade_real,
                    quantidade_atual=quantidade_real,
                    custo_unitario=custo_unitario_final,
                    data_entrada=timezone.now().date(),
                    ativo=True
                )
                novo_lote._skip_finance_transaction = True
                novo_lote.save()
                MovimentacaoEstoque.objects.create(
                    item=formula.item_final,
                    lote=novo_lote,
                    tipo=TipoMovimentacao.ENTRADA,
                    quantidade=quantidade_real,
                    responsavel=request.user,
                    observacao=f"Produção {producao.pk}: {formula.nome}"
                )
                
        return Response({
            "status": "Produção finalizada com sucesso!",
            "producao_id": producao.id,
            "custo_total": str(custo_total_producao)
        })


@operator_scoped
class ConsumoRacaoViewSet(viewsets.ModelViewSet):
    serializer_class = ConsumoRacaoSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    operator_owner_field = "usuario_id"

    def get_queryset(self):
        if self.request.user.is_authenticated and getattr(self.request.user, 'organization', None):
            qs = ConsumoRacao.objects.filter(
                organization=self.request.user.organization
            ).select_related("lote_animal", "item_estoque", "usuario").prefetch_related("animais")
            
            # Filter by species (e.g. ?especie=suino)
            especie = self.request.query_params.get("especie")
            if especie:
                species_codes = ["suino", "suinos"] if especie in {"suino", "suinos"} else [especie]
                qs = qs.filter(
                    Q(lote_animal__species__code__in=species_codes)
                    | Q(animais__species__code__in=species_codes)
                ).distinct()
                
            return qs
        return ConsumoRacao.objects.none()

    def perform_create(self, serializer):
        from django.db import transaction
        
        user = self.request.user
        organization = getattr(user, 'organization', None)
        if not organization:
            raise exceptions.ValidationError(translate_message("Usuário sem organização."))

        # Default farm to user's first farm if not provided in the request
        from apps.farms.models import Farm
        farm = Farm.objects.filter(organization=organization).first()
        
        item = serializer.validated_data.get("item_estoque")
        quantidade_pedida = serializer.validated_data.get("quantidade")
        
        # Logic to deduct from stock and calculate cost (PEPS/FIFO)
        with transaction.atomic():
            # Get available lots for this item
            lotes = list(item.lotes.filter(ativo=True, quantidade_atual__gt=0).order_by("data_entrada", "id"))
            qtde_restante = quantidade_pedida
            custo_total = Decimal("0")
            
            # Re-check stock to avoid race conditions
            saldo_atual = item.estoque_atual
            if saldo_atual < quantidade_pedida:
                raise exceptions.ValidationError(f"Estoque insuficiente para {item.nome}. Disponível: {saldo_atual}")

            movimentacoes = []
            lotes_para_atualizar = []
            
            for lote in lotes:
                if qtde_restante <= 0:
                    break
                
                qtde_abater = min(lote.quantidade_atual, qtde_restante)
                
                custo_lote = lote.custo_unitario if lote.custo_unitario is not None else (item.custo_medio or Decimal("0"))
                custo_total += qtde_abater * custo_lote
                
                lote.quantidade_atual -= qtde_abater
                lotes_para_atualizar.append(lote)
                
                batch = serializer.validated_data.get("lote_animal")
                animals = serializer.validated_data.get("animais", [])
                destination_label = batch.batch_code if batch else ", ".join(animal.identifier for animal in animals[:3])
                species_name = batch.species.name if batch else (animals[0].species.name if animals else "Rebanho")
                movimentacoes.append(
                    MovimentacaoEstoque(
                        item=item,
                        lote=lote,
                        tipo=TipoMovimentacao.CONSUMO,
                        quantidade=qtde_abater,
                        responsavel=user,
                        destino=species_name,
                        observacao=f"Consumo de Ração: {destination_label}"
                    )
                )
                qtde_restante -= qtde_abater
            
            # Save updates
            for lote_atualizado in lotes_para_atualizar:
                lote_atualizado.save(update_fields=["quantidade_atual", "updated_at"])
                
            MovimentacaoEstoque.objects.bulk_create(movimentacoes)
            
            custo_unitario = custo_total / quantidade_pedida if quantidade_pedida > 0 else Decimal("0")
            
            serializer.save(
                organization=organization,
                farm=farm,
                usuario=user,
                custo_unitario=custo_unitario,
                custo_total=custo_total
            )

    @action(detail=False, methods=["get"], url_path="stats")
    def stats(self, request):
        """Return statistics for the consumption dashboard."""
        organization = getattr(request.user, 'organization', None)
        if not organization:
            return Response({"error": translate_message("Usuário sem organização.")}, status=400)
            
        especie = request.query_params.get("especie")
        categoria = request.query_params.get("categoria")
        qs = self.get_queryset()
        if especie:
            species_codes = ["suino", "suinos"] if especie in {"suino", "suinos"} else [especie]
            qs = qs.filter(
                Q(lote_animal__species__code__in=species_codes)
                | Q(animais__species__code__in=species_codes)
            ).distinct()
        if categoria and categoria != "lotes":
            qs = qs.filter(categoria_destino=categoria)
            
        # 1. Total consumed in the last 30 days
        from django.utils import timezone
        from datetime import timedelta
        last_30_days = timezone.now().date() - timedelta(days=30)
        recent_qs = qs.filter(data_inicio__gte=last_30_days)
        
        total_qty = recent_qs.aggregate(total=Sum("quantidade"))["total"] or 0
        total_cost = recent_qs.aggregate(total=Sum("custo_total"))["total"] or 0
        
        # 2. Consumption by feed type (Donut chart)
        by_feed = recent_qs.values("item_estoque__nome").annotate(
            value=Sum("quantidade")
        ).order_by("-value")
        
        # 3. Latest entries
        latest = ConsumoRacaoSerializer(qs[:5], many=True).data
        
        return Response({
            "total_qty": total_qty,
            "total_cost": total_cost,
            "avg_cost_kg": total_cost / total_qty if total_qty > 0 else 0,
            "by_feed": [
                {"name": item["item_estoque__nome"], "value": float(item["value"])}
                for item in by_feed
            ],
            "latest_entries": latest
        })


@api_view(["POST", "DELETE"])
@permission_classes([IsTenantAccessAllowed])
def planned_purchase(request, item_id):
    """POST {expected_date, quantity?, notes?}: plan (or update) the purchase of the item. DELETE: cancel."""
    from . import planned_purchases as service

    if request.method == "DELETE":
        service.cancel(request.user, item_id)
        return Response(status=204)
    return Response(service.describe(service.schedule(request.user, item_id, request.data)), status=201)
