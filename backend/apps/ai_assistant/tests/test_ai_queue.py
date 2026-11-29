from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.ai_assistant.models import AIConversation, AIMessage
from apps.ai_assistant.services.providers import AIProviderExhaustedError, GeneratedAnswer
from apps.organizations.models import Organization

User = get_user_model()


class AIQueueTests(APITestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name="Fila IA", slug="fila-ia")
        self.user = User.objects.create_user(email="fila-ia@example.invalid", password="x", organization=self.organization)
        self.client.force_authenticate(self.user)
        self.conversation = AIConversation.objects.create(organization=self.organization, user=self.user, title="Nova conversa")

    def ask(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(reverse("ai-conversation-ask", args=(self.conversation.id,)), {"question": "Como avaliar a irrigação?", "async": True}, format="json")
        self.assertEqual(response.status_code, status.HTTP_202_ACCEPTED)
        self.assertTrue(response.data["pending"])
        return response.data["message"]["id"]

    def poll(self, message_id):
        return self.client.get(f"/api/v1/ai/conversations/{self.conversation.id}/messages/{message_id}/").json()

    @patch("apps.ai_assistant.views.get_ai_provider")
    def test_queued_question_is_answered_by_the_task_and_polled(self, provider):
        provider.return_value.moderate.return_value = {"flagged": False, "categories": {}}
        provider.return_value.generate.return_value = GeneratedAnswer(text="Verifique o solo.", response_id="", model="m", input_tokens=5, output_tokens=3, latency_ms=10)
        state = self.poll(self.ask())
        self.assertEqual(state["status"], "completed")
        self.assertEqual(state["message"]["content"], "Verifique o solo.")
        self.assertEqual(state["quota"]["used"], 1)

    @patch("apps.ai_assistant.views.get_ai_provider")
    def test_queued_failure_releases_quota_and_reports_reason(self, provider):
        provider.return_value.moderate.return_value = {"flagged": False, "categories": {}}
        provider.return_value.generate.side_effect = AIProviderExhaustedError("demorou", attempts=[{"provider": "p", "model": "m", "status": "provider_error", "error": "timeout"}])
        state = self.poll(self.ask())
        self.assertEqual((state["status"], state["error_code"], state["message"]), ("failed", "timeout", None))
        self.assertEqual(state["quota"]["used"], 0)
        self.assertEqual(AIMessage.objects.filter(conversation=self.conversation, role="assistant").count(), 0)

    def test_other_user_cannot_poll(self):
        message = AIMessage.objects.create(conversation=self.conversation, role="user", content="x", status="pending")
        other = User.objects.create_user(email="fila-outro@example.invalid", password="x", organization=self.organization)
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(f"/api/v1/ai/conversations/{self.conversation.id}/messages/{message.id}/").status_code, 404)
