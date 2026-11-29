from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.inventory.models import ItemEstoque, MovimentacaoEstoque
from apps.livestock.models import CattleMilkDailyTotal
from apps.organizations.models import Organization
from apps.reports.weekly_summary import as_text, compute, week_bounds
from apps.tasks.models import Task

User = get_user_model()
TODAY = date(2026, 11, 25)  # Wednesday → last complete week is 16–22 Nov


class WeeklySummaryTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Resumo", slug="resumo-semanal")
        self.farm = Farm.objects.create(organization=self.org, name="Fazenda Norte")
        self.manager = User.objects.create_user(email="gerente-resumo@example.invalid", password="x", role="manager", organization=self.org)
        for day in range(16, 23):
            CattleMilkDailyTotal.objects.create(farm=self.farm, date=date(2026, 11, day), liters=Decimal("110"))
        for day in range(9, 16):
            CattleMilkDailyTotal.objects.create(farm=self.farm, date=date(2026, 11, day), liters=Decimal("100"))
        Task.objects.create(organization=self.org, title="Vacinar bezerros", due_date=TODAY - timedelta(days=3), created_by=self.manager, assigned_to=self.manager)
        Task.objects.create(organization=self.org, title="Concluída", due_date=TODAY - timedelta(days=3), status="done", created_by=self.manager)
        self.item = ItemEstoque.objects.create(organization=self.org, nome="Sal mineral", categoria="racao", unidade_medida="kg", estoque_minimo=Decimal("50"))

    def test_week_compares_production_and_lists_pending_items(self):
        self.assertEqual(week_bounds(TODAY)[:2], (date(2026, 11, 16), date(2026, 11, 22)))
        with patch("django.utils.timezone.localdate", return_value=TODAY):
            summary = compute(self.manager)
        milk = summary["production"][0]
        self.assertEqual((milk["current"], milk["previous"], milk["change_percent"]), ("770", "700", 10.0))
        self.assertEqual(summary["overdue_tasks"]["total"], 1)
        self.assertEqual(summary["overdue_tasks"]["items"][0]["responsible"], self.manager.full_name)
        self.assertEqual(summary["purchases"]["low_stock"][0]["name"], "Sal mineral")
        self.assertIn("Leite: 770 L (+10.0%)", as_text(summary))

    def test_consumption_variation_and_endpoint_access(self):
        movement = MovimentacaoEstoque.objects.create(item=self.item, farm=self.farm, tipo="consumo", quantidade=Decimal("30"))
        MovimentacaoEstoque.objects.filter(pk=movement.pk).update(data_movimentacao=date(2026, 11, 18))
        with patch("django.utils.timezone.localdate", return_value=TODAY):
            summary = compute(self.manager, str(self.farm.pk))
        self.assertEqual(summary["consumption"][0]["current"], "30.00")
        self.assertEqual(summary["farm"]["name"], "Fazenda Norte")
        self.client.force_authenticate(self.manager)
        self.assertEqual(self.client.get("/api/v1/reports/weekly-summary/").status_code, 200)
        operator = User.objects.create_user(email="op-resumo@example.invalid", password="x", role="operator", organization=self.org)
        self.client.force_authenticate(operator)
        self.assertEqual(self.client.get("/api/v1/reports/weekly-summary/").status_code, 403)
        other = Organization.objects.create(name="Outra", slug="outra-resumo")
        stranger = User.objects.create_user(email="ger-outra@example.invalid", password="x", role="manager", organization=other)
        self.client.force_authenticate(stranger)
        self.assertEqual(self.client.get("/api/v1/reports/weekly-summary/", {"farm": str(self.farm.pk)}).status_code, 400)

    def test_other_activities_appear_only_with_data(self):
        with patch("django.utils.timezone.localdate", return_value=TODAY), \
                patch("apps.reports.weekly_summary._harvest", side_effect=[Decimal("1500"), Decimal("1000")]), \
                patch("apps.reports.weekly_summary._piglets", side_effect=[Decimal(0), Decimal(0)]):
            summary = compute(self.manager)
        activities = {row["activity"]: row for row in summary["production"]}
        self.assertEqual(set(activities), {"milk", "crops"})
        self.assertEqual(activities["crops"]["change_percent"], 50.0)
        self.assertIn("Colheita: 1500 kg (+50.0%)", as_text(summary))

    def test_planned_purchase_marks_low_stock_and_closes_on_entry(self):
        url = f"/api/v1/inventory/items/{self.item.pk}/compra-programada/"
        self.client.force_authenticate(self.manager)
        with patch("django.utils.timezone.localdate", return_value=TODAY):
            self.assertEqual(self.client.post(url, {"expected_date": "2026-11-20"}, format="json").status_code, 400)
            self.assertEqual(self.client.post(url, {"expected_date": "2026-11-30", "quantity": "80"}, format="json").status_code, 201)
            self.client.post(url, {"expected_date": "2026-12-02", "quantity": "90"}, format="json")  # updates the open one
            row = compute(self.manager)["purchases"]["low_stock"][0]
        self.assertEqual(row["planned_purchase"], {"expected_date": "2026-12-02", "quantity": "90.00"})
        from apps.inventory.models import CompraProgramada
        self.assertEqual(CompraProgramada.objects.count(), 1)
        MovimentacaoEstoque.objects.create(item=self.item, farm=self.farm, tipo="compra", quantidade=Decimal("90"))
        self.assertEqual(CompraProgramada.objects.get().status, "recebida")
        operator = User.objects.create_user(email="op-compra@example.invalid", password="x", role="operator", organization=self.org)
        self.client.force_authenticate(operator)
        self.assertEqual(self.client.post(url, {"expected_date": "2026-12-02"}, format="json").status_code, 403)
