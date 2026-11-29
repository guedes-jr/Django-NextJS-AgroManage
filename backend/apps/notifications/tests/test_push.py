from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.integrations.models import IntegrationOperation
from apps.notifications.models import NotificationDelivery, NotificationPreference, PushDevice
from apps.notifications.push import collect_receipts
from apps.notifications.services import NotificationService
from apps.notifications.tasks import dispatch_notification
from apps.organizations.models import Organization

User = get_user_model()
TOKEN = "ExponentPushToken[abc123]"


@override_settings(CELERY_TASK_ALWAYS_EAGER=False)
class MobilePushTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Push", slug="push-org")
        self.manager = User.objects.create_user(email="push-manager@example.invalid", password="x", role="manager", organization=self.org, receive_system_alerts=True)
        self.operator = User.objects.create_user(email="push-operator@example.invalid", password="x", role="operator", organization=self.org, receive_system_alerts=True)
        for user in (self.manager, self.operator):
            NotificationPreference.objects.update_or_create(user=user, defaults={"push_notifications": True, "email_notifications": False})

    def register(self, user, token=TOKEN, **extra):
        self.client.force_authenticate(user)
        return self.client.post("/api/v1/notifications/push-devices/", {"token": token, "platform": "android", "app_version": "1.0.0", **extra}, format="json")

    def create(self, user, **kwargs):
        with patch("apps.notifications.tasks.dispatch_notification.apply_async"), self.captureOnCommitCallbacks(execute=True):
            return NotificationService.create(user, kwargs.pop("title", "Vacina reprodutiva — BM-74"), "m", event_key=f"system.push:{user.pk}:{kwargs.get('category', '')}", **kwargs)

    def test_registration_validates_moves_between_users_and_removes(self):
        self.assertEqual(self.register(self.manager, token="token-invalido").status_code, 400)
        self.assertEqual(self.register(self.manager).status_code, 201)
        self.assertEqual(self.register(self.operator).status_code, 201)  # same phone, other account
        device = PushDevice.objects.get(token=TOKEN)
        self.assertEqual(device.user, self.operator)
        self.client.force_authenticate(self.operator)
        self.assertEqual(self.client.delete("/api/v1/notifications/push-devices/", {"token": TOKEN}, format="json").status_code, 204)
        self.assertFalse(PushDevice.objects.get(token=TOKEN).is_active)
        self.register(self.manager, token="ExponentPushToken[m2]")
        self.client.force_authenticate(self.manager)
        listing = self.client.get("/api/v1/notifications/push-devices/").json()
        self.assertEqual(len(listing["devices"]), 1)
        self.assertNotIn("token", listing["devices"][0])
        device_id = listing["devices"][0]["id"]
        self.client.force_authenticate(self.operator)
        self.assertEqual(self.client.delete(f"/api/v1/notifications/push-devices/{device_id}/").status_code, 404)
        self.client.force_authenticate(self.manager)
        self.assertEqual(self.client.delete(f"/api/v1/notifications/push-devices/{device_id}/").status_code, 204)

    def test_device_limit_keeps_latest_ten(self):
        for index in range(12):
            self.register(self.manager, token=f"ExponentPushToken[{index}]")
        self.assertEqual(PushDevice.objects.filter(user=self.manager, is_active=True).count(), 10)

    def test_push_is_sent_with_generic_content_and_operator_gets_none(self):
        self.register(self.manager)
        self.register(self.operator, token="ExponentPushToken[op]")
        self.assertFalse(self.create(self.operator).deliveries.exists())
        notification = self.create(self.manager, notif_type="finance", category="finance", title="Conta de R$ 5.000 vencida")
        delivery = notification.deliveries.get(channel="mobile_push")
        with patch("apps.integrations.providers.expo_push.request_json", return_value=(200, {"data": [{"status": "ok", "id": "ticket-1"}]})) as transport:
            dispatch_notification(str(notification.pk))
        sent = transport.call_args.kwargs["payload"][0]
        self.assertEqual((sent["to"], sent["title"], sent["channelId"]), (TOKEN, "Fazenda Mais", "finance"))
        self.assertNotIn("5.000", sent["body"])
        self.assertEqual(sent["data"]["notification_id"], str(notification.pk))
        delivery.refresh_from_db()
        self.assertEqual(delivery.status, NotificationDelivery.Status.SENT)
        self.assertEqual(IntegrationOperation.objects.get(provider="expo").external_reference, "ticket-1")

    def test_receipts_confirm_and_disable_unregistered_devices(self):
        self.register(self.manager)
        device = PushDevice.objects.get(token=TOKEN)
        now = timezone.now()
        IntegrationOperation.objects.create(purpose="messaging", provider="expo", channel="push", operation="push", idempotency_key="a", status="sent", external_reference="t-ok", source_type="notifications.pushdevice", source_id=str(device.pk), completed_at=now)
        IntegrationOperation.objects.create(purpose="messaging", provider="expo", channel="push", operation="push", idempotency_key="b", status="sent", external_reference="t-gone", source_type="notifications.pushdevice", source_id=str(device.pk), completed_at=now)
        IntegrationOperation.objects.create(purpose="messaging", provider="expo", channel="push", operation="push", idempotency_key="c", status="sent", external_reference="t-old", completed_at=now - timedelta(hours=25))
        receipts = {"data": {"t-ok": {"status": "ok"}, "t-gone": {"status": "error", "message": "gone", "details": {"error": "DeviceNotRegistered"}}}}
        with patch("apps.integrations.providers.expo_push.request_json", return_value=(200, receipts)):
            self.assertEqual(collect_receipts(), 2)
        statuses = dict(IntegrationOperation.objects.values_list("idempotency_key", "status"))
        self.assertEqual(statuses, {"a": "delivered", "b": "failed", "c": "unknown"})
        device.refresh_from_db()
        self.assertEqual((device.is_active, device.deactivated_reason), (False, "DeviceNotRegistered"))


