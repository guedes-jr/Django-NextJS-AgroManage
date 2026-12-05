"""Milk storage is an auditable ledger backed by recorded usable production."""
import uuid
from decimal import Decimal
from django.db import transaction
from django.db.models import Sum, F, DecimalField, Case, When, Value, Count, OuterRef, Subquery
from django.utils import timezone
from rest_framework.exceptions import ValidationError, PermissionDenied, APIException
from apps.farms.models import Farm
from .models import MilkTank, MilkTankMovement, MilkTankQuality, CattleMilkRecord, CattleMilkDailyTotal

ZERO = Decimal("0")


def tanks(organization):
    return MilkTank.objects.filter(farm__organization=organization).select_related("farm").annotate(
        balance_liters=Sum(Case(When(movements__cancelled_at__isnull=True, movements__kind="production", then=F("movements__liters")), When(movements__cancelled_at__isnull=True, movements__kind__in=["collection", "discard"], then=-F("movements__liters")), default=Value(0), output_field=DecimalField(max_digits=14, decimal_places=2)), default=0)).order_by("farm__name", "name", "id")


DEFAULT_TANK_CAPACITY = Decimal("50000.00")


def farm_tank(farm):
    """One farm = one milk tank: the farm's active tank, created on first use (named after the farm, capacity editable)."""
    tank = MilkTank.objects.filter(farm=farm, is_active=True).order_by("created_at", "id").first()
    if tank:
        return tank
    with transaction.atomic():
        Farm.objects.select_for_update().get(pk=farm.pk)
        tank = MilkTank.objects.filter(farm=farm, is_active=True).order_by("created_at", "id").first()
        if tank:
            return tank
        name = (farm.name or "Tanque")[:100]
        if MilkTank.objects.filter(farm=farm, name=name).exists():
            name = f"Tanque · {farm.name}"[:100]
        return MilkTank.objects.create(farm=farm, name=name, capacity_liters=DEFAULT_TANK_CAPACITY,
                                       notes="Tanque da fazenda criado automaticamente.")


def ensure_farm_tanks(organization):
    """Every farm of the organization has its tank (no separate tank registration in Pecuária leiteira)."""
    for farm in Farm.objects.filter(organization=organization).exclude(milk_tanks__is_active=True):
        farm_tank(farm)


def positive_antibiotic_alerts(rows):
    """Keep one alert per active tank with a positive latest conclusive test."""
    latest = MilkTankQuality.objects.filter(
        tank_id=OuterRef("tank_id"), antibiotics__in=["positive", "negative"]
    ).order_by("-date", "-created_at", "-id")
    return rows.filter(
        tank__is_active=True, antibiotics="positive", pk=Subquery(latest.values("pk")[:1])
    )


def production_available(farm, day):
    individual_rows = CattleMilkRecord.objects.filter(animal__farm=farm, date=day).aggregate(total=Sum(F("liters")-F("discarded_liters")), count=Count("pk"))
    daily_rows = CattleMilkDailyTotal.objects.filter(farm=farm, date=day).aggregate(total=Sum(F("liters")-F("discarded_liters")), count=Count("pk"))
    if individual_rows["count"] and daily_rows["count"]:
        raise ValidationError("Há produção total e individual na mesma fazenda e data. Regularize os lançamentos antes de receber no tanque.")
    individual, daily = individual_rows["total"] or ZERO, daily_rows["total"] or ZERO
    allocated = MilkTankMovement.objects.filter(tank__farm=farm, date=day, kind="production", cancelled_at__isnull=True).aggregate(total=Sum("liters"))["total"] or ZERO
    return {"produced_usable": individual+daily, "allocated": allocated, "available": individual+daily-allocated}


def protect_production(farm, *days):
    for day in set(days):
        if production_available(farm, day)["available"] < 0:
            raise ValidationError("Esta produção já foi recebida no tanque. Cancele primeiro a entrada correspondente; não reduza nem exclua o leite já armazenado.")


