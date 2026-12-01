"""System templates for the guided dairy IATF workflow."""
from uuid import NAMESPACE_URL, uuid5

from rest_framework.exceptions import ValidationError

from .models import CattleProtocol

MANAGEMENT_DAYS = (10, 11)
# Bump the version when the system schedule changes.
VERSION = 1


def standard_steps(days):
    return [
        {"day": 0, "name": "Dispositivo + benzoato"},
        {"day": days - 2, "name": "Retirada do dispositivo + prostaglandina + indutor de ovulação + eCG"},
        {"day": days, "name": "Inseminação"},
    ]


def standard_catalog():
    return [{"management_days": days, "steps": standard_steps(days)} for days in MANAGEMENT_DAYS]


def standard_template(user, days):
    return CattleProtocol(
        id=uuid5(NAMESPACE_URL, f"agromanage/dairy-iatf/{user.organization_id}/{days}/v{VERSION}"),
        organization_id=user.organization_id,
        name=f"IATF · {days} dias",
        version=VERSION,
        steps=standard_steps(days),
        created_by=user,
        standard_dairy_days=days,
    )


def persist_standard_template(template):
    row, _ = CattleProtocol.objects.get_or_create(
        pk=template.pk,
        organization_id=template.organization_id,
        defaults={
            "name": template.name,
            "version": template.version,
            "steps": template.steps,
            "created_by_id": template.created_by_id,
            "standard_dairy_days": template.standard_dairy_days,
        },
    )
    if row.standard_dairy_days != template.standard_dairy_days or row.version != template.version or row.steps != template.steps:
        raise ValidationError({"management_days": "A versão do manejo padrão está indisponível."})
    return row
