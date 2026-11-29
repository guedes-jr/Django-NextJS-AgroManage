"""Run provider calls once per idempotency key and record the outcome.

The same key never calls the provider twice after a final result. A call interrupted
mid-flight (lease expired without result) becomes ``unknown`` and is not repeated
automatically, because the provider may already have acted on it.
"""
import time
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .models import IntegrationOperation
from .results import ConfigurationError, DefinitiveFailure, IntegrationError, OperationResult, RateLimited, Status, UncertainOutcome
from .secrets import redact

LEASE = timedelta(minutes=10)


def _result(row):
    return OperationResult(row.status, row.external_reference, row.reason, row.detail)


def record_skip(*, idempotency_key, purpose, provider, operation, reason, detail="", channel="", organization=None, source=None):
    """Register a policy block without calling the provider."""
    source_type, source_id = source or ("", "")
    row, _ = IntegrationOperation.objects.update_or_create(
        idempotency_key=idempotency_key,
        defaults=dict(
            purpose=purpose, provider=provider, channel=channel, operation=operation, organization=organization,
            source_type=source_type, source_id=str(source_id), status=Status.SKIPPED, reason=reason,
            detail=redact(detail), completed_at=timezone.now(), processing_until=None,
        ),
    )
    return _result(row)


def run(*, idempotency_key, provider, operation, call, organization=None, source=None):
    """Execute ``call()`` (returning :class:`OperationResult`) at most once for the key."""
    source_type, source_id = source or ("", "")
    now = timezone.now()
    configuration = getattr(provider, "configuration", None)
    with transaction.atomic():
        row, _ = IntegrationOperation.objects.select_for_update().get_or_create(
            idempotency_key=idempotency_key,
            defaults=dict(
                purpose=provider.purpose, provider=provider.code, channel=provider.channel, operation=operation,
                configuration=configuration if configuration is not None and not configuration._state.adding else None,
                organization=organization, source_type=source_type, source_id=str(source_id),
            ),
        )
        if row.status in Status.FINAL or row.status == Status.SENT:
            return _result(row)
        if row.retry_after and row.retry_after > now:
            return OperationResult(Status.PENDING, reason="rate_limited", retry_after=int((row.retry_after - now).total_seconds()))
        if row.processing_until:
            if row.processing_until > now:
                return OperationResult(Status.PENDING, reason="in_progress")
            row.status, row.reason, row.processing_until = Status.UNKNOWN, "interrupted", None
            row.detail = "Envio interrompido sem confirmação; confira antes de reenviar."
            row.completed_at = now
            row.save(update_fields=["status", "reason", "detail", "processing_until", "completed_at", "updated_at"])
            return _result(row)
        row.processing_until = now + LEASE
        row.attempts += 1
        row.save(update_fields=["processing_until", "attempts", "updated_at"])

    started = time.monotonic()
    retry_after = None
    try:
        result = call()
    except RateLimited as exc:
        result = OperationResult(Status.PENDING, reason=exc.reason, detail=exc.detail, retry_after=exc.retry_after or 60)
    except ConfigurationError as exc:
        result = OperationResult(Status.FAILED, reason=exc.reason, detail=exc.detail)
    except DefinitiveFailure as exc:
        result = OperationResult(Status.FAILED, reason=exc.reason, detail=exc.detail)
    except UncertainOutcome as exc:
        result = OperationResult(Status.UNKNOWN, reason=exc.reason, detail=exc.detail)
    except IntegrationError as exc:
        result = OperationResult(Status.FAILED, reason=exc.reason, detail=exc.detail)
    except Exception:  # noqa: BLE001 - transport outcome may be ambiguous; never resend blindly
        result = OperationResult(Status.UNKNOWN, reason="uncertain", detail="O provedor não confirmou o resultado.")
    if result.status == Status.PENDING and result.retry_after:
        retry_after = timezone.now() + timedelta(seconds=result.retry_after)

    with transaction.atomic():
        row = IntegrationOperation.objects.select_for_update().get(pk=row.pk)
        row.status = result.status
        row.reason = result.reason
        row.detail = redact(result.detail)
        row.external_reference = result.external_reference[:200]
        row.processing_until = None
        row.retry_after = retry_after
        row.latency_ms = int((time.monotonic() - started) * 1000)
        row.completed_at = timezone.now() if result.status != Status.PENDING else None
        row.save()
    return result


def confirm(*, provider, external_reference, status, reason="", detail=""):
    """Apply a provider confirmation (webhook or receipt) to the matching operation."""
    rows = IntegrationOperation.objects.filter(provider=provider, external_reference=external_reference)
    updated = 0
    for row in rows.select_for_update():
        if row.status == Status.DELIVERED or (row.status == Status.FAILED and status != Status.DELIVERED):
            continue
        row.status, row.reason, row.detail = status, reason, redact(detail)
        row.completed_at = timezone.now()
        row.save(update_fields=["status", "reason", "detail", "completed_at", "updated_at"])
        updated += 1
    return updated
