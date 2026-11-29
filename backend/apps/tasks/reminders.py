"""Durable, revocable agenda reminders.

Every reminder creates the in-app notification (Web and Mobile). Roles allowed by
``apps.notifications.policy`` may also choose WhatsApp and Telegram for the same reminder.
"""
from datetime import datetime, time, timedelta
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from .models import Task

EXTERNAL_REMINDER_CHANNELS = ("whatsapp", "telegram")


def event_deadline(task):
    return timezone.make_aware(datetime.combine(task.due_date, task.start_time or time(23,59,59))) if task.due_date else None


def reminder_allowed(user, key):
    try:
        prefix, pk, version = key.split(":")
        pk, version = UUID(pk), UUID(version)
    except (ValueError, TypeError):
        return False
    if prefix != "agenda.reminder":
        return False
    task = Task.objects.filter(pk=pk, reminder_version=version, organization_id=user.organization_id, created_by=user, whatsapp_remind_at__lte=timezone.now()).exclude(status__in=["done","cancelled"]).first()
    return bool(task and user.is_active and user.organization.is_active and not user.organization.recovery_isolated and task.whatsapp_remind_at and task.due_date and event_deadline(task) + timedelta(minutes=15) >= timezone.now())


def telegram_reminder_recipient(user):
    """Linked Telegram chat for reminders: chosen per task, so alert preferences do not apply."""
    from django.conf import settings

    from apps.notifications.tasks import _whatsapp_phone
    from apps.notifications.telegram import bot_username

    connection = getattr(user, "telegramconnection", None)
    if not (user.organization_id and user.organization.slug in settings.TELEGRAM_PILOT_ORGANIZATIONS and connection and connection.chat_id and connection.bot_username == bot_username()):
        return None
    if user.contacts is None and not user.phone_is_telegram:
        return connection.chat_id
    phone = _whatsapp_phone(user.notification_contact("telegram"))
    return connection.chat_id if phone and connection.verified_phone == phone else None


def available_channels(user):
    """Which reminder channels the user can choose now (shared by Web and Mobile)."""
    from apps.notifications.categories import category_policy
    from apps.notifications.policy import external_role_allowed
    from apps.notifications.tasks import _whatsapp_phone
    from apps.notifications.telegram_delivery import telegram_delivery_configured

    policy = category_policy("agenda")
    external = external_role_allowed(user) and user.receive_system_alerts and policy.enabled
    return {
        "in_app": True,
        # WPPConnect availability is shown as a warning (``whatsapp_configured``), as before.
        "whatsapp": bool(external and policy.whatsapp_enabled and user.phone_is_whatsapp and _whatsapp_phone(user.notification_contact("whatsapp"))),
        "telegram": bool(external and policy.telegram_enabled and telegram_delivery_configured() and telegram_reminder_recipient(user)),
    }


def _schedule_external(task, user, notification, policy):
    from apps.notifications.categories import channel_allowed
    from apps.notifications.models import NotificationDelivery
    from apps.notifications.policy import external_role_allowed
    from apps.notifications.services import NotificationService
    from apps.notifications.tasks import _whatsapp_phone

    if not external_role_allowed(user) or not user.receive_system_alerts:
        return
    # The app notification also reaches the phone as push when the device is registered.
    NotificationService.schedule_external_delivery(notification, policy=policy, only_channels=[NotificationDelivery.Channel.MOBILE_PUSH])
    channels = set(task.reminder_channels or [])
    if not channels:
        return
    if "whatsapp" in channels and user.phone_is_whatsapp and _whatsapp_phone(user.notification_contact("whatsapp")):
        NotificationService.schedule_external_delivery(notification, policy=policy, only_channels=["whatsapp_web"])
        task.reminder_delivery = notification.deliveries.filter(channel=NotificationDelivery.Channel.WHATSAPP_WEB).first()
    if "telegram" in channels and channel_allowed(notification, NotificationDelivery.Channel.TELEGRAM, policy) and telegram_reminder_recipient(user):
        NotificationDelivery.objects.get_or_create(
            notification=notification, channel=NotificationDelivery.Channel.TELEGRAM,
            defaults={"telegram_send_after": timezone.now()},
        )


def collect_reminders():
    from apps.notifications.categories import category_policy
    from apps.notifications.services import NotificationService

    policy = category_policy("agenda")
    if not policy.enabled:
        return 0
    count = 0
    now = timezone.now()
    local = timezone.localtime(now)
    ids = (
        Task.objects.filter(
            whatsapp_remind_at__lte=now, reminder_sent_at__isnull=True, reminder_delivery__isnull=True,
            organization__is_active=True, organization__recovery_isolated=False, created_by__is_active=True,
        )
        .filter(due_date__gte=(local - timedelta(minutes=15)).date())
        .exclude(status__in=["done", "cancelled"])
        .order_by("whatsapp_remind_at").values_list("pk", flat=True)
    )
    for pk in ids.iterator(chunk_size=200):
        if count >= 200:
            break
        with transaction.atomic():
            task = Task.objects.select_for_update(of=("self",)).select_related("created_by__organization", "farm", "organization").filter(pk=pk).first()
            if task is None or task.reminder_sent_at or task.reminder_delivery_id or not task.created_by:
                continue
            user = task.created_by
            key = f"agenda.reminder:{task.pk}:{task.reminder_version}"
            task.reminder_sent_at = timezone.now()
            if reminder_allowed(user, key):
                when = task.due_date.strftime("%d/%m/%Y") + (f" às {task.start_time.strftime('%H:%M')}" if task.start_time else " (dia inteiro)")
                message = f"{task.title}\n{when}\n{task.farm.name if task.farm else task.organization.name}"
                if task.location:
                    message += f"\nLocal: {task.location}"
                if task.description:
                    message += f"\n{task.description}"
                notification = NotificationService.create(user, title=f"Lembrete da agenda · {task.title}"[:200], message=message, category="agenda", link="/home/agenda", event_key=key, schedule=False)
                task.reminder_notification = notification
                if notification:
                    _schedule_external(task, user, notification, policy)
                    count += 1
            task.save(update_fields=["reminder_sent_at", "reminder_notification", "reminder_delivery", "updated_at"])
    return count
