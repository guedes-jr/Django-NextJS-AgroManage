"""Monthly milk closing endpoints (manager/administrator, own organization only)."""
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.farms.models import Farm
from common.permissions import IsTenantAccessAllowed

from . import milk_closing as service
from .models import MilkMonthlyClosing


def _guard(request):
    if request.user.role not in {"admin", "manager"} or not request.user.organization_id:
        raise PermissionDenied("Fechamento disponível ao gerente ou administrador.")
    return request.user.organization


def _farm(organization, value):
    farm = Farm.objects.filter(pk=value, organization=organization).first() if value else None
    if farm is None:
        raise ValidationError({"farm": "Escolha uma fazenda da organização."})
    return farm


@api_view(["GET", "POST"])
@permission_classes([IsTenantAccessAllowed])
def milk_closings(request):
    """GET ?month=AAAA-MM&farm=<id>: preview with the closing state. POST {month, farm}: open."""
    organization = _guard(request)
    source = request.query_params if request.method == "GET" else request.data
    farm = _farm(organization, source.get("farm"))
    competence = service.parse_month(source.get("month"))
    closing = MilkMonthlyClosing.objects.filter(organization=organization, farm=farm, competence=competence).first()
    if request.method == "POST":
        closing = service.open_closing(organization, farm, competence)
        return Response(service.describe(closing), status=status.HTTP_201_CREATED)
    if closing is not None:
        return Response(service.describe(closing))
    return Response({"id": None, "status": "not_started", "status_display": "Não iniciado", "version": 0, "adjustments": [], "history": [],
                     **service.compute(organization, farm, competence)})


@api_view(["POST"])
@permission_classes([IsTenantAccessAllowed])
def milk_closing_action(request, closing_id, action):
    organization = _guard(request)
    data = request.data
    if action == "review":
        closing = service.to_review(closing_id, organization, data.get("expected_version"))
    elif action == "adjustments":
        service.add_adjustment(closing_id, organization, request.user, indicator=data.get("indicator"), amount=data.get("amount"), justification=data.get("justification"))
        closing = MilkMonthlyClosing.objects.get(pk=closing_id)
    elif action == "remove-adjustment":
        closing = service.remove_adjustment(closing_id, organization, data.get("adjustment"))
    elif action == "close":
        closing = service.close(closing_id, organization, request.user, data.get("expected_version"))
    elif action == "reopen":
        closing = service.reopen(closing_id, organization, request.user, data.get("justification"), data.get("expected_version"))
    else:
        raise ValidationError({"detail": "Ação desconhecida."})
    return Response(service.describe(MilkMonthlyClosing.objects.select_related("farm", "organization", "closed_by").get(pk=closing.pk)))
