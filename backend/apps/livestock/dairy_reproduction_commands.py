"""Dairy reproduction commands that have no dedicated model: heat, pre-breeding exam and dry-off with medication.

Heat and exam are history events (the cattle history already records "Secagem" and "Perda gestacional"
the same way). A dry-off with medication also confirms a sanitary management through the existing
service, so stock, withdrawal and cost follow the same path as any other cattle treatment.
"""
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from .cattle_serializers import past_date
from .dairy_reproduction import EXAM_EVENT, HEAT_EVENT
from .models import Animal, CattleManagement, CattleManagementEntry, HistoricoEvento, Mating

CANCEL_HEAT_DAYS = 2
READY_FROM = {"vazia", "em_preparo", "descanso", "aguardando_cobertura"}


class HeatInput(serializers.Serializer):
    date = serializers.DateField(validators=[past_date])
    notes = serializers.CharField(required=False, allow_blank=True, max_length=2000, default="")


class ExamInput(HeatInput):
    result = serializers.ChoiceField(choices=["fit", "unfit", "wait", "release_iatf", "release_insemination"])
    cost_per_animal = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"), required=False, default=Decimal("0.00"))


class DryOffInput(serializers.Serializer):
    date = serializers.DateField(validators=[past_date])
    notes = serializers.CharField(max_length=2000)
    inventory_lot = serializers.UUIDField(required=False, allow_null=True, default=None)
    inventory_quantity = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"), required=False, allow_null=True, default=None)
    milk_withdrawal_until = serializers.DateField(required=False, allow_null=True, default=None)
    meat_withdrawal_until = serializers.DateField(required=False, allow_null=True, default=None)

    def validate(self, attrs):
        if bool(attrs["inventory_lot"]) != bool(attrs["inventory_quantity"]):
            raise ValidationError("Informe o lote do medicamento e a quantidade, ou nenhum dos dois.")
        for key in ("milk_withdrawal_until", "meat_withdrawal_until"):
            if attrs[key] and attrs[key] < attrs["date"]:
                raise ValidationError({key: "A carência não pode terminar antes da secagem."})
        return attrs


def _female(animal, day):
    animal = Animal.objects.select_for_update(of=("self",)).select_related("farm").get(pk=animal.pk)
    if animal.status != "active" or animal.gender != "F" or animal.category not in ("Vaca", "Matriz", "Novilha") or animal.cattle_purpose != "dairy":
        raise ValidationError("Selecione uma vaca ou novilha ativa da pecuária leiteira.")
    if (animal.entry_date and day < animal.entry_date) or (animal.birth_date and day < animal.birth_date):
        raise ValidationError({"date": "A data não pode anteceder o nascimento ou a entrada na fazenda."})
    if animal.reproductive_status in ("coberta", "gestante"):
        raise ValidationError("O animal está coberto ou gestante.")
    return animal


@transaction.atomic
def record_heat(animal, values):
    animal = _female(animal, values["date"])
    if HistoricoEvento.objects.filter(matriz=animal, tipo_evento=HEAT_EVENT, data_evento=values["date"]).exists():
        raise ValidationError("O cio deste dia já foi registrado.")
    HistoricoEvento.objects.create(farm=animal.farm, matriz=animal, tipo_evento=HEAT_EVENT, data_evento=values["date"],
                                   descricao=values.get("notes", ""), metadata={"source": "dairy_reproduction"})
    animal.save(update_fields=["updated_at"])
    return animal


@transaction.atomic
def cancel_heat(animal):
    """Undo a heat recorded by mistake, while it has not led to a service."""
    animal = Animal.objects.select_for_update(of=("self",)).get(pk=animal.pk)
    heat = HistoricoEvento.objects.filter(matriz=animal, tipo_evento=HEAT_EVENT).order_by("-data_evento", "-created_at").first()
    if not heat or (timezone.localdate() - heat.data_evento).days > CANCEL_HEAT_DAYS:
        raise ValidationError(f"Só é possível cancelar um cio registrado nos últimos {CANCEL_HEAT_DAYS} dias.")
    if Mating.objects.filter(female=animal, mating_date__gte=heat.data_evento).exists():
        raise ValidationError("Este cio já resultou em cobertura e não pode ser cancelado.")
    heat.delete()
    animal.save(update_fields=["updated_at"])


