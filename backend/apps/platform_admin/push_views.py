"""/platform → Push: operate the push channel without opening Expo, Firebase or Apple consoles."""
from django.contrib.auth import get_user_model
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.integrations.providers.expo_push import ExpoPushProvider
from apps.notifications import push_overview
from apps.notifications.models import PushDevice
from common.permissions import IsPlatformAdmin, IsPlatformStaff

from .services import record_platform_action


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def push_overview_view(request):
    from apps.integrations.providers.expo_push import configuration

    data = push_overview.overview()
    settings = configuration().settings
    account, project = settings.get("account"), settings.get("project")
    links = [{"label": label, "url": url} for label, url in ExpoPushProvider.links]
    if account and project:
        base = f"https://expo.dev/accounts/{account}/projects/{project}"
        links = [{"label": "Projeto no Expo", "url": base}, {"label": "Credenciais do EAS", "url": f"{base}/credentials"}, *links]
    links.append({"label": "Status do Firebase", "url": "https://status.firebase.google.com/"})
    links.append({"label": "Status da Apple", "url": "https://developer.apple.com/system-status/"})
    return Response({**data, "links": links})


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def push_user_diagnosis(request):
    query = str(request.query_params.get("q") or "").strip()
    if len(query) < 3:
        return Response({"detail": "Informe ao menos 3 caracteres."}, status=status.HTTP_400_BAD_REQUEST)
    users = get_user_model().objects.filter(Q(email__icontains=query) | Q(full_name__icontains=query) | Q(organization__name__icontains=query)).select_related("organization")[:10]
    return Response([push_overview.diagnose(user) for user in users])


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def push_test(request, device_id):
    device = PushDevice.objects.select_related("organization").filter(pk=device_id, is_active=True).first()
    if device is None:
        return Response({"detail": "Aparelho não encontrado ou inativo."}, status=status.HTTP_404_NOT_FOUND)
    result = push_overview.send_test(device)
    record_platform_action(request=request, action="push.test_sent", organization=device.organization, object_type="PushDevice",
                           object_id=device.pk, description="Push de teste enviado.", extra_data={"status": result.status, "reason": result.reason})
    return Response({"status": result.status, "reason": result.reason, "detail": result.detail, "ticket": result.external_reference})


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def push_pause(request):
    provider = request.data.get("provider")
    if provider not in push_overview.PROVIDERS:
        return Response({"provider": "Provedor inválido."}, status=status.HTTP_400_BAD_REQUEST)
    paused = bool(request.data.get("paused"))
    configuration = push_overview.set_paused(provider, paused, request.user)
    record_platform_action(request=request, action="push.paused" if paused else "push.resumed", object_type="IntegrationConfiguration",
                           object_id=configuration.pk, description=f"Canal {provider} {'pausado' if paused else 'retomado'}.", extra_data={"provider": provider})
    return Response({"provider": provider, "paused": paused})


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def push_receipts_now(request):
    from apps.notifications.push import collect_receipts

    return Response({"confirmed": collect_receipts()})


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def push_organization(request, organization_id):
    """Turn app and browser push on or off for one organization (batch: organization batches)."""
    from django.db import transaction

    from apps.organizations.models import Organization

    from .organization_batches import set_push

    reason = str(request.data.get("reason") or "").strip()
    enabled = bool(request.data.get("enabled"))
    if not enabled and not reason:
        return Response({"reason": "Informe o motivo da desativação."}, status=status.HTTP_400_BAD_REQUEST)
    with transaction.atomic():
        organization = Organization.objects.select_for_update().filter(pk=organization_id).first()
        if organization is None:
            return Response({"detail": "Organização não encontrada."}, status=status.HTTP_404_NOT_FOUND)
        result, message = set_push(organization, enabled)
    record_platform_action(request=request, action="push.organization_on" if enabled else "push.organization_off", organization=organization,
                           object_type="Organization", object_id=organization.pk, description=message, extra_data={"reason": reason[:300], "result": result})
    return Response({"organization": str(organization.pk), "push_enabled": organization.push_enabled, "result": result})


DEACTIVATE_FILTERS = ("app_version", "organization", "inactive_days", "platform")


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def push_devices_deactivate(request):
    """Deactivate tokens in bulk: of an app version, of an organization or not seen for N days.

    ``dry_run`` (default true) only counts; the confirmation repeats the call with ``dry_run=false``.
    """
    from datetime import timedelta

    from django.utils import timezone

    filters = {key: request.data.get(key) for key in DEACTIVATE_FILTERS if request.data.get(key) not in (None, "")}
    if not filters:
        return Response({"detail": "Escolha ao menos um filtro."}, status=status.HTTP_400_BAD_REQUEST)
    from apps.notifications.models import PushSubscription

    devices = PushDevice.objects.filter(is_active=True)
    # Browsers follow the same lifecycle (no app version): included unless a mobile platform or version is chosen.
    browsers = PushSubscription.objects.filter(is_active=True) if filters.get("platform") in (None, "web") and "app_version" not in filters else PushSubscription.objects.none()
    if filters.get("platform") == "web":
        devices = PushDevice.objects.none()
    if "app_version" in filters:
        devices = devices.filter(app_version=str(filters["app_version"]))
    if "organization" in filters:
        devices = devices.filter(organization_id=filters["organization"])
        browsers = browsers.filter(organization_id=filters["organization"])
    if filters.get("platform") in ("android", "ios"):
        devices = devices.filter(platform=filters["platform"])
    if "inactive_days" in filters:
        try:
            days = max(1, int(filters["inactive_days"]))
        except (TypeError, ValueError):
            return Response({"inactive_days": "Informe um número de dias."}, status=status.HTTP_400_BAD_REQUEST)
        devices = devices.filter(last_seen_at__lt=timezone.now() - timedelta(days=days))
        browsers = browsers.filter(updated_at__lt=timezone.now() - timedelta(days=days))
    count = devices.count() + browsers.count()
    if str(request.data.get("dry_run", "true")).lower() in ("false", "0", "no"):
        devices.update(is_active=False, deactivated_reason="platform_bulk", updated_at=timezone.now())
        browsers.update(is_active=False, deactivated_reason="platform_bulk", updated_at=timezone.now())
        record_platform_action(request=request, action="push.devices_deactivated", object_type="PushDevice", object_id="bulk",
                               description=f"{count} aparelho(s) desativado(s) em massa.", extra_data={"filters": {key: str(value) for key, value in filters.items()}, "count": count})
        return Response({"deactivated": count})
    return Response({"matching": count})


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def push_credentials(request):
    """What is configured for push (never the secrets), who changed it and when, and the expiry entered manually."""
    from apps.integrations import management
    from apps.integrations.models import IntegrationConfiguration

    rows = IntegrationConfiguration.objects.filter(purpose="messaging", channel__in=["push", "web_push"]).select_related("organization", "updated_by")
    return Response([{key: value for key, value in management.describe(row).items()
                      if key in ("id", "provider", "provider_name", "display_name", "environment", "is_enabled", "secrets", "missing_fields", "updated_at", "updated_by", "credentials_expire_at", "health")}
                     for row in rows])
