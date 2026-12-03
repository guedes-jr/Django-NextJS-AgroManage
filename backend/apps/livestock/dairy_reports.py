"""Pecuária leiteira › Relatórios: one read model per tab (prototype fazenda_mais_demo (6) (1).html).

Scope is always the active dairy herd of the organization (optionally one farm) and the chosen period.
Money comes from the same sources as the dashboards: operational costs from ``cattle_cost_report``
restricted to the dairy purpose (feed, sanitary, treatments, vaccines, semen/protocols) and milk revenue
from the deliveries (collections) recorded in the tanks. Nothing here writes data.
"""
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import exceptions, serializers

from . import dairy_reproduction as repro
from .cattle_analytics import allocated_cost, cattle_cost_report
from .cattle_milk import milk_totals_covering
from .models import (
    Animal, AnimalBatch, Birth, CattleMilkDailyTotal, CattleMilkRecord, DairyMilkCostSetting, HealthRecord,
    HistoricoEvento, Mating, MilkTank, MilkTankMovement, MilkTankQuality,
)

ZERO = Decimal("0")
TABS = ("resumo", "indicadores", "custo", "vacas", "reproducao", "leite", "tanque", "alimentacao", "rebanho", "medicamentos")
PERIODS = {"30": 30, "90": 90, "365": 365, "all": None}
MILK_KG = Decimal("1.032")
MEDICINE_CATEGORIES = ("medicamento", "vacina", "medicamento_vacina", "semen")


class Query(serializers.Serializer):
    farm = serializers.UUIDField(required=False)
    period = serializers.ChoiceField(choices=list(PERIODS), default="90")
    # Vacas / Rebanho lists
    search = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    filter = serializers.ChoiceField(choices=["all", "lactating", "pregnant", "open", "inseminated", "dry", "heifers"], default="all")
    order = serializers.ChoiceField(choices=["name", "identifier", "dim", "milk", "open_days", "calvings"], default="name")
    page = serializers.IntegerField(min_value=1, default=1)


class CostInput(serializers.Serializer):
    farm = serializers.UUIDField(required=False, allow_null=True)
    labor = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=ZERO)
    energy = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=ZERO)
    veterinary = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=ZERO)
    maintenance = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=ZERO)
    other = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=ZERO)


def q2(value):
    return str(Decimal(value or 0).quantize(Decimal(".01")))


def ratio(numerator, denominator, scale=100, places=".1"):
    if not denominator:
        return None
    return str((Decimal(numerator) * scale / Decimal(denominator)).quantize(Decimal(places)))


def average(values, places=".1"):
    values = [Decimal(value) for value in values if value is not None]
    return str((sum(values) / len(values)).quantize(Decimal(places))) if values else None


def authorize(user):
    repro.authorize(user)
    if user.role not in {"admin", "manager"}:
        raise exceptions.PermissionDenied("Relatórios exigem gerente ou administrador.")


