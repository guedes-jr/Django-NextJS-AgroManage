"""Shared rules for feed formulas (web and mobile contracts use the same helpers)."""
from decimal import Decimal

from django.utils.translation import gettext as translate_message

from .models import FormulaRacao, ItemEstoque


def default_formula_name(organization_id) -> str:
    """Next free "Fórmula N" name inside the organization."""
    label = translate_message("Fórmula")
    used = set(FormulaRacao.objects.filter(organization_id=organization_id).values_list("nome", flat=True))
    number = FormulaRacao.objects.filter(organization_id=organization_id).count() + 1
    while f"{label} {number}" in used:
        number += 1
    return f"{label} {number}"


def ensure_final_item(formula: FormulaRacao) -> None:
    """Creates the stock item (ração, kg) that receives the production when the formula has none."""
    if formula.item_final_id:
        return
    formula.item_final = ItemEstoque.objects.create(
        organization_id=formula.organization_id,
        nome=formula.nome,
        categoria="racao",
        categorias=["racao"],
        unidade_medida="kg",
        especie_animal=formula.especie_animal,
        segmento=formula.segmento,
    )
    formula.save(update_fields=["item_final", "updated_at"])


def follow_rename(formula: FormulaRacao, previous_name: str) -> None:
    """Keeps the generated stock item named after the formula when it still carries the old name."""
    final = formula.item_final
    if final and previous_name and previous_name != formula.nome and final.nome == previous_name:
        final.nome = formula.nome
        final.save(update_fields=["nome", "updated_at"])


def sorted_ingredients(rows):
    """Largest share first, so the main ingredients lead every list."""
    return sorted(rows, key=lambda row: Decimal(str(row.percentual)), reverse=True)


def formula_protein(rows):
    """Crude protein (%) of the formula; None when no ingredient informs its protein."""
    rows = list(rows)
    if not any(row.item.proteina_bruta is not None for row in rows):
        return None
    total = sum(
        (Decimal(str(row.percentual)) * row.item.proteina_bruta / Decimal("100")
         for row in rows if row.item.proteina_bruta is not None),
        Decimal("0"),
    )
    return total.quantize(Decimal("0.01"))
