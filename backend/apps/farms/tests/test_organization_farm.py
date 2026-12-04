from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.organizations.models import Organization

from apps.livestock.models import Animal, MilkTank, Species

from ..models import Farm

User = get_user_model()


class OrganizationFarmTests(APITestCase):
    """Dairy has no subdivisions: the organization is the farm and clients never choose one."""

    def setUp(self):
        self.organization = Organization.objects.create(name="Leiteria Boa Vista", slug="leiteria-boa-vista")
        self.user = User.objects.create_user(email="leite@example.com", password="Password-8472", organization=self.organization, role=User.Role.OPERATOR)
        self.client.force_authenticate(self.user)

    def test_organization_without_farm_gets_one_named_after_it(self):
        Farm.objects.filter(organization=self.organization).delete()
        response = self.client.get("/api/v1/farms/organization/")
        self.assertEqual(response.status_code, 200, response.data)
        farm = Farm.objects.get(organization=self.organization)
        self.assertEqual((response.data["id"], response.data["name"]), (str(farm.id), "Leiteria Boa Vista"))
        # Asking again returns the same farm instead of creating another.
        self.assertEqual(self.client.get("/api/v1/farms/organization/").data["id"], str(farm.id))
        self.assertEqual(Farm.objects.filter(organization=self.organization).count(), 1)

    def test_oldest_active_farm_is_the_organization_farm(self):
        Farm.objects.filter(organization=self.organization).delete()
        inactive = Farm.objects.create(organization=self.organization, name="Antiga", is_active=False)
        first = Farm.objects.create(organization=self.organization, name="Sede")
        Farm.objects.create(organization=self.organization, name="Retiro")
        other = Organization.objects.create(name="Outra", slug="outra")
        Farm.objects.create(organization=other, name="Fazenda de outra organização")
        response = self.client.get("/api/v1/farms/organization/")
        self.assertEqual(response.data["id"], str(first.id))
        self.assertNotEqual(response.data["id"], str(inactive.id))

    def test_farm_with_the_dairy_herd_wins_over_an_older_farm(self):
        # Production case: the older farm only had pigs, the dairy cows were on a second farm.
        Farm.objects.filter(organization=self.organization).delete()
        older = Farm.objects.create(organization=self.organization, name="Fazenda Principal")
        dairy = Farm.objects.create(organization=self.organization, name="Faz Angical")
        cattle, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        Animal.objects.create(identifier="B1", farm=older, species=cattle, gender="F", status="active")
        for identifier in ("V1", "V2"):
            Animal.objects.create(identifier=identifier, farm=dairy, species=cattle, cattle_purpose="dairy", gender="F", status="active")
        self.assertEqual(self.client.get("/api/v1/farms/organization/").data["id"], str(dairy.id))
        self.assertNotEqual(str(older.id), str(dairy.id))

    def test_milk_tank_is_the_oldest_active_tank_of_the_farm(self):
        Farm.objects.filter(organization=self.organization).delete()
        farm = Farm.objects.create(organization=self.organization, name="Sede")
        self.assertIsNone(self.client.get("/api/v1/farms/organization/").data["milk_tank"])
        first = MilkTank.objects.create(farm=farm, name="ted", capacity_liters=1000)
        MilkTank.objects.create(farm=farm, name="A novo", capacity_liters=1000)
        self.assertEqual(self.client.get("/api/v1/farms/organization/").data["milk_tank"], str(first.id))
