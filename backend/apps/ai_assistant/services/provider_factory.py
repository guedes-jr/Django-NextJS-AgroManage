from django.conf import settings

from .provider_router import AIProviderRouter
from .providers import (
    AIConfigurationError,
    OpenAIProvider,
    OpenCodeZenProvider,
    OpenRouterProvider,
)

PROVIDER_FACTORIES = {
    "openai": OpenAIProvider,
    "opencode_zen": OpenCodeZenProvider,
    "openrouter": OpenRouterProvider,
}
ENVIRONMENT_KEYS = {"openai": "OPENAI_API_KEY", "opencode_zen": "OPENCODE_ZEN_API_KEY", "openrouter": "OPENROUTER_API_KEY"}


def _configuration(provider_id):
    from ..models import AIProviderConfiguration

    return AIProviderConfiguration.objects.filter(provider=provider_id).first()


def resolve_credential(provider_id, configuration=None):
    """(api_key, source): the key saved in the panel first, the environment as fallback, for every provider.

    ``source`` is ``"panel"``, ``"environment"`` or ``None`` and is shown in /platform/ai, so
    replacing a key in the panel always takes effect.
    """
    configuration = configuration if configuration is not None else _configuration(provider_id)
    panel = configuration.get_api_key() if configuration else ""
    if panel:
        return panel, "panel"
    environment = getattr(settings, ENVIRONMENT_KEYS.get(provider_id, ""), "") or ""
    return (environment, "environment") if environment else ("", None)


def create_provider_client(provider_id, *, model=None, endpoint_type=None, timeout=None):
    """Build one concrete provider client for an explicit model; ``timeout`` caps this attempt."""
    factory = PROVIDER_FACTORIES.get(provider_id)
    if factory is None:
        raise AIConfigurationError(f'O provedor de IA "{provider_id}" não está disponível.')
    configuration = _configuration(provider_id)
    api_key, _ = resolve_credential(provider_id, configuration)
    configured_timeout = configuration.timeout_seconds if configuration else None
    attempt_timeout = min(value for value in (timeout, configured_timeout) if value) if (timeout or configured_timeout) else None
    if provider_id == "openrouter":
        return factory(
            model=model, api_key=api_key, timeout=attempt_timeout,
            max_output_tokens=configuration.max_output_tokens if configuration else None,
            allow_paid_models=configuration.allow_paid_models if configuration else False,
        )
    if provider_id == "opencode_zen":
        return factory(model=model, endpoint_type=endpoint_type, api_key=api_key, timeout=attempt_timeout)
    return factory(model=model, api_key=api_key, timeout=attempt_timeout)


def get_ai_provider(provider_id=None):
    """Return the catalog router, or a concrete provider when explicitly requested."""
    if provider_id is None:
        return AIProviderRouter()
    selected_provider = provider_id or settings.AI_DEFAULT_PROVIDER
    return create_provider_client(selected_provider)
