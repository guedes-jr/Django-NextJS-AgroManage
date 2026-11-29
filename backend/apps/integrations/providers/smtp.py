"""SMTP as the e-mail provider for notifications and account e-mails.

Without a saved configuration the Django ``EMAIL_*`` settings and ``EMAIL_BACKEND`` keep
working unchanged (console in development, locmem in tests, SMTP in production).
"""
import smtplib
import socket
import ssl

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection

from ..contracts.email import EmailMessage, EmailProvider
from ..fields import Field
from ..models import IntegrationConfiguration
from ..registry import register, resolve
from ..results import ConfigurationError, DefinitiveFailure, HealthResult, IntegrationError, OperationResult, Status, UncertainOutcome

SECURITY = (("starttls", "STARTTLS (porta 587)"), ("ssl", "SSL/TLS direto (porta 465)"), ("none", "Sem criptografia"))


@register
class SMTPProvider(EmailProvider):
    code = "smtp"
    display_name = "SMTP"
    fields = (
        Field("host", "Servidor"),
        Field("port", "Porta", kind="number", default=587),
        Field("security", "Modo de segurança", kind="select", choices=SECURITY, default="starttls"),
        Field("username", "Usuário", required=False),
        Field("password", "Senha", kind="secret", required=False),
        Field("from_email", "Remetente", kind="email", help="Ex.: Fazenda Mais <nao-responda@dominio.com>"),
        Field("reply_to", "Responder para", kind="email", required=False),
        Field("timeout", "Tempo limite (segundos)", kind="number", required=False, default=10),
    )

    @property
    def legacy(self):
        return self.configuration._state.adding

    @property
    def from_email(self):
        return str(self.value("from_email")) or settings.DEFAULT_FROM_EMAIL or "noreply@agromanage.com"

    @property
    def reply_to(self):
        value = str(self.value("reply_to"))
        return [value] if value else []

    def connection(self):
        """Explicit SMTP connection for a saved configuration; ``None`` keeps Django's backend."""
        if self.legacy:
            return None
        self.validate_configuration()
        security = self.value("security", "starttls")
        try:
            port, timeout = int(self.value("port", 587)), int(self.value("timeout", 10))
        except (TypeError, ValueError) as exc:
            raise ConfigurationError("Porta ou tempo limite inválido.") from exc
        return get_connection(
            "django.core.mail.backends.smtp.EmailBackend", host=self.value("host"), port=port,
            username=self.value("username") or None, password=self.value("password") or None,
            use_tls=security == "starttls", use_ssl=security == "ssl", timeout=timeout, fail_silently=False,
        )

    @staticmethod
    def translate(exc):
        """Map SMTP and network failures to standard errors without addresses or content."""
        if isinstance(exc, IntegrationError):
            return exc
        if isinstance(exc, smtplib.SMTPAuthenticationError):
            return DefinitiveFailure("O servidor SMTP recusou o usuário ou a senha.", reason="auth_failed")
        if isinstance(exc, smtplib.SMTPSenderRefused):
            return DefinitiveFailure("O servidor SMTP recusou o remetente.", reason="sender_refused")
        if isinstance(exc, smtplib.SMTPRecipientsRefused):
            return DefinitiveFailure("O servidor SMTP recusou o destinatário.", reason="recipient_rejected")
        if isinstance(exc, ssl.SSLError):
            return DefinitiveFailure("Certificado do servidor SMTP inválido ou modo de segurança incorreto.", reason="certificate_invalid")
        if isinstance(exc, (socket.timeout, TimeoutError)):
            return UncertainOutcome("O servidor SMTP não respondeu a tempo.", reason="timeout")
        if isinstance(exc, (ConnectionRefusedError, socket.gaierror)):
            return IntegrationError("Não foi possível conectar ao servidor SMTP.", reason="connection_error")
        if isinstance(exc, smtplib.SMTPServerDisconnected):
            return UncertainOutcome("O servidor SMTP encerrou a conexão.", reason="connection_lost")
        return UncertainOutcome("O servidor SMTP não confirmou o envio.")

    def send(self, message: EmailMessage) -> OperationResult:
        email = EmailMultiAlternatives(
            subject=message.subject, body=message.text, from_email=self.from_email, to=list(message.to),
            reply_to=[message.reply_to] if message.reply_to else self.reply_to, connection=self.connection(),
        )
        if message.html:
            email.attach_alternative(message.html, "text/html")
        try:
            email.send(fail_silently=False)
        except Exception as exc:  # noqa: BLE001 - translated to a standard outcome
            raise self.translate(exc) from exc
        return OperationResult(Status.SENT)

    def test_connection(self):
        if self.legacy:
            return HealthResult(True, "Usando a configuração de e-mail do servidor.")
        connection = self.connection()
        try:
            connection.open()
            connection.close()
        except Exception as exc:  # noqa: BLE001
            error = self.translate(exc)
            return HealthResult(False, error.detail, {"reason": error.reason})
        return HealthResult(True, "Conexão e autenticação confirmadas.")


def configuration():
    try:
        return resolve("email", channel="email")
    except ConfigurationError:
        return IntegrationConfiguration(purpose="email", provider=SMTPProvider.code, channel="email", display_name="E-mail do servidor", is_enabled=True)


def provider():
    return SMTPProvider(configuration())
