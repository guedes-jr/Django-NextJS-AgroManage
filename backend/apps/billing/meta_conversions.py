"""Meta Conversions API: tell the marketing pixel when a subscription invoice is paid.

Only the paying event leaves the platform: "Subscribe" for an organization's first paid
invoice, "Purchase" for the following ones, with value, currency and the invoice number as
event_id (Meta drops duplicates). The only personal data is the organization's billing
e-mail and id, both SHA-256 hashed as Meta requires. Nothing about farms, herds or finance.

Off unless META_PIXEL_ID and META_CONVERSIONS_TOKEN are set (backend .env only; never in the
frontend or in git). META_CONVERSIONS_TEST_EVENT_CODE routes events to Events Manager › Test.
"""
import hashlib
import logging

from django.conf import settings

logger = logging.getLogger(__name__)

GRAPH = "https://graph.facebook.com"


def enabled():
    return bool(getattr(settings, "META_PIXEL_ID", "") and getattr(settings, "META_CONVERSIONS_TOKEN", ""))


def _hash(value):
    value = (value or "").strip().lower()
    return hashlib.sha256(value.encode("utf-8")).hexdigest() if value else None


def build_event(invoice):
    from .models import Invoice

    first = not Invoice.objects.filter(organization_id=invoice.organization_id, status=Invoice.Status.PAID, paid_at__lt=invoice.paid_at).exists()
    organization = invoice.organization
    user_data = {"external_id": [_hash(str(organization.pk))]}
    if email := _hash(organization.email):
        user_data["em"] = [email]
    return {
        "event_name": "Subscribe" if first else "Purchase",
        "event_time": int(invoice.paid_at.timestamp()),
        "event_id": f"invoice-{invoice.number}",
        "action_source": "system_generated",
        "user_data": user_data,
        "custom_data": {"value": float(invoice.total), "currency": invoice.currency or "BRL", "order_id": invoice.number},
    }


def send_paid_invoice(invoice):
    """POST one event. Raises the integrations HTTP errors so the task can retry."""
    from apps.integrations.http import request_json

    payload = {"data": [build_event(invoice)]}
    if code := getattr(settings, "META_CONVERSIONS_TEST_EVENT_CODE", ""):
        payload["test_event_code"] = code
    version = getattr(settings, "META_GRAPH_VERSION", "v21.0") or "v21.0"
    return request_json(
        "POST", f"{GRAPH}/{version}/{settings.META_PIXEL_ID}/events", payload=payload,
        headers={"Authorization": f"Bearer {settings.META_CONVERSIONS_TOKEN}"}, timeout=10,
    )[1]


def schedule_paid_invoice(invoice):
    """Queue the event after the payment commits; a Meta outage never blocks billing."""
    if not enabled():
        return
    from django.db import transaction

    from .tasks import send_meta_paid_invoice

    invoice_id = invoice.pk
    transaction.on_commit(lambda: send_meta_paid_invoice.delay(str(invoice_id)))
