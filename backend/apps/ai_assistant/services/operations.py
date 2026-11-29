"""Operational state of the AI assistant for /platform/ai (plan section 14.3).

Answers, in the first fold: is the assistant working now, why not (when it fails) and what to do.
Every number is split by flow: the rural assistant and the support chat share one router.
Conversation content never leaves this module; only statuses, codes, providers, models and times.
"""
from collections import Counter, defaultdict
from datetime import timedelta
from types import SimpleNamespace

from django.conf import settings
from django.db.models import Count, Q
from django.utils import timezone

from ..models import AIConversation, AIFeedback, AIMessage, AIProviderConfiguration, SupportConfiguration

FLOWS = ("assistant", "support")
REASONS = ("not_configured", "provider_error", "timeout", "internal_error", "blocked")
TEST_QUESTION = "Responda apenas com a palavra OK."
LATENCY_SAMPLE = 5000


def _flow(queryset, flow):
    support = Q(conversation__subject=AIConversation.Subject.SUPPORT)
    return queryset.filter(support) if flow == "support" else queryset.exclude(support)


def _percentile(values, fraction):
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(round(fraction * (len(ordered) - 1))))]


def _success_rate(questions, since):
    rows = questions.filter(created_at__gte=since).aggregate(
        done=Count("id", filter=Q(status=AIMessage.Status.COMPLETED)),
        failed=Count("id", filter=Q(status__in=[AIMessage.Status.FAILED, AIMessage.Status.BLOCKED])),
    )
    total = rows["done"] + rows["failed"]
    return {"total": total, "completed": rows["done"], "rate": round(rows["done"] / total * 100, 1) if total else None}


def flow_state(flow, now=None):
    now = now or timezone.now()
    questions = _flow(AIMessage.objects.filter(role=AIMessage.Role.USER), flow)
    answers = _flow(AIMessage.objects.filter(role=AIMessage.Role.ASSISTANT, status=AIMessage.Status.COMPLETED), flow)
    last = answers.order_by("-created_at").values("created_at", "provider", "model").first()
    latencies = list(answers.filter(created_at__gte=now - timedelta(hours=24), latency_ms__isnull=False)
                     .order_by("-created_at").values_list("latency_ms", flat=True)[:LATENCY_SAMPLE])
    week = questions.filter(created_at__gte=now - timedelta(days=7))
    reasons = Counter(week.filter(status=AIMessage.Status.FAILED).values_list("error_code", flat=True))
    unanswered = {reason: reasons.get(reason, 0) for reason in REASONS if reason != "blocked"}
    other = sum(count for code, count in reasons.items() if code not in unanswered)
    if other:
        unanswered["other"] = other
    unanswered["blocked"] = week.filter(status=AIMessage.Status.BLOCKED).count()
    return {
        "flow": flow,
        "last_answer": {"at": last["created_at"].isoformat(), "provider": last["provider"], "model": last["model"]} if last else None,
        "success": {"hour": _success_rate(questions, now - timedelta(hours=1)), "day": _success_rate(questions, now - timedelta(hours=24)),
                    "week": _success_rate(questions, now - timedelta(days=7))},
        "latency_ms": {"p50": _percentile(latencies, 0.5), "p95": _percentile(latencies, 0.95), "sample": len(latencies)},
        "unanswered": unanswered,
        "questions_last_2h": questions.filter(created_at__gte=now - timedelta(hours=2)).count(),
        "pending": questions.filter(status=AIMessage.Status.PENDING, created_at__lt=now - timedelta(minutes=5)).count(),
    }


