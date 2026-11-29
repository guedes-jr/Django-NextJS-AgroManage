from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.integrations.models import IntegrationOperation
from apps.notifications.models import Notification, NotificationDelivery, NotificationPreference, PushDevice
from apps.notifications.push import send_mobile_push
from apps.organizations.models import Organization
from apps.platform_admin.models import PlatformAuditLog, PlatformStaffProfile

User = get_user_model()


@override_settings(INTEGRATIONS_ENVIRONMENT="production")
class PlatformPushPanelTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(email="push-admin@platform.local", password="x", is_staff=True)
        PlatformStaffProfile.objects.create(user=self.admin, role=PlatformStaffProfile.Role.ADMIN)
        self.client.force_authenticate(self.admin)
        self.org = Organization.objects.create(name="Fazenda Push", slug="fazenda-push")
        self.user = User.objects.create_user(email="produtor-push@example.invalid", password="x", role="manager", organization=self.org, receive_system_alerts=True)
        NotificationPreference.objects.update_or_create(user=self.user, defaults={"push_notifications": True})
        self.device = PushDevice.objects.create(user=self.user, organization=self.org, token="ExponentPushToken[panel]", platform="ios")

    def operation(self, key, status, reason="", minutes=5):
        row = IntegrationOperation.objects.create(purpose="messaging", provider="expo", channel="push", operation="push", idempotency_key=key,
                                                  status=status, reason=reason, external_reference=f"t-{key}", source_id=str(self.device.pk),
                                                  completed_at=timezone.now() - timedelta(minutes=minutes))
        return row

    def test_overview_reports_volume_platforms_errors_and_alerts(self):
        self.operation("a", "delivered")
        self.operation("b", "failed", "InvalidCredentials")
        self.operation("c", "sent", minutes=7 * 60)
        data = self.client.get(reverse("platform-push-overview")).json()
        self.assertEqual(data["volume"]["day"]["total"], 3)
        self.assertEqual(data["by_platform"]["ios"]["delivered"], 1)
        self.assertEqual(data["errors"][0]["reason"], "InvalidCredentials")
        self.assertIn("EAS", data["errors"][0]["action"])
        codes = {alert["code"] for alert in data["alerts"]}
        self.assertTrue({"credential", "receipts_stalled"} <= codes)
        self.assertEqual(data["devices"]["active_by_platform"], {"ios": 1})
        self.assertTrue(any(link["url"].startswith("https://status.expo.dev") for link in data["links"]))

    def test_diagnosis_explains_blocking_reasons(self):
        operator = User.objects.create_user(email="operador-push@example.invalid", password="x", role="operator", organization=self.org)
        result = {item["user"]["email"]: item for item in self.client.get(reverse("platform-push-users"), {"q": "push@example"}).json()}
        self.assertIn("role_not_allowed", result[operator.email]["blocking_reasons"])
        self.assertEqual(result[self.user.email]["blocking_reasons"], [])
        self.assertEqual(self.client.get(reverse("platform-push-users"), {"q": "ab"}).status_code, 400)

    def test_test_push_and_pause_switch(self):
        with patch("apps.integrations.providers.expo_push.request_json", return_value=(200, {"data": [{"status": "ok", "id": "ticket-test"}]})):
            data = self.client.post(reverse("platform-push-test", args=[self.device.pk])).json()
        self.assertEqual((data["status"], data["ticket"]), ("sent", "ticket-test"))
        self.assertTrue(PlatformAuditLog.objects.filter(action="push.test_sent").exists())
        self.assertEqual(self.client.post(reverse("platform-push-pause"), {"provider": "expo", "paused": True}, format="json").status_code, 200)
        notification = Notification.objects.create(user=self.user, title="t", message="m")
        delivery = NotificationDelivery.objects.create(notification=notification, channel="mobile_push")
        with patch("apps.integrations.providers.expo_push.request_json") as transport:
            self.assertEqual(send_mobile_push(notification, delivery), (False, "Push no aplicativo pausado pela plataforma."))
        transport.assert_not_called()
        self.client.post(reverse("platform-push-pause"), {"provider": "expo", "paused": False}, format="json")
        self.assertFalse(self.client.get(reverse("platform-push-overview")).json()["providers"][0]["paused"])


class PushOrganizationAndBulkTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(email="push-bulk-admin@platform.local", password="x", is_staff=True)
        PlatformStaffProfile.objects.create(user=self.admin, role=PlatformStaffProfile.Role.ADMIN)
        self.client.force_authenticate(self.admin)
        self.org = Organization.objects.create(name="Fazenda Bulk", slug="fazenda-bulk")
        self.user = User.objects.create_user(email="bulk-user@example.invalid", password="x", role="manager", organization=self.org)
        self.old = PushDevice.objects.create(user=self.user, organization=self.org, token="ExponentPushToken[old]", platform="android", app_version="1.0.0")
        self.new = PushDevice.objects.create(user=self.user, organization=self.org, token="ExponentPushToken[new]", platform="ios", app_version="1.2.0")

    def test_organization_push_switch_requires_reason_and_blocks_sending(self):
        from types import SimpleNamespace

        from apps.notifications.push import send_mobile_push

        url = reverse("platform-push-organization", args=[self.org.pk])
        self.assertEqual(self.client.post(url, {"enabled": False}, format="json").status_code, 400)
        self.assertFalse(self.client.post(url, {"enabled": False, "reason": "Pedido do cliente"}, format="json").json()["push_enabled"])
        self.user.refresh_from_db()
        sent, detail = send_mobile_push(SimpleNamespace(user=self.user), SimpleNamespace(pk="x", attempts=0))
        self.assertFalse(sent)
        self.assertIn("organização", detail)
        self.assertTrue(self.client.post(url, {"enabled": True}, format="json").json()["push_enabled"])

    def test_bulk_deactivation_counts_first_then_applies(self):
        url = reverse("platform-push-devices-deactivate")
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 400)
        self.assertEqual(self.client.post(url, {"app_version": "1.0.0"}, format="json").json(), {"matching": 1})
        self.assertTrue(PushDevice.objects.get(pk=self.old.pk).is_active)
        self.assertEqual(self.client.post(url, {"app_version": "1.0.0", "dry_run": False}, format="json").json(), {"deactivated": 1})
        self.old.refresh_from_db()
        self.assertEqual((self.old.is_active, self.old.deactivated_reason), (False, "platform_bulk"))
        self.assertTrue(PushDevice.objects.get(pk=self.new.pk).is_active)

    def test_batch_push_off_and_expiring_credentials_reminder(self):
        from django.core import mail
        from django.core.cache import cache
        from django.test import override_settings

        from apps.integrations.models import IntegrationConfiguration
        from apps.integrations.tasks import remind_expiring_credentials
        from apps.platform_admin.organization_batches import set_push

        self.assertEqual(set_push(self.org, False)[0], "succeeded")
        self.assertEqual(set_push(self.org, False)[0], "skipped")
        cache.clear()
        config = IntegrationConfiguration.objects.create(purpose="messaging", provider="expo", channel="push", display_name="Expo", environment="production",
                                                         credentials_expire_at=timezone.localdate() + timedelta(days=20))
        rows = self.client.get(reverse("platform-push-credentials")).json()
        self.assertEqual(rows[0]["credentials_expire_at"], str(config.credentials_expire_at))
        with override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"):
            self.assertEqual(remind_expiring_credentials(), 1)
            self.assertEqual(remind_expiring_credentials(), 0)
        self.assertIn("Expo", mail.outbox[0].body)


class BrowserLifecycleTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(email="push-web-admin@platform.local", password="x", is_staff=True)
        PlatformStaffProfile.objects.create(user=self.admin, role=PlatformStaffProfile.Role.ADMIN)
        self.org = Organization.objects.create(name="Fazenda Web", slug="fazenda-web")
        self.user = User.objects.create_user(email="web-user@example.invalid", password="x", role="manager", organization=self.org)

    def test_subscription_keeps_organization_and_bulk_deactivation_covers_browsers(self):
        from apps.notifications.models import PushSubscription

        self.client.force_authenticate(self.user)
        self.client.post("/api/v1/notifications/push-subscriptions/", {"endpoint": "https://push.example/abc", "p256dh": "k", "auth": "a"}, format="json")
        subscription = PushSubscription.objects.get(endpoint="https://push.example/abc")
        self.assertEqual(subscription.organization_id, self.org.pk)
        self.client.force_authenticate(self.admin)
        url = reverse("platform-push-devices-deactivate")
        self.assertEqual(self.client.post(url, {"platform": "web", "organization": str(self.org.pk)}, format="json").json(), {"matching": 1})
        self.client.post(url, {"platform": "web", "organization": str(self.org.pk), "dry_run": False}, format="json")
        subscription.refresh_from_db()
        self.assertEqual((subscription.is_active, subscription.deactivated_reason), (False, "platform_bulk"))
