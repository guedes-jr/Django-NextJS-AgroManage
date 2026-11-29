from unittest.mock import patch

from django.utils import timezone

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.integrations.models import IntegrationConfiguration, IntegrationOperation
from apps.integrations.results import HealthResult
from apps.platform_admin.models import PlatformAuditLog, PlatformStaffProfile

User = get_user_model()


@override_settings(INTEGRATIONS_ENVIRONMENT="production")
class PlatformIntegrationTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(email="integ-admin@platform.local", password="StrongPassword-123", is_staff=True)
        PlatformStaffProfile.objects.create(user=self.admin, role=PlatformStaffProfile.Role.ADMIN)
        self.viewer = User.objects.create_user(email="integ-viewer@platform.local", password="StrongPassword-123", is_staff=True)
        PlatformStaffProfile.objects.create(user=self.viewer, role=PlatformStaffProfile.Role.SUPPORT)
        self.client.force_authenticate(self.admin)

    def create_smtp(self, **extra):
        payload = {
            "purpose": "email", "provider": "smtp", "environment": "production",
            "settings": {"host": "smtp.example.invalid", "port": "587", "security": "starttls", "from_email": "envio@example.invalid"},
            "secrets": {"password": "senha-super-secreta"}, **extra,
        }
        return self.client.post(reverse("platform-integrations"), payload, format="json")

    def test_catalog_lists_providers_with_fields(self):
        data = self.client.get(reverse("platform-integration-catalog")).json()
        providers = {item["provider"] for item in data["providers"]}
        self.assertTrue({"smtp", "telegram_bot", "wppconnect", "asaas", "gerencianet"} <= providers)

    def test_create_masks_secrets_audits_without_values(self):
        response = self.create_smtp()
        self.assertEqual(response.status_code, 201, response.content)
        body = response.content.decode()
        self.assertNotIn("senha-super-secreta", body)
        self.assertEqual(response.json()["secrets"]["password"], "••••reta")
        self.assertEqual(response.json()["settings"]["port"], 587)
        log = PlatformAuditLog.objects.get(action="integration.created")
        self.assertNotIn("senha", str(log.extra_data))

    def test_enable_requires_fields_and_default_is_unique(self):
        response = self.client.post(reverse("platform-integrations"), {"purpose": "email", "provider": "smtp", "environment": "production", "is_enabled": True}, format="json")
        self.assertEqual(response.status_code, 400)
        first = self.create_smtp(is_enabled=True, is_default=True).json()
        second = IntegrationConfiguration.objects.create(purpose="email", provider="smtp", channel="email", environment="sandbox", display_name="SMTP 2")
        self.client.patch(reverse("platform-integration-detail", args=[second.pk]), {
            "settings": {"host": "h", "from_email": "a@example.invalid"}, "is_enabled": True, "is_default": True,
        }, format="json")
        self.assertTrue(IntegrationConfiguration.objects.get(pk=first["id"]).is_default)  # other environment keeps its default

    def test_unknown_fields_and_support_role_are_refused(self):
        response = self.create_smtp(settings={"unknown": "x"})
        self.assertEqual(response.status_code, 400)
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.create_smtp().status_code, 403)
        self.assertEqual(self.client.get(reverse("platform-integrations")).status_code, 200)

    def test_connection_test_updates_health_and_secret_can_be_cleared(self):
        configuration_id = self.create_smtp().json()["id"]
        with patch("apps.integrations.providers.smtp.SMTPProvider.test_connection", return_value=HealthResult(False, "O servidor SMTP recusou o usuário ou a senha.")):
            data = self.client.post(reverse("platform-integration-test", args=[configuration_id])).json()
        self.assertFalse(data["healthy"])
        self.assertEqual(data["configuration"]["health"]["status"], "error")
        data = self.client.patch(reverse("platform-integration-detail", args=[configuration_id]), {"clear_secrets": ["password"]}, format="json").json()
        self.assertEqual(data["secrets"], {})

    def test_operation_history_filters(self):
        IntegrationOperation.objects.create(purpose="messaging", provider="telegram_bot", channel="telegram", operation="send", idempotency_key="a", status="sent")
        IntegrationOperation.objects.create(purpose="email", provider="smtp", channel="email", operation="send", idempotency_key="b", status="failed", reason="auth_failed")
        rows = self.client.get(reverse("platform-integration-operations"), {"status": "failed"}).json()
        self.assertEqual([row["reason"] for row in rows], ["auth_failed"])

    def test_send_test_email_validates_address(self):
        configuration_id = self.create_smtp().json()["id"]
        self.assertEqual(self.client.post(reverse("platform-integration-test-email", args=[configuration_id]), {"to": "x"}, format="json").status_code, 400)
        with patch("apps.integrations.providers.smtp.EmailMultiAlternatives.send", return_value=1), patch("apps.integrations.providers.smtp.get_connection"):
            response = self.client.post(reverse("platform-integration-test-email", args=[configuration_id]), {"to": "destino@example.invalid"}, format="json")
        self.assertEqual(response.status_code, 200, response.content)