@transaction.atomic
def breeding_exam(animal, values, user):
    animal = _female(animal, values["date"])
    result = values["result"]
    cost = values.get("cost_per_animal", Decimal("0.00"))
    metadata = {"result": result, "cost_per_animal": str(cost)}
    if cost:
        from .cattle_services import confirm_cattle_management

        management = CattleManagement.objects.create(
            farm=animal.farm, kind="sanitary", date=values["date"], description=f"Ultrassom antes de cobrir · {animal.identifier}",
            treatment_type="exam", cost_per_animal=cost, notes=values.get("notes", ""), created_by=user,
        )
        CattleManagementEntry.objects.create(management=management, animal=animal)
        confirm_cattle_management(management, user)
        metadata["management_id"] = str(management.pk)
    HistoricoEvento.objects.create(farm=animal.farm, matriz=animal, tipo_evento=EXAM_EVENT, data_evento=values["date"],
                                   descricao=values.get("notes", ""), metadata=metadata)
    if result in ("fit", "release_iatf", "release_insemination") and animal.reproductive_status in READY_FROM:
        animal.reproductive_status = "pronta"
    animal.save(update_fields=["reproductive_status", "updated_at"])
    return animal


@transaction.atomic
def dry_off(animal, values, user):
    """Dry-off; with a medication lot it also confirms a sanitary treatment for the same day."""
    from .cattle_services import confirm_cattle_management, record_cattle_event
    if animal.cattle_purpose != "dairy":
        raise ValidationError("A secagem pela reprodução leiteira vale só para animais de leite.")
    record_cattle_event(animal, {"kind": "dry_off", "date": values["date"], "notes": values["notes"]})
    if not values["inventory_lot"]:
        return None
    from apps.inventory.models import LoteEstoque
    lot = LoteEstoque.objects.filter(pk=values["inventory_lot"], item__organization_id=user.organization_id).first()
    if not lot:
        raise ValidationError({"inventory_lot": "Lote de medicamento não encontrado."})
    management = CattleManagement.objects.create(
        farm=animal.farm, kind="sanitary", date=values["date"], description=f"Secagem · {animal.identifier}"[:200],
        treatment_type="medication", inventory_lot=lot, inventory_quantity_per_animal=values["inventory_quantity"],
        milk_withdrawal_until=values["milk_withdrawal_until"], meat_withdrawal_until=values["meat_withdrawal_until"],
        notes=values["notes"], created_by=user,
    )
    CattleManagementEntry.objects.create(management=management, animal=animal)
    return confirm_cattle_management(management, user)


class SaleInput(serializers.Serializer):
    date = serializers.DateField(validators=[past_date])
    buyer = serializers.CharField(max_length=200)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"), required=False, allow_null=True, default=None)
    weight_kg = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=Decimal("0.01"), required=False, allow_null=True, default=None)
    price_per_kg = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"), required=False, allow_null=True, default=None)
    due_date = serializers.DateField(required=False, allow_null=True, default=None)
    notes = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["amount"] is None:
            if attrs["weight_kg"] is None or attrs["price_per_kg"] is None:
                raise ValidationError("Informe o valor total ou o peso e o preço por kg.")
            attrs["amount"] = (attrs["weight_kg"] * attrs["price_per_kg"]).quantize(Decimal("0.01"))
        if attrs["due_date"] and attrs["due_date"] < attrs["date"]:
            raise ValidationError({"due_date": "O vencimento não pode anteceder a venda."})
        return attrs


class CullInput(serializers.Serializer):
    date = serializers.DateField(validators=[past_date])
    reason = serializers.ChoiceField(choices=["low_production", "reproductive", "health", "age", "behavior", "other"])
    notes = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")


class MoveBatchInput(serializers.Serializer):
    destination = serializers.UUIDField()
    reason = serializers.CharField(max_length=300)


CULL_REASONS = {"low_production": "Baixa produção", "reproductive": "Problema reprodutivo", "health": "Problema sanitário",
                "age": "Idade", "behavior": "Comportamento", "other": "Outro"}


