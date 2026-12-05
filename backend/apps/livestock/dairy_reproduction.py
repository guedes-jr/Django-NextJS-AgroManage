"""Dairy reproduction read model: one segment only (cattle_purpose="dairy"), never beef or dual-purpose.

Everything the reproduction page shows is derived here from domain records (matings, pregnancies,
births, history events, protocol steps and milk records). No costs or prices are read.
"""
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Count, Max, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import exceptions, serializers

from .cattle_operations import pending_dairy_protocol_steps
from .cattle_selectors import cattle_reproduction_groups, dairy_reproduction_composition, dairy_reproduction_indicators, with_cattle_reproduction
from .models import AcknowledgedOperationalAlert, Animal, Birth, CattleMilkRecord, CattleProtocolRun, HealthRecord, HistoricoEvento, Mating, Pregnancy, VaccinationRecord, WeightRecord
from .operational_alerts import _operational_alert_key

VOLUNTARY_WAITING_DAYS = 45   # after calving, before the next service
DRY_OFF_DAYS = 60             # dry-off this many days before the expected calving
PREPARTUM_DAYS = 21           # pre-calving group
POSTPARTUM_DAYS = 21          # fresh cows
DIAGNOSIS_DAYS = 21           # same default as pending_diagnoses
HEAT_DAYS = 1                 # a heat recorded today or yesterday still calls for insemination
WEANING_DAYS = 60
HEIFER_BREEDING_DAYS = 395    # about 13 months
HEAT_EVENT, EXAM_EVENT, DRY_EVENT, LOSS_EVENT = "Cio", "Exame pré-cobertura", "Secagem", "Perda gestacional"

# Goals shown next to the 12-month results. "min": the value should reach the goal; "max": stay at or below it.
GOALS = {
    "first_service_conception": (Decimal("55"), "min"),
    "services_per_conception": (Decimal("2.0"), "max"),
    "days_open": (Decimal("110"), "max"),
    "calving_interval": (Decimal("400"), "max"),
    "heat_detection": (Decimal("60"), "min"),
    "pregnancy_loss": (Decimal("5"), "max"),
}
GOAL_BOUNDS = {
    "first_service_conception": (Decimal("1"), Decimal("100")), "services_per_conception": (Decimal("1"), Decimal("10")),
    "days_open": (Decimal("30"), Decimal("500")), "calving_interval": (Decimal("300"), Decimal("700")),
    "heat_detection": (Decimal("1"), Decimal("100")), "pregnancy_loss": (Decimal("0"), Decimal("100")),
}


def goals(organization_id):
    """Goals of the organization, falling back to the defaults; direction never changes."""
    from .models import DairyReproductionGoal
    saved = dict(DairyReproductionGoal.objects.filter(organization_id=organization_id).values_list("key", "value"))
    return {key: (saved.get(key, default), direction) for key, (default, direction) in GOALS.items()}


def goals_data(organization_id):
    return [{"key": key, "value": str(value), "default": str(GOALS[key][0]), "direction": direction,
             "min": str(GOAL_BOUNDS[key][0]), "max": str(GOAL_BOUNDS[key][1])} for key, (value, direction) in goals(organization_id).items()]


def save_goals(user, values):
    """{key: value} within bounds; only admin and manager change the organization's goals."""
    from .models import DairyReproductionGoal
    authorize(user)
    if user.role not in ("admin", "manager"):
        raise exceptions.PermissionDenied("As metas da reprodução exigem um gerente ou administrador.")
    if not isinstance(values, dict) or not values:
        raise serializers.ValidationError("Informe as metas.")
    for key, raw in values.items():
        if key not in GOALS:
            raise serializers.ValidationError({key: "Meta desconhecida."})
        value = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=GOAL_BOUNDS[key][0], max_value=GOAL_BOUNDS[key][1]).run_validation(raw)
        DairyReproductionGoal.objects.update_or_create(organization_id=user.organization_id, key=key, defaults={"value": value, "updated_by": user})
    return goals_data(user.organization_id)


PHASES = ["all", "heifers", "cows", "covered", "pregnant", "lactating", "dry", "calves"]
OPEN_STATUSES = {"vazia", "pronta", "aguardando_cobertura", "em_preparo", "descanso", "lactante"}


