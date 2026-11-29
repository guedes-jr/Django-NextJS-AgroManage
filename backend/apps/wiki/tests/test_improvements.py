import io

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework.test import APITestCase

from apps.organizations.models import Organization
from apps.platform_admin.models import PlatformStaffProfile

User = get_user_model()


def png():
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), "green").save(buffer, "PNG")
    return SimpleUploadedFile("tela.png", buffer.getvalue(), content_type="image/png")


class ImprovementRequestTests(APITestCase):
    def setUp(self):
        org = Organization.objects.create(name="Org Melhoria", slug="org-melhoria")
        self.user = User.objects.create_user(email="sugere@example.invalid", password="x", organization=org, role="manager")
        self.other = User.objects.create_user(email="outro@example.invalid", password="x", organization=org, role="admin")
        self.staff = User.objects.create_user(email="produto@platform.local", password="x")
        PlatformStaffProfile.objects.create(user=self.staff, role="platform_admin")

    def test_protocol_flow_attachments_and_privacy(self):
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.post("/api/v1/wiki/improvements/", {"title": "Oi", "description": "curto"}).status_code, 400)
        self.assertEqual(self.client.post("/api/v1/wiki/improvements/", {"title": "Filtro por lote", "description": "Quero filtrar a lista por lote.", "links": "javascript:alert(1)"}).status_code, 400)
        response = self.client.post("/api/v1/wiki/improvements/", {"title": "Filtro por lote", "description": "Quero filtrar a lista por lote.", "links": "https://exemplo.com/a", "images": [png()], "page": "/ajuda"}, format="multipart")
        self.assertEqual(response.status_code, 201, response.content)
        data = response.json()
        self.assertTrue(data["protocol"].startswith("MEL-"))
        self.assertEqual((data["status"], data["links"], len(data["attachments"])), ("analysis", ["https://exemplo.com/a"], 1))
        attachment = data["attachments"][0]["id"]
        self.assertEqual(self.client.get(f"/api/v1/wiki/improvements/attachments/{attachment}/").status_code, 200)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get("/api/v1/wiki/improvements/").json(), [])
        self.assertEqual(self.client.get(f"/api/v1/wiki/improvements/attachments/{attachment}/").status_code, 404)
        self.client.force_authenticate(self.staff)
        url = f"/api/v1/platform/wiki/improvements/{data['id']}/"
        self.assertEqual(self.client.patch(url, {"status": "done"}, format="json").status_code, 400)
        self.client.patch(url, {"status": "development", "note": "Aprovado para o próximo ciclo"}, format="json")
        self.client.patch(url, {"status": "done"}, format="json")
        listing = self.client.get("/api/v1/platform/wiki/improvements/").json()
        self.assertEqual(listing["counts"]["done"], 1)
        self.client.force_authenticate(self.user)
        mine = self.client.get("/api/v1/wiki/improvements/").json()[0]
        self.assertEqual((mine["status"], [item["status"] for item in mine["history"]]), ("done", ["analysis", "development", "done"]))