class OrganizationGatewayTests(APITestCase):
    def setUp(self):
        from apps.billing.models import PaymentGatewayConfiguration, Plan, Subscription
        from apps.organizations.models import Organization

        self.admin = User.objects.create_user(email="gw-admin@platform.local", password="x", is_staff=True)
        PlatformStaffProfile.objects.create(user=self.admin, role=PlatformStaffProfile.Role.ADMIN)
        self.client.force_authenticate(self.admin)
        self.orgs = [Organization.objects.create(name=f"Gateway {index}", slug=f"gateway-{index}") for index in range(2)]
        plan = Plan.objects.first() or Plan.objects.create(name="Plano", code="plano-gw-batch")
        for org in self.orgs:
            if not Subscription.objects.filter(organization=org).exists():
                Subscription.objects.create(organization=org, plan=plan, started_at=timezone.now())
        self.efi = PaymentGatewayConfiguration.objects.get(provider="gerencianet")
        self.efi.is_enabled = True
        self.efi.save()

    def test_individual_change_and_return_to_default(self):
        from apps.billing.models import Subscription

        url = reverse("platform-organization-payment-gateway", args=[self.orgs[0].pk])
        self.assertEqual(self.client.patch(url, {"payment_gateway": str(self.efi.pk)}, format="json").json()["payment_gateway"], str(self.efi.pk))
        self.assertEqual(Subscription.objects.get(organization=self.orgs[0]).payment_gateway_id, self.efi.pk)
        self.assertIsNone(self.client.patch(url, {"payment_gateway": None}, format="json").json()["payment_gateway"])
        self.assertTrue(PlatformAuditLog.objects.filter(action="billing.organization_gateway_changed").exists())

    def test_batch_change_gateway_requires_reason_and_enabled_gateway(self):
        from apps.billing.models import Subscription
        from apps.platform_admin.organization_batches import process_batch

        base = {"action": "change_gateway", "ids": [str(org.pk) for org in self.orgs], "payload": {"payment_gateway": str(self.efi.pk)}}
        self.assertEqual(self.client.post("/api/v1/platform/organization-batches/", base, format="json").status_code, 400)
        response = self.client.post("/api/v1/platform/organization-batches/", {**base, "reason": "Piloto Efí"}, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        batch = response.json()
        self.assertEqual(batch["payload"]["payment_gateway"], str(self.efi.pk))
        with patch("apps.platform_admin.tasks.process_organization_batch.delay"):
            self.client.post(f"/api/v1/platform/organization-batches/{batch['id']}/confirm/", {"expected_total": 2}, format="json")
        process_batch(batch["id"])
        self.assertEqual(Subscription.objects.filter(organization__in=self.orgs, payment_gateway=self.efi).count(), 2)