class Context:
    """Scope shared by every tab: herd, farm, period and the money sources."""

    def __init__(self, user, values):
        authorize(user)
        self.user, self.organization = user, user.organization
        self.farm = values.get("farm")
        if self.farm and not self.organization.farms.filter(pk=self.farm).exists():
            raise exceptions.NotFound()
        self.today = timezone.localdate()
        days = PERIODS[values["period"]]
        self.days = days
        self.start = self.today - timedelta(days=days - 1) if days else date(2000, 1, 1)
        self.end = self.today
        self.values = values
        self.animals = repro.segment(user, self.farm)
        self._costs = self._rows = None

    @property
    def period_days(self):
        if self.days:
            return self.days
        first = self.milk_days().order_by("date").values_list("date", flat=True).first()
        return max(1, (self.today - first).days + 1) if first else 1

    def rows(self):
        """Derived reproductive/lactation state of every female and calf (one pass, reused by tabs)."""
        if self._rows is None:
            self._rows = repro.derive(self.animals.filter(Q(gender="F") | Q(category="Bezerro")).select_related("farm", "batch", "breed", "cattle_profile"), self.today)
        return self._rows

    def costs(self):
        if self._costs is None:
            self._costs = cattle_cost_report(self.organization, start=self.start, end=self.end, farm=self.farm, exact_purposes=["dairy"])
        return self._costs

    def cost(self, *sources):
        totals = self.costs()["totals"]
        return sum((Decimal(totals.get(source, "0")) for source in sources), ZERO)

    def tanks(self):
        tanks = MilkTank.objects.filter(farm__organization=self.organization)
        return tanks.filter(farm_id=self.farm) if self.farm else tanks

    def tank_stock(self):
        """Current balance and capacity of the active tanks (same ledger as the Tanque de leite page)."""
        from .milk_tanks import tanks as with_balance
        rows = with_balance(self.organization).filter(is_active=True)
        if self.farm:
            rows = rows.filter(farm_id=self.farm)
        rows = list(rows)
        return sum((Decimal(row.balance_liters) for row in rows), ZERO), sum((row.capacity_liters for row in rows), ZERO)

    def deliveries(self):
        return MilkTankMovement.objects.filter(tank__in=self.tanks(), kind="collection", cancelled_at__isnull=True, date__range=(self.start, self.end))

    def revenue(self):
        data = self.deliveries().aggregate(total_value=Sum("amount"), total_liters=Sum("liters"), deliveries=Count("id"),
                                           priced=Sum("liters", filter=Q(unit_price__isnull=False)))
        data["value"] = data["total_value"]
        return {"value": data["value"] or ZERO, "liters": data["total_liters"] or ZERO, "count": data["deliveries"],
                "average_price": (data["value"] / data["priced"]).quantize(Decimal(".0001")) if data["value"] and data["priced"] else None}

    def milk_records(self):
        return CattleMilkRecord.objects.filter(animal__in=Animal.objects.filter(farm__organization=self.organization, species__code="bovinos", **({"farm_id": self.farm} if self.farm else {})), date__range=(self.start, self.end))

    def milk_days(self):
        totals = CattleMilkDailyTotal.objects.filter(farm__organization=self.organization)
        return totals.filter(farm_id=self.farm) if self.farm else totals

    def production(self):
        """Produced and discarded liters in the period (individual milkings + farm totals, never mixed)."""
        records = self.milk_records().aggregate(produced=Sum("liters"), discarded=Sum("discarded_liters"), days=Count("date", distinct=True))
        totals = milk_totals_covering(self.milk_days(), self.start, self.end).filter(date__lte=self.end).aggregate(produced=Sum("liters"), discarded=Sum("discarded_liters"), days=Count("date", distinct=True))
        return {"liters": (records["produced"] or ZERO) + (totals["produced"] or ZERO),
                "discarded": (records["discarded"] or ZERO) + (totals["discarded"] or ZERO),
                "days": (records["days"] or 0) + (totals["days"] or 0)}

    def feeds(self):
        """Feed consumption allocated to the dairy herd (same rule as cattle_cost_report)."""
        from apps.inventory.models import ConsumoRacao
        batches = AnimalBatch.objects.filter(farm__organization=self.organization, species__code="bovinos", cattle_purpose="dairy")
        animals = Animal.objects.filter(farm__organization=self.organization, species__code="bovinos", cattle_purpose="dairy")
        if self.farm:
            batches, animals = batches.filter(farm_id=self.farm), animals.filter(farm_id=self.farm)
        selected = set(animals.values_list("pk", flat=True))
        rows = ConsumoRacao.objects.filter(organization=self.organization, data_inicio__range=(self.start, self.end)).filter(
            Q(lote_animal__in=batches) | Q(animais__in=animals)).distinct().select_related("item_estoque", "lote_animal").prefetch_related("animais")
        result = []
        for row in rows:
            participants = [animal.pk for animal in row.animais.all()]
            cost = allocated_cost(row.custo_total, participants, selected) if participants else row.custo_total
            share = (Decimal(len([pk for pk in participants if pk in selected])) / len(participants)) if participants else Decimal(1)
            result.append({"row": row, "cost": cost or ZERO, "kg": (row.quantidade * share).quantize(Decimal(".01"))})
        return result

    def other_costs(self):
        setting = DairyMilkCostSetting.objects.filter(organization=self.organization, farm_id=self.farm).first()
        fields = ["labor", "energy", "veterinary", "maintenance", "other"]
        monthly = {field: getattr(setting, field) if setting else ZERO for field in fields}
        return monthly, sum(monthly.values(), ZERO) * Decimal(self.period_days) / Decimal(30)


def header(ctx):
    counts = ctx.animals.aggregate(total=Count("pk"), **{key: Count("pk", filter=query) for key, query in repro.cattle_reproduction_groups().items()})
    cows = ctx.animals.filter(gender="F", category__in=["Vaca", "Matriz"]).count()
    pregnant_cows = ctx.animals.filter(gender="F", category__in=["Vaca", "Matriz"], reproductive_status="gestante").count()
    return {"animals": counts["total"], "lactating": counts["lactating"], "pregnant": counts["pregnant"], "cows": cows,
            "pregnant_cows": pregnant_cows, "pregnancy_rate": ratio(pregnant_cows, cows),
            "period": {"start": ctx.start.isoformat() if ctx.days else None, "end": ctx.end.isoformat(), "days": ctx.days}}


def composition(ctx):
    groups = repro.cattle_reproduction_groups()
    cows = groups["cows"]
    data = ctx.animals.aggregate(
        lactating=Count("pk", filter=cows & groups["lactating"]), dry=Count("pk", filter=groups["dry"]),
        other=Count("pk", filter=cows & ~groups["lactating"] & ~groups["dry"]), heifers=Count("pk", filter=groups["heifers"]),
        calves=Count("pk", filter=Q(category="Bezerro")), bulls=Count("pk", filter=Q(category="Touro") | Q(gender="M", category__in=["Reprodutor"])),
    )
    return [{"key": key, "count": data[key]} for key in ["lactating", "dry", "other", "heifers", "calves", "bulls"]]


def monthly(ctx, months=6):
    """Last ``months`` calendar months: inseminations, confirmed pregnancies and births of the herd."""
    first = (ctx.today.replace(day=1) - timedelta(days=31 * (months - 1))).replace(day=1)
    ids = ctx.animals.values("pk")
    keys = []
    cursor = first
    while cursor <= ctx.today and len(keys) < months:
        keys.append(cursor.strftime("%Y-%m"))
        cursor = (cursor + timedelta(days=32)).replace(day=1)
    buckets = {key: {"month": key, "inseminations": 0, "pregnancies": 0, "births": 0} for key in keys}
    for day, status in Mating.objects.filter(female_id__in=ids, mating_date__gte=first).values_list("mating_date", "status"):
        key = day.strftime("%Y-%m")
        if key in buckets:
            buckets[key]["inseminations"] += 1
            buckets[key]["pregnancies"] += status == Mating.Status.CONFIRMED
    for (day,) in Birth.objects.filter(female_id__in=ids, birth_date__gte=first).values_list("birth_date"):
        key = day.strftime("%Y-%m")
        if key in buckets:
            buckets[key]["births"] += 1
    return list(buckets.values())


