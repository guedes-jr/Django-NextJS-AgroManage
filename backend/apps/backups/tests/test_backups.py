import base64
import os
import tempfile
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.backups import crypto, service
from apps.backups.models import BackupPolicy, BackupRun
from apps.integrations.contracts.storage import StorageObject
from apps.integrations.results import DefinitiveFailure, UncertainOutcome
from apps.organizations.models import Organization
from apps.platform_admin.models import PlatformStaffProfile

User = get_user_model()
KEYS = "v1:" + base64.b64encode(b"k" * 32).decode() + ",v2:" + base64.b64encode(b"z" * 32).decode()
ROOT = tempfile.mkdtemp(prefix="backup-tests-")


class FakeDestination:
    display_name = "Destino de teste"
    configuration = None

    def __init__(self, fail_upload=0, corrupt=False):
        self.files, self.fail_upload, self.corrupt, self.sessions = {}, fail_upload, corrupt, []

    def quota(self):
        return {}

    def upload(self, path, *, name, session_uri="", on_session=None):
        self.sessions.append(session_uri)
        if on_session and not session_uri:
            on_session("https://upload.example/session-1")
        if self.fail_upload:
            self.fail_upload -= 1
            raise UncertainOutcome("queda", reason="timeout")
        data = Path(path).read_bytes()
        self.files[name] = data + (b"x" if self.corrupt else b"")
        return StorageObject(remote_id=name, name=name, size=len(self.files[name]))

    def stat(self, remote_id):
        return StorageObject(remote_id=remote_id, name=remote_id, size=len(self.files[remote_id]))

    def delete(self, remote_id):
        self.files.pop(remote_id, None)


@override_settings(BACKUP_ENCRYPTION_KEYS=KEYS, BACKUP_ACTIVE_KEY_VERSION="v2", ORGANIZATION_EXPORT_ROOT=ROOT)
class BackupCryptoTests(TestCase):
    def test_round_trip_wrong_organization_and_tampering(self):
        with tempfile.TemporaryDirectory() as folder:
            plain, sealed, out = Path(folder, "p"), Path(folder, "s"), Path(folder, "o")
            plain.write_bytes(os.urandom(crypto.CHUNK + 1234))
            meta = crypto.encrypt_file(plain, sealed, organization_id="org-a")
            self.assertEqual(meta["key_version"], "v2")
            self.assertNotIn(b"k" * 8, sealed.read_bytes())
            crypto.decrypt_file(sealed, out, organization_id="org-a", version="v2", wrapped_key=meta["wrapped_key"])
            self.assertEqual(out.read_bytes(), plain.read_bytes())
            with self.assertRaises(crypto.BackupKeyError):
                crypto.decrypt_file(sealed, out, organization_id="org-b", version="v2", wrapped_key=meta["wrapped_key"])
            truncated = Path(folder, "t")
            truncated.write_bytes(sealed.read_bytes()[: len(crypto.MAGIC) + 8 + crypto.CHUNK + crypto.TAG])
            with self.assertRaises(crypto.BackupKeyError):  # dropping the last chunk fails authentication
                crypto.decrypt_file(truncated, out, organization_id="org-a", version="v2", wrapped_key=meta["wrapped_key"])

    def test_older_key_versions_still_open_copies(self):
        with tempfile.TemporaryDirectory() as folder:
            plain, sealed, out = Path(folder, "p"), Path(folder, "s"), Path(folder, "o")
            plain.write_bytes(b"dados")
            meta = crypto.encrypt_file(plain, sealed, organization_id="org-a", version="v1")
            crypto.decrypt_file(sealed, out, organization_id="org-a", version="v1", wrapped_key=meta["wrapped_key"])
            self.assertEqual(out.read_bytes(), b"dados")


