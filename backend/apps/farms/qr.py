"""QR labels for quick field entries (plan section 13): tank, equipment and batch.

The QR encodes only ``<site>/q/<token>``. Reading it resolves the item on the server after
checking the session, the organization, the farm and the user's permission; a code copied to
another organization is refused like an unknown one.
"""
import secrets
from datetime import date as date_type

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from .models import FarmAsset, FieldInspection, QrLabel

MANAGERS = ("admin", "manager")


class Revoked(Exception):
    pass


class Inactive(Exception):
    pass


def _target(organization, kind, object_id):
    """(object, farm, printed name, active) of a label target inside the organization."""
    from apps.livestock.models import AnimalBatch, MilkTank

    if kind == QrLabel.Kind.TANK:
        item = MilkTank.objects.select_related("farm").filter(pk=object_id, farm__organization=organization).first()
        return (item, item.farm, item.name, item.is_active) if item else None
    if kind == QrLabel.Kind.ASSET:
        item = FarmAsset.objects.select_related("farm").filter(pk=object_id, farm__organization=organization).first()
        return (item, item.farm, f"{item.get_asset_type_display()} {item.brand} {item.model}".strip(), item.is_active) if item else None
    if kind == QrLabel.Kind.BATCH:
        item = AnimalBatch.objects.select_related("farm", "species").filter(pk=object_id, farm__organization=organization).first()
        return (item, item.farm, item.name or item.batch_code, item.status == "active") if item else None
    return None


def _allowed(user, kind, item):
    """Same rule for reading the item and registering from the label."""
    if user.role in MANAGERS:
        return True
    from common.operator_access import effective_access

    access = effective_access(user)
    if access.get("read_only"):
        return False
    species = access.get("livestock_species") or []
    if kind == QrLabel.Kind.TANK:
        return "bovinos" in species and "pecuaria-leiteira" in (access.get("segments") or [])
    if kind == QrLabel.Kind.BATCH:
        return getattr(item.species, "code", None) in species
    return False  # equipment is managed by managers and administrators


def label_url(label):
    return f"{settings.FRONTEND_URL.rstrip('/')}/q/{label.token}"


def qr_svg(label):
    import io

    import segno

    buffer = io.BytesIO()
    segno.make(label_url(label), error="m").save(buffer, kind="svg", scale=6, border=2, dark="#163F2C")
    return buffer.getvalue()


def describe(label):
    return {"id": str(label.pk), "kind": label.kind, "object_id": str(label.object_id), "label": label.label, "status": label.status,
            "farm": {"id": str(label.farm_id), "name": label.farm.name}, "url": label_url(label), "created_at": label.created_at,
            "revoked_at": label.revoked_at, "revoke_reason": label.revoke_reason}


def _require_manager(user):
    if user.role not in MANAGERS or not user.organization_id:
        raise PermissionDenied("Etiquetas são emitidas pelo gerente ou administrador.")


@transaction.atomic
def issue(user, kind, object_id):
    _require_manager(user)
    target = _target(user.organization, kind, object_id)
    if target is None:
        raise ValidationError({"object_id": "Item não encontrado na organização."})
    item, farm, name, _ = target
    existing = QrLabel.objects.filter(kind=kind, object_id=item.pk, status=QrLabel.Status.ACTIVE).first()
    if existing:
        return existing
    try:
        return QrLabel.objects.create(organization=user.organization, farm=farm, kind=kind, object_id=item.pk, label=name[:200],
                                      token=secrets.token_urlsafe(24), created_by=user)
    except IntegrityError:
        return QrLabel.objects.get(kind=kind, object_id=item.pk, status=QrLabel.Status.ACTIVE)


@transaction.atomic
def revoke(user, label_id, reason=""):
    _require_manager(user)
    label = QrLabel.objects.select_for_update().filter(pk=label_id, organization=user.organization).first()
    if label is None:
        raise NotFound("Etiqueta não encontrada.")
    if label.status == QrLabel.Status.ACTIVE:
        label.status, label.revoked_at, label.revoked_by, label.revoke_reason = QrLabel.Status.REVOKED, timezone.now(), user, str(reason or "")[:300]
        label.save(update_fields=["status", "revoked_at", "revoked_by", "revoke_reason", "updated_at"])
    return label


@transaction.atomic
def replace(user, label_id):
    """Revokes the label (lost or damaged) and issues a new one for the same item."""
    label = revoke(user, label_id, "Substituída por nova etiqueta.")
    new = issue(user, label.kind, label.object_id)
    QrLabel.objects.filter(pk=label.pk).update(replaced_by=new)
    return new


def resolve(user, token):
    label = QrLabel.objects.select_related("farm").filter(token=str(token)[:40]).first()
    if label is None or label.organization_id != user.organization_id:
        raise NotFound("Etiqueta não reconhecida nesta organização.")
    if label.status != QrLabel.Status.ACTIVE:
        raise Revoked()
    target = _target(user.organization, label.kind, label.object_id)
    if target is None:
        raise NotFound("O item desta etiqueta não existe mais.")
    item, farm, name, active = target
    if not _allowed(user, label.kind, item):
        raise PermissionDenied("Seu acesso não permite registrar neste item.")
    if not active:
        raise Inactive()
    actions = {"tank": ["tank_temperature"], "asset": ["inspection"], "batch": ["inspection"]}[label.kind]
    return {**describe(label), "name": name, "farm": {"id": str(farm.pk), "name": farm.name}, "actions": actions,
            "production": getattr(item, "cattle_purpose", None) if label.kind == QrLabel.Kind.BATCH else None}


@transaction.atomic
def record_inspection(user, data):
    """Inspection of equipment or a batch; ``request_key`` makes retries and queued sends idempotent."""
    from apps.livestock.models import AnimalBatch

    kind = data.get("kind")
    if kind not in ("asset", "batch"):
        raise ValidationError({"kind": "Escolha equipamento ou lote."})
    key = data.get("request_key") or None
    if key:
        existing = FieldInspection.objects.filter(request_key=key).first()
        if existing:
            if existing.organization_id != user.organization_id or str(existing.asset_id or existing.batch_id) != str(data.get("object_id")):
                raise ValidationError({"request_key": "Esta chave de envio já foi usada em outro registro."})
            return existing, True
    target = _target(user.organization, kind, data.get("object_id"))
    if target is None:
        raise ValidationError({"object_id": "Item não encontrado na organização."})
    item, farm, _, active = target
    if not _allowed(user, kind, item):
        raise PermissionDenied("Seu acesso não permite registrar neste item.")
    if not active:
        raise ValidationError({"object_id": "O item está inativo."})
    result = data.get("result")
    if result not in FieldInspection.Result.values:
        raise ValidationError({"result": "Informe o resultado da inspeção."})
    try:
        when = date_type.fromisoformat(str(data.get("date") or timezone.localdate()))
    except ValueError:
        raise ValidationError({"date": "Data inválida."}) from None
    if when > timezone.localdate():
        raise ValidationError({"date": "A inspeção não pode ser futura."})
    if result != "ok" and len(str(data.get("notes") or "").strip()) < 5:
        raise ValidationError({"notes": "Descreva o problema encontrado."})
    label = QrLabel.objects.filter(pk=data.get("qr_label"), organization=user.organization).first() if data.get("qr_label") else None
    inspection = FieldInspection.objects.create(
        organization=user.organization, farm=farm, kind=kind, asset=item if kind == "asset" else None,
        batch=item if isinstance(item, AnimalBatch) else None, date=when, result=result, notes=str(data.get("notes") or "")[:2000],
        qr_label=label, request_key=key, created_by=user,
    )
    return inspection, False
