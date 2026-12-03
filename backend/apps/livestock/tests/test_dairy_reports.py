from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.livestock.models import (
    Animal, CattleAnimalProfile, CattleMilkRecord, DairyMilkCostSetting, HistoricoEvento, Mating, MilkTank, MilkTankMovement, Pregnancy, Species,
)
from apps.organizations.models import Organization

API = "/api/v1/livestock/cattle/dairy-reports/"
TABS = ["resumo", "indicadores", "custo", "vacas", "reproducao", "leite", "tanque", "alimentacao", "rebanho", "medicamentos"]


class DairyReportTests(APITestCase):
    """Pecuária leiteira › Relatórios: scope, permissions and the money that must match other screens."""

    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name="Leite", slug="dairy-reports")
        self.other = Organization.objects.create(name="Outra", slug="dairy-reports-other")
        self.farm = Farm.objects.create(organization=self.org, name="Sítio")
        self.foreign_farm = Farm.objects.create(organization=self.other, name="Fora")
        self.user = get_user_model().objects.create_user(email="dairy-reports@example.invalid", password="x", organization=self.org, role="admin", full_name="Gestora")
        self.client.force_authenticate(self.user)
        self.species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        self.cow = self.animal("101")
        CattleAnimalProfile.objects.update_or_create(animal=self.cow, defaults={"is_lactating": True})
        self.pregnant = self.animal("102", reproductive_status="gestante")
        mating = Mating.objects.create(female=self.pregnant, mating_date=self.today - timedelta(days=40), mating_type="ai", status="confirmed", sire_info="Touro Alfa")
        Pregnancy.objects.create(mating=mating, female=self.pregnant, start_date=mating.mating_date, expected_birth_date=self.today + timedelta(days=243))
        self.animal("103", category="Novilha")
        self.animal("T1", gender="M", category="Touro")
        Animal.objects.create(farm=self.farm, species=self.species, identifier="CORTE", gender="F", category="Vaca", cattle_purpose="beef")

    def animal(self, tag, **changes):
        values = dict(farm=self.farm, species=self.species, identifier=tag, gender="F", category="Vaca", reproductive_status="vazia",
                      cattle_purpose="dairy", entry_date=self.today - timedelta(days=500))
        return Animal.objects.create(**{**values, **changes})

    def get(self, tab, **params):
        response = self.client.get(f"{API}{tab}/", {"period": "90", **params})
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def test_every_tab_answers_with_the_dairy_herd_only(self):
        for tab in TABS:
            data = self.get(tab)
            self.assertEqual(data["tab"], tab)
            self.assertEqual(data["header"]["animals"], 4)  # beef cow stays out
        composition = {row["key"]: row["count"] for row in self.get("resumo")["composition"]}
        self.assertEqual((composition["lactating"], composition["heifers"], composition["bulls"]), (1, 1, 1))
        cows = self.get("vacas", filter="pregnant")
        self.assertEqual([row["identifier"] for row in cows["results"]], ["102"])
        self.assertEqual(self.get("vacas", search="103")["count"], 1)

    def test_money_matches_deliveries_and_cost_report(self):
        tank = MilkTank.objects.create(farm=self.farm, name="T1", capacity_liters=1000)
        CattleMilkRecord.objects.create(animal=self.cow, date=self.today, session="morning", liters=Decimal("20"))
        MilkTankMovement.objects.create(tank=tank, kind="production", date=self.today, liters=Decimal("20"), request_key=uuid4(), created_by=self.user)
        MilkTankMovement.objects.create(tank=tank, kind="collection", date=self.today, liters=Decimal("10"), buyer="Laticínio", unit_price=Decimal("2.5"),
                                        amount=Decimal("25.00"), request_key=uuid4(), created_by=self.user)
        HistoricoEvento.objects.create(farm=self.farm, matriz=self.pregnant, tipo_evento="Cobertura", data_evento=self.today - timedelta(days=40),
                                       descricao="IA", metadata={"semen_dose_cost": "7.00", "sire_info": "Touro Alfa", "mating_id": "x"})
        money = self.get("resumo")["money"]
        self.assertEqual((money["revenue"], money["sold_liters"], money["reproduction_cost"]), ("25.00", "10.00", "7.00"))
        self.assertEqual(money["margin"], "18.00")
        tank_tab = self.get("tanque")["tiles"]
        self.assertEqual((tank_tab["tank"], tank_tab["sold"], tank_tab["average_price"]), ("10.00", "10.00", "2.50"))
        milk = self.get("leite")
        self.assertEqual(milk["reconciliation"]["stock"], "10.00")
        self.assertEqual(milk["top"][0]["total"], "20.00")

    def test_monthly_series_includes_current_month_after_short_months(self):
        with patch("apps.livestock.dairy_reports.timezone.localdate", return_value=date(2026, 12, 3)):
            rows = self.get("reproducao")["monthly"]
        self.assertEqual([row["month"] for row in rows], [
            "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
        ])

    def test_other_costs_are_saved_per_farm_and_enter_the_liter_cost(self):
        CattleMilkRecord.objects.create(animal=self.cow, date=self.today, session="morning", liters=Decimal("30"))
        response = self.client.post(f"{API}custo/", {"farm": str(self.farm.pk), "labor": "300", "energy": "0", "veterinary": "0", "maintenance": "0", "other": "0"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(DairyMilkCostSetting.objects.get(organization=self.org, farm=self.farm).labor, Decimal("300"))
        cost = self.get("custo", farm=str(self.farm.pk), period="30")
        other = next(row for row in cost["rows"] if row["key"] == "other")
        self.assertEqual(other["value"], "300.00")  # 300 per month × 30 days
        self.assertEqual(cost["cost_per_liter"], "10.00")
        self.assertEqual(self.get("custo", period="30")["monthly_costs"]["labor"], "0.00")  # "all farms" is a separate setting

    def test_operators_and_foreign_farms_are_refused(self):
        self.assertEqual(self.client.get(f"{API}resumo/", {"farm": str(self.foreign_farm.pk)}).status_code, 404)
        self.assertEqual(self.client.get(f"{API}desconhecida/").status_code, 404)
        self.assertEqual(self.client.post(f"{API}resumo/", {}, format="json").status_code, 405)
        operator = get_user_model().objects.create_user(email="dairy-reports-op@example.invalid", password="x", organization=self.org, role="operator",
                                                        segment_access=["pecuaria-leiteira"])
        self.client.force_authenticate(operator)
        self.assertEqual(self.client.get(f"{API}resumo/").status_code, 403)
