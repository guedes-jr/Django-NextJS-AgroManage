import hashlib
import hmac
import json
from io import BytesIO
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.integrations.contracts.messaging import Message
from apps.integrations.models import IntegrationConfiguration, IntegrationOperation, IntegrationWebhookEvent
from apps.integrations.providers.meta_whatsapp import MetaCloudWhatsAppProvider
from apps.integrations.results import DefinitiveFailure, OperationResult, RateLimited, Status
from apps.notifications.models import Notification, NotificationDelivery
from apps.organizations.models import Organization

WEBHOOK = "/api/v1/public/integrations/webhooks/meta-whatsapp/"


def response(body, status=200):
    item = MagicMock(status=status)
    item.read.return_value = json.dumps(body).encode()
    item.__enter__.return_value = item
    return MagicMock(return_value=item)


def meta_error(code, http=400):
    return MagicMock(side_effect=HTTPError("https://graph.facebook.com", http, "erro", {}, BytesIO(json.dumps({"error": {"code": code, "message": "x"}}).encode())))


@override_settings(INTEGRATIONS_ENVIRONMENT="production")
class MetaWhatsAppTests(TestCase):
    def setUp(self):
        self.configuration = IntegrationConfiguration.objects.create(
            purpose="messaging", provider="meta_cloud", channel="whatsapp", display_name="Meta", environment="production",
            is_enabled=True, is_default=True,
            settings={"phone_number_id": "111", "templates": json.dumps({"agenda": {"pt-BR": "lembrete_agenda"}})},
        )
        self.configuration.set_secrets({"access_token": "token-meta", "app_secret": "app-secret", "verify_token": "verificar"})
        self.configuration.save()

    def provider(self, opener):
        return MetaCloudWhatsAppProvider(self.configuration, opener=opener)

    def test_template_payload_and_message_id(self):
        opener = response({"messages": [{"id": "wamid.1"}]})
        result = self.provider(opener).send(Message(destination="5579999999999", template="lembrete_agenda", language="pt-BR", variables=("Vacinar", "Amanhã 9h")))
        self.assertEqual(result.external_reference, "wamid.1")
        request = opener.call_args.args[0]
        self.assertEqual(request.full_url, "https://graph.facebook.com/v21.0/111/messages")
        self.assertEqual(request.get_header("Authorization"), "Bearer token-meta")
        body = json.loads(request.data)
        self.assertEqual(body["template"]["name"], "lembrete_agenda")
        self.assertEqual(body["template"]["language"], {"code": "pt_BR"})
        self.assertEqual([item["text"] for item in body["template"]["components"][0]["parameters"]], ["Vacinar", "Amanhã 9h"])
        self.assertEqual(MetaCloudWhatsAppProvider(self.configuration).template_for("agenda", "en"), "lembrete_agenda")
        self.assertEqual(MetaCloudWhatsAppProvider(self.configuration).template_for("stock"), "")

    def test_error_codes(self):
        message = Message(destination="5579999999999", text="Oi")
        with self.assertRaises(RateLimited):
            self.provider(meta_error(130429)).send(message)
        for code, reason in ((132001, "template_unavailable"), (190, "auth_failed"), (131047, "template_required")):
            with self.assertRaises(DefinitiveFailure) as raised:
                self.provider(meta_error(code)).send(message)
            self.assertEqual(raised.exception.reason, reason)

    def test_webhook_challenge_signature_duplicates_and_order(self):
        client = APIClient()
        self.assertEqual(client.get(WEBHOOK, {"hub.mode": "subscribe", "hub.verify_token": "errado", "hub.challenge": "42"}).status_code, 403)
        self.assertEqual(client.get(WEBHOOK, {"hub.mode": "subscribe", "hub.verify_token": "verificar", "hub.challenge": "42"}).content, b"42")
        organization = Organization.objects.create(name="Meta", slug="meta-org")
        user = get_user_model().objects.create_user(email="meta@example.invalid", password="x", role="admin", organization=organization)
        delivery = NotificationDelivery.objects.create(notification=Notification.objects.create(user=user, title="t", message="m"), channel="whatsapp_web", status="sent")
        IntegrationOperation.objects.create(purpose="messaging", provider="meta_cloud", channel="whatsapp", operation="send_template",
                                            idempotency_key="k", status="sent", external_reference="wamid.9",
                                            source_type="notifications.notificationdelivery", source_id=str(delivery.pk))

        def post(status, timestamp):
            body = json.dumps({"entry": [{"changes": [{"value": {"statuses": [{"id": "wamid.9", "status": status, "timestamp": str(timestamp)}]}}]}]}).encode()
            signature = "sha256=" + hmac.new(b"app-secret", body, hashlib.sha256).hexdigest()
            return client.generic("POST", WEBHOOK, body, content_type="application/json", HTTP_X_HUB_SIGNATURE_256=signature)

        self.assertEqual(client.generic("POST", WEBHOOK, b"{}", content_type="application/json", HTTP_X_HUB_SIGNATURE_256="sha256=00").status_code, 403)
        self.assertEqual(post("delivered", 1700000100).status_code, 200)
        post("delivered", 1700000100)
        post("sent", 1700000050)  # arrives late: must not downgrade
        operation = IntegrationOperation.objects.get(idempotency_key="k")
        self.assertEqual(operation.status, "delivered")
        self.assertEqual(IntegrationWebhookEvent.objects.filter(provider="meta_cloud", state="processed").count(), 1)
        self.assertEqual(IntegrationWebhookEvent.objects.filter(provider="meta_cloud").count(), 2)
        delivery.refresh_from_db()
        self.assertIsNotNone(delivery.delivered_at)

    def test_notification_goes_through_meta_with_category_template(self):
        from apps.notifications.tasks import _send_meta_whatsapp

        organization = Organization.objects.create(name="Meta 2", slug="meta-org-2")
        user = get_user_model().objects.create_user(email="meta2@example.invalid", password="x", role="manager", organization=organization)
        notification = Notification.objects.create(user=user, title="Lembrete da agenda · Vacinar", message="m", category="agenda")
        delivery = NotificationDelivery.objects.create(notification=notification, channel="whatsapp_web", attempts=1)
        meta = MetaCloudWhatsAppProvider(self.configuration)
        with patch.object(MetaCloudWhatsAppProvider, "send", return_value=OperationResult(Status.SENT, external_reference="wamid.2")) as send:
            self.assertEqual(_send_meta_whatsapp(notification, delivery, meta, "5579999999999", "Amanhã 9h"), (True, ""))
        self.assertEqual(send.call_args.args[0].template, "lembrete_agenda")
        notification.category = "stock"
        sent, detail = _send_meta_whatsapp(notification, delivery, meta, "5579999999999", "x")
        self.assertFalse(sent)
        self.assertTrue(detail.startswith("Integração WhatsApp"))