class Query(serializers.Serializer):
    farm = serializers.UUIDField(required=False)
    phase = serializers.ChoiceField(choices=PHASES, default="all")
    search = serializers.CharField(max_length=100, allow_blank=True, default="")
    batch = serializers.UUIDField(required=False)
    situation = serializers.CharField(max_length=30, allow_blank=True, default="")
    pending = serializers.BooleanField(default=False)
    home = serializers.BooleanField(default=False)
    page = serializers.IntegerField(min_value=1, default=1)
    page_size = serializers.IntegerField(min_value=1, max_value=100, default=10)


def authorize(user):
    from apps.billing.segments import productions_for, user_segments
    if not user.organization_id or "dairy" not in productions_for(user_segments(user)):
        raise exceptions.PermissionDenied()


def segment(user, farm=None):
    """Active dairy cattle of the organization (and farm). The only entry point for this page."""
    authorize(user)
    queryset = Animal.objects.filter(farm__organization_id=user.organization_id, species__code="bovinos", status="active", cattle_purpose="dairy")
    if farm:
        queryset = queryset.filter(farm_id=farm)
    return with_cattle_reproduction(queryset)


@dataclass
class Derived:
    animal: Animal
    lactating: bool = False
    last_calving: date | None = None
    lactation_number: int = 0
    dim: int | None = None
    expected_birth: date | None = None
    gestation_days: int | None = None
    dry_off_date: date | None = None
    days_dry: int | None = None
    days_to_calving: int | None = None
    heat_date: date | None = None
    in_heat: bool = False
    heats: int = 0
    losses: int = 0
    protocol: dict | None = None
    protocols: int = 0
    last_mating: Mating | None = None
    milk_today: Decimal | None = None
    situation: str = ""
    next_step: dict | None = None
    extra: dict = field(default_factory=dict)


def _profile(animal):
    try:
        return animal.cattle_profile
    except Exception:  # noqa: BLE001 - animals created before profiles existed
        return None


def derive(animals, today=None):
    """Situation and next step for each animal, with one query per source."""
    today = today or timezone.localdate()
    animals = list(animals)
    ids = [animal.pk for animal in animals]
    births = defaultdict(list)
    for female, day in Birth.objects.filter(female_id__in=ids).values_list("female_id", "birth_date"):
        births[female].append(day)
    matings = {}
    for mating in Mating.objects.filter(female_id__in=ids).select_related("sire").order_by("female_id", "-mating_date", "-created_at"):
        matings.setdefault(mating.female_id, mating)
    pregnancies = {}
    for pregnancy in Pregnancy.objects.filter(female_id__in=ids, status=Pregnancy.Status.ONGOING, birth__isnull=True).order_by("female_id", "-start_date"):
        pregnancies.setdefault(pregnancy.female_id, pregnancy)
    events = defaultdict(list)
    for female, kind, day in HistoricoEvento.objects.filter(matriz_id__in=ids, tipo_evento__in=[HEAT_EVENT, DRY_EVENT, LOSS_EVENT]).values_list("matriz_id", "tipo_evento", "data_evento"):
        events[female].append((kind, day))
    exams = {}
    for animal_id, day, metadata in HistoricoEvento.objects.filter(
        matriz_id__in=ids, tipo_evento=EXAM_EVENT,
    ).order_by("matriz_id", "-data_evento", "-created_at").values_list("matriz_id", "data_evento", "metadata"):
        exams.setdefault(animal_id, (day, (metadata or {}).get("result")))
    steps = {}
    from .dairy_protocol_stage import stage_details

    for step in pending_dairy_protocol_steps().filter(run__animal_id__in=ids).select_related("task", "run__protocol").order_by("run__animal_id", "task__due_date", "number", "pk"):
        if step.run.animal_id not in steps:
            steps[step.run.animal_id] = {
                **stage_details(step), "assignee_id": step.task.assigned_to_id, "creator_id": step.run.created_by_id,
            }
    protocols = {animal_id: (count, latest) for animal_id, count, latest in CattleProtocolRun.objects.filter(
        animal_id__in=ids,
    ).values("animal_id").annotate(n=Count("pk"), latest=Max("start_date")).values_list("animal_id", "n", "latest")}
    milk = dict(CattleMilkRecord.objects.filter(animal_id__in=ids, date=today).values("animal_id").annotate(total=Sum("liters")).values_list("animal_id", "total"))
    rows = []
    for animal in animals:
        profile = _profile(animal)
        row = Derived(animal=animal)
        row.lactating = profile.is_lactating if profile else animal.reproductive_status == "lactante"
        calvings = sorted(births[animal.pk])
        historical = getattr(profile, "historical_last_birth_date", None)
        row.last_calving = max([day for day in [*calvings[-1:], historical] if day], default=None)
        row.lactation_number = (animal.birth_count or 0) + (getattr(profile, "historical_birth_count", 0) or 0)
        row.dim = (today - row.last_calving).days if row.lactating and row.last_calving else None
        pregnancy = pregnancies.get(animal.pk)
        if pregnancy:
            row.expected_birth = pregnancy.expected_birth_date
            row.gestation_days = (today - pregnancy.start_date).days
            row.days_to_calving = (pregnancy.expected_birth_date - today).days if pregnancy.expected_birth_date else None
        kinds = events[animal.pk]
        dry = [day for kind, day in kinds if kind == DRY_EVENT and (not row.last_calving or day >= row.last_calving)]
        if dry and not row.lactating:
            row.dry_off_date = max(dry)
            row.days_dry = (today - row.dry_off_date).days
        heats = sorted(day for kind, day in kinds if kind == HEAT_EVENT)
        row.heats = len(heats)
        row.losses = sum(1 for kind, _ in kinds if kind == LOSS_EVENT)
        row.last_mating = matings.get(animal.pk)
        if heats:
            row.heat_date = heats[-1]
            served = row.last_mating and row.last_mating.mating_date >= row.heat_date
            row.in_heat = not served and (today - row.heat_date).days <= HEAT_DAYS and animal.reproductive_status not in ("coberta", "gestante")
        exam = exams.get(animal.pk)
        row.protocols, protocol_started = protocols.get(animal.pk, (0, None))
        if exam and (not row.last_mating or row.last_mating.mating_date < exam[0]) and (not row.last_calving or row.last_calving <= exam[0]):
            if not protocol_started or protocol_started < exam[0] or exam[1] != "release_iatf":
                row.extra["exam_result"] = exam[1]
        row.protocol = steps.get(animal.pk)
        row.milk_today = milk.get(animal.pk)
        row.situation = situation(row)
        row.next_step = next_step(row, today)
        rows.append(row)
    return rows


