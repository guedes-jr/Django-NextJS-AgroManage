from datetime import timedelta
from decimal import Decimal

from django.core import mail
from django.test import TestCase
from django.utils import timezone

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.notifications.models import Notification, NotificationDelivery, WhatsAppQueueMessage
from apps.notifications.whatsapp_queue import operational_message_active

from .models import DiscountKind, Invoice, Plan, Subscription, SubscriptionDiscount
from .reminders import send_invoice_reminders


class InvoiceReminderTests(TestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name="Fazenda Aviso", slug="fazenda-aviso")
        self.subscription = Subscription.objects.filter(organization=self.org).first() or Subscription.objects.create(
            organization=self.org, plan=Plan.objects.first() or Plan.objects.create(name="Plano", code="plano-aviso"), started_at=timezone.now())
        self.admin = User.objects.create_user(email="admin-aviso@example.invalid", password="x", role="admin", organization=self.org, phone="(85) 90000-0000", phone_is_whatsapp=True)
        User.objects.create_user(email="operador-aviso@example.invalid", password="x", role="operator", organization=self.org)

    def invoice(self, days=3, **kwargs):
        return Invoice.objects.create(number=f"INV-{days}-{Invoice.objects.count()}", organization=self.org, subscription=self.subscription,
                                      status=kwargs.get("status", Invoice.Status.OPEN), total=kwargs.get("total", Decimal("150.00")),
                                      due_date=self.today + timedelta(days=days))

    def test_reminds_only_admins_once_three_days_before(self):
        invoice = self.invoice()
        self.invoice(days=4)
        self.assertEqual(send_invoice_reminders(self.today), 1)
        self.assertEqual(send_invoice_reminders(self.today), 1)  # same key: recorded once, no second e-mail
        notification = Notification.objects.get(category="billing")
        self.assertEqual(notification.user, self.admin)
        self.assertTrue(notification.show_in_app)
        self.assertEqual(notification.occurrence_count, 1)
        self.assertEqual(notification.link, "/home/settings?tab=subscription")
        queued = WhatsAppQueueMessage.objects.get(delivery__channel=NotificationDelivery.Channel.WHATSAPP_WEB)
        self.assertIn(invoice.number, queued.body)
        self.assertTrue(operational_message_active(queued))
        invoice.status = Invoice.Status.PAID
        invoice.save(update_fields=["status"])
        self.assertFalse(operational_message_active(queued))
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["admin-aviso@example.invalid"])
        self.assertIn(invoice.number, mail.outbox[0].subject)
        self.assertIn("R$ 150,00", mail.outbox[0].body)

    def test_disabled_custom_days_paid_and_exempt_are_skipped(self):
        self.subscription.payment_reminder_enabled = False
        self.subscription.save()
        self.invoice()
        self.assertEqual(send_invoice_reminders(self.today), 0)
        self.subscription.payment_reminder_enabled, self.subscription.payment_reminder_days = True, 2
        self.subscription.save()
        self.invoice(days=2)
        self.invoice(days=2, total=Decimal("0"))
        self.assertEqual(send_invoice_reminders(self.today), 1)
        SubscriptionDiscount.objects.create(subscription=self.subscription, kind=DiscountKind.EXEMPTION, description="Isenção")
        self.invoice(days=2)
        outbox = len(mail.outbox)
        self.assertEqual(send_invoice_reminders(self.today), 0)  # full exemption: no reminder for the subscription
        self.assertEqual(len(mail.outbox), outbox)

    def test_whatsapp_requires_an_authorized_contact(self):
        self.admin.phone_is_whatsapp = False
        self.admin.save(update_fields=["phone_is_whatsapp"])
        self.invoice()

        send_invoice_reminders(self.today)

        self.assertTrue(Notification.objects.filter(user=self.admin, category="billing", show_in_app=True).exists())
        self.assertFalse(WhatsAppQueueMessage.objects.exists())
