from datetime import date
from decimal import Decimal
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase

from .gateways.base import GatewayChargeRequest, PaymentGatewayError
from .gateways.registry import gateway_registry
from .models import PaymentGatewayConfiguration


class EfiBillingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.configuration = PaymentGatewayConfiguration.objects.get(provider="gerencianet")
        self.configuration.options = {"methods": ["boleto", "credit_card"]}
        self.configuration.set_credentials({"billing_client_id": "cid", "billing_client_secret": "secret"})
        self.configuration.save()
        self.gateway = gateway_registry.create(self.configuration)
        self.calls = []

    def fake(self, responses):
        def call(method, path, payload, headers):
            self.calls.append((method, path, payload, headers))
            if path == "/v1/authorize":
                return {"access_token": "tok", "expires_in": 600}
            return responses.pop(0)
        return patch.object(type(self.gateway), "_billing_call", side_effect=lambda gateway, *args: call(*args), autospec=True)

    def request(self, method, document="12345678000199"):
        return GatewayChargeRequest(reference="INV-1", amount=Decimal("150.50"), currency="BRL", payment_method=method,
                                    customer={"name": "Fazenda Exemplo", "document": document, "email": "financeiro@example.invalid"},
                                    metadata={"description": "Fazenda+ — fatura INV-1", "due_date": "2026-12-10"}, idempotency_key="INV-1")

    def test_only_cobrancas_fields_are_required_for_boleto_and_card(self):
        self.assertEqual(self.gateway.missing_fields(), [])
        self.gateway.validate_configuration()

    def test_boleto_and_card_link_payloads(self):
        with self.fake([{"data": {"charge_id": 991, "status": "waiting", "pdf": {"charge": "https://pdf.example/1"}}},
                        {"data": {"charge_id": 992, "status": "link", "payment_url": "https://pay.example/2"}}]):
            boleto = self.gateway.create_charge(self.request("boleto"))
            card = self.gateway.create_charge(self.request("credit_card"))
        self.assertEqual((boleto.external_id, boleto.status, boleto.raw["bankSlipUrl"]), ("991", "pending", "https://pdf.example/1"))
        self.assertEqual((card.external_id, card.raw["invoiceUrl"]), ("992", "https://pay.example/2"))
        _, path, payload, headers = self.calls[1]
        self.assertEqual(path, "/v1/charge/one-step")
        self.assertEqual(payload["items"], [{"name": "Fazenda+ — fatura INV-1", "value": 15050, "amount": 1}])
        self.assertEqual(payload["payment"]["banking_billet"]["customer"]["juridical_person"]["cnpj"], "12345678000199")
        self.assertEqual(payload["payment"]["banking_billet"]["expire_at"], "2026-12-10")
        self.assertEqual(headers["Authorization"], "Bearer tok")
        self.assertEqual(self.calls[2][1], "/v1/charge/one-step/link")
        self.assertEqual(self.calls[2][2]["settings"]["payment_method"], "credit_card")
        self.assertNotIn("card", str(self.calls[2][2]).replace("credit_card", ""))  # no card data leaves the system

    def test_boleto_requires_document(self):
        with self.fake([]), self.assertRaises(PaymentGatewayError):
            self.gateway.create_charge(self.request("boleto", document=""))

    def test_status_notification_reissue_and_refund(self):
        with self.fake([
            {"data": {"charge_id": 991, "status": "paid"}},
            {"data": [{"status": {"current": "waiting"}, "identifiers": {"charge_id": 991}}, {"status": {"current": "settled"}, "identifiers": {"charge_id": 991}}]},
            {"data": {"status": "unpaid", "payment": {"banking_billet": {"expire_at": "2026-11-01"}}}},
            {"data": {}},
            {"data": {"status": "waiting", "payment": {"banking_billet": {"expire_at": "2026-12-01", "barcode": "123", "pdf": {"charge": "https://pdf"}}}}},
            {"data": {"status": "paid"}}, {"data": {}},
            {"data": {"status": "waiting"}}, {"data": {}},
        ]):
            self.assertEqual(self.gateway.get_charge("991").status, "succeeded")
            notified = self.gateway.parse_webhook(b"notification=abc-123", {})
            self.assertEqual((notified.external_id, notified.status), ("991", "succeeded"))
            options = self.gateway.payment_options("991", "boleto", due_date=date(2026, 12, 1))
            self.assertEqual((options["barcode"], options["due_date"]), ("123", "2026-12-01"))
            self.assertEqual(self.gateway.refund("991").status, "refunded")
            self.assertEqual(self.gateway.refund("992").status, "cancelled")
        paths = [call[1] for call in self.calls if call[1] != "/v1/authorize"]
        self.assertIn("/v1/notification/abc-123", paths)
        self.assertIn("/v1/charge/991/billet", paths)
        self.assertIn("/v1/charge/card/991/refund", paths)
        self.assertIn("/v1/charge/992/cancel", paths)