def situation(row):
    animal = row.animal
    if animal.category == "Bezerro":
        return "calf"
    if animal.gender != "F":
        return "male"
    if row.in_heat:
        return "in_heat"
    if animal.reproductive_status == "coberta":
        return "inseminated"
    if animal.reproductive_status == "gestante":
        if row.lactating:
            return "lactating_pregnant"
        if row.days_to_calving is not None and row.days_to_calving <= PREPARTUM_DAYS:
            return "prepartum"
        return "dry_pregnant" if row.dry_off_date else "pregnant"
    if row.protocol:
        return "in_protocol"
    if row.lactating:
        return "postpartum" if row.dim is not None and row.dim <= POSTPARTUM_DAYS else "lactating_open"
    if row.dry_off_date or animal.reproductive_status == "descanso":
        return "dry_open"
    if animal.reproductive_status in ("pronta", "aguardando_cobertura"):
        return "ready"
    return "heifer" if animal.category == "Novilha" else "open"


def next_step(row, today):
    """The one thing to do next for the animal, with its due date (may be in the past)."""
    animal = row.animal
    if animal.category == "Bezerro":
        weaned = getattr(_profile(animal), "weaning_date", None)
        return {"kind": "weaning", "date": animal.birth_date + timedelta(days=WEANING_DAYS)} if animal.birth_date and not weaned else None
    if animal.gender != "F":
        return None
    if row.protocol:
        return {"kind": "protocol_step", **{key: row.protocol[key] for key in ("date", "title", "run", "step", "instructions", "start_date", "is_insemination")}}
    if row.in_heat:
        return {"kind": "inseminate", "date": row.heat_date}
    if animal.reproductive_status == "coberta" and row.last_mating and row.last_mating.status == Mating.Status.PENDING_DG:
        due = row.last_mating.expected_diagnosis_date or row.last_mating.mating_date + timedelta(days=DIAGNOSIS_DAYS)
        return {"kind": "diagnosis", "date": due}
    if animal.reproductive_status == "gestante" and row.expected_birth:
        if row.lactating and animal.category in ("Vaca", "Matriz"):
            return {"kind": "dry_off", "date": row.expected_birth - timedelta(days=DRY_OFF_DAYS)}
        if row.days_to_calving is not None and row.days_to_calving > PREPARTUM_DAYS:
            return {"kind": "prepartum", "date": row.expected_birth - timedelta(days=PREPARTUM_DAYS)}
        return {"kind": "birth", "date": row.expected_birth}
    if animal.category not in ("Vaca", "Matriz", "Novilha") or animal.reproductive_status not in OPEN_STATUSES:
        return None
    if animal.category == "Novilha" and animal.birth_date and (today - animal.birth_date).days < HEIFER_BREEDING_DAYS:
        return {"kind": "breed", "date": animal.birth_date + timedelta(days=HEIFER_BREEDING_DAYS)}
    if row.last_calving and (today - row.last_calving).days < VOLUNTARY_WAITING_DAYS:
        return {"kind": "breed", "date": row.last_calving + timedelta(days=VOLUNTARY_WAITING_DAYS)}
    return {"kind": "breed", "date": today}


