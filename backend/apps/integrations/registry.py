"""Provider registry per purpose. Adding a provider is: write the adapter, register it."""
from .results import ConfigurationError


class ProviderRegistry:
    def __init__(self):
        self._providers = {}

    def register(self, provider_class):
        key = (provider_class.purpose, provider_class.code)
        if not provider_class.purpose or not provider_class.code:
            raise ValueError("Provedor sem finalidade ou código.")
        self._providers[key] = provider_class
        return provider_class

    def get_class(self, purpose, code):
        try:
            return self._providers[(purpose, code)]
        except KeyError as exc:
            raise ConfigurationError(f'Provedor "{code}" não registrado para {purpose}.') from exc

    def create(self, configuration):
        return self.get_class(configuration.purpose, configuration.provider)(configuration)

    def catalog(self, purpose=None):
        return [cls.describe() for (item_purpose, _), cls in sorted(self._providers.items()) if purpose in (None, item_purpose)]


registry = ProviderRegistry()


def register(provider_class):
    return registry.register(provider_class)


def resolve(purpose, *, channel="", organization=None, environment=None):
    """Active configuration for an organization: its own row first, then the platform default."""
    from django.conf import settings

    from .models import IntegrationConfiguration

    environment = environment or getattr(settings, "INTEGRATIONS_ENVIRONMENT", "production")
    base = IntegrationConfiguration.objects.filter(purpose=purpose, environment=environment, is_enabled=True)
    if channel:
        base = base.filter(channel=channel)
    if organization is not None:
        own = base.filter(organization=organization).order_by("-is_default", "-updated_at").first()
        if own:
            return own
    configuration = base.filter(organization__isnull=True, is_default=True).first()
    if configuration is None:
        raise ConfigurationError("Nenhum provedor ativo para esta finalidade.")
    return configuration


def provider_for(purpose, *, channel="", organization=None, environment=None):
    return registry.create(resolve(purpose, channel=channel, organization=organization, environment=environment))
