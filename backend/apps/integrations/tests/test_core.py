from io import BytesIO
from unittest.mock import MagicMock
from urllib.error import HTTPError, URLError

from django.test import TestCase, override_settings

from apps.integrations import operations, webhooks
from apps.integrations.base import Provider
from apps.integrations.fields import Field, missing
from apps.integrations.http import request_json
from apps.integrations.models import IntegrationConfiguration, IntegrationOperation
from apps.integrations.registry import ProviderRegistry, resolve
from apps.integrations.results import (
    ConfigurationError, DefinitiveFailure, IntegrationError, OperationResult, RateLimited, Status, UncertainOutcome,
)
from apps.integrations.secrets import mask, redact
from apps.organizations.models import Organization


class DemoProvider(Provider):
    purpose = "payments"
    code = "demo"
    display_name = "Demo"
    channel = "payments"
    fields = (
        Field("methods", "Modalidades", kind="multiselect", is_option=True, choices=(("pix", "Pix"), ("credit_card", "Cartão"))),
        Field("api_key", "Chave", kind="secret"),
        Field("pix_key", "Chave Pix", depends_on={"methods": ("pix",)}),
        Field("card_token", "Token do cartão", kind="secret", depends_on={"methods": ("credit_card",)}),
    )


def configuration(**kwargs):
    defaults = dict(purpose="payments", provider="demo", channel="payments", display_name="Demo", environment="production", is_enabled=True, is_default=True)
    defaults.update(kwargs)
    return IntegrationConfiguration.objects.create(**defaults)


class FieldsAndSecretsTests(TestCase):
    def test_only_fields_of_selected_options_are_required(self):
        self.assertEqual(missing(DemoProvider.fields, {"methods": ["pix"]}, {}, {}), ["api_key", "pix_key"])
        self.assertEqual(missing(DemoProvider.fields, {"methods": ["credit_card"]}, {}, {"api_key": "x"}), ["card_token"])
        self.assertEqual(missing(DemoProvider.fields, {"methods": []}, {}, {"api_key": "x"}), [])

    def test_secrets_are_encrypted_masked_and_kept_on_partial_update(self):
        row = configuration()
        row.set_secrets({"api_key": "segredo-1234567890"})
        row.save()
        row.refresh_from_db()
        self.assertNotIn("segredo", row.encrypted_secrets)
        row.set_secrets({"card_token": "tok-abcdefghij"})
        self.assertEqual(row.get_secrets()["api_key"], "segredo-1234567890")
        self.assertEqual(row.masked_secrets()["api_key"], "••••7890")
        self.assertEqual(mask("abc"), "••••")

    def test_redact_removes_tokens_contacts(self):
        text = redact("Bearer abcdef123456 falhou para joao@example.com +55 11 99999-8888 /bot123456:AAE")
        self.assertNotIn("abcdef123456", text)
        self.assertNotIn("joao@example.com", text)
        self.assertNotIn("99999", text)
        self.assertNotIn("123456:AAE", text)


class RegistryTests(TestCase):
    def test_register_create_and_describe(self):
        registry = ProviderRegistry()
        registry.register(DemoProvider)
        provider = registry.create(configuration())
        self.assertIsInstance(provider, DemoProvider)
        description = registry.catalog("payments")[0]
        self.assertEqual(description["provider"], "demo")
        self.assertEqual(description["fields"][2]["depends_on"], {"methods": ["pix"]})
        with self.assertRaises(ConfigurationError):
            registry.get_class("payments", "missing")

    @override_settings(INTEGRATIONS_ENVIRONMENT="production")
    def test_organization_configuration_overrides_platform_default(self):
        organization = Organization.objects.create(name="Piloto", slug="piloto-integracao")
        default = configuration()
        self.assertEqual(resolve("payments", organization=organization), default)
        own = configuration(provider="other", is_default=False, organization=organization)
        self.assertEqual(resolve("payments", organization=organization), own)
        default.is_enabled = False
        default.save()
        with self.assertRaises(ConfigurationError):
            resolve("payments")