def reproduction_period(ctx):
    ids = ctx.animals.values("pk")
    matings = Mating.objects.filter(female_id__in=ids, mating_date__range=(ctx.start, ctx.end))
    events = HistoricoEvento.objects.filter(matriz_id__in=ids, data_evento__range=(ctx.start, ctx.end))
    return {
        "inseminations": matings.count(),
        "confirmed": matings.filter(status=Mating.Status.CONFIRMED).count(),
        "empty": matings.filter(status=Mating.Status.FAILED).count(),
        "births": Birth.objects.filter(female_id__in=ids, birth_date__range=(ctx.start, ctx.end)).count(),
        "losses": events.filter(tipo_evento=repro.LOSS_EVENT).count(),
        "dry_offs": events.filter(tipo_evento=repro.DRY_EVENT).count(),
    }


def money(ctx):
    revenue = ctx.revenue()
    feed = ctx.cost("feed")
    reproduction = ctx.cost("semen")
    medicines = ctx.cost("sanitary", "health", "vaccine")
    kg = sum((row["kg"] for row in ctx.feeds()), ZERO)
    return {"revenue": q2(revenue["value"]), "sold_liters": q2(revenue["liters"]), "deliveries": revenue["count"],
            "average_price": None if revenue["average_price"] is None else str(revenue["average_price"]),
            "feed_cost": q2(feed), "feed_kg": q2(kg), "reproduction_cost": q2(reproduction),
            "reproduction_entries": sum(1 for row in ctx.costs()["entries"] if row["source"] == "semen"),
            "medicine_cost": q2(medicines), "margin": q2(revenue["value"] - feed - reproduction - medicines),
            "missing_cost_count": ctx.costs()["missing_cost_count"]}


def resumo(ctx):
    summary = repro.summary(ctx.user, ctx.farm)
    alerts = sum(item["count"] for item in summary["alerts"])
    return {"composition": composition(ctx), "monthly": monthly(ctx), "reproduction": reproduction_period(ctx),
            "money": money(ctx), "attention": {"overdue": alerts},
            "herd": {"cows": ctx.animals.filter(gender="F", category__in=["Vaca", "Matriz"]).count(),
                     "heifers": ctx.animals.filter(category="Novilha").count()}}


def _open_days(row):
    """Days open: calving to conception for pregnant cows, calving to today for open ones."""
    if not row.last_calving:
        return None
    if row.gestation_days is not None and row.expected_birth:
        conception = row.expected_birth - timedelta(days=283)
        return max(0, (conception - row.last_calving).days)
    if row.lactating:
        return row.dim
    return None


def _status(value, low=None, high=None, inverse=False):
    if value is None:
        return "no_data"
    value = Decimal(value)
    if low is not None and value < Decimal(low):
        return "attention"
    if high is not None and value > Decimal(high):
        return "attention"
    return "good"