def _leaving(animal, day):
    """Active dairy animal that may leave the herd on ``day`` (no meat withdrawal in force)."""
    from .cattle_selectors import cattle_withdrawals
    animal = Animal.objects.select_for_update(of=("self",)).select_related("farm", "batch", "species").get(pk=animal.pk)
    if animal.status != "active" or animal.cattle_purpose != "dairy":
        raise ValidationError("Selecione um animal ativo da pecuária leiteira.")
    if animal.entry_date and day < animal.entry_date:
        raise ValidationError({"date": "A data não pode anteceder a entrada na fazenda."})
    withdrawal = cattle_withdrawals(Animal.objects.filter(pk=animal.pk)).values_list("meat_withdrawal_until", flat=True).first()
    if withdrawal and withdrawal >= day:
        raise ValidationError({"date": f"Há carência de carne vigente até {withdrawal.strftime('%d/%m/%Y')}."})
    return animal


def _leave_batch(animal):
    """An identified animal leaving the herd also leaves its lot's head count, as a partial lot sale does."""
    from .models import AnimalBatch
    if not animal.batch_id:
        return
    batch = AnimalBatch.objects.select_for_update().get(pk=animal.batch_id)
    if batch.quantity > 0:
        batch.quantity -= 1
        batch.save(update_fields=["quantity", "updated_at"])


@transaction.atomic
def sell_animal(user, animal, values):
    """Individual sale: revenue in Finance with the dairy segment, like a lot sale (category "Venda de Animais")."""
    from apps.finance.models import FinancialCategory, Transaction
    animal = _leaving(animal, values["date"])
    category, _ = FinancialCategory.objects.get_or_create(organization=animal.farm.organization, name="Venda de Animais", category_type="revenue")
    revenue = Transaction.objects.create(
        organization=animal.farm.organization, farm=animal.farm, species=animal.species, category=category,
        description=f"Venda de animal: {animal.identifier}", amount=values["amount"], due_date=values["due_date"] or values["date"],
        status="pending", reference=f"SALE-ANIMAL-{animal.pk}", notes=values["notes"], segmento="pecuaria-leiteira", created_by=user,
    )
    _leave_batch(animal)
    animal.status = "sold"
    animal.save(update_fields=["status", "updated_at"])
    weight = values["weight_kg"] or animal.current_weight_kg
    metadata = {"batch_code": animal.identifier, "animal": str(animal.pk), "quantity": 1, "buyer": values["buyer"], "amount": str(values["amount"]),
                "weight_kg": str(weight) if weight else "", "price_per_kg": str(values["price_per_kg"]) if values["price_per_kg"] else "",
                "notes": values["notes"], "transaction_reference": revenue.reference, "transaction": str(revenue.pk), "mode": "animal",
                "reason": values.get("reason", ""), "category": animal.category or "", "lot": animal.batch.batch_code if animal.batch_id else "",
                "request_key": values.get("request_key", "")}
    HistoricoEvento.objects.create(farm=animal.farm, matriz=animal, tipo_evento="Venda de Animais", descricao=revenue.description,
                                   data_evento=values["date"], metadata=metadata)
    return metadata


@transaction.atomic
def cull_animal(animal, values):
    """Cull: the animal leaves the active herd with a reason and no value (a slaughter sale uses sell_animal)."""
    animal = _leaving(animal, values["date"])
    _leave_batch(animal)
    animal.status = "finished"
    animal.save(update_fields=["status", "updated_at"])
    HistoricoEvento.objects.create(farm=animal.farm, matriz=animal, tipo_evento="Descarte", data_evento=values["date"],
                                   descricao=f"{CULL_REASONS[values['reason']]}. {values['notes']}".strip(), metadata={"reason": values["reason"]})


@transaction.atomic
def move_batch(user, animal, values):
    """Move one identified animal through the existing lot transfer (same rules, head counts and purchase-value share)."""
    from uuid import uuid4
    from .cattle_improvements import transfer, transfer_preview
    if not animal.batch_id:
        raise ValidationError("O animal não está em um lote. Vincule-o a um lote no cadastro.")
    data = {"source": animal.batch_id, "destination": values["destination"], "quantity": 1, "animals": [animal.pk],
            "date": timezone.localdate(), "reason": values["reason"], "request_key": uuid4()}
    preview = transfer_preview(user, **data)
    return transfer(user, {**data, "expected_source": preview["source_before"], "expected_destination": preview["destination_before"]})
