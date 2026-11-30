"""Review and confirm same-farm dairy reproductive events."""
from decimal import Decimal

from django.core import signing
from django.db import transaction
from django.utils import timezone
from rest_framework import exceptions, serializers

from . import mobile_birth, mobile_mating
from .cattle_services import record_cattle_event
from .mobile_reproduction import rows
from .mobile_vaccination import Strict
from .models import Animal, CattleAnimalProfile


class Calving(Strict):
    animal = serializers.UUIDField()
    outcome = serializers.ChoiceField(choices=["alive", "stillborn"])
    calf_identifier = serializers.CharField(max_length=50, allow_blank=True, default="")
    calf_gender = serializers.ChoiceField(choices=["M", "F"], allow_null=True, default=None)


class Input(Strict):
    farm = serializers.UUIDField()
    animals = serializers.ListField(child=serializers.UUIDField(), min_length=2, max_length=20)
    operation = serializers.ChoiceField(choices=["ai", "iatf", "natural", "dry_off", "birth"])
    date = serializers.DateField()
    sire_info = serializers.CharField(max_length=100, allow_blank=True, default="")
    notes = serializers.CharField(max_length=2000, allow_blank=True, default="")
    semen_lot = serializers.UUIDField(required=False)
    semen_quantity = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"), required=False)
    calvings = Calving(many=True, max_length=20, default=list)

    def validate(self, values):
        if len(set(values["animals"])) != len(values["animals"]):
            raise serializers.ValidationError({"animals": "Selecione cada animal apenas uma vez."})
        if values["date"] > timezone.localdate():
            raise serializers.ValidationError({"date": "A data não pode ser futura."})
        operation = values["operation"]
        stock = values.get("semen_lot")
        if bool(stock) != bool(values.get("semen_quantity")) or stock and operation not in {"ai", "iatf"}:
            raise serializers.ValidationError({"semen_lot": "Informe lote e quantidade por animal somente para IA ou IATF."})
        required = {"dry_off": "notes", "ai": "sire_info", "iatf": "sire_info", "natural": "sire_info"}.get(operation)
        if required and not stock and not values[required]:
            raise serializers.ValidationError({required: "Preencha este campo."})
        if operation == "birth":
            calvings = values["calvings"]
            if sorted(row["animal"] for row in calvings) != sorted(values["animals"]):
                raise serializers.ValidationError({"calvings": "Informe o resultado de parto para cada matriz."})
            identifiers = [row["calf_identifier"].casefold() for row in calvings if row["outcome"] == "alive"]
            if len(set(identifiers)) != len(identifiers):
                raise serializers.ValidationError({"calvings": "Use um brinco diferente para cada cria."})
        elif values["calvings"]:
            raise serializers.ValidationError({"calvings": "Os resultados de parto só se aplicam ao lançamento de parto."})
        return values


SALT = "livestock.dairy-group-events.v1"


def authorize(user, operation):
    mobile_mating.writable(user)
    if operation == "dry_off" and user.role not in {"admin", "manager"}:
        raise exceptions.PermissionDenied()


def dry_off_target(user, scope, animal_id, day, lock=False):
    queryset = rows(user, {**scope, "search": ""}).filter(pk=animal_id, gender="F")
    if lock:
        queryset = queryset.select_for_update(of=("self",))
    animal = queryset.first()
    if not animal:
        raise exceptions.NotFound()
    profile = CattleAnimalProfile.objects.filter(animal=animal).first()
    if not (profile.is_lactating if profile else animal.reproductive_status == "lactante"):
        raise mobile_mating.Conflict("O animal já não está em lactação.")
    if (animal.entry_date and day < animal.entry_date) or (animal.birth_date and day < animal.birth_date):
        raise serializers.ValidationError({"date": "A secagem não pode anteceder nascimento ou entrada."})
    version = [animal.updated_at.isoformat(), profile.updated_at.isoformat() if profile else None]
    return animal, version


