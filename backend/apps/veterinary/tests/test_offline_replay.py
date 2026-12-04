"""App offline queue: launches resent with the same Idempotency-Key are recorded once (common/replay.py)."""
from datetime import timedelta
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.farms.models import Farm
from apps.livestock.models import Animal, HealthRecord, Species
from apps.tasks.models import Task
from apps.veterinary.models import VeterinaryProcedure

from .test_veterinary import VeterinaryBase


class OfflineReplayTests(VeterinaryBase):
    def post(self, path, payload, key, **extra):
        return self.client.post(path, payload, format="json", HTTP_IDEMPOTENCY_KEY=key, **extra)

    def test_veterinary_launch_and_quick_launch_are_recorded_once(self):
        key = str(uuid4())
        payload = {"client": self.farm["id"], "date": self.today.isoformat(), "animal": "101", "category": "vaca_solteira", "diagnosis": "open", "conduct": "observe_heat"}
        first = self.post("/api/v1/veterinary/procedures/", payload, key)
        again = self.post("/api/v1/veterinary/procedures/", payload, key)
        self.assertEqual((first.status_code, again.status_code), (201, 201), again.data)
        self.assertEqual(again.json(), first.json())
        self.assertEqual(again["Idempotency-Replayed"], "true")
        self.assertEqual(VeterinaryProcedure.objects.filter(organization=self.org).count(), 1)
        # The same key with other content is not silently accepted.
        self.assertEqual(self.post("/api/v1/veterinary/procedures/", {**payload, "animal": "102"}, key).status_code, 409)

        animal = first.data["animal"]["id"]
        quick_key = str(uuid4())
        quick = {"date": self.today.isoformat(), "action": "insemination", "bull": "Girolando"}
        self.assertEqual(self.post(f"/api/v1/veterinary/animals/{animal}/quick/", quick, quick_key).status_code, 201)
        self.assertEqual(self.post(f"/api/v1/veterinary/animals/{animal}/quick/", quick, quick_key).status_code, 201)
        self.assertEqual(VeterinaryProcedure.objects.filter(organization=self.org).count(), 2)
        # Without the header the endpoint behaves as before.
        self.assertEqual(self.client.post(f"/api/v1/veterinary/animals/{animal}/quick/", {"date": self.today.isoformat(), "diagnosis": "pregnant"}, format="json").status_code, 201)
        self.assertEqual(VeterinaryProcedure.objects.filter(organization=self.org).count(), 3)

    def test_task_and_health_record_are_recorded_once(self):
        farm = Farm.objects.create(organization=self.org, name="Sede")
        key = str(uuid4())
        task = {"title": "Vacinar bezerros", "farm": str(farm.pk), "due_date": self.today.isoformat()}
        first = self.post("/api/v1/tasks/", task, key)
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(self.post("/api/v1/tasks/", task, key).json(), first.json())
        self.assertEqual(Task.objects.filter(organization=self.org, title="Vacinar bezerros").count(), 1)

        species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        animal = Animal.objects.create(farm=farm, species=species, identifier="A-1", entry_date=self.today - timedelta(days=5))
        record = {"animal": str(animal.pk), "expected_farm": str(farm.pk), "treatment_type": "exam", "application_date": self.today.isoformat(),
                  "description": "Exame de campo", "veterinary": "Dra. Ana", "notes": ""}
        record_key = str(uuid4())
        path = "/api/v1/livestock/health/records/?view=mobile"
        first = self.post(path, record, record_key)
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(self.post(path, record, record_key).json(), first.json())
        self.assertEqual(HealthRecord.objects.filter(animal=animal).count(), 1)

    def test_keys_are_per_user(self):
        key = str(uuid4())
        payload = {"client": self.farm["id"], "date": self.today.isoformat(), "animal": "101", "category": "vaca_solteira", "diagnosis": "open", "conduct": "observe_heat"}
        self.assertEqual(self.post("/api/v1/veterinary/procedures/", payload, key).status_code, 201)
        other = get_user_model().objects.create_user(role="manager", email="vet-manager@example.com", password="x", full_name="Gerente", organization=self.org)
        self.client.force_authenticate(other)
        # Another person reusing the key records their own launch; nothing leaks between users.
        self.assertEqual(self.post("/api/v1/veterinary/procedures/", {**payload, "animal": "202"}, key).status_code, 201)
        self.assertEqual(VeterinaryProcedure.objects.filter(organization=self.org).count(), 2)
