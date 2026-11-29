from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.billing.models import PlanSegment, PlanTier, Subscription
from apps.billing.onboarding import TERMS_VERSION
from apps.farms.models import Farm
from apps.livestock.models import Animal, CattleMilkDailyTotal, Species
from apps.organizations.models import Organization

User = get_user_model()
URL = "/api/v1/organizations/me/getting-started/"


class GettingStartedTests(APITestCase):
    def setUp(self):
        dairy = PlanSegment.objects.get(code="pecuaria-leiteira")
        dairy.is_active = dairy.is_public = True
        dairy.save()
        dairy.tiers.all().update(is_active=False)
        PlanTier.objects.create(segment=dairy, label="Até 50 cabeças", minimum_quantity=1, maximum_quantity=50, monthly_price=Decimal("60.00"))
        response = self.client.post("/api/v1/auth/register/", {"email": "leite@example.com", "full_name": "Produtora", "password": "SenhaForte123", "password_confirm": "SenhaForte123"}, format="json")
        self.user = User.objects.get(email="leite@example.com")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        completed = self.client.post("/api/v1/organizations/me/onboarding/complete/", {
            "segments": [{"segment_code": "pecuaria-leiteira", "quantity": 20}], "billing_cycle": "monthly", "accepted_terms": True, "terms_version": TERMS_VERSION,
        }, format="json")
        self.assertEqual(completed.status_code, 200, completed.data)
        self.org = self.user.organization

    def steps(self):
        data = self.client.get(URL).json()
        return data, {step["code"]: step["done"] for step in data["segments"][0]["steps"]}

    def test_progress_follows_confirmed_records_and_completes(self):
        data, steps = self.steps()
        self.assertTrue(data["visible"])
        self.assertEqual(steps, {"farm": False, "dairy_animals": False, "first_milk": False})
        farm = Farm.objects.create(organization=self.org, name="Sítio")
        species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        Animal.objects.create(farm=farm, species=species, identifier="V-1", cattle_purpose="dairy")
        _, steps = self.steps()
        self.assertEqual(steps, {"farm": True, "dairy_animals": True, "first_milk": False})
        CattleMilkDailyTotal.objects.create(farm=farm, date=date(2026, 11, 1), liters=Decimal("40"))
        data, steps = self.steps()
        self.assertTrue(all(steps.values()))
        self.assertFalse(data["visible"])
        subscription = Subscription.objects.get(organization=self.org)
        self.assertIsNotNone(subscription.checklist_completed_at)
        self.assertIsNotNone(subscription.first_operation_at)

    def test_postpone_resume_shared_by_devices_and_operator_cannot_change(self):
        self.assertEqual(self.client.post(URL, {"action": "postpone"}, format="json").json()["state"], "postponed")
        other_device = self.client_class()
        other_device.force_authenticate(self.user)
        self.assertEqual(other_device.get(URL).json()["state"], "postponed")
        self.assertEqual(other_device.post(URL, {"action": "resume"}, format="json").json()["state"], "active")
        operator = User.objects.create_user(email="op-leite@example.com", password="x", role="operator", organization=self.org)
        other_device.force_authenticate(operator)
        self.assertEqual(other_device.post(URL, {"action": "dismiss"}, format="json").status_code, 403)
        manager = User.objects.create_user(email="ger-leite@example.com", password="x", role="manager", organization=self.org)
        other_device.force_authenticate(manager)
        steps = {step["code"]: step["allowed"] for step in other_device.get(URL).json()["segments"][0]["steps"]}
        self.assertTrue(all(steps.values()))

    def test_platform_created_organization_has_no_checklist(self):
        organization = Organization.objects.create(name="Plataforma", slug="plataforma-checklist")
        admin = User.objects.create_user(email="adm-plat@example.com", password="x", role="admin", organization=organization)
        self.client.force_authenticate(admin)
        self.assertFalse(self.client.get(URL).json()["visible"])
