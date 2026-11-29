from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.notifications.models import Notification, NotificationDelivery, NotificationPreference
from apps.notifications.policy import EXTERNAL_CHANNEL_ROLES, ROLE_NOT_ALLOWED, external_role_allowed
from apps.notifications.services import NotificationService
from apps.notifications.tasks import dispatch_notification
from apps.organizations.models import Organization

User = get_user_model()


@override_settings(CELERY_TASK_ALWAYS_EAGER=False)
class ExternalChannelPolicyTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Política", slug="politica-canais")
        self.users = {
            role: User.objects.create_user(
                email=f"{role}@policy.test", password="test", role=role, organization=self.org,
                receive_system_alerts=True,
            )
            for role in ("admin", "manager", "veterinarian", "operator")
        }
        for user in self.users.values():
            NotificationPreference.objects.update_or_create(
                user=user, defaults={"email_notifications": True, "push_notifications": True, "frequency": "instant"},
            )

    def create(self, user):
        with patch("apps.notifications.tasks.dispatch_notification.apply_async"):
            with self.captureOnCommitCallbacks(execute=True):
                return NotificationService.create(user, "Aviso", "Mensagem", event_key=f"system.test:{user.pk}")

    def test_allowed_roles(self):
        self.assertEqual(EXTERNAL_CHANNEL_ROLES, {"admin", "manager", "veterinarian"})
        self.assertFalse(external_role_allowed(self.users["operator"]))

    def test_operator_gets_in_app_notification_without_external_delivery(self):
        notification = self.create(self.users["operator"])
        self.assertIsNotNone(notification)
        self.assertFalse(notification.deliveries.exists())
        for role in ("admin", "manager", "veterinarian"):
            self.assertTrue(self.create(self.users[role]).deliveries.filter(channel="email").exists(), role)

    def test_pending_delivery_is_skipped_after_role_change_without_provider_call(self):
        user = self.users["manager"]
        notification = self.create(user)
        user.role = "operator"
        user.save(update_fields=["role"])
        with patch("apps.notifications.emails.send_mail") as send_mail:
            dispatch_notification(str(notification.pk))
        send_mail.assert_not_called()
        delivery = notification.deliveries.get(channel="email")
        self.assertEqual(delivery.status, NotificationDelivery.Status.SKIPPED)
        self.assertIn("Cargo sem envio", delivery.last_error)

    def test_digests_skip_operator(self):
        from apps.notifications.emails import EmailNotificationService

        operator = self.users["operator"]
        Notification.objects.create(user=operator, title="t", message="m", created_at=timezone.now() - timedelta(hours=1))
        with patch("apps.notifications.emails.send_mail") as send_mail:
            self.assertFalse(EmailNotificationService.send_daily_digest(operator))
            self.assertFalse(EmailNotificationService.send_weekly_digest(operator))
        send_mail.assert_not_called()

    def test_preferences_expose_external_channel_status(self):
        self.client.force_authenticate(self.users["operator"])
        data = self.client.get("/api/v1/notifications/preferences/").json()
        self.assertEqual(data["external_channels"]["allowed"], False)
        self.assertEqual(data["external_channels"]["reason"], ROLE_NOT_ALLOWED)
        self.client.force_authenticate(self.users["veterinarian"])
        self.assertTrue(self.client.get("/api/v1/notifications/preferences/").json()["external_channels"]["allowed"])

    @override_settings(TELEGRAM_BOT_USERNAME="agro_test_bot", TELEGRAM_BOT_TOKEN="token")
    def test_operator_cannot_link_telegram(self):
        self.client.force_authenticate(self.users["operator"])
        response = self.client.post("/api/v1/notifications/telegram/connection/")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["status"], ROLE_NOT_ALLOWED)
        self.assertEqual(self.client.get("/api/v1/notifications/telegram/connection/").json()["status"], ROLE_NOT_ALLOWED)

    def test_operator_gets_in_app_reminder_but_no_external_channel(self):
        from apps.tasks.models import Task
        from apps.tasks.reminders import collect_reminders

        operator = self.users["operator"]
        self.client.force_authenticate(operator)
        day = timezone.localdate() + timedelta(days=2)
        base = {"title": "Vacinar", "due_date": day.isoformat(), "start_time": "10:00", "remind_at": (timezone.now() + timedelta(days=1)).isoformat()}
        response = self.client.post("/api/v1/tasks/", {**base, "reminder_channels": ["whatsapp"]}, format="json")
        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn("reminder_channels", response.json()["error"]["detail"])
        legacy_whatsapp = {key: value for key, value in base.items() if key != "remind_at"} | {"whatsapp_remind_at": base["remind_at"]}
        self.assertEqual(self.client.post("/api/v1/tasks/", legacy_whatsapp, format="json").status_code, 400)
        legacy = self.client.post("/api/v1/tasks/", base, format="json")
        self.assertEqual(legacy.status_code, 201, legacy.content)
        self.assertEqual(legacy.json()["reminder_channels"], [])
        options = self.client.get("/api/v1/tasks/agenda-options/").json()
        self.assertFalse(options["whatsapp_contact_ready"])
        self.assertFalse(options["external_channels"]["allowed"])
        self.assertEqual(options["reminder_channels"], {"in_app": True, "whatsapp": False, "telegram": False})
        Task.objects.filter(pk=legacy.json()["id"]).update(whatsapp_remind_at=timezone.now() - timedelta(minutes=1))
        self.assertEqual(collect_reminders(), 1)
        task = Task.objects.get(pk=legacy.json()["id"])
        self.assertIsNotNone(task.reminder_sent_at)
        self.assertEqual(task.reminder_notification.user, operator)
        self.assertFalse(task.reminder_notification.deliveries.exists())
        self.assertEqual(collect_reminders(), 0)
