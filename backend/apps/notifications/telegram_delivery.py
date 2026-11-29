"""Dispatch eligible Telegram deliveries with a durable retry schedule."""
import re
import uuid
from datetime import timedelta
from http.client import HTTPException

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .categories import channel_allowed
from .models import NotificationDelivery
from .operational import livestock_alert_active
from .operator_scope import event_allowed
from .policy import external_role_allowed
from .telegram import bot_username


def telegram_provider():
    from apps.integrations.providers.telegram import provider

    return provider()


def telegram_delivery_configured():
    return (
        settings.TELEGRAM_DELIVERY_ENABLED
        and bool(settings.TELEGRAM_PILOT_ORGANIZATIONS)
        and bool(bot_username())
        and bool(telegram_provider().token)
    )


def telegram_recipient(user):
    connection = getattr(user, "telegramconnection", None)
    preference = getattr(user, "notification_preference", None)
    if (
        user.organization_id and user.organization.slug in settings.TELEGRAM_PILOT_ORGANIZATIONS
        and connection and connection.bot_username == bot_username() and preference
        and preference.telegram_reproductive_alerts and preference.animal_alerts
    ):
        if user.contacts is None and not user.phone_is_telegram:
            return connection.chat_id
        from .tasks import _whatsapp_phone

        phone = _whatsapp_phone(user.notification_contact("telegram"))
        if phone and connection.verified_phone == phone:
            return connection.chat_id
    return None


def _send_message(chat_id, path, delivery=None, *, reminder=False):
    """Send through the messaging contract; one recorded operation per delivery."""
    from apps.integrations import operations
    from apps.integrations.contracts.messaging import Message
    from apps.integrations.results import Status

    telegram = telegram_provider()
    message = Message(
        destination=str(chat_id),
        # Generic text only: the content stays inside the app.
        text=f"{'Você tem um lembrete da agenda' if reminder else 'Você tem um alerta de reprodução ou vacinação'} no AgroManage.\n{settings.FRONTEND_URL.rstrip('/')}{path}",
    )
    key = f"notifications.delivery:{delivery.pk}" if delivery is not None else f"telegram.adhoc:{uuid.uuid4()}"
    result = operations.run(
        idempotency_key=key, provider=telegram, operation="send", call=lambda: telegram.send(message),
        organization=delivery.notification.user.organization if delivery is not None else None,
        source=("notifications.notificationdelivery", delivery.pk) if delivery is not None else None,
    )
    if result.status in (Status.SENT, Status.DELIVERED):
        return "sent", "", None
    if result.status == Status.PENDING:
        return "pending", "Limite de envio do Telegram.", result.retry_after or 60
    if result.status == Status.FAILED:
        return "failed", result.detail or "O Telegram recusou o destinatário ou a configuração.", None
    return "unknown", "O Telegram não confirmou a entrega.", None


def dispatch_telegram_delivery(delivery_id):
    if not telegram_delivery_configured():
        return
    with transaction.atomic():
        delivery = NotificationDelivery.objects.select_for_update().filter(
            pk=delivery_id, channel=NotificationDelivery.Channel.TELEGRAM, status="pending",
        ).first()
        now = timezone.now()
        if not delivery or not delivery.telegram_send_after or delivery.telegram_send_after > now:
            return
        if delivery.processing_until:
            if delivery.processing_until > now:
                return
            delivery.status = "unknown"
            delivery.last_error = "Processamento interrompido. Resultado do envio incerto."
            delivery.processing_until = None
            delivery.save(update_fields=["status", "last_error", "processing_until", "updated_at"])
            return
        delivery.processing_until = now + timedelta(minutes=10)
        delivery.attempt_token = uuid.uuid4()
        delivery.attempts += 1
        delivery.save(update_fields=["processing_until", "attempt_token", "attempts", "updated_at"])

    notification = delivery.notification
    user = notification.user
    reminder = notification.category == "agenda" and notification.event_key.startswith("agenda.reminder:")
    if reminder:
        from apps.tasks.reminders import telegram_reminder_recipient

        chat_id = telegram_reminder_recipient(user)
    else:
        chat_id = telegram_recipient(user)
    try:
        if (
            not telegram_delivery_configured() or not chat_id or not user.is_active
            or not user.receive_system_alerts or not user.organization_id
            or not user.organization.is_active or user.organization.recovery_isolated
            or not external_role_allowed(user) or notification.campaign_id
            or not channel_allowed(notification, delivery.channel)
            or not event_allowed(user, notification.category, notification.event_key)
            or not (reminder or (
                notification.category == "animal_cycle"
                and notification.event_key.startswith("livestock.operational:")
                and livestock_alert_active(notification, telegram_only=True)
            ))
        ):
            result, detail, retry_after = "skipped", "Alerta ou destinatário não elegível.", None
        else:
            path = notification.link or ""
            if not re.fullmatch(r"/home/(seguimento/[a-z0-9-]+|agenda)", path):
                path = "/home"
            result, detail, retry_after = _send_message(chat_id, path, delivery, reminder=reminder)
    except (HTTPException, OSError, ValueError):
        result, detail, retry_after = "unknown", "O Telegram não confirmou a entrega.", None

    now = timezone.now()
    if result == "pending" and delivery.attempts >= 5:
        result, retry_after = "failed", None
    NotificationDelivery.objects.filter(
        pk=delivery.pk, status="pending", attempt_token=delivery.attempt_token,
    ).update(
        status=result, last_error=detail, processing_until=None,
        telegram_send_after=now + timedelta(seconds=retry_after) if retry_after else None,
        delivered_at=now if result == "sent" else None,
        updated_at=now,
    )