def reverse_worksheet_intake(user, farm, day):
    """Reverse only automatic worksheet receipts needed to reconcile a deletion.

    Receipts can cover multiple cows. Cancel and replace the unaffected portion,
    retaining ledger order and validating every subsequent movement atomically.
    """
    shortage = -production_available(farm, day)["available"]
    if shortage <= ZERO:
        return
    notes = ["Recebimento automático · planilha leiteira", "Recebimento automático · total do período leiteiro"]
    rows = list(MilkTankMovement.objects.select_for_update().filter(
        tank__farm=farm, date=day, kind="production", cancelled_at__isnull=True, notes__in=notes
    ).order_by("-created_at", "-id"))
    if sum((row.liters for row in rows), ZERO) < shortage:
        raise ValidationError("Parte do leite foi recebida manualmente no tanque. Consulte Tanque e movimentações para cancelar a entrada antes de remover a produção.")
    affected = set()
    for row in rows:
        if shortage <= ZERO:
            break
        MilkTank.objects.select_for_update().get(pk=row.tank_id)
        removed = min(shortage, row.liters)
        row.cancelled_at = timezone.now()
        row.cancelled_by = user
        row.cancellation_reason = "Estorno automático por exclusão de produção leiteira"
        row.save(update_fields=["cancelled_at", "cancelled_by", "cancellation_reason", "updated_at"])
        if row.liters > removed:
            replacement = MilkTankMovement.objects.create(
                tank_id=row.tank_id, kind="production", date=row.date, liters=row.liters - removed,
                request_key=uuid.uuid4(), created_by=user, notes=row.notes,
            )
            MilkTankMovement.objects.filter(pk=replacement.pk).update(created_at=row.created_at)
        affected.add(row.tank_id)
        shortage -= removed
    for tank in MilkTank.objects.filter(pk__in=affected):
        try:
            validate_ledger(tank)
        except ValidationError:
            raise ValidationError("Não é possível excluir: o leite já foi coletado ou descartado. Revise as movimentações do tanque antes de remover a produção.")


def validate_ledger(tank):
    balance = ZERO
    for row in tank.movements.filter(cancelled_at__isnull=True).order_by("date", "created_at", "id"):
        balance += row.liters if row.kind == "production" else -row.liters
        if balance < 0:
            raise ValidationError({"liters": "Saldo insuficiente na data do lançamento. Confira as entradas e coletas anteriores."})
        if balance > tank.capacity_liters:
            raise ValidationError({"liters": "O lançamento ultrapassa a capacidade do tanque. Confira o histórico ou selecione outro tanque."})
    return balance


class TankVersionConflict(APIException):
    status_code = 409
    default_detail = "O tanque foi alterado. Consulte a ficha antes de editar novamente."


@transaction.atomic
def save_tank(user, data, instance=None, *, expected_version=None):
    farm = instance.farm if instance else data["farm"]
    Farm.objects.select_for_update().get(pk=farm.pk)
    if farm.organization_id != user.organization_id:
        raise PermissionDenied("Fazenda indisponível.")
    if instance:
        instance = MilkTank.objects.select_for_update().get(pk=instance.pk)
        if expected_version is not None and instance.updated_at != expected_version:
            raise TankVersionConflict()
        if "name" in data and MilkTank.objects.filter(farm=farm, name=data["name"]).exclude(pk=instance.pk).exists():
            raise ValidationError({"name": "Já existe um tanque com este nome na fazenda."})
        if data.get("farm", farm) != farm:
            raise ValidationError({"farm": "A fazenda do tanque não pode ser alterada."})
        if (
            data.get("is_active") is True
            and not instance.is_active
            and MilkTank.objects.filter(farm=farm, is_active=True).exists()
        ):
            raise ValidationError({"is_active": "Cada fazenda tem um único tanque de leite ativo."})
        if data.get("is_active") is False and validate_ledger(instance) != 0:
            raise ValidationError({"is_active": "Esvazie o tanque por coleta ou descarte antes de desativá-lo."})
        capacity_changed = "capacity_liters" in data and data["capacity_liters"] != instance.capacity_liters
        for key, value in data.items(): setattr(instance, key, value)
        if capacity_changed:
            try:
                validate_ledger(instance)
            except ValidationError:
                raise ValidationError({"capacity_liters": "A capacidade é menor que o volume já armazenado no histórico do tanque."})
        instance.save()
        return instance
    if MilkTank.objects.filter(farm=farm, is_active=True).exists():
        raise ValidationError({"farm": "Cada fazenda tem um único tanque de leite. Ajuste o tanque existente."})
    if MilkTank.objects.filter(farm=farm, name=data["name"]).exists():
        raise ValidationError({"name": "Já existe um tanque com este nome na fazenda."})
    return MilkTank.objects.create(**data)


