from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.inventory.models import ItemEstoque, LoteEstoque, MovimentacaoEstoque
from apps.livestock.models import (Animal, CattleAnimalProfile, CattleManagement, CattleMilkRecord, HealthRecord,
                                   HistoricoEvento, Mating, Pregnancy, Species, VaccinationRecord, CattleProtocolRun)
from apps.organizations.models import Organization

API = "/api/v1/livestock/cattle/"


class DairyReproductionTests(APITestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name="Leite", slug="dairy-repro")
        self.farm = Farm.objects.create(organization=self.org, name="Sítio")
        self.user = get_user_model().objects.create_user(email="dairy-repro@example.invalid", password="x", organization=self.org, role="admin", full_name="Gestora")
        self.client.force_authenticate(self.user)
        self.species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})

    def animal(self, tag, **changes):
        values = dict(farm=self.farm, species=self.species, identifier=tag, gender="F", category="Vaca", reproductive_status="vazia",
                      cattle_purpose="dairy", entry_date=self.today - timedelta(days=500))
        return Animal.objects.create(**{**values, **changes})

    def pregnant(self, cow, days_to_calving, lactating=False):
        CattleAnimalProfile.objects.update_or_create(animal=cow, defaults={"is_lactating": lactating})
        mating = Mating.objects.create(female=cow, mating_date=self.today - timedelta(days=283 - days_to_calving), mating_type="ai", status="confirmed")
        Pregnancy.objects.create(mating=mating, female=cow, start_date=mating.mating_date, expected_birth_date=self.today + timedelta(days=days_to_calving))
        cow.reproductive_status = "gestante"; cow.save()
        return mating

    def get(self, kind, **params):
        response = self.client.get(f"{API}dairy-reproduction/{kind}/", {"production": "dairy", **params})
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def test_page_only_reads_dairy_animals(self):
        self.animal("L1"); self.animal("D1", cattle_purpose="dual"); self.animal("B1", cattle_purpose="beef")
        summary = self.get("summary")
        self.assertEqual(summary["counts"]["cows"], 1)
        self.assertEqual([row["identifier"] for row in self.get("animals")["results"]], ["L1"])
        legacy = self.client.get(f"{API}animals/reproduction-summary/", {"production": "dairy"}).data
        self.assertEqual(legacy["cows"], 1)
        listed = self.client.get(f"{API}animals/", {"production": "dairy", "reproduction_group": "cows"}).data
        self.assertEqual([row["identifier"] for row in listed["results"]], ["L1"])

    def test_reproduction_writes_reject_other_segments(self):
        dual = self.animal("D1", cattle_purpose="dual")
        response = self.client.post(f"{API}animals/{dual.pk}/register-mating/", {"mating_date": str(self.today), "mating_type": "ai", "sire_info": "X"},
                                    format="json", QUERY_STRING=f"production=dairy&farm={self.farm.pk}")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.client.get(f"{API}dairy-reproduction/record/{dual.pk}/", {"production": "dairy"}).status_code, 404)

    def test_natural_mating_bulls_follow_the_segment(self):
        self.animal("TL", gender="M", category="Touro"); self.animal("TC", gender="M", category="Touro", cattle_purpose="beef")
        rows = self.client.get(f"{API}animals/mobile-mating-sires/", {"production": "dairy", "view": "mobile"}).data["results"]
        self.assertEqual([row["identifier"] for row in rows], ["TL"])

    def test_next_steps_and_phase_indicators(self):
        lactating = self.animal("L1"); self.pregnant(lactating, 90, lactating=True)
        dry = self.animal("L2"); self.pregnant(dry, 15)
        HistoricoEvento.objects.create(farm=self.farm, matriz=dry, tipo_evento="Secagem", data_evento=self.today - timedelta(days=40), descricao="x")
        steps = {row["identifier"]: row for row in self.get("animals", phase="pregnant")["results"]}
        self.assertEqual(steps["L1"]["next_step"], {"kind": "dry_off", "date": str(self.today + timedelta(days=30)), "overdue": False})
        self.assertEqual(steps["L1"]["situation"], "lactating_pregnant")
        self.assertEqual(steps["L2"]["next_step"]["kind"], "birth")
        self.assertEqual(steps["L2"]["situation"], "prepartum")
        dry_phase = self.get("animals", phase="dry")
        self.assertEqual(dry_phase["kpis"]["prepartum"], 1)
        self.assertEqual(dry_phase["results"][0]["days_dry"], 40)

    def test_overdue_alert_and_pending_filter(self):
        cow = self.animal("L1"); self.pregnant(cow, 50, lactating=True)  # dry-off was due 10 days ago
        alerts = self.get("summary")["alerts"]
        self.assertEqual(alerts, [{"kind": "dry_off", "count": 1, "days_late": 10}])
        self.assertEqual(self.get("animals", phase="lactating", pending="true")["count"], 1)
        self.assertEqual(self.get("pending")["results"][0]["identifier"], "L1")

    def test_lactation_kpis_use_today_milk(self):
        cow = self.animal("L1", reproductive_status="lactante")
        CattleAnimalProfile.objects.update_or_create(animal=cow, defaults={"is_lactating": True, "historical_last_birth_date": self.today - timedelta(days=10)})
        CattleMilkRecord.objects.create(animal=cow, date=self.today, session="morning", liters=Decimal("20.5"))
        page = self.get("animals", phase="lactating")
        self.assertEqual(page["kpis"]["milk_today_liters"], "20.5")
        self.assertEqual(page["results"][0]["situation"], "postpartum")
        self.assertEqual(page["results"][0]["dim"], 10)

    def test_pending_groups_use_actual_due_date_and_count_beyond_preview(self):
        for index, offset in enumerate((-1, 0, 3, 4, 7, 8)):
            self.pregnant(self.animal(f"P{index}"), offset)
        first = self.get("pending", page_size=2)
        self.assertEqual(first["count"], 5)
        self.assertEqual(first["due_counts"], {"overdue": 1, "today": 1, "soon": 1, "later": 2})
        self.assertEqual([row["due_bucket"] for row in first["results"]], ["overdue", "today"])
        second = self.get("pending", page=2, page_size=2)
        self.assertEqual([row["due_bucket"] for row in second["results"]], ["soon", "later"])

    def test_home_alert_preferences_are_personal_idempotent_and_do_not_finish_the_procedure(self):
        from unittest.mock import patch

        from apps.livestock.models import AcknowledgedOperationalAlert

        cow = self.animal("L1")
        self.pregnant(cow, 3)
        overview = self.get("pending", home="true")
        payload = {"action": "snooze", "alert_key": overview["results"][0]["alert_key"], "snapshot_date": overview["snapshot_date"]}
        url = f"{API}dairy-reproduction/alert-preference/{cow.pk}/?production=dairy"
        foreign = Organization.objects.create(name="Outra", slug="foreign-dairy-alert")
        foreign_farm = Farm.objects.create(organization=foreign, name="Outra fazenda")
        other = self.animal("L2", farm=foreign_farm)
        self.assertEqual(self.client.post(url.replace(str(cow.pk), str(other.pk)), payload, format="json").status_code, 404)
        for _ in range(2):
            response = self.client.post(url, payload, format="json")
            self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.get("pending", home="true")["count"], 0)
        self.assertEqual(self.get("pending")["count"], 1)
        self.assertEqual(AcknowledgedOperationalAlert.objects.count(), 1)

        peer = get_user_model().objects.create_user(email="peer-dairy@example.invalid", password="test", organization=self.org, role="manager")
        self.client.force_authenticate(peer)
        self.assertEqual(self.get("pending", home="true")["count"], 1)
        self.client.force_authenticate(self.user)
        with patch("django.utils.timezone.localdate", return_value=self.today + timedelta(days=1)):
            self.assertEqual(self.get("pending", home="true")["count"], 1)
            self.assertEqual(self.client.post(url, payload, format="json").status_code, 409)
            payload.update(action="dismiss", snapshot_date=str(self.today + timedelta(days=1)))
            self.assertEqual(self.client.post(url, payload, format="json").status_code, 200)
            self.assertEqual(self.get("pending", home="true")["count"], 0)
        self.assertEqual(cow.pregnancies.count(), 1)

    def test_heat_exam_and_cancel(self):
        cow = self.animal("L1")
        url = f"{API}animals/{cow.pk}/"
        scope = f"production=dairy&farm={self.farm.pk}"
        self.assertEqual(self.client.post(url + "record-heat/", {"date": str(self.today)}, format="json", QUERY_STRING=scope).status_code, 201)
        self.assertEqual(self.client.post(url + "record-heat/", {"date": str(self.today)}, format="json", QUERY_STRING=scope).status_code, 400)
        context = self.client.get(f"{API}dairy-reproduction/context/{cow.pk}/", {"production": "dairy"}).data
        self.assertEqual(context["situation"], "in_heat")
        self.assertEqual(context["actions"]["primary"], "mating")
        self.assertEqual(self.client.post(url + "cancel-heat/", {}, format="json", QUERY_STRING=scope).status_code, 200)
        self.assertFalse(HistoricoEvento.objects.filter(matriz=cow, tipo_evento="Cio").exists())
        response = self.client.post(url + "breeding-exam/", {"date": str(self.today), "result": "fit"}, format="json", QUERY_STRING=scope)
        self.assertEqual(response.status_code, 201, response.data)
        cow.refresh_from_db(); self.assertEqual(cow.reproductive_status, "pronta")

    def test_breeding_exam_three_outcomes_and_service_cost(self):
        for result, expected in (("wait", None), ("release_iatf", "start_protocol"), ("release_insemination", "mating")):
            cow = self.animal(result)
            response = self.client.post(f"{API}animals/{cow.pk}/breeding-exam/?production=dairy&farm={self.farm.pk}", {
                "date": str(self.today), "result": result, "cost_per_animal": "25.50" if result == "release_iatf" else "0",
            }, format="json")
            self.assertEqual(response.status_code, 201, response.data)
            context = self.get(f"context/{cow.pk}")
            self.assertEqual(context["actions"]["primary"], expected)
            self.assertEqual(HistoricoEvento.objects.filter(matriz=cow, metadata__result=result).count(), 1)
        management = CattleManagement.objects.get(treatment_type="exam")
        self.assertEqual(management.status, "confirmed")
        self.assertEqual(management.cost_per_animal, Decimal("25.50"))
        self.assertEqual(HealthRecord.objects.get(cattle_management=management).cost, Decimal("25.50"))
        self.assertFalse(Mating.objects.exists())
        self.assertFalse(CattleProtocolRun.objects.exists())

    def test_guided_iatf_stage_reschedules_pending_tasks_and_records_completion_cost(self):
        from apps.livestock.cattle_analytics import cattle_cost_report
        from apps.livestock.cattle_improvements import start_protocol
        from apps.livestock.dairy_iatf_protocols import standard_template

        cow = self.animal("IATF")
        start = self.today - timedelta(days=9)
        run = start_protocol(self.user, animal=cow, protocol=standard_template(self.user, 11), start_date=start,
            request_key=uuid4(), assigned_to=self.user, cycle_status="cycling")
        first, removal, insemination = run.executions.select_related("task").order_by("number")
        url = f"{API}animals/{cow.pk}/dairy-protocol-stage/?production=dairy&farm={self.farm.pk}"
        response = self.client.post(url, {
            "step": str(first.pk), "expected_date": str(start), "outcome": "done", "date": str(start),
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        context = self.get(f"context/{cow.pk}")
        self.assertEqual(context["next_step"]["step"], str(removal.pk))
        self.assertEqual(context["next_step"]["title"], "Retirada do dispositivo (D9)")
        self.assertIn("protocol_step", context["actions"]["items"])

        new_day = self.today + timedelta(days=1)
        body = {"step": str(removal.pk), "expected_date": str(self.today), "outcome": "rescheduled",
                "date": str(new_day), "notes": "Equipe indisponível"}
        response = self.client.post(url, body, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.client.post(url, body, format="json").status_code, 409)
        removal.refresh_from_db()
        self.assertIsNone(removal.executed_at)
        first.task.refresh_from_db()
        removal.task.refresh_from_db()
        insemination.task.refresh_from_db()
        self.assertEqual(first.task.due_date, start)
        self.assertEqual(removal.task.due_date, new_day)
        self.assertEqual(insemination.task.due_date, new_day + timedelta(days=2))
        history = HistoricoEvento.objects.get(matriz=cow, metadata__outcome="rescheduled")
        self.assertIn("Equipe indisponível", history.descricao)

        response = self.client.post(url, {
            "step": str(removal.pk), "expected_date": str(new_day), "outcome": "done",
            "date": str(self.today), "cost": "20.50",
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        context = self.get(f"context/{cow.pk}")
        self.assertEqual(context["next_step"]["step"], str(insemination.pk))
        self.assertEqual(context["actions"]["primary"], "mating")
        # The insemination stage is offered once, as "Inseminar / Monta" (no separate protocol stage tile).
        self.assertNotIn("protocol_step", context["actions"]["items"])
        report = cattle_cost_report(self.org, start=self.today, end=self.today, purpose="dairy")
        self.assertEqual(report["totals"]["semen"], "20.50")
        self.assertFalse(Mating.objects.exists())
        self.assertFalse(MovimentacaoEstoque.objects.exists())
        scope = f"production=dairy&farm={self.farm.pk}"
        options = self.client.get(f"{API}animals/{cow.pk}/mobile-mating/?{scope}").data
        mating_url = f"{API}animals/{cow.pk}/register-mating/?{scope}"
        preview = self.client.post(mating_url + "&view=mobile-preview", {
            "expected_farm": str(self.farm.pk), "animal_version": options["animal"]["version"],
            "mating_date": str(self.today), "mating_type": "ai", "resolve_iatf": True, "sire_info": "Sêmen externo",
        }, format="json")
        self.assertEqual(preview.status_code, 200, preview.data)
        response = self.client.post(mating_url + "&view=mobile-confirm", {"preview_token": preview.data["preview_token"]}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        insemination.refresh_from_db()
        self.assertEqual(str(insemination.mating_id), response.data["id"])
        self.assertEqual(self.get(f"context/{cow.pk}")["next_step"]["kind"], "diagnosis")

    def test_guided_iatf_stage_rejects_wrong_farm_and_unassigned_operator(self):
        from apps.livestock.cattle_improvements import start_protocol
        from apps.livestock.dairy_iatf_protocols import standard_template

        cow = self.animal("Restrita")
        run = start_protocol(self.user, animal=cow, protocol=standard_template(self.user, 10), start_date=self.today,
            request_key=uuid4(), assigned_to=self.user, cycle_status="cycling")
        step = run.executions.get(number=0)
        path = f"{API}animals/{cow.pk}/dairy-protocol-stage/?production=dairy&farm="
        body = {"step": str(step.pk), "expected_date": str(self.today), "outcome": "done", "date": str(self.today)}
        self.assertEqual(self.client.post(path + str(uuid4()), body, format="json").status_code, 404)
        operator = get_user_model().objects.create_user(email="stage-operator@example.invalid",
            password="x", organization=self.org, role="operator")
        operator.allowed_livestock.add(self.species)
        self.client.force_authenticate(operator)
        self.assertEqual(self.client.post(path + str(self.farm.pk), body, format="json").status_code, 403)
        step.refresh_from_db()
        self.assertIsNone(step.executed_at)

    def test_multi_vaccine_stock_is_atomic_and_retries_return_same_records(self):
        cow = self.animal("VACINAS")
        items = [
            ItemEstoque.objects.create(organization=self.org, nome=name, categoria="vacina", unidade_medida="ml", especie_animal="bovino")
            for name in ("Vacina A", "Vacina B")
        ]
        lots = [
            LoteEstoque.objects.create(item=item, numero_lote="L1", quantidade_inicial=10, quantidade_atual=10,
                                      data_entrada=self.today, custo_unitario=Decimal("1.00"))
            for item in items
        ]
        url = f"{API}animals/{cow.pk}/dairy-vaccinations/?production=dairy&farm={self.farm.pk}"
        options = self.client.get(url)
        self.assertEqual(options.status_code, 200, options.data)
        self.assertEqual({row["id"] for row in options.data["results"]}, {str(item.pk) for item in items})
        payload = {"request_key": str(uuid4()), "application_date": str(self.today), "doses": [
            {"vaccine_item": str(items[0].pk), "dosage_ml": "2.50", "dose_type": "reforco"},
            {"vaccine_item": str(items[1].pk), "dosage_ml": "25", "dose_type": "unica"},
        ]}
        self.assertEqual(self.client.post(url, payload, format="json").status_code, 400)
        self.assertFalse(VaccinationRecord.objects.exists())
        self.assertFalse(MovimentacaoEstoque.objects.exists())
        self.assertFalse(HistoricoEvento.objects.filter(matriz=cow, tipo_evento="Vacinação").exists())

        payload["doses"][1]["dosage_ml"] = "3"
        payload["doses"].append({"vaccine_name": "Vacina externa", "dosage_ml": None, "dose_type": "unica"})
        response = self.client.post(url, payload, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.client.post(url, payload, format="json").data, response.data)
        self.assertEqual(len(response.data["ids"]), 3)
        self.assertEqual(VaccinationRecord.objects.filter(animal=cow).count(), 3)
        self.assertEqual(MovimentacaoEstoque.objects.count(), 2)
        for lot, expected in zip(lots, (Decimal("7.50"), Decimal("7.00"))):
            lot.refresh_from_db()
            self.assertEqual(lot.quantidade_atual, expected)
        payload["doses"][0]["dosage_ml"] = "3"
        self.assertEqual(self.client.post(url, payload, format="json").status_code, 409)
        self.assertEqual(VaccinationRecord.objects.filter(animal=cow).count(), 3)

    def test_multi_vaccine_keeps_stock_and_animals_in_dairy_scope(self):
        cow = self.animal("LEITE")
        beef = self.animal("CORTE", cattle_purpose="beef")
        vaccine = ItemEstoque.objects.create(organization=self.org, nome="Vacina corte", categoria="vacina", unidade_medida="ml",
                                           especie_animal="bovino", segmento="gado-de-corte")
        query = f"?production=dairy&farm={self.farm.pk}"
        url = f"{API}animals/{cow.pk}/dairy-vaccinations/{query}"
        self.assertEqual(self.client.get(url).data["count"], 0)
        self.assertEqual(self.client.get(f"{API}animals/{beef.pk}/dairy-vaccinations/{query}").status_code, 404)
        payload = {"request_key": str(uuid4()), "application_date": str(self.today),
                   "doses": [{"vaccine_item": str(vaccine.pk), "dosage_ml": "2", "dose_type": "unica"}]}
        self.assertEqual(self.client.post(url, payload, format="json").status_code, 400)
        self.assertFalse(VaccinationRecord.objects.exists())

    def test_dry_off_with_medication_uses_sanitary_management_and_stock(self):
        cow = self.animal("L1", reproductive_status="lactante")
        CattleAnimalProfile.objects.update_or_create(animal=cow, defaults={"is_lactating": True})
        item = ItemEstoque.objects.create(organization=self.org, nome="Antibiótico secagem", categoria="medicamento", unidade_medida="un", especie_animal="bovino")
        lot = LoteEstoque.objects.create(item=item, numero_lote="S1", quantidade_inicial=10, quantidade_atual=10, custo_unitario=Decimal("12.50"),
                                         data_entrada=self.today - timedelta(days=5), data_validade=self.today + timedelta(days=300))
        response = self.client.post(f"{API}animals/{cow.pk}/dairy-dry-off/", {
            "date": str(self.today), "notes": "Secagem com antibiótico", "inventory_lot": str(lot.pk), "inventory_quantity": "4",
            "milk_withdrawal_until": str(self.today + timedelta(days=30))}, format="json", QUERY_STRING=f"production=dairy&farm={self.farm.pk}")
        self.assertEqual(response.status_code, 201, response.data)
        lot.refresh_from_db(); self.assertEqual(lot.quantidade_atual, 6)
        management = CattleManagement.objects.get(pk=response.data["management"])
        self.assertEqual((management.status, management.kind, management.inventory_cost_snapshot), ("confirmed", "sanitary", Decimal("50.00")))
        self.assertEqual(MovimentacaoEstoque.objects.filter(lote=lot).count(), 1)
        self.assertTrue(HealthRecord.objects.filter(animal=cow, cattle_management=management).exists())
        cow.refresh_from_db(); self.assertFalse(cow.cattle_profile.is_lactating)
        self.assertTrue(HistoricoEvento.objects.filter(matriz=cow, tipo_evento="Secagem").exists())

    def test_dry_off_needs_manager(self):
        cow = self.animal("L1", reproductive_status="lactante")
        self.user.role = "operator"; self.user.save()
        self.user.allowed_livestock.add(self.species)
        response = self.client.post(f"{API}animals/{cow.pk}/dairy-dry-off/", {"date": str(self.today), "notes": "x"}, format="json",
                                    QUERY_STRING=f"production=dairy&farm={self.farm.pk}")
        self.assertEqual(response.status_code, 403)

    def test_indices_first_service_and_calving_interval(self):
        cow = self.animal("L1")
        CattleAnimalProfile.objects.update_or_create(animal=cow, defaults={"historical_last_birth_date": self.today - timedelta(days=500)})
        Mating.objects.create(female=cow, mating_date=self.today - timedelta(days=120), mating_type="ai", status="failed")
        Mating.objects.create(female=cow, mating_date=self.today - timedelta(days=90), mating_type="ai", status="confirmed")
        indices = self.get("summary")["indices"]
        self.assertEqual(indices["first_service_conception"]["value"], "0.0")
        self.assertEqual(indices["services_per_conception"]["value"], "2.0")
        self.assertEqual(indices["days_open"]["value"], "410.0")
        self.assertEqual(indices["days_open"]["status"], "off")

    def test_record_shows_sections_and_actions(self):
        cow = self.animal("L1", birth_date=self.today - timedelta(days=900))
        self.pregnant(cow, 120, lactating=True)
        data = self.get(f"record/{cow.pk}")
        self.assertEqual(data["reproduction"]["expected_dry_off_date"], str(self.today + timedelta(days=60)))
        self.assertEqual(data["actions"]["primary"], "dry_off")
        self.assertIn("birth", data["actions"]["items"])

    def test_mobile_list_carries_situation_next_step_and_pending_filter(self):
        late = self.animal("L1"); self.pregnant(late, 50, lactating=True)
        self.animal("L2")
        url = f"{API}animals/mobile-reproduction/"
        rows = {row["identifier"]: row for row in self.client.get(url, {"production": "dairy"}).data["results"]}
        self.assertEqual(rows["L1"]["situation"], "lactating_pregnant")
        self.assertEqual(rows["L1"]["next_step"]["kind"], "dry_off")
        self.assertTrue(rows["L1"]["next_step"]["overdue"])
        pending = self.client.get(url, {"production": "dairy", "pending": "true", "group": "lactating"}).data
        self.assertEqual([row["identifier"] for row in pending["results"]], ["L1"])
        self.animal("B1", cattle_purpose="beef")
        beef = self.client.get(url, {"production": "beef"}).data["results"]
        self.assertEqual([row["identifier"] for row in beef], ["B1"])
        self.assertNotIn("situation", beef[0])

    def test_goals_are_per_organization_and_drive_the_status(self):
        cow = self.animal("L1")
        CattleAnimalProfile.objects.update_or_create(animal=cow, defaults={"historical_last_birth_date": self.today - timedelta(days=500)})
        Mating.objects.create(female=cow, mating_date=self.today - timedelta(days=90), mating_type="ai", status="confirmed")
        self.assertEqual(self.get("summary")["indices"]["days_open"]["status"], "off")
        goals = {row["key"]: row for row in self.get("goals")}
        self.assertEqual(goals["days_open"]["value"], "110")
        response = self.client.put(f"{API}dairy-reproduction/goals/?production=dairy", {"days_open": "420"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.get("summary")["indices"]["days_open"]["status"], "met")
        self.assertEqual(self.client.put(f"{API}dairy-reproduction/goals/?production=dairy", {"days_open": "5"}, format="json").status_code, 400)
        other = Organization.objects.create(name="Outra", slug="dairy-repro-other")
        self.assertFalse(other.dairy_reproduction_goals.exists())
        self.user.role = "operator"; self.user.save(); self.user.allowed_livestock.add(self.species)
        self.assertEqual(self.client.put(f"{API}dairy-reproduction/goals/?production=dairy", {"days_open": "200"}, format="json").status_code, 403)

    def test_individual_sale_is_dairy_revenue_and_leaves_the_lot(self):
        from apps.finance.models import Transaction
        from apps.livestock.models import AnimalBatch
        batch = AnimalBatch.objects.create(farm=self.farm, species=self.species, batch_code="LT", category="Vaca", gender="F", phase="reproducao",
                                           quantity=3, cattle_purpose="dairy", entry_date=self.today - timedelta(days=200))
        cow = self.animal("L1", batch=batch)
        scope = f"production=dairy&farm={self.farm.pk}"
        response = self.client.post(f"{API}animals/{cow.pk}/sell-animal/", {"date": str(self.today), "buyer": "Frigorífico", "weight_kg": "500", "price_per_kg": "9.50"},
                                    format="json", QUERY_STRING=scope)
        self.assertEqual(response.status_code, 201, response.data)
        revenue = Transaction.objects.get(reference=f"SALE-ANIMAL-{cow.pk}")
        self.assertEqual((revenue.amount, revenue.segmento, revenue.category.category_type), (Decimal("4750.00"), "pecuaria-leiteira", "revenue"))
        cow.refresh_from_db(); batch.refresh_from_db()
        self.assertEqual((cow.status, batch.quantity), ("sold", 2))
        dashboard = self.client.get("/api/v1/reports/dashboard/").data
        cards = {card["code"]: card for card in dashboard["segments"]["livestock_by_species"]}
        self.assertEqual(cards["pecuaria-leiteira"]["revenue"], 4750.0)
        self.assertEqual(cards["gado-de-corte"]["revenue"], 0.0)
        sales = self.client.get(f"{API}batches/sales/", {"production": "dairy"}).data
        self.assertEqual([row["batch_code"] for row in sales], ["L1"])
        self.assertEqual(self.client.post(f"{API}animals/{cow.pk}/sell-animal/", {"date": str(self.today), "buyer": "X", "amount": "1"}, format="json", QUERY_STRING=scope).status_code, 400)

    def test_sale_respects_meat_withdrawal_and_needs_a_value(self):
        cow = self.animal("L1")
        scope = f"production=dairy&farm={self.farm.pk}"
        self.assertEqual(self.client.post(f"{API}animals/{cow.pk}/sell-animal/", {"date": str(self.today), "buyer": "X"}, format="json", QUERY_STRING=scope).status_code, 400)
        management = CattleManagement.objects.create(farm=self.farm, kind="sanitary", date=self.today, description="Antibiótico", status="confirmed",
                                                     meat_withdrawal_until=self.today + timedelta(days=10), created_by=self.user)
        from apps.livestock.models import CattleManagementEntry
        CattleManagementEntry.objects.create(management=management, animal=cow)
        response = self.client.post(f"{API}animals/{cow.pk}/sell-animal/", {"date": str(self.today), "buyer": "X", "amount": "100"}, format="json", QUERY_STRING=scope)
        self.assertEqual(response.status_code, 400)
        cow.refresh_from_db(); self.assertEqual(cow.status, "active")

    def test_cull_has_reason_and_no_value(self):
        from apps.finance.models import Transaction
        cow = self.animal("L1")
        response = self.client.post(f"{API}animals/{cow.pk}/cull/", {"date": str(self.today), "reason": "reproductive", "notes": "Três repetições"},
                                    format="json", QUERY_STRING=f"production=dairy&farm={self.farm.pk}")
        self.assertEqual(response.status_code, 201, response.data)
        cow.refresh_from_db(); self.assertEqual(cow.status, "finished")
        event = HistoricoEvento.objects.get(matriz=cow, tipo_evento="Descarte")
        self.assertEqual(event.metadata["reason"], "reproductive")
        self.assertFalse(Transaction.objects.exists())

    def test_move_batch_uses_the_lot_transfer(self):
        from apps.livestock.models import AnimalBatch, CattleTransfer
        common = dict(farm=self.farm, species=self.species, category="Vaca", gender="F", phase="reproducao", cattle_purpose="dairy", entry_date=self.today - timedelta(days=200))
        source = AnimalBatch.objects.create(batch_code="A", quantity=2, **common)
        target = AnimalBatch.objects.create(batch_code="B", quantity=1, **common)
        cow = self.animal("L1", batch=source)
        context = self.get(f"context/{cow.pk}")
        self.assertIn("move_batch", context["actions"]["items"])
        response = self.client.post(f"{API}animals/{cow.pk}/move-batch/", {"destination": str(target.pk), "reason": "Pré-parto"},
                                    format="json", QUERY_STRING=f"production=dairy&farm={self.farm.pk}")
        self.assertEqual(response.status_code, 201, response.data)
        cow.refresh_from_db(); source.refresh_from_db(); target.refresh_from_db()
        self.assertEqual((cow.batch_id, source.quantity, target.quantity), (target.pk, 1, 2))
        self.assertTrue(CattleTransfer.objects.filter(source=source, destination=target).exists())
        loose = self.animal("L2")
        self.assertNotIn("move_batch", self.get(f"context/{loose.pk}")["actions"]["items"])
