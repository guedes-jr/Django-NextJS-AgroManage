"""Activation report of the first useful operation (plan section 11).

Per signup cohort (onboarding completed in the period): time until the first milk record
(``first_operation_at``), first-steps checklist completion and return in the following week
(any login or operation recorded in ``CustomerActivityDay`` between day 7 and day 13 after the
first operation). Only dates and counts; no customer data beyond the organization name.
"""
from datetime import timedelta
from statistics import median

from django.utils import timezone

from apps.billing.models import Subscription

from .models import CustomerActivityDay


def _hours(start, end):
    return round((end - start).total_seconds() / 3600, 1)


def report(days=90, now=None):
    now = now or timezone.now()
    since = now - timedelta(days=days)
    rows = list(Subscription.objects.filter(onboarding_completed_at__gte=since).select_related("organization").order_by("-onboarding_completed_at")[:2000])
    hours, organizations = [], []
    returned = eligible = checklist = activated = 0
    for row in rows:
        first = row.first_operation_at
        delay = _hours(row.onboarding_completed_at, first) if first and first >= row.onboarding_completed_at else None
        week_back = None
        if first:
            activated += 1
            hours.append(delay) if delay is not None else None
            window_start, window_end = (first + timedelta(days=7)).date(), (first + timedelta(days=13)).date()
            if timezone.localdate(now) > window_end:
                eligible += 1
                week_back = CustomerActivityDay.objects.filter(organization=row.organization, day__range=(window_start, window_end)).exists()
                returned += int(week_back)
        checklist += int(bool(row.checklist_completed_at))
        organizations.append({"id": str(row.organization_id), "name": row.organization.name, "onboarding_completed_at": row.onboarding_completed_at,
                              "first_operation_at": first, "hours_to_first_operation": delay, "checklist_completed_at": row.checklist_completed_at,
                              "returned_next_week": week_back})
    total = len(rows)
    rate = lambda part, whole: round(part / whole * 100, 1) if whole else None  # noqa: E731
    return {
        "period_days": days, "cohort": total,
        "activated": activated, "activation_rate": rate(activated, total),
        "median_hours_to_first_operation": median(hours) if hours else None,
        "checklist_completed": checklist, "checklist_rate": rate(checklist, total),
        "next_week_eligible": eligible, "returned_next_week": returned, "next_week_return_rate": rate(returned, eligible),
        "organizations": organizations[:200],
        "definitions": {
            "first_operation": "Primeira produção de leite registrada após o primeiro acesso.",
            "next_week_return": "Acesso ou lançamento entre o 7º e o 13º dia após a primeira operação; conta só quem já completou essa janela.",
        },
    }