@transaction.atomic
def move_milk(user, data, *, match_request=False):
    tank = data["tank"]
    Farm.objects.select_for_update().get(pk=tank.farm_id)
    tank = MilkTank.objects.select_for_update().select_related("farm").get(pk=tank.pk)
    previous = tank.movements.filter(request_key=data["request_key"]).first()
    if previous:
        if match_request and any(getattr(previous, field) != data.get(field, "") for field in ["kind", "date", "liters", "buyer", "driver", "vehicle", "document", "reason", "notes"]):
            raise TankVersionConflict("A chave já pertence a outro movimento. Confira o lançamento original.")
        return previous
    if not tank.is_active: raise ValidationError({"tank": "Tanque inativo."})
    financial = data.pop("generate_receivable", False)
    due = data.pop("due_date", None)
    if user.role not in {"admin", "manager"} and (financial or data.get("unit_price") is not None):
        raise PermissionDenied("Valores e receitas exigem gerente ou administrador.")
    if data["kind"] == "production" and data["liters"] > production_available(tank.farm, data["date"])["available"]:
        raise ValidationError({"liters": "Volume superior à produção aproveitável ainda não destinada a tanques nesta fazenda e data."})
    if data.get("unit_price") is not None:
        data["amount"] = (data["unit_price"] * data["liters"]).quantize(Decimal(".01"))
        if data["amount"] <= 0 or data["amount"] > Decimal("9999999999.99"):
            raise ValidationError({"unit_price": "Valor total fora dos limites permitidos."})
    movement = MilkTankMovement.objects.create(**data, created_by=user)
    validate_ledger(tank)
    if financial:
        create_receivable(user, movement, due)
    return movement


def create_receivable(user, movement, due=None):
    """Pending "Venda de leite" title of a priced collection (segment derived from SALE-MILK-TANK-)."""
    from apps.finance.models import FinancialCategory, Transaction
    from .models import Species
    tank = movement.tank
    category, _ = FinancialCategory.objects.get_or_create(organization=tank.farm.organization, name="Venda de leite", category_type="revenue")
    species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name":"Bovinos"})
    movement.receivable = Transaction.objects.create(organization=tank.farm.organization, farm=tank.farm, species=species, category=category,
        description=f"Coleta de leite · {tank.name} · {movement.buyer}", amount=movement.amount, due_date=due or movement.date,
        status="pending", reference=f"SALE-MILK-TANK-{movement.pk}", created_by=user, notes=movement.document)
    movement.save(update_fields=["receivable", "updated_at"])
    return movement.receivable


@transaction.atomic
def cancel_movement(user, movement, reason, *, operational_only=False):
    Farm.objects.select_for_update().get(pk=movement.tank.farm_id)
    tank = MilkTank.objects.select_for_update().get(pk=movement.tank_id)
    movement = MilkTankMovement.objects.select_for_update().get(pk=movement.pk)
    if operational_only and (movement.receivable_id or movement.unit_price is not None or movement.amount is not None):
        raise PermissionDenied("Esta coleta possui valores ou vínculo financeiro. Confira e cancele no sistema web.")
    if movement.cancelled_at: return movement
    if movement.receivable_id:
        from apps.finance.models import Transaction
        title = Transaction.objects.select_for_update().get(pk=movement.receivable_id)
        if title.status == "paid": raise ValidationError("Estorne o recebimento no financeiro antes de cancelar esta coleta.")
        title.status = "cancelled"; title.save(update_fields=["status", "updated_at"])
    movement.cancelled_at = timezone.now(); movement.cancelled_by = user; movement.cancellation_reason = reason
    movement.save(update_fields=["cancelled_at", "cancelled_by", "cancellation_reason", "updated_at"])
    # A delivery takes its discard with it: the milk of both returns to the tank.
    movement.delivery_discards.filter(cancelled_at__isnull=True).update(
        cancelled_at=movement.cancelled_at, cancelled_by=user, cancellation_reason=reason, updated_at=movement.cancelled_at)
    validate_ledger(tank)
    return movement


