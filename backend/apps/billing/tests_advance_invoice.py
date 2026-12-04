"""Customer-requested invoice to pay the next cycle in advance (button "Gerar cobrança")."""
from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.utils import timezone

from .models import Invoice, Payment
from .recurring import advance_preview, issue_advance_invoice
from .tests_recurring import RecurringBillingTests, aware

URL = "/api/v1/organizations/me/invoices/advance/"
LIST = "/api/v1/organizations/me/invoices/"


class AdvanceInvoiceTests(RecurringBillingTests):
    """Runs with automatic invoicing on (inherited settings) and checks it does not depend on it."""

    def login(self, role="admin"):
        user = get_user_model().objects.create_user(
            email=f"advance-{role}@example.invalid", password="test", role=role, organization=self.org,
        )
        user = get_user_model().objects.get(pk=user.pk)  # fresh organization, as in a real request
        self.client.force_authenticate(user)
        return user

    def test_next_cycle_can_be_generated_before_the_lead_window_once(self):
        self.login()
        self.subscription.refresh_from_db()
        listed = self.client.get(LIST).data
        self.assertEqual(listed["advance"]["total"], "99.80")
        self.assertEqual(listed["advance"]["period_start"], date(2027, 1, 1))
        response = self.client.post(URL)
        self.assertEqual(response.status_code, 201, response.data)
        invoice = Invoice.objects.get(pk=response.data["id"])
        self.assertEqual((invoice.status, invoice.total, invoice.due_date), (Invoice.Status.OPEN, Decimal("99.80"), date(2027, 1, 1)))
        self.assertFalse(Payment.objects.filter(invoice=invoice).exists())  # charged only when a method is picked
        self.assertIsNone(self.client.get(LIST).data["advance"])
        self.assertEqual(self.client.post(URL).status_code, 409)
        self.assertEqual(Invoice.objects.filter(subscription=self.subscription).count(), 1)

    def test_active_subscription_without_period_starts_its_first_cycle_today(self):
        self.subscription.current_period_ends_at = None
        self.subscription.save()
        today = timezone.localdate()
        self.assertEqual(advance_preview(self.subscription)["period_start"], today)
        self.subscription.refresh_from_db()
        self.assertIsNone(self.subscription.current_period_ends_at)  # the preview does not save
        invoice = issue_advance_invoice(self.subscription)
        self.assertEqual((invoice.due_date, invoice.total), (today, Decimal("99.80")))
        self.subscription.refresh_from_db()
        self.assertGreater(self.subscription.current_period_ends_at, aware(today + timedelta(days=27)))

    def test_trial_paid_cycle_or_manager_rules(self):
        self.subscription.status = self.subscription.Status.TRIALING
        self.subscription.save()
        self.assertIsNone(advance_preview(self.subscription))
        self.subscription.status = self.subscription.Status.ACTIVE
        self.subscription.save()
        self.login("operator")
        self.assertEqual(self.client.post(URL).status_code, 403)
        self.login("manager")
        self.assertEqual(self.client.post(URL).status_code, 201)

    def test_list_shows_next_automatic_invoice_date_and_missing_document(self):
        from django.test import override_settings

        from .gateways.base import PaymentGatewayError
        from .recurring import MISSING_DOCUMENT, payment_options

        self.login()
        data = self.client.get(LIST).data
        self.assertFalse(data["missing_document"])
        self.assertEqual(data["next_cycle"]["period_start"], date(2027, 1, 1))
        self.assertEqual((data["next_cycle"]["automatic"], data["next_cycle"]["issue_date"]), (True, date(2026, 12, 25)))
        with override_settings(BILLING_AUTO_INVOICING_ENABLED=False):
            off = self.client.get(LIST).data["next_cycle"]
            self.assertEqual((off["automatic"], off["issue_date"]), (False, None))
        self.org.document = "123.456"
        self.org.save(update_fields=["document"])
        self.client.force_authenticate(get_user_model().objects.get(email="advance-admin@example.invalid"))
        self.assertTrue(self.client.get(LIST).data["missing_document"])
        invoice = issue_advance_invoice(self.subscription)
        with self.assertRaisesMessage(PaymentGatewayError, MISSING_DOCUMENT):
            payment_options(invoice, "pix")
        self.assertFalse(Payment.objects.filter(invoice=invoice).exists())

    def test_responsible_cpf_is_used_when_the_organization_has_no_document(self):
        from .recurring import billing_document

        self.org.document = ""
        self.org.save(update_fields=["document"])
        user = self.login()
        self.assertEqual(billing_document(self.org), "")
        bad = self.client.patch("/api/v1/auth/me/", {"document": "123"}, format="json", secure=True)
        self.assertEqual(bad.status_code, 400, bad.data)
        saved = self.client.patch("/api/v1/auth/me/", {"document": "123.456.789-09"}, format="json", secure=True)
        self.assertEqual((saved.status_code, saved.data["document"]), (200, "12345678909"), saved.data)
        self.assertEqual(billing_document(self.org), "12345678909")  # oldest active admin, nobody designated
        user.refresh_from_db()
        self.client.force_authenticate(get_user_model().objects.get(pk=user.pk))
        self.assertFalse(self.client.get(LIST).data["missing_document"])
        self.org.document = "12.345.678/0001-90"
        self.org.save(update_fields=["document"])
        self.assertEqual(billing_document(self.org), "12345678000190")  # the organization's document wins
