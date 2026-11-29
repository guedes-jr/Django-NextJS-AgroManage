"""Production diagnosis of the AI assistant (plan section 14.1) in one run, without conversation content.

    python manage.py ai_diagnosis --days 30 [--json]

Reports per flow (rural assistant, support): questions by status and error code, answers by provider and
model with latency p50/p95, attempt outcomes from ``provider_attempts``, configuration in use (default
provider, credential source, primary model), last catalog syncs and the effective routing plan. Nginx and
Gunicorn logs stay on the server: the command prints the grep lines to run there.
"""
import json
from collections import Counter, defaultdict
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.ai_assistant.models import AIConversation, AIMessage, AIModel, AIModelSyncRun, AIProviderConfiguration
from apps.ai_assistant.services.operations import _percentile

LOG_HINTS = (
    "grep -E '\" (504|499) ' /var/log/nginx/access.log | grep -E '/api/v1/(ai|support/conversations)/' | tail -50",
    "journalctl -u agromanage-backend --since '30 days ago' | grep -c 'WORKER TIMEOUT'",
    "journalctl -u agromanage-backend --since '30 days ago' | grep 'Falha inesperada ao processar pergunta do Assistente IA' | tail -20",
    "journalctl -u agromanage-celery-beat --since '14 days ago' | grep sync_opencode_zen_models",
)


class Command(BaseCommand):
    help = "Diagnóstico do Assistente IA em produção (sem conteúdo das conversas)."

    def add_arguments(self, parser):
        parser.add_argument("--days", type=int, default=30)
        parser.add_argument("--json", action="store_true")

    def handle(self, *args, **options):
        report = self.build(options["days"])
        if options["json"]:
            self.stdout.write(json.dumps(report, ensure_ascii=False, indent=2, default=str))
            return
        self.render(report)

    def build(self, days):
        from apps.ai_assistant.services.provider_factory import resolve_credential
        from apps.ai_assistant.services.provider_router import AIProviderRouter

        since = timezone.now() - timedelta(days=days)
        flows = {}
        for flow in ("assistant", "support"):
            base = AIMessage.objects.filter(created_at__gte=since)
            base = base.filter(conversation__subject=AIConversation.Subject.SUPPORT) if flow == "support" else base.exclude(conversation__subject=AIConversation.Subject.SUPPORT)
            questions = base.filter(role=AIMessage.Role.USER)
            answers = base.filter(role=AIMessage.Role.ASSISTANT)
            by_model = defaultdict(list)
            for provider, model, latency in answers.filter(status=AIMessage.Status.COMPLETED).values_list("provider", "model", "latency_ms").iterator():
                by_model[(provider or "?", model or "?")].append(latency or 0)
            attempts = Counter()
            for rows in base.exclude(provider_attempts=[]).values_list("provider_attempts", flat=True).iterator():
                for row in rows or []:
                    attempts[(row.get("provider") or "?", row.get("status") or "?", row.get("error") or "")] += 1
            flows[flow] = {
                "questions_by_status": dict(Counter(questions.values_list("status", flat=True))),
                "failures_by_code": dict(Counter(questions.filter(status=AIMessage.Status.FAILED).values_list("error_code", flat=True))),
                "answers_by_model": [{"provider": p, "model": m, "answers": len(v), "p50_ms": _percentile(v, 0.5), "p95_ms": _percentile(v, 0.95)} for (p, m), v in sorted(by_model.items(), key=lambda item: -len(item[1]))],
                "attempts": [{"provider": p, "status": s, "error": e, "count": c} for (p, s, e), c in attempts.most_common()],
            }
        default = AIProviderConfiguration.objects.filter(is_default=True, is_enabled=True).first()
        providers = [{"provider": row.provider, "enabled": row.is_enabled, "default": row.is_default, "credential_source": resolve_credential(row.provider, row)[1],
                      "health": row.last_health_status, "health_message": row.last_health_message} for row in AIProviderConfiguration.objects.order_by("provider")]
        primary = AIModel.objects.filter(is_primary=True, is_enabled=True, is_available=True, provider__is_enabled=True).values_list("provider__provider", "external_id")
        syncs = [{"provider": row.provider.provider, "status": row.status, "trigger": row.trigger, "started_at": row.started_at, "error": row.error_class}
                 for row in AIModelSyncRun.objects.select_related("provider").order_by("-started_at")[:6]]
        return {
            "period_days": days, "settings": {"AI_DEFAULT_PROVIDER": settings.AI_DEFAULT_PROVIDER, "AI_QUEUE_ENABLED": getattr(settings, "AI_QUEUE_ENABLED", False),
                                               "AI_TOTAL_TIMEOUT_SECONDS": settings.AI_TOTAL_TIMEOUT_SECONDS},
            "default_provider": default.provider if default else None, "providers": providers, "primary_models": [f"{p}:{m}" for p, m in primary],
            "routing_plan": AIProviderRouter().routing_plan(), "recent_syncs": syncs, "flows": flows, "server_log_commands": LOG_HINTS,
        }

    def render(self, report):
        out = self.stdout.write
        out(f"Período: últimos {report['period_days']} dias · provedor padrão: {report['default_provider'] or '—'} · fila IA: {report['settings']['AI_QUEUE_ENABLED']}")
        for row in report["providers"]:
            out(f"  {row['provider']}: {'ativo' if row['enabled'] else 'inativo'}{' (padrão)' if row['default'] else ''} · credencial: {row['credential_source'] or 'AUSENTE'} · saúde: {row['health']} {row['health_message']}")
        out(f"Modelos principais: {', '.join(report['primary_models']) or 'nenhum'}")
        plan = report["routing_plan"]
        out(f"Roteamento: {plan['max_attempts']} tentativa(s) em {plan['total_timeout_seconds']} s → " + ", ".join(f"{c['provider']}:{c['model']}" for c in plan["candidates"]))
        for row in report["recent_syncs"]:
            out(f"  sync {row['provider']} {row['status']} ({row['trigger']}) {row['started_at']:%d/%m %H:%M} {row['error']}")
        for flow, data in report["flows"].items():
            out(self.style.MIGRATE_HEADING(f"\n{'Suporte' if flow == 'support' else 'Assistente Rural'}"))
            out(f"  Perguntas por situação: {data['questions_by_status']}")
            out(f"  Falhas por motivo: {data['failures_by_code']}")
            for row in data["answers_by_model"][:10]:
                out(f"  {row['provider']}:{row['model']} · {row['answers']} respostas · p50 {row['p50_ms']} ms · p95 {row['p95_ms']} ms")
            for row in data["attempts"][:15]:
                out(f"  tentativa {row['provider']} {row['status']} {row['error']}: {row['count']}")
        out(self.style.MIGRATE_HEADING("\nNo servidor, conferir também os logs:"))
        for line in report["server_log_commands"]:
            out(f"  {line}")
