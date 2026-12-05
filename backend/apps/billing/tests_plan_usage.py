from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal

from dateutil.relativedelta import relativedelta
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.livestock.models import Animal, Species
from apps.organizations.models import Organization

from .models import Invoice, Plan, PlanSegment, PlanTier, Subscription, SubscriptionItem
from .plan_usage import preview, usage


def exceeded(rows):
    return [row for row in rows if row["exceeded"]]

API = "/api/v1/organizations/me/subscription/plan-usage/"


class PlanUsageTests(APITestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name="Granja", slug="granja-faixa", document="12345678000191", email="g@example.com")
        self.farm = Farm.objects.create(organization=self.org, name="Granja")
        self.admin = get_user_model().objects.create_user(email="adm-faixa@example.invalid", password="x", organization=self.org, role="admin")
        self.operator = get_user_model().objects.create_user(email="op-faixa@example.invalid", password="x", organization=self.org, role="operator")
        plan = Plan.objects.first() or Plan.objects.create(code="segmentado", name="Segmentado")
        self.subscription = Subscription.objects.filter(organization=self.org).first() or Subscription.objects.create(organization=self.org, plan=plan, started_at=timezone.now())
        self.subscription.items.all().delete()
        self.subscription.status = Subscription.Status.ACTIVE
        self.subscription.billing_cycle = Subscription.BillingCycle.MONTHLY
        self.subscription.current_period_ends_at = timezone.now() + timedelta(days=10)
        self.subscription.save()
        self.segment, _ = PlanSegment.objects.update_or_create(code="suinocultura", defaults={"name": "Suinocultura", "metric_label": "matrizes", "is_active": True})
        self.segment.tiers.all().update(is_active=False)
        self.small = self.tier("1 a 10 matrizes", 1, 10, "39.90", 1)
        self.medium = self.tier("11 a 50 matrizes", 11, 50, "59.90", 2)
        self.large = self.tier("Acima de 50 matrizes", 51, None, None, 3)
        SubscriptionItem.objects.create(subscription=self.subscription, tier=self.small, segment_code="suinocultura", segment_name="Suinocultura",
                                        segment_subtitle="", tier_label=self.small.label, monthly_price=Decimal("39.90"), discount_percent=0,
                                        final_monthly_price=Decimal("39.90"))
        self.species, _ = Species.objects.get_or_create(code="suinos", defaults={"name": "Suínos"})

    def tier(self, label, low, high, price, order):
        return PlanTier.objects.update_or_create(segment=self.segment, label=label, defaults={
            "minimum_quantity": low, "maximum_quantity": high, "monthly_price": Decimal(price) if price else None,
            "requires_quote": price is None, "is_active": True, "sort_order": order})[0]

    def sows(self, count, start=0, **changes):
        for index in range(start, start + count):
            Animal.objects.create(**{"farm": self.farm, "species": self.species, "identifier": f"M-{index}", "gender": "F", "category": "Matriz",
                                     "entry_date": self.today - timedelta(days=300), **changes})

    def test_within_the_tier_nothing_is_reported(self):
        self.sows(10)
        self.sows(5, start=10, category="Marrã")  # gilts are not counted as sows
        self.sows(3, start=20, status="sold")
        rows = usage(self.org)
        self.assertEqual((rows[0]["used"], exceeded(rows)), (10, []))

    def test_exceeded_tier_offers_the_tier_that_fits(self):
        self.sows(12)
        self.client.force_authenticate(self.operator)
        response = self.client.get(API)
        self.assertEqual(response.status_code, 200)
        row = response.data["results"][0]
        self.assertEqual((row["used"], row["limit"], row["exceeded"], row["metric_label"]), (12, 10, True, "matrizes"))
        self.assertEqual((row["upgrade"]["available"], row["upgrade"]["tier"], row["upgrade"]["limit"]), (True, str(self.medium.pk), 50))
        self.assertFalse(response.data["can_upgrade"])

    def test_preview_charges_only_the_days_left_in_the_period(self):
        self.sows(12)
        values = preview(self.org, "suinocultura")
        end = timezone.localtime(self.subscription.current_period_ends_at).date()
        days, remaining = (end - (end - relativedelta(months=1))).days, (end - self.today).days
        expected = (Decimal("20.00") * remaining / days).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        self.assertEqual((values["current_monthly_total"], values["new_monthly_total"]), ("39.90", "59.90"))
        self.assertEqual((values["prorated_amount"], values["remaining_days"], values["period_days"]), (str(expected), remaining, days))
        self.assertEqual(values["current_period_total"], str(Decimal("39.90") + expected))
        # The simulation changes nothing.
        self.assertEqual(self.subscription.items.get().tier_id, self.small.pk)

    def test_admin_confirms_and_gets_the_prorated_invoice(self):
        self.sows(12)
        self.client.force_authenticate(self.admin)
        shown = self.client.post(API, {"segment_code": "suinocultura"}, format="json").data
        response = self.client.post(API, {"segment_code": "suinocultura", "tier": shown["tier"], "prorated_amount": shown["prorated_amount"], "confirm": True}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        item = self.subscription.items.get()
        self.assertEqual((item.tier_id, item.final_monthly_price), (self.medium.pk, Decimal("59.90")))
        invoice = Invoice.objects.get(pk=response.data["invoice"]["id"])
        self.assertEqual((invoice.total, invoice.due_date), (Decimal(shown["prorated_amount"]), self.today))
        self.assertEqual(exceeded(self.client.get(API).data["results"]), [])
        # A repeated confirmation finds nothing to upgrade and charges nothing else.
        again = self.client.post(API, {"segment_code": "suinocultura", "tier": shown["tier"], "prorated_amount": shown["prorated_amount"], "confirm": True}, format="json")
        self.assertEqual(again.status_code, 400)
        self.assertEqual(Invoice.objects.filter(subscription=self.subscription).count(), 1)

    def test_stale_values_are_refused_with_the_new_simulation(self):
        self.sows(12)
        self.client.force_authenticate(self.admin)
        response = self.client.post(API, {"segment_code": "suinocultura", "tier": str(self.medium.pk), "prorated_amount": "0.01", "confirm": True}, format="json")
        self.assertEqual(response.status_code, 409)
        self.assertTrue(response.data["stale"])
        self.assertEqual(response.data["preview"]["tier"], str(self.medium.pk))
        self.assertEqual(self.subscription.items.get().tier_id, self.small.pk)

    def test_operator_cannot_change_the_plan(self):
        self.sows(12)
        self.client.force_authenticate(self.operator)
        shown = self.client.post(API, {"segment_code": "suinocultura"}, format="json").data
        response = self.client.post(API, {"segment_code": "suinocultura", "tier": shown["tier"], "prorated_amount": shown["prorated_amount"], "confirm": True}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_next_tier_on_request_is_not_self_service(self):
        self.medium.is_active = False
        self.medium.save()
        self.sows(12)
        row = usage(self.org)[0]
        self.assertFalse(row["upgrade"]["available"])
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.post(API, {"segment_code": "suinocultura"}, format="json").status_code, 400)

    def test_trial_moves_the_tier_without_a_prorated_charge(self):
        self.subscription.status = Subscription.Status.TRIALING
        self.subscription.save()
        self.sows(12)
        values = preview(self.org, "suinocultura")
        self.assertEqual((values["prorated_amount"], values["trialing"]), ("0.00", True))
        self.client.force_authenticate(self.admin)
        response = self.client.post(API, {"segment_code": "suinocultura", "tier": values["tier"], "prorated_amount": "0.00", "confirm": True}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["invoice"])
