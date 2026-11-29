"""Native push for the mobile app (Expo Push), on the messaging contract.

Push text is shown on the lock screen, so it stays short and never carries financial
values; the app loads the full notification when it is opened.
"""
from datetime import timedelta

from django.db import transaction
from django.db import models
from django.utils import timezone

from .models import PushDevice

MAX_ACTIVE_DEVICES = 10
INACTIVE_AFTER = timedelta(days=90)
RECEIPT_WINDOW = timedelta(hours=24)
GENERIC_BODIES = {
    "finance": "Você tem um aviso financeiro no Fazenda Mais.",
    "overdue_payment": "Você tem um aviso financeiro no Fazenda Mais.",
}
CHANNEL_IDS = {"agenda": "agenda", "animal_cycle": "animals", "animal": "animals", "stock": "stock", "finance": "finance", "overdue_payment": "finance"}


@transaction.atomic
def register_device(user, *, token, platform, app_version="", language="", permission="granted"):
    """Attach the device token to the session user; a token moves when another user signs in on it."""
    device = PushDevice.objects.select_for_update().filter(provider=PushDevice.Provider.EXPO, token=token).first()
    values = dict(user=user, organization_id=user.organization_id, platform=platform, app_version=app_version[:30],
                  language=language[:5], permission=permission, is_active=permission == "granted",
                  deactivated_reason="" if permission == "granted" else "permission_denied", last_seen_at=timezone.now())
    if device:
        for key, value in values.items():
            setattr(device, key, value)
        device.save()
    else:
        device = PushDevice.objects.create(provider=PushDevice.Provider.EXPO, token=token, **values)
    active = PushDevice.objects.filter(user=user, is_active=True).order_by("-last_seen_at")
    stale = list(active.values_list("pk", flat=True)[MAX_ACTIVE_DEVICES:])
    if stale:
        PushDevice.objects.filter(pk__in=stale).update(is_active=False, deactivated_reason="device_limit", updated_at=timezone.now())
    return device


def remove_device(user, token, reason="signed_out"):
    return PushDevice.objects.filter(user=user, token=token, is_active=True).update(is_active=False, deactivated_reason=reason, updated_at=timezone.now())


def active_devices(user):
    return PushDevice.objects.filter(user=user, organization_id=user.organization_id, is_active=True, permission="granted")


def message_for(notification, device, badge):
    from apps.integrations.contracts.messaging import PushMessage

    title = "Fazenda Mais"
    body = GENERIC_BODIES.get(notification.category) or notification.title[:120]
    ttl = None
    if notification.category == "agenda":
        ttl = 6 * 3600
    return PushMessage(
        token=device.token, title=title, body=body, badge=badge,
        data={"notification_id": str(notification.pk), "link": notification.link or "/home/notifications"},
        channel_id=CHANNEL_IDS.get(notification.category, "general"),
        priority="high" if notification.priority == "urgent" else "default", ttl=ttl,
    )


def send_mobile_push(notification, delivery):
    """Send to each active device once per delivery attempt. Returns ``(sent_any, detail)``."""
    from apps.integrations import operations
    from apps.integrations.providers.expo_push import provider

    from .models import Notification

    from .push_overview import is_paused

    if is_paused("expo"):
        return False, "Push no aplicativo pausado pela plataforma."
    if not getattr(notification.user.organization, "push_enabled", True):
        return False, "Push desativado para esta organização pela plataforma."
    devices = list(active_devices(notification.user))
    if not devices:
        return False, "Nenhum aparelho com push ativo."
    expo = provider()
    badge = Notification.objects.filter(user=notification.user, is_read=False, archived_at__isnull=True).count()
    sent_any = False
    for device in devices:
        message = message_for(notification, device, badge)

        def call(message=message):
            return expo.send_batch([message])[0]

        result = operations.run(
            idempotency_key=f"notifications.delivery:{delivery.pk}:{delivery.attempts}:device:{device.pk}",
            provider=expo, operation="push", call=call, organization=notification.user.organization,
            source=("notifications.pushdevice", device.pk),
        )
        if result.ok:
            sent_any = True
            PushDevice.objects.filter(pk=device.pk).update(last_push_at=timezone.now())
        elif result.reason == "DeviceNotRegistered":
            PushDevice.objects.filter(pk=device.pk).update(is_active=False, deactivated_reason="DeviceNotRegistered", updated_at=timezone.now())
    return sent_any, "" if sent_any else "O Expo não aceitou o push para nenhum aparelho."


