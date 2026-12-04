from decimal import Decimal
from django.utils.translation import gettext as translate_message
from common.operator_access import operator_scoped
from common.permissions import OrganizationRolePermission
from common.replay import ReplayableCreateMixin
"""
ViewSets for the crops app.
"""
from django.db import transaction
from django.db.models import F, Q, Sum
from django.db.models.deletion import ProtectedError
from rest_framework import viewsets, permissions, serializers, status
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    CropSale,
    Field,
    PlantingCycle,
    Planting,
    Fertilization,
    Fertigation,
    PesticideApplication,
    Irrigation,
    IrrigationPump,
    SoilAnalysis,
    AgronomistRecommendation,
    Harvest,
    HarvestBuyer,
    Tractor,
    LandPreparation,
    LaborWorker,
    LaborRecord,
    SectorStructureItem,
)
from .serializers import (
    CropSaleSerializer,
    FieldSerializer,
    PlantingCycleListSerializer,
    PlantingCycleDetailSerializer,
    PlantingSerializer,
    FertilizationSerializer,
    FertigationSerializer,
    PesticideApplicationSerializer,
    IrrigationSerializer,
    IrrigationPumpSerializer,
    SoilAnalysisSerializer,
    AgronomistRecommendationSerializer,
    HarvestSerializer,
    HarvestBuyerSerializer,
    TractorSerializer,
    LandPreparationSerializer,
    LaborWorkerSerializer,
    LaborRecordSerializer,
    SectorStructureItemSerializer,
)
from .services import (
    create_plantation, update_plantation,
    create_planting, create_fertilization,
    create_fertigation, create_pesticide_application,
    create_irrigation, create_land_preparation,
    create_labor_record, create_harvest,
    update_harvest, delete_harvest, is_packaging_item, packaging_items,
    create_crop_sale, update_crop_sale, delete_crop_sale,
    update_crop_operation, delete_crop_operation,
)
from .selectors import (
    get_plantation_dashboard,
    get_plantation_indicators,
    get_crops_dashboard,
)


class CropOperationFinanceMixin:
    """Edits and deletions of crop operations keep their finance expense aligned."""

    def perform_update(self, serializer):
        update_crop_operation(serializer, self.request)

    def perform_destroy(self, instance):
        delete_crop_operation(instance)


def _consolidate_shared_equipments(applications):
    """Evita cobrar repetidamente o mesmo equipamento em um lançamento em lote."""
    normalized = [dict(application) for application in applications]
    equipment_lists = [application.get("equipments") or [] for application in normalized]
    non_empty = [equipments for equipments in equipment_lists if equipments]
    if len(non_empty) > 1 and all(equipments == non_empty[0] for equipments in non_empty[1:]):
        first_index = next(index for index, equipments in enumerate(equipment_lists) if equipments)
        for index, application in enumerate(normalized):
            if index != first_index:
                application["equipments"] = []
    return normalized


@operator_scoped
class FieldViewSet(viewsets.ModelViewSet):
    queryset = Field.objects.select_related("farm", "sector").all()
    serializer_class = FieldSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.user.is_authenticated and self.request.user.organization:
            return qs.filter(farm__organization=self.request.user.organization)
        return qs.none()

    def perform_create(self, serializer):
        farm = serializer.validated_data.get("farm")
        organization = getattr(self.request.user, "organization", None)
        if not organization or farm.organization_id != organization.id:
            raise serializers.ValidationError({"farm": translate_message("Propriedade inválida para esta organização.")})
        serializer.save()

    def perform_update(self, serializer):
        farm = serializer.validated_data.get("farm", serializer.instance.farm)
        organization = getattr(self.request.user, "organization", None)
        if not organization or farm.organization_id != organization.id:
            raise serializers.ValidationError({"farm": translate_message("Propriedade inválida para esta organização.")})
        serializer.save()


