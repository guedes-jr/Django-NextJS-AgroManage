from types import SimpleNamespace
from unittest.mock import MagicMock

from django.test import TestCase, override_settings

from apps.integrations.models import IntegrationConfiguration, IntegrationOperation
from apps.integrations.providers import telegram, wppconnect
from apps.integrations.registry import registry


@override_settings(
    INTEGRATIONS_ENVIRONMENT="production", WPP_CONNECT_URL="http://env.test", WPP_CONNECT_SESSION="env",
    WPP_CONNECT_TOKEN="env-token", WPP_CONNECT_SECRET="", TELEGRAM_BOT_USERNAME="env_bot_name",
    TELEGRAM_BOT_TOKEN="1:env", TELEGRAM_WEBHOOK_SECRET="env-secret",
)
class ProviderConfigurationTests(TestCase):
    def test_adapters_are_registered(self):
        codes = {item["provider"] for item in registry.catalog("messaging")}
        self.assertTrue({"telegram_bot", "wppconnect"} <= codes)

    def test_legacy_environment_until_configuration_is_saved(self):
        self.assertEqual(wppconnect.connection_values()["url"], "http://env.test")
        self.assertEqual(telegram.provider().username, "env_bot_name")
        saved = IntegrationConfiguration.objects.create(
            purpose="messaging", provider="wppconnect", channel="whatsapp", display_name="WPP", is_enabled=True, environment="production",
            is_default=True, settings={"base_url": "http://saved.test", "session": "saved"},
        )
        saved.set_secrets({"secret": "saved-secret"})
        saved.save()
        values = wppconnect.connection_values()
        self.assertEqual((values["url"], values["session"], values["secret"], values["token"]), ("http://saved.test", "saved", "saved-secret", ""))
        bot = IntegrationConfiguration.objects.create(
            purpose="messaging", provider="telegram_bot", channel="telegram", display_name="Bot", is_enabled=True, environment="production",
            is_default=True, settings={"bot_username": "saved_bot"},
        )
        bot.set_secrets({"bot_token": "2:saved", "webhook_secret": "s"})
        bot.save()
        self.assertEqual((telegram.provider().username, telegram.provider().token), ("saved_bot", "2:saved"))

    def test_whatsapp_requires_secret_or_token(self):
        configuration = IntegrationConfiguration(purpose="messaging", provider="wppconnect", channel="whatsapp", settings={"base_url": "http://x", "session": "s"})
        self.assertEqual(wppconnect.WPPConnectProvider(configuration).missing_fields(), ["secret"])

    def test_queue_send_is_recorded_once_per_attempt(self):
        from apps.notifications.whatsapp_queue import _record_queue_send

        row = SimpleNamespace(pk="row-1", attempts=1, phone="5581999990000", body="Oi", organization_id=None, organization=None)
        transport = MagicMock(return_value=({"status": "success"}, None))
        self.assertEqual(_record_queue_send(row, transport), "")
        self.assertEqual(_record_queue_send(row, transport), "")
        transport.assert_called_once()
        operation = IntegrationOperation.objects.get(idempotency_key="whatsapp.queue:row-1:1")
        self.assertEqual((operation.provider, operation.channel, operation.status), ("wppconnect", "whatsapp", "sent"))
        failing = MagicMock(return_value=(None, "O WhatsApp Web recusou o envio da mensagem."))
        row.attempts = 2
        self.assertTrue(_record_queue_send(row, failing))
        self.assertEqual(IntegrationOperation.objects.get(idempotency_key="whatsapp.queue:row-1:2").status, "unknown")


class SMTPProviderTests(TestCase):
    def test_without_saved_configuration_django_backend_is_used(self):
        from django.core import mail

        # The test runner forces locmem as EMAIL_BACKEND; use the integration backend explicitly.
        backend = mail.get_connection("apps.integrations.mail_backend.IntegrationEmailBackend")
        with override_settings(INTEGRATIONS_FALLBACK_EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"):
            mail.send_mail("Assunto", "Corpo", None, ["destino@example.invalid"], connection=backend)
        self.assertEqual(len(mail.outbox), 1)

    @override_settings(INTEGRATIONS_ENVIRONMENT="production", DEFAULT_FROM_EMAIL="noreply@agromanage.com")
    def test_saved_configuration_sends_with_its_sender(self):
        from unittest.mock import patch

        from django.core import mail

        saved = IntegrationConfiguration.objects.create(
            purpose="email", provider="smtp", channel="email", display_name="SMTP", is_enabled=True, is_default=True,
            environment="production",
            settings={"host": "smtp.example.invalid", "port": 587, "security": "starttls", "from_email": "Fazenda <envio@example.invalid>", "reply_to": "suporte@example.invalid"},
        )
        saved.set_secrets({"password": "senha"})
        saved.save()
        sent = []
        connection = MagicMock()
        connection.send_messages.side_effect = lambda messages: sent.extend(messages) or len(messages)
        with patch("apps.integrations.providers.smtp.get_connection", return_value=connection) as factory:
            mail.send_mail("Convite", "Corpo", None, ["destino@example.invalid"], connection=mail.get_connection("apps.integrations.mail_backend.IntegrationEmailBackend"))
        kwargs = factory.call_args.kwargs
        self.assertEqual((kwargs["host"], kwargs["port"], kwargs["use_tls"], kwargs["password"]), ("smtp.example.invalid", 587, True, "senha"))
        self.assertEqual((sent[0].from_email, sent[0].reply_to), ("Fazenda <envio@example.invalid>", ["suporte@example.invalid"]))

    def test_failures_are_translated_without_addresses(self):
        import smtplib
        import ssl

        from apps.integrations.providers.smtp import SMTPProvider

        cases = {
            smtplib.SMTPAuthenticationError(535, b"bad"): "auth_failed",
            smtplib.SMTPSenderRefused(550, b"no", "a@example.invalid"): "sender_refused",
            ssl.SSLCertVerificationError("cert"): "certificate_invalid",
            TimeoutError(): "timeout",
            ConnectionRefusedError(): "connection_error",
        }
        for error, reason in cases.items():
            translated = SMTPProvider.translate(error)
            self.assertEqual(translated.reason, reason)
            self.assertNotIn("@", translated.detail)


class PaymentGatewayIntegrationTests(TestCase):
    def test_gateways_live_in_shared_table_with_methods(self):
        from apps.billing.models import PaymentGatewayConfiguration

        asaas = PaymentGatewayConfiguration.objects.get(provider="asaas")
        row = IntegrationConfiguration.objects.get(pk=asaas.pk)
        self.assertEqual((row.purpose, row.channel), ("payments", "payments"))
        asaas.set_credentials({"api_key": "chave-1234567890", "webhook_token": "tok"})
        asaas.save()
        self.assertEqual(IntegrationConfiguration.objects.get(pk=asaas.pk).get_secrets()["api_key"], "chave-1234567890")
        self.assertFalse(PaymentGatewayConfiguration.objects.filter(purpose="messaging").exists())

    def test_catalog_describes_gateway_fields_by_method(self):
        gateways = {item["provider"]: item for item in registry.catalog("payments")}
        self.assertTrue({"asaas", "gerencianet"} <= set(gateways))
        fields = {item["key"]: item for item in gateways["gerencianet"]["fields"]}
        self.assertTrue(fields["methods"]["is_option"])
        self.assertEqual(fields["pix_key"]["depends_on"], {"methods": ["pix"]})
        self.assertEqual([choice["value"] for choice in {item["key"]: item for item in gateways["asaas"]["fields"]}["methods"]["choices"]], ["pix", "boleto", "credit_card"])
