from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.inventory.models import FormulaIngrediente, FormulaRacao, ItemEstoque, ProducaoRacao
from apps.organizations.models import Organization


class FormulaRulesTestCase(APITestCase):
    """Default name, generated stock item, ingredient order, protein and guarded deletion."""

    base = "/api/v1/inventory/"

    def setUp(self):
        self.org = Organization.objects.create(name="Fazenda", slug="formula-rules")
        self.other = Organization.objects.create(name="Outra", slug="formula-rules-other")
        self.user = get_user_model().objects.create_user(
            email="formula-rules@example.invalid", password="Password-8472", role="admin", organization=self.org
        )
        self.client.force_authenticate(self.user)
        self.corn = self.item("Milho", proteina_bruta="8")
        self.soy = self.item("Farelo de soja", proteina_bruta="46")
        self.mineral = self.item("Núcleo mineral")

    def item(self, name, **kwargs):
        return ItemEstoque.objects.create(organization=self.org, nome=name, categoria="suplemento", unidade_medida="kg", **kwargs)

    def payload(self, **kwargs):
        return {
            "nome": "", "descricao": "", "especie_animal": "bovino", "segmento": "pecuaria-leiteira",
            "ingredientes": [
                {"item": str(self.mineral.pk), "percentual": "4"},
                {"item": str(self.corn.pk), "percentual": "70"},
                {"item": str(self.soy.pk), "percentual": "26"},
            ],
            **kwargs,
        }

    def test_blank_name_gets_default_and_final_item_is_created(self):
        FormulaRacao.objects.create(organization=self.org, nome="Fórmula 2")
        FormulaRacao.objects.create(organization=self.other, nome="Fórmula 9")
        response = self.client.post(self.base + "formulas/", self.payload(), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        formula = FormulaRacao.objects.get(pk=response.data["id"])
        self.assertEqual(formula.nome, "Fórmula 3")
        final = formula.item_final
        self.assertEqual((final.nome, final.categoria, final.unidade_medida, final.organization_id), ("Fórmula 3", "racao", "kg", self.org.pk))
        self.assertEqual(final.segmento, "pecuaria-leiteira")

    def test_rename_follows_generated_item_but_not_a_chosen_one(self):
        formula = FormulaRacao.objects.get(pk=self.client.post(self.base + "formulas/", self.payload(nome="Lactação"), format="json").data["id"])
        response = self.client.put(self.base + f"formulas/{formula.pk}/", self.payload(nome="Lactação 22%", item_final=formula.item_final_id), format="json")
        self.assertEqual(response.status_code, 200, response.data)
        formula.refresh_from_db()
        self.assertEqual(formula.item_final.nome, "Lactação 22%")

        chosen = ItemEstoque.objects.create(organization=self.org, nome="Ração comprada", categoria="racao", unidade_medida="kg")
        self.client.put(self.base + f"formulas/{formula.pk}/", self.payload(nome="Outro nome", item_final=str(chosen.pk)), format="json")
        chosen.refresh_from_db()
        self.assertEqual(chosen.nome, "Ração comprada")
        # A blank name on edit keeps the current one.
        self.client.put(self.base + f"formulas/{formula.pk}/", self.payload(nome="  ", item_final=str(chosen.pk)), format="json")
        formula.refresh_from_db()
        self.assertEqual(formula.nome, "Outro nome")

    def test_ingredients_come_largest_first_with_formula_protein(self):
        formula = self.client.post(self.base + "formulas/", self.payload(nome="Mistura"), format="json").data
        self.assertEqual([row["item_nome"] for row in formula["ingredientes"]], ["Milho", "Farelo de soja", "Núcleo mineral"])
        # 70% x 8 + 26% x 46 = 5.6 + 11.96; the mineral without protein counts as zero.
        self.assertEqual(Decimal(formula["proteina"]), Decimal("17.56"))
        self.assertEqual(Decimal(formula["ingredientes"][1]["proteina_bruta"]), Decimal("46.00"))

        mobile = self.client.get(self.base + f"formulas/{formula['id']}/mobile/").data
        self.assertEqual([row["item_nome"] for row in mobile["ingredientes"]], ["Milho", "Farelo de soja", "Núcleo mineral"])
        self.assertEqual(Decimal(mobile["proteina"]), Decimal("17.56"))

    def test_protein_is_empty_when_no_ingredient_informs_it(self):
        formula = FormulaRacao.objects.create(organization=self.org, nome="Sem dados")
        FormulaIngrediente.objects.create(formula=formula, item=self.mineral, percentual="100")
        rows = {row["nome"]: row for row in self.client.get(self.base + "formulas/").data.get("results", [])}
        self.assertIsNone(rows["Sem dados"]["proteina"])

    def test_formula_cannot_use_its_own_feed_as_ingredient(self):
        final = ItemEstoque.objects.create(organization=self.org, nome="Ração", categoria="racao", unidade_medida="kg")
        body = self.payload(nome="Ciclo", item_final=str(final.pk))
        body["ingredientes"] = [{"item": str(final.pk), "percentual": "100"}]
        response = self.client.post(self.base + "formulas/", body, format="json")
        self.assertEqual(response.status_code, 400)

    def test_formula_with_productions_is_not_deleted(self):
        formula = FormulaRacao.objects.get(pk=self.client.post(self.base + "formulas/", self.payload(nome="Usada"), format="json").data["id"])
        ProducaoRacao.objects.create(organization=self.org, formula=formula, quantidade_teorica="10", quantidade_real="10")
        response = self.client.delete(self.base + f"formulas/{formula.pk}/")
        self.assertEqual(response.status_code, 400)
        self.assertIn("não pode ser excluída", str(response.data))
        self.assertTrue(FormulaRacao.objects.filter(pk=formula.pk).exists())

        unused = FormulaRacao.objects.create(organization=self.org, nome="Sem uso")
        self.assertEqual(self.client.delete(self.base + f"formulas/{unused.pk}/").status_code, 204)

    def test_direct_production_create_is_refused_without_server_error(self):
        formula = FormulaRacao.objects.create(organization=self.org, nome="Direta")
        response = self.client.post(self.base + "producoes/", {"formula": str(formula.pk), "quantidade_teorica": "1", "quantidade_real": "1"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(ProducaoRacao.objects.exists())

    def test_mobile_save_fills_name_and_final_item_and_lists_last_used_first(self):
        response = self.client.post(self.base + "formulas/mobile-save/", {
            "nome": "", "descricao": "", "especie_animal": "bovino", "segmento": "pecuaria-leiteira",
            "ingredientes": [{"item": str(self.corn.pk), "percentual": "100"}],
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        created = FormulaRacao.objects.get(pk=response.data["id"])
        self.assertEqual(created.nome, "Fórmula 1")
        self.assertEqual(created.item_final.nome, "Fórmula 1")

        older = FormulaRacao.objects.create(organization=self.org, nome="A primeira em ordem alfabética")
        ProducaoRacao.objects.create(organization=self.org, formula=created, quantidade_teorica="1", quantidade_real="1")
        names = [row["nome"] for row in self.client.get(self.base + "formulas/mobile/").data["results"]]
        self.assertEqual(names[0], "Fórmula 1")
        self.assertIn(older.nome, names)
        first = self.client.get(self.base + "formulas/mobile/").data["results"][0]
        self.assertIsNotNone(first["ultima_producao"])
