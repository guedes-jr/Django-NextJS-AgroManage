"""Register the vaccines on one dairy animal's application form together."""
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from apps.inventory.choices import Segmento, segment_items_q
from . import mobile_vaccination as vaccination
from .models import Animal, HistoricoEvento, VaccinationRecord

MAX_APPLICATIONS = 20


class Dose(vaccination.Strict):
    vaccine_item = serializers.UUIDField(required=False, allow_null=True, default=None)
    vaccine_name = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    dosage_ml = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=vaccination.CENT, allow_null=True)
    dose_type = serializers.ChoiceField(choices=VaccinationRecord.DoseType.choices)

    def validate(self, values):
        if bool(values["vaccine_item"]) == bool(values["vaccine_name"]):
            raise serializers.ValidationError("Selecione uma vacina do estoque ou informe o nome da vacina externa.")
        if values["vaccine_item"] and values["dosage_ml"] is None:
            raise serializers.ValidationError({"dosage_ml": "Informe a dosagem da vacina do estoque."})
        return values


class Input(vaccination.Strict):
    application_date = serializers.DateField()
    request_key = serializers.UUIDField()
    notes = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")
    doses = Dose(many=True, min_length=1, max_length=MAX_APPLICATIONS)

    def validate_doses(self, values):
        identities = [(row["vaccine_item"], row["vaccine_name"].casefold()) for row in values]
        if len(set(identities)) != len(identities):
            raise serializers.ValidationError("Informe cada vacina uma única vez no lançamento.")
        return values


def patient(user, animal_id, farm_id, *, lock=False):
    vaccination.writable(user)
    if user.role == "operator" and not vaccination.species(user).filter(code="bovinos").exists():
        raise PermissionDenied()
    rows = Animal.objects.select_related("farm", "species").filter(
        farm_id=farm_id, farm__organization_id=user.organization_id,
        species__code="bovinos", cattle_purpose="dairy", status="active",
    )
    if lock:
        rows = rows.select_for_update(of=("self",))
    return get_object_or_404(rows, pk=animal_id)


def catalog(user, search):
    return vaccination.catalog(user, {"species": "bovinos", "search": search}).filter(
        segment_items_q(Segmento.PECUARIA_LEITEIRA)
    )


@transaction.atomic
def register(user, animal_id, farm_id, values):
    animal = patient(user, animal_id, farm_id, lock=True)
    key = str(values["request_key"])
    digest = vaccination.fingerprint({"user": str(user.pk), "command": Input(values).data})
    past = list(HistoricoEvento.objects.filter(
        matriz=animal, farm_id=farm_id, tipo_evento="Vacinação", metadata__dairy_application=key,
    ).values_list("metadata", flat=True))

    if past:
        if len(past) != len(values["doses"]) or any(item["dairy_application_digest"] != digest for item in past):
            raise vaccination.Conflict("Esta chave já foi usada em outro lançamento de vacinas.")
        return {"ids": [item["vaccination_record_id"] for item in sorted(past, key=lambda item: item["dairy_application_position"])]}

    target = vaccination.target_data(animal, "animal")
    common = {
        "target_kind": "animal", "target": animal.pk, "expected_farm": farm_id,
        "application_date": values["application_date"], "next_dose_date": None, "applicator": "", "notes": values["notes"],
    }
    vaccination.validate_application_date(animal, common)
    segment = segment_items_q(Segmento.PECUARIA_LEITEIRA)
    evaluated = {}
    # Lock stock items in the same order even when the rows were entered in a different order.
    for index, dose in sorted(enumerate(values["doses"]), key=lambda entry: str(entry[1]["vaccine_item"] or "")):
        command = {**common, **dose}
        if dose["vaccine_item"]:
            public, _, _, item, lots, cost = vaccination.evaluate(user, command, lock=True, patient=animal, item_scope=segment)
        else:
            public = {"target": target, "dosage_ml": str(dose["dosage_ml"]) if dose["dosage_ml"] is not None else None,
                      "inventory_quantity": None, "lots": []}
            item, lots, cost = None, [], None
        evaluated[index] = (command, public, item, lots, cost)

    ids = []
    for index in range(len(values["doses"])):
        command, public, item, lots, cost = evaluated[index]
        result = vaccination.record_application(user, command, public, animal, item, lots, cost, metadata={
            "dairy_application": key, "dairy_application_digest": digest, "dairy_application_position": index,
        })
        ids.append(result["id"])
    return {"ids": ids}
