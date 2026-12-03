"""Cadastro › "Valor pago" and "Fornecedor" of a purchased bovine: one payable per animal.

Same rule as a purchased cattle lot (apps/finance/signals.py, PURCHASE-BATCH-): a pending
expense in "Compra de Animais", due on the arrival date. The title carries the segment of the
animal's purpose, so the dashboard cards, the Finance screens and the general reports read it
from the same Transaction rows. Paid titles are never rewritten here.
"""
from decimal import Decimal

from django.utils import timezone
from rest_framework.exceptions import ValidationError

PREFIX = "PURCHASE-ANIMAL-"
CATEGORY = "Compra de Animais"
SEGMENTS = {"beef": "gado-de-corte", "dairy": "pecuaria-leiteira"}


def reference(animal):
    return f"{PREFIX}{animal.pk}"


def open_title(animal):
    """The live (not cancelled) purchase title of the animal, locked."""
    from apps.finance.models import Transaction
    return (Transaction.objects.select_for_update()
            .filter(organization=animal.farm.organization, reference=reference(animal))
            .exclude(status="cancelled").order_by("-created_at").first())


def _description(animal, supplier):
    text = f"Compra de animal: {animal.identifier}"
    return f"{text} · fornecedor: {supplier}"[:500] if supplier else text


def sync_purchase(animal, user=None):
    """Make the payable match the registration (call inside the save transaction)."""
    from apps.finance.models import FinancialCategory, Transaction
    profile = animal.cattle_profile
    value = profile.purchase_value or Decimal("0")
    wanted = profile.origin == "purchased" and value > 0
    title = open_title(animal)
    if title and title.status == "paid":
        if not wanted or title.amount != value:
            raise ValidationError({"purchase_value": "A compra deste animal já foi paga no Financeiro. Estorne o pagamento antes de alterar o valor ou a origem."})
        return title
    if not wanted:
        if title:
            title.status = "cancelled"
            title.save(update_fields=["status", "updated_at"])
        return None
    values = {
        "farm": animal.farm, "species": animal.species, "amount": value,
        "description": _description(animal, profile.supplier.strip()),
        "segmento": SEGMENTS.get(animal.cattle_purpose, ""),
    }
    if title:
        for field, item in values.items():
            setattr(title, field, item)
        title.save(update_fields=[*values, "updated_at"])
        return title
    category, _ = FinancialCategory.objects.get_or_create(organization=animal.farm.organization, name=CATEGORY, category_type="expense")
    return Transaction.objects.create(
        organization=animal.farm.organization, category=category, status="pending", reference=reference(animal),
        due_date=animal.entry_date or timezone.localdate(), created_by=user, **values,
    )


def cancel_purchase(animal):
    """Animal removed from the registry: an unpaid purchase title is cancelled, a paid one stays (the expense happened)."""
    title = open_title(animal)
    if title and title.status != "paid":
        title.status = "cancelled"
        title.save(update_fields=["status", "updated_at"])
