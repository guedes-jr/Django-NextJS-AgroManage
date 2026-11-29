"""Planned purchases of stock items (plan section 12)."""
from datetime import date as date_type

from django.db import transaction
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from .models import CompraProgramada, ItemEstoque, MovimentacaoEstoque

INCOMING = ("compra", "entrada")
MANAGERS = ("admin", "manager")


def describe(row):
    return {"id": str(row.pk), "item": str(row.item_id), "expected_date": str(row.data_prevista), "quantity": str(row.quantidade) if row.quantidade is not None else None,
            "notes": row.observacao, "status": row.status}


def _item(user, item_id):
    if user.role not in MANAGERS or not user.organization_id:
        raise PermissionDenied("Compras programadas são registradas pelo gerente ou administrador.")
    item = ItemEstoque.objects.filter(pk=item_id, organization=user.organization).first()
    if item is None:
        raise NotFound("Item não encontrado.")
    return item


@transaction.atomic
def schedule(user, item_id, data):
    item = _item(user, item_id)
    try:
        expected = date_type.fromisoformat(str(data.get("expected_date") or ""))
    except ValueError:
        raise ValidationError({"expected_date": "Informe a data prevista (AAAA-MM-DD)."}) from None
    if expected < timezone.localdate():
        raise ValidationError({"expected_date": "A data prevista não pode estar no passado."})
    quantity = data.get("quantity")
    if quantity not in (None, ""):
        try:
            from decimal import Decimal

            quantity = Decimal(str(quantity).replace(",", "."))
        except Exception:  # noqa: BLE001
            raise ValidationError({"quantity": "Quantidade inválida."}) from None
        if quantity <= 0:
            raise ValidationError({"quantity": "Quantidade deve ser positiva."})
    else:
        quantity = None
    row = CompraProgramada.objects.select_for_update().filter(item=item, status=CompraProgramada.Status.ABERTA).first()
    if row is None:
        row = CompraProgramada(organization=user.organization, item=item, created_by=user)
    row.data_prevista, row.quantidade, row.observacao = expected, quantity, str(data.get("notes") or "")[:300]
    row.save()
    return row


@transaction.atomic
def cancel(user, item_id):
    item = _item(user, item_id)
    return CompraProgramada.objects.filter(item=item, status=CompraProgramada.Status.ABERTA).update(status=CompraProgramada.Status.CANCELADA, updated_at=timezone.now())


def open_by_item(organization, item_ids):
    return {row.item_id: row for row in CompraProgramada.objects.filter(organization=organization, item_id__in=item_ids, status=CompraProgramada.Status.ABERTA)}


@receiver(post_save, sender=MovimentacaoEstoque, dispatch_uid="planned_purchase_received")
def close_on_entry(sender, instance, created, **kwargs):
    if not created or instance.tipo not in INCOMING:
        return
    CompraProgramada.objects.filter(item_id=instance.item_id, status=CompraProgramada.Status.ABERTA, created_at__lte=instance.created_at).update(
        status=CompraProgramada.Status.RECEBIDA, recebida_em=timezone.now(), movimentacao=instance, updated_at=timezone.now())