def _iso(value):
    return value.isoformat() if value else None


def _number(value):
    return None if value is None else str(Decimal(value).quantize(Decimal("0.1")))


def row_data(row, today):
    animal, profile = row.animal, _profile(row.animal)
    mating = row.last_mating
    step = dict(row.next_step) if row.next_step else None
    if step:
        step["date"] = _iso(step["date"])
        step["overdue"] = row.next_step["date"] < today
    age_days = (today - animal.birth_date).days if animal.birth_date else None
    return {
        "id": str(animal.pk), "identifier": animal.identifier, "name": getattr(profile, "name", "") or "",
        "farm": str(animal.farm_id), "farm_name": animal.farm.name, "batch": str(animal.batch_id) if animal.batch_id else None,
        "batch_code": animal.batch.batch_code if animal.batch_id else "", "category": animal.category, "gender": animal.gender,
        "reproductive_status": animal.reproductive_status, "is_lactating": row.lactating, "situation": row.situation,
        "next_step": step, "age_days": age_days, "age_months": age_days // 30 if age_days is not None else None,
        "current_weight_kg": _number(animal.current_weight_kg), "lactation_number": row.lactation_number,
        "last_calving_date": _iso(row.last_calving), "dim": row.dim, "milk_today_liters": _number(row.milk_today),
        "last_mating_date": _iso(mating.mating_date) if mating else None, "last_mating_type": mating.mating_type if mating else None,
        "expected_birth_date": _iso(row.expected_birth), "gestation_days": row.gestation_days,
        "dry_off_date": _iso(row.dry_off_date), "days_dry": row.days_dry, "days_to_calving": row.days_to_calving,
        "heat_date": _iso(row.heat_date), "in_heat": row.in_heat,
        "dam_identifier": animal.dam_ref.identifier if animal.dam_ref_id else (animal.dam_name or ""),
        "weaning_date": _iso(getattr(profile, "weaning_date", None)),
    }


def phase_rows(user, values):
    queryset = segment(user, values.get("farm")).select_related("farm", "batch", "cattle_profile", "dam_ref", "breed")
    phase = values.get("phase", "all")
    groups = cattle_reproduction_groups()
    if phase == "all":
        queryset = queryset.filter(Q(gender="F") | Q(category="Bezerro"))
    else:
        queryset = queryset.filter(groups[phase])
    if values.get("batch"):
        queryset = queryset.filter(batch_id=values["batch"])
    if values.get("search"):
        search = values["search"]
        queryset = queryset.filter(Q(identifier__icontains=search) | Q(cattle_profile__name__icontains=search) | Q(batch__batch_code__icontains=search))
    rows = derive(queryset.order_by("identifier", "id"))
    today = timezone.localdate()
    if values.get("situation"):
        rows = [row for row in rows if row.situation == values["situation"]]
    if values.get("pending"):
        rows = [row for row in rows if row.next_step and row.next_step["date"] <= today]
    return rows


def _avg(values):
    values = [Decimal(value) for value in values if value is not None]
    return _number(sum(values) / len(values)) if values else None


