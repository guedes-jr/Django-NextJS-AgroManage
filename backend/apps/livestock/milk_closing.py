"""Monthly milk closing per farm: volume, milk revenue, feed cost and feed cost per liter.

Sources (no value is summed by another path):
* volume: individual milkings (``CattleMilkRecord``) and daily totals (``CattleMilkDailyTotal``);
* revenue: tank collections (``MilkTankMovement`` kind ``collection``, not cancelled);
* feed cost: the cattle cost report (``cattle_cost_report``, feed only, dairy purpose), the
  same base as the dashboard's dairy card.
"""
import calendar
from collections import defaultdict
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import CattleMilkDailyTotal, CattleMilkRecord, MilkClosingAdjustment, MilkMonthlyClosing, MilkTankMovement

RULES = [
    "Competência: data do lançamento no mês escolhido, no fuso da organização.",
    "Volume produzido: ordenhas individuais e totais diários da fazenda (litros brutos); o descarte aparece separado e não reduz o denominador.",
    "Receita do leite: coletas do tanque da fazenda no mês, sem as canceladas. Coletas sem preço ficam como pendência.",
    "Custo alimentar: consumo de ração apropriado a lotes e animais de leite da fazenda, pela apuração de custos bovinos. Sem rateio entre fazendas ou atividades.",
    "Estornos e cancelamentos saem do mês de origem do lançamento.",
    "Ajustes manuais exigem justificativa e aparecem separados dos valores apurados.",
]
CENT = Decimal("0.01")


def month_bounds(competence):
    start = competence.replace(day=1)
    return start, start.replace(day=calendar.monthrange(start.year, start.month)[1])


def parse_month(value):
    try:
        year, month = (int(part) for part in str(value).split("-"))
        return date(year, month, 1)
    except (TypeError, ValueError):
        raise ValidationError({"month": "Informe o mês como AAAA-MM."}) from None


def _money(value):
    return str(Decimal(value).quantize(CENT, ROUND_HALF_UP))


