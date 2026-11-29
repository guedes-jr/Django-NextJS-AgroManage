"""Read models for /platform → Push: channel health, devices, alerts and per-user diagnosis."""
from datetime import timedelta

from django.db.models import Count, Max, Min, Q
from django.utils import timezone

from .models import NotificationDelivery, PushDevice, PushSubscription

PROVIDERS = ("expo", "web_push")
CREDENTIAL_ERRORS = ("InvalidCredentials", "MismatchSenderId", "auth_failed", "not_configured")
# Expo / Web Push error codes → explanation and recommended action (pt-BR).
ERROR_HELP = {
    "DeviceNotRegistered": ("O app foi desinstalado ou a permissão foi revogada.", "Nenhuma ação: o aparelho é desativado automaticamente."),
    "MessageTooBig": ("A mensagem passou de 4 KB.", "Reduza título, texto ou dados da notificação."),
    "MessageRateExceeded": ("Muitas mensagens para o mesmo aparelho em pouco tempo.", "Revise o agrupamento e o limite diário da categoria."),
    "MismatchSenderId": ("A credencial FCM não corresponde ao app.", "Confira a chave da conta de serviço FCM no EAS."),
    "InvalidCredentials": ("Credencial FCM ou APNs inválida ou revogada.", "Envie novas credenciais ao EAS (npx eas credentials)."),
    "auth_failed": ("O provedor recusou o token de acesso.", "Troque o token de acesso em Integrações."),
    "not_configured": ("O provedor não está configurado.", "Preencha os campos obrigatórios em Integrações."),
    "uncertain": ("O provedor não confirmou o resultado.", "Confira a página de status do provedor."),
    "receipt_expired": ("O Expo não informou o resultado em 24 horas.", "Confira se a tarefa de resultados (push-receipts) está rodando."),
}
FAILURE_RATE_LIMIT = 0.10
PENDING_RECEIPT_LIMIT = timedelta(hours=6)


def is_paused(provider_code):
    from apps.integrations.registry import resolve
    from apps.integrations.results import ConfigurationError

    channel = "push" if provider_code == "expo" else "web_push"
    try:
        return bool(resolve("messaging", channel=channel).settings.get("paused"))
    except ConfigurationError:
        return False


def _operations():
    from apps.integrations.models import IntegrationOperation

    return IntegrationOperation.objects.filter(provider__in=PROVIDERS)


def _counts(queryset):
    rows = dict(queryset.values_list("status").annotate(total=Count("pk")))
    accepted = rows.get("sent", 0) + rows.get("delivered", 0)
    total = sum(rows.values())
    return {"total": total, "accepted": accepted, "delivered": rows.get("delivered", 0), "failed": rows.get("failed", 0),
            "skipped": rows.get("skipped", 0), "unknown": rows.get("unknown", 0), "pending": rows.get("pending", 0),
            "delivery_rate": round(rows.get("delivered", 0) / accepted * 100, 1) if accepted else None}


def overview(now=None):
    now = now or timezone.now()
    operations = _operations()
    providers = []
    for code in PROVIDERS:
        rows = operations.filter(provider=code)
        stats = rows.aggregate(
            last_accepted=Max("completed_at", filter=Q(status__in=["sent", "delivered"])),
            last_confirmed=Max("completed_at", filter=Q(status="delivered")),
        )
        credential = rows.filter(reason__in=CREDENTIAL_ERRORS).order_by("-created_at").values("reason", "created_at").first()
        providers.append({"provider": code, "paused": is_paused(code), **stats, "last_credential_error": credential})
    day, week, hour = now - timedelta(days=1), now - timedelta(days=7), now - timedelta(hours=1)
    by_platform = {}
    device_platforms = dict(PushDevice.objects.values_list("pk", "platform"))
    for source_id, status in operations.filter(provider="expo", created_at__gte=week).values_list("source_id", "status"):
        platform = device_platforms.get(_uuid(source_id), "android")
        bucket = by_platform.setdefault(platform, {"accepted": 0, "delivered": 0, "failed": 0})
        if status in ("sent", "delivered"):
            bucket["accepted"] += 1
        if status == "delivered":
            bucket["delivered"] += 1
        if status == "failed":
            bucket["failed"] += 1
    web = _counts(operations.filter(provider="web_push", created_at__gte=week))
    by_platform["web"] = {"accepted": web["accepted"], "delivered": web["accepted"], "failed": web["failed"]}
    for bucket in by_platform.values():
        bucket["delivery_rate"] = round(bucket["delivered"] / bucket["accepted"] * 100, 1) if bucket["accepted"] else None
    errors = [
        {"reason": reason, "total": total, "explanation": ERROR_HELP.get(reason, ("", ""))[0], "action": ERROR_HELP.get(reason, ("", ""))[1]}
        for reason, total in operations.filter(created_at__gte=week).exclude(reason="").values_list("reason").annotate(total=Count("pk")).order_by("-total")
    ]
    pending = operations.filter(provider="expo", status="sent").exclude(external_reference="").aggregate(total=Count("pk"), oldest=Min("completed_at"))
    devices = PushDevice.objects.all()
    active = devices.filter(is_active=True)
    deactivated_day = devices.filter(is_active=False, updated_at__gte=day)
    summary = {
        "active_by_platform": dict(active.values_list("platform").annotate(total=Count("pk"))),
        "active_by_version": list(active.values("app_version").annotate(total=Count("pk")).order_by("-total")[:10]),
        "active_by_organization": list(active.values("organization__name").annotate(total=Count("pk")).order_by("-total")[:10]),
        "permission_denied": devices.filter(permission="denied").count(),
        "deactivated_last_week": dict(devices.filter(is_active=False, updated_at__gte=week).values_list("deactivated_reason").annotate(total=Count("pk"))),
        "browsers_active": PushSubscription.objects.filter(is_active=True).count(),
    }
    alerts = []
    for item in providers:
        error = item["last_credential_error"]
        if error and error["created_at"] >= day:
            alerts.append({"code": "credential", "severity": "critical", "message": f"Erro de credencial no {item['provider']} ({error['reason']}). Confira as credenciais do provedor."})
    last_hour = _counts(operations.filter(created_at__gte=hour))
    if last_hour["total"] >= 10 and (last_hour["failed"] + last_hour["unknown"]) / last_hour["total"] > FAILURE_RATE_LIMIT:
        alerts.append({"code": "failure_rate", "severity": "warning", "message": "Mais de 10% dos pushes falharam na última hora."})
    if pending["oldest"] and pending["oldest"] < now - PENDING_RECEIPT_LIMIT:
        alerts.append({"code": "receipts_stalled", "severity": "warning", "message": "Há resultados do Expo pendentes há mais de 6 horas."})
    active_total = active.count()
    if active_total and deactivated_day.count() > active_total * 0.2:
        alerts.append({"code": "devices_drop", "severity": "warning", "message": "Mais de 20% dos aparelhos foram desativados nas últimas 24 horas."})
    return {
        "providers": providers, "volume": {"day": _counts(operations.filter(created_at__gte=day)), "week": _counts(operations.filter(created_at__gte=week))},
        "by_platform": by_platform, "errors": errors,
        "pending_receipts": {"total": pending["total"], "oldest": pending["oldest"]}, "devices": summary, "alerts": alerts,
    }


