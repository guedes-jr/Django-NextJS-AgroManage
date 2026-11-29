"""Active provider of the WhatsApp channel: a saved configuration (WPPConnect or Meta) or the
legacy WPPConnect environment variables."""
from ..registry import registry, resolve
from ..results import ConfigurationError


def active():
    try:
        return registry.create(resolve("messaging", channel="whatsapp"))
    except ConfigurationError:
        from .wppconnect import provider

        return provider()


def uses_meta(provider=None):
    return (provider or active()).code == "meta_cloud"
