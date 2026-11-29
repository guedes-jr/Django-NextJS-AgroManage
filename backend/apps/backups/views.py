"""Organization backup settings and history (administrator) and platform overview."""
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from common.permissions import IsPlatformAdmin, IsPlatformStaff, IsTenantAccessAllowed

from . import service
from .models import BackupPolicy, BackupRun


class PolicyInput(serializers.Serializer):
    enabled = serializers.BooleanField(required=False)
    frequency = serializers.ChoiceField(choices=BackupPolicy.Frequency.choices, required=False)
    hour = serializers.IntegerField(min_value=0, max_value=23, required=False)
    weekday = serializers.IntegerField(min_value=0, max_value=6, required=False)


def _admin(request):
    if request.user.role != "admin" or not request.user.organization_id:
        raise PermissionDenied("Backup disponível ao administrador da organização.")
    return request.user.organization


@api_view(["GET", "PATCH"])
@permission_classes([IsTenantAccessAllowed])
def organization_backup(request):
    """GET: last verified copy, next run, history and alerts. PATCH: activation, frequency and time."""
    organization = _admin(request)
    if request.method == "PATCH":
        data = PolicyInput(data=request.data)
        data.is_valid(raise_exception=True)
        policy = service.policy_for(organization)
        for key, value in data.validated_data.items():
            setattr(policy, key, value)
        policy.updated_by = request.user
        policy.save()
    return Response(service.overview(organization))


@api_view(["POST"])
@permission_classes([IsTenantAccessAllowed])
def organization_backup_run(request):
    """Copy now (same pipeline; an open copy of the organization is returned instead of a second one)."""
    organization = _admin(request)
    run, created = service.request_run(organization, trigger=BackupRun.Trigger.MANUAL, user=request.user)
    return Response(service.describe_run(run), status=status.HTTP_202_ACCEPTED if created else status.HTTP_200_OK)


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def platform_backups(request):
    """Every organization with backup turned on: last verified copy, retention and alerts."""
    rows = []
    for policy in BackupPolicy.objects.filter(enabled=True).select_related("organization").order_by("organization__name"):
        last = BackupRun.objects.filter(organization=policy.organization, status=BackupRun.Status.VERIFIED).order_by("-verified_at").first()
        failed = BackupRun.objects.filter(organization=policy.organization, status=BackupRun.Status.FAILED).order_by("-created_at").first()
        rows.append({"organization": {"id": str(policy.organization_id), "name": policy.organization.name}, "frequency": policy.frequency, "hour": policy.hour,
                     "retention": policy.retention, "last_verified_at": last.verified_at if last else None, "last_size": last.size if last else None,
                     "last_failure": {"stage": failed.error_stage, "code": failed.error_code, "at": failed.created_at} if failed else None,
                     "alerts": service.alerts(policy.organization)})
    return Response({"results": rows})


@api_view(["PATCH"])
@permission_classes([IsPlatformAdmin])
def platform_backup_retention(request, organization_id):
    retention = serializers.IntegerField(min_value=1, max_value=365).run_validation(request.data.get("retention"))
    policy = BackupPolicy.objects.filter(organization_id=organization_id).first()
    if policy is None:
        return Response({"detail": "Organização sem política de backup."}, status=status.HTTP_404_NOT_FOUND)
    policy.retention = retention
    policy.save(update_fields=["retention", "updated_at"])
    return Response({"retention": policy.retention})
