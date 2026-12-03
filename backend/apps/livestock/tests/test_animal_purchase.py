from decimal import Decimal

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.finance.models import Transaction
from apps.livestock.models import Animal, Species
from apps.organizations.models import Organization

API = "/api/v1/livestock/cattle/animals/"
DASHBOARD = "/api/v1/reports/dashboard/"


class AnimalPurchaseTests(APITestCase):
    """Cadastro › "De onde veio?": a purchased animal with "Valor pago" opens one payable."""

    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name="Compra", slug="animal-purchase")
        self.farm = Farm.objects.create(organization=self.org, name="Sítio")
        Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        user = get_user_model()
        self.admin = user.objects.create_user(email="purchase-admin@example.invalid", password="x", organization=self.org, role="admin")
        self.operator = user.objects.create_user(email="purchase-operator@example.invalid", password="x", organization=self.org, role="operator")
        self.client.force_authenticate(self.admin)

    def create(self, **changes):
        data = {"farm_id": str(self.farm.pk), "identifier": "V1", "gender": "F", "category": "Vaca", "cattle_purpose": "dairy",
                "entry_date": str(self.today), "origin": "purchased", "purchase_value": "6000.00", "supplier": "Fazenda Boa Vista", **changes}
        return self.client.post(API, data, format="json")

    def titles(self):
        return Transaction.objects.filter(organization=self.org, reference__startswith="PURCHASE-ANIMAL-")

    def dairy_cost(self):
        cards = {card["code"]: card for card in self.client.get(DASHBOARD).data["segments"]["livestock_by_species"]}
        return cards["pecuaria-leiteira"]["cost"]

    def test_purchase_opens_a_pending_payable_in_the_dairy_segment(self):
        response = self.create()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data["origin"], response.data["purchase_value"], response.data["supplier"]), ("purchased", "6000.00", "Fazenda Boa Vista"))
        title = self.titles().get()
        self.assertEqual(title.reference, f"PURCHASE-ANIMAL-{response.data['id']}")
        self.assertEqual((title.status, title.amount, title.segmento, title.category.name, title.category.category_type),
                         ("pending", Decimal("6000.00"), "pecuaria-leiteira", "Compra de Animais", "expense"))
        self.assertEqual(title.due_date, self.today)
        self.assertIn("Fazenda Boa Vista", title.description)
        self.assertEqual(self.dairy_cost(), 6000.0)

    def test_edits_follow_the_registration_and_born_animals_have_no_title(self):
        animal = self.create().data["id"]
        self.assertEqual(self.client.patch(f"{API}{animal}/", {"purchase_value": "6500.00", "supplier": "Leilão"}, format="json").status_code, 200)
        title = self.titles().get()
        self.assertEqual(title.amount, Decimal("6500.00"))
        self.assertIn("Leilão", title.description)
        response = self.client.patch(f"{API}{animal}/", {"origin": "born"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data["purchase_value"], response.data["supplier"]), (None, ""))
        self.assertEqual(self.titles().get().status, "cancelled")
        self.assertEqual(self.dairy_cost(), 0.0)
        self.client.patch(f"{API}{animal}/", {"origin": "purchased", "purchase_value": "6100.00"}, format="json")
        self.assertEqual(list(self.titles().exclude(status="cancelled").values_list("amount", flat=True)), [Decimal("6100.00")])
        born = self.create(identifier="V2", origin="born", purchase_value=None, supplier="")
        self.assertEqual(born.status_code, 201, born.data)
        self.assertEqual(self.create(identifier="V3", origin="born").status_code, 400)
        self.assertEqual(self.titles().exclude(status="cancelled").count(), 1)

    def test_paid_purchase_is_not_rewritten_and_delete_cancels_only_unpaid(self):
        paid = self.create(entry_date=str(self.today)).data["id"]
        self.titles().update(status="paid", payment_date=self.today)
        self.assertEqual(self.client.patch(f"{API}{paid}/", {"purchase_value": "1.00"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(f"{API}{paid}/", {"origin": "born"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(f"{API}{paid}/", {"supplier": "Outro"}, format="json").status_code, 200)
        title = self.titles().get(reference=f"PURCHASE-ANIMAL-{paid}")
        self.assertEqual(self.client.delete(f"/api/v1/finance/transactions/{title.pk}/").status_code, 400)
        # Animals with purpose history leave the herd by sale/death: the delete is refused and nothing changes.
        self.assertEqual(self.client.delete(f"{API}{paid}/").status_code, 400)
        unclassified = self.create(identifier="V2", cattle_purpose="unknown").data["id"]
        self.assertEqual(self.titles().get(reference=f"PURCHASE-ANIMAL-{unclassified}").segmento, "")
        self.assertEqual(self.client.delete(f"{API}{unclassified}/").status_code, 204)
        self.assertEqual(self.titles().get(reference=f"PURCHASE-ANIMAL-{unclassified}").status, "cancelled")
        self.assertEqual(self.titles().get(reference=f"PURCHASE-ANIMAL-{paid}").status, "paid")

    def test_operators_neither_see_nor_set_values(self):
        animal = self.create().data["id"]
        self.operator.allowed_livestock.add(Species.objects.get(code="bovinos"))
        self.client.force_authenticate(self.operator)
        row = self.client.get(f"{API}{animal}/").data
        self.assertEqual((row["origin"], row["supplier"]), ("purchased", ""))
        self.assertNotIn("purchase_value", row)
        self.assertEqual(self.client.patch(f"{API}{animal}/", {"purchase_value": "1.00"}, format="json").status_code, 403)
        # An operator's own purchased animal: no value, no supplier, no payable.
        self.assertEqual(self.create(identifier="V9", purchase_value="10.00").status_code, 403)
        own = self.client.post(API, {"farm_id": str(self.farm.pk), "identifier": "V10", "gender": "F", "category": "Vaca", "cattle_purpose": "dairy",
                                     "entry_date": str(self.today), "origin": "purchased"}, format="json")
        self.assertEqual(own.status_code, 201, own.data)
        self.assertEqual(self.client.patch(f"{API}{own.data['id']}/", {"supplier": "Outro"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(f"{API}{own.data['id']}/", {"origin": "born"}, format="json").status_code, 200)
        self.assertEqual(self.titles().get().amount, Decimal("6000.00"))
        self.assertEqual(Animal.objects.get(pk=animal).cattle_profile.supplier, "Fazenda Boa Vista")
