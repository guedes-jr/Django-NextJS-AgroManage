"""Telegram Bot API as a messaging provider (channel ``telegram``)."""
import re

from django.conf import settings

from ..contracts.messaging import Message, MessagingProvider
from ..fields import Field
from ..http import request_json
from ..models import IntegrationConfiguration
from ..registry import register, resolve
from ..results import ConfigurationError, DefinitiveFailure, HealthResult, OperationResult, RateLimited, Status, UncertainOutcome

TOKEN_PATTERN = re.compile(r"[0-9]+:[A-Za-z0-9_-]+")
USERNAME_PATTERN = re.compile(r"[a-z0-9_]{5,32}")


@register
class TelegramBotProvider(MessagingProvider):
    code = "telegram_bot"
    channel = "telegram"
    display_name = "Telegram Bot API"
    fields = (
        Field("bot_username", "Usuário do bot", help="Sem @, como aparece em t.me/<usuário>."),
        Field("bot_token", "Token do bot", kind="secret", help="Gerado pelo @BotFather."),
        Field("webhook_secret", "Segredo do webhook", kind="secret", help="Enviado pelo Telegram no cabeçalho X-Telegram-Bot-Api-Secret-Token."),
    )
    links = (
        ("Documentação da Bot API", "https://core.telegram.org/bots/api"),
        ("@BotFather", "https://t.me/BotFather"),
    )

    def __init__(self, configuration, opener=None):
        super().__init__(configuration)
        self.opener = opener

    @property
    def username(self):
        value = str(self.value("bot_username")).lower().lstrip("@")
        return value if USERNAME_PATTERN.fullmatch(value) and self.value("webhook_secret") else ""

    @property
    def token(self):
        value = str(self.value("bot_token"))
        return value if TOKEN_PATTERN.fullmatch(value) else ""

    @property
    def webhook_secret(self):
        return str(self.value("webhook_secret"))

    def api(self, method, payload, *, timeout=8):
        if not self.token:
            raise ConfigurationError("Token do bot ausente ou inválido.")
        options = {"opener": self.opener} if self.opener else {}
        try:
            _, body = request_json("POST", f"https://api.telegram.org/bot{self.token}/{method}", payload=payload, timeout=timeout, **options)
        except RateLimited as exc:
            parameters = (getattr(exc, "body", {}) or {}).get("parameters")
            retry_after = parameters.get("retry_after") if isinstance(parameters, dict) else None
            exc.retry_after = max(1, retry_after) if type(retry_after) is int and retry_after < 2**31 else exc.retry_after or 60
            exc.detail = "Limite de envio do Telegram."
            raise
        except DefinitiveFailure as exc:
            code = getattr(exc, "status_code", None)
            if code == 401:
                raise DefinitiveFailure("Falha de autenticação com o Telegram.", reason="auth_failed") from exc
            raise DefinitiveFailure("O Telegram recusou o destinatário ou a configuração.", reason="recipient_rejected") from exc
        if not isinstance(body, dict) or body.get("ok") is not True:
            # A 200 without a readable confirmation may still have been delivered.
            raise UncertainOutcome("O Telegram não confirmou a entrega.")
        return body.get("result") or {}

    def send(self, message: Message) -> OperationResult:
        payload = {"chat_id": message.destination, "text": message.text, "link_preview_options": {"is_disabled": True}}
        payload.update(message.metadata.get("telegram", {}))
        result = self.api("sendMessage", payload)
        return OperationResult(Status.SENT, external_reference=str(result.get("message_id", "")) if isinstance(result, dict) else "")

    def test_connection(self):
        self.validate_configuration()
        result = self.api("getMe", {}, timeout=5)
        return HealthResult(True, f"Bot @{result.get('username', '')} disponível.")


def configuration():
    """Saved Telegram configuration, or one built from the legacy environment variables."""
    try:
        return resolve("messaging", channel="telegram")
    except ConfigurationError:
        legacy = IntegrationConfiguration(
            purpose="messaging", provider=TelegramBotProvider.code, channel="telegram", display_name="Telegram (ambiente)",
            is_enabled=True, settings={"bot_username": settings.TELEGRAM_BOT_USERNAME},
        )
        legacy.set_secrets({"bot_token": settings.TELEGRAM_BOT_TOKEN, "webhook_secret": settings.TELEGRAM_WEBHOOK_SECRET})
        return legacy


def provider():
    return TelegramBotProvider(configuration())
