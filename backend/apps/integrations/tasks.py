"""Periodic jobs of the integrations core."""
from celery import shared_task


@shared_task(name="apps.integrations.tasks.remind_expiring_credentials")
def remind_expiring_credentials():
    """Daily: e-mail platform administrators about credentials expiring within 30 days (each at most weekly)."""
    from django.conf import settings
    from django.core.cache import cache
    from django.core.mail import send_mail

    from apps.platform_admin.models import PlatformStaffProfile

    from .management import expiring_credentials

    rows = [row for row in expiring_credentials(30) if cache.add(f"integration-expiry:{row.pk}:{row.credentials_expire_at}", 1, timeout=7 * 86400)]
    if not rows:
        return 0
    recipients = sorted(set(PlatformStaffProfile.objects.filter(is_active=True, user__is_active=True, role__in=("platform_owner", "platform_admin"))
                            .exclude(user__email="").values_list("user__email", flat=True)))
    if recipients:
        lines = "\n".join(f"- {row.display_name} ({row.get_purpose_display()}, {row.environment}): vence em {row.credentials_expire_at:%d/%m/%Y}" for row in rows)
        send_mail(subject="Credenciais de integração perto do vencimento — Fazenda Mais",
                  message=f"{lines}\n\nRenove em {settings.FRONTEND_URL.rstrip('/')}/platform/integrations",
                  from_email=settings.DEFAULT_FROM_EMAIL, recipient_list=recipients, fail_silently=True)
    return len(rows)