def phase_kpis(phase, rows, today):
    pending = sum(1 for row in rows if row.next_step and row.next_step["date"] <= today)
    weights = [row.animal.current_weight_kg for row in rows]
    births_30 = sum(1 for row in rows if row.days_to_calving is not None and 0 <= row.days_to_calving <= 30)
    base = {"total": len(rows), "pending": pending}
    if phase in ("heifers", "cows"):
        return {**base, "in_protocol": sum(1 for row in rows if row.protocol), "inseminated": sum(1 for row in rows if row.animal.reproductive_status == "coberta"),
                "ready": sum(1 for row in rows if row.situation in ("ready", "in_heat")), "avg_weight_kg": _avg(weights)}
    if phase == "covered":
        due = [row.next_step["date"] for row in rows if row.next_step and row.next_step["kind"] == "diagnosis"]
        return {**base, "diagnosis_today": sum(1 for day in due if day == today), "diagnosis_overdue": sum(1 for day in due if day < today)}
    if phase == "pregnant":
        return {**base, "avg_gestation_days": _avg([row.gestation_days for row in rows]), "births_30_days": births_30,
                "lactating_pregnant": sum(1 for row in rows if row.lactating)}
    if phase == "lactating":
        milked = [row.milk_today for row in rows if row.milk_today is not None]
        return {**base, "avg_dim": _avg([row.dim for row in rows]), "milk_today_liters": _number(sum(milked)) if milked else None,
                "milk_today_avg": _avg(milked), "postpartum": sum(1 for row in rows if row.situation == "postpartum")}
    if phase == "dry":
        return {**base, "avg_days_dry": _avg([row.days_dry for row in rows]), "births_30_days": births_30,
                "prepartum": sum(1 for row in rows if row.days_to_calving is not None and row.days_to_calving <= PREPARTUM_DAYS)}
    if phase == "calves":
        return {**base, "females": sum(1 for row in rows if row.animal.gender == "F"), "males": sum(1 for row in rows if row.animal.gender == "M"),
                "avg_weight_kg": _avg(weights), "avg_age_days": _avg([(today - row.animal.birth_date).days for row in rows if row.animal.birth_date])}
    return base


def animals_page(user, values):
    today = timezone.localdate()
    rows = phase_rows(user, values)
    phase = values.get("phase", "all")
    kpis = phase_kpis(phase, phase_rows(user, {**values, "situation": "", "pending": False}) if values.get("situation") or values.get("pending") else rows, today)
    page, size = values.get("page", 1), values.get("page_size", 10)
    window = rows[(page - 1) * size: page * size]
    return {"count": len(rows), "page": page, "page_size": size, "kpis": kpis, "results": [row_data(row, today) for row in window]}


def _ratio(numerator, denominator, scale=100):
    return None if not denominator else (Decimal(numerator) * scale / Decimal(denominator)).quantize(Decimal("0.1"))


def _goal(key, value, sample, targets=None):
    goal, direction = (targets or GOALS)[key]
    if value is None:
        status = "no_data"
    elif direction == "min":
        status = "met" if value >= goal else "near" if value >= goal * Decimal("0.9") else "off"
    else:
        status = "met" if value <= goal else "near" if value <= goal * Decimal("1.1") else "off"
    return {"value": None if value is None else str(value), "goal": str(goal), "direction": direction, "status": status, "sample": sample}


def indices(user, farm=None, today=None):
    """12-month reproductive results with the same scope as the page (dairy only)."""
    today = today or timezone.localdate()
    start = today - timedelta(days=365)
    animals = segment(user, farm)
    ids = list(animals.filter(gender="F").values_list("pk", flat=True))
    births = defaultdict(list)
    for female, day in Birth.objects.filter(female_id__in=ids).values_list("female_id", "birth_date"):
        births[female].append(day)
    historical = dict(animals.filter(pk__in=ids, cattle_profile__historical_last_birth_date__isnull=False).values_list("pk", "cattle_profile__historical_last_birth_date"))
    def calving_before(female, day):
        options = [value for value in [*births[female], historical.get(female)] if value and value < day]
        return max(options, default=None)
    matings = list(Mating.objects.filter(female_id__in=ids).order_by("female_id", "mating_date", "created_at").values("female_id", "mating_date", "mating_type", "status"))
    first_total = first_confirmed = diagnosed = confirmed = 0
    open_days = []
    previous = {}
    for mating in matings:
        female, day = mating["female_id"], mating["mating_date"]
        calving = calving_before(female, day)
        is_first = female not in previous or (calving and previous[female] < calving)
        previous[female] = day
        if not start <= day <= today or mating["status"] == Mating.Status.PENDING_DG:
            continue
        diagnosed += 1
        success = mating["status"] == Mating.Status.CONFIRMED
        confirmed += success
        if is_first:
            first_total += 1
            first_confirmed += success
        if success and calving:
            open_days.append((day - calving).days)
    intervals = []
    for female, days in births.items():
        days = sorted(days)
        for index, day in enumerate(days):
            if start <= day <= today:
                earlier = days[index - 1] if index else historical.get(female)
                if earlier and earlier < day:
                    intervals.append((day - earlier).days)
    window = today - timedelta(days=21)
    recent = Mating.objects.filter(female_id__in=ids, mating_date__gte=window)
    heats = set(HistoricoEvento.objects.filter(matriz_id__in=ids, tipo_evento=HEAT_EVENT, data_evento__gte=window).values_list("matriz_id", flat=True))
    detected = heats | set(recent.exclude(mating_type=Mating.MatingType.IATF).values_list("female_id", flat=True))
    eligible = set(animals.filter(gender="F", category__in=["Vaca", "Matriz", "Novilha"]).exclude(reproductive_status__in=["coberta", "gestante"]).values_list("pk", flat=True)) | set(recent.values_list("female_id", flat=True)) | heats
    losses = HistoricoEvento.objects.filter(matriz_id__in=ids, tipo_evento=LOSS_EVENT, data_evento__range=(start, today)).count()
    started = Pregnancy.objects.filter(female_id__in=ids, start_date__range=(start, today)).count()
    average = lambda values: (Decimal(sum(values)) / len(values)).quantize(Decimal("0.1")) if values else None
    targets = goals(user.organization_id)
    _goal_for = lambda key, value, sample: _goal(key, value, sample, targets)
    return {
        "period_start": start.isoformat(), "period_end": today.isoformat(),
        "first_service_conception": _goal_for("first_service_conception", _ratio(first_confirmed, first_total), first_total),
        "services_per_conception": _goal_for("services_per_conception", _ratio(diagnosed, confirmed, 1) if confirmed else None, confirmed),
        "days_open": _goal_for("days_open", average(open_days), len(open_days)),
        "calving_interval": _goal_for("calving_interval", average(intervals), len(intervals)),
        "heat_detection": _goal_for("heat_detection", _ratio(len(detected & eligible), len(eligible)), len(eligible)),
        "pregnancy_loss": _goal_for("pregnancy_loss", _ratio(losses, started), started),
    }