def provider_failures(now=None, days=7):
    """Attempts with error per provider and model, codes (401, 402, 403, 429, timeout) and the last error."""
    now = now or timezone.now()
    rows = defaultdict(lambda: {"attempts": 0, "errors": 0, "codes": Counter(), "last_error": None})
    messages = AIMessage.objects.filter(created_at__gte=now - timedelta(days=days)).exclude(provider_attempts=[]).order_by("created_at")
    for created_at, attempts in messages.values_list("created_at", "provider_attempts").iterator():
        for attempt in attempts or []:
            if attempt.get("status") not in ("completed", "provider_error"):
                continue
            row = rows[(attempt.get("provider") or "?", attempt.get("model") or "?")]
            row["attempts"] += 1
            if attempt["status"] == "provider_error":
                code = attempt.get("error") or "error"
                row["errors"] += 1
                row["codes"][code] += 1
                # Only the short code: provider messages may echo the request and stay out of the panel.
                row["last_error"] = {"at": created_at.isoformat(), "code": code}
    result = [{"provider": provider, "model": model, "attempts": row["attempts"], "errors": row["errors"],
               "error_rate": round(row["errors"] / row["attempts"] * 100, 1) if row["attempts"] else 0,
               "codes": dict(row["codes"]), "last_error": row["last_error"]}
              for (provider, model), row in rows.items()]
    return sorted(result, key=lambda item: (-item["errors"], item["provider"], item["model"]))


def providers_state():
    from .provider_factory import resolve_credential

    rows = []
    for configuration in AIProviderConfiguration.objects.order_by("-is_default", "display_name"):
        _, source = resolve_credential(configuration.provider, configuration)
        rows.append({
            "provider": configuration.provider, "name": configuration.display_name, "is_default": configuration.is_default,
            "is_enabled": configuration.is_enabled, "credential_source": source,
            "health": configuration.last_health_status, "health_message": configuration.last_health_message,
            "health_checked_at": configuration.last_health_check_at.isoformat() if configuration.last_health_check_at else None,
            # Only OpenAI exposes a moderation endpoint; Zen and OpenRouter rely on the local risk layer.
            "moderation": "provider" if configuration.provider == "openai" else "local_only",
            "key_info": (configuration.metadata or {}).get("key_info"),
        })
    return rows


def model_quality(now=None, days=30):
    now = now or timezone.now()
    rows = (AIFeedback.objects.filter(created_at__gte=now - timedelta(days=days)).values("message__provider", "message__model")
            .annotate(total=Count("id"), helpful=Count("id", filter=Q(helpful=True))).order_by("-total"))
    return [{"provider": row["message__provider"] or "?", "model": row["message__model"] or "?", "total": row["total"],
             "helpful_rate": round(row["helpful"] / row["total"] * 100, 1) if row["total"] else None} for row in rows]


def operational_alerts(flows, providers, now=None):
    """Alerts of the answers themselves (the catalog alerts stay in observability.py)."""
    now = now or timezone.now()
    alerts = []
    for state in flows:
        label = "Suporte" if state["flow"] == "support" else "Assistente Rural"
        last = state["last_answer"]
        if state["questions_last_2h"] and (not last or last["at"] < (now - timedelta(hours=2)).isoformat()):
            alerts.append({"code": f"{state['flow']}_no_answers", "severity": "critical",
                           "message": f"{label}: nenhuma resposta concluída nas últimas 2 horas, com perguntas recebidas."})
        hour = state["success"]["hour"]
        if hour["total"] >= 5 and hour["rate"] is not None and hour["rate"] < 80:
            alerts.append({"code": f"{state['flow']}_failure_rate", "severity": "critical",
                           "message": f"{label}: {100 - hour['rate']:.0f}% de falhas na última hora."})
        p95 = state["latency_ms"]["p95"]
        if p95 and p95 > 30000:
            alerts.append({"code": f"{state['flow']}_slow", "severity": "warning", "message": f"{label}: p95 de {p95 / 1000:.0f} s nas últimas 24 h."})
        if state["pending"]:
            alerts.append({"code": f"{state['flow']}_stuck", "severity": "warning",
                           "message": f"{label}: {state['pending']} pergunta(s) presas em processamento há mais de 5 minutos."})
    recent = provider_failures(now, days=1)
    refused = sorted({f"{row['provider']} ({code})" for row in recent for code in row["codes"] if code in ("401", "402")})
    if refused:
        alerts.append({"code": "auth_or_balance", "severity": "critical",
                       "message": f"Respostas recusadas por chave ou saldo nas últimas 24 h: {', '.join(refused)}."})
    default = next((row for row in providers if row["is_default"] and row["is_enabled"]), None)
    if default and not default["credential_source"]:
        alerts.append({"code": "default_without_credential", "severity": "critical",
                       "message": f"O provedor padrão {default['name']} está sem credencial no painel e no ambiente."})
    return alerts


