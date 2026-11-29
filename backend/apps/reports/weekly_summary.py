"""Weekly summary for the producer (plan section 12): one calculation for the Web and Mobile
screens and the weekly e-mail.

The week is the last complete Monday–Sunday in the organization timezone, compared with the
week before. Every highlight carries the link to its source or to the filtered list.
"""
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

LIMIT = 10


def week_bounds(today=None):
    today = today or timezone.localdate()
    end = today - timedelta(days=today.weekday() + 1)  # last Sunday
    start = end - timedelta(days=6)
    return start, end, start - timedelta(days=7), start - timedelta(days=1)


def _change(current, previous):
    if not previous:
        return None
    return float(((current - previous) / previous * 100).quantize(Decimal("0.1")))


def _milk(organization, farm, start, end):
    from apps.livestock.models import CattleMilkDailyTotal, CattleMilkRecord

    individual = CattleMilkRecord.objects.filter(animal__farm__organization=organization, date__range=(start, end))
    daily = CattleMilkDailyTotal.objects.filter(farm__organization=organization, date__range=(start, end))
    if farm:
        individual, daily = individual.filter(animal__farm=farm), daily.filter(farm=farm)
    days = set(individual.values_list("date", flat=True)) | set(daily.values_list("date", flat=True))
    liters = (individual.aggregate(total=Sum("liters"))["total"] or Decimal(0)) + (daily.aggregate(total=Sum("liters"))["total"] or Decimal(0))
    return liters, len(days)


def _harvest(organization, farm, start, end):
    from apps.crops.models import Harvest

    rows = Harvest.objects.filter(planting_cycle__organization=organization, harvest_date__range=(start, end))
    if farm:
        rows = rows.filter(planting_cycle__farm=farm)
    return rows.aggregate(total=Sum("yield_kg"))["total"] or Decimal(0)


def _piglets(organization, farm, start, end):
    from apps.livestock.models import Birth

    rows = Birth.objects.filter(female__farm__organization=organization, female__species__code="suinos", birth_date__range=(start, end))
    if farm:
        rows = rows.filter(female__farm=farm)
    return Decimal(rows.aggregate(total=Sum("live_born"))["total"] or 0)


def _consumption(organization, farm, start, end):
    from apps.inventory.models import MovimentacaoEstoque

    rows = MovimentacaoEstoque.objects.filter(item__organization=organization, tipo__in=["consumo", "saida"], data_movimentacao__date__range=(start, end))
    if farm:
        rows = rows.filter(Q(farm=farm) | Q(farm__isnull=True))
    totals = defaultdict(Decimal)
    names = {}
    for item_id, name, unit, quantity in rows.values_list("item_id", "item__nome", "item__unidade_medida", "quantidade"):
        totals[item_id] += quantity
        names[item_id] = (name, unit)
    return totals, names


