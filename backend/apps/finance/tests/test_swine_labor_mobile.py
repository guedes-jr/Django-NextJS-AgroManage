"""Replayable swine labor expense used by the mobile app (same effects as the web form)."""
import json
import uuid
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.farms.models import Farm
from apps.finance.models import PaymentEvent, Transaction
from apps.livestock.models import AnimalBatch, Species
from apps.organizations.models import Organization

URL = '/api/v1/finance/transactions/swine-labor/'


class SwineLaborMobileTests(APITestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.org = Organization.objects.create(name='Granja', slug='swine-labor-mobile')
        farm = Farm.objects.create(organization=self.org, name='Granja')
        species, _ = Species.objects.get_or_create(code='suinos', defaults={'name': 'Suínos'})
        AnimalBatch.objects.create(
            farm=farm, species=species, batch_code='C-01', phase='creche', quantity=30,
            entry_date=self.today - timedelta(days=20),
        )
        self.user = get_user_model().objects.create_user(
            email='labor-manager@example.invalid', password='test', role='manager', organization=self.org,
        )
        self.client.force_authenticate(self.user)

    def command(self, **changes):
        return {
            'request_key': str(uuid.uuid4()), 'date': str(self.today), 'sector': 'Creche',
            'worker': 'João', 'activity': 'Manejo', 'type': 'daily', 'people': 2,
            'quantity': '3', 'rate': '120.50', 'observations': '',
        } | changes

    def test_creates_paid_expense_once_per_key(self):
        command = self.command()
        saved = self.client.post(URL, command, format='json')
        self.assertEqual(saved.status_code, 201, saved.data)
        self.assertEqual(saved.data['amount'], '723.00')
        self.assertEqual(saved.data['status'], 'paid')
        replay = self.client.post(URL, command, format='json')
        self.assertEqual((replay.status_code, replay.data['id']), (200, saved.data['id']))
        self.assertEqual(self.client.post(URL, command | {'rate': '99'}, format='json').status_code, 400)
        document = Transaction.objects.get(pk=saved.data['id'])
        self.assertEqual(document.reference, f"LABOR-SWINE-{command['request_key']}")
        self.assertEqual(document.category.name, 'Mão de Obra - Suinocultura')
        self.assertEqual(json.loads(document.notes)['labor']['sector'], 'Creche')
        self.assertEqual(PaymentEvent.objects.filter(transaction=document).count(), 1)
        monthly = self.client.post(URL, self.command(type='monthly', quantity='9', people=1, rate='3000'), format='json')
        self.assertEqual(monthly.data['amount'], '3000.00')

    def test_history_lists_only_active_labor_in_period(self):
        first = self.client.post(URL, self.command(), format='json').data
        self.client.post(f"/api/v1/finance/transactions/{first['id']}/swine-labor-cancel/")
        kept = self.client.post(URL, self.command(worker='Maria'), format='json').data
        rows = self.client.get(URL, {'start': str(self.today), 'end': str(self.today)})
        self.assertEqual(rows.status_code, 200, rows.data)
        self.assertEqual([row['id'] for row in rows.data['results']], [kept['id']])
        self.assertEqual(self.client.get(URL, {'start': 'x'}).status_code, 400)

    def test_rejects_date_without_population_future_operator_and_isolates_tenants(self):
        old = str(self.today - timedelta(days=60))
        self.assertEqual(self.client.post(URL, self.command(date=old), format='json').status_code, 400)
        future = str(self.today + timedelta(days=1))
        self.assertEqual(self.client.post(URL, self.command(date=future), format='json').status_code, 400)
        operator = get_user_model().objects.create_user(
            email='labor-operator@example.invalid', password='test', role='operator', organization=self.org,
        )
        self.client.force_authenticate(operator)
        self.assertEqual(self.client.post(URL, self.command(), format='json').status_code, 403)
        self.assertEqual(self.client.get(URL).status_code, 403)
        other_org = Organization.objects.create(name='Outra', slug='swine-labor-other')
        other = get_user_model().objects.create_user(
            email='labor-other@example.invalid', password='test', role='manager', organization=other_org,
        )
        self.client.force_authenticate(self.user)
        self.client.post(URL, self.command(), format='json')
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(URL).data['results'], [])
        self.assertFalse(Transaction.objects.filter(organization=other_org).exists())
