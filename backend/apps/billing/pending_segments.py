"""Payment-gated self-service segment additions."""

from django.utils import timezone

from .models import PendingSegmentAddition, Subscription, SubscriptionItem


def subscription_baseline(subscription):
    return {
        "billing_cycle": subscription.billing_cycle,
        "period_end": subscription.current_period_ends_at.isoformat() if subscription.current_period_ends_at else None,
        "items": sorted(
            [item.segment_code, str(item.tier_id), str(item.final_monthly_price)]
            for item in subscription.items.filter(is_active=True)
        ),
    }


def apply_paid_addition(invoice):
    pending = PendingSegmentAddition.objects.select_for_update().filter(
        invoice=invoice, status=PendingSegmentAddition.Status.PENDING,
    ).select_related("quote", "requested_by").first()
    if not pending:
        return
    subscription = Subscription.objects.select_for_update().get(pk=pending.subscription_id)
    if (subscription_baseline(subscription) != pending.baseline or
            not subscription.current_period_ends_at or subscription.current_period_ends_at <= timezone.now()):
        pending.status = PendingSegmentAddition.Status.REVIEW
        pending.save(update_fields=("status", "updated_at"))
        return
    quoted_items = list(pending.quote.items.filter(segment_code__in=pending.segment_codes))
    if {item.segment_code for item in quoted_items} != set(pending.segment_codes):
        pending.status = PendingSegmentAddition.Status.REVIEW
        pending.save(update_fields=("status", "updated_at"))
        return
    from . import segment_lifecycle

    for quoted in quoted_items:
        item, _ = SubscriptionItem.objects.get_or_create(
            subscription=subscription, segment_code=quoted.segment_code,
            defaults={"tier": quoted.tier},
        )
        for field in ("tier", "segment_name", "segment_subtitle", "tier_label", "monthly_price", "discount_percent", "final_monthly_price"):
            setattr(item, field, getattr(quoted, field))
        item.is_active = True
        item.deactivated_at = None
        item.save()
        segment_lifecycle.record_activation(subscription, quoted.segment_code, actor=pending.requested_by)
    # A future cycle invoice may already exist with the old subscription price.
    # Keep a paid/provider-issued invoice intact and route that exception to review.
    from . import recurring

    cycle = recurring.cycle_preview(subscription)
    future_paid = bool(cycle and cycle["period_start"] > timezone.localdate() and
                       subscription.invoices.filter(number=cycle["number"], status="paid").exists())
    adjustment = "kept_paid" if future_paid else segment_lifecycle.adjust_upcoming_invoice(subscription)
    pending.status = PendingSegmentAddition.Status.REVIEW if adjustment in {"kept_paid", "kept_gateway"} else PendingSegmentAddition.Status.APPLIED
    pending.applied_at = timezone.now()
    pending.save(update_fields=("status", "applied_at", "updated_at"))


def handle_refund(invoice):
    if invoice.amount_paid >= invoice.total:
        return
    pending = PendingSegmentAddition.objects.select_for_update().filter(
        invoice=invoice, status__in=(PendingSegmentAddition.Status.APPLIED, PendingSegmentAddition.Status.REVIEW),
        applied_at__isnull=False,
    ).first()
    if not pending:
        return
    subscription = Subscription.objects.select_for_update().get(pk=pending.subscription_id)
    active = {item.segment_code: item for item in subscription.items.filter(is_active=True)}
    quoted = {item.segment_code: item for item in pending.quote.items.filter(segment_code__in=pending.segment_codes)}
    if any(code not in active or code not in quoted or active[code].tier_id != quoted[code].tier_id for code in pending.segment_codes):
        pending.status = PendingSegmentAddition.Status.REVIEW
        pending.save(update_fields=("status", "updated_at"))
        return
    # Hide the unpaid addition without deleting or archiving any customer data.
    subscription.items.filter(segment_code__in=pending.segment_codes, is_active=True).update(
        is_active=False, deactivated_at=timezone.now(), updated_at=timezone.now(),
    )
    pending.status = PendingSegmentAddition.Status.PENDING
    pending.applied_at = None
    pending.save(update_fields=("status", "applied_at", "updated_at"))