def summary(user, farm=None):
    today = timezone.localdate()
    animals = segment(user, farm)
    groups = cattle_reproduction_groups()
    counts = animals.aggregate(
        females=Count("pk", filter=Q(gender="F")),
        dairy_eligible_pregnant=Count("pk", filter=Q(gender="F", category__in=["Vaca", "Matriz", "Novilha"], reproductive_status="gestante")),
        lactating_pregnant=Count("pk", filter=groups["lactating"] & groups["pregnant"]),
        **{key: Count("pk", filter=query) for key, query in groups.items()},
        **dairy_reproduction_composition(groups), **dairy_reproduction_indicators(user.organization_id),
    )
    rows = derive(animals.filter(Q(gender="F") | Q(category="Bezerro")).select_related("farm", "batch", "cattle_profile", "dam_ref"))
    overdue = defaultdict(lambda: {"count": 0, "days_late": 0})
    upcoming = defaultdict(int)
    horizon = today + timedelta(days=30)
    for row in rows:
        step = row.next_step
        if not step:
            continue
        if step["date"] < today and step["kind"] != "breed":
            item = overdue[step["kind"]]
            item["count"] += 1
            item["days_late"] = max(item["days_late"], (today - step["date"]).days)
        elif today <= step["date"] <= horizon and step["kind"] != "breed":
            upcoming[(step["date"], step["kind"])] += 1
    eligible = counts["cows"] + counts["heifers"]
    return {
        "today": today.isoformat(), "counts": counts,
        "pregnancy_rate": str(_ratio(counts["dairy_eligible_pregnant"], eligible)) if eligible else None,
        "alerts": sorted(({"kind": kind, **value} for kind, value in overdue.items()), key=lambda item: -item["days_late"]),
        "upcoming": [{"date": day.isoformat(), "kind": kind, "count": count} for (day, kind), count in sorted(upcoming.items())][:12],
        "indices": indices(user, farm, today),
    }


def _pending_step(row, today):
    return row.next_step and (
        row.in_heat or (row.next_step["kind"] != "breed" and row.next_step["date"] <= today + timedelta(days=7))
    )


def _alert_key(row):
    step = row.next_step
    source = step.get("step") or (row.last_mating.pk if row.last_mating else "")
    return _operational_alert_key("dairy-home", step["kind"], "", f"{row.animal.pk}|{source}|{step['date']}")


def _snoozed_key(key, day):
    return _operational_alert_key("dairy-home", "snooze", key, str(day))


class AlertPreferenceInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["dismiss", "snooze"])
    alert_key = serializers.RegexField(r"^[0-9a-f]{64}$")
    snapshot_date = serializers.DateField()