@override_settings(BACKUP_ENCRYPTION_KEYS=KEYS, BACKUP_ACTIVE_KEY_VERSION="v2", ORGANIZATION_EXPORT_ROOT=ROOT)
class BackupPipelineTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Backup", slug="backup-org")
        self.other = Organization.objects.create(name="Outra", slug="backup-other")
        self.admin = User.objects.create_user(email="backup-admin@example.invalid", password="x", organization=self.org, role="admin")
        self.manager = User.objects.create_user(email="backup-manager@example.invalid", password="x", organization=self.org, role="manager")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def test_storage_aggregates_only_verified_copies_of_the_organization(self):
        now = timezone.now()
        for index in range(21):
            BackupRun.objects.create(organization=self.org, status=BackupRun.Status.VERIFIED, size=100 + index, verified_at=now)
        BackupRun.objects.create(organization=self.org, status=BackupRun.Status.EXPIRED, size=999)
        BackupRun.objects.create(organization=self.other, status=BackupRun.Status.VERIFIED, size=888, verified_at=now)

        with patch.object(service, "destination", return_value=FakeDestination()):
            response = self.client.get("/api/v1/organizations/me/backup/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["runs"]), 20)
        self.assertEqual(response.data["storage"], {"verified_count": 21, "verified_bytes": sum(range(100, 121))})

    def run_with(self, fake):
        with patch.object(service, "destination", return_value=fake), patch("apps.backups.tasks.process_backup.apply_async"):
            run, _ = service.request_run(self.org)
            return service.process(run.pk)

    def test_generate_encrypt_transfer_verify_and_remove_local_package(self):
        fake = FakeDestination()
        run = self.run_with(fake)
        self.assertEqual(run.status, "verified")
        self.assertEqual(run.stages, {"generate": "done", "transfer": "done", "verify": "done"})
        self.assertEqual(run.local_name, "")
        self.assertTrue(run.wrapped_key and run.key_version == "v2")
        stored = next(iter(fake.files.values()))
        self.assertTrue(stored.startswith(crypto.MAGIC))
        with tempfile.TemporaryDirectory() as folder:
            sealed, out = Path(folder, "s"), Path(folder, "o.zip")
            sealed.write_bytes(stored)
            crypto.decrypt_file(sealed, out, organization_id=self.org.pk, version=run.key_version, wrapped_key=run.wrapped_key)
            import zipfile
            self.assertIn("manifest.json", zipfile.ZipFile(out).namelist())

    def test_only_the_failed_stage_is_repeated_and_upload_resumes(self):
        fake = FakeDestination(fail_upload=1)
        run = self.run_with(fake)
        self.assertEqual((run.status, run.error_stage, run.error_code), ("queued", "transfer", "timeout"))
        self.assertEqual(run.stages["generate"], "done")
        self.assertEqual(run.upload_session, "https://upload.example/session-1")
        with patch.object(service, "destination", return_value=fake), patch("apps.backups.tasks.process_backup.apply_async"), patch.object(service, "_generate") as generate:
            run = service.process(run.pk)
        generate.assert_not_called()
        self.assertEqual(run.status, "verified")
        self.assertEqual(fake.sessions[-1], "https://upload.example/session-1")
        self.assertEqual([item["stage"] for item in run.attempts], ["generate", "transfer", "transfer", "verify"])

    def test_checksum_mismatch_fails_verification_and_three_failures_stop(self):
        fake = FakeDestination(corrupt=True)
        run = self.run_with(fake)
        self.assertEqual((run.error_stage, run.error_code), ("verify", "checksum_mismatch"))
        with patch.object(service, "destination", return_value=fake), patch("apps.backups.tasks.process_backup.apply_async"):
            service.process(run.pk)
            run = service.process(run.pk)
        self.assertEqual(run.status, "failed")
        self.assertEqual(service.alerts(self.org), [])  # policy disabled: no alerts

    def test_missing_key_is_reported_without_secrets(self):
        with override_settings(BACKUP_ACTIVE_KEY_VERSION=""):
            run = self.run_with(FakeDestination())
        self.assertEqual(run.error_code, "key_unavailable")

    def test_quota_failure_and_retention(self):
        policy = service.policy_for(self.org)
        policy.retention, policy.enabled = 1, True
        policy.save()
        fake = FakeDestination()
        first = self.run_with(fake)
        second = self.run_with(fake)
        first.refresh_from_db()
        self.assertEqual((first.status, second.status), ("expired", "verified"))
        self.assertEqual(len(fake.files), 1)
        class Full(FakeDestination):
            def upload(self, *args, **kwargs):
                raise DefinitiveFailure("cheio", reason="quota_exceeded")
        failed = self.run_with(Full())
        self.assertEqual(failed.error_code, "quota_exceeded")

    def test_admin_api_policy_history_and_permissions(self):
        data = self.client.patch("/api/v1/organizations/me/backup/", {"enabled": True, "frequency": "weekly", "hour": 3, "weekday": 0}, format="json").json()
        self.assertTrue(data["policy"]["enabled"])
        self.assertIsNotNone(data["next_run_at"])
        self.assertEqual(self.client.patch("/api/v1/organizations/me/backup/", {"hour": 24}, format="json").status_code, 400)
        with patch("apps.backups.tasks.process_backup.apply_async"):
            first = self.client.post("/api/v1/organizations/me/backup/run/")
            again = self.client.post("/api/v1/organizations/me/backup/run/")
        self.assertEqual((first.status_code, again.status_code), (202, 200))
        self.assertEqual(first.json()["id"], again.json()["id"])
        self.client.force_authenticate(self.manager)
        self.assertEqual(self.client.get("/api/v1/organizations/me/backup/").status_code, 403)
        outsider = User.objects.create_user(email="backup-out@example.invalid", password="x", organization=self.other, role="admin")
        self.client.force_authenticate(outsider)
        self.assertEqual(self.client.get("/api/v1/organizations/me/backup/").json()["runs"], [])

    def test_schedule_and_platform_overview(self):
        policy = service.policy_for(self.org)
        policy.enabled, policy.hour = True, 1
        policy.save()
        BackupPolicy.objects.filter(pk=policy.pk).update(updated_at=timezone.now() - timedelta(days=2))
        with patch("apps.backups.tasks.process_backup.apply_async"):
            self.assertEqual(service.schedule_due(), 1)
            self.assertEqual(service.schedule_due(), 0)  # an open run is not duplicated
        staff = User.objects.create_user(email="backup-staff@example.invalid", password="x")
        PlatformStaffProfile.objects.create(user=staff, role="platform_admin")
        self.client.force_authenticate(staff)
        rows = self.client.get("/api/v1/platform/backups/").json()["results"]
        self.assertEqual(rows[0]["organization"]["name"], "Backup")
        self.assertEqual(self.client.patch(f"/api/v1/platform/backups/{self.org.pk}/", {"retention": 10}, format="json").json(), {"retention": 10})
        self.assertEqual(BackupRun.objects.filter(organization=self.org).count(), 1)


@override_settings(BACKUP_ENCRYPTION_KEYS=KEYS, BACKUP_ACTIVE_KEY_VERSION="v2", ORGANIZATION_EXPORT_ROOT=ROOT, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class BackupAlertEmailTests(TestCase):
    def test_late_backup_emails_platform_admins_once_a_day(self):
        from django.core import mail
        from django.core.cache import cache

        cache.clear()
        org = Organization.objects.create(name="Atrasada", slug="backup-late")
        policy = service.policy_for(org)
        policy.enabled = True
        policy.save()
        BackupPolicy.objects.filter(pk=policy.pk).update(created_at=timezone.now() - timedelta(days=3))
        staff = User.objects.create_user(email="backup-alerts@platform.local", password="x")
        PlatformStaffProfile.objects.create(user=staff, role="platform_admin")
        self.assertEqual(service.send_alert_emails(), 1)
        self.assertEqual(service.send_alert_emails(), 0)
        self.assertIn("Atrasada", mail.outbox[0].body)