def snapshot(now=None):
    from .provider_router import AIProviderRouter

    now = now or timezone.now()
    flows = [flow_state(flow, now) for flow in FLOWS]
    providers = providers_state()
    support = SupportConfiguration.objects.filter(key="global").first()
    return {
        "flows": flows,
        "providers": providers,
        "routing_plan": AIProviderRouter().routing_plan(),
        "failures": provider_failures(now),
        "quality": model_quality(now),
        "support": {"ai_enabled": support.ai_enabled if support else True, "daily_question_limit": support.daily_question_limit if support else 20},
        "alerts": operational_alerts(flows, providers, now),
    }


def refresh_openrouter_key_info(opener=None):
    """Balance and limit of the OpenRouter key (GET /key), saved for the panel; None when unavailable."""
    from apps.integrations.http import request_json
    from apps.integrations.results import IntegrationError

    from .provider_factory import resolve_credential

    configuration = AIProviderConfiguration.objects.filter(provider="openrouter").first()
    key, _ = resolve_credential("openrouter", configuration)
    if not configuration or not key:
        return None
    try:
        kwargs = {"opener": opener} if opener else {}
        _, body = request_json("GET", f"{settings.OPENROUTER_BASE_URL.rstrip('/')}/key", headers={"Authorization": f"Bearer {key}"}, timeout=10, **kwargs)
    except IntegrationError:
        return None
    data = body.get("data") if isinstance(body, dict) else None
    if not isinstance(data, dict):
        return None
    info = {key_name: data.get(key_name) for key_name in ("usage", "limit", "limit_remaining", "is_free_tier") if key_name in data}
    info["checked_at"] = timezone.now().isoformat()
    configuration.metadata = {**(configuration.metadata or {}), "key_info": info}
    configuration.save(update_fields=["metadata", "updated_at"])
    return info


def test_now():
    """Fixed question through the router: no conversation, no quota. Updates provider health (router)."""
    from .provider_router import AIProviderRouter
    from .providers import AIConfigurationError, AIProviderError

    refresh_openrouter_key_info()
    router = AIProviderRouter()
    user = SimpleNamespace(organization=None, id=None, organization_id=None)
    conversation = SimpleNamespace(subject="general", openai_previous_response_id="")
    try:
        answer = router.generate(user=user, conversation=conversation, question=TEST_QUESTION, history=[])
        return {"ok": True, "provider": answer.provider, "model": answer.model, "latency_ms": answer.latency_ms, "attempts": list(answer.attempts)}
    except AIConfigurationError as exc:
        return {"ok": False, "reason": "not_configured", "detail": str(exc), "attempts": []}
    except AIProviderError as exc:
        from .health import failure_code

        attempts = list(getattr(exc, "attempts", ()))
        return {"ok": False, "reason": failure_code(attempts), "detail": str(exc), "attempts": attempts}


def send_alert_emails(now=None):
    """E-mail to platform administrators for new operational alerts (same alert repeats at most every 2 h)."""
    from django.core.cache import cache
    from django.core.mail import send_mail

    state = snapshot(now)
    fresh = [alert for alert in state["alerts"] if cache.add(f"ai-alert:{alert['code']}", 1, timeout=2 * 3600)]
    if not fresh:
        return 0
    from apps.platform_admin.models import PlatformStaffProfile

    recipients = sorted(set(PlatformStaffProfile.objects.filter(is_active=True, user__is_active=True, role__in=("platform_owner", "platform_admin"))
                            .exclude(user__email="").values_list("user__email", flat=True)))
    if not recipients:
        return 0
    body = "\n".join(f"- [{alert['severity']}] {alert['message']}" for alert in fresh)
    send_mail(subject="Alerta do Assistente IA — Fazenda Mais", message=f"{body}\n\nPainel: {settings.FRONTEND_URL.rstrip('/')}/platform/ai",
              from_email=settings.DEFAULT_FROM_EMAIL, recipient_list=recipients, fail_silently=True)
    return len(fresh)
