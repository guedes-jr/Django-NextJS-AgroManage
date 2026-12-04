import base64
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.organizations.models import Organization

from . import security


class AccountSecurityTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name="Segurança", slug="seguranca-test")
        self.user = get_user_model().objects.create_user(
            email="security@example.invalid", password="test-password-123", organization=self.organization, role="admin"
        )

    def login(self):
        return APIClient().post(reverse("auth_login"), {"email": self.user.email, "password": "test-password-123"}, format="json")

    def client_for(self, tokens):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        return client

    def verify(self, challenge, code):
        return APIClient().post(reverse("auth_verify_login"), {"challenge": challenge, "code": code}, format="json")

    def test_rfc_totp_vector(self):
        secret = base64.b32encode(b"12345678901234567890").decode()
        self.assertEqual(security.totp_code(secret, 59 // 30, digits=8), "94287082")

    def test_revoke_other_sessions_invalidates_access_and_refresh(self):
        current, other = self.login().data, self.login().data
        client = self.client_for(current)
        sessions = client.get(reverse("auth_security")).data["sessions"]
        self.assertEqual(len(sessions), 2)
        self.assertEqual(sum(session["current"] for session in sessions), 1)
        self.assertEqual(client.post(reverse("auth_revoke_other_sessions")).status_code, 204)
        self.assertEqual(client.get(reverse("auth_security")).status_code, 200)
        self.assertEqual(self.client_for(other).get(reverse("auth_me")).status_code, 401)
        self.assertEqual(APIClient().post(reverse("auth_token_refresh"), {"refresh": other["refresh"]}, format="json").status_code, 401)

    def test_enable_requires_valid_code_and_challenge_cannot_issue_tokens_twice(self):
        tokens = self.login().data
        client = self.client_for(tokens)
        setup_url = reverse("auth_authenticator", args=["start"])
        self.assertEqual(client.post(setup_url, {"password": "wrong"}, format="json").status_code, 400)
        setup = client.post(setup_url, {"password": "test-password-123"}, format="json")
        self.assertEqual(setup.status_code, 200)
        step = int(timezone.now().timestamp()) // 30
        code = security.totp_code(setup.data["secret"], step)
        enabled = client.post(reverse("auth_authenticator", args=["enable"]), {"code": code}, format="json")
        self.assertEqual(enabled.status_code, 200)
        self.assertEqual(len(enabled.data["recovery_codes"]), 8)
        challenge = self.login()
        self.assertEqual(challenge.status_code, 202)
        self.assertNotIn("access", challenge.data)
        self.assertEqual(self.verify(challenge.data["challenge"], code).status_code, 400)
        first, second = enabled.data["recovery_codes"][:2]
        self.assertEqual(self.verify(challenge.data["challenge"], first).status_code, 200)
        self.assertEqual(self.verify(challenge.data["challenge"], second).status_code, 400)
        refreshed_challenge = self.login().data["challenge"]
        self.assertEqual(self.verify(refreshed_challenge, first).status_code, 400)
        self.assertEqual(self.verify(refreshed_challenge, second).status_code, 200)

    def test_google_first_factor_returns_same_challenge(self):
        user = self.user
        security.AccountSecurity.objects.create(user=user, secret=security.encrypt_secret(security.generate_secret()))
        with patch("apps.accounts.views.verify_google_credential", return_value={"email": user.email, "name": "Teste"}):
            response = APIClient().post(reverse("auth_google"), {"credential": "fixture"}, format="json")
        self.assertEqual(response.status_code, 202)
        self.assertEqual(set(response.data), {"challenge"})
