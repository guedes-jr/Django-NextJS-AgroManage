"""Provider health from real answers (plan section 14.2).

The catalog sync only lists models and can succeed while generation fails (balance, free model
limit, 429), so the status shown in /platform/ai comes from the router attempts and from the
panel's "Testar agora".
"""
from django.utils import timezone

AUTH_ERRORS = {"401", "402", "403"}


def attempt_error(exc):
    """Short, content-free code of a failed attempt: HTTP status, ``timeout`` or ``connection``."""
    cause = exc.__cause__ or exc.__context__ or exc
    status = getattr(cause, "status_code", None) or getattr(exc, "status_code", None)
    if status:
        return str(status)
    name = type(cause).__name__.lower()
    if "timeout" in name:
        return "timeout"
    if "connection" in name:
        return "connection"
    if type(exc).__name__ == "AIFreeTierRestrictionError":
        return "403"
    return "error"


def record_attempts(attempts):
    from ..models import AIProviderConfiguration

    by_provider = {}
    for item in attempts:
        if item.get("status") in ("completed", "provider_error"):
            by_provider.setdefault(item["provider"], []).append(item)
    now = timezone.now()
    for provider, rows in by_provider.items():
        if any(row["status"] == "completed" for row in rows):
            status, message = AIProviderConfiguration.HealthStatus.HEALTHY, "Última resposta concluída."
        elif all(row.get("error") in AUTH_ERRORS for row in rows):
            codes = ", ".join(sorted({row["error"] for row in rows}))
            status, message = AIProviderConfiguration.HealthStatus.UNAVAILABLE, f"Respostas recusadas ({codes}): confira a chave, o saldo e o limite."
        else:
            codes = ", ".join(sorted({row.get("error") or "erro" for row in rows}))
            status, message = AIProviderConfiguration.HealthStatus.DEGRADED, f"Falhas na geração ({codes})."
        AIProviderConfiguration.objects.filter(provider=provider).update(
            last_health_status=status, last_health_message=message[:500], last_health_check_at=now,
        )


def failure_code(attempts):
    """``timeout`` when every real attempt ran out of time, otherwise ``provider_error``."""
    real = [item for item in attempts if item.get("status") != "configuration_error"]
    return "timeout" if real and all(item.get("error") in {"timeout", "budget"} for item in real) else "provider_error"
