"""WhatsApp through WPPConnect (channel ``whatsapp``).

The HTTP transport stays in ``common.wppconnect`` (pairing, sessions and sends share it);
this adapter supplies its configuration and exposes the messaging contract.
"""
from django.conf import settings

from ..contracts.messaging import Message, MessagingProvider
from ..fields import Field
from ..models import IntegrationConfiguration
from ..registry import register, resolve
from ..results import ConfigurationError, HealthResult, OperationResult, Status, UncertainOutcome


@register
class WPPConnectProvider(MessagingProvider):
    code = "wppconnect"
    channel = "whatsapp"
    display_name = "WhatsApp Web (WPPConnect)"
    fields = (
        Field("base_url", "Endereço do WPPConnect", kind="url", help="Ex.: http://127.0.0.1:21465"),
        Field("session", "Sessão padrão"),
        Field("secret", "Chave secreta", kind="secret", required=False, help="Permite gerar tokens e gerenciar outras sessões."),
        Field("token", "Token fixo", kind="secret", required=False, help="Usado quando não há chave secreta."),
        Field("timeout", "Tempo limite (segundos)", kind="number", required=False, default=15),
    )
    links = (("Documentação do WPPConnect", "https://wppconnect.io/docs/"),)

    def connection(self):
        try:
            timeout = int(self.value("timeout", 15))
        except (TypeError, ValueError):
            timeout = 15
        return {
            "url": str(self.value("base_url")).rstrip("/"), "session": str(self.value("session")),
            "token": str(self.value("token")), "secret": str(self.value("secret")), "timeout": timeout,
        }

    def missing_fields(self):
        missing = super().missing_fields()
        if not self.value("secret") and not self.value("token"):
            missing.append("secret")
        return missing

    def request(self, path, method="GET", payload=None, *, session_name=None):
        from common import wppconnect

        return wppconnect.wpp_request(path, method=method, payload=payload, session_name=session_name, config=self.connection())

    def send(self, message: Message) -> OperationResult:
        self.validate_configuration()
        endpoint = message.metadata.get("endpoint", "send-message")
        payload = {"phone": message.destination, "isGroup": False, **message.metadata.get("payload", {"message": message.text})}
        _, detail = self.request(endpoint, method="POST", payload=payload)
        if detail:
            # WPPConnect gives no delivery id; a failed response may still have been sent.
            raise UncertainOutcome(detail)
        return OperationResult(Status.SENT)

    def test_connection(self):
        from common.wppconnect import is_connected

        self.validate_configuration()
        data, detail = self.request("status-session")
        if detail:
            return HealthResult(False, detail)
        return HealthResult(is_connected(data or {}), "Sessão conectada." if is_connected(data or {}) else "Sessão desconectada.")


def configuration():
    """Saved WhatsApp configuration, or one built from the legacy ``WPP_CONNECT_*`` variables."""
    try:
        saved = resolve("messaging", channel="whatsapp")
        if saved.provider == WPPConnectProvider.code:
            return saved
    except ConfigurationError:
        pass
    legacy = IntegrationConfiguration(
        purpose="messaging", provider=WPPConnectProvider.code, channel="whatsapp", display_name="WPPConnect (ambiente)",
        is_enabled=True,
        settings={
            "base_url": getattr(settings, "WPP_CONNECT_URL", ""), "session": getattr(settings, "WPP_CONNECT_SESSION", ""),
            "timeout": getattr(settings, "WPP_CONNECT_TIMEOUT_SECONDS", 15),
        },
    )
    legacy.set_secrets({"secret": getattr(settings, "WPP_CONNECT_SECRET", ""), "token": getattr(settings, "WPP_CONNECT_TOKEN", "")})
    return legacy


def provider():
    return WPPConnectProvider(configuration())


def connection_values():
    return provider().connection()