def review(user, values):
    operation = values["operation"]
    authorize(user, operation)
    scope = {"production": "dairy", "farm": str(values["farm"])}
    entries = []
    calvings = {row["animal"]: row for row in values["calvings"]}
    sire_fields = {"sire_info": values["sire_info"]}
    if values.get("semen_lot"):
        sire_fields = {"semen_lot": values["semen_lot"], "semen_quantity": values["semen_quantity"]}
        mobile_mating.semen_stock(user, scope, {"mating_date": values["date"], **sire_fields,
            "semen_quantity": values["semen_quantity"] * len(values["animals"])}, lock=False)
    if operation == "natural":
        sire = Animal.objects.filter(farm__organization_id=user.organization_id, farm_id=scope["farm"], cattle_purpose="dairy",
            species__code="bovinos", gender="M", status="active", identifier=values["sire_info"]).first()
        if not sire:
            raise serializers.ValidationError({"sire_info": "Informe o brinco de um touro ativo da mesma fazenda."})
        sire_fields = {"sire": sire.pk, "expected_sire_farm": sire.farm_id, "sire_version": sire.updated_at}
    for animal_id in sorted(values["animals"]):
        if operation == "dry_off":
            animal, version = dry_off_target(user, scope, animal_id, values["date"])
            entry = {"identifier": animal.identifier, "version": version}
        elif operation == "birth":
            animal, pregnancy, _, _ = mobile_birth.context(user, animal_id, scope)
            calving = calvings[animal_id]
            command = mobile_birth.Input(data={
                "expected_farm": scope["farm"], "animal_version": animal.updated_at,
                "expected_pregnancy": pregnancy.pk, "pregnancy_version": pregnancy.updated_at,
                "date": values["date"], "notes": values["notes"],
                "outcome": calving["outcome"], "calf_identifier": calving["calf_identifier"],
                "calf_gender": calving["calf_gender"],
                "calf_purpose": animal.cattle_purpose if calving["outcome"] == "alive" else None,
            })
            command.is_valid(raise_exception=True)
            preview = mobile_birth.preview(user, animal_id, scope, command.validated_data)
            entry = {"identifier": animal.identifier, "token": preview["preview_token"]}
        else:
            animal = mobile_mating.target(user, animal_id, scope)
            command = mobile_mating.Input(data={
                "expected_farm": scope["farm"], "animal_version": animal.updated_at,
                "mating_date": values["date"], "mating_type": operation,
                **sire_fields, "notes": values["notes"],
            })
            command.is_valid(raise_exception=True)
            preview = mobile_mating.preview(user, animal_id, scope, command.validated_data)
            entry = {"identifier": animal.identifier, "token": preview["preview_token"]}
        entries.append({"id": str(animal_id), **entry})
    token = signing.dumps({
        "user": str(user.pk), "org": str(user.organization_id), "scope": scope, "operation": operation,
        "date": str(values["date"]), "notes": values["notes"], "entries": entries,
    }, salt=SALT, compress=True)
    return {"preview_token": token, "animals": [{"id": row["id"], "identifier": row["identifier"]} for row in entries]}


@transaction.atomic
def confirm(user, token):
    try:
        intent = signing.loads(token, salt=SALT, max_age=900)
    except signing.BadSignature as error:
        raise mobile_mating.Conflict("A revisão venceu. Revise o grupo novamente.") from error
    if intent["user"] != str(user.pk) or intent["org"] != str(user.organization_id):
        raise exceptions.PermissionDenied()
    operation = intent["operation"]
    authorize(user, operation)
    scope = intent["scope"]
    participants = list(rows(user, {**scope, "search": ""}).filter(
        pk__in=[entry["id"] for entry in intent["entries"]], gender="F",
    ).order_by("pk").select_for_update(of=("self",)).values_list("pk", flat=True))
    if len(participants) != len(intent["entries"]):
        raise mobile_mating.Conflict("A seleção do grupo mudou. Revise novamente.")
    for entry in intent["entries"]:
        if operation == "dry_off":
            day = serializers.DateField().run_validation(intent["date"])
            animal, version = dry_off_target(user, scope, entry["id"], day, lock=True)
            if version != entry["version"]:
                raise mobile_mating.Conflict("O registro do animal mudou. Revise o grupo novamente.")
            record_cattle_event(animal, {"kind": "dry_off", "date": day, "notes": intent["notes"]})
        elif operation == "birth":
            mobile_birth.confirm(user, entry["id"], scope, entry["token"])
        else:
            mobile_mating.confirm(user, entry["id"], scope, entry["token"])
    return {"count": len(intent["entries"])}
