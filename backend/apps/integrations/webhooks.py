"""Webhook deduplication shared by every provider."""
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import IntegrationWebhookEvent
from .secrets import redact


def receive(*, purpose, provider, event_id, event_type="", external_reference="", occurred_at=None):
    """Return ``(event, first_time)``. Repeated deliveries of the same event are not processed again."""
    try:
        with transaction.atomic():
            event = IntegrationWebhookEvent.objects.create(
                purpose=purpose, provider=provider, event_id=str(event_id)[:200], event_type=event_type[:80],
                external_reference=str(external_reference)[:200], occurred_at=occurred_at,
            )
            return event, True
    except IntegrityError:
        return IntegrationWebhookEvent.objects.get(provider=provider, event_id=str(event_id)[:200]), False


def finish(event, state, detail=""):
    event.state = state
    event.detail = redact(detail)
    event.processed_at = timezone.now()
    event.save(update_fields=["state", "detail", "processed_at", "updated_at"])


def is_stale(*, provider, external_reference, occurred_at):
    """True when a newer event for the same reference was already processed (out-of-order delivery)."""
    if occurred_at is None or not external_reference:
        return False
    return IntegrationWebhookEvent.objects.filter(
        provider=provider, external_reference=external_reference, state=IntegrationWebhookEvent.State.PROCESSED,
        occurred_at__gt=occurred_at,
    ).exists()