@operator_scoped
class PlantingCycleViewSet(viewsets.ModelViewSet):
    search_fields = ("name", "crop_name", "field__name")
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_serializer_class(self):
        if self.action == "list":
            return PlantingCycleListSerializer
        return PlantingCycleDetailSerializer

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = PlantingCycle.objects.filter(
                organization=self.request.user.organization
            ).select_related("field", "farm", "sector", "responsible_user")
            status = self.request.query_params.get("status")
            if status:
                qs = qs.filter(status=status)
            field_id = self.request.query_params.get("field")
            if field_id:
                qs = qs.filter(field_id=field_id)
            farm_id = self.request.query_params.get("farm")
            if farm_id:
                qs = qs.filter(farm_id=farm_id)
            return qs
        return PlantingCycle.objects.none()

    def perform_create(self, serializer):
        create_plantation(serializer, self.request)

    def perform_update(self, serializer):
        update_plantation(serializer, self.request)

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError as exc:
            from apps.inventory.models import MovimentacaoEstoque

            if any(isinstance(obj, MovimentacaoEstoque) and obj.harvest_id for obj in exc.protected_objects):
                raise serializers.ValidationError(
                    translate_message("Exclua as colheitas com embalagens vinculadas antes de excluir a plantação.")
                ) from exc
            raise

    @action(detail=True, methods=["get"], url_path="dashboard")
    def dashboard(self, request, pk=None):
        plantation = self.get_object()
        data = get_plantation_dashboard(plantation)
        return Response(data)

    @action(detail=True, methods=["get"], url_path="indicators")
    def indicators(self, request, pk=None):
        plantation = self.get_object()
        data = get_plantation_indicators(plantation)
        return Response(data)


@operator_scoped
class SectorStructureItemViewSet(viewsets.ModelViewSet):
    serializer_class = SectorStructureItemSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        organization = getattr(self.request.user, "organization", None)
        if not organization:
            return SectorStructureItem.objects.none()
        queryset = SectorStructureItem.objects.filter(
            plantation__organization=organization
        ).select_related("plantation", "farm_structure")
        plantation_id = self.request.query_params.get("plantation")
        if plantation_id:
            queryset = queryset.filter(plantation_id=plantation_id)
        return queryset.order_by("group", "item_type")


@operator_scoped
class HarvestViewSet(viewsets.ModelViewSet):
    queryset = Harvest.objects.select_related("planting_cycle", "buyer", "created_by", "package_item").all()
    serializer_class = HarvestSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = qs.filter(
                planting_cycle__organization=self.request.user.organization
            )
            planting_cycle_id = self.request.query_params.get("planting_cycle")
            if planting_cycle_id:
                qs = qs.filter(planting_cycle_id=planting_cycle_id)
            destination = self.request.query_params.get("destination")
            if destination:
                qs = qs.filter(destination=destination)
            harvest_type = self.request.query_params.get("harvest_type")
            if harvest_type:
                qs = qs.filter(harvest_type=harvest_type)
            return qs.order_by("-harvest_date", "-created_at")
        return qs.none()

    @action(detail=False, methods=["get"], url_path="packaging-items")
    def available_packaging(self, request):
        positive_stock = Q(lotes__ativo=True, lotes__quantidade_atual__gt=0)
        items = packaging_items(request.user.organization_id).filter(
            organization__isnull=False,
        ).annotate(
            balance=Sum("lotes__quantidade_atual", filter=positive_stock, default=0),
            value=Sum(F("lotes__quantidade_atual") * F("lotes__custo_unitario"), filter=positive_stock, default=0),
        ).order_by("nome", "pk")
        return Response([
            {"id": item.pk, "name": item.nome, "available_quantity": item.balance,
             "package_unit_cost": (item.value / item.balance).quantize(Decimal("0.01")) if item.balance else 0}
            for item in items if is_packaging_item(item)
        ])

    def perform_create(self, serializer):
        create_harvest(serializer, self.request)

    def perform_update(self, serializer):
        update_harvest(serializer, self.request)

    def perform_destroy(self, instance):
        delete_harvest(instance)


@operator_scoped
class HarvestBuyerViewSet(viewsets.ModelViewSet):
    serializer_class = HarvestBuyerSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = HarvestBuyer.objects.filter(organization=self.request.user.organization)
            is_active = self.request.query_params.get("is_active")
            if is_active is not None:
                qs = qs.filter(is_active=is_active.lower() in ["1", "true", "yes"])
            return qs
        return HarvestBuyer.objects.none()

    def perform_create(self, serializer):
        if self.request.user.is_authenticated and self.request.user.organization:
            serializer.save(organization=self.request.user.organization)
        else:
            raise serializers.ValidationError({"organization": translate_message("Usuário deve pertencer a uma organização.")})


@operator_scoped
class PlantingViewSet(CropOperationFinanceMixin, viewsets.ModelViewSet):
    serializer_class = PlantingSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = Planting.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("item", "supplier", "lot", "plantation")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            return qs
        return Planting.objects.none()

    def perform_create(self, serializer):
        create_planting(serializer, self.request)


