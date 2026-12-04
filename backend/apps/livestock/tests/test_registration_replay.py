from uuid import uuid4

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.finance.models import Transaction
from apps.livestock.models import Animal, AnimalBatch, RegistrationReceipt, Species
from apps.organizations.models import Organization


class RegistrationReplayTests(APITestCase):
    base = "/api/v1/livestock/"

    def setUp(self):
        self.organization = Organization.objects.create(name="Offline", slug="registration-replay")
        self.user = get_user_model().objects.create_user(
            email="registration-replay@example.invalid", password="test", role="admin",
            organization=self.organization,
        )
        self.farm = Farm.objects.create(organization=self.organization, name="Fazenda")
        self.client.force_authenticate(self.user)
        Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        self.day = str(timezone.localdate())

    def post_with_key(self, path, payload, key):
        return self.client.post(self.base + path, payload, format="json", HTTP_IDEMPOTENCY_KEY=key)

    def test_replay_returns_same_purchased_animal_and_does_not_duplicate_payable(self):
        self.assertEqual(self.client.get(self.base + "animals/registration-sync/").data, {"version": 1})
        key = str(uuid4())
        payload = {
            "farm_id": str(self.farm.pk), "identifier": "A-1", "gender": "F", "category": "Vaca",
            "cattle_purpose": "dairy", "entry_date": self.day, "origin": "purchased", "purchase_value": "105.00",
        }
        first = self.post_with_key("cattle/animals/", payload, key)
        self.assertEqual(first.status_code, 201, first.data)
        replay = self.post_with_key("cattle/animals/", dict(reversed(list(payload.items()))), key)
        self.assertEqual(replay.status_code, 201, replay.data)
        self.assertEqual(replay.data["id"], first.data["id"])
        self.assertEqual(replay["Idempotency-Key"], key)
        self.assertEqual(replay["Idempotency-Replayed"], "true")
        self.assertEqual(self.post_with_key("cattle/animals/", {**payload, "identifier": "A-2"}, key).status_code, 409)
        self.assertEqual(Animal.objects.filter(farm=self.farm).count(), 1)
        self.assertEqual(Transaction.objects.filter(organization=self.organization, reference__startswith="PURCHASE-ANIMAL-").count(), 1)

    def test_group_swine_and_poultry_replay(self):
        for code, category in (("suinos", "Terminação"), ("aves", "Pinto")):
            with self.subTest(code=code):
                key = str(uuid4())
                payload = [{
                    "farm_id": str(self.farm.pk), "species_code_input": code, "batch_code": code,
                    "quantity": 10, "category": category, "origin": "born", "gender": "Misto",
                    "entry_date": self.day, "birth_date": self.day,
                }]
                first = self.post_with_key("batches/bulk_create_batches/", payload, key)
                self.assertEqual(first.status_code, 201, first.data)
                repeat = self.post_with_key("batches/bulk_create_batches/", payload, key)
                self.assertEqual(repeat.status_code, 201, repeat.data)
                self.assertEqual(first.data[0]["id"], repeat.data[0]["id"])
                self.assertEqual(AnimalBatch.objects.filter(farm=self.farm, batch_code=code).count(), 1)

    def test_other_organization_cannot_replay_and_rejections_leave_no_receipt(self):
        key = str(uuid4())
        payload = {"farm_id": str(self.farm.pk), "identifier": "A-3", "gender": "F",
                   "category": "Vaca", "cattle_purpose": "dairy", "entry_date": self.day}
        original = self.post_with_key("cattle/animals/", payload, key)
        self.assertEqual(original.status_code, 201, original.data)
        other_org = Organization.objects.create(name="Outra", slug="registration-other")
        other = get_user_model().objects.create_user(
            email="registration-other@example.invalid", password="test", role="admin", organization=other_org,
        )
        self.client.force_authenticate(other)
        self.assertIn(self.post_with_key("cattle/animals/", payload, key).status_code, (400, 403, 404))
        self.assertEqual(RegistrationReceipt.objects.count(), 1)