class OperationTests(TestCase):
    def setUp(self):
        self.provider = DemoProvider(configuration())

    def run_with(self, call, key="op-1"):
        return operations.run(idempotency_key=key, provider=self.provider, operation="charge", call=call, source=("billing.invoice", "1"))

    def test_same_key_calls_provider_once(self):
        call = MagicMock(return_value=OperationResult(Status.SENT, external_reference="ext-1"))
        self.assertTrue(self.run_with(call).ok)
        self.assertEqual(self.run_with(call).external_reference, "ext-1")
        call.assert_called_once()
        row = IntegrationOperation.objects.get(idempotency_key="op-1")
        self.assertEqual((row.status, row.attempts, row.source_type), (Status.SENT, 1, "billing.invoice"))

    def test_error_mapping(self):
        cases = [
            (RateLimited("limite", retry_after=30), Status.PENDING),
            (DefinitiveFailure("recusado"), Status.FAILED),
            (UncertainOutcome("timeout"), Status.UNKNOWN),
            (ValueError("inesperado"), Status.UNKNOWN),
            (ConfigurationError("sem chave"), Status.FAILED),
        ]
        for index, (error, expected) in enumerate(cases):
            result = self.run_with(MagicMock(side_effect=error), key=f"err-{index}")
            self.assertEqual(result.status, expected, error)

    def test_rate_limited_waits_and_uncertain_is_never_retried(self):
        call = MagicMock(side_effect=RateLimited("limite", retry_after=120))
        self.run_with(call, key="rate")
        self.assertEqual(self.run_with(call, key="rate").reason, "rate_limited")
        call.assert_called_once()
        uncertain = MagicMock(side_effect=UncertainOutcome("timeout"))
        self.run_with(uncertain, key="uncertain")
        self.run_with(uncertain, key="uncertain")
        uncertain.assert_called_once()

    def test_interrupted_lease_becomes_unknown_without_call(self):
        from django.utils import timezone

        IntegrationOperation.objects.create(
            purpose="payments", provider="demo", operation="charge", idempotency_key="lease",
            processing_until=timezone.now() - timezone.timedelta(minutes=1),
        )
        call = MagicMock()
        self.assertEqual(self.run_with(call, key="lease").status, Status.UNKNOWN)
        call.assert_not_called()

    def test_skip_records_reason_without_call(self):
        result = operations.record_skip(idempotency_key="skip", purpose="messaging", provider="telegram", operation="send", reason="role_not_allowed")
        self.assertEqual(result.status, Status.SKIPPED)
        self.assertEqual(IntegrationOperation.objects.get(idempotency_key="skip").reason, "role_not_allowed")

    def test_confirm_updates_by_external_reference(self):
        self.run_with(MagicMock(return_value=OperationResult(Status.SENT, external_reference="msg-9")), key="confirm")
        self.assertEqual(operations.confirm(provider="demo", external_reference="msg-9", status=Status.DELIVERED), 1)
        self.assertEqual(IntegrationOperation.objects.get(idempotency_key="confirm").status, Status.DELIVERED)
        self.assertEqual(operations.confirm(provider="demo", external_reference="msg-9", status=Status.FAILED), 0)


class WebhookTests(TestCase):
    def test_duplicate_and_out_of_order_events(self):
        from datetime import timedelta

        from django.utils import timezone

        now = timezone.now()
        event, first = webhooks.receive(purpose="payments", provider="demo", event_id="evt-1", external_reference="ch-1", occurred_at=now)
        self.assertTrue(first)
        self.assertFalse(webhooks.receive(purpose="payments", provider="demo", event_id="evt-1")[1])
        webhooks.finish(event, "processed")
        self.assertTrue(webhooks.is_stale(provider="demo", external_reference="ch-1", occurred_at=now - timedelta(minutes=1)))
        self.assertFalse(webhooks.is_stale(provider="demo", external_reference="ch-1", occurred_at=now + timedelta(minutes=1)))


class HttpTests(TestCase):
    def error(self, code, headers=None):
        return HTTPError("https://api.invalid", code, "erro", headers or {}, BytesIO(b'{"message":"token=abcdef123456"}'))

    def test_status_mapping(self):
        with self.assertRaises(RateLimited) as limited:
            request_json("POST", "https://api.invalid", opener=MagicMock(side_effect=self.error(429, {"Retry-After": "12"})))
        self.assertEqual(limited.exception.retry_after, 12)
        with self.assertRaises(DefinitiveFailure) as rejected:
            request_json("POST", "https://api.invalid", opener=MagicMock(side_effect=self.error(401)))
        self.assertNotIn("abcdef123456", rejected.exception.detail)
        with self.assertRaises(UncertainOutcome):
            request_json("POST", "https://api.invalid", opener=MagicMock(side_effect=self.error(502)))
        with self.assertRaises(UncertainOutcome):
            request_json("POST", "https://api.invalid", opener=MagicMock(side_effect=TimeoutError()))
        with self.assertRaises(IntegrationError) as connection:
            request_json("POST", "https://api.invalid", opener=MagicMock(side_effect=URLError(ConnectionRefusedError())))
        self.assertEqual(connection.exception.reason, "connection_error")


class AIIntegrationContractTests(TestCase):
    def test_ai_providers_are_in_the_catalog_but_managed_in_the_ai_panel(self):
        from rest_framework.exceptions import ValidationError

        from apps.integrations import management
        from apps.integrations.contracts.ai import record_attempts
        from apps.integrations.models import IntegrationOperation
        from apps.integrations.registry import registry

        catalog = {item["provider"]: item for item in registry.catalog("ai")}
        self.assertEqual(set(catalog), {"opencode_zen", "openrouter", "openai"})
        self.assertEqual(catalog["openrouter"]["managed_at"], "/platform/ai")
        with self.assertRaises(ValidationError):
            management.save(data={"purpose": "ai", "provider": "openrouter"}, user=None)
        record_attempts([{"provider": "openrouter", "model": "m:free", "status": "provider_error", "error": "429", "latency_ms": 900},
                         {"provider": "openrouter", "model": "m2", "status": "completed", "latency_ms": 1200}, {"provider": "x", "model": "y", "status": "skipped"}])
        rows = list(IntegrationOperation.objects.filter(purpose="ai").order_by("status").values_list("status", "reason", "external_reference"))
        self.assertEqual(rows, [("failed", "429", "m:free"), ("sent", "", "m2")])
