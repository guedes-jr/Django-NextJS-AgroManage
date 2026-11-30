from datetime import timedelta
from django.contrib.auth import get_user_model
from django.utils import timezone
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase
from apps.organizations.models import Organization
from apps.farms.models import Farm
from apps.livestock.models import Animal, Birth, Species, Mating, Pregnancy, CattleAnimalProfile
from apps.inventory.models import ItemEstoque, LoteEstoque, MovimentacaoEstoque


class MobileReproductionTests(APITestCase):
    base = '/api/v1/livestock/cattle/animals/'
    def setUp(self):
        self.base_setup()
        # Reproduction is strict per segment: the shared fixture's dual-purpose heifer becomes a dairy one here.
        self.heifer.cattle_purpose = 'dairy'; self.heifer.save()

    def base_setup(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name='Reproduction', slug='mobile-reproduction')
        self.other = Organization.objects.create(name='Private', slug='reproduction-private')
        self.farm = Farm.objects.create(organization=self.org, name='Farm')
        self.foreign_farm = Farm.objects.create(organization=self.other, name='Private')
        self.species, _ = Species.objects.get_or_create(code='bovinos', defaults={'name': 'Bovinos'})
        self.cow = Animal.objects.create(farm=self.farm, species=self.species, identifier='COW', gender='F', category='Vaca', cattle_purpose='dairy', reproductive_status='gestante')
        self.heifer = Animal.objects.create(farm=self.farm, species=self.species, identifier='HEIFER', gender='F', category='Novilha', cattle_purpose='dual')
        self.beef = Animal.objects.create(farm=self.farm, species=self.species, identifier='BEEF', gender='M', category='Touro', cattle_purpose='beef')
        self.foreign = Animal.objects.create(farm=self.foreign_farm, species=self.species, identifier='PRIVATE', cattle_purpose='dairy')
        self.user = get_user_model().objects.create_user(email='reproduction@example.invalid', password='test', role='manager', organization=self.org)
        mating = Mating.objects.create(female=self.cow, mating_date=self.today-timedelta(days=60))
        self.pregnancy = Pregnancy.objects.create(female=self.cow, mating=mating, start_date=mating.mating_date, expected_birth_date=self.today+timedelta(days=220))
        self.client.force_authenticate(self.user)

    def test_summary_groups_filters_and_dates_come_from_server(self):
        response = self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy', 'group': 'pregnant', 'page_size': 1})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(response.data['summary']['females'], 2)
        self.assertEqual(response.data['summary']['heifers'], 1)
        self.assertEqual(response.data['summary']['pregnant'], 1)
        self.assertEqual(response.data['summary']['dairy_eligible_pregnant'], 1)
        self.assertEqual(response.data['results'][0]['expected_birth_date'], str(self.pregnancy.expected_birth_date))
        self.assertNotIn('cost', str(response.data))
        self.assertFalse(CattleAnimalProfile.objects.exists())
        self.assertFalse(MovimentacaoEstoque.objects.exists())

    def test_search_returns_name_for_dairy_animal(self):
        CattleAnimalProfile.objects.create(animal=self.heifer, name='Estrela')
        response = self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy', 'search': 'Estrela'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(response.data['results'][0]['identifier'], self.heifer.identifier)
        self.assertEqual(response.data['results'][0]['name'], 'Estrela')

    def test_pregnant_indicator_counts_only_active_cows_and_heifers_in_scope(self):
        self.heifer.reproductive_status = 'gestante'
        self.heifer.save()
        Animal.objects.create(farm=self.farm, species=self.species, identifier='CALF', gender='F', category='Bezerro', cattle_purpose='dairy', reproductive_status='gestante')
        Animal.objects.create(farm=self.foreign_farm, species=self.species, identifier='FOREIGN-COW', gender='F', category='Vaca', cattle_purpose='dairy', reproductive_status='gestante')
        response = self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['summary']['dairy_eligible_pregnant'], 2)

    def test_tenant_farm_production_and_inactive_records_are_scoped(self):
        dual = Animal.objects.create(farm=self.farm, species=self.species, identifier='DUAL', gender='F', category='Vaca', cattle_purpose='dual')
        for animal, production in [(self.foreign, 'dairy'), (self.beef, 'dairy'), (dual, 'dairy'), (dual, 'beef')]:
            self.assertEqual(self.client.get(self.base+f'{animal.pk}/mobile-reproduction/', {'production': production}).status_code, 404)
        self.assertEqual(self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy', 'farm': str(self.foreign_farm.pk)}).data['count'], 0)
        self.cow.status = 'sold'; self.cow.save()
        self.assertEqual(self.client.get(self.base+f'{self.cow.pk}/mobile-reproduction/', {'production': 'dairy'}).status_code, 404)
        self.assertEqual(self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy', 'search': 'HEIFER'}).data['count'], 1)

    def test_dairy_composition_partitions_cows_and_includes_weaned_calves(self):
        CattleAnimalProfile.objects.create(animal=self.cow, is_lactating=True)
        for identifier, category, status in [('DRY', 'Vaca', 'descanso'), ('OTHER', 'Matriz', 'vazia'), ('CALF', 'Bezerro', 'vazia')]:
            animal = Animal.objects.create(farm=self.farm, species=self.species, identifier=identifier,
                gender='F', category=category, reproductive_status=status, cattle_purpose='dairy')
            if category == 'Bezerro':
                CattleAnimalProfile.objects.create(animal=animal, weaning_date=self.today)
        params = {'production': 'dairy'}
        mobile = self.client.get(self.base+'mobile-reproduction/', params)
        web = self.client.get(self.base+'reproduction-summary/', params)
        self.assertEqual(mobile.status_code, 200, mobile.data)
        self.assertEqual(web.status_code, 200, web.data)
        for summary in (mobile.data['summary'], web.data):
            self.assertEqual(summary['dairy_lactating_cows'], 1)
            self.assertEqual(summary['dairy_other_cows'], 1)
            self.assertEqual(summary['dry'], 1)
            self.assertEqual(summary['heifers'], 1)
            self.assertEqual(summary['dairy_active_calves'], 1)
            self.assertEqual(summary['calves'], 0)

    def test_operator_readonly_species_and_feeder_access(self):
        self.user.role = 'operator'; self.user.operator_read_only = True; self.user.save()
        self.user.allowed_livestock.add(self.species)
        self.assertEqual(self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy'}).status_code, 200)
        self.user.allowed_livestock.clear()
        self.assertEqual(self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy'}).status_code, 403)
        self.user.role = 'feeder'; self.user.allowed_livestock.add(self.species); self.user.save()
        self.assertEqual(self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy'}).status_code, 403)

    def test_invalid_context_and_detail_projection(self):
        for params in [{}, {'production': 'other'}, {'production': 'dairy', 'farm': 'Farm'}, {'production': 'dairy', 'group': 'invalid'}]:
            self.assertEqual(self.client.get(self.base+'mobile-reproduction/', params).status_code, 400)
        response = self.client.get(self.base+f'{self.cow.pk}/mobile-reproduction/', {'production': 'dairy', 'farm': str(self.farm.pk)})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['pregnancy_start_date'], str(self.pregnancy.start_date))
        self.assertNotIn('purchase', str(response.data))
        self.assertIn('notes', response.data)

    def test_query_count_does_not_grow_per_animal(self):
        with CaptureQueriesContext(connection) as small:
            self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy'})
        for index in range(5):
            Animal.objects.create(farm=self.farm, species=self.species, identifier=f'EXTRA-{index}', cattle_purpose='dairy', gender='F')
        with CaptureQueriesContext(connection) as large:
            response = self.client.get(self.base+'mobile-reproduction/', {'production': 'dairy'})
        self.assertEqual(response.data['count'], 7)
        self.assertEqual(len(large), len(small))

    def test_dairy_group_diagnosis_rolls_back_stale_review_and_rejects_replay(self):
        animals = sorted([self.heifer, self.cow], key=lambda animal: animal.pk)
        self.pregnancy.delete()
        matings = []
        for animal in animals:
            animal.matings_as_female.all().delete()
            animal.reproductive_status = 'coberta'
            animal.save()
            matings.append(Mating.objects.create(female=animal, mating_date=self.today-timedelta(days=30),
                expected_birth_date=self.today+timedelta(days=253), status='pending_dg'))
        url = self.base+'dairy-group-diagnosis/'
        data = {'farm': str(self.farm.pk), 'animals': [str(animal.pk) for animal in animals],
                'diagnosis_date': str(self.today), 'result': 'positive'}
        review = self.client.post(url, data, format='json')
        self.assertEqual(review.status_code, 200, review.data)
        self.assertEqual(Pregnancy.objects.count(), 0)
        matings[1].save()
        response = self.client.post(url, {'preview_token': review.data['preview_token']}, format='json')
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(Pregnancy.objects.count(), 0)
        review = self.client.post(url, data, format='json')
        self.assertEqual(review.status_code, 200, review.data)
        confirmation = {'preview_token': review.data['preview_token']}
        self.assertEqual(self.client.post(url, confirmation, format='json').data, {'count': 2})
        self.assertEqual(self.client.post(url, confirmation, format='json').status_code, 409)
        self.assertEqual(Pregnancy.objects.count(), 2)

    def test_dairy_group_insemination_then_dry_off_is_atomic_and_rejects_replay(self):
        self.pregnancy.delete()
        self.cow.matings_as_female.all().delete()
        animals = sorted([self.cow, self.heifer], key=lambda animal: animal.pk)
        for animal in animals:
            animal.reproductive_status = "vazia"
            animal.save()
            CattleAnimalProfile.objects.create(animal=animal, is_lactating=True)
        endpoint = self.base+"dairy-group-events/"
        values = {"farm": str(self.farm.pk), "animals": [str(animal.pk) for animal in animals], "date": str(self.today)}
        response = self.client.post(endpoint, {**values, "operation": "iatf", "sire_info": "Dose A"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(Mating.objects.exists())
        token = {"preview_token": response.data["preview_token"]}
        self.assertEqual(self.client.post(endpoint, token, format="json").data, {"count": 2})
        self.assertEqual(self.client.post(endpoint, token, format="json").status_code, 409)
        self.assertEqual(Mating.objects.filter(status="pending_dg").count(), 2)
        response = self.client.post(endpoint, {**values, "operation": "dry_off", "notes": "Secagem concluída"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        CattleAnimalProfile.objects.get(animal=animals[-1]).save()
        response = self.client.post(endpoint, {"preview_token": response.data["preview_token"]}, format="json")
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(CattleAnimalProfile.objects.filter(is_lactating=True).count(), 2)
        response = self.client.post(endpoint, {**values, "operation": "dry_off", "notes": "Secagem concluída"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        token = {"preview_token": response.data["preview_token"]}
        self.assertEqual(self.client.post(endpoint, token, format="json").data, {"count": 2})
        self.assertFalse(CattleAnimalProfile.objects.filter(is_lactating=True).exists())

    def test_dairy_group_birth_requires_distinct_calves_and_records_each_outcome(self):
        self.heifer.reproductive_status = "gestante"
        self.heifer.save()
        mating = Mating.objects.create(female=self.heifer, mating_date=self.today-timedelta(days=283), status="confirmed")
        Pregnancy.objects.create(female=self.heifer, mating=mating, start_date=mating.mating_date,
            expected_birth_date=self.today, status="ongoing")
        animals = [str(self.cow.pk), str(self.heifer.pk)]
        endpoint = self.base+"dairy-group-events/"
        values = {"farm": str(self.farm.pk), "animals": animals, "date": str(self.today), "operation": "birth"}
        alive = {"outcome": "alive", "calf_identifier": "CALF-1", "calf_gender": "F"}
        response = self.client.post(endpoint, {**values, "calvings": [{"animal": animal, **alive} for animal in animals]}, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        response = self.client.post(endpoint, {**values, "calvings": [
            {"animal": animals[0], **alive}, {"animal": animals[1], "outcome": "stillborn"},
        ]}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(Birth.objects.exists())
        token = {"preview_token": response.data["preview_token"]}
        self.assertEqual(self.client.post(endpoint, token, format="json").data, {"count": 2})
        self.assertEqual(Birth.objects.count(), 2)
        self.assertEqual(Animal.objects.filter(farm=self.farm, identifier="CALF-1").count(), 1)
        self.assertEqual(self.client.post(endpoint, token, format="json").status_code, 409)

    def test_dairy_group_stock_validates_total_and_never_commits_partial_consumption(self):
        self.pregnancy.delete()
        self.cow.matings_as_female.all().delete()
        self.cow.reproductive_status = "vazia"
        self.cow.save()
        item = ItemEstoque.objects.create(organization=self.org, nome="Sêmen", categoria="semen",
            segmento="pecuaria-leiteira", unidade_medida="dose")
        lot = LoteEstoque.objects.create(item=item, numero_lote="L1", data_entrada=self.today,
            quantidade_inicial=2, quantidade_atual=1, custo_unitario=2)
        endpoint = self.base+"dairy-group-events/"
        values = {"farm": str(self.farm.pk), "animals": [str(self.cow.pk), str(self.heifer.pk)], "date": str(self.today),
                  "operation": "iatf", "semen_lot": str(lot.pk), "semen_quantity": "1"}
        self.assertEqual(self.client.post(endpoint, values, format="json").status_code, 400)
        LoteEstoque.objects.filter(pk=lot.pk).update(quantidade_atual=2)
        review = self.client.post(endpoint, values, format="json")
        self.assertEqual(review.status_code, 200, review.data)
        token = {"preview_token": review.data["preview_token"]}
        LoteEstoque.objects.filter(pk=lot.pk).update(quantidade_atual=1)
        self.assertEqual(self.client.post(endpoint, token, format="json").status_code, 409)
        self.assertFalse(Mating.objects.exists())
        self.assertFalse(MovimentacaoEstoque.objects.exists())
        LoteEstoque.objects.filter(pk=lot.pk).update(quantidade_atual=2)
        self.assertEqual(self.client.post(endpoint, token, format="json").data, {"count": 2})
        self.assertEqual(MovimentacaoEstoque.objects.count(), 2)
        lot.refresh_from_db()
        self.assertEqual(lot.quantidade_atual, 0)
