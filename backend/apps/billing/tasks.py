import logging
from celery import shared_task
from .quotas import reconcile_storage

logger = logging.getLogger(__name__)


@shared_task
def reconcile_organization_storage():
    from apps.organizations.models import Organization
    completed = failed = 0
    for organization_id in Organization.objects.values_list("pk", flat=True).iterator(chunk_size=200):
        try:
            reconcile_storage(organization_id)
            completed += 1
        except Exception:
            failed += 1
            logger.warning("Storage reconciliation failed for organization %s", organization_id)
    return {"completed": completed, "failed": failed}


@shared_task
def expire_subscription_quotes():
    """Draft quotes past ``expires_at`` become expired (the public link used to be the only trigger)."""
    from django.utils import timezone
    from .models import SubscriptionQuote

    return SubscriptionQuote.objects.filter(status=SubscriptionQuote.Status.DRAFT, expires_at__lte=timezone.now()).update(
        status=SubscriptionQuote.Status.EXPIRED, updated_at=timezone.now(),
    )


@shared_task
def run_recurring_billing():
    """Daily cycle invoices, gateway charges, period rollover and delinquency (off by setting)."""
    from .recurring import run_cycle

    return run_cycle()


@shared_task
def reconcile_gateway_payments():
    from .recurring import enabled, reconcile_pending_payments

    return reconcile_pending_payments() if enabled() else 0


@shared_task
def send_invoice_reminders():
    """E-mail the organization administrators a few days before an open invoice is due."""
    from .reminders import send_invoice_reminders as run

    return run()



@shared_task(bind=True, max_retries=5, default_retry_delay=300)
def send_meta_paid_invoice(self, invoice_id):
    """Meta Conversions API event of a paid invoice (apps/billing/meta_conversions.py)."""
    from apps.integrations.results import DefinitiveFailure
    from .meta_conversions import enabled, send_paid_invoice
    from .models import Invoice

    invoice = Invoice.objects.select_related("organization").filter(pk=invoice_id, status=Invoice.Status.PAID).first()
    if invoice is None or not enabled():
        return "skipped"
    try:
        send_paid_invoice(invoice)
    except DefinitiveFailure as exc:
        logger.warning("Meta rejected the event of invoice %s: %s", invoice.number, exc)
        return "rejected"
    except Exception as exc:
        raise self.retry(exc=exc)
    return "sent"
