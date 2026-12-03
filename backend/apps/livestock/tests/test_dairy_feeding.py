from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from rest_framework.test import APITestCase

from apps.inventory.models import ConsumoRacao, MovimentacaoEstoque
from apps.livestock.models import DairyWorksheetCommand

from .test_dairy_worksheet import DairyWorksheetFixture


class DairyFeedingTests(DairyWorksheetFixture, APITestCase):
    def command(self, **changes):
        return {
            "farm": str(self.farm.pk),
            "date": str(self.day),
            "period_start": str(self.day - timedelta(days=1)),
            "request_key": str(uuid4()),
            "groups": [
                {
                    "name": "Secas e novilhas",
                    "animals": [str(self.cow.pk), str(self.second.pk)],
                    "feeds": [
                        {
                            "item": str(self.item.pk),
                            "quantity_kg": "2.50",
                            "mode": "per_head_day",
                        }
                    ],
                }
            ],
            **changes,
        }

    def post_groups(self, values=None):
        return self.client.post(
            "/api/v1/livestock/cattle/dairy-feeding/",
            values or self.command(),
            format="json",
        )

    def test_group_calculation_history_and_replay_use_real_consumption_once(self):
        values = self.command()
        result = self.post_groups(values)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["groups"][0]["feeds"][0]["total_kg"], "10.00")
        self.assertEqual(ConsumoRacao.objects.get().quantidade, 10)
        self.assertEqual(ConsumoRacao.objects.get().animais.count(), 2)
        self.assertEqual(self.post_groups(values).data, result.data)
        self.assertEqual(MovimentacaoEstoque.objects.count(), 1)
        history = self.client.get(
            "/api/v1/livestock/cattle/dairy-feeding/",
            {"farm": str(self.farm.pk), "resource": "history"},
        ).data
        self.assertFalse(history["results"][0]["groups"][0]["cancelled"])
        self.assertNotIn("cost", str(history))
        self.assertNotIn("consumption", str(history))

    def test_duplicate_animals_cross_group_and_stock_failure_do_not_partially_supply(
        self,
    ):
        values = self.command()
        values["groups"].append(values["groups"][0])
        self.assertEqual(self.post_groups(values).status_code, 400)
        values = self.command()
        values["groups"][0]["feeds"][0]["quantity_kg"] = "26"
        self.assertEqual(self.post_groups(values).status_code, 400)
        self.assertFalse(ConsumoRacao.objects.exists())
        self.assertFalse(MovimentacaoEstoque.objects.exists())
        self.assertFalse(DairyWorksheetCommand.objects.exists())

    def test_select_all_respects_category_period_and_returns_stock_details_only_when_requested(self):
        self.second.category = "Novilha"
        self.second.save(update_fields=["category"])
        url = "/api/v1/livestock/cattle/dairy-feeding/"
        params = {"farm": str(self.farm.pk), "categories": "cows", "start": str(self.day), "end": str(self.day)}
        selected = self.client.get(url, {**params, "select_all": 1}).data
        self.assertEqual([animal["id"] for animal in selected["results"]], [str(self.cow.pk)])
        self.assertFalse(selected["limit_exceeded"])
        catalog = self.client.get(url, {**params, "details": 1}).data
        product = next(item for item in catalog["products"] if item["id"] == str(self.item.pk))
        self.assertEqual(Decimal(product["stock_kg"]), self.lot.quantidade_atual)

    def test_filtered_history_preserves_group_index_and_excludes_cancelled_quantities_from_totals(self):
        self.second.category = "Novilha"
        self.second.save(update_fields=["category"])
        values = self.command()
        first = values["groups"][0]
        values["groups"] = [
            {**first, "name": "Vacas", "animals": [str(self.cow.pk)]},
            {**first, "name": "Novilhas", "animals": [str(self.second.pk)]},
        ]
        supplied = self.post_groups(values)
        self.assertEqual(supplied.status_code, 200, supplied.data)
        url = "/api/v1/livestock/cattle/dairy-feeding/"
        query = {"farm": str(self.farm.pk), "resource": "history", "details": 1, "categories": "heifers",
                 "item": str(self.item.pk), "start": str(self.day), "end": str(self.day)}
        history = self.client.get(url, query).data
        group = history["results"][0]["groups"][0]
        self.assertEqual(group["index"], 1)
        self.assertEqual(group["name"], "Novilhas")
        self.assertEqual(Decimal(history["totals"]["total_kg"]), 5)
        self.assertEqual(Decimal(history["totals"]["cost_total"]), Decimal(group["feeds"][0]["cost_total"]))
        cancellation = self.client.post(f"{url}cancel/", {
            "farm": str(self.farm.pk), "request_key": str(uuid4()),
            "source_key": values["request_key"], "group_index": group["index"], "reason": "Correção",
        }, format="json")
        self.assertEqual(cancellation.status_code, 200, cancellation.data)
        history = self.client.get(url, query).data
        self.assertTrue(history["results"][0]["groups"][0]["cancelled"])
        self.assertEqual(Decimal(history["totals"]["total_kg"]), 0)
        outside = self.client.get(url, {**query, "start": str(self.day + timedelta(days=1)), "end": str(self.day + timedelta(days=1))})
        self.assertEqual(outside.data["count"], 0)

    def test_cancellation_reverses_original_allocations_once_and_retains_history(self):
        source = self.post_groups().data
        values = {
            "farm": str(self.farm.pk),
            "request_key": str(uuid4()),
            "source_key": source["request_key"],
            "group_index": 0,
            "reason": "Fornecimento informado indevidamente",
        }
        url = "/api/v1/livestock/cattle/dairy-feeding/cancel/"
        result = self.client.post(url, values, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(self.client.post(url, values, format="json").data, result.data)
        self.lot.refresh_from_db()
        self.assertEqual(self.lot.quantidade_atual, 100)
        self.assertFalse(ConsumoRacao.objects.exists())
        self.assertEqual(MovimentacaoEstoque.objects.count(), 2)
        values["request_key"] = str(uuid4())
        self.assertEqual(self.client.post(url, values, format="json").status_code, 409)
        history = self.client.get(
            "/api/v1/livestock/cattle/dairy-feeding/",
            {"farm": str(self.farm.pk), "resource": "history"},
        ).data
        self.assertTrue(history["results"][0]["groups"][0]["cancelled"])

    def test_all_other_roles_and_foreign_targets_are_rejected(self):
        for role in ["operator"]:
            self.user.role = role
            self.user.save()
            self.user.allowed_livestock.add(self.species)
            self.assertEqual(self.post_groups().status_code, 403)
            self.assertEqual(
                self.client.get(
                    "/api/v1/livestock/cattle/dairy-feeding/",
                    {"farm": str(self.farm.pk)},
                ).status_code,
                403,
            )
        self.user.role = "admin"
        self.user.save()
        values = self.command()
        values["groups"][0]["animals"] = [str(uuid4())]
        self.assertEqual(self.post_groups(values).status_code, 400)
        self.assertFalse(ConsumoRacao.objects.exists())
