"""Native mobile push through the Expo Push Service (channel ``push``).

Two-step confirmation: sending returns tickets (accepted by Expo), receipts fetched later
say whether FCM/APNs accepted the message. Tickets are kept as ``external_reference``.
"""
from django.conf import settings

from ..contracts.messaging import PushMessage, PushProvider
from ..fields import Field
from ..http import request_json
from ..models import IntegrationConfiguration
from ..registry import register, resolve
from ..results import ConfigurationError, DefinitiveFailure, HealthResult, OperationResult, Status

SEND_URL = "https://exp.host/--/api/v2/push/send"
RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts"
TOKEN_PREFIXES = ("ExponentPushToken[", "ExpoPushToken[")
CREDENTIAL_ERRORS = {"InvalidCredentials", "MismatchSenderId"}


def valid_token(token):
    return isinstance(token, str) and token.startswith(TOKEN_PREFIXES) and token.endswith("]") and len(token) <= 255


@register
class ExpoPushProvider(PushProvider):
    code = "expo"
    display_name = "Expo Push"
    fields = (
        Field("access_token", "Token de acesso do Expo", kind="secret", required=False,
              help="Obrigatório quando a segurança reforçada de push estiver ativa no projeto."),
        Field("account", "Conta no Expo", required=False, help="Usada para montar os links do painel."),
        Field("project", "Projeto no Expo", required=False),
    )
    links = (
        ("Documentação do Expo Push", "https://docs.expo.dev/push-notifications/overview/"),
        ("Envio pelo servidor e erros", "https://docs.expo.dev/push-notifications/sending-notifications/"),
        ("Ferramenta de teste", "https://expo.dev/notifications"),
        ("Credenciais FCM", "https://docs.expo.dev/push-notifications/fcm-credentials/"),
        ("Console do Firebase", "https://console.firebase.google.com/"),
        ("Chaves Apple (APNs)", "https://developer.apple.com/account/resources/authkeys/list"),
        ("Status do Expo", "https://status.expo.dev/"),
    )

    def __init__(self, configuration, opener=None):
        super().__init__(configuration)
        self.opener = opener

    def _headers(self):
        token = self.value("access_token")
        return {"Accept-Encoding": "identity", **({"Authorization": f"Bearer {token}"} if token else {})}

    def _post(self, url, payload):
        options = {"opener": self.opener} if self.opener else {}
        return request_json("POST", url, payload=payload, headers=self._headers(), timeout=15, **options)[1]

    @staticmethod
    def payload(message: PushMessage):
        body = {"to": message.token, "title": message.title, "body": message.body, "data": message.data, "sound": "default", "priority": message.priority}
        if message.badge is not None:
            body["badge"] = message.badge
        if message.channel_id:
            body["channelId"] = message.channel_id
        if message.ttl is not None:
            body["ttl"] = message.ttl
        return body

    def send_batch(self, messages):
        if not messages:
            return []
        if len(messages) > self.batch_size:
            raise ConfigurationError("No máximo 100 mensagens por lote.")
        body = self._post(SEND_URL, [self.payload(message) for message in messages])
        tickets = body.get("data") if isinstance(body, dict) else None
        if not isinstance(tickets, list) or len(tickets) != len(messages):
            raise DefinitiveFailure("Resposta inesperada do Expo.", reason="invalid_response")
        results = []
        for ticket in tickets:
            if ticket.get("status") == "ok":
                results.append(OperationResult(Status.SENT, external_reference=str(ticket.get("id", ""))))
            else:
                error = (ticket.get("details") or {}).get("error") or "rejected"
                results.append(OperationResult(Status.FAILED, reason=error, detail=str(ticket.get("message", ""))[:300]))
        return results

    def fetch_receipts(self, references):
        if not references:
            return {}
        body = self._post(RECEIPTS_URL, {"ids": list(references)[:1000]})
        data = body.get("data") if isinstance(body, dict) else None
        results = {}
        for reference, receipt in (data or {}).items():
            if receipt.get("status") == "ok":
                results[reference] = OperationResult(Status.DELIVERED, external_reference=reference)
            else:
                error = (receipt.get("details") or {}).get("error") or "rejected"
                results[reference] = OperationResult(Status.FAILED, external_reference=reference, reason=error, detail=str(receipt.get("message", ""))[:300])
        return results

    def test_connection(self):
        # An empty receipts query validates reachability and, with enhanced security, the token.
        try:
            self._post(RECEIPTS_URL, {"ids": []})
        except DefinitiveFailure as exc:
            return HealthResult(False, "O Expo recusou o token de acesso.", {"reason": exc.reason})
        return HealthResult(True, "Serviço do Expo disponível.")


def configuration():
    try:
        return resolve("messaging", channel="push")
    except ConfigurationError:
        legacy = IntegrationConfiguration(purpose="messaging", provider=ExpoPushProvider.code, channel="push", display_name="Expo Push (padrão)", is_enabled=True)
        legacy.set_secrets({"access_token": getattr(settings, "EXPO_PUSH_ACCESS_TOKEN", "")})
        return legacy


def provider(opener=None):
    return ExpoPushProvider(configuration(), opener=opener)