def compute(organization, farm, competence, adjustments=None):
    from .cattle_analytics import cattle_cost_report

    start, end = month_bounds(competence)
    individual = CattleMilkRecord.objects.filter(animal__farm=farm, date__range=(start, end))
    daily = CattleMilkDailyTotal.objects.filter(farm=farm, date__range=(start, end))
    by_day = defaultdict(lambda: {"liters": Decimal(0), "discarded": Decimal(0), "sources": set()})
    for row in individual.values("date").annotate(liters=Sum("liters"), discarded=Sum("discarded_liters")):
        item = by_day[row["date"]]
        item["liters"] += row["liters"]
        item["discarded"] += row["discarded"]
        item["sources"].add("individual")
    for row in daily.values("date", "liters", "discarded_liters"):
        item = by_day[row["date"]]
        item["liters"] += row["liters"]
        item["discarded"] += row["discarded_liters"]
        item["sources"].add("daily_total")
    produced = sum((item["liters"] for item in by_day.values()), Decimal(0))
    discarded = sum((item["discarded"] for item in by_day.values()), Decimal(0))
    last_day = min(end, timezone.localdate())
    missing_days = [str(start + timedelta(days=offset)) for offset in range((last_day - start).days + 1) if start + timedelta(days=offset) not in by_day] if last_day >= start else []

    collections = MilkTankMovement.objects.filter(tank__farm=farm, kind="collection", date__range=(start, end), cancelled_at__isnull=True).order_by("date", "created_at")
    revenue = collections.exclude(amount__isnull=True).aggregate(total=Sum("amount"))["total"] or Decimal(0)
    unpriced = collections.filter(amount__isnull=True).count()

    report = cattle_cost_report(organization, start=start, end=end, farm=farm.pk, exact_purposes=["dairy"])
    feed_entries = [row for row in report["entries"] if row["source"] == "feed"]
    feed_cost = Decimal(report["totals"].get("feed", "0"))
    feed_without_cost = sum(row["amount"] is None for row in feed_entries)

    adjustments = list(adjustments if adjustments is not None else [])
    adjust = defaultdict(Decimal)
    for item in adjustments:
        adjust[item.indicator] += item.amount
    volume = produced + adjust["volume"]
    revenue_total = revenue + adjust["revenue"]
    feed_total = feed_cost + adjust["feed_cost"]
    per_liter = (feed_total / volume).quantize(Decimal("0.0001"), ROUND_HALF_UP) if volume > 0 else None
    pending = []
    if missing_days:
        pending.append({"code": "days_without_milk", "count": len(missing_days), "message": f"{len(missing_days)} dia(s) sem lançamento de produção."})
    if unpriced:
        pending.append({"code": "collections_without_price", "count": unpriced, "message": f"{unpriced} coleta(s) sem preço."})
    if feed_without_cost:
        pending.append({"code": "feed_without_cost", "count": feed_without_cost, "message": f"{feed_without_cost} consumo(s) de ração sem custo apurado."})
    if volume <= 0:
        pending.append({"code": "volume_zero", "count": 0, "message": "Sem volume produzido: o custo por litro não é calculado."})
    return {
        "competence": start.strftime("%Y-%m"), "farm": {"id": str(farm.pk), "name": farm.name},
        "indicators": {
            "volume_liters": _money(volume), "produced_liters": _money(produced), "discarded_liters": _money(discarded),
            "revenue": _money(revenue_total), "feed_cost": _money(feed_total),
            "feed_cost_per_liter": str(per_liter) if per_liter is not None else None,
        },
        "computed": {"volume_liters": _money(produced), "revenue": _money(revenue), "feed_cost": _money(feed_cost)},
        "adjustments_total": {key: _money(value) for key, value in adjust.items()},
        "pending": pending, "missing_days": missing_days, "rules": RULES,
        "sources": {
            "production": [{"date": str(day), "liters": _money(item["liters"]), "discarded": _money(item["discarded"]), "sources": sorted(item["sources"])} for day, item in sorted(by_day.items())],
            "revenue": [{"id": str(row.pk), "date": str(row.date), "liters": _money(row.liters), "unit_price": str(row.unit_price) if row.unit_price is not None else None,
                         "amount": _money(row.amount) if row.amount is not None else None, "buyer": row.buyer, "document": row.document} for row in collections],
            "feed": [{"id": row["id"], "date": row["date"], "description": row["description"], "amount": row["amount"]} for row in feed_entries],
        },
    }


def describe(closing):
    adjustments = list(closing.adjustments.filter(removed_at__isnull=True).select_related("created_by").order_by("created_at"))
    values = closing.snapshot if closing.status == MilkMonthlyClosing.Status.CLOSED else compute(closing.organization, closing.farm, closing.competence, adjustments)
    return {
        "id": str(closing.pk), "status": closing.status, "status_display": closing.get_status_display(), "version": closing.version,
        "closed_at": closing.closed_at, "closed_by": closing.closed_by.full_name if closing.closed_by_id else None,
        "adjustments": [{"id": str(item.pk), "indicator": item.indicator, "indicator_display": item.get_indicator_display(), "amount": _money(item.amount),
                         "justification": item.justification, "created_by": item.created_by.full_name, "created_at": item.created_at} for item in adjustments],
        "history": [{key: entry.get(key) for key in ("version", "closed_at", "closed_by", "reopened_at", "reopened_by", "reopen_reason", "indicators")} for entry in closing.history],
        **values,
    }


def _locked(closing_id, organization):
    closing = MilkMonthlyClosing.objects.select_for_update().select_related("farm", "organization").filter(pk=closing_id, organization=organization).first()
    if closing is None:
        raise ValidationError({"detail": "Fechamento não encontrado."})
    return closing


def _check_version(closing, expected):
    if expected is not None and int(expected) != closing.version:
        raise ValidationError({"detail": "O fechamento mudou. Atualize antes de continuar."})


@transaction.atomic
def open_closing(organization, farm, competence):
    closing, _ = MilkMonthlyClosing.objects.get_or_create(organization=organization, farm=farm, competence=competence.replace(day=1))
    return closing


