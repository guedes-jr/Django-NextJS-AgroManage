from decimal import Decimal

from common.pagination import StandardResultsPagination
from django.db.models import Prefetch
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.farms.models import Farm
from apps.inventory.models import LoteEstoque

from . import dairy_feeding as service
from .cattle_views import CattlePermission
from .dairy_worksheet import feed_products
from .models import DairyWorksheetCommand


class FeedingFilters(serializers.Serializer):
    categories = serializers.CharField(required=False, allow_blank=True, max_length=40)
    situation = serializers.ChoiceField(service.FEED_SITUATIONS, required=False, allow_blank=True)
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)
    start = serializers.DateField(required=False)
    end = serializers.DateField(required=False)
    item = serializers.UUIDField(required=False)
    details = serializers.BooleanField(default=False)
    select_all = serializers.BooleanField(default=False)

    def validate_categories(self, value):
        keys = value.split(",") if value else []
        if set(keys) - service.FEED_CATEGORIES.keys():
            raise serializers.ValidationError("Categoria inválida.")
        return keys

    def validate(self, values):
        if values.get("start") and values.get("end") and values["start"] > values["end"]:
            raise serializers.ValidationError({"end": "A data final deve ser igual ou posterior à inicial."})
        return values


def filtered_history(farm, commands, filters):
    if filters.get("start"):
        commands = commands.filter(receipt__date__gte=str(filters["start"]))
    if filters.get("end"):
        commands = commands.filter(receipt__period_start__lte=str(filters["end"]))
    cancelled = set(DairyWorksheetCommand.objects.filter(
        farm=farm, receipt__mode="feeding_cancel",
    ).values_list("receipt__cancelled_source", flat=True))
    categories = set(filters.get("categories", []))
    situation = filters.get("situation")
    item = str(filters["item"]) if filters.get("item") else None
    rows, total_kg, total_cost, group_count = [], Decimal(0), Decimal(0), 0
    for command in commands.only("request_key", "receipt", "effects").iterator():
        groups = []
        for index, group in enumerate(command.receipt["groups"]):
            if categories and not categories.intersection(group.get("categories", [])):
                continue
            if situation and situation not in group.get("situations", []):
                continue
            is_cancelled = f"{command.request_key}:{index}" in cancelled
            allocations = command.effects[index]["allocations"]
            prices = {allocation["item"]: allocation["cost_total"] for allocation in allocations}
            feeds = [
                {**feed, "cost_total": prices.get(feed["item"])}
                for feed in group["feeds"] if not item or feed["item"] == item
            ]
            if not feeds:
                continue
            groups.append({**group, "index": index, "feeds": feeds, "cancelled": is_cancelled})
            if not is_cancelled:
                group_count += 1
                total_kg += sum(Decimal(feed["total_kg"]) for feed in feeds)
                total_cost += sum(Decimal(feed["cost_total"] or 0) for feed in feeds)
        if groups:
            rows.append({**command.receipt, "groups": groups})
    return rows, {"total_kg": str(total_kg), "cost_total": str(total_cost), "groups": group_count}


def catalog_products(organization, filters):
    products = feed_products(organization)
    if not filters["details"]:
        return [{"id": str(item.pk), "name": item.nome} for item in products]
    end = filters.get("end", timezone.localdate())
    start = filters.get("start", end)
    lots = LoteEstoque.objects.filter(
        Q(data_validade__isnull=True) | Q(data_validade__gte=end),
        ativo=True, quantidade_atual__gt=0, data_entrada__lte=start,
    )
    results = []
    for item in products.prefetch_related(Prefetch("lotes", queryset=lots, to_attr="feeding_lots")):
        quantity = sum((lot.quantidade_atual for lot in item.feeding_lots), Decimal(0))
        value = sum((lot.quantidade_atual * (lot.custo_unitario or 0) for lot in item.feeding_lots), Decimal(0))
        results.append({
            "id": str(item.pk), "name": item.nome, "stock_kg": str(quantity),
            "unit_cost": str((value / quantity).quantize(Decimal(".0001"))) if quantity else None,
        })
    return results


class DairyFeedingView(APIView):
    permission_classes = (CattlePermission,)

    def get(self, request):
        service.require_manager(request.user)
        farm = get_object_or_404(
            Farm,
            pk=serializers.UUIDField().run_validation(request.query_params.get("farm")),
            organization=request.user.organization,
        )
        pager = StandardResultsPagination()
        filter_input = FeedingFilters(data=request.query_params)
        filter_input.is_valid(raise_exception=True)
        filters = filter_input.validated_data
        if request.query_params.get("resource") == "history":
            commands = DairyWorksheetCommand.objects.filter(
                farm=farm, receipt__mode="feeding"
            ).order_by("-created_at", "-id")
            if filters["details"]:
                records, totals = filtered_history(farm, commands, filters)
                response = pager.get_paginated_response(pager.paginate_queryset(records, request, view=self))
                response.data["totals"] = totals
                return response
            page = pager.paginate_queryset(commands, request, view=self)
            markers = {
                f"{command.request_key}:{index}"
                for command in page
                for index in range(len(command.receipt["groups"]))
            }
            cancelled = set(
                DairyWorksheetCommand.objects.filter(
                    farm=farm, receipt__cancelled_source__in=markers
                ).values_list("receipt__cancelled_source", flat=True)
            )
            results = [
                {
                    **command.receipt,
                    "groups": [
                        {
                            **group,
                            "cancelled": f"{command.request_key}:{index}" in cancelled,
                        }
                        for index, group in enumerate(command.receipt["groups"])
                    ],
                }
                for command in page
            ]
        else:
            animals = service.eligible_animals(request.user, farm.pk)
            if request.query_params.get("category"):
                animals = animals.filter(category=request.query_params["category"])
            if request.query_params.get("batch"):
                animals = animals.filter(
                    batch_id=serializers.UUIDField().run_validation(
                        request.query_params["batch"]
                    )
                )
            animals = service.feeding_selection(animals, filters.get("categories"), filters.get("situation"), filters.get("search"))
            if filters.get("start"):
                day = filters["start"]
                animals = animals.filter(
                    Q(entry_date__isnull=True) | Q(entry_date__lte=day),
                    Q(birth_date__isnull=True) | Q(birth_date__lte=day),
                )
            page = list(animals[:1001]) if filters["select_all"] else pager.paginate_queryset(animals, request, view=self)
            results = [
                {
                    "id": str(animal.pk),
                    "identifier": animal.identifier,
                    "name": getattr(
                        getattr(animal, "cattle_profile", None), "name", ""
                    ),
                    "category": animal.category,
                    "batch_code": animal.batch.batch_code if animal.batch_id else "",
                }
                for animal in page
            ]
            if filters["select_all"]:
                return Response({
                    "results": results, "limit_exceeded": len(results) > 1000,
                    "count": len(results), "next": None, "previous": None, "products": [],
                })
        response = pager.get_paginated_response(results)
        response.data["products"] = catalog_products(request.user.organization, filters)
        return response

    def post(self, request):
        service.require_manager(request.user)
        serializer = service.FeedingCommand(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(service.supply(request, serializer.validated_data))


class DairyFeedingCancellationView(APIView):
    permission_classes = (CattlePermission,)

    def post(self, request):
        service.require_manager(request.user)
        serializer = service.Cancellation(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(service.cancel(request, serializer.validated_data))