@operator_scoped
class FertilizationViewSet(CropOperationFinanceMixin, viewsets.ModelViewSet):
    serializer_class = FertilizationSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = Fertilization.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("item", "supplier", "lot", "plantation")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            return qs
        return Fertilization.objects.none()

    def perform_create(self, serializer):
        create_fertilization(serializer, self.request)


@operator_scoped
class FertigationViewSet(CropOperationFinanceMixin, viewsets.ModelViewSet):
    serializer_class = FertigationSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = Fertigation.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("item", "lot", "plantation")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            return qs
        return Fertigation.objects.none()

    def perform_create(self, serializer):
        create_fertigation(serializer, self.request)

    @action(detail=False, methods=["post"], url_path="bulk-create")
    def bulk_create(self, request):
        fertigations = (
            request.data.get("fertigations")
            if isinstance(request.data, dict)
            else request.data
        )
        if not isinstance(fertigations, list) or not fertigations:
            raise serializers.ValidationError(
                {"fertigations": translate_message("Informe ao menos uma fertirrigação.")}
            )

        serializers_to_save = []
        for index, fertigation_data in enumerate(fertigations, start=1):
            serializer = self.get_serializer(data=fertigation_data)
            try:
                serializer.is_valid(raise_exception=True)
            except serializers.ValidationError as exc:
                raise serializers.ValidationError(
                    {f"fertirrigacao_{index}": exc.detail}
                ) from exc
            serializers_to_save.append(serializer)

        created = []
        with transaction.atomic():
            for serializer in serializers_to_save:
                self.perform_create(serializer)
                created.append(serializer.instance)

        return Response(
            self.get_serializer(created, many=True).data,
            status=status.HTTP_201_CREATED,
        )


@operator_scoped
class PesticideApplicationViewSet(CropOperationFinanceMixin, viewsets.ModelViewSet):
    serializer_class = PesticideApplicationSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = PesticideApplication.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("item", "supplier", "lot", "plantation")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            return qs
        return PesticideApplication.objects.none()

    def perform_create(self, serializer):
        create_pesticide_application(serializer, self.request)

    @action(detail=False, methods=["post"], url_path="bulk-create")
    def bulk_create(self, request):
        applications = request.data.get("applications") if isinstance(request.data, dict) else request.data
        if not isinstance(applications, list) or not applications:
            raise serializers.ValidationError({"applications": translate_message("Informe ao menos uma aplicação.")})
        applications = _consolidate_shared_equipments(applications)

        serializers_to_save = []
        for index, application_data in enumerate(applications, start=1):
            serializer = self.get_serializer(data=application_data)
            try:
                serializer.is_valid(raise_exception=True)
            except serializers.ValidationError as exc:
                raise serializers.ValidationError({f"aplicacao_{index}": exc.detail})
            serializers_to_save.append(serializer)

        created = []
        with transaction.atomic():
            for serializer in serializers_to_save:
                self.perform_create(serializer)
                created.append(serializer.instance)

        return Response(self.get_serializer(created, many=True).data, status=status.HTTP_201_CREATED)


@operator_scoped
class IrrigationViewSet(ReplayableCreateMixin, CropOperationFinanceMixin, viewsets.ModelViewSet):
    serializer_class = IrrigationSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = Irrigation.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("plantation", "pump_equipment")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            return qs
        return Irrigation.objects.none()

    def perform_create(self, serializer):
        create_irrigation(serializer, self.request)


@operator_scoped
class IrrigationPumpViewSet(viewsets.ModelViewSet):
    serializer_class = IrrigationPumpSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            return IrrigationPump.objects.filter(
                organization=self.request.user.organization,
                is_active=True,
            )
        return IrrigationPump.objects.none()

    def perform_create(self, serializer):
        if self.request.user.is_authenticated and self.request.user.organization:
            serializer.save(organization=self.request.user.organization)
        else:
            raise serializers.ValidationError({"organization": translate_message("Usuário deve pertencer a uma organização.")})


@operator_scoped
class SoilAnalysisViewSet(viewsets.ModelViewSet):
    serializer_class = SoilAnalysisSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = SoilAnalysis.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("plantation", "field", "uploaded_by")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            field_id = self.request.query_params.get("field")
            if field_id:
                qs = qs.filter(field_id=field_id)
            return qs
        return SoilAnalysis.objects.none()

    def perform_create(self, serializer):
        plantation = serializer.validated_data.get("plantation")
        organization = getattr(self.request.user, "organization", None)
        if not organization or plantation.organization_id != organization.id:
            raise serializers.ValidationError({"plantation": translate_message("Plantação inválida para esta organização.")})
        uploaded_file = serializer.validated_data.get("file")
        serializer.save(
            field=plantation.field,
            uploaded_by=self.request.user,
            original_name=getattr(uploaded_file, "name", ""),
        )


