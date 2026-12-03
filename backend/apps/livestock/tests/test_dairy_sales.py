from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.finance.models import Transaction
from apps.livestock.models import Animal, AnimalBatch, HistoricoEvento, Species
from apps.organizations.models import Organization

API = "/api/v1/livestock/cattle/dairy-sales/"


class DairySalesTests(APITestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name="Leite", slug="dairy-sales")
        self.farm = Farm.objects.create(organization=self.org, name="Sítio")
        self.user = get_user_model().objects.create_user(email="dairy-sales@example.invalid", password="x", organization=self.org, role="admin", full_name="Gestora")
        self.client.force_authenticate(self.user)
        self.species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        self.batch = AnimalBatch.objects.create(farm=self.farm, species=self.species, batch_code="LOTE-1", category="Vaca", gender="F", quantity=3,
                                                cattle_purpose="dairy", entry_date=self.today - timedelta(days=200))

    def animal(self, tag, **changes):
        values = dict(farm=self.farm, species=self.species, identifier=tag, gender="F", category="Vaca", cattle_purpose="dairy",
                      batch=self.batch, entry_date=self.today - timedelta(days=500), current_weight_kg=Decimal("480"))
        return Animal.objects.create(**{**values, **changes})

    def sell(self, animals, **changes):
        data = {"animals": [str(a.pk) for a in animals], "date": str(self.today), "reason": "low_production", "amount": "1000.00",
                "request_key": str(uuid4()), **changes}
        return self.client.post(API, data, format="json")

    def test_sale_of_several_animals_splits_value_and_lists_history(self):
        cows = [self.animal("V1"), self.animal("V2"), self.animal("V3")]
        response = self.sell(cows, buyer="Laticínio", notes="Lote de descarte")
        self.assertEqual(response.status_code, 201, response.data)
        titles = Transaction.objects.filter(reference__startswith="SALE-ANIMAL-").order_by("amount")
        self.assertEqual([t.amount for t in titles], [Decimal("333.33"), Decimal("333.33"), Decimal("333.34")])
        self.assertTrue(all(t.segmento == "pecuaria-leiteira" for t in titles))
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 0)
        cards = {card["code"]: card for card in self.client.get("/api/v1/reports/dashboard/").data["segments"]["livestock_by_species"]}
        self.assertEqual(cards["pecuaria-leiteira"]["revenue"], 1000.0)
        self.assertEqual(set(Animal.objects.values_list("status", flat=True)), {"sold"})
        page = self.client.get(API).data
        self.assertEqual(page["count"], 3)
        self.assertEqual(page["totals"]["value"], "1000.00")
        self.assertEqual(page["totals"]["animals"], 3)
        self.assertEqual(page["totals"]["month"], "1000.00")
        row = page["results"][0]
        self.assertEqual((row["lot"], row["category"], row["reason"], row["buyer"], row["weight_kg"]), ("LOTE-1", "Vaca", "Baixa produção", "Laticínio", "480.00"))
        self.assertEqual(self.client.get(API, {"search": "V2"}).data["count"], 1)

    def test_same_request_key_does_not_sell_twice(self):
        cow = self.animal("V1")
        key = str(uuid4())
        self.assertEqual(self.sell([cow], request_key=key).status_code, 201)
        replay = self.sell([cow], request_key=key)
        self.assertEqual(replay.status_code, 201, replay.data)
        self.assertTrue(replay.data["replayed"])
        self.assertEqual(Transaction.objects.filter(reference=f"SALE-ANIMAL-{cow.pk}").count(), 1)

    def test_other_reason_and_validation(self):
        cow = self.animal("V1")
        self.assertEqual(self.sell([cow], amount="0").status_code, 400)
        self.assertEqual(self.sell([cow, cow]).status_code, 400)
        self.assertEqual(self.sell([cow], reason="other", reason_other="Mudança de raça").status_code, 201)
        self.assertEqual(self.client.get(API).data["results"][0]["reason"], "Mudança de raça")
        self.assertEqual(self.sell([cow]).status_code, 400)  # already sold

    def test_undo_returns_animal_to_herd_and_cancels_revenue(self):
        cow = self.animal("V1")
        self.sell([cow])
        sale = HistoricoEvento.objects.get(matriz=cow, tipo_evento="Venda de Animais")
        response = self.client.delete(f"{API}{sale.pk}/")
        self.assertEqual(response.status_code, 200, response.data)
        cow.refresh_from_db(); self.batch.refresh_from_db()
        self.assertEqual((cow.status, self.batch.quantity), ("active", 3))
        self.assertEqual(Transaction.objects.get(reference=f"SALE-ANIMAL-{cow.pk}").status, "cancelled")
        cards = {card["code"]: card for card in self.client.get("/api/v1/reports/dashboard/").data["segments"]["livestock_by_species"]}
        self.assertEqual(cards["pecuaria-leiteira"]["revenue"], 0.0)
        self.assertEqual(self.client.get(API).data["count"], 0)
        self.assertEqual(self.sell([cow]).status_code, 201)

    def test_paid_sale_cannot_be_undone(self):
        cow = self.animal("V1")
        self.sell([cow])
        Transaction.objects.filter(reference=f"SALE-ANIMAL-{cow.pk}").update(status="paid")
        sale = HistoricoEvento.objects.get(matriz=cow, tipo_evento="Venda de Animais")
        self.assertEqual(self.client.delete(f"{API}{sale.pk}/").status_code, 400)
        cow.refresh_from_db(); self.assertEqual(cow.status, "sold")

    def test_operator_cannot_sell_or_read_values_and_tenant_is_isolated(self):
        cow = self.animal("V1")
        operator = get_user_model().objects.create_user(email="op-sales@example.invalid", password="x", organization=self.org, role="operator", full_name="Op")
        self.client.force_authenticate(operator)
        self.assertEqual(self.sell([cow]).status_code, 403)
        self.assertEqual(self.client.get(API).status_code, 403)
        other = Organization.objects.create(name="Outra", slug="dairy-sales-other")
        stranger = get_user_model().objects.create_user(email="other-sales@example.invalid", password="x", organization=other, role="admin", full_name="Outra")
        self.client.force_authenticate(stranger)
        self.assertEqual(self.sell([cow]).status_code, 400)
