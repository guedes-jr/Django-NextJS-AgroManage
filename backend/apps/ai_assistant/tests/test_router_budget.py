from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.test import TestCase, override_settings

from apps.ai_assistant.models import AIModel, AIProviderConfiguration
from apps.ai_assistant.services.health import failure_code
from apps.ai_assistant.services.provider_factory import resolve_credential
from apps.ai_assistant.services.provider_router import AIProviderRouter
from apps.ai_assistant.services.providers import AIProviderError, GeneratedAnswer


class TimeoutCause(Exception):
    pass


class StatusCause(Exception):
    def __init__(self, status_code):
        super().__init__("masked")
        self.status_code = status_code


def failing(cause):
    def generate(**_):
        raise AIProviderError("indisponível") from cause
    return Mock(generate=Mock(side_effect=generate))


ANSWER = GeneratedAnswer(text="Ok", response_id="r", model="m", provider="opencode_zen", input_tokens=1, output_tokens=1, latency_ms=5)
ASK = dict(user=SimpleNamespace(), conversation=SimpleNamespace(), question="Teste", history=[])


class RouterBudgetTests(TestCase):
    def setUp(self):
        self.zen = AIProviderConfiguration.objects.create(provider="opencode_zen", display_name="Zen", base_url="https://opencode.ai/zen/v1",
                                                          is_enabled=True, is_default=True, max_model_attempts=2)
        for index in range(4):
            AIModel.objects.create(provider=self.zen, external_id=f"free-{index}", display_name=f"free-{index}", is_free=True, is_available=True, is_enabled=True, priority=index)

    @patch("apps.ai_assistant.services.provider_factory.create_provider_client")
    def test_attempt_cap_applies_to_every_provider_and_health_follows_answers(self, create_client):
        create_client.side_effect = [failing(StatusCause(429)), failing(StatusCause(429)), Mock(generate=Mock(return_value=ANSWER))]
        with self.assertRaises(AIProviderError) as raised:
            AIProviderRouter().generate(**ASK)
        attempts = raised.exception.attempts
        self.assertEqual([item["model"] for item in attempts], ["free-0", "free-1"])
        self.assertEqual({item["error"] for item in attempts}, {"429"})
        self.zen.refresh_from_db()
        self.assertEqual(self.zen.last_health_status, "degraded")
        self.assertEqual(AIProviderRouter().routing_plan()["max_attempts"], 2)

    @override_settings(AI_TOTAL_TIMEOUT_SECONDS=10, AI_MIN_ATTEMPT_SECONDS=5)
    @patch("apps.ai_assistant.services.provider_router.time.monotonic")
    @patch("apps.ai_assistant.services.provider_factory.create_provider_client")
    def test_time_budget_skips_attempts_and_marks_timeout(self, create_client, monotonic):
        # start=0 → deadline 10; first attempt starts at 0 (timeout 10), fails at 7; the second has 3 s left and is skipped.
        monotonic.side_effect = [0, 0, 0, 7, 7]
        create_client.return_value = failing(TimeoutCause())
        with self.assertRaises(AIProviderError) as raised:
            AIProviderRouter().generate(**ASK)
        attempts = raised.exception.attempts
        self.assertEqual(create_client.call_args.kwargs["timeout"], 10)
        self.assertEqual([(item["status"], item["error"]) for item in attempts], [("provider_error", "timeout"), ("skipped", "budget")])
        self.assertEqual(failure_code(attempts), "timeout")

    @patch("apps.ai_assistant.services.provider_factory.create_provider_client")
    def test_auth_errors_mark_provider_unavailable(self, create_client):
        create_client.return_value = failing(StatusCause(401))
        with self.assertRaises(AIProviderError):
            AIProviderRouter().generate(**ASK)
        self.zen.refresh_from_db()
        self.assertEqual(self.zen.last_health_status, "unavailable")

    @override_settings(OPENCODE_ZEN_API_KEY="env-key")
    def test_panel_credential_wins_over_environment(self):
        self.assertEqual(resolve_credential("opencode_zen"), ("env-key", "environment"))
        self.zen.set_api_key("panel-key")
        self.zen.save()
        self.assertEqual(resolve_credential("opencode_zen"), ("panel-key", "panel"))
