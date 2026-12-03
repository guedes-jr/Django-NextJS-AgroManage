from decimal import Decimal
from uuid import uuid4

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.finance.models import Transaction
from apps.livestock.models import MilkTankMovement
from apps.livestock.tests import test_milk_tanks as tank_tests


class MilkDeliveryTests(APITestCase):
    """Tanque de leite → Lançamento de leite: delivery = collection (sale) + linked discard, atomically."""

    base = tank_tests.MilkTankTests.base
    setUp = tank_tests.MilkTankTests.setUp
    move = tank_tests.MilkTankTests.move
    balance = tank_tests.MilkTankTests.balance
    cancel = tank_tests.MilkTankTests.cancel

    def deliver(self, **changes):
        data = {"tank": str(self.tank.pk), "date": str(self.today), "buyer": "Laticínio Vale Verde", "liters": "300",
                "discarded_liters": "20", "unit_price": "2.35", "request_key": str(uuid4()), **changes}
        return self.client.post(self.base + "milk-tank-movements/deliver/", data, format="json")

    def deliveries(self, **params):
        response = self.client.get(self.base + "milk-tank-movements/deliveries/", params)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def test_delivery_creates_sale_and_linked_discard_and_retry_is_idempotent(self):
        self.assertEqual(self.move().status_code, 201)  # 600 L received
        key = str(uuid4())
        first = self.deliver(request_key=key)
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(self.deliver(request_key=key).status_code, 201)
        sale = MilkTankMovement.objects.get(kind="collection")
        discard = MilkTankMovement.objects.get(kind="discard")
        self.assertEqual((sale.liters, sale.amount, sale.buyer), (Decimal("300"), Decimal("705.00"), "Laticínio Vale Verde"))
        self.assertEqual((discard.liters, discard.delivery_id, discard.reason), (Decimal("20"), sale.pk, "Descarte na entrega"))
        self.assertEqual(self.balance(), 280)
        self.assertEqual(first.data["balance_after"], "280.00")
        self.assertEqual(first.data["discarded_liters"], "20.00")

    def test_delivery_without_stock_rolls_back_both_movements(self):
        self.assertEqual(self.move(liters="100").status_code, 201)
        response = self.deliver(liters="90", discarded_liters="20")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(MilkTankMovement.objects.filter(kind__in=["collection", "discard"]).exists())
        self.assertEqual(self.balance(), 100)

    def test_list_totals_report_and_filters(self):
        self.assertEqual(self.move().status_code, 201)
        self.assertEqual(self.deliver().status_code, 201)
        self.assertEqual(self.deliver(buyer="Cooperativa", liters="100", discarded_liters="0", unit_price="2.50").status_code, 201)
        data = self.deliveries()
        self.assertEqual(data["count"], 2)
        self.assertEqual([row["buyer"] for row in data["results"]], ["Cooperativa", "Laticínio Vale Verde"])
        self.assertEqual([row["balance_after"] for row in data["results"]], ["180.00", "280.00"])
        totals = data["totals"]
        self.assertEqual((totals["count"], totals["sold"], totals["discarded"], totals["value"]), (2, "400.00", "20.00", "955.00"))
        self.assertEqual(totals["average"], "200.00")
        self.assertEqual(Decimal(totals["average_price"]), Decimal("2.3875"))
        self.assertEqual({row["buyer"]: row["discarded"] for row in totals["by_buyer"]}, {"Cooperativa": "0.00", "Laticínio Vale Verde": "20.00"})
        self.assertEqual(data["buyers"], ["Cooperativa", "Laticínio Vale Verde"])
        self.assertEqual(data["last_unit_price"], "2.5000")
        self.assertEqual(self.deliveries(buyer="Cooperativa")["count"], 1)
        self.assertEqual(self.deliveries(start=str(self.today), end=str(self.today))["count"], 2)
        self.assertEqual(self.client.get(self.base + "milk-tank-movements/deliveries/", {"start": "2026-12-02", "end": "2026-12-01"}).status_code, 400)

    def test_cancelling_a_delivery_returns_sale_and_discard_to_the_tank(self):
        self.assertEqual(self.move().status_code, 201)
        delivery = self.deliver().data
        self.assertEqual(self.cancel(delivery).status_code, 200)
        self.assertEqual(MilkTankMovement.objects.filter(cancelled_at__isnull=True).exclude(kind="production").count(), 0)
        self.assertEqual(self.balance(), 600)
        self.assertEqual(self.deliveries()["count"], 0)

    def test_operator_delivers_without_prices_and_never_sees_values(self):
        self.assertEqual(self.move().status_code, 201)
        operator = get_user_model().objects.create_user(email="tank-operator@example.invalid", password="test", organization=self.org, role="operator", full_name="Ordenhador", segment_access=["pecuaria-leiteira"])
        self.client.force_authenticate(operator)
        self.assertEqual(self.deliver().status_code, 403)
        response = self.deliver(unit_price=None)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertNotIn("amount", response.data)
        data = self.deliveries()
        self.assertNotIn("value", data["totals"])
        self.assertNotIn("last_unit_price", data)
        self.assertNotIn("unit_price", data["results"][0])

    def test_deliveries_never_cross_tenants(self):
        self.assertEqual(self.move().status_code, 201)
        self.assertEqual(self.deliver().status_code, 201)
        outsider = get_user_model().objects.create_user(email="tank-outsider@example.invalid", password="test", organization=self.foreign.organization, role="admin")
        self.client.force_authenticate(outsider)
        self.assertEqual(self.deliveries()["count"], 0)
        self.assertEqual(self.deliver().status_code, 400)

    def test_priced_delivery_creates_receivable_and_cancel_cancels_it(self):
        self.assertEqual(self.move().status_code, 201)
        delivery = self.deliver().data
        sale = MilkTankMovement.objects.get(pk=delivery["id"])
        title = Transaction.objects.get(pk=sale.receivable_id)
        self.assertEqual((title.amount, title.status, title.due_date, title.segmento), (Decimal("705.00"), "pending", self.today, "pecuaria-leiteira"))
        self.assertTrue(self.deliveries()["results"][0]["has_receivable"])
        self.assertEqual(self.cancel(delivery).status_code, 200)
        title.refresh_from_db()
        self.assertEqual(title.status, "cancelled")

    def test_backfill_command_creates_missing_titles_only_with_apply(self):
        from io import StringIO
        from django.core.management import call_command
        self.assertEqual(self.move().status_code, 201)
        old = MilkTankMovement.objects.create(tank=self.tank, kind="collection", date=self.today, liters=Decimal("10"), buyer="Antigo",
                                              unit_price=Decimal("2"), amount=Decimal("20.00"), request_key=uuid4(), created_by=self.user)
        out = StringIO(); call_command("milk_delivery_receivables", stdout=out)
        self.assertIn("Seriam criados 1", out.getvalue())
        old.refresh_from_db(); self.assertIsNone(old.receivable_id)
        call_command("milk_delivery_receivables", "--apply", stdout=StringIO())
        old.refresh_from_db(); self.assertEqual(old.receivable.amount, Decimal("20.00"))

