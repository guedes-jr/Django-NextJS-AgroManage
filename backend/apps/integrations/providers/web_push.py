"""Browser push (VAPID / Web Push) as the web provider of the push channel."""
import json

from django.conf import settings

from ..contracts.messaging import PushMessage, PushProvider
from ..fields import Field
from ..models import IntegrationConfiguration
from ..registry import register, resolve
from ..results import ConfigurationError, DefinitiveFailure, HealthResult, OperationResult, Status, UncertainOutcome


@register
class WebPushProvider(PushProvider):
    code = "web_push"
    channel = "web_push"
    display_name = "Web Push (navegador)"
    fields = (
        Field("vapid_public_key", "Chave pública VAPID"),
        Field("vapid_private_key", "Chave privada VAPID", kind="secret"),
        Field("subject", "Contato (mailto:)", required=False, default="mailto:contato@agromanage.com"),
    )
    links = (("Web Push (MDN)", "https://developer.mozilla.org/docs/Web/API/Push_API"),)

    def send_batch(self, messages):
        return [self._send(message) for message in messages]

    def _send(self, message: PushMessage) -> OperationResult:
        from pywebpush import WebPushException, webpush

        private_key = self.value("vapid_private_key")
        if not private_key:
            raise ConfigurationError("Chave privada VAPID ausente.")
        subscription = message.data.get("subscription") or {}
        payload = json.dumps({"title": message.title, "body": message.body, "link": message.data.get("link", "/home/notifications")})
        try:
            webpush(subscription_info=subscription, data=payload, vapid_private_key=private_key,
                    vapid_claims={"sub": self.value("subject", "mailto:contato@agromanage.com")})
        except WebPushException as exc:
            code = getattr(getattr(exc, "response", None), "status_code", None)
            if code in (404, 410):
                return OperationResult(Status.FAILED, reason="DeviceNotRegistered", detail="Assinatura do navegador expirada.")
            if code and 400 <= code < 500:
                raise DefinitiveFailure("O serviço de push do navegador recusou a mensagem.", reason=f"http_{code}") from exc
            raise UncertainOutcome("O serviço de push do navegador não confirmou o envio.") from exc
        return OperationResult(Status.SENT)

    def test_connection(self):
        self.validate_configuration()
        return HealthResult(True, "Chaves VAPID configuradas.")


def configuration():
    try:
        return resolve("messaging", channel="web_push")
    except ConfigurationError:
        legacy = IntegrationConfiguration(
            purpose="messaging", provider=WebPushProvider.code, channel="web_push", display_name="Web Push (ambiente)", is_enabled=True,
            settings={"vapid_public_key": getattr(settings, "WEB_PUSH_VAPID_PUBLIC_KEY", ""),
                      "subject": getattr(settings, "WEB_PUSH_VAPID_SUBJECT", "mailto:contato@agromanage.com")},
        )
        legacy.set_secrets({"vapid_private_key": getattr(settings, "WEB_PUSH_VAPID_PRIVATE_KEY", "")})
        return legacy


def provider():
    return WebPushProvider(configuration())