def _uuid(value):
    import uuid

    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError):
        return None


def diagnose(user):
    """Why a user does or does not get push: devices, recent deliveries and blocking reasons."""
    from .policy import external_block_reason
    from .services import NotificationService

    pref = NotificationService.get_user_preferences(user)
    reasons = []
    if external_block_reason(user):
        reasons.append("role_not_allowed")
    if not user.receive_system_alerts:
        reasons.append("alerts_disabled")
    if not pref.push_notifications:
        reasons.append("push_preference_off")
    devices = PushDevice.objects.filter(user=user).order_by("-last_seen_at")
    if not devices.filter(is_active=True, permission="granted").exists():
        reasons.append("no_active_device")
    deliveries = NotificationDelivery.objects.filter(notification__user=user, channel__in=["mobile_push", "web_push"]).select_related("notification").order_by("-created_at")[:20]
    return {
        "user": {"id": str(user.pk), "email": user.email, "role": user.role, "organization": user.organization.name if user.organization_id else ""},
        "blocking_reasons": reasons,
        "devices": [{"id": str(item.pk), "platform": item.platform, "app_version": item.app_version, "permission": item.permission,
                     "is_active": item.is_active, "deactivated_reason": item.deactivated_reason, "last_seen_at": item.last_seen_at, "last_push_at": item.last_push_at} for item in devices],
        "browsers": PushSubscription.objects.filter(user=user, is_active=True).count(),
        "deliveries": [{"id": str(item.pk), "channel": item.channel, "status": item.status, "last_error": item.last_error,
                        "category": item.notification.category, "created_at": item.created_at} for item in deliveries],
    }


def send_test(device):
    """Test push to one device, recorded in the history; returns the operation result."""
    import uuid

    from apps.integrations import operations
    from apps.integrations.contracts.messaging import PushMessage
    from apps.integrations.providers.expo_push import provider

    expo = provider()
    message = PushMessage(token=device.token, title="Fazenda Mais", body="Push de teste enviado pela equipe da plataforma.", data={"link": "/home/notifications"}, channel_id="general")
    return operations.run(
        idempotency_key=f"platform.push-test:{device.pk}:{uuid.uuid4()}", provider=expo, operation="push_test",
        call=lambda: expo.send_batch([message])[0], organization=device.organization, source=("notifications.pushdevice", device.pk),
    )


def set_paused(provider_code, paused, user):
    """Emergency switch: while paused, deliveries of the provider are skipped with a reason."""
    from django.conf import settings

    from apps.integrations.models import IntegrationConfiguration
    from apps.integrations.providers import expo_push, web_push

    module = expo_push if provider_code == "expo" else web_push
    configuration = module.configuration()
    if configuration._state.adding:
        configuration.is_default = True
        configuration.environment = settings.INTEGRATIONS_ENVIRONMENT
        configuration.display_name = module.provider().display_name
    configuration.settings = {**configuration.settings, "paused": bool(paused)}
    configuration.updated_by = user
    configuration.save()
    return IntegrationConfiguration.objects.get(pk=configuration.pk)
