from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.ai_assistant.models import AIConversation, AIMessage, AIProviderConfiguration
from apps.ai_assistant.services import operations
from apps.ai_assistant.services.providers import AIProviderExhaustedError, GeneratedAnswer
from apps.organizations.models import Organization
from apps.platform_admin.models import PlatformStaffProfile

User = get_user_model()


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AIOperationsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.org = Organization.objects.create(name="IA", slug="ia-operations")
        self.user = User.objects.create_user(email="ia-user@example.invalid", password="x", organization=self.org, role="admin")
        self.admin = User.objects.create_user(email="ia-platform@example.invalid", password="x")
        PlatformStaffProfile.objects.create(user=self.admin, role="platform_admin")
        AIProviderConfiguration.objects.create(provider="opencode_zen", display_name="Zen", base_url="https://opencode.ai/zen/v1", is_enabled=True, is_default=True)
        self.assistant = AIConversation.objects.create(organization=self.org, user=self.user)
        self.support = AIConversation.objects.create(organization=self.org, user=self.user, subject=AIConversation.Subject.SUPPORT)

    def question(self, conversation, status, error_code="", attempts=()):
        return AIMessage.objects.create(conversation=conversation, role="user", content="segredo do produtor", status=status, error_code=error_code, provider_attempts=list(attempts))

    def answer(self, conversation, latency):
        return AIMessage.objects.create(conversation=conversation, role="assistant", content="resposta", status="completed", provider="opencode_zen", model="m1", latency_ms=latency,
                                        provider_attempts=[{"provider": "opencode_zen", "model": "m1", "status": "completed"}])

    def test_flows_are_split_and_alerts_cover_failures(self):
        for _ in range(4):
            self.question(self.assistant, "failed", "timeout", [{"provider": "opencode_zen", "model": "m1", "status": "provider_error", "error": "402"}])
        self.question(self.assistant, "completed")
        self.answer(self.assistant, 35000)
        self.question(self.support, "completed")
        self.answer(self.support, 1000)
        state = operations.snapshot()
        assistant, support = state["flows"]
        self.assertEqual(assistant["success"]["hour"], {"total": 5, "completed": 1, "rate": 20.0})
        self.assertEqual(assistant["unanswered"]["timeout"], 4)
        self.assertEqual(support["success"]["hour"]["rate"], 100.0)
        self.assertEqual(state["failures"][0]["codes"], {"402": 4})
        codes = {alert["code"] for alert in state["alerts"]}
        self.assertTrue({"assistant_failure_rate", "assistant_slow", "auth_or_balance", "default_without_credential"} <= codes)
        self.assertNotIn("segredo", str(state))
        self.assertEqual(operations.send_alert_emails(), len(state["alerts"]))
        self.assertEqual(mail.outbox[0].to, ["ia-platform@example.invalid"])
        self.assertEqual(operations.send_alert_emails(), 0)  # same alerts within 2 h are not repeated

    def test_no_answer_in_two_hours_with_questions(self):
        old = self.answer(self.assistant, 100)
        AIMessage.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(hours=3))
        self.question(self.assistant, "failed", "provider_error")
        self.assertIn("assistant_no_answers", {alert["code"] for alert in operations.snapshot()["alerts"]})

    @patch("apps.ai_assistant.services.provider_router.AIProviderRouter.generate")
    def test_test_now_endpoint_runs_without_conversation_or_quota(self, generate):
        generate.return_value = GeneratedAnswer(text="OK", response_id="r", model="m1", provider="opencode_zen", input_tokens=1, output_tokens=1, latency_ms=9,
                                                attempts=({"provider": "opencode_zen", "model": "m1", "status": "completed"},))
        client = APIClient()
        client.force_authenticate(self.admin)
        before = AIMessage.objects.count()
        data = client.post("/api/v1/platform/ai/test/").json()
        self.assertTrue(data["ok"])
        self.assertEqual(AIMessage.objects.count(), before)
        generate.side_effect = AIProviderExhaustedError("x", attempts=[{"provider": "opencode_zen", "model": "m1", "status": "provider_error", "error": "timeout"}])
        self.assertEqual(client.post("/api/v1/platform/ai/test/").json()["reason"], "timeout")
        self.assertEqual(client.get("/api/v1/platform/ai/operations/").status_code, 200)
        client.force_authenticate(self.user)
        self.assertEqual(client.post("/api/v1/platform/ai/test/").status_code, 403)

    def test_openrouter_key_info_is_saved(self):
        import io
        import json

        config = AIProviderConfiguration.objects.create(provider="openrouter", display_name="OpenRouter", base_url="https://openrouter.ai/api/v1")
        config.set_api_key("or-key")
        config.save()

        class Response(io.BytesIO):
            status = 200
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False

        info = operations.refresh_openrouter_key_info(opener=lambda request, timeout: Response(json.dumps({"data": {"usage": 1.5, "limit": 10, "limit_remaining": 8.5}}).encode()))
        self.assertEqual(info["limit_remaining"], 8.5)
        config.refresh_from_db()
        self.assertEqual(config.metadata["key_info"]["limit"], 10)