def indicadores(ctx):
    rows = ctx.rows()
    cows = [row for row in rows if row.animal.category in ("Vaca", "Matriz")]
    lactating = [row for row in cows if row.lactating]
    pregnant = [row for row in cows if row.animal.reproductive_status == "gestante"]
    period = reproduction_period(ctx)
    indices = repro.indices(ctx.user, ctx.farm, ctx.today)
    diagnosed = period["confirmed"] + period["empty"]
    services = Decimal(period["inseminations"]) / period["confirmed"] if period["confirmed"] else None
    first_service = []
    for row in cows:
        if row.last_calving:
            first = Mating.objects.filter(female=row.animal, mating_date__gte=row.last_calving).order_by("mating_date").values_list("mating_date", flat=True).first()
            if first:
                first_service.append((first - row.last_calving).days)
    eligible = [row for row in lactating if row.dim and row.dim >= 50 and row.animal.reproductive_status not in ("coberta", "gestante")]
    served = Mating.objects.filter(female_id__in=[row.animal.pk for row in eligible], mating_date__range=(ctx.start, ctx.end)).values("female_id").distinct().count()
    open_long = sum(1 for row in lactating if row.dim and row.dim > 100 and row.animal.reproductive_status not in ("coberta", "gestante"))
    losses_rate = ratio(period["losses"], period["births"] + period["losses"])
    phases = [("0-60", 0, 60), ("61-150", 61, 150), ("151-250", 151, 250), ("251-305", 251, 305), ("305+", 306, 100000)]
    del_rows = []
    for key, low, high in phases:
        group = [row for row in lactating if row.dim is not None and low <= row.dim <= high]
        del_rows.append({"phase": key, "cows": len(group), "share": ratio(len(group), len(lactating)),
                         "milk": average([row.milk_today for row in group if row.milk_today])})
    production = ctx.production()
    per_day = (production["liters"] / production["days"]).quantize(Decimal(".1")) if production["days"] else None
    milked_today = [row for row in lactating if row.milk_today]
    per_cow = average([row.milk_today for row in milked_today])
    first_calvings = []
    for row in cows:
        first = Birth.objects.filter(female=row.animal).order_by("birth_date").values_list("birth_date", flat=True).first()
        if first and row.animal.birth_date:
            first_calvings.append(Decimal((first - row.animal.birth_date).days) / Decimal("30.4"))
    year = ctx.today - timedelta(days=365)
    culled = Animal.objects.filter(farm__organization=ctx.organization, species__code="bovinos", cattle_purpose="dairy", category__in=["Vaca", "Matriz"],
                                   status__in=["sold", "dead"], updated_at__date__gte=year, **({"farm_id": ctx.farm} if ctx.farm else {})).count()
    calves_dead = Animal.objects.filter(farm__organization=ctx.organization, species__code="bovinos", cattle_purpose="dairy", category="Bezerro", status="dead",
                                        updated_at__date__range=(ctx.start, ctx.end), **({"farm_id": ctx.farm} if ctx.farm else {})).count()
    calves_alive = ctx.animals.filter(category="Bezerro").count()
    quality = MilkTankQuality.objects.filter(tank__in=ctx.tanks(), date__range=(ctx.start, ctx.end))
    q = quality.aggregate(scc_sum=Sum("scc"), scc_n=Count("scc"), tbc_sum=Sum("tbc"), tbc_n=Count("tbc"), fat=Sum("fat_percent"), fat_n=Count("fat_percent"), protein=Sum("protein_percent"), protein_n=Count("protein_percent"))
    q["scc"], q["tbc"] = q["scc_sum"], q["tbc_sum"]
    mean = lambda total, n: (Decimal(total) / n).quantize(Decimal(".01")) if n else None
    mastitis = HealthRecord.objects.filter(animal__in=ctx.animals, application_date__range=(ctx.start, ctx.end), description__icontains="mastite").count()
    m = money(ctx)
    other_monthly, other = ctx.other_costs()
    feed_cost = Decimal(m["feed_cost"])
    liters = production["liters"]
    total_cost = feed_cost + Decimal(m["reproduction_cost"]) + Decimal(m["medicine_cost"]) + other
    price = Decimal(m["average_price"]) if m["average_price"] else None
    feed_per_liter = (feed_cost / liters).quantize(Decimal(".01")) if liters else None
    pregnancy_rate = ratio(len(pregnant), len(cows))
    conception = ratio(period["confirmed"], diagnosed)
    service_rate = ratio(served, len(eligible))
    lactating_share = ratio(len(lactating), len(cows))
    dry = [row for row in cows if not row.lactating and row.dry_off_date]
    dry_share = ratio(len(dry), len(cows))
    discard_share = ratio(production["discarded"], production["liters"])
    days_open = indices["days_open"]["value"] if isinstance(indices.get("days_open"), dict) else None
    calving_interval = indices["calving_interval"]["value"] if isinstance(indices.get("calving_interval"), dict) else None
    margin_liter = ((price - feed_per_liter).quantize(Decimal(".01")) if price is not None and feed_per_liter is not None
                    else (-feed_per_liter if feed_per_liter is not None else None))

    def item(key, value, target, status, unit=""):
        return {"key": key, "value": None if value is None else str(value), "unit": unit, "target": target, "status": status}

    sections = [
        {"key": "reproduction", "rows": [
            item("pregnancy_rate", pregnancy_rate, "45", _status(pregnancy_rate, low=45), "%"),
            item("conception", conception, "50", _status(conception, low=50), "%"),
            item("services_per_conception", None if services is None else services.quantize(Decimal(".1")), "2", _status(services, high=2)),
            item("service_rate", service_rate, "60", _status(service_rate, low=60), "%"),
            item("days_open", days_open, "120", _status(days_open, high=120), "days"),
            item("first_service", average(first_service, "1"), "50-85", _status(average(first_service, "1"), low=50, high=85), "days"),
            item("calving_interval", calving_interval, "420", _status(calving_interval, high=420), "days"),
            item("open_over_100", open_long, "0", "good" if not open_long else "attention"),
            item("losses", losses_rate, "5", _status(losses_rate, high=5), "%"),
            item("births", period["births"], None, "follow"),
        ]},
        {"key": "production", "rows": [
            item("milk_per_day", per_day, None, "follow", "L"),
            item("milk_per_cow", per_cow, "15", _status(per_cow, low=15), "L/day"),
            item("discarded", discard_share, "3", _status(discard_share, high=3), "%"),
            item("lactating_share", lactating_share, "80", _status(lactating_share, low=80), "%"),
            item("dry_share", dry_share, "12-18", "follow", "%"),
            item("average_dim", average([row.dim for row in lactating if row.dim is not None], "1"), "150-200", "follow", "days"),
            item("calvings_per_cow", average([row.lactation_number for row in cows]), "2.5-3.5", "follow"),
            item("age_first_calving", average(first_calvings), "30", _status(average(first_calvings), high=30), "months"),
            item("cull_rate", ratio(culled, len(cows) + culled), "30", _status(ratio(culled, len(cows) + culled), high=30), "%"),
            item("calf_mortality", ratio(calves_dead, calves_alive + calves_dead), "5", _status(ratio(calves_dead, calves_alive + calves_dead), high=5), "%"),
        ]},
        {"key": "quality", "rows": [
            item("scc", mean(q["scc"], q["scc_n"]), "200000", _status(mean(q["scc"], q["scc_n"]), high=200000)),
            item("tbc", mean(q["tbc"], q["tbc_n"]), "100000", _status(mean(q["tbc"], q["tbc_n"]), high=100000)),
            item("fat", mean(q["fat"], q["fat_n"]), "3.5", _status(mean(q["fat"], q["fat_n"]), low=Decimal("3.5")), "%"),
            item("protein", mean(q["protein"], q["protein_n"]), "3.1", _status(mean(q["protein"], q["protein_n"]), low=Decimal("3.1")), "%"),
            item("mastitis", mastitis, "2", "good" if not lactating or Decimal(mastitis) * 100 / len(lactating) < 2 else "attention"),
        ]},
        {"key": "cost", "rows": [
            item("cost_per_liter", (total_cost / liters).quantize(Decimal(".01")) if liters else None, None, "no_data" if not liters else ("good" if price and total_cost / liters < price else "attention"), "R$"),
            item("price_per_liter", None if price is None else price.quantize(Decimal(".01")), None, "follow", "R$"),
            item("feed_per_liter", feed_per_liter, None, "follow" if price is None or feed_per_liter is None else ("good" if feed_per_liter < price / 2 else "attention"), "R$"),
            item("margin_per_liter", margin_liter, "0", _status(margin_liter, low=Decimal("0.01")), "R$"),
            item("revenue", m["revenue"], None, "follow", "R$"),
            item("reproduction_cost", m["reproduction_cost"], None, "follow", "R$"),
        ]},
    ]
    attention = [row for section in sections for row in section["rows"] if row["status"] == "attention"]
    return {
        "tiles": {"pregnancy_rate": pregnancy_rate, "pregnant": len(pregnant), "cows": len(cows), "conception": conception,
                  "average_dim": average([row.dim for row in lactating if row.dim is not None], "1"), "milk_per_cow": per_cow,
                  "scc": None if mean(q["scc"], q["scc_n"]) is None else str(mean(q["scc"], q["scc_n"])), "days_open": days_open},
        "quick": attention[:6], "sections": sections, "lactation_phases": del_rows,
        "over_305": sum(1 for row in lactating if row.dim and row.dim > 305),
        "other_costs_monthly": {key: q2(value) for key, value in other_monthly.items()},
    }


