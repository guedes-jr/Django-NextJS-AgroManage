from datetime import timedelta
from decimal import Decimal

from django.core import mail
from django.test import TestCase
from django.utils import timezone

from apps.accounts.models import User
from apps.organizations.models import Organization

from .models import DiscountKind, Invoice, Plan, Subscription, SubscriptionDiscount
from .reminders import send_invoice_reminders


class InvoiceReminderTests(TestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name="Fazenda Aviso", slug="fazenda-aviso")
        self.subscription = Subscription.objects.filter(organization=self.org).first() or Subscription.objects.create(
            organization=self.org, plan=Plan.objects.first() or Plan.objects.create(name="Plano", code="plano-aviso"), started_at=timezone.now())
        self.admin = User.objects.create_user(email="admin-aviso@example.invalid", password="x", role="admin", organization=self.org)
        User.objects.create_user(email="operador-aviso@example.invalid", password="x", role="operator", organization=self.org)

    def invoice(self, days=5, **kwargs):
        return Invoice.objects.create(number=f"INV-{days}-{Invoice.objects.count()}", organization=self.org, subscription=self.subscription,
                                      status=kwargs.get("status", Invoice.Status.OPEN), total=kwargs.get("total", Decimal("150.00")),
                                      due_date=self.today + timedelta(days=days))

    def test_sends_once_to_admins_five_days_before(self):
        invoice = self.invoice()
        self.invoice(days=4)
        self.assertEqual(send_invoice_reminders(self.today), 1)
        self.assertEqual(send_invoice_reminders(self.today), 1)  # same key: recorded once, no second e-mail
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["admin-aviso@example.invalid"])
        self.assertIn(invoice.number, mail.outbox[0].subject)
        self.assertIn("R$ 150,00", mail.outbox[0].body)

    def test_disabled_custom_days_paid_and_exempt_are_skipped(self):
        self.subscription.payment_reminder_enabled = False
        self.subscription.save()
        self.invoice()
        self.assertEqual(send_invoice_reminders(self.today), 0)
        self.subscription.payment_reminder_enabled, self.subscription.payment_reminder_days = True, 3
        self.subscription.save()
        self.invoice(days=3)
        self.invoice(days=3, total=Decimal("0"))
        self.assertEqual(send_invoice_reminders(self.today), 1)
        SubscriptionDiscount.objects.create(subscription=self.subscription, kind=DiscountKind.EXEMPTION, description="Isenção")
        self.invoice(days=3)
        outbox = len(mail.outbox)
        self.assertEqual(send_invoice_reminders(self.today), 0)  # full exemption: no reminder for the subscription
        self.assertEqual(len(mail.outbox), outbox)
