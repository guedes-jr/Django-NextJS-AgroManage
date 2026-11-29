"""AI: model providers of the assistant router (OpenCode Zen, OpenRouter, OpenAI).

The configuration, catalog of models and routing stay in /platform/ai (``AIProviderConfiguration``);
this contract puts the providers in the same catalog, field schema and operation history as the
other integrations. Each router attempt is recorded as an ``IntegrationOperation`` of purpose ``ai``.
"""
from ..base import Provider
from ..fields import Field
from ..registry import register
from ..results import HealthResult

MANAGED_AT = "/platform/ai"


class AIModelProvider(Provider):
    purpose = "ai"
    channel = "ai"
    managed_at = MANAGED_AT
    fields = (
        Field("api_key", "Chave de API", kind="secret", help="O painel tem prioridade sobre a variável de ambiente."),
        Field("timeout_seconds", "Tempo limite por tentativa (s)", kind="number", required=False, default=45),
        Field("max_model_attempts", "Tentativas por pergunta", kind="number", required=False, default=3),
    )

    @classmethod
    def describe(cls):
        return {**super().describe(), "managed_at": cls.managed_at}

    def test_connection(self):
        return HealthResult(True, f"Administrado em {MANAGED_AT}.")


@register
class OpenCodeZenAI(AIModelProvider):
    code = "opencode_zen"
    display_name = "OpenCode Zen"
    links = (("Painel do OpenCode Zen", "https://opencode.ai/zen"),)


@register
class OpenRouterAI(AIModelProvider):
    code = "openrouter"
    display_name = "OpenRouter"
    links = (("Chaves e créditos do OpenRouter", "https://openrouter.ai/settings/keys"), ("Status do OpenRouter", "https://status.openrouter.ai/"))


@register
class OpenAIAI(AIModelProvider):
    code = "openai"
    display_name = "OpenAI"
    links = (("Uso e limites da OpenAI", "https://platform.openai.com/usage"), ("Status da OpenAI", "https://status.openai.com/"))


def record_attempts(attempts, *, organization_id=None, source=None):
    """One operation per real attempt (completed or failed), with code and latency only."""
    import uuid

    from django.utils import timezone

    from ..models import IntegrationOperation
    from ..results import Status

    now = timezone.now()
    rows = [IntegrationOperation(
        purpose="ai", provider=item.get("provider") or "unknown", channel="ai", operation="generate", organization_id=organization_id,
        idempotency_key=f"ai.attempt:{uuid.uuid4()}", source_type=(source or ("", ""))[0], source_id=str((source or ("", ""))[1] or ""),
        external_reference=str(item.get("model") or "")[:200], status=Status.SENT if item["status"] == "completed" else Status.FAILED,
        reason=str(item.get("error") or ("" if item["status"] == "completed" else item["status"]))[:60], attempts=1, completed_at=now,
        latency_ms=item.get("latency_ms"),
    ) for item in attempts if item.get("status") in ("completed", "provider_error")]
    if rows:
        IntegrationOperation.objects.bulk_create(rows)
    return len(rows)
