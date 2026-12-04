"""Private account-security metadata, excluded from organization exports."""
import uuid

from django.conf import settings
from django.db import models


class AccountSecurity(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    secret = models.TextField(blank=True, default="")
    pending_secret = models.TextField(blank=True, default="")
    pending_until = models.DateTimeField(null=True)
    pending_session = models.UUIDField(null=True)
    last_step = models.BigIntegerField(default=-1)
    recovery_codes = models.JSONField(default=list)
    failed_attempts = models.PositiveSmallIntegerField(default=0)
    locked_until = models.DateTimeField(null=True)
    legacy_revoked_at = models.DateTimeField(null=True)


class AccountSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    version = models.PositiveBigIntegerField()
    device = models.CharField(max_length=24)
    browser = models.CharField(max_length=24)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True)

    class Meta:
        indexes = [models.Index(fields=["user", "revoked_at", "expires_at"])]


class AccountSecurityEvent(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    kind = models.CharField(max_length=32)
    device = models.CharField(max_length=24, blank=True)
    browser = models.CharField(max_length=24, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["user", "-created_at"])]
