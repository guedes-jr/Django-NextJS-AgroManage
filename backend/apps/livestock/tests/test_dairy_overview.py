from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.organizations.models import Organization
from apps.farms.models import Farm
from apps.livestock.models import Animal, Species, CattleMilkDailyTotal, CattleMilkRecord


class DairyOverviewTests(APITestCase):
    url = "/api/v1/livestock/cattle/dairy-overview/"

    def setUp(self):
        self.day = timezone.localdate()
        self.org = Organization.objects.create(name="Leite", slug="dairy-home")
        self.farm = Farm.objects.create(organization=self.org, name="Fazenda")
        self.species, _ = Species.objects.get_or_create(code="bovinos", defaults={"name": "Bovinos"})
        self.user = get_user_model().objects.create_user(email="dairy@example.invalid", password="test", organization=self.org, role="admin")
        self.client.force_authenticate(self.user)
        self.cow = self.animal("V1", reproductive_status="lactante")

    def animal(self, identifier, **changes):
        return Animal.objects.create(**dict(dict(farm=self.farm, species=self.species, identifier=identifier, cattle_purpose="dairy", gender="F", category="Vaca", entry_date=self.day-timedelta(days=100)), **changes))

    def milk(self, cow, liters, session="morning", **changes):
        return CattleMilkRecord.objects.create(**dict(dict(animal=cow, date=self.day, session=session, liters=liters, discarded_liters=0), **changes))

    def test_monthly_metrics_use_lactating_cows_and_include_all_month_entries(self):
        self.day = (self.day.replace(day=1) - timedelta(days=1)).replace(day=15)
        second = self.animal("V2")
        self.milk(self.cow, 10, discarded_liters=2)
        self.milk(self.cow, 6, session="afternoon")
        self.milk(second, 8)
        third = self.animal("V3", reproductive_status="lactante")
        self.milk(third, 50, date=self.day.replace(day=1))
        self.animal("B1", category="Bezerro")
        self.animal("N1", category="Novilha")
        self.animal("T1", category="Touro", gender="M")
        self.animal("Inactive", status="sold")
        result = self.client.get(self.url, {"date": str(self.day)})
        self.assertEqual(result.status_code, 200, result.data)
        for key, expected in {"lactating_cows": 2, "total_cows": 3, "non_lactating_cows": 1, "young_females": 2, "bulls": 1, "produced_liters": Decimal(24), "usable_liters": Decimal(22), "milked_cows": 2, "average_per_milked_cow": Decimal(12), "monthly_produced_liters": Decimal(74), "monthly_discarded_liters": Decimal(2), "monthly_usable_liters": Decimal(72), "monthly_average_per_lactating_cow": Decimal(37)}.items():
            self.assertEqual(result.data[key], expected, key)

    def test_date_is_scoped_without_inventing_an_average(self):
        self.milk(self.cow, 15)
        other_org = Organization.objects.create(name="Outra", slug="dairy-foreign")
        other_farm = Farm.objects.create(organization=other_org, name="Outra")
        foreign = self.animal("Other", farm=other_farm)
        self.milk(foreign, 100)
        self.assertEqual(self.client.get(self.url).data["produced_liters"], 15)
        ignored = self.client.get(self.url, {"farm": str(other_farm.pk)})
        self.assertEqual(ignored.data["produced_liters"], 15)
        self.assertEqual(ignored.data["total_cows"], 1)
        self.assertEqual(ignored.data["average_per_milked_cow"], Decimal(15))
        past = self.client.get(self.url, {"date": str(self.day-timedelta(days=1))})
        self.assertEqual(past.data["produced_liters"], 0)
        self.assertEqual(past.data["total_cows"], 1)
        self.assertEqual(self.client.get(self.url, {"date": str(self.day+timedelta(days=1))}).status_code, 400)

    def test_monthly_metrics_include_aggregate_daily_totals(self):
        previous_month_end = self.day.replace(day=1) - timedelta(days=1)
        reference_day = previous_month_end.replace(day=min(15, previous_month_end.day))
        CattleMilkDailyTotal.objects.create(
            farm=self.farm,
            date=reference_day.replace(day=1),
            liters=Decimal("120"),
            discarded_liters=Decimal("12"),
        )
        CattleMilkDailyTotal.objects.create(
            farm=self.farm,
            date=reference_day,
            liters=Decimal("80"),
            discarded_liters=Decimal("8"),
        )

        result = self.client.get(self.url, {"date": str(reference_day)})

        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["monthly_produced_liters"], Decimal("200"))
        self.assertEqual(result.data["monthly_discarded_liters"], Decimal("20"))
        self.assertEqual(result.data["monthly_usable_liters"], Decimal("180"))
        self.assertEqual(result.data["monthly_average_per_lactating_cow"], Decimal("200"))
        self.assertTrue(result.data["aggregate_mode"])
        self.assertIsNone(result.data["milked_cows"])
        self.assertIsNone(result.data["pending_cows"])

    def test_drop_alert_compares_closed_adjacent_days_and_skips_aggregate_periods(self):
        yesterday = self.day - timedelta(days=1)
        previous = yesterday - timedelta(days=1)
        self.milk(self.cow, 100, date=previous)
        self.milk(self.cow, 70, date=yesterday)
        self.milk(self.cow, 10)

        alert = self.client.get(self.url).data["drop_alert"]
        self.assertEqual(alert["date"], str(yesterday))
        self.assertEqual(alert["previous_date"], str(previous))
        self.assertEqual(alert["drop_percent"], Decimal("30.00"))
        self.assertIsNone(self.client.get(self.url, {"date": str(previous)}).data["drop_alert"])

        other = Farm.objects.create(organization=self.org, name="Com total do período")
        CattleMilkDailyTotal.objects.create(
            farm=other, period_start=previous, date=self.day, liters=300,
        )
        self.assertIsNone(self.client.get(self.url).data["drop_alert"])

    def test_animal_drop_alerts_require_matching_shifts_and_exclude_discards_and_foreign_animals(self):
        end = self.day - timedelta(days=1)
        start = end - timedelta(days=1)
        self.milk(self.cow, 20, date=start)
        self.milk(self.cow, 12, date=end)
        incomplete = self.animal("Incomplete", reproductive_status="lactante")
        self.milk(incomplete, 20, date=start)
        self.milk(incomplete, 10, date=start, session="evening")
        self.milk(incomplete, 12, date=end)
        discarded = self.animal("Discarded", reproductive_status="lactante")
        self.milk(discarded, 20, date=start)
        self.milk(discarded, 10, date=end, discarded_liters=1)
        dry = self.animal("Dry", reproductive_status="descanso")
        self.milk(dry, 20, date=start)
        self.milk(dry, 10, date=end)
        other = Organization.objects.create(name="Outra", slug="dairy-alert-foreign")
        other_farm = Farm.objects.create(organization=other, name="Outra")
        foreign = self.animal("Foreign", farm=other_farm, reproductive_status="lactante")
        self.milk(foreign, 20, date=start)
        self.milk(foreign, 1, date=end)

        alerts = self.client.get(self.url).data["animal_drop_alerts"]
        self.assertEqual(alerts["count"], 1)
        self.assertEqual(alerts["results"][0]["animal"], str(self.cow.pk))
        self.assertEqual(alerts["results"][0]["drop_percent"], Decimal("40.00"))

    def test_young_female_shortcut_filters_sex_and_category(self):
        calf = self.animal("Calf", category="Bezerro")
        heifer = self.animal("Heifer", category="Novilha")
        self.animal("Male calf", category="Bezerro", gender="M")
        result = self.client.get("/api/v1/livestock/cattle/animals/", {"young_females": "true"})
        self.assertEqual({row["id"] for row in result.data["results"]}, {str(calf.pk), str(heifer.pk)})

    def test_operator_needs_bovine_scope_and_sees_no_prices(self):
        self.user.role = "operator"
        self.user.save(update_fields=["role"])
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.user.allowed_livestock.add(self.species)
        result = self.client.get(self.url)
        self.assertEqual(result.status_code, 200)
        self.assertNotIn("revenue", result.data)
        self.assertNotIn("price", result.data)