def collect_receipts(limit=1000):
    """Confirm accepted tickets with Expo receipts within the 24-hour window."""
    from apps.integrations import operations
    from apps.integrations.models import IntegrationOperation
    from apps.integrations.providers.expo_push import provider
    from apps.integrations.results import IntegrationError, Status

    now = timezone.now()
    pending = IntegrationOperation.objects.filter(provider="expo", status=Status.SENT).exclude(external_reference="")
    expired = pending.filter(completed_at__lt=now - RECEIPT_WINDOW)
    expired.update(status=Status.UNKNOWN, reason="receipt_expired", detail="O Expo não informou o resultado em 24 horas.", updated_at=now)
    rows = list(pending.filter(completed_at__gte=now - RECEIPT_WINDOW).values_list("external_reference", "source_id")[:limit])
    if not rows:
        return 0
    try:
        receipts = provider().fetch_receipts([reference for reference, _ in rows])
    except IntegrationError:
        return 0
    devices = dict(rows)
    for reference, result in receipts.items():
        operations.confirm(provider="expo", external_reference=reference, status=result.status, reason=result.reason, detail=result.detail)
        if result.reason == "DeviceNotRegistered" and devices.get(reference):
            PushDevice.objects.filter(pk=devices[reference]).update(is_active=False, deactivated_reason="DeviceNotRegistered", updated_at=now)
    return len(receipts)


def cleanup_devices():
    limit = timezone.now() - INACTIVE_AFTER
    return PushDevice.objects.filter(is_active=True, last_seen_at__lt=limit).update(is_active=False, deactivated_reason="inactive", updated_at=timezone.now())


def send_web_push(notification, delivery):
    """Browser push through the shared provider, one recorded operation per subscription."""
    from apps.integrations import operations
    from apps.integrations.contracts.messaging import PushMessage
    from apps.integrations.providers.web_push import provider

    from .models import PushSubscription

    from .push_overview import is_paused

    if is_paused("web_push"):
        return False, "Web Push pausado pela plataforma."
    if not getattr(notification.user.organization, "push_enabled", True):
        return False, "Push desativado para esta organização pela plataforma."
    web = provider()
    if not web.value("vapid_private_key"):
        return False, "Web Push não configurado."
    # A browser saved under another organization of the same user does not receive this one's pushes.
    subscriptions = list(PushSubscription.objects.filter(user=notification.user, is_active=True).filter(
        models.Q(organization__isnull=True) | models.Q(organization_id=notification.user.organization_id)))
    if not subscriptions:
        return False, "Nenhum navegador com push ativo."
    sent_any = False
    for subscription in subscriptions:
        message = PushMessage(
            token=subscription.endpoint, title=notification.title[:120],
            body=GENERIC_BODIES.get(notification.category) or notification.message[:240],
            data={"link": notification.link or "/home/notifications",
                  "subscription": {"endpoint": subscription.endpoint, "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth}}},
        )
        result = operations.run(
            idempotency_key=f"notifications.delivery:{delivery.pk}:{delivery.attempts}:browser:{subscription.pk}",
            provider=web, operation="push", call=lambda message=message: web.send(message),
            organization=notification.user.organization if notification.user.organization_id else None,
            source=("notifications.pushsubscription", subscription.pk),
        )
        if result.ok:
            sent_any = True
            PushSubscription.objects.filter(pk=subscription.pk).update(last_push_at=timezone.now())
        elif result.reason == "DeviceNotRegistered":
            PushSubscription.objects.filter(pk=subscription.pk).update(is_active=False, deactivated_reason="DeviceNotRegistered", updated_at=timezone.now())
    return sent_any, "" if sent_any else "Nenhum navegador aceitou o push."
