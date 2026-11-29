import tempfile
from pathlib import Path

from django.test import TestCase, override_settings

from apps.integrations.models import IntegrationConfiguration
from apps.integrations.providers import google_drive
from apps.integrations.registry import registry
from apps.integrations.results import DefinitiveFailure, RateLimited


class Response:
    def __init__(self, status_code, data=None, headers=None, text=""):
        self.status_code, self._data, self.headers, self.text = status_code, data or {}, headers or {}, text

    def json(self):
        return self._data


class FakeSession:
    """Resumable protocol: the first chunk PUT returns 308 with the confirmed range, the next one finishes."""

    def __init__(self, script):
        self.script, self.calls = list(script), []

    def _next(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs.get("headers", {})))
        return self.script.pop(0)

    def post(self, url, **kwargs):
        return self._next("POST", url, **kwargs)

    def put(self, url, **kwargs):
        return self._next("PUT", url, **kwargs)

    def get(self, url, **kwargs):
        return self._next("GET", url, **kwargs)

    def delete(self, url, **kwargs):
        return self._next("DELETE", url, **kwargs)


@override_settings(INTEGRATIONS_ENVIRONMENT="production")
class GoogleDriveTests(TestCase):
    def setUp(self):
        self.configuration = IntegrationConfiguration.objects.create(purpose="storage", provider="google_drive", channel="storage", display_name="Drive", environment="production", is_enabled=True, is_default=True,
                                                                     settings={"folder_id": "pasta-1"})
        self.configuration.set_secrets({"service_account_json": "{}"})
        self.configuration.save()
        self.provider = registry.create(self.configuration)
        self.file = Path(tempfile.mkdtemp()) / "copy.fmbk"
        self.file.write_bytes(b"a" * 300)

    def use(self, *responses):
        session = FakeSession(responses)
        self.provider.session_factory = lambda: session
        return session

    def test_resumable_upload_in_chunks(self):
        google_drive.CHUNK, original = 256, google_drive.CHUNK
        try:
            seen = []
            session = self.use(Response(200, headers={"Location": "https://upload/s1"}), Response(308, headers={"Range": "bytes=0-255"}),
                               Response(200, {"id": "f1", "name": "copy.fmbk", "size": "300", "md5Checksum": "abc"}))
            stored = self.provider.upload(self.file, name="copy.fmbk", on_session=seen.append)
        finally:
            google_drive.CHUNK = original
        self.assertEqual((stored.remote_id, stored.size, stored.checksum), ("f1", 300, "abc"))
        self.assertEqual(seen, ["https://upload/s1"])
        self.assertEqual(session.calls[1][2]["Content-Range"], "bytes 0-255/300")
        self.assertEqual(session.calls[2][2]["Content-Range"], "bytes 256-299/300")

    def test_resume_existing_session_from_confirmed_byte(self):
        session = self.use(Response(308, headers={"Range": "bytes=0-99"}), Response(200, {"id": "f2", "size": "300"}))
        stored = self.provider.upload(self.file, name="copy.fmbk", session_uri="https://upload/old")
        self.assertEqual(stored.remote_id, "f2")
        self.assertEqual(session.calls[1][2]["Content-Range"], "bytes 100-299/300")

    def test_expired_session_starts_again_and_errors_are_mapped(self):
        self.use(Response(404), Response(200, headers={"Location": "https://upload/new"}), Response(200, {"id": "f3", "size": "300"}))
        self.assertEqual(self.provider.upload(self.file, name="copy.fmbk", session_uri="https://upload/old").remote_id, "f3")
        self.use(Response(403, text='{"reason": "storageQuotaExceeded"}'))
        with self.assertRaises(DefinitiveFailure) as raised:
            self.provider.start_upload(name="x", size=1)
        self.assertEqual(raised.exception.reason, "quota_exceeded")
        self.use(Response(429, headers={"Retry-After": "7"}))
        with self.assertRaises(RateLimited):
            self.provider.stat("f3")

    def test_connection_quota_and_described_fields(self):
        self.use(Response(200, {"id": "pasta-1", "name": "Backups", "capabilities": {"canAddChildren": True}}))
        self.assertTrue(self.provider.test_connection().healthy)
        self.use(Response(200, {"storageQuota": {"limit": "1000", "usage": "10"}}))
        self.assertEqual(self.provider.quota(), {"limit": 1000, "usage": 10})
        fields = {item["key"]: item for item in google_drive.GoogleDriveProvider.describe()["fields"]}
        self.assertEqual(fields["service_account_json"]["kind"], "secret")