@override_settings(CELERY_TASK_ALWAYS_EAGER=False, WEB_PUSH_VAPID_PRIVATE_KEY="private-key", WEB_PUSH_VAPID_PUBLIC_KEY="public-key")
class WebPushTests(APITestCase):
    def test_browser_push_goes_through_provider_and_expired_subscription_is_disabled(self):
        import sys
        import types

        from apps.notifications.models import PushSubscription

        class WebPushException(Exception):
            def __init__(self, message, response=None):
                super().__init__(message)
                self.response = response

        org = Organization.objects.create(name="Web", slug="web-push-org")
        user = User.objects.create_user(email="web@example.invalid", password="x", role="admin", organization=org, receive_system_alerts=True)
        NotificationPreference.objects.update_or_create(user=user, defaults={"push_notifications": True, "email_notifications": False})
        alive = PushSubscription.objects.create(user=user, endpoint="https://push.example.invalid/a", p256dh="p", auth="a")
        gone = PushSubscription.objects.create(user=user, endpoint="https://push.example.invalid/b", p256dh="p", auth="a")
        with patch("apps.notifications.tasks.dispatch_notification.apply_async"), self.captureOnCommitCallbacks(execute=True):
            notification = NotificationService.create(user, "Aviso", "Mensagem", event_key="system.web-push")

        def fake(subscription_info, **kwargs):
            if subscription_info["endpoint"].endswith("/b"):
                raise WebPushException("gone", response=type("R", (), {"status_code": 410})())

        module = types.ModuleType("pywebpush")
        module.WebPushException = WebPushException
        calls = []
        module.webpush = lambda **kwargs: (calls.append(kwargs), fake(**kwargs))
        with patch.dict(sys.modules, {"pywebpush": module}):
            dispatch_notification(str(notification.pk))
        self.assertEqual(len(calls), 2)
        self.assertEqual(notification.deliveries.get(channel="web_push").status, "sent")
        gone.refresh_from_db()
        alive.refresh_from_db()
        self.assertEqual((alive.is_active, gone.is_active), (True, False))
        self.assertEqual(set(IntegrationOperation.objects.filter(provider="web_push").values_list("status", flat=True)), {"sent", "failed"})
