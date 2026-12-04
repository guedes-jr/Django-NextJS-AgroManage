import hashlib
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.organizations.models import Organization

from .meta_conversions import send_paid_invoice
from .services import create_manual_invoice, record_manual_payment
from .tasks import send_meta_paid_invoice

META = {"META_PIXEL_ID": "123", "META_CONVERSIONS_TOKEN": "secret-token", "META_CONVERSIONS_TEST_EVENT_CODE": ""}


class MetaConversionsTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Fazenda Meta", slug="fazenda-meta", email=" Dono@Example.com ")

    def invoice(self, amount="199.90"):
        return create_manual_invoice(organization=self.org, due_date=timezone.localdate(), description="Assinatura", amount=amount)

    def pay(self, invoice, **extra):
        with self.captureOnCommitCallbacks(execute=True):
            record_manual_payment(invoice=invoice, amount=invoice.total, **extra)

    @override_settings(META_PIXEL_ID="", META_CONVERSIONS_TOKEN="")
    def test_without_configuration_nothing_is_queued(self):
        with patch("apps.billing.tasks.send_meta_paid_invoice.delay") as delay:
            self.pay(self.invoice())
        delay.assert_not_called()

    @override_settings(**META)
    def test_paid_invoices_send_subscribe_then_purchase_with_hashed_identity_only(self):
        with patch("apps.billing.tasks.send_meta_paid_invoice.delay") as delay:
            partial = self.invoice()
            with self.captureOnCommitCallbacks(execute=True):
                record_manual_payment(invoice=partial, amount=Decimal("10.00"))
            delay.assert_not_called()  # only a settled invoice counts
            first = self.invoice()
            self.pay(first, paid_at=timezone.now() - timedelta(days=30))
            second = self.invoice("299.00")
            self.pay(second)
        self.assertEqual([call.args[0] for call in delay.call_args_list], [str(first.pk), str(second.pk)])

        with patch("apps.integrations.http.request_json", return_value=(200, {"events_received": 1})) as post:
            self.assertEqual(send_meta_paid_invoice.run(str(first.pk)), "sent")
        self.assertEqual(post.call_args.args[1], "https://graph.facebook.com/v21.0/123/events")
        self.assertEqual(post.call_args.kwargs["headers"], {"Authorization": "Bearer secret-token"})

        first.refresh_from_db()
        second.refresh_from_db()
        with patch("apps.integrations.http.request_json") as post:
            post.return_value = (200, {})
            send_paid_invoice(first)
            send_paid_invoice(second)
        events = [call.kwargs["payload"]["data"][0] for call in post.call_args_list]
        self.assertEqual([event["event_name"] for event in events], ["Subscribe", "Purchase"])
        self.assertEqual(events[1]["custom_data"], {"value": 299.0, "currency": "BRL", "order_id": second.number})
        self.assertEqual(events[1]["event_id"], f"invoice-{second.number}")
        self.assertEqual(events[0]["user_data"], {
            "external_id": [hashlib.sha256(str(self.org.pk).encode()).hexdigest()],
            "em": [hashlib.sha256(b"dono@example.com").hexdigest()],
        })
        self.assertNotIn("Fazenda Meta", str(events))

    @override_settings(**META)
    def test_unpaid_invoice_is_skipped(self):
        self.assertEqual(send_meta_paid_invoice.run(str(self.invoice().pk)), "skipped")