class StaleAlert(exceptions.APIException):
    status_code = 409
    default_detail = "O alerta mudou. Atualize a lista e tente novamente."
    default_code = "stale_alert"


def save_alert_preference(user, animal_id, values):
    today = timezone.localdate()
    animal = get_object_or_404(segment(user), pk=animal_id)
    row = derive([animal], today)[0]
    if values["snapshot_date"] != today or not _pending_step(row, today) or _alert_key(row) != values["alert_key"]:
        raise StaleAlert()
    action, key = values["action"], values["alert_key"]
    if action == "snooze":
        key = _snoozed_key(key, today)
    AcknowledgedOperationalAlert.objects.get_or_create(
        user=user, organization_id=user.organization_id, alert_key=key,
        defaults={"alert_text": f"dairy-home:{action}:{row.next_step['kind']}:{row.next_step['date']}"},
    )
    return {"action": action, "alert_key": values["alert_key"]}


def pending(user, values):
    """Visão geral: animals whose next step is due within a week (overdue first)."""
    today = timezone.localdate()
    rows = [row for row in phase_rows(user, {**values, "phase": "all"})
            if _pending_step(row, today)]
    keys = {}
    if values.get("home"):
        keys = {row.animal.pk: _alert_key(row) for row in rows}
        snoozes = {animal: _snoozed_key(key, today) for animal, key in keys.items()}
        hidden = set(AcknowledgedOperationalAlert.objects.filter(
            user=user, organization_id=user.organization_id,
            alert_key__in=[*keys.values(), *snoozes.values()],
        ).values_list("alert_key", flat=True))
        rows = [
            row for row in rows if keys[row.animal.pk] not in hidden
            and snoozes[row.animal.pk] not in hidden
        ]
    rows.sort(key=lambda row: (row.next_step["date"], row.animal.identifier))
    def due_bucket(row):
        days = (row.next_step["date"] - today).days
        if days < 0:
            return "overdue"
        if days == 0:
            return "today"
        return "soon" if days <= 3 else "later"

    due_counts = dict.fromkeys(("overdue", "today", "soon", "later"), 0)
    for row in rows:
        due_counts[due_bucket(row)] += 1
    page, size = values.get("page", 1), values.get("page_size", 5)
    return {
        "count": len(rows), "page": page, "page_size": size, "due_counts": due_counts, "snapshot_date": today.isoformat(),
        "results": [
            {**row_data(row, today), "due_bucket": due_bucket(row),
             **({"alert_key": keys[row.animal.pk]} if values.get("home") else {})}
            for row in rows[(page - 1) * size: page * size]
        ],
    }


def actions(row, user):
    """Procedures that can be recorded for this animal now; the first one is the next step."""
    animal = row.animal
    manager = user.role in ("admin", "manager")
    status = animal.reproductive_status
    reproductive = animal.gender == "F" and animal.category in ("Vaca", "Matriz", "Novilha")
    found = []
    if reproductive:
        from .dairy_protocol_stage import can_execute

        if row.protocol and can_execute(user, row.protocol["assignee_id"], row.protocol["creator_id"]):
            found.append("protocol_step")
        if status not in ("coberta", "gestante"):
            if row.in_heat:
                found += ["mating", "cancel_heat"]
            else:
                found += ["start_protocol", "mating", "heat", "breeding_exam"] if not row.protocol else ["mating"]
        if status == "coberta":
            found.append("diagnosis")
        if status == "gestante":
            found += ["birth", "abortion"]
        if row.lactating and manager and animal.category in ("Vaca", "Matriz"):
            found.append("dry_off")
    if animal.category == "Bezerro" and manager:
        found.append("weaning")
    found += ["vaccination", "health", "weighing"]
    if manager:
        found += (["move_batch"] if animal.batch_id else []) + ["sale", "cull", "death"]
    # One insemination only: the IATF insemination stage (D10/D11) is recorded through "Inseminar / Monta"
    # (artificial or natural, semen, date); saving it closes the stage (dairy_protocol_stage.link_insemination).
    if row.protocol and row.protocol["is_insemination"] and "mating" in found and "protocol_step" in found:
        found.remove("protocol_step")
    primary = {"protocol_step": "protocol_step", "inseminate": "mating", "diagnosis": "diagnosis", "dry_off": "dry_off", "birth": "birth", "prepartum": "birth", "weaning": "weaning", "breed": "mating"}.get((row.next_step or {}).get("kind"))
    if row.protocol and row.protocol["is_insemination"] and "mating" in found:
        primary = "mating"
    if not row.protocol and not row.in_heat:
        suggested = {"release_iatf": "start_protocol", "release_insemination": "mating"}.get(row.extra.get("exam_result"))
        if suggested in found:
            primary = suggested
        elif row.extra.get("exam_result") == "wait" and (row.next_step or {}).get("kind") == "breed":
            primary = None
    if primary in found:
        found.remove(primary)
        found.insert(0, primary)
    return {"primary": primary if primary in found else None, "items": list(dict.fromkeys(found))}


