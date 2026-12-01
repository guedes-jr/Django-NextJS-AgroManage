"""Execute or reschedule the current IATF stage from dairy reproduction."""
from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import exceptions, serializers
from apps.tasks.models import Task

from .cattle_improvements import execute_protocol_step
from .cattle_operations import pending_dairy_protocol_steps
from .mobile_cattle_occurrence import writable
from .mobile_vaccination import Strict
from .models import Animal, HistoricoEvento

STAGE_EVENT = "Etapa do protocolo IATF"


class StageChanged(exceptions.APIException):
    status_code = 409
    default_detail = "A etapa ou a data prevista mudou. Atualize os dados do animal."


class Input(Strict):
    step = serializers.UUIDField()
    expected_date = serializers.DateField()
    outcome = serializers.ChoiceField(choices=["done", "rescheduled"])
    date = serializers.DateField()
    cost = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"), required=False)
    notes = serializers.CharField(max_length=1000, default="", allow_blank=True)

    def validate(self, values):
        if values["outcome"] == "rescheduled" and "cost" in values:
            raise serializers.ValidationError({"cost": "Informe custo apenas para uma etapa realizada."})
        return values


def stage_details(step):
    snapshot = step.run.steps_snapshot
    plan = snapshot[step.number] if 0 <= step.number < len(snapshot) else {}
    name = plan.get("name") or step.task.title
    duration = step.run.protocol.standard_dairy_days
    if duration in (10, 11):
        name = {
            0: "Início do protocolo (D0)",
            1: f"Retirada do dispositivo (D{duration - 2})",
            2: f"Inseminação (D{duration})",
        }.get(step.number, name)
    return {"step": str(step.pk), "date": step.task.due_date, "title": name, "run": str(step.run_id),
            "instructions": plan.get("name", ""), "start_date": str(step.run.start_date),
            "is_insemination": is_insemination(step)}


def can_execute(user, assignee_id, creator_id):
    return user.role != "operator" or user.pk in (assignee_id, creator_id)


def is_insemination(step):
    return step.run.protocol.standard_dairy_days in (10, 11) and step.number == 2


def current_step(animal, lock=False):
    query = pending_dairy_protocol_steps().filter(run__animal=animal).select_related("task", "run__protocol")
    if lock:
        query = query.select_for_update(of=("self", "task"))
    return query.order_by("task__due_date", "number", "pk").first()


def link_insemination(user, animal, mating):
    """Close the final standard stage when a guided IATF coverage was saved."""
    step = current_step(animal, lock=True)
    if not step or not is_insemination(step) or not can_execute(user, step.task.assigned_to_id, step.run.created_by_id):
        return
    earlier = list(step.run.executions.filter(number__lt=step.number).values_list("executed_date", flat=True))
    if None in earlier or not earlier or mating.mating_date < max(earlier):
        return
    execute_protocol_step(user, step, mating.mating_date, mating.notes[:1000], mating=mating)


@transaction.atomic
def save(user, animal_id, farm_id, values):
    writable(user)
    animal = get_object_or_404(Animal.objects.select_for_update(of=("self",)).filter(
        farm_id=farm_id, farm__organization_id=user.organization_id, status="active",
        cattle_purpose="dairy", species__code="bovinos", gender="F", category__in=("Vaca", "Matriz", "Novilha"),
    ), pk=animal_id)
    step = current_step(animal, lock=True)
    if not step or step.pk != values["step"] or step.task.due_date != values["expected_date"]:
        raise StageChanged()
    if not can_execute(user, step.task.assigned_to_id, step.run.created_by_id):
        raise exceptions.PermissionDenied()
    earlier = list(step.run.executions.filter(number__lt=step.number).values_list("executed_date", flat=True))
    if None in earlier:
        raise serializers.ValidationError({"step": "Conclua as etapas anteriores."})
    day = values["date"]
    today = timezone.localdate()
    step_title = stage_details(step)["title"]
    metadata = {"step_id": str(step.pk), "run_id": str(step.run_id), "outcome": values["outcome"], "stage_title": step_title}
    if values["outcome"] == "done":
        if not max([step.run.start_date, *earlier]) <= day <= today:
            raise serializers.ValidationError({"date": "Use uma data entre a última etapa (ou o início) e hoje."})
        execute_protocol_step(user, step, day, values["notes"], documentary=True)
        description = f"{step_title} · Feito"
        if "cost" in values:
            metadata["stage_cost"] = str(values["cost"])
    else:
        if day < max([today, step.run.start_date, *earlier]) or day == step.task.due_date:
            raise serializers.ValidationError({"date": "Informe uma nova data a partir de hoje e do início do protocolo."})
        shift = day - step.task.due_date
        remaining = pending_dairy_protocol_steps().filter(run=step.run, number__gte=step.number).select_related(
            "task",
        ).select_for_update(of=("self", "task")).order_by("number")
        tasks = [pending.task for pending in remaining]
        try:
            for task in tasks:
                task.due_date += shift
                task.updated_at = timezone.now()
        except OverflowError as error:
            raise serializers.ValidationError({"date": "A nova data ultrapassa o intervalo permitido."}) from error
        Task.objects.bulk_update(tasks, ["due_date", "updated_at"])
        metadata.update({"previous_due_date": str(step.task.due_date), "new_due_date": str(day)})
        description = f"{step_title} · Não feito · Remarcado para {day:%d/%m/%Y}"
    if values["notes"]:
        description += f" · {values['notes']}"
    HistoricoEvento.objects.create(farm_id=animal.farm_id, matriz=animal, tipo_evento=STAGE_EVENT,
        data_evento=day if values["outcome"] == "done" else today, descricao=description, metadata=metadata)
    return {"id": str(step.pk), "outcome": values["outcome"], "detail": "Etapa registrada."}