DELIVERY_DISCARD_REASON = "Descarte na entrega"


@transaction.atomic
def deliver_milk(user, data):
    """Delivery to a buyer: one collection plus, when informed, the milk discarded at delivery, atomically.

    The collection carries the buyer and the price (the sale); the discard is a regular discard movement
    linked to it, so every report that already reads collections and discards keeps the same rule.
    A retry with the same request key returns the original delivery.
    """
    discarded = data.pop("discarded_liters", ZERO) or ZERO
    # A priced delivery is a sale: it always creates the receivable (due on the delivery date), so the
    # Financeiro and the dashboards count the same revenue as the reports.
    priced = data.get("unit_price") is not None
    collection = move_milk(user, {**data, "kind": "collection", "generate_receivable": priced, **({"due_date": data["date"]} if priced else {})}, match_request=True)
    if discarded > 0 and not collection.delivery_discards.exists():
        move_milk(user, {"tank": data["tank"], "kind": "discard", "date": data["date"], "liters": discarded,
                         "reason": DELIVERY_DISCARD_REASON, "notes": data.get("notes", ""),
                         "request_key": uuid.uuid5(data["request_key"], "delivery-discard"), "delivery": collection})
    return collection


def ledger_balances(tank_ids):
    """Running balance after each active movement, in ledger order (same order validate_ledger enforces)."""
    balances, running = {}, {}
    rows = MilkTankMovement.objects.filter(tank_id__in=tank_ids, cancelled_at__isnull=True).order_by("tank_id", "date", "created_at", "id")
    for row in rows.only("id", "tank_id", "kind", "liters"):
        value = running.get(row.tank_id, ZERO) + (row.liters if row.kind == "production" else -row.liters)
        running[row.tank_id] = balances[row.pk] = value
    return balances


@transaction.atomic
def record_quality(user, data, *, match_request=False):
    tank = data["tank"]
    Farm.objects.select_for_update().get(pk=tank.farm_id)
    tank = MilkTank.objects.select_for_update().get(pk=tank.pk)
    existing = tank.quality_records.filter(request_key=data["request_key"]).first()
    if existing:
        if match_request and any(getattr(existing, field) != data.get(field, None if field in ["temperature_c", "fat_percent", "protein_percent", "scc", "tbc"] else "not_tested" if field == "antibiotics" else "") for field in ["date", "sample", "temperature_c", "fat_percent", "protein_percent", "scc", "tbc", "antibiotics", "notes"]):
            raise TankVersionConflict("A chave já pertence a outra análise. Confira o registro original.")
        return existing
    if not tank.is_active: raise ValidationError({"tank": "Tanque inativo."})
    return MilkTankQuality.objects.create(**data, created_by=user)


@transaction.atomic
def delete_milk(record, *, worksheet=False):
    farm = record.farm if isinstance(record, CattleMilkDailyTotal) else record.animal.farm
    Farm.objects.select_for_update().get(pk=farm.pk)
    record = type(record).objects.select_for_update().get(pk=record.pk)
    if isinstance(record, CattleMilkDailyTotal) and not worksheet and hasattr(record, 'worksheet'):
        raise ValidationError("Exclua este total na planilha leiteira para estornar também a alimentação vinculada.")
    day = record.date
    record.delete()
    protect_production(farm, day)
