"""Herd size against the contracted price tier, and the self-service move to the next tier.

The plan builder prices each livestock segment by a quantity (``PlanSegment.metric_label``): the
tier contracted carries the ceiling (``PlanTier.maximum_quantity``). This module counts what the
organization actually keeps today and, when it passed the ceiling, offers the tier that fits:

* swine — active female breeders (category "Matriz"), as the productivity report counts them;
* dairy — active lactating cows (dairy or dual purpose), as the milk screens list them;
* beef  — active head count of beef lots plus beef animals kept outside a lot.

Crops (hectares) and the veterinary area are not measured here. A tier without ceiling, or a
segment priced "sob consulta", has nothing to exceed.

Moving up takes effect now: the price difference is charged pro rata for the days left in the
current billing period (one invoice, due today) and the next cycles use the new price. Moving down
is never automatic.
"""
from decimal import ROUND_HALF_UP, Decimal

from dateutil.relativedelta import relativedelta
from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import segments as catalog
from .models import PlanSegment, PlanTier, Subscription
from .pricing import breakdown, money
from .recurring import CYCLE_MONTHS

ZERO = Decimal("0.00")


class StaleValues(Exception):
    """The herd or the price changed after the second window was shown."""

    def __init__(self, values):
        super().__init__("stale")
        self.values = values


def count_metric(organization, code):
    """Quantity of the segment's price metric kept today, or None when the segment is not measured."""
    from apps.livestock.models import Animal, AnimalBatch

    animals = Animal.objects.filter(farm__organization=organization, status="active")
    if code == catalog.SWINE:
        return animals.filter(species__code__in=["suinos", "suino"], gender="F", category="Matriz").count()
    if code == catalog.DAIRY:
        return animals.filter(species__code="bovinos", gender="F", category__in=["Vaca", "Matriz"], cattle_purpose__in=["dairy", "dual"]).filter(
            Q(cattle_profile__is_lactating=True) | Q(cattle_profile__isnull=True, reproductive_status="lactante")
        ).count()
    if code == catalog.BEEF:
        lots = AnimalBatch.objects.filter(farm__organization=organization, species__code="bovinos", status="active", cattle_purpose="beef")
        loose = animals.filter(species__code="bovinos", cattle_purpose="beef", batch__isnull=True).count()
        return (lots.aggregate(heads=Sum("quantity"))["heads"] or 0) + loose
    return None


def _fitting_tier(item, used):
    """Smallest active tier of the segment whose range holds ``used`` (above the current one)."""
    tiers = PlanTier.objects.filter(segment__code=item.segment_code, is_active=True).order_by("sort_order", "minimum_quantity")
    for tier in tiers:
        if (tier.minimum_quantity is None or used >= tier.minimum_quantity) and (tier.maximum_quantity is None or used <= tier.maximum_quantity):
            return tier
    return None


def _row(organization, item):
    used = count_metric(organization, item.segment_code)
    limit = item.tier.maximum_quantity if item.tier_id else None
    if used is None or limit is None:
        return None
    segment = PlanSegment.objects.filter(code=item.segment_code).only("metric_label").first()
    row = {
        "segment_code": item.segment_code, "segment_name": item.segment_name,
        "metric_label": (segment.metric_label if segment else "") or "animais",
        "used": used, "limit": limit, "tier_label": item.tier_label, "exceeded": used > limit, "upgrade": None,
    }
    if row["exceeded"]:
        tier = _fitting_tier(item, used)
        # Sob consulta (no price) is never contracted here: the commercial team sets it.
        self_service = bool(tier and tier.pk != item.tier_id and tier.monthly_price is not None and not tier.requires_quote)
        row["upgrade"] = {"available": self_service, "tier": str(tier.pk) if self_service else None,
                          "tier_label": tier.label if tier else "", "limit": tier.maximum_quantity if tier else None}
    return row


def usage(organization):
    subscription = Subscription.objects.filter(organization=organization).first()
    if subscription is None or subscription.status not in catalog.ENABLED_STATUSES:
        return []
    items = subscription.items.filter(is_active=True, segment_code__in=catalog.LIVESTOCK_SEGMENTS).select_related("tier")
    return [row for item in items if (row := _row(organization, item))]


def _period(subscription, today):
    """(start, end exclusive) of the period being charged now, or None (trial, custom cycle, billing not started)."""
    months = CYCLE_MONTHS.get(subscription.billing_cycle)
    if subscription.status == Subscription.Status.TRIALING or not months or not subscription.current_period_ends_at:
        return None
    end = timezone.localtime(subscription.current_period_ends_at).date()
    if end <= today:
        return None
    return end - relativedelta(months=months), end


def _new_monthly_total(subscription, code, tier):
    """Monthly total with the segment moved to ``tier`` (same rules as the confirmation, then rolled back)."""
    from .subscriptions import upsert_segment

    with transaction.atomic():
        savepoint = transaction.savepoint()
        upsert_segment(subscription, code, tier_id=tier.pk)
        total = Decimal(breakdown(Subscription.objects.get(pk=subscription.pk))["total"])
        transaction.savepoint_rollback(savepoint)
    return total