def custo(ctx):
    m = money(ctx)
    monthly_values, other = ctx.other_costs()
    production = ctx.production()
    liters = production["liters"]
    feed, repro_med = Decimal(m["feed_cost"]), Decimal(m["reproduction_cost"]) + Decimal(m["medicine_cost"])
    total = feed + repro_med + other
    per = lambda value: q2(value / liters) if liters else None
    cost_liter = (total / liters) if liters else None
    price = Decimal(m["average_price"]) if m["average_price"] else None
    return {
        "monthly_costs": {key: q2(value) for key, value in monthly_values.items()}, "period_days": ctx.period_days,
        "liters": q2(liters),
        "cost_per_liter": None if cost_liter is None else q2(cost_liter),
        "cost_per_kg": None if cost_liter is None else q2(cost_liter / MILK_KG),
        "price": None if price is None else q2(price),
        "profit_per_liter": None if price is None or cost_liter is None else q2(price - cost_liter),
        "rows": [
            {"key": "feed", "value": q2(feed), "per_liter": per(feed)},
            {"key": "reproduction_medicines", "value": q2(repro_med), "per_liter": per(repro_med)},
            {"key": "other", "value": q2(other), "per_liter": per(other)},
            {"key": "total", "value": q2(total), "per_liter": per(total)},
        ],
        "can_calculate": bool(liters) and price is not None,
    }


def save_costs(user, values):
    authorize(user)
    farm = values.get("farm")
    if farm and not user.organization.farms.filter(pk=farm).exists():
        raise exceptions.NotFound()
    setting, _ = DairyMilkCostSetting.objects.get_or_create(organization=user.organization, farm_id=farm)
    for key in ["labor", "energy", "veterinary", "maintenance", "other"]:
        setattr(setting, key, values[key])
    setting.updated_by = user
    setting.save()
    return {key: q2(getattr(setting, key)) for key in ["labor", "energy", "veterinary", "maintenance", "other"]}