def record(user, animal_id):
    """Ficha do animal: identification, numbers, reproduction, weights, health and the latest events."""
    today = timezone.localdate()
    animal = segment(user).select_related("farm", "batch", "cattle_profile", "dam_ref", "sire_ref", "breed").filter(pk=animal_id).first()
    if not animal:
        raise exceptions.NotFound()
    row = derive([animal], today)[0]
    data = row_data(row, today)
    profile = _profile(animal)
    mating = row.last_mating
    weights = list(WeightRecord.objects.filter(animal=animal).order_by("-weighing_date", "-created_at").values("weighing_date", "weight_kg")[:2])
    gain = None
    if len(weights) == 2 and weights[0]["weighing_date"] != weights[1]["weighing_date"]:
        days = (weights[0]["weighing_date"] - weights[1]["weighing_date"]).days
        gain = {"kg": str(weights[0]["weight_kg"] - weights[1]["weight_kg"]), "per_day": str((Decimal(weights[0]["weight_kg"] - weights[1]["weight_kg"]) / days).quantize(Decimal("0.001")))}
    health = [{"date": _iso(item.application_date), "title": item.description[:120], "kind": item.treatment_type} for item in HealthRecord.objects.filter(animal=animal).order_by("-application_date")[:5]]
    health += [{"date": _iso(item.application_date), "title": item.vaccine_name, "kind": "vaccine"} for item in VaccinationRecord.objects.filter(animal=animal).order_by("-application_date")[:5]]
    health.sort(key=lambda item: item["date"] or "", reverse=True)
    born_here = bool(animal.dam_ref_id) or (animal.birth_date and animal.entry_date and animal.birth_date == animal.entry_date)
    last_event = HistoricoEvento.objects.filter(matriz=animal).order_by("-data_evento", "-created_at").values("tipo_evento", "data_evento", "metadata").first()
    last_procedure = None
    if last_event:
        last_procedure = {"title": (last_event["metadata"] or {}).get("stage_title") or last_event["tipo_evento"], "date": _iso(last_event["data_evento"])}
    if mating and (not last_procedure or mating.mating_date.isoformat() > last_procedure["date"]):
        last_procedure = {"title": mating.get_mating_type_display(), "date": _iso(mating.mating_date)}
    return {
        **data,
        "breed_name": animal.breed.name if animal.breed_id else "", "birth_date": _iso(animal.birth_date), "entry_date": _iso(animal.entry_date),
        "days_on_farm": (today - animal.entry_date).days if animal.entry_date else None, "origin": "born" if born_here else "purchased",
        "births": row.lactation_number, "calves": animal.offspring_as_dam.count(),
        "sire": (animal.sire_ref.identifier if animal.sire_ref_id else animal.sire_name or ""),
        "reproduction": {
            "last_mating_date": _iso(mating.mating_date) if mating else None,
            "mating_type": mating.mating_type if mating else None,
            "sire_or_semen": (mating.sire.identifier if mating and mating.sire_id else (mating.sire_info if mating else "")) or "",
            "expected_dry_off_date": _iso(row.expected_birth - timedelta(days=DRY_OFF_DAYS)) if row.expected_birth and row.lactating else None,
            "losses": row.losses, "heats": row.heats, "protocols": row.protocols,
        },
        "weights": {"current": _number(animal.current_weight_kg), "last_date": _iso(weights[0]["weighing_date"]) if weights else None, "gain": gain},
        "health": health[:5], "last_procedure": last_procedure, "actions": actions(row, user), "notes": animal.notes,
    }


def animal_context(user, animal_id):
    """Card shown in the guided launch: situation, last and next procedure, allowed actions."""
    data = record(user, animal_id)
    keys = ("id", "identifier", "name", "farm", "farm_name", "batch_code", "category", "gender", "reproductive_status", "is_lactating",
            "situation", "next_step", "last_procedure", "actions", "expected_birth_date", "dim", "gestation_days", "days_to_calving", "in_heat")
    return {key: data[key] for key in keys}