def preview(organization, code, *, today=None):
    today = today or timezone.localdate()
    subscription = Subscription.objects.select_for_update().filter(organization=organization).first()
    if subscription is None:
        raise ValidationError({"detail": "Assinatura não encontrada."})
    item = subscription.items.select_related("tier").filter(segment_code=code, is_active=True).first()
    row = _row(organization, item) if item else None
    if not row or not row["exceeded"]:
        raise ValidationError({"detail": "A quantidade deste segmento cabe na faixa contratada."})
    if not row["upgrade"]["available"]:
        raise ValidationError({"detail": "A próxima faixa deste segmento é sob consulta. Fale com nossa equipe para ajustar o plano."})
    tier = PlanTier.objects.get(pk=row["upgrade"]["tier"])
    current = Decimal(breakdown(subscription)["total"])
    new = _new_monthly_total(subscription, code, tier)
    months = CYCLE_MONTHS.get(subscription.billing_cycle) or 1
    period = _period(subscription, today)
    prorated, remaining, days, period_end = ZERO, 0, 0, None
    if period:
        start, end = period
        days, remaining = (end - start).days, (end - today).days
        # The new tier is used from today: only the days left in the period paid in advance are charged.
        prorated = max(((new - current) * months * remaining / days).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP), ZERO)
        period_end = end - relativedelta(days=1)
    return {
        **row, "tier": str(tier.pk), "new_tier_label": tier.label, "new_limit": tier.maximum_quantity,
        "billing_cycle": subscription.billing_cycle, "months": months, "trialing": subscription.status == Subscription.Status.TRIALING,
        "current_monthly_total": str(money(current)), "new_monthly_total": str(money(new)),
        "monthly_difference": str(money(new - current)), "prorated_amount": str(prorated),
        "current_period_total": str(money(current * months + prorated)), "remaining_days": remaining, "period_days": days,
        "period_end": period_end.isoformat() if period_end else None,
    }


@transaction.atomic
def confirm(user, code, tier_id, prorated_amount, *, request=None):
    from apps.audit.models import AuditLog
    from apps.audit.services import record_client_action

    from .segment_lifecycle import adjust_upcoming_invoice
    from .services import create_manual_invoice
    from .subscriptions import upsert_segment

    if getattr(user, "role", None) != "admin":
        raise PermissionDenied("Apenas o administrador da organização pode aumentar o plano.")
    organization = user.organization
    values = preview(organization, code)
    # The herd or the price changed since the second window was shown: show the new values first.
    if values["tier"] != str(tier_id) or Decimal(values["prorated_amount"]) != Decimal(prorated_amount):
        raise StaleValues(values)
    subscription = Subscription.objects.select_for_update().get(organization=organization)
    upsert_segment(subscription, code, tier_id=values["tier"])
    adjust_upcoming_invoice(subscription)
    invoice = None
    if Decimal(values["prorated_amount"]) > 0:
        invoice = create_manual_invoice(
            organization=organization, due_date=timezone.localdate(), amount=values["prorated_amount"],
            description=f"{values['segment_name']} — {values['new_tier_label']}: diferença proporcional de {values['remaining_days']} dia(s)",
            notes=f"Aumento de faixa por quantidade ({values['used']} {values['metric_label']}; faixa anterior {values['tier_label']}).",
        )
    record_client_action(
        request=request, action=AuditLog.Action.UPDATE, model_name="SubscriptionItem", object_id=subscription.pk,
        description=f"Faixa de {values['segment_name']} aumentada de {values['tier_label']} para {values['new_tier_label']} ({values['used']} {values['metric_label']}).",
        extra_data={"segment_code": code, "prorated_amount": values["prorated_amount"], "new_monthly_total": values["new_monthly_total"],
                    "invoice": invoice.number if invoice else None},
    )
    return {**values, "invoice": {"id": str(invoice.pk), "number": invoice.number, "total": str(invoice.total)} if invoice else None}


class UpgradeInput(serializers.Serializer):
    segment_code = serializers.ChoiceField(choices=catalog.LIVESTOCK_SEGMENTS)
    tier = serializers.UUIDField(required=False)
    prorated_amount = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)


class PlanUsageView(APIView):
    """GET: segments over the contracted quantity. POST: second-window values (``confirm`` false) or the move."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = getattr(request.user, "organization", None)
        rows = usage(organization) if organization else []
        return Response({"results": rows, "can_upgrade": getattr(request.user, "role", None) == "admin"})

    def post(self, request):
        organization = getattr(request.user, "organization", None)
        if organization is None:
            raise ValidationError({"detail": "Assinatura não encontrada."})
        values = UpgradeInput(data=request.data)
        values.is_valid(raise_exception=True)
        data = values.validated_data
        if request.data.get("confirm") is True:
            if "tier" not in data or "prorated_amount" not in data:
                raise ValidationError({"detail": "Confirme os valores mostrados na simulação."})
            try:
                return Response(confirm(request.user, data["segment_code"], data["tier"], data["prorated_amount"], request=request))
            except StaleValues as stale:
                return Response({"detail": "Os valores mudaram desde a simulação. Confira os novos valores antes de confirmar.",
                                 "stale": True, "preview": stale.values}, status=status.HTTP_409_CONFLICT)
        with transaction.atomic():
            return Response(preview(organization, data["segment_code"]))
