"""
Serviços de email para notificações.
"""
import logging
from datetime import timedelta

from django.core.mail import send_mail
from django.template.loader import render_to_string
from django.utils import timezone

from .categories import channel_allowed, email_category_queryset
from .models import Notification, NotificationPreference

logger = logging.getLogger(__name__)


class EmailNotificationService:
    """Serviço para enviar notificações por email"""

    @staticmethod
    def send_notification_email(user, notification: Notification):
        """
        Envia uma notificação individual por email.
        """
        from .operator_scope import event_allowed
        from .policy import external_role_allowed
        if not user.receive_system_alerts or not external_role_allowed(user) or not event_allowed(user, notification.category, notification.event_key):
            return False
        pref, _ = NotificationPreference.objects.get_or_create(user=user)
        
        if not pref.email_notifications or not channel_allowed(notification, "email") or (notification.type == "marketing" and not pref.marketing_alerts):
            return False
        
        # Check if this notification type is enabled
        type_mapping = {
            "stock": pref.stock_alerts,
            "animal": pref.animal_alerts,
            "finance": pref.financial_alerts,
            "report": pref.report_alerts,
        }
        
        if notification.type in type_mapping and not type_mapping[notification.type]:
            return

        subject = f"[Fazenda Mais] {notification.title}"
        from .noise import notification_text
        message = notification_text(notification)
        html_content = render_to_string("notifications/instant.html", {"user": user, "notification": notification, "message": message})

        return _deliver(f"email.notification:{notification.pk}", user, subject, message, html_content, ("notifications.notification", notification.pk))

    @staticmethod
    def send_daily_digest(user):
        """
        Envia resumo diário de notificações.
        """
        from .policy import external_role_allowed
        if not user.receive_system_alerts or not external_role_allowed(user):
            return False
        pref, _ = NotificationPreference.objects.get_or_create(user=user)
        
        if not pref.email_notifications or pref.frequency != "daily":
            return

        notifications = Notification.objects.filter(
            user=user,
            campaign__isnull=True,
            is_read=False,
            created_at__gte=timezone.now() - timedelta(days=1)
        )

        notifications = email_category_queryset(notifications, user)
        if not notifications.exists():
            return

        context = {
            "user": user,
            "notifications": notifications,
            "count": notifications.count(),
        }

        html_content = render_to_string("notifications/daily_digest.html", context)
        text_content = f"Você tem {notifications.count()} notificações não lidas."

        return _deliver(
            f"email.digest.daily:{user.pk}:{timezone.localdate().isoformat()}", user,
            f"[Fazenda Mais] Resumo diário - {notifications.count()} notificações", text_content, html_content, ("accounts.user", user.pk),
        )

    @staticmethod
    def send_weekly_digest(user):
        """
        Envia resumo semanal de notificações.
        """
        from .policy import external_role_allowed
        if not user.receive_system_alerts or not external_role_allowed(user):
            return False
        pref, _ = NotificationPreference.objects.get_or_create(user=user)
        
        if not pref.email_notifications or pref.frequency != "weekly":
            return

        notifications = Notification.objects.filter(
            user=user,
            campaign__isnull=True,
            is_read=False,
            created_at__gte=timezone.now() - timedelta(days=7)
        )

        notifications = email_category_queryset(notifications, user)
        if not notifications.exists():
            return

        context = {
            "user": user,
            "notifications": notifications,
            "count": notifications.count(),
        }

        # Same calculation as the weekly summary screens (apps/reports/weekly_summary.py).
        summary_text = ""
        if user.role in ("admin", "manager"):
            from apps.reports.weekly_summary import as_text, compute
            try:
                summary_text = as_text(compute(user))
            except Exception:  # noqa: BLE001 - the digest still goes out without the summary block
                logger.warning("Resumo semanal indisponível para o e-mail (organização %s).", user.organization_id)
        context["weekly_summary_text"] = summary_text
        html_content = render_to_string("notifications/weekly_digest.html", context)
        text_content = f"Você tem {notifications.count()} notificações não lidas esta semana." + (f"\n\n{summary_text}" if summary_text else "")

        return _deliver(
            f"email.digest.weekly:{user.pk}:{timezone.localdate().isocalendar()[:2]}", user,
            f"[Fazenda Mais] Resumo semanal - {notifications.count()} notificações", text_content, html_content, ("accounts.user", user.pk),
        )


def _deliver(key, user, subject, text, html, source):
    """Send through the e-mail provider once per key and record the outcome without addresses."""
    from apps.integrations import operations
    from apps.integrations.providers.smtp import provider
    from apps.integrations.results import OperationResult, Status

    recipient = user.notification_contact("email")
    if not recipient:
        return False
    smtp = provider()

    def call():
        try:
            send_mail(
                subject=subject, message=text, from_email=smtp.from_email, recipient_list=[recipient],
                html_message=html, fail_silently=False, connection=smtp.connection(),
            )
        except Exception as exc:  # noqa: BLE001 - translated to a standard outcome
            raise smtp.translate(exc) from exc
        return OperationResult(Status.SENT)

    result = operations.run(
        idempotency_key=key, provider=smtp, operation="send", call=call,
        organization=user.organization if user.organization_id else None, source=source,
    )
    if not result.ok:
        logger.warning("E-mail não enviado (%s): %s", result.reason or result.status, key)
    return result.ok
