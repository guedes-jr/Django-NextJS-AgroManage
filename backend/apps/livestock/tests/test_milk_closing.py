from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.inventory.models import ConsumoRacao, ItemEstoque
from apps.livestock.models import Animal, AnimalBatch, CattleMilkDailyTotal, CattleMilkRecord, MilkTank, MilkTankMovement, Species
from apps.organizations.models import Organization

User = get_user_model()
URL = "/api/v1/livestock/milk-closings/"


class MilkClosingTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Laticínio", slug="laticinio-fechamento")
        self.farm = Farm.objects.create(organization=self.org, name="Fazenda Leite")
        self.manager = User.objects.create_user(email="gerente-leite@example.invalid", password="x", role="manager", organization=self.org)
        self.client.force_authenticate(self.manager)
        species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        self.batch = AnimalBatch.objects.create(farm=self.farm, species=species, name="Lactação", cattle_purpose="dairy", quantity=1, entry_date=date(2026, 1, 1))
        self.cow = Animal.objects.create(farm=self.farm, species=species, identifier="V-1", cattle_purpose="dairy", batch=self.batch)
        self.month = date(2026, 10, 1)
        CattleMilkRecord.objects.create(animal=self.cow, date=date(2026, 10, 1), session="morning", liters=Decimal("20"), discarded_liters=Decimal("2"))
        CattleMilkRecord.objects.create(animal=self.cow, date=date(2026, 10, 1), session="afternoon", liters=Decimal("10"))
        other_farm = Farm.objects.create(organization=self.org, name="Outra")
        CattleMilkDailyTotal.objects.create(farm=self.farm, date=date(2026, 10, 2), liters=Decimal("70"))
        CattleMilkDailyTotal.objects.create(farm=other_farm, date=date(2026, 10, 2), liters=Decimal("999"))
        tank = MilkTank.objects.create(farm=self.farm, name="Tanque 1", capacity_liters=Decimal("1000"))
        common = dict(tank=tank, kind="collection", liters=Decimal("90"), created_by=self.manager)
        import uuid
        MilkTankMovement.objects.create(date=date(2026, 10, 3), amount=Decimal("225.00"), unit_price=Decimal("2.5"), request_key=uuid.uuid4(), **common)
        MilkTankMovement.objects.create(date=date(2026, 10, 4), amount=None, request_key=uuid.uuid4(), **common)
        item = ItemEstoque.objects.create(organization=self.org, nome="Ração leite", categoria="racao", unidade_medida="kg")
        ConsumoRacao.objects.create(organization=self.org, farm=self.farm, lote_animal=self.batch, item_estoque=item, data_inicio=date(2026, 10, 2),
                                    data_fim=date(2026, 10, 2), quantidade=Decimal("50"), custo_unitario=Decimal("1.2"), custo_total=Decimal("60.00"))

    def preview(self):
        return self.client.get(URL, {"month": "2026-10", "farm": str(self.farm.pk)}).json()

    def test_preview_indicators_sources_and_pending(self):
        data = self.preview()
        self.assertEqual(data["status"], "not_started")
        indicators = data["indicators"]
        self.assertEqual((indicators["volume_liters"], indicators["discarded_liters"], indicators["revenue"], indicators["feed_cost"]), ("100.00", "2.00", "225.00", "60.00"))
        self.assertEqual(indicators["feed_cost_per_liter"], "0.6000")
        codes = {item["code"] for item in data["pending"]}
        self.assertIn("collections_without_price", codes)
        self.assertIn("days_without_milk", codes)
        self.assertEqual(len(data["sources"]["production"]), 2)
        self.assertEqual(len(data["sources"]["revenue"]), 2)
        self.assertEqual(data["sources"]["feed"][0]["amount"], "60.00")
        self.assertTrue(data["rules"])

    def test_review_adjust_close_freezes_values_and_reopen_keeps_history(self):
        closing = self.client.post(URL, {"month": "2026-10", "farm": str(self.farm.pk)}, format="json").json()
        action = lambda name, **body: self.client.post(f"{URL}{closing['id']}/{name}/", body, format="json")  # noqa: E731
        self.assertEqual(action("close", expected_version=1).status_code, 400)  # must be reviewed first
        self.assertEqual(action("adjustments", indicator="revenue", amount="25", justification="curto").status_code, 400)
        self.assertEqual(action("adjustments", indicator="revenue", amount="25", justification="Coleta do dia 4 paga à parte").status_code, 200)
        self.assertEqual(action("review", expected_version=1).json()["status"], "review")
        self.assertEqual(action("close", expected_version=9).status_code, 400)  # stale version
        closed = action("close", expected_version=1).json()
        self.assertEqual((closed["status"], closed["indicators"]["revenue"]), ("closed", "250.00"))
        CattleMilkDailyTotal.objects.create(farm=self.farm, date=date(2026, 10, 5), liters=Decimal("500"))
        self.assertEqual(self.preview()["indicators"]["volume_liters"], "100.00")  # closed month keeps its values
        self.assertEqual(action("adjustments", indicator="volume", amount="1", justification="Depois do fechamento").status_code, 400)
        self.assertEqual(action("reopen", justification="curto", expected_version=1).status_code, 400)
        reopened = action("reopen", justification="Volume do dia 5 lançado depois", expected_version=1).json()
        self.assertEqual((reopened["status"], reopened["version"], len(reopened["history"])), ("open", 2, 1))
        self.assertEqual(reopened["history"][0]["indicators"]["volume_liters"], "100.00")
        self.assertEqual(reopened["indicators"]["volume_liters"], "600.00")

    def test_access_restricted_to_managers_and_own_organization(self):
        operator = User.objects.create_user(email="operador-leite@example.invalid", password="x", role="operator", organization=self.org)
        self.client.force_authenticate(operator)
        self.assertEqual(self.client.get(URL, {"month": "2026-10", "farm": str(self.farm.pk)}).status_code, 403)
        other = Organization.objects.create(name="Outra org", slug="outra-org-leite")
        stranger = User.objects.create_user(email="gerente-outra@example.invalid", password="x", role="manager", organization=other)
        self.client.force_authenticate(stranger)
        self.assertEqual(self.client.get(URL, {"month": "2026-10", "farm": str(self.farm.pk)}).status_code, 400)

    def test_zero_volume_has_no_cost_per_liter(self):
        empty = Farm.objects.create(organization=self.org, name="Sem leite")
        data = self.client.get(URL, {"month": "2026-10", "farm": str(empty.pk)}).json()
        self.assertIsNone(data["indicators"]["feed_cost_per_liter"])
        self.assertIn("volume_zero", {item["code"] for item in data["pending"]})
        self.assertEqual(self.client.get(URL, {"month": "outubro", "farm": str(empty.pk)}).status_code, 400)
