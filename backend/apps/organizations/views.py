from django.utils.translation import gettext as translate_message
from rest_framework import status, viewsets
from common.permissions import OrganizationRolePermission
from rest_framework.decorators import api_view, permission_classes, parser_classes
from common.permissions import IsTenantAccessAllowed as IsAuthenticated
from rest_framework.parsers import JSONParser, MultiPartParser, FormParser
from rest_framework.response import Response
import os
import subprocess
from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext as _
from django.db import transaction
from decimal import Decimal, InvalidOperation
from rest_framework.throttling import ScopedRateThrottle
from .models import OrganizationAddress, OrganizationContact
from .serializers import (
    OrganizationSerializer, 
    OrganizationAddressSerializer, 
    OrganizationContactSerializer
)
from common.permissions import IsPlatformAdmin
from apps.billing.models import Invoice, PendingSegmentAddition, Subscription, SubscriptionItem, SubscriptionQuote
from apps.billing.serializers import SubscriptionQuoteInputSerializer, PublicSubscriptionQuoteSerializer
from apps.billing.services import create_manual_invoice, create_subscription_quote

@api_view(["GET", "PUT", "PATCH"])
@permission_classes([IsAuthenticated])
@parser_classes([JSONParser, MultiPartParser, FormParser])
def my_organization_view(request):
    """Get or update current user's organization."""
    org = getattr(request.user, "organization", None)
    
    if not org:
        return Response(
            {"detail": _("Usuário não vinculado a uma organização.")},
            status=status.HTTP_404_NOT_FOUND
        )

    if request.method == "GET":
        if request.user.role == "operator":
            return Response({"id": str(org.pk), "name": org.name, "language": org.language, "subscription": None})
        return Response(OrganizationSerializer(org).data)

    # Permission check: Only Owners or Admins can edit organization data
    if request.user.role not in ["admin"]:
        return Response(
            {"detail": _("Apenas administradores podem editar dados da organização.")},
            status=status.HTTP_403_FORBIDDEN
        )

    serializer = OrganizationSerializer(org, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    
    return Response(serializer.data)


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def segment_features_view(request):
    """Optional features per segment (Configurações › Recursos dos segmentos). Admin edits."""
    from apps.audit.models import AuditLog
    from apps.audit.services import record_client_action
    from . import segment_features

    org = getattr(request.user, "organization", None)
    if not org:
        return Response({"detail": _("Usuário não vinculado a uma organização.")}, status=status.HTTP_404_NOT_FOUND)
    if request.method == "GET":
        return Response({"segments": segment_features.feature_map(org), "can_edit": request.user.role == "admin"})
    if request.user.role != "admin":
        return Response({"detail": _("Apenas administradores podem alterar os recursos dos segmentos.")}, status=status.HTTP_403_FORBIDDEN)
    try:
        segments = segment_features.update(org, request.user, request.data.get("segments"))
    except ValueError as error:
        return Response({"detail": _("Recurso inválido: %(code)s") % {"code": error}}, status=status.HTTP_400_BAD_REQUEST)
    record_client_action(
        request=request, action=AuditLog.Action.UPDATE, model_name="SegmentFeature", object_id=org.pk,
        description=f"Recursos dos segmentos alterados: {request.data.get('segments')}",
    )
    return Response({"segments": segments, "can_edit": True})


def _current_monthly_total(subscription):
    from apps.billing.pricing import monthly_total

    return monthly_total(subscription)


def _change_preview(subscription, quote):
    """Price difference of a quote against the current subscription and what removing segments implies.

    Removing a segment takes effect now and is not refunded: the period already started stays
    charged and the next cycles no longer include it (apps/billing/segment_lifecycle.py)."""
    from apps.billing.segment_lifecycle import deactivation_impact

    current_monthly = _current_monthly_total(subscription)
    difference = quote.monthly_total - current_monthly
    remaining_days = 0
    if subscription.current_period_ends_at and subscription.current_period_ends_at > timezone.now():
        remaining_days = max((subscription.current_period_ends_at - timezone.now()).days, 0)
    if subscription.billing_cycle == Subscription.BillingCycle.YEARLY and quote.billing_cycle == SubscriptionQuote.BillingCycle.MONTHLY:
        effective_at = "next_renewal"
        prorata = Decimal("0.00")
    elif subscription.billing_cycle == Subscription.BillingCycle.MONTHLY and quote.billing_cycle == SubscriptionQuote.BillingCycle.YEARLY:
        effective_at = "immediately"
        current_credit = current_monthly * Decimal(min(remaining_days, 30)) / Decimal("30")
        prorata = max(quote.billing_total - current_credit, Decimal("0.00")).quantize(Decimal("0.01"))
    else:
        effective_at = "immediately"
        prorata = max(difference * Decimal(min(remaining_days, 30)) / Decimal("30"), Decimal("0.00")).quantize(Decimal("0.01"))
    chosen = {item.segment_code for item in quote.items.all()}
    active = set(subscription.items.filter(is_active=True).values_list("segment_code", flat=True))
    # Existing negotiated prices are unchanged when only new segments are added.
    # Charge only the added items, never the list-price difference on existing items.
    existing = {item.segment_code: item for item in subscription.items.filter(is_active=True)}
    quoted = {item.segment_code: item for item in quote.items.all()}
    if chosen - active and not active - chosen and quote.billing_cycle == subscription.billing_cycle and all(
        quoted[code].tier_id == item.tier_id for code, item in existing.items()
    ):
        from types import SimpleNamespace
        from apps.billing.pricing import monthly_total

        added_items = [SimpleNamespace(
            is_active=True, segment_code=row.segment_code, segment_name=row.segment_name,
            tier_label=row.tier_label, final_monthly_price=row.final_monthly_price,
            monthly_price=row.monthly_price,
        ) for code, row in quoted.items() if code in chosen - active]
        simulated = SimpleNamespace(
            billing_cycle=subscription.billing_cycle, plan=subscription.plan,
            items=SimpleNamespace(all=lambda: [*existing.values(), *added_items]),
            discounts=subscription.discounts,
        )
        new_monthly = monthly_total(simulated)
        difference = new_monthly - current_monthly
        if quote.billing_cycle == SubscriptionQuote.BillingCycle.MONTHLY:
            prorata = (max(difference, Decimal("0.00")) * Decimal(min(remaining_days, 30)) / Decimal("30")).quantize(Decimal("0.01"))
    else:
        new_monthly = quote.monthly_total
    removed = [deactivation_impact(subscription.organization, code) for code in sorted(active - chosen)]
    return {
        "quote": PublicSubscriptionQuoteSerializer(quote).data,
        "current_monthly_total": current_monthly,
        "new_monthly_total": new_monthly,
        "monthly_difference": difference,
        "prorated_difference": prorata,
        "remaining_days": remaining_days,
        "effective_at": effective_at,
        "added_segments": sorted(chosen - active),
        "removed_segments": removed,
        "requires_finance_confirmation": any(row["finance"]["count"] for row in removed),
    }


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def subscription_change_preview_view(request):
    org = getattr(request.user, "organization", None)
    if not org or not hasattr(org, "subscription"):
        return Response({"detail": translate_message("Assinatura não encontrada.")}, status=status.HTTP_404_NOT_FOUND)
    serializer = SubscriptionQuoteInputSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    quote = create_subscription_quote(**serializer.validated_data)
    return Response(_change_preview(org.subscription, quote), status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def subscription_change_confirm_view(request):
    if request.user.role not in ["admin"]:
        return Response({"detail": translate_message("Apenas administradores podem alterar a assinatura.")}, status=status.HTTP_403_FORBIDDEN)
    org = getattr(request.user, "organization", None)
    if not org or not hasattr(org, "subscription"):
        return Response({"detail": translate_message("Assinatura não encontrada.")}, status=status.HTTP_404_NOT_FOUND)
    subscription = Subscription.objects.select_for_update().get(organization=org)
    if PendingSegmentAddition.objects.filter(subscription=subscription, status=PendingSegmentAddition.Status.REVIEW).exists():
        return Response({"detail": translate_message("Uma alteração paga precisa de análise. Fale com o suporte antes de alterar a assinatura.")}, status=status.HTTP_409_CONFLICT)
    pending = PendingSegmentAddition.objects.filter(
        subscription=subscription, status=PendingSegmentAddition.Status.PENDING,
        invoice__status__in=(Invoice.Status.OPEN, Invoice.Status.OVERDUE),
    ).select_related("invoice", "quote").first()
    if pending:
        if str(pending.quote.public_token) == str(request.data.get("quote_token")):
            return Response({"detail": translate_message("Aguardando o pagamento da alteração de assinatura."), "pending_payment": True,
                             "subscription": OrganizationSerializer(org).data["subscription"],
                             "invoice": {"id": str(pending.invoice_id), "number": pending.invoice.number, "total": pending.invoice.total}})
        return Response({"detail": translate_message("Já existe uma alteração de assinatura aguardando pagamento. Regularize a fatura ou procure o suporte.")}, status=status.HTTP_409_CONFLICT)
    try:
        quote = SubscriptionQuote.objects.prefetch_related("items__tier").get(public_token=request.data.get("quote_token"))
    except (SubscriptionQuote.DoesNotExist, ValueError, TypeError):
        return Response({"detail": translate_message("Orçamento inválido.")}, status=status.HTTP_400_BAD_REQUEST)
    if quote.status != SubscriptionQuote.Status.DRAFT or quote.is_expired:
        return Response({"detail": translate_message("Este orçamento não está mais disponível.")}, status=status.HTTP_400_BAD_REQUEST)
    # Segments "sob consulta" are contracted with the price pending (the commercial team sets it
    # before they are charged), as on the first access.

    preview = _change_preview(subscription, quote)
    if preview["effective_at"] == "next_renewal":
        return Response({"detail": translate_message("A troca do plano anual para mensal vale a partir da próxima renovação. Fale com o suporte para agendá-la.")}, status=status.HTTP_400_BAD_REQUEST)
    if preview["requires_finance_confirmation"] and request.data.get("confirm_finance_removal") is not True:
        return Response({
            "confirm_finance_removal": translate_message("Confirme que os lançamentos financeiros dos segmentos removidos serão apagados do Financeiro e não poderão ser recuperados."),
            "removed_segments": preview["removed_segments"],
        }, status=status.HTTP_400_BAD_REQUEST)

    if preview["added_segments"]:
        from apps.billing.segments import ALL_SEGMENTS

        if not set(preview["added_segments"]).issubset(ALL_SEGMENTS):
            return Response({"detail": translate_message("Há segmentos indisponíveis para contratação.")}, status=status.HTTP_400_BAD_REQUEST)
        active = {item.segment_code: item for item in subscription.items.filter(is_active=True)}
        quoted = {item.segment_code: item for item in quote.items.all()}
        if preview["removed_segments"] or quote.billing_cycle != subscription.billing_cycle or any(
            code not in quoted or quoted[code].tier_id != item.tier_id for code, item in active.items()
        ):
            return Response({"detail": translate_message("Adicione os novos segmentos separadamente de outras alterações no plano.")}, status=status.HTTP_400_BAD_REQUEST)
        if quote.billing_cycle != SubscriptionQuote.BillingCycle.MONTHLY or any(quoted[code].requires_quote for code in preview["added_segments"]) or preview["prorated_difference"] <= 0:
            return Response({"detail": translate_message("Não foi possível calcular uma cobrança para os novos segmentos. Fale com o suporte.")}, status=status.HTTP_400_BAD_REQUEST)
        try:
            agreed_amount = Decimal(str(request.data.get("prorated_difference", "")))
        except (InvalidOperation, ValueError):
            agreed_amount = None
        if agreed_amount != preview["prorated_difference"]:
            return Response({"detail": translate_message("O valor da cobrança mudou. Calcule novamente antes de confirmar.")}, status=status.HTTP_409_CONFLICT)
        from apps.billing.pending_segments import subscription_baseline

        invoice = create_manual_invoice(
            organization=org, due_date=timezone.localdate(),
            description=f"Alteração de assinatura — orçamento {quote.public_token}",
            amount=preview["prorated_difference"],
        )
        PendingSegmentAddition.objects.create(
            subscription=subscription, quote=quote, invoice=invoice, requested_by=request.user,
            segment_codes=preview["added_segments"], baseline=subscription_baseline(subscription),
        )
        quote.status = SubscriptionQuote.Status.CONVERTED
        quote.save(update_fields=("status", "updated_at"))
        return Response({
            "detail": translate_message("Cobrança criada. Os novos segmentos serão liberados após a confirmação do pagamento."),
            "pending_payment": True,
            "subscription": OrganizationSerializer(org).data["subscription"],
            "invoice": {"id": str(invoice.id), "number": invoice.number, "total": invoice.total},
        })

    from apps.billing import segment_lifecycle as lifecycle

    previous_cycle = subscription.billing_cycle
    subscription.billing_cycle = quote.billing_cycle
    subscription.save(update_fields=("billing_cycle", "updated_at"))
    for quoted in quote.items.all():
        item = subscription.items.filter(segment_code=quoted.segment_code).first()
        was_active = bool(item and item.is_active)
        # Same tier and cycle keep the current (possibly negotiated) price; otherwise the quote's.
        if item is None or item.tier_id != quoted.tier_id or previous_cycle != quote.billing_cycle:
            item = item or SubscriptionItem(subscription=subscription, segment_code=quoted.segment_code)
            for field in ("tier", "segment_name", "segment_subtitle", "tier_label", "monthly_price", "discount_percent", "final_monthly_price"):
                setattr(item, field, getattr(quoted, field))
        item.is_active, item.deactivated_at = True, None
        item.save()
        if not was_active:
            lifecycle.record_activation(subscription, quoted.segment_code, actor=request.user)
    from apps.audit.models import AuditLog
    from apps.audit.services import record_client_action

    for removed in preview["removed_segments"]:
        event = lifecycle.deactivate(subscription, removed["segment_code"], actor=request.user, confirm_finance=True, drop_member_scope=True)
        record_client_action(
            request=request, action=AuditLog.Action.UPDATE, model_name="SubscriptionItem", object_id=subscription.pk,
            description=f"Segmento {removed['segment_name']} removido: {event.archived_transactions} lançamento(s) financeiro(s) arquivado(s); dados operacionais mantidos.",
            extra_data={"segment_code": removed["segment_code"], "invoice_adjustment": event.invoice_adjustment},
        )
    for code in preview["added_segments"]:
        record_client_action(request=request, action=AuditLog.Action.UPDATE, model_name="SubscriptionItem", object_id=subscription.pk, description=f"Segmento {code} ativado.")
    invoice = None
    if preview["prorated_difference"] > 0:
        invoice = create_manual_invoice(
            organization=org,
            due_date=timezone.localdate(),
            description=f"Alteração de assinatura — orçamento {quote.public_token}",
            amount=preview["prorated_difference"],
        )
    quote.status = SubscriptionQuote.Status.CONVERTED
    quote.save(update_fields=("status", "updated_at"))
    return Response({
        "detail": translate_message("Plano atualizado com sucesso."),
        "subscription": OrganizationSerializer(org).data["subscription"],
        "invoice": {"id": str(invoice.id), "number": invoice.number, "total": invoice.total} if invoice else None,
    })


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def update_project_view(request):
    """Trigger the update_project command in the background."""
    command = getattr(settings, "UPDATE_PROJECT_COMMAND", "/home/deploy/bin/update_project")

    # Determine log folder and file path
    logs_dir = settings.BASE_DIR.parent / "logs"
    if not logs_dir.exists():
        logs_dir = settings.BASE_DIR / "logs"

    try:
        logs_dir.mkdir(parents=True, exist_ok=True)
        log_path = logs_dir / "update_project.log"
        # Overwrite file to clear past execution logs
        log_file = open(log_path, "w")
        log_file.write(f"--- Update triggered by user {request.user.email} at {timezone.now()} ---\n")
        log_file.flush()
    except Exception:
        # Fallback to devnull if we can't write to log file
        log_file = open(os.devnull, "w")

    # Pass the password as an environment variable to the subprocess
    env_vars = os.environ.copy()
    deploy_user = getattr(settings, "DEPLOY_USER", "deploy")
    deploy_password = getattr(settings, "DEPLOY_PASSWORD", "")
    update_timeout_seconds = getattr(settings, "UPDATE_TIMEOUT_SECONDS", "600")
    if update_timeout_seconds:
        env_vars["UPDATE_TIMEOUT_SECONDS"] = str(update_timeout_seconds)
    if deploy_user:
        env_vars["DEPLOY_USER"] = deploy_user
    if deploy_password:
        env_vars["DEPLOY_PASSWORD"] = deploy_password

    try:
        # Start the process in a new session (detached)
        proc = subprocess.Popen(
            [command],
            stdout=log_file,
            stderr=log_file,
            env=env_vars,
            start_new_session=True
        )

        # Write PID to file
        pid_path = logs_dir / "update_project.pid"
        try:
            pid_path.write_text(str(proc.pid))
        except Exception:
            pass

        return Response(
            {
                "detail": translate_message("Atualização do projeto iniciada com sucesso em segundo plano. O sistema pode ficar temporariamente indisponível durante a reinicialização dos serviços.")
            },
            status=status.HTTP_200_OK
        )
    except Exception as e:
        return Response(
            {"detail": f"Falha ao iniciar o comando de atualização: {str(e)}"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def update_logs_view(request):
    """Retrieve the current update logs, calculate progress, and check status."""
    # Determine log folder
    logs_dir = settings.BASE_DIR.parent / "logs"
    if not logs_dir.exists():
        logs_dir = settings.BASE_DIR / "logs"

    log_path = logs_dir / "update_project.log"
    pid_path = logs_dir / "update_project.pid"

    # Read log content
    log_content = ""
    if log_path.exists():
        try:
            log_content = log_path.read_text(encoding="utf-8", errors="replace")
        except Exception as e:
            log_content = f"Erro ao ler arquivo de log: {str(e)}"

    # Determine status by checking if process is running
    status_str = "idle"
    pid = None
    if pid_path.exists():
        try:
            pid = int(pid_path.read_text().strip())
        except Exception:
            pass

    is_running = False
    if pid is not None:
        try:
            # Check if process exists on Linux
            os.kill(pid, 0)
            is_running = True
            status_str = "running"
        except OSError:
            # Process is not running anymore
            is_running = False

    # Calculate progress and adjust status if process finished
    progress = 0
    if log_content:
        # If it finished successfully
        if "Atualização concluída com sucesso!" in log_content:
            progress = 100
            status_str = "success"
        # If there's an error marker
        elif "[ERRO]" in log_content:
            status_str = "failed"
            progress = calculate_progress_pct(log_content)
        elif is_running:
            status_str = "running"
            progress = calculate_progress_pct(log_content)
        else:
            # Not running and not success or error marker -> likely crashed/terminated unexpectedly
            status_str = "failed"
            progress = calculate_progress_pct(log_content)
    else:
        if is_running:
            status_str = "running"
            progress = 5

    return Response({
        "status": status_str,
        "progress": progress,
        "logs": log_content
    })


def calculate_progress_pct(log_content):
    markers = [
        ("[DEPLOY] Atualização concluída com sucesso!", 100),
        ("[DEPLOY] Testando frontend local...", 98),
        ("[DEPLOY] Testando backend local...", 96),
        ("[DEPLOY] Verificando status do frontend...", 94),
        ("[DEPLOY] Verificando status do backend...", 92),
        ("[DEPLOY] Reiniciando serviços...", 90),
        ("[DEPLOY] Gerando build do Next.js...", 75),
        ("[DEPLOY] Instalando dependências do frontend...", 60),
        ("[DEPLOY] Coletando arquivos estáticos...", 55),
        ("[DEPLOY] Aplicando migrations...", 45),
        ("[DEPLOY] Checando configuração Django...", 40),
        ("[DEPLOY] Garantindo Gunicorn instalado...", 35),
        ("[DEPLOY] Instalando dependências do backend...", 30),
        ("[DEPLOY] Limpando arquivos não rastreados...", 25),
        ("[DEPLOY] Atualizando código para", 20),
        ("[DEPLOY] Buscando atualizações", 15),
        ("[DEPLOY] Salvando commit atual", 10),
        ("[DEPLOY] Verificando repositório Git...", 5),
    ]
    for marker, pct in markers:
        if marker in log_content:
            return pct
    return 0



class OrganizationBaseViewSet(viewsets.ModelViewSet):
    permission_classes = [OrganizationRolePermission]

    def get_queryset(self):
        org = getattr(self.request.user, "organization", None)
        if not org:
            return self.queryset.none()
        return self.queryset.filter(organization=org)

    def perform_create(self, serializer):
        org = getattr(self.request.user, "organization", None)
        serializer.save(organization=org)

    def check_permissions(self, request):
        super().check_permissions(request)
        if request.method not in ['GET'] and request.user.role not in ["admin"]:
            self.permission_denied(request, message="Apenas administradores podem editar.")


class OrganizationAddressViewSet(OrganizationBaseViewSet):
    queryset = OrganizationAddress.objects.all()
    serializer_class = OrganizationAddressSerializer


class OrganizationContactViewSet(OrganizationBaseViewSet):
    queryset = OrganizationContact.objects.all()
    serializer_class = OrganizationContactSerializer


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def subscription_coupon_view(request):
    """Redeem a promotional coupon on the organization's subscription (admin only)."""
    from apps.audit.models import AuditLog
    from apps.audit.services import record_client_action
    from apps.billing.pricing import breakdown
    from apps.billing.subscriptions import redeem_coupon

    org = getattr(request.user, "organization", None)
    if not org or not hasattr(org, "subscription"):
        return Response({"detail": translate_message("Assinatura não encontrada.")}, status=status.HTTP_404_NOT_FOUND)
    if request.user.role != "admin":
        return Response({"detail": translate_message("Somente administradores aplicam cupons.")}, status=status.HTTP_403_FORBIDDEN)
    discount = redeem_coupon(org.subscription, request.data.get("code"), actor=request.user)
    record_client_action(request=request, action=AuditLog.Action.UPDATE, model_name="SubscriptionDiscount", object_id=discount.pk, description=f"Cupom aplicado: {discount.description}")
    return Response(breakdown(org.subscription), status=status.HTTP_201_CREATED)


def _client_ip(request):
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
    return forwarded_for.split(",")[0].strip() if forwarded_for else request.META.get("REMOTE_ADDR")


def _admin_subscription(request, message):
    """(organization, error response) for subscription writes reserved to the admin."""
    org = getattr(request.user, "organization", None)
    if not org or not hasattr(org, "subscription"):
        return None, Response({"detail": translate_message("Assinatura não encontrada.")}, status=status.HTTP_404_NOT_FOUND)
    if request.user.role != "admin":
        return None, Response({"detail": translate_message(message)}, status=status.HTTP_403_FORBIDDEN)
    return org, None


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def onboarding_state_view(request):
    """First access: whether it is pending, who can complete it and the trial and terms in force."""
    from apps.billing.onboarding import TERMS_VERSION, trial_days

    org = getattr(request.user, "organization", None)
    subscription = getattr(org, "subscription", None) if org else None
    return Response({
        "pending": bool(subscription and subscription.onboarding_pending),
        "can_complete": request.user.role == "admin",
        "trial_days": trial_days(),
        "terms_version": TERMS_VERSION,
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def onboarding_preview_view(request):
    from apps.billing.onboarding import preview

    org, error = _admin_subscription(request, "Somente o administrador escolhe os segmentos da assinatura.")
    if error:
        return error
    return Response(preview(
        org, selections=request.data.get("segments"), billing_cycle=request.data.get("billing_cycle") or "monthly",
        coupon=str(request.data.get("coupon") or ""),
    ))


onboarding_preview_view.cls.throttle_scope = "onboarding_preview"
onboarding_preview_view.cls.throttle_classes = [ScopedRateThrottle]


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def onboarding_complete_view(request):
    """Accept the terms: only the chosen segments stay contracted and the free trial starts."""
    from apps.audit.models import AuditLog
    from apps.audit.services import record_client_action
    from apps.billing.onboarding import complete

    org, error = _admin_subscription(request, "Somente o administrador aceita os termos da assinatura.")
    if error:
        return error
    subscription, snapshot = complete(
        org, request.user, selections=request.data.get("segments"), billing_cycle=request.data.get("billing_cycle") or "monthly",
        coupon=str(request.data.get("coupon") or ""), accepted_terms=request.data.get("accepted_terms"),
        terms_version=str(request.data.get("terms_version") or ""), ip_address=_client_ip(request),
        user_agent=request.META.get("HTTP_USER_AGENT", ""),
    )
    record_client_action(
        request=request, action=AuditLog.Action.UPDATE, model_name="Subscription", object_id=subscription.pk,
        description=f"Primeiro acesso: termos {snapshot['terms_version']} aceitos, segmentos {', '.join(line['name'] for line in snapshot['price']['lines'])}",
    )
    return Response({"summary": snapshot, "trial_ends_at": subscription.trial_ends_at, "subscription": OrganizationSerializer(org).data["subscription"]})


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def getting_started_view(request):
    """First-operation checklist: GET progress; POST {"action": "postpone" | "resume" | "dismiss"}."""
    from .getting_started import checklist, update_checklist

    if request.method == "POST":
        return Response(update_checklist(request.user, request.data.get("action")))
    return Response(checklist(request.user))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def organization_setup_view(request):
    """Optional setup step after the first access: ``{"action": "save" | "later"}``."""
    from apps.billing.models import Subscription
    from apps.billing.onboarding import finish_setup

    subscription = Subscription.objects.filter(organization_id=request.user.organization_id).first()
    if subscription is None:
        return Response({"detail": translate_message("Organização sem assinatura.")}, status=status.HTTP_404_NOT_FOUND)
    finish_setup(subscription, request.user, request.data.get("action"))
    return Response({"organization_setup": None, "setup_state": subscription.setup_state})


@api_view(["PUT"])
@permission_classes([IsAuthenticated])
def subscription_payment_method_view(request):
    from apps.billing.onboarding import set_payment_method

    org, error = _admin_subscription(request, "Somente o administrador define a forma de pagamento.")
    if error:
        return error
    subscription = set_payment_method(org.subscription, request.data.get("payment_method"))
    return Response({"preferred_payment_method": subscription.preferred_payment_method})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def subscription_subscribe_view(request):
    """Confirm the paid subscription at (or before) the end of the free trial."""
    from apps.audit.models import AuditLog
    from apps.audit.services import record_client_action
    from apps.billing.onboarding import subscribe

    org, error = _admin_subscription(request, "Somente o administrador confirma a assinatura.")
    if error:
        return error
    subscription, invoice = subscribe(org)
    record_client_action(
        request=request, action=AuditLog.Action.UPDATE, model_name="Subscription", object_id=subscription.pk,
        description="Assinatura confirmada após o período gratuito",
    )
    org.refresh_from_db()
    return Response({
        "subscription": OrganizationSerializer(org).data["subscription"],
        "invoice": {"id": str(invoice.id), "number": invoice.number, "total": str(invoice.total), "due_date": invoice.due_date} if invoice else None,
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_invoices_view(request):
    """Plan invoices of the organization with the open charge link (admin and manager, as the Financeiro)."""
    from apps.billing.models import Invoice, Payment

    user = request.user
    org = getattr(user, "organization", None)
    if not org or user.role not in ("admin", "manager"):
        return Response({"detail": translate_message("Sem acesso às faturas do plano.")}, status=status.HTTP_403_FORBIDDEN)
    rows = []
    invoices = Invoice.objects.filter(organization=org).exclude(status=Invoice.Status.DRAFT).select_related("pending_segment_addition").prefetch_related("payments").order_by("-due_date")[:24]
    today = timezone.localdate()
    for invoice in invoices:
        pending = next((row for row in invoice.payments.all() if row.status == Payment.Status.PENDING and row.provider != "manual"), None)
        settled_methods = {row.payment_method for row in invoice.payments.all() if row.status == Payment.Status.SUCCEEDED}
        settled_method = next(iter(settled_methods)) if len(settled_methods) == 1 else None
        meta = pending.metadata if pending else {}
        open_balance = invoice.total - invoice.amount_paid
        segment_change_status = getattr(getattr(invoice, "pending_segment_addition", None), "status", None)
        rows.append({
            "id": str(invoice.pk), "number": invoice.number, "status": invoice.status, "due_date": invoice.due_date,
            "total": str(invoice.total), "amount_paid": str(invoice.amount_paid), "balance": str(max(open_balance, Decimal("0.00"))),
            "overdue": segment_change_status != "pending" and invoice.status in {Invoice.Status.OPEN, Invoice.Status.OVERDUE} and open_balance > 0 and invoice.due_date < today,
            "paid_at": invoice.paid_at, "notes": invoice.notes,
            "segment_change_status": segment_change_status,
            "card_payment_pending": bool(meta.get("saved_card_pending")),
            "payment_method": settled_method if invoice.status == Invoice.Status.PAID and settled_method in {"pix", "boleto", "credit_card"} else None,
            "payment_url": meta.get("payment_url", ""), "pix_copy_paste": meta.get("pix_copy_paste", ""),
        })
    subscription = getattr(org, "subscription", None)
    from apps.billing.recurring import has_billing_document

    return Response({"subscription_status": getattr(subscription, "status", None), "results": rows,
                     "advance": _advance_data(subscription), "next_cycle": _next_cycle_data(subscription),
                     "missing_document": not has_billing_document(org)})


def _next_cycle_data(subscription):
    """When the next cycle starts and, with automatic invoicing on, the day its invoice is generated."""
    from datetime import timedelta

    from apps.billing.recurring import cycle_preview, enabled, lead_days

    if subscription is None or subscription.status not in ("active", "past_due") or subscription.cancel_at_period_end:
        return None
    preview = cycle_preview(subscription)
    if preview is None:
        return None
    automatic = enabled()
    return {"period_start": preview["period_start"], "total": str(preview["total"]), "automatic": automatic,
            "issue_date": max(preview["period_start"] - timedelta(days=lead_days()), timezone.localdate()) if automatic else None}


def _advance_data(subscription):
    """Next cycle the customer may generate to pay in advance (no open invoice), or None."""
    from apps.billing.recurring import advance_preview

    preview = advance_preview(subscription) if subscription is not None else None
    if preview is None:
        return None
    return {"total": str(preview["total"]), "period_start": preview["period_start"], "period_end": preview["period_end"],
            "unpriced": preview["unpriced"]}


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def my_invoice_advance_view(request):
    """Generate the next cycle invoice now so the customer can pay in advance (admin and manager)."""
    from apps.audit.models import AuditLog
    from apps.audit.services import record_client_action
    from apps.billing.recurring import issue_advance_invoice

    user = request.user
    org = getattr(user, "organization", None)
    if not org or user.role not in ("admin", "manager"):
        return Response({"detail": translate_message("Somente administradores e gerentes pagam as faturas do plano.")}, status=status.HTTP_403_FORBIDDEN)
    subscription = getattr(org, "subscription", None)
    invoice = issue_advance_invoice(subscription) if subscription is not None else None
    if invoice is None:
        return Response({"detail": translate_message("Não há cobrança a gerar agora: confira se já existe uma fatura em aberto.")}, status=status.HTTP_409_CONFLICT)
    record_client_action(request=request, action=AuditLog.Action.CREATE, model_name="Invoice", object_id=invoice.pk,
                         description=f"Cobrança antecipada gerada pelo cliente: {invoice.number}")
    return Response({"id": str(invoice.pk), "number": invoice.number, "total": str(invoice.total), "due_date": invoice.due_date},
                    status=status.HTTP_201_CREATED)


my_invoice_advance_view.cls.throttle_scope = "invoice_payment"
my_invoice_advance_view.cls.throttle_classes = [ScopedRateThrottle]


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_invoice_payment_view(request, invoice_id):
    """Payment page (also while suspended): boleto (segunda via), PIX or card link for one invoice."""
    from apps.billing.gateways.base import PaymentGatewayError
    from apps.billing.models import Invoice
    from apps.billing.recurring import payment_options

    user = request.user
    if not getattr(user, "organization_id", None) or user.role not in ("admin", "manager"):
        return Response({"detail": translate_message("Somente administradores e gerentes pagam as faturas do plano.")}, status=status.HTTP_403_FORBIDDEN)
    method = request.query_params.get("method", "")
    if method not in ("pix", "boleto", "credit_card"):
        return Response({"method": translate_message("Escolha PIX, boleto ou cartão de crédito.")}, status=status.HTTP_400_BAD_REQUEST)
    invoice = Invoice.objects.filter(pk=invoice_id, organization_id=user.organization_id).select_related("organization").first()
    if invoice is None:
        return Response({"detail": translate_message("Fatura não encontrada.")}, status=status.HTTP_404_NOT_FOUND)
    try:
        return Response(payment_options(invoice, method))
    except PaymentGatewayError as error:
        return Response({"detail": str(error)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


my_invoice_payment_view.cls.throttle_scope = "invoice_payment"
my_invoice_payment_view.cls.throttle_classes = [ScopedRateThrottle]
