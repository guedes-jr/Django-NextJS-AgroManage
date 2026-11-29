from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.billing.models import Subscription
from apps.organizations.models import Organization
from apps.platform_admin.models import CustomerActivityDay, PlatformStaffProfile

User = get_user_model()


class ActivationReportTests(APITestCase):
    def setUp(self):
        self.staff = User.objects.create_user(email="activation-staff@platform.local", password="x")
        PlatformStaffProfile.objects.create(user=self.staff, role="platform_support")
        self.client.force_authenticate(self.staff)
        now = timezone.now()
        self.orgs = []
        for index, (first_after, back) in enumerate(((timedelta(hours=5), True), (timedelta(hours=15), False), (None, None))):
            org = Organization.objects.create(name=f"Ativação {index}", slug=f"activation-{index}")
            user = User.objects.create_user(email=f"activation-{index}@example.invalid", password="x", organization=org, role="admin")
            subscription = Subscription.objects.filter(organization=org).first()
            if subscription is None:
                from apps.billing.models import Plan
                subscription = Subscription.objects.create(organization=org, plan=Plan.objects.first() or Plan.objects.create(code=f"p{index}", name="P"))
            start = now - timedelta(days=30)
            Subscription.objects.filter(pk=subscription.pk).update(onboarding_completed_at=start, first_operation_at=start + first_after if first_after else None,
                                                                   checklist_completed_at=start + first_after if first_after else None)
            if back:
                CustomerActivityDay.objects.create(organization=org, user=user, day=(start + first_after + timedelta(days=8)).date())

    def test_report_measures_time_checklist_and_next_week_return(self):
        data = self.client.get(reverse("platform-activation"), {"days": 60}).json()
        self.assertEqual((data["cohort"], data["activated"]), (3, 2))
        self.assertEqual(data["median_hours_to_first_operation"], 10.0)
        self.assertEqual((data["next_week_eligible"], data["returned_next_week"], data["next_week_return_rate"]), (2, 1, 50.0))
        self.assertEqual(data["checklist_rate"], 66.7)
        self.client.force_authenticate(User.objects.create_user(email="activation-client@example.invalid", password="x"))
        self.assertEqual(self.client.get(reverse("platform-activation")).status_code, 403)
