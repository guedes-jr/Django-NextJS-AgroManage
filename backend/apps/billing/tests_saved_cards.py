from decimal import Decimal
from io import BytesIO
from unittest.mock import patch
from urllib.error import HTTPError

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.organizations.models import Organization

from .gateways.base import GatewayResult, PaymentGatewayError
from .gateways.asaas import AsaasGateway, CardPaymentDeclined
from .models import Invoice, Payment, PaymentGatewayConfiguration, SavedPaymentCard, Subscription
from .recurring import apply_gateway_status
from .services import create_manual_invoice


class SavedCardTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Cartões", slug="cartoes", document="12345678000190")
        self.other = Organization.objects.create(name="Outra", slug="outra-cartoes", document="98765432000110")
        self.admin = self.user(self.org, "admin")
        self.client.force_authenticate(self.admin)
        self.configuration = PaymentGatewayConfiguration.objects.get(provider="asaas")
        self.configuration.environment = "sandbox"
        self.configuration.is_enabled = self.configuration.is_default = True
        self.configuration.options = {"methods": ["credit_card"]}
        self.configuration.set_credentials({"api_key": "fake", "webhook_token": "fake"})
        self.configuration.save()
        self.invoice = self.make_invoice(self.org)
        self.payment = Payment.objects.create(
            invoice=self.invoice, organization=self.org, amount=Decimal("80.00"),
            provider="asaas", external_id="pay_test",
        )
        self.cards_url = reverse("subscription-cards")
        self.pay_url = reverse("invoice-saved-card-payment", args=[self.invoice.pk])

    def user(self, org, role):
        return get_user_model().objects.create_user(email=f"{org.slug}-{role}@example.test", organization=org, role=role)

    def make_invoice(self, org):
        Subscription.objects.filter(organization=org).update(status=Subscription.Status.ACTIVE)
        return create_manual_invoice(
            organization=org, description="Mensalidade", due_date=timezone.localdate(), amount=Decimal("80.00"),
        )

    def register(self, token="provider-token", number="4111111111111111"):
        with patch("apps.billing.gateways.asaas.AsaasGateway._customer_id", return_value="cus_test"), patch(
            "apps.billing.gateways.asaas.AsaasGateway.tokenize_card",
            return_value={"creditCardToken": token, "creditCardBrand": "VISA"},
        ) as tokenize:
            response = self.client.post(self.cards_url, {
                "name": "Cliente Teste", "number": number, "expiry_month": 12, "expiry_year": timezone.localdate().year + 2,
                "cvv": "123", "document": "12345678909", "email": "card@example.test", "postal_code": "60000000",
                "address_number": "10", "phone": "85999999999",
            }, format="json")
            if response.status_code == 201:
                self.assertEqual(tokenize.call_args.args[2], "127.0.0.1")
            return response

    def test_asaas_card_error_logs_codes_without_sensitive_response(self):
        gateway = AsaasGateway(self.configuration)
        error = HTTPError("https://example.invalid", 403, "Forbidden", {}, BytesIO(
            b'{"errors":[{"code":"permission_denied","description":"4111111111111111"}]}'
        ))
        with patch.object(gateway, "_urlopen", side_effect=error), self.assertLogs("apps.billing.gateways.asaas", level="WARNING") as logs:
            with self.assertRaises(CardPaymentDeclined):
                gateway._card_request("/creditCard/tokenizeCreditCard", {"number": "4111111111111111"})
        self.assertIn("status=403", logs.output[0])
        self.assertIn("permission_denied", logs.output[0])
        self.assertNotIn("4111111111111111", logs.output[0])

    def test_registration_exposes_only_masked_metadata_and_allows_one_default(self):
        first = self.register()
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(set(first.data), {"id", "last_four", "brand", "is_default", "last_used_at"})
        self.assertEqual(first.data["last_four"], "1111")
        card = SavedPaymentCard.objects.get(pk=first.data["id"])
        self.assertNotIn("provider-token", card.encrypted_token)
        self.assertNotIn("4111111111111111", card.encrypted_token)
        self.assertTrue(card.is_default)
        self.assertEqual(self.register().data["id"], first.data["id"])
        second = self.register("second-token", "5555555555554444").data
        response = self.client.put(reverse("subscription-default-card", args=[second["id"]]))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(list(SavedPaymentCard.objects.filter(is_default=True).values_list("last_four", flat=True)), ["4444"])

    def test_manager_reads_but_cannot_register_and_other_organization_cannot_use_card(self):
        card = self.register().data
        self.client.force_authenticate(self.user(self.org, "manager"))
        self.assertEqual(self.client.get(self.cards_url).status_code, 200)
        self.assertEqual(self.register().status_code, 403)
        invoice = self.make_invoice(self.other)
        self.client.force_authenticate(self.user(self.other, "admin"))
        self.assertEqual(self.client.get(self.cards_url).data["cards"], [])
        self.assertEqual(self.client.put(reverse("subscription-default-card", args=[card["id"]])).status_code, 404)
        self.assertEqual(self.client.post(self.pay_url, {"card_id": card["id"], "expected_amount": "80.00"}, format="json").status_code, 404)
        self.assertEqual(self.client.post(reverse("invoice-saved-card-payment", args=[invoice.pk]), {"card_id": card["id"], "expected_amount": "80.00"}, format="json").status_code, 404)

    @patch("apps.billing.gateways.asaas.AsaasGateway.pay_with_token")
    @patch("apps.billing.gateways.asaas.AsaasGateway.get_charge")
    def test_uncertain_payment_does_not_repeat_and_webhook_records_last_used(self, get_charge, pay):
        card = self.register().data
        get_charge.return_value = GatewayResult("pay_test", "pending", {"customer": "cus_test", "value": "80.00"})
        pay.side_effect = PaymentGatewayError("timeout")
        for _ in range(2):
            response = self.client.post(self.pay_url, {"card_id": card["id"], "expected_amount": "80.00"}, format="json")
            self.assertEqual(response.status_code, 202, response.data)
            self.assertEqual(response.data["status"], "pending")
        pay.assert_called_once_with("pay_test", "provider-token")
        self.assertTrue(self.client.get(reverse("my-invoices")).data["results"][0]["card_payment_pending"])
        self.assertIsNone(SavedPaymentCard.objects.get(pk=card["id"]).last_used_at)
        apply_gateway_status("asaas", "pay_test", "succeeded")
        self.assertIsNotNone(SavedPaymentCard.objects.get(pk=card["id"]).last_used_at)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.payment_method, "credit_card")
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PAID)

    @patch("apps.billing.gateways.asaas.AsaasGateway.pay_with_token")
    @patch("apps.billing.gateways.asaas.AsaasGateway.get_charge")
    def test_payment_checks_customer_and_confirmed_amount_before_charging(self, get_charge, pay):
        card = self.register().data
        payload = {"card_id": card["id"], "expected_amount": "80.00"}
        get_charge.return_value = GatewayResult("pay_test", "pending", {"customer": "different", "value": "80.00"})
        self.assertEqual(self.client.post(self.pay_url, payload, format="json").status_code, 400)
        get_charge.return_value = GatewayResult("pay_test", "pending", {"customer": "cus_test", "value": "80.00"})
        self.assertEqual(self.client.post(self.pay_url, {**payload, "expected_amount": "79.99"}, format="json").status_code, 400)
        pay.assert_not_called()
        pay.return_value = GatewayResult("pay_test", "succeeded")
        self.assertEqual(self.client.post(self.pay_url, payload, format="json").data, {"status": "paid"})
        self.assertEqual(self.client.post(self.pay_url, payload, format="json").data, {"status": "paid"})
        pay.assert_called_once_with("pay_test", "provider-token")

    def test_remove_card_preserves_pending_payments_and_reassigns_default(self):
        first = self.register().data
        second = self.register("second", "5555555555554444").data
        url = reverse("subscription-remove-card", args=[first["id"]])
        self.client.force_authenticate(self.user(self.other, "admin"))
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.client.force_authenticate(self.user(self.org, "manager"))
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.client.force_authenticate(self.admin)
        self.payment.metadata = {"saved_card_pending": first["id"]}
        self.payment.save(update_fields=["metadata"])
        self.assertEqual(self.client.delete(url).status_code, 409)
        self.payment.metadata = {}
        self.payment.save(update_fields=["metadata"])
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(SavedPaymentCard.objects.filter(pk=first["id"]).exists())
        self.assertTrue(SavedPaymentCard.objects.get(pk=second["id"]).is_default)

    @override_settings(BILLING_ASAAS_CARD_REGISTRATION_ENABLED=False)
    def test_production_requires_enabled_registration(self):
        self.configuration.environment = "production"
        self.configuration.save(update_fields=["environment"])
        self.assertEqual(self.client.get(self.cards_url).data, {"available": False, "cards": []})
        self.assertEqual(self.register().status_code, 404)
