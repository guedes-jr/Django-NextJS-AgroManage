from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.billing.models import Invoice, Payment, PendingSegmentAddition, Plan, PlanSegment, PlanTier, Subscription, SubscriptionItem
from apps.billing.recurring import apply_delinquency, apply_gateway_status, issue_cycle_invoice
from apps.billing.services import record_manual_payment, refund_manual_payment
from apps.organizations.models import Organization
from apps.farms.models import Farm
from apps.livestock.models import Animal, Species


class PendingSegmentsTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Pagamento", slug="pending-payment")
        plan, _ = Plan.objects.get_or_create(code="free", defaults={"name": "Free"})
        self.sub, _ = Subscription.objects.get_or_create(organization=self.org, defaults={"plan": plan, "started_at": timezone.now()})
        self.sub.items.all().delete()
        self.sub.status = Subscription.Status.ACTIVE
        self.sub.billing_cycle = Subscription.BillingCycle.MONTHLY
        self.sub.current_period_ends_at = timezone.now() + timedelta(days=20)
        self.sub.save()
        self.swine = self.tier("suinocultura", "39.90")
        self.crops = self.tier("plantacoes", "30.00")
        SubscriptionItem.objects.create(subscription=self.sub, tier=self.swine, segment_code="suinocultura", segment_name="Suínos", segment_subtitle="", tier_label="Faixa", monthly_price=Decimal("39.90"), final_monthly_price=Decimal("19.90"))
        self.user = get_user_model().objects.create_user(email="pending@example.invalid", password="test", organization=self.org, role="admin")
        self.client.force_authenticate(self.user)

    def tier(self, code, price):
        segment, _ = PlanSegment.objects.get_or_create(code=code, defaults={"name": code, "is_active": True, "is_public": True})
        segment.is_active = segment.is_public = True
        segment.save()
        return PlanTier.objects.create(segment=segment, label="Teste pendente", monthly_price=Decimal(price))

    def request_addition(self):
        preview = self.client.post("/api/v1/organizations/me/subscription/change-preview/", {"tier_ids": [str(self.swine.id), str(self.crops.id)], "billing_cycle": "monthly"}, format="json")
        self.assertEqual(preview.status_code, 201, preview.data)
        token = preview.data["quote"]["public_token"]
        result = self.client.post("/api/v1/organizations/me/subscription/change/", {"quote_token": token, "prorated_difference": str(preview.data["prorated_difference"])}, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        return token, result

    def test_access_waits_for_full_payment_and_retries_are_idempotent(self):
        token, result = self.request_addition()
        invoice = Invoice.objects.get(pk=result.data["invoice"]["id"])
        self.assertTrue(result.data["pending_payment"])
        self.assertLess(invoice.total, Decimal("30.00"))
        self.assertFalse(self.sub.items.filter(segment_code="plantacoes", is_active=True).exists())
        self.assertNotIn("plantacoes", self.client.get("/api/v1/auth/me/").data["access"]["segments"])
        again = self.client.post("/api/v1/organizations/me/subscription/change/", {"quote_token": token}, format="json")
        self.assertEqual(again.data["invoice"]["id"], str(invoice.pk))
        self.assertEqual(PendingSegmentAddition.objects.count(), 1)
        record_manual_payment(invoice=invoice, amount=Decimal("0.01"))
        self.assertFalse(self.sub.items.filter(segment_code="plantacoes", is_active=True).exists())
        invoice.refresh_from_db()
        record_manual_payment(invoice=invoice, amount=invoice.total - invoice.amount_paid)
        self.assertTrue(self.sub.items.get(segment_code="plantacoes").is_active)
        self.assertIn("plantacoes", self.client.get("/api/v1/auth/me/").data["access"]["segments"])
        self.assertEqual(PendingSegmentAddition.objects.get(invoice=invoice).status, "applied")

    def test_open_addition_does_not_suspend_existing_subscription(self):
        _, response = self.request_addition()
        invoice = Invoice.objects.get(pk=response.data["invoice"]["id"])
        apply_delinquency(today=timezone.localdate() + timedelta(days=30))
        self.sub.refresh_from_db()
        invoice.refresh_from_db()
        self.assertEqual(self.sub.status, Subscription.Status.ACTIVE)
        self.assertEqual(invoice.status, Invoice.Status.OPEN)

    def test_changed_contract_is_not_overwritten_when_payment_arrives(self):
        _, response = self.request_addition()
        invoice = Invoice.objects.get(pk=response.data["invoice"]["id"])
        self.sub.items.filter(segment_code="suinocultura").update(final_monthly_price=Decimal("10.00"))
        record_manual_payment(invoice=invoice, amount=invoice.total)
        self.assertFalse(self.sub.items.filter(segment_code="plantacoes", is_active=True).exists())
        self.assertEqual(PendingSegmentAddition.objects.get(invoice=invoice).status, "review")

    def test_refund_hides_added_segment_without_erasing_data(self):
        _, response = self.request_addition()
        invoice = Invoice.objects.get(pk=response.data["invoice"]["id"])
        payment = record_manual_payment(invoice=invoice, amount=invoice.total)
        self.assertTrue(self.sub.items.get(segment_code="plantacoes").is_active)
        refund_manual_payment(payment=payment, reason="Estorno solicitado")
        self.assertFalse(self.sub.items.get(segment_code="plantacoes").is_active)
        self.assertEqual(PendingSegmentAddition.objects.get(invoice=invoice).status, "pending")

    def test_poultry_is_not_listed_or_available_for_purchase(self):
        poultry = self.tier("aves", "20.00")
        response = self.client.get("/api/v1/public/plan-segments/")
        self.assertNotIn("aves", [row["code"] for row in response.data])
        preview = self.client.post("/api/v1/organizations/me/subscription/change-preview/", {"tier_ids": [str(self.swine.id), str(poultry.id)], "billing_cycle": "monthly"}, format="json")
        self.assertEqual(preview.status_code, 400)

    def test_preview_uses_negotiated_prices_and_rejects_unconfirmed_amount(self):
        preview = self.client.post("/api/v1/organizations/me/subscription/change-preview/", {"tier_ids": [str(self.swine.id), str(self.crops.id)], "billing_cycle": "monthly"}, format="json")
        self.assertEqual(Decimal(preview.data["current_monthly_total"]), Decimal("19.90"))
        self.assertEqual(Decimal(preview.data["new_monthly_total"]), Decimal("49.90"))
        response = self.client.post("/api/v1/organizations/me/subscription/change/", {"quote_token": preview.data["quote"]["public_token"], "prorated_difference": "0.01"}, format="json")
        self.assertEqual(response.status_code, 409)
        self.assertFalse(PendingSegmentAddition.objects.exists())

    def test_gateway_payment_activates_once_and_updates_next_cycle_invoice(self):
        next_invoice = issue_cycle_invoice(self.sub, today=timezone.localdate() + timedelta(days=15))
        self.assertEqual(next_invoice.total, Decimal("19.90"))
        _, response = self.request_addition()
        invoice = Invoice.objects.get(pk=response.data["invoice"]["id"])
        Payment.objects.create(invoice=invoice, organization=self.org, amount=invoice.total, status=Payment.Status.PENDING, provider="test", external_id="pending-segment-test")
        apply_gateway_status("test", "pending-segment-test", "succeeded")
        apply_gateway_status("test", "pending-segment-test", "succeeded")
        self.assertTrue(self.sub.items.get(segment_code="plantacoes").is_active)
        next_invoice.refresh_from_db()
        self.assertEqual(next_invoice.total, Decimal("49.90"))
        self.assertEqual(self.sub.pending_segment_additions.get(invoice=invoice).status, "applied")

    def test_birds_are_blocked_even_for_an_administrator(self):
        response = self.client.get("/api/v1/livestock/animals/", {"species": "aves"})
        self.assertEqual(response.status_code, 403)
        farm = Farm.objects.create(organization=self.org, name="Sede")
        birds, _ = Species.objects.get_or_create(code="aves", defaults={"name": "Aves"})
        Animal.objects.create(farm=farm, species=birds, identifier="AVE-01", category="Matriz")
        result = self.client.get("/api/v1/livestock/animals/")
        self.assertEqual(result.status_code, 200)
        self.assertNotIn("AVE-01", [row["identifier"] for row in result.data["results"]])
        created = self.client.post("/api/v1/livestock/animals/", {"farm": str(farm.pk), "species": str(birds.pk), "identifier": "AVE-02", "category": "Matriz"}, format="json")
        self.assertEqual(created.status_code, 403)
        self.assertFalse(Animal.objects.filter(identifier="AVE-02").exists())