@operator_scoped
class AgronomistRecommendationViewSet(viewsets.ModelViewSet):
    serializer_class = AgronomistRecommendationSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = AgronomistRecommendation.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("plantation", "field", "created_by").prefetch_related("products__item")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            status = self.request.query_params.get("status")
            if status:
                qs = qs.filter(status=status)
            return qs.order_by("suggested_application_date", "-created_at")
        return AgronomistRecommendation.objects.none()


@operator_scoped
class CropsDashboardView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        org = request.user.organization
        if not org:
            return Response({"error": translate_message("No organization")}, status=400)
        data = get_crops_dashboard(org)
        return Response(data)


@operator_scoped
class TractorViewSet(viewsets.ModelViewSet):
    serializer_class = TractorSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            return Tractor.objects.filter(organization=self.request.user.organization)
        return Tractor.objects.none()

    def perform_create(self, serializer):
        if self.request.user.is_authenticated and self.request.user.organization:
            serializer.save(organization=self.request.user.organization)
        else:
            raise serializers.ValidationError({"organization": translate_message("Usuário deve pertencer a uma organização.")})


@operator_scoped
class LandPreparationViewSet(CropOperationFinanceMixin, viewsets.ModelViewSet):
    serializer_class = LandPreparationSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = LandPreparation.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("plantation", "tractor")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            return qs.order_by("-date", "-created_at")
        return LandPreparation.objects.none()

    def perform_create(self, serializer):
        create_land_preparation(serializer, self.request)


@operator_scoped
class LaborWorkerViewSet(viewsets.ModelViewSet):
    serializer_class = LaborWorkerSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = LaborWorker.objects.filter(organization=self.request.user.organization)
            is_active = self.request.query_params.get("is_active")
            if is_active is not None:
                qs = qs.filter(is_active=is_active.lower() in ["1", "true", "yes"])
            return qs
        return LaborWorker.objects.none()

    def perform_create(self, serializer):
        if self.request.user.is_authenticated and self.request.user.organization:
            serializer.save(organization=self.request.user.organization)
        else:
            raise serializers.ValidationError({"organization": translate_message("Usuário deve pertencer a uma organização.")})


@operator_scoped
class LaborRecordViewSet(CropOperationFinanceMixin, viewsets.ModelViewSet):
    serializer_class = LaborRecordSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        if self.request.user.is_authenticated and self.request.user.organization:
            qs = LaborRecord.objects.filter(
                plantation__organization=self.request.user.organization
            ).select_related("plantation", "worker")
            plantation_id = self.request.query_params.get("plantation")
            if plantation_id:
                qs = qs.filter(plantation_id=plantation_id)
            worker_id = self.request.query_params.get("worker")
            if worker_id:
                qs = qs.filter(worker_id=worker_id)
            return qs.order_by("-activity_date", "-created_at")
        return LaborRecord.objects.none()

    def perform_create(self, serializer):
        create_labor_record(serializer, self.request)


@operator_scoped
class CropSaleViewSet(viewsets.ModelViewSet):
    serializer_class = CropSaleSerializer
    permission_classes = [OrganizationRolePermission]
    write_roles = {"admin", "manager", "operator"}

    def get_queryset(self):
        user = self.request.user
        if not (user.is_authenticated and user.organization):
            return CropSale.objects.none()
        qs = CropSale.objects.filter(organization=user.organization).select_related(
            "planting_cycle", "buyer"
        )
        params = self.request.query_params
        if params.get("planting_cycle"):
            qs = qs.filter(planting_cycle_id=params["planting_cycle"])
        if params.get("date_from"):
            qs = qs.filter(sale_date__gte=params["date_from"])
        if params.get("date_to"):
            qs = qs.filter(sale_date__lte=params["date_to"])
        return qs.order_by("-sale_date", "-created_at")

    @action(detail=False, methods=["get"], url_path="availability")
    def availability(self, request):
        from .selectors import sale_availability

        return Response(sale_availability(request.user.organization))

    def perform_create(self, serializer):
        create_crop_sale(serializer, self.request)

    def perform_update(self, serializer):
        update_crop_sale(serializer, self.request)

    def perform_destroy(self, instance):
        delete_crop_sale(instance)
