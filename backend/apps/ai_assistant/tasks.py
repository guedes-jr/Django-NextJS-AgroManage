from celery import shared_task

from .models import AIModelSyncRun
from .services.model_catalog import sync_opencode_zen_models, sync_openrouter_models
from .services.providers import AIProviderError


@shared_task(
    bind=True,
    name="apps.ai_assistant.tasks.sync_opencode_zen_models_task",
    autoretry_for=(AIProviderError,),
    retry_backoff=60,
    retry_backoff_max=900,
    retry_jitter=True,
    max_retries=3,
)
def sync_opencode_zen_models_task(self, trigger=AIModelSyncRun.Trigger.SCHEDULED):
    """Refresh the Zen catalog; Celery retries transient provider failures."""
    valid_triggers = {value for value, _ in AIModelSyncRun.Trigger.choices}
    if trigger not in valid_triggers:
        trigger = AIModelSyncRun.Trigger.SCHEDULED
    result = sync_opencode_zen_models(trigger=trigger)
    return {
        "run_id": result.run_id,
        "models_found": result.models_found,
        "free_models_found": result.free_models_found,
        "models_created": result.models_created,
        "models_updated": result.models_updated,
        "models_unavailable": result.models_unavailable,
    }


@shared_task(
    bind=True, name="apps.ai_assistant.tasks.sync_openrouter_models_task",
    autoretry_for=(AIProviderError,), retry_backoff=60, retry_backoff_max=900,
    retry_jitter=True, max_retries=3,
)
def sync_openrouter_models_task(self, trigger=AIModelSyncRun.Trigger.SCHEDULED):
    if trigger not in {value for value, _ in AIModelSyncRun.Trigger.choices}:
        trigger = AIModelSyncRun.Trigger.SCHEDULED
    # Disabled providers must not make scheduled requests or retry indefinitely.
    from .models import AIProviderConfiguration
    if trigger == AIModelSyncRun.Trigger.SCHEDULED and not AIProviderConfiguration.objects.filter(
        provider="openrouter", is_enabled=True
    ).exists():
        return {"status": "disabled"}
    result = sync_openrouter_models(trigger=trigger)
    return {"run_id": result.run_id, "models_found": result.models_found,
            "free_models_found": result.free_models_found, "models_created": result.models_created,
            "models_updated": result.models_updated, "models_unavailable": result.models_unavailable}


@shared_task(name="apps.ai_assistant.tasks.send_ai_operational_alerts")
def send_ai_operational_alerts():
    """Every 15 minutes: e-mail new AI operational alerts to platform administrators."""
    from .services.operations import send_alert_emails

    return send_alert_emails()


@shared_task(name="apps.ai_assistant.tasks.generate_answer", acks_late=True, soft_time_limit=90, time_limit=120)
def generate_answer(message_id):
    """Answers one queued question (``ai`` queue). The result is kept on the user message for polling."""
    from .models import AIMessage
    from .services.agro_context import AgroContextNotFound, build_agro_context
    from .views import answer_question

    message = AIMessage.objects.select_related("conversation__user", "conversation").filter(pk=message_id, status=AIMessage.Status.PENDING).first()
    if message is None:
        return None
    conversation, user = message.conversation, message.conversation.user
    pending = (message.safety_classification or {}).get("pending_context") or {}
    try:
        context = build_agro_context(user=user, context_type=pending.get("type") or None, context_id=pending.get("id") or None)
    except AgroContextNotFound:
        context = None
    code, payload = answer_question(user, conversation, message, context.text if context else "")
    message.refresh_from_db()
    message.safety_classification = {**(message.safety_classification or {}), "result": {
        "http_status": code, "answer_id": payload.get("answer_id"), "detail": payload.get("detail", ""), "blocked": bool(payload.get("blocked")),
    }}
    message.save(update_fields=("safety_classification", "updated_at"))
    return message.status
