import json
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase

from apps.ai_assistant.models import AIConversation, AIMessage, AIProviderConfiguration
from apps.organizations.models import Organization


class AIDiagnosisCommandTests(TestCase):
    def test_report_groups_without_content(self):
        org = Organization.objects.create(name="Diag", slug="diag")
        user = get_user_model().objects.create_user(email="diag@example.invalid", password="x", organization=org)
        AIProviderConfiguration.objects.create(provider="opencode_zen", display_name="Zen", base_url="https://opencode.ai/zen/v1", is_enabled=True, is_default=True)
        conversation = AIConversation.objects.create(organization=org, user=user)
        AIMessage.objects.create(conversation=conversation, role="user", content="pergunta secreta", status="failed", error_code="timeout",
                                 provider_attempts=[{"provider": "opencode_zen", "model": "m", "status": "provider_error", "error": "timeout"}])
        AIMessage.objects.create(conversation=conversation, role="assistant", content="resposta secreta", status="completed", provider="opencode_zen", model="m", latency_ms=1500)
        out = StringIO()
        call_command("ai_diagnosis", "--json", stdout=out)
        report = json.loads(out.getvalue())
        self.assertEqual(report["flows"]["assistant"]["failures_by_code"], {"timeout": 1})
        self.assertEqual(report["flows"]["assistant"]["answers_by_model"][0]["p50_ms"], 1500)
        self.assertNotIn("secreta", out.getvalue())
        text = StringIO()
        call_command("ai_diagnosis", stdout=text)
        self.assertIn("Assistente Rural", text.getvalue())
