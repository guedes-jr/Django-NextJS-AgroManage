"""QR label and field inspection endpoints (plan section 13)."""
from django.http import HttpResponse
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response

from common.permissions import IsTenantAccessAllowed

from . import qr as service
from .models import FieldInspection, QrLabel


def _manager(request):
    if request.user.role not in service.MANAGERS or not request.user.organization_id:
        raise PermissionDenied("Etiquetas são gerenciadas pelo gerente ou administrador.")


def _label(request, pk):
    label = QrLabel.objects.select_related("farm").filter(pk=pk, organization=request.user.organization).first()
    if label is None:
        raise NotFound("Etiqueta não encontrada.")
    return label


@api_view(["GET", "POST"])
@permission_classes([IsTenantAccessAllowed])
def qr_labels(request):
    """GET ?kind=&farm=&status=active|revoked|all: labels. POST {kind, object_id}: issue (one active per item)."""
    _manager(request)
    if request.method == "POST":
        label = service.issue(request.user, request.data.get("kind"), request.data.get("object_id"))
        return Response(service.describe(label), status=status.HTTP_201_CREATED)
    rows = QrLabel.objects.filter(organization=request.user.organization).select_related("farm").order_by("farm__name", "kind", "label")
    params = request.query_params
    if params.get("kind"):
        rows = rows.filter(kind=params["kind"])
    if params.get("farm"):
        rows = rows.filter(farm_id=params["farm"])
    state = params.get("status", "active")
    if state != "all":
        rows = rows.filter(status=state)
    return Response({"results": [service.describe(row) for row in rows[:500]]})


@api_view(["POST"])
@permission_classes([IsTenantAccessAllowed])
def qr_label_revoke(request, pk):
    _manager(request)
    return Response(service.describe(service.revoke(request.user, pk, request.data.get("reason", ""))))


@api_view(["POST"])
@permission_classes([IsTenantAccessAllowed])
def qr_label_replace(request, pk):
    _manager(request)
    return Response(service.describe(service.replace(request.user, pk)), status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsTenantAccessAllowed])
def qr_label_svg(request, pk):
    _manager(request)
    label = _label(request, pk)
    response = HttpResponse(service.qr_svg(label), content_type="image/svg+xml")
    response["Cache-Control"] = "private, max-age=300"
    return response


@api_view(["GET"])
@permission_classes([IsTenantAccessAllowed])
def qr_resolve(request, token):
    """What a read QR opens: the item, its farm and the allowed actions."""
    try:
        return Response(service.resolve(request.user, token))
    except service.Revoked:
        return Response({"detail": "Esta etiqueta foi substituída ou cancelada. Use a etiqueta atual do item.", "code": "revoked"}, status=status.HTTP_410_GONE)
    except service.Inactive:
        return Response({"detail": "O item desta etiqueta está inativo.", "code": "inactive"}, status=status.HTTP_409_CONFLICT)


def _inspection(row):
    return {"id": str(row.pk), "kind": row.kind, "object_id": str(row.asset_id or row.batch_id), "farm": {"id": str(row.farm_id), "name": row.farm.name},
            "date": str(row.date), "result": row.result, "result_display": row.get_result_display(), "notes": row.notes,
            "qr_label": str(row.qr_label_id) if row.qr_label_id else None, "created_by": row.created_by.full_name if row.created_by_id else None,
            "created_at": row.created_at}


@api_view(["GET", "POST"])
@permission_classes([IsTenantAccessAllowed])
def inspections(request):
    """GET ?kind=&object_id=: latest inspections of an item (managers). POST: register (idempotent by request_key)."""
    if request.method == "POST":
        row, replay = service.record_inspection(request.user, request.data)
        return Response(_inspection(row), status=status.HTTP_200_OK if replay else status.HTTP_201_CREATED)
    _manager(request)
    rows = FieldInspection.objects.filter(organization=request.user.organization).select_related("farm", "created_by").order_by("-date", "-created_at")
    params = request.query_params
    if params.get("kind"):
        rows = rows.filter(kind=params["kind"])
    if params.get("object_id"):
        rows = rows.filter(asset_id=params["object_id"]) if params.get("kind") == "asset" else rows.filter(batch_id=params["object_id"])
    return Response({"results": [_inspection(row) for row in rows[:100]]})