def _cow_row(row, today, matings_since):
    animal = row.animal
    profile = getattr(animal, "cattle_profile", None)
    age = lambda start: None if not start else {"years": (today - start).days // 365, "months": ((today - start).days % 365) // 30}
    return {"id": str(animal.pk), "identifier": animal.identifier, "name": getattr(profile, "name", "") or "",
            "category": animal.category, "situation": row.situation, "lactating": row.lactating,
            "reproductive_status": animal.reproductive_status, "expected_birth": row.expected_birth.isoformat() if row.expected_birth else None,
            "gestation_days": row.gestation_days, "age": age(animal.birth_date), "on_farm": age(animal.entry_date or animal.birth_date),
            "calvings": row.lactation_number, "dim": row.dim, "milk_today": None if row.milk_today is None else q2(row.milk_today),
            "open_days": _open_days(row), "inseminations": matings_since.get(animal.pk, 0) if row.last_calving else None,
            "batch": animal.batch.name if animal.batch_id else "", "breed": animal.breed.name if animal.breed_id else ""}


def vacas(ctx, page_size=25):
    rows = [row for row in ctx.rows() if row.animal.category in ("Vaca", "Matriz", "Novilha")]
    matings_since = Counter()
    for row in rows:
        if row.last_calving:
            matings_since[row.animal.pk] = Mating.objects.filter(female=row.animal, mating_date__gte=row.last_calving).count()
    data = [_cow_row(row, ctx.today, matings_since) for row in rows]
    cows = [item for item in data if item["category"] in ("Vaca", "Matriz")]
    lactating = [item for item in cows if item["lactating"]]
    tiles = {"cows": len(cows), "lactating": len(lactating), "dry": len(cows) - len(lactating),
             "calvings_per_cow": average([item["calvings"] for item in cows]),
             "average_dim": average([item["dim"] for item in lactating if item["dim"] is not None], "1"),
             "milk_today": average([item["milk_today"] for item in lactating if item["milk_today"]]),
             "open_days": average([item["open_days"] for item in cows if item["open_days"] is not None], "1")}
    values = ctx.values
    search = values["search"].strip().lower()
    filters = {
        "all": lambda item: True, "lactating": lambda item: item["lactating"],
        "pregnant": lambda item: item["reproductive_status"] == "gestante", "inseminated": lambda item: item["reproductive_status"] == "coberta",
        "open": lambda item: item["category"] != "Novilha" and item["reproductive_status"] not in ("gestante", "coberta"),
        "dry": lambda item: item["category"] != "Novilha" and not item["lactating"], "heifers": lambda item: item["category"] == "Novilha",
    }
    listed = [item for item in data if filters[values["filter"]](item) and (not search or search in item["identifier"].lower() or search in item["name"].lower())]
    keys = {"name": lambda item: (item["name"] or item["identifier"]).lower(), "identifier": lambda item: item["identifier"],
            "dim": lambda item: -(item["dim"] or -1), "milk": lambda item: -Decimal(item["milk_today"] or -1),
            "open_days": lambda item: -(item["open_days"] or -1), "calvings": lambda item: -(item["calvings"] or 0)}
    listed.sort(key=keys[values["order"]])
    start = (values["page"] - 1) * page_size
    return {"tiles": tiles, "count": len(listed), "page": values["page"], "next": start + page_size < len(listed), "results": listed[start:start + page_size]}


def reproducao(ctx):
    rows = ctx.rows()
    cows = [row for row in rows if row.animal.category in ("Vaca", "Matriz")]
    period = reproduction_period(ctx)
    indices = repro.indices(ctx.user, ctx.farm, ctx.today)
    status = Counter(row.animal.reproductive_status for row in rows if row.animal.category in ("Vaca", "Matriz", "Novilha"))
    in_protocol = sum(1 for row in rows if row.protocol)
    in_heat = sum(1 for row in rows if row.in_heat)
    sires = Counter()
    for mating in Mating.objects.filter(female_id__in=ctx.animals.values("pk"), mating_date__range=(ctx.start, ctx.end)).select_related("sire"):
        sires[(mating.sire.identifier if mating.sire_id else mating.sire_info) or ""] += 1
    horizon = ctx.today + timedelta(days=90)
    expected = sorted((row for row in rows if row.expected_birth and ctx.today <= row.expected_birth <= horizon), key=lambda row: row.expected_birth)
    return {
        "tiles": {"pregnancy_rate": ratio(sum(1 for row in cows if row.animal.reproductive_status == "gestante"), len(cows)),
                  "pregnant": sum(1 for row in cows if row.animal.reproductive_status == "gestante"), "cows": len(cows),
                  "conception": ratio(period["confirmed"], period["confirmed"] + period["empty"]), **period,
                  "services_per_pregnancy": str((Decimal(period["inseminations"]) / period["confirmed"]).quantize(Decimal(".1"))) if period["confirmed"] else None,
                  "days_open": indices["days_open"]["value"] if isinstance(indices.get("days_open"), dict) else None,
                  "losses_share": ratio(period["losses"], period["births"] + period["losses"])},
        "progress": {"open": status["vazia"] + status["pronta"] + status["em_preparo"] + status["aguardando_cobertura"],
                     "protocol": in_protocol, "heat": in_heat, "awaiting_exam": status["coberta"], "pregnant": status["gestante"]},
        "monthly": monthly(ctx),
        "sires": [{"name": name, "count": count} for name, count in sires.most_common(8)],
        "procedures": reproducao_procedures(ctx),
        "expected_births": [{"id": str(row.animal.pk), "identifier": row.animal.identifier, "name": getattr(getattr(row.animal, "cattle_profile", None), "name", "") or "",
                             "date": row.expected_birth.isoformat(), "days": (row.expected_birth - ctx.today).days} for row in expected],
    }


def leite(ctx):
    last = ctx.milk_records().order_by("-date").values_list("date", flat=True).first()
    day = last or ctx.today
    records = CattleMilkRecord.objects.filter(animal__in=ctx.animals, date=day).select_related("animal", "animal__cattle_profile")
    per_cow = defaultdict(lambda: {"morning": ZERO, "afternoon": ZERO, "evening": ZERO, "discarded": ZERO})
    animals = {}
    for record in records:
        per_cow[record.animal_id][record.session] += record.liters
        per_cow[record.animal_id]["discarded"] += record.discarded_liters
        animals[record.animal_id] = record.animal
    rows = []
    for animal_id, values in per_cow.items():
        animal = animals[animal_id]
        total = values["morning"] + values["afternoon"] + values["evening"]
        rows.append({"id": str(animal_id), "identifier": animal.identifier, "name": getattr(getattr(animal, "cattle_profile", None), "name", "") or "",
                     **{key: q2(value) for key, value in values.items()}, "total": q2(total)})
    rows.sort(key=lambda row: -Decimal(row["total"]))
    produced = sum((Decimal(row["total"]) for row in rows), ZERO)
    discarded = sum((Decimal(row["discarded"]) for row in rows), ZERO)
    lactating = ctx.animals.filter(repro.cattle_reproduction_groups()["lactating"]).count()
    balance, capacity = ctx.tank_stock()
    production = ctx.production()
    revenue = ctx.revenue()
    return {
        "day": day.isoformat(),
        "tiles": {"produced": q2(produced), "discarded": q2(discarded), "milked": len(rows), "lactating": lactating,
                  "per_cow": q2(produced / len(rows)) if rows else None, "tank": q2(balance), "tank_share": ratio(balance, capacity, places="1")},
        "top": rows[:8],
        "reconciliation": {"produced": q2(production["liters"]), "discarded": q2(production["discarded"]),
                           "to_tank": q2(production["liters"] - production["discarded"]), "sold": q2(revenue["liters"]), "stock": q2(balance)},
        "rows": sorted(rows, key=lambda row: row["identifier"]),
        "has_evening": any(Decimal(row["evening"]) for row in rows),
    }


def tanque(ctx):
    balance, _ = ctx.tank_stock()
    latest = MilkTankQuality.objects.filter(tank__in=ctx.tanks()).order_by("-date", "-created_at").first()
    revenue = ctx.revenue()
    deliveries = ctx.deliveries().select_related("tank").order_by("-date", "-created_at")
    discards = MilkTankMovement.objects.filter(delivery__in=deliveries, cancelled_at__isnull=True).aggregate(total=Sum("liters"))["total"] or ZERO
    by_day = defaultdict(lambda: ZERO)
    for day, liters in deliveries.values_list("date", "liters"):
        by_day[day] += liters
    quality = MilkTankQuality.objects.filter(tank__in=ctx.tanks(), date__range=(ctx.start, ctx.end)).select_related("tank").order_by("-date")[:20]
    return {
        "tiles": {"tank": q2(balance), "temperature": None if not latest or latest.temperature_c is None else str(latest.temperature_c),
                  "sold": q2(revenue["liters"]), "deliveries": revenue["count"], "revenue": q2(revenue["value"]),
                  "average_price": None if revenue["average_price"] is None else q2(revenue["average_price"]), "discarded": q2(discards)},
        "per_delivery": [{"date": day.isoformat(), "liters": q2(liters)} for day, liters in sorted(by_day.items())[-20:]],
        "quality": [{"date": row.date.isoformat(), "tank": row.tank.name, "scc": row.scc, "tbc": row.tbc, "fat": None if row.fat_percent is None else str(row.fat_percent),
                     "protein": None if row.protein_percent is None else str(row.protein_percent), "temperature": None if row.temperature_c is None else str(row.temperature_c),
                     "antibiotics": row.antibiotics} for row in quality],
        "deliveries": [{"date": row.date.isoformat(), "buyer": row.buyer, "liters": q2(row.liters), "price": None if row.unit_price is None else str(row.unit_price),
                        "amount": None if row.amount is None else q2(row.amount)} for row in deliveries[:50]],
    }


def alimentacao(ctx):
    from apps.inventory.models import ItemEstoque
    feeds = ctx.feeds()
    kg = sum((row["kg"] for row in feeds), ZERO)
    cost = ctx.cost("feed")
    production = ctx.production()
    by_feed = defaultdict(lambda: {"kg": ZERO, "cost": ZERO})
    by_target = defaultdict(lambda: defaultdict(lambda: ZERO))
    for item in feeds:
        row = item["row"]
        by_feed[row.item_estoque.nome]["kg"] += item["kg"]
        by_feed[row.item_estoque.nome]["cost"] += item["cost"]
        target = row.lote_animal.name if row.lote_animal_id else (row.categoria_destino or "Animais selecionados")
        by_target[target][row.item_estoque.nome] += item["kg"]
    items = ItemEstoque.objects.filter(organization=ctx.organization, ativo=True, categoria="racao").filter(Q(segmento="") | Q(segmento="pecuaria-leiteira"))
    restock = []
    for item in items.order_by("nome"):
        stock = item.estoque_atual
        if stock < item.estoque_minimo:
            restock.append({"name": item.nome, "stock": q2(stock), "minimum": q2(item.estoque_minimo), "unit": item.unidade_medida})
    return {
        "tiles": {"kg": q2(kg), "cost": q2(cost), "cost_per_liter": q2(cost / production["liters"]) if production["liters"] else None, "entries": len(feeds)},
        "by_feed": [{"name": name, "kg": q2(value["kg"]), "cost": q2(value["cost"])} for name, value in sorted(by_feed.items(), key=lambda item: -item[1]["kg"])],
        "by_target": [{"target": target, "feeds": [{"name": name, "kg": q2(value)} for name, value in feeds_.items()]} for target, feeds_ in by_target.items()],
        "restock": restock,
    }


def rebanho(ctx, page_size=25):
    groups = repro.cattle_reproduction_groups()
    counts = ctx.animals.aggregate(cows=Count("pk", filter=groups["cows"]), lactating=Count("pk", filter=groups["cows"] & groups["lactating"]),
                                   heifers=Count("pk", filter=groups["heifers"]), calves=Count("pk", filter=Q(category="Bezerro")),
                                   bulls=Count("pk", filter=Q(category="Touro")), pregnant=Count("pk", filter=groups["cows"] & groups["pregnant"]))
    by_batch = [{"name": row["batch__name"] or "", "count": row["n"]} for row in ctx.animals.values("batch__name").annotate(n=Count("pk")).order_by("batch__name")]
    by_breed = [{"name": row["breed__name"] or "", "count": row["n"]} for row in ctx.animals.values("breed__name").annotate(n=Count("pk")).order_by("-n")]
    situations = {row.animal.pk: row.situation for row in ctx.rows()}
    animals = ctx.animals.select_related("batch", "breed", "cattle_profile").order_by("category", "identifier")
    search = ctx.values["search"].strip()
    if search:
        animals = animals.filter(Q(identifier__icontains=search) | Q(cattle_profile__name__icontains=search))
    total = animals.count()
    start = (ctx.values["page"] - 1) * page_size
    rows = [{"id": str(animal.pk), "category": animal.category, "identifier": animal.identifier, "name": getattr(getattr(animal, "cattle_profile", None), "name", "") or "",
             "breed": animal.breed.name if animal.breed_id else "", "batch": animal.batch.name if animal.batch_id else "",
             "situation": situations.get(animal.pk) or ("male" if animal.gender == "M" else "open")} for animal in animals[start:start + page_size]]
    return {"tiles": {**counts, "dry": counts["cows"] - counts["lactating"], "pregnant_share": ratio(counts["pregnant"], counts["cows"])},
            "by_batch": by_batch, "by_breed": by_breed, "count": total, "page": ctx.values["page"], "next": start + page_size < total, "results": rows}


def medicamentos(ctx):
    from apps.inventory.models import ItemEstoque, MovimentacaoEstoque
    items = ItemEstoque.objects.filter(organization=ctx.organization, ativo=True, categoria__in=MEDICINE_CATEGORIES).filter(
        Q(segmento="") | Q(segmento="pecuaria-leiteira")).prefetch_related("lotes")
    stock_rows, value, restock = [], ZERO, 0
    for item in items.order_by("nome"):
        lots = [lot for lot in item.lotes.all() if lot.ativo and lot.quantidade_atual > 0]
        stock = sum((lot.quantidade_atual for lot in lots), ZERO)
        value += sum((lot.quantidade_atual * (lot.custo_unitario or ZERO) for lot in lots), ZERO)
        low = stock < item.estoque_minimo
        restock += low
        stock_rows.append({"name": item.nome, "stock": q2(stock), "unit": item.unidade_medida, "minimum": q2(item.estoque_minimo), "low": low})
    movements = MovimentacaoEstoque.objects.filter(item__in=items, data_movimentacao__date__range=(ctx.start, ctx.end)).select_related("item", "lote").order_by("-data_movimentacao")
    if ctx.farm:
        movements = movements.filter(Q(farm_id=ctx.farm) | Q(farm__isnull=True))
    exits = movements.filter(tipo__in=["saida", "consumo", "perda", "vencimento"])
    entries = movements.filter(tipo__in=["entrada", "compra"])
    worth = lambda row: row.quantidade * ((row.lote.custo_unitario if row.lote_id else None) or ZERO)
    spent = defaultdict(lambda: ZERO)
    for row in exits:
        spent[row.item.nome] += worth(row)
    m = money(ctx)
    procedures = reproducao_procedures(ctx)
    return {
        "tiles": {"items": len(stock_rows), "restock": restock, "stock_value": q2(value),
                  "spent": q2(sum(spent.values(), ZERO)), "exits": exits.count(),
                  "purchases": q2(sum((worth(row) for row in entries), ZERO)), "entries": entries.count(), "margin": m["margin"]},
        "by_medicine": [{"name": name, "value": q2(amount)} for name, amount in sorted(spent.items(), key=lambda item: -item[1])],
        "procedures": procedures,
        "result": {"revenue": m["revenue"], "feed": m["feed_cost"], "reproduction_medicines": q2(Decimal(m["reproduction_cost"]) + Decimal(m["medicine_cost"])), "margin": m["margin"]},
        "stock": stock_rows,
        "movements": [{"date": row.data_movimentacao.date().isoformat(), "item": row.item.nome, "kind": row.tipo, "quantity": q2(row.quantidade),
                       "unit": row.item.unidade_medida, "value": q2(worth(row))} for row in movements[:50]],
    }


def reproducao_procedures(ctx):
    procedures = defaultdict(lambda: {"count": 0, "value": ZERO})
    for entry in ctx.costs()["entries"]:
        if entry["source"] == "semen" and entry["amount"] is not None:
            label = entry["description"].split(" · ")[0]
            procedures[label]["count"] += 1
            procedures[label]["value"] += Decimal(entry["amount"])
    return [{"name": name, "count": value["count"], "value": q2(value["value"])} for name, value in sorted(procedures.items(), key=lambda item: -item[1]["value"])]


HANDLERS = {"resumo": resumo, "indicadores": indicadores, "custo": custo, "vacas": vacas, "reproducao": reproducao,
            "leite": leite, "tanque": tanque, "alimentacao": alimentacao, "rebanho": rebanho, "medicamentos": medicamentos}


def report(user, tab, params):
    if tab not in HANDLERS:
        raise exceptions.NotFound()
    query = Query(data=params)
    query.is_valid(raise_exception=True)
    ctx = Context(user, query.validated_data)
    return {"tab": tab, "header": header(ctx), **HANDLERS[tab](ctx)}