@transaction.atomic
def to_review(closing_id, organization, expected_version=None):
    closing = _locked(closing_id, organization)
    _check_version(closing, expected_version)
    if closing.status != MilkMonthlyClosing.Status.OPEN:
        raise ValidationError({"detail": "Só um fechamento aberto pode ir para revisão."})
    closing.status = MilkMonthlyClosing.Status.REVIEW
    closing.save(update_fields=["status", "updated_at"])
    return closing


@transaction.atomic
def add_adjustment(closing_id, organization, user, *, indicator, amount, justification):
    closing = _locked(closing_id, organization)
    if closing.status == MilkMonthlyClosing.Status.CLOSED:
        raise ValidationError({"detail": "Reabra o fechamento para ajustar valores."})
    if indicator not in MilkClosingAdjustment.Indicator.values:
        raise ValidationError({"indicator": "Indicador inválido."})
    if len(str(justification or "").strip()) < 10:
        raise ValidationError({"justification": "Explique o ajuste (mínimo de 10 caracteres)."})
    try:
        value = Decimal(str(amount)).quantize(CENT)
    except Exception as exc:  # noqa: BLE001
        raise ValidationError({"amount": "Informe um valor numérico."}) from exc
    if value == 0:
        raise ValidationError({"amount": "O ajuste não pode ser zero."})
    return MilkClosingAdjustment.objects.create(closing=closing, indicator=indicator, amount=value, justification=str(justification).strip()[:500], created_by=user)


@transaction.atomic
def remove_adjustment(closing_id, organization, adjustment_id):
    closing = _locked(closing_id, organization)
    if closing.status == MilkMonthlyClosing.Status.CLOSED:
        raise ValidationError({"detail": "Reabra o fechamento para remover ajustes."})
    closing.adjustments.filter(pk=adjustment_id, removed_at__isnull=True).update(removed_at=timezone.now())
    return closing


@transaction.atomic
def close(closing_id, organization, user, expected_version):
    closing = _locked(closing_id, organization)
    _check_version(closing, expected_version)
    if closing.status != MilkMonthlyClosing.Status.REVIEW:
        raise ValidationError({"detail": "Revise o fechamento antes de confirmar."})
    adjustments = list(closing.adjustments.filter(removed_at__isnull=True))
    values = compute(organization, closing.farm, closing.competence, adjustments)
    values["adjustments_snapshot"] = [{"indicator": item.indicator, "amount": _money(item.amount), "justification": item.justification} for item in adjustments]
    closing.snapshot = values
    closing.status = MilkMonthlyClosing.Status.CLOSED
    closing.closed_at, closing.closed_by = timezone.now(), user
    closing.save(update_fields=["snapshot", "status", "closed_at", "closed_by", "updated_at"])
    return closing


@transaction.atomic
def reopen(closing_id, organization, user, justification, expected_version):
    closing = _locked(closing_id, organization)
    _check_version(closing, expected_version)
    if closing.status != MilkMonthlyClosing.Status.CLOSED:
        raise ValidationError({"detail": "Só um fechamento confirmado pode ser reaberto."})
    if len(str(justification or "").strip()) < 10:
        raise ValidationError({"justification": "Explique a reabertura (mínimo de 10 caracteres)."})
    closing.history = [*closing.history, {
        "version": closing.version, "closed_at": closing.closed_at.isoformat() if closing.closed_at else None,
        "closed_by": closing.closed_by.full_name if closing.closed_by_id else None, "indicators": closing.snapshot.get("indicators"),
        "rules": closing.snapshot.get("rules"), "adjustments": closing.snapshot.get("adjustments_snapshot"),
        "reopened_at": timezone.now().isoformat(), "reopened_by": user.full_name, "reopen_reason": str(justification).strip()[:500],
    }]
    closing.status, closing.version = MilkMonthlyClosing.Status.OPEN, closing.version + 1
    closing.snapshot, closing.closed_at, closing.closed_by = {}, None, None
    closing.save(update_fields=["history", "status", "version", "snapshot", "closed_at", "closed_by", "updated_at"])
    return closing
