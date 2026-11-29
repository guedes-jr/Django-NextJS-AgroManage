from datetime import date

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.livestock.models import Animal, Species
from apps.organizations.models import Organization


class AnimalIdentifierFilterTests(APITestCase):
    def test_identifier_filter_returns_only_the_exact_ear_tag(self):
        org = Organization.objects.create(name="Brinco", slug="brinco-filtro")
        farm = Farm.objects.create(organization=org, name="Granja")
        species, _ = Species.objects.get_or_create(code="suinos", defaults={"name": "Suínos"})
        for ident, gender in (("C-0201", "M"), ("M-1001", "F"), ("M-10011", "F")):
            Animal.objects.create(farm=farm, species=species, identifier=ident, gender=gender, entry_date=date(2026, 1, 1))
        self.client.force_authenticate(get_user_model().objects.create_user(email="brinco@example.invalid", password="x", organization=org, role="admin"))
        data = self.client.get("/api/v1/livestock/animals/", {"identifier": "m-1001"}).json()
        rows = data["results"] if isinstance(data, dict) else data
        self.assertEqual([row["identifier"] for row in rows], ["M-1001"])
