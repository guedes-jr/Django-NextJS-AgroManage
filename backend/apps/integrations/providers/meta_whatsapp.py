"""Official WhatsApp through the Meta Cloud API (channel ``whatsapp``).

Business-initiated messages need an approved template, mapped per notification category
and language in the ``templates`` setting. Delivery statuses arrive by webhook and update
the recorded operation through ``operations.confirm``.
"""
import hashlib
import hmac
import json
from datetime import datetime, timezone as datetime_timezone

from ..contracts.messaging import Message, MessagingProvider
from ..fields import Field
from ..http import request_json
from ..registry import register
from ..results import (
    ConfigurationError, DefinitiveFailure, HealthResult, OperationResult, RateLimited, Status,
)

GRAPH = "https://graph.facebook.com"
# Meta error codes → standard reasons (https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes).
RATE_LIMIT_CODES = {4, 80007, 130429, 131048, 131056}
TEMPLATE_CODES = {132000, 132001, 132005, 132007, 132012, 132015, 132016}
AUTH_CODES = {0, 190, 10, 200}
WINDOW_CODES = {131047}
STATUS_MAP = {"sent": Status.SENT, "delivered": Status.DELIVERED, "read": Status.DELIVERED, "failed": Status.FAILED}


@register
class MetaCloudWhatsAppProvider(MessagingProvider):
    code = "meta_cloud"
    channel = "whatsapp"
    display_name = "WhatsApp Business (Meta Cloud API)"
    supports_templates = True
    fields = (
        Field("phone_number_id", "ID do número remetente"),
        Field("business_account_id", "ID da conta do WhatsApp Business", required=False),
        Field("access_token", "Token de acesso permanente", kind="secret"),
        Field("app_secret", "Chave secreta do app", kind="secret", help="Valida a assinatura X-Hub-Signature-256 dos webhooks."),
        Field("verify_token", "Token de verificação do webhook", kind="secret"),
        Field("api_version", "Versão da Graph API", required=False, default="v21.0"),
        Field("templates", "Modelos por categoria e idioma", kind="textarea", required=False,
              help='JSON, ex.: {"agenda": {"pt-BR": "lembrete_agenda"}, "animal_cycle": {"pt-BR": "alerta_rebanho"}}'),
    )
    links = (
        ("Visão geral da plataforma", "https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/"),
        ("Gerenciador do WhatsApp", "https://business.facebook.com/wa/manage/home/"),
        ("Códigos de erro", "https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes"),
    )

    def __init__(self, configuration, opener=None):
        super().__init__(configuration)
        self.opener = opener

    @property
    def version(self):
        return str(self.value("api_version", "v21.0")) or "v21.0"

    def template_for(self, category, language="pt-BR"):
        """Approved template name for a category and language, falling back to pt-BR."""
        raw = self.settings.get("templates") or {}
        if isinstance(raw, str):
            try:
                raw = json.loads(raw or "{}")
            except json.JSONDecodeError:
                return ""
        options = raw.get(category) if isinstance(raw, dict) else None
        if not isinstance(options, dict):
            return ""
        return str(options.get(language) or options.get("pt-BR") or "")

    def _post(self, path, payload):
        token = self.value("access_token")
        if not token or not self.value("phone_number_id"):
            raise ConfigurationError("Número remetente ou token da Meta ausente.")
        options = {"opener": self.opener} if self.opener else {}
        try:
            return request_json("POST", f"{GRAPH}/{self.version}/{path}", payload=payload, headers={"Authorization": f"Bearer {token}"}, timeout=15, **options)[1]
        except (RateLimited, DefinitiveFailure) as exc:
            error = (getattr(exc, "body", {}) or {}).get("error") or {}
            code = error.get("code")
            if code in RATE_LIMIT_CODES or isinstance(exc, RateLimited):
                raise RateLimited("Limite de envio da Meta atingido.", retry_after=getattr(exc, "retry_after", None) or 60) from exc
            if code in TEMPLATE_CODES:
                raise DefinitiveFailure("Modelo de mensagem indisponível ou com parâmetros incorretos.", reason="template_unavailable") from exc
            if code in AUTH_CODES or getattr(exc, "status_code", None) == 401:
                raise DefinitiveFailure("A Meta recusou o token de acesso.", reason="auth_failed") from exc
            if code in WINDOW_CODES:
                raise DefinitiveFailure("Fora da janela de 24 horas: é necessário um modelo aprovado.", reason="template_required") from exc
            raise DefinitiveFailure("A Meta recusou a mensagem.", reason=f"meta_{code}" if code else "rejected") from exc

    def send(self, message: Message) -> OperationResult:
        payload = {"messaging_product": "whatsapp", "recipient_type": "individual", "to": message.destination}
        if message.template:
            components = [{"type": "body", "parameters": [{"type": "text", "text": value[:1024]} for value in message.variables]}] if message.variables else []
            payload.update(type="template", template={"name": message.template, "language": {"code": message.language.replace("-", "_")}, "components": components})
        else:
            payload.update(type="text", text={"body": message.text[:4096], "preview_url": False})
        body = self._post(f"{self.value('phone_number_id')}/messages", payload)
        messages = body.get("messages") if isinstance(body, dict) else None
        reference = messages[0].get("id", "") if isinstance(messages, list) and messages and isinstance(messages[0], dict) else ""
        return OperationResult(Status.SENT, external_reference=reference)

    def test_connection(self):
        self.validate_configuration()
        options = {"opener": self.opener} if self.opener else {}
        try:
            _, body = request_json("GET", f"{GRAPH}/{self.version}/{self.value('phone_number_id')}?fields=display_phone_number,verified_name",
                                   headers={"Authorization": f"Bearer {self.value('access_token')}"}, timeout=10, **options)
        except DefinitiveFailure as exc:
            return HealthResult(False, "A Meta recusou o token ou o número informado.", {"reason": exc.reason})
        return HealthResult(True, f"Número {body.get('verified_name') or body.get('display_phone_number') or ''} disponível.".strip())

    # Webhooks ----------------------------------------------------------------------------
    def verify_challenge(self, params):
        if params.get("hub.mode") == "subscribe" and self.value("verify_token") and hmac.compare_digest(str(params.get("hub.verify_token", "")), str(self.value("verify_token"))):
            return str(params.get("hub.challenge", ""))
        return None

    def valid_signature(self, payload: bytes, header: str):
        secret = str(self.value("app_secret"))
        if not secret or not header.startswith("sha256="):
            return False
        expected = hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, header.split("=", 1)[1])

    def parse_status_event(self, payload):
        events = []
        for entry in payload.get("entry") or []:
            for change in entry.get("changes") or []:
                for item in (change.get("value") or {}).get("statuses") or []:
                    status = STATUS_MAP.get(item.get("status"))
                    if not status or not item.get("id"):
                        continue
                    try:
                        occurred = datetime.fromtimestamp(int(item.get("timestamp")), tz=datetime_timezone.utc)
                    except (TypeError, ValueError):
                        occurred = None
                    errors = item.get("errors") or [{}]
                    events.append({
                        "event_id": f"{item['id']}:{item.get('status')}:{item.get('timestamp', '')}", "external_reference": item["id"],
                        "status": status, "occurred_at": occurred, "event_type": item.get("status", ""),
                        "reason": f"meta_{errors[0].get('code')}" if status == Status.FAILED and errors[0].get("code") else "",
                    })
        return events
