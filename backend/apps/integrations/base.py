"""Base class shared by every provider adapter.

An adapter only talks to its provider and returns standard results. Recipient selection,
consent and role rules (``apps.notifications.policy``) stay outside the adapter.
"""
from abc import ABC
from typing import ClassVar

from . import fields as field_utils
from .results import ConfigurationError, HealthResult


class Provider(ABC):
    purpose: ClassVar[str] = ""
    code: ClassVar[str] = ""
    display_name: ClassVar[str] = ""
    channel: ClassVar[str] = ""
    fields: ClassVar[tuple[field_utils.Field, ...]] = ()
    # Links shown in /platform so the team does not need to search provider consoles.
    links: ClassVar[tuple[tuple[str, str], ...]] = ()

    def __init__(self, configuration):
        self.configuration = configuration
        self.options = dict(configuration.options or {})
        self.settings = dict(configuration.settings or {})
        self.secrets = configuration.get_secrets()

    @classmethod
    def option_fields(cls):
        return tuple(item for item in cls.fields if item.is_option)

    @classmethod
    def describe(cls):
        return {
            "purpose": cls.purpose, "provider": cls.code, "display_name": cls.display_name,
            "channel": cls.channel, "fields": field_utils.schema(cls.fields),
            "links": [{"label": label, "url": url} for label, url in cls.links],
        }

    def value(self, key, default=""):
        return self.secrets.get(key) or self.settings.get(key) or default

    def missing_fields(self):
        return field_utils.missing(self.fields, self.options, self.settings, self.secrets)

    def validate_configuration(self):
        missing = self.missing_fields()
        if missing:
            raise ConfigurationError("Campos obrigatórios ausentes: " + ", ".join(missing))

    def test_connection(self) -> HealthResult:
        """Check credentials without side effects for end users. Override per provider."""
        self.validate_configuration()
        return HealthResult(True, "Configuração completa.")