def compute(user, farm_id=None, today=None):
    from apps.farms.models import Farm
    from apps.inventory.models import ItemEstoque
    from apps.livestock.models import CattleOccurrence
    from apps.tasks.models import Task

    if user.role not in ("admin", "manager") or not user.organization_id:
        raise PermissionDenied("Resumo semanal disponível ao gerente ou administrador.")
    organization = user.organization
    farm = None
    if farm_id:
        farm = Farm.objects.filter(pk=farm_id, organization=organization).first()
        if farm is None:
            raise ValidationError({"farm": "Escolha uma fazenda da organização."})
    start, end, previous_start, previous_end = week_bounds(today)
    farm_query = f"?farm={farm.pk}" if farm else ""
    notices = []

    liters, milk_days = _milk(organization, farm, start, end)
    previous_liters, previous_days = _milk(organization, farm, previous_start, previous_end)
    production = []
    if liters or previous_liters:
        production.append({"activity": "milk", "unit": "L", "current": str(liters), "previous": str(previous_liters), "change_percent": _change(liters, previous_liters),
                           "days_with_records": milk_days, "link": f"/home/seguimento/pecuaria-leiteira/leite{farm_query}"})
        if milk_days < 7 or previous_days < 7:
            notices.append("Há dias sem lançamento de leite em uma das semanas; a comparação pode estar incompleta.")
    # Other activities (plan section 12): harvested kg and live-born piglets, only when there is data.
    for activity, unit, source, link in (("crops", "kg", _harvest, "/home/plantacoes"), ("swine", "leitões", _piglets, "/home/seguimento/suinocultura")):
        current_value, previous_value = source(organization, farm, start, end), source(organization, farm, previous_start, previous_end)
        if current_value or previous_value:
            production.append({"activity": activity, "unit": unit, "current": str(current_value), "previous": str(previous_value),
                               "change_percent": _change(current_value, previous_value), "days_with_records": None, "link": f"{link}{farm_query}"})

    current, names = _consumption(organization, farm, start, end)
    previous, previous_names = _consumption(organization, farm, previous_start, previous_end)
    names.update({key: value for key, value in previous_names.items() if key not in names})
    consumption = sorted((
        {"item": str(item), "name": names[item][0], "unit": names[item][1], "current": str(current.get(item, Decimal(0))), "previous": str(previous.get(item, Decimal(0))),
         "change_percent": _change(current.get(item, Decimal(0)), previous.get(item, Decimal(0))), "link": f"/home/estoque/movimentacoes?item={item}",
         "_delta": abs(current.get(item, Decimal(0)) - previous.get(item, Decimal(0)))}
        for item in set(current) | set(previous)
    ), key=lambda row: row["_delta"], reverse=True)[:5]
    for row in consumption:
        row.pop("_delta")

    occurrences = CattleOccurrence.objects.filter(farm__organization=organization).select_related("task__assigned_to", "farm")
    if farm:
        occurrences = occurrences.filter(farm=farm)
    open_rows = occurrences.filter(resolved_at__isnull=True).order_by("date")
    occurrence_items = [{"id": str(row.pk), "date": str(row.date), "description": row.description[:160], "farm": row.farm.name,
                         "responsible": row.task.assigned_to.full_name if row.task_id and row.task.assigned_to_id else None, "new": start <= row.date <= end,
                         "link": "/home/seguimento/gado-de-corte/operacoes?tab=occurrences"} for row in open_rows[:LIMIT]]

    low_stock = []
    for item in ItemEstoque.objects.filter(organization=organization, ativo=True, estoque_minimo__gt=0).order_by("nome")[:200]:
        balance = item.estoque_atual
        if balance < item.estoque_minimo:
            low_stock.append({"id": str(item.pk), "name": item.nome, "unit": item.unidade_medida, "balance": str(balance), "minimum": str(item.estoque_minimo), "link": f"/home/estoque/produtos?item={item.pk}"})
    from apps.inventory.planned_purchases import open_by_item

    planned = {str(key): value for key, value in open_by_item(organization, [row["id"] for row in low_stock]).items()}
    for row in low_stock:
        purchase = planned.get(row["id"])
        row["planned_purchase"] = {"expected_date": str(purchase.data_prevista), "quantity": str(purchase.quantidade) if purchase.quantidade is not None else None} if purchase else None
    payables = []
    # Payables are financial data: managers and administrators only (already required above).
    if user.role in ("admin", "manager"):
        from apps.finance.models import Transaction

        upcoming = Transaction.objects.filter(organization=organization, category__category_type="expense", status="pending",
                                              due_date__range=(timezone.localdate(), timezone.localdate() + timedelta(days=7))).order_by("due_date")
        if farm:
            upcoming = upcoming.filter(Q(farm=farm) | Q(farm__isnull=True))
        payables = [{"id": str(row.pk), "description": row.description[:160], "due_date": str(row.due_date), "amount": str(row.amount), "link": "/home/financeiro"} for row in upcoming[:LIMIT]]

    tasks = Task.objects.filter(organization=organization, due_date__lt=timezone.localdate(), status__in=["open", "in_progress"]).select_related("assigned_to", "farm").order_by("due_date")
    if farm:
        tasks = tasks.filter(Q(farm=farm) | Q(farm__isnull=True))
    overdue = [{"id": str(row.pk), "title": row.title[:160], "due_date": str(row.due_date), "responsible": row.assigned_to.full_name if row.assigned_to_id else None,
                "link": f"/home/agenda?date={row.due_date}"} for row in tasks[:LIMIT]]

    return {
        "period": {"start": str(start), "end": str(end), "previous_start": str(previous_start), "previous_end": str(previous_end)},
        "farm": {"id": str(farm.pk), "name": farm.name} if farm else None, "notices": notices,
        "production": production, "consumption": consumption,
        "occurrences": {"new": occurrences.filter(date__range=(start, end)).count(), "open": open_rows.count(), "items": occurrence_items},
        "purchases": {"low_stock": low_stock[:LIMIT], "low_stock_total": len(low_stock), "payables": payables},
        "overdue_tasks": {"total": tasks.count(), "items": overdue},
    }


def as_text(summary):
    """Plain-text block for the weekly e-mail (same values as the screens)."""
    lines = [f"Semana de {summary['period']['start']} a {summary['period']['end']}"]
    labels = {"milk": "Leite", "crops": "Colheita", "swine": "Leitões nascidos vivos"}
    for row in summary["production"]:
        change = f" ({row['change_percent']:+.1f}%)" if row["change_percent"] is not None else ""
        lines.append(f"{labels.get(row['activity'], row['activity'])}: {row['current']} {row['unit']}{change}")
    for row in summary["consumption"]:
        lines.append(f"Consumo de {row['name']}: {row['current']} {row['unit']}")
    lines.append(f"Ocorrências abertas: {summary['occurrences']['open']} ({summary['occurrences']['new']} novas)")
    planned = sum(1 for row in summary["purchases"]["low_stock"] if row.get("planned_purchase"))
    lines.append(f"Itens abaixo do mínimo: {summary['purchases']['low_stock_total']} ({planned} com compra programada)")
    lines.append(f"Tarefas atrasadas: {summary['overdue_tasks']['total']}")
    return "\n".join(lines)
