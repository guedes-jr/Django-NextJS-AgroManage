"""Standard results and errors returned by every provider adapter."""
from dataclasses import dataclass, field
from typing import Any


class Status:
    SENT = "sent"            # accepted by the provider
    DELIVERED = "delivered"  # confirmed by the provider (webhook, receipt)
    FAILED = "failed"        # definitive failure
    SKIPPED = "skipped"      # blocked by policy before any provider call
    UNKNOWN = "unknown"      # outcome uncertain: never retried automatically
    PENDING = "pending"

    CHOICES = (
        (PENDING, "Pendente"),
        (SENT, "Aceita pelo provedor"),
        (DELIVERED, "Confirmada"),
        (FAILED, "Falhou"),
        (SKIPPED, "Ignorada"),
        (UNKNOWN, "Resultado incerto"),
    )
    FINAL = frozenset({DELIVERED, FAILED, SKIPPED, UNKNOWN})


@dataclass(frozen=True)
class OperationResult:
    status: str
    external_reference: str = ""
    reason: str = ""
    detail: str = ""
    retry_after: int | None = None
    data: dict[str, Any] = field(default_factory=dict)

    @property
    def ok(self):
        return self.status in (Status.SENT, Status.DELIVERED)


@dataclass(frozen=True)
class HealthResult:
    healthy: bool
    detail: str = ""
    data: dict[str, Any] = field(default_factory=dict)


class IntegrationError(Exception):
    """Base error. ``reason`` is a stable code safe to store and show."""

    reason = "provider_error"

    def __init__(self, detail="", *, reason=None, retry_after=None):
        super().__init__(detail)
        self.detail = detail
        if reason:
            self.reason = reason
        self.retry_after = retry_after


class ConfigurationError(IntegrationError):
    reason = "not_configured"


class RateLimited(IntegrationError):
    reason = "rate_limited"


class UncertainOutcome(IntegrationError):
    """The request may have reached the provider; do not resend automatically."""

    reason = "uncertain"


class DefinitiveFailure(IntegrationError):
    reason = "rejected"
