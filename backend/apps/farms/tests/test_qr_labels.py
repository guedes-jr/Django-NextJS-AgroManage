import uuid
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm, FarmAsset, FieldInspection, QrLabel
from apps.livestock.models import AnimalBatch, MilkTank, Species
from apps.organizations.models import Organization

User = get_user_model()
BASE = "/api/v1/farms/"


class QrLabelTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="QR", slug="qr-labels")
        self.other_org = Organization.objects.create(name="Outra", slug="qr-labels-other")
        self.farm = Farm.objects.create(organization=self.org, name="Fazenda QR")
        self.manager = User.objects.create_user(email="qr-manager@example.invalid", password="x", role="manager", organization=self.org, full_name="Gerente")
        self.operator = User.objects.create_user(email="qr-operator@example.invalid", password="x", role="operator", organization=self.org, full_name="Operador")
        self.outsider = User.objects.create_user(email="qr-outsider@example.invalid", password="x", role="manager", organization=self.other_org, full_name="Fora")
        self.species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        self.tank = MilkTank.objects.create(farm=self.farm, name="Tanque 1", capacity_liters=1000)
        self.asset = FarmAsset.objects.create(farm=self.farm, asset_type=FarmAsset.AssetType.choices[0][0], brand="Marca", model="X1")
        self.batch = AnimalBatch.objects.create(farm=self.farm, species=self.species, name="Lote A", batch_code="A", cattle_purpose="dairy", quantity=3, entry_date=date(2026, 1, 1))
        self.client.force_authenticate(self.manager)

    def issue(self, kind, object_id):
        response = self.client.post(BASE + "qr-labels/", {"kind": kind, "object_id": str(object_id)}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def test_issue_is_unique_per_item_and_svg_encodes_only_the_url(self):
        first = self.issue("tank", self.tank.pk)
        again = self.issue("tank", self.tank.pk)
        self.assertEqual(first["id"], again["id"])
        self.assertTrue(first["url"].endswith("/q/" + QrLabel.objects.get(pk=first["id"]).token))
        svg = self.client.get(BASE + f"qr-labels/{first['id']}/qr.svg")
        self.assertEqual(svg.status_code, 200)
        self.assertEqual(svg["Content-Type"], "image/svg+xml")

    def test_resolve_and_tenant_isolation(self):
        label = self.issue("asset", self.asset.pk)
        token = QrLabel.objects.get(pk=label["id"]).token
        data = self.client.get(BASE + f"qr/{token}/").data
        self.assertEqual((data["kind"], data["farm"]["name"], data["actions"]), ("asset", "Fazenda QR", ["inspection"]))
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(BASE + f"qr/{token}/").status_code, 404)
        self.assertEqual(self.client.get(BASE + "qr/unknown-token/").status_code, 404)
        self.assertEqual(self.client.post(BASE + "qr-labels/", {"kind": "asset", "object_id": str(self.asset.pk)}, format="json").status_code, 400)

    def test_replace_revokes_old_label_and_inactive_item_conflicts(self):
        label = self.issue("tank", self.tank.pk)
        old_token = QrLabel.objects.get(pk=label["id"]).token
        new = self.client.post(BASE + f"qr-labels/{label['id']}/replace/").data
        self.assertNotEqual(new["id"], label["id"])
        self.assertEqual(self.client.get(BASE + f"qr/{old_token}/").status_code, 410)
        self.tank.is_active = False
        self.tank.save(update_fields=["is_active"])
        self.assertEqual(self.client.get(BASE + f"qr/{QrLabel.objects.get(pk=new['id']).token}/").status_code, 409)

    def test_operator_scope_and_read_only(self):
        tank = QrLabel.objects.get(pk=self.issue("tank", self.tank.pk)["id"]).token
        asset = QrLabel.objects.get(pk=self.issue("asset", self.asset.pk)["id"]).token
        batch = QrLabel.objects.get(pk=self.issue("batch", self.batch.pk)["id"]).token
        self.client.force_authenticate(self.operator)
        self.assertEqual(self.client.get(BASE + f"qr/{tank}/").status_code, 403)
        self.operator.allowed_livestock.set([self.species])
        self.assertEqual(self.client.get(BASE + f"qr/{batch}/").status_code, 200)
        self.assertEqual(self.client.get(BASE + f"qr/{asset}/").status_code, 403)
        self.assertEqual(self.client.get(BASE + "qr-labels/").status_code, 403)
        payload = {"kind": "batch", "object_id": str(self.batch.pk), "result": "ok", "request_key": str(uuid.uuid4())}
        self.assertEqual(self.client.post(BASE + "inspections/", payload, format="json").status_code, 201)
        self.operator.operator_read_only = True
        self.operator.save(update_fields=["operator_read_only"])
        payload["request_key"] = str(uuid.uuid4())
        self.assertEqual(self.client.post(BASE + "inspections/", payload, format="json").status_code, 403)

    def test_inspection_validation_and_idempotency(self):
        key = str(uuid.uuid4())
        payload = {"kind": "asset", "object_id": str(self.asset.pk), "result": "failure", "notes": "", "request_key": key}
        self.assertEqual(self.client.post(BASE + "inspections/", payload, format="json").status_code, 400)
        payload["notes"] = "Vazamento de óleo"
        self.assertEqual(self.client.post(BASE + "inspections/", payload, format="json").status_code, 201)
        self.assertEqual(self.client.post(BASE + "inspections/", payload, format="json").status_code, 200)
        self.assertEqual(FieldInspection.objects.count(), 1)
        future = {**payload, "request_key": str(uuid.uuid4()), "date": str(timezone.localdate() + timedelta(days=1))}
        self.assertEqual(self.client.post(BASE + "inspections/", future, format="json").status_code, 400)
        rows = self.client.get(BASE + "inspections/", {"kind": "asset", "object_id": str(self.asset.pk)}).data["results"]
        self.assertEqual(rows[0]["result"], "failure")
