"""External backups per organization (plan section 15, phase A).

The organization administrator turns backups on and picks frequency and time. The platform
owns the destination (an ``IntegrationConfiguration`` of purpose ``storage``), the credentials
and the retention. A run keeps independent states for generation, transfer and verification,
so only the failed step is repeated, linked to the same run.
"""
from django.conf import settings
from django.db import models

from common.models import BaseModel


class BackupPolicy(BaseModel):
    class Frequency(models.TextChoices):
        DAILY = "daily", "Diária"
        WEEKLY = "weekly", "Semanal"

    organization = models.OneToOneField("organizations.Organization", on_delete=models.CASCADE, related_name="backup_policy")
    enabled = models.BooleanField(default=False)
    frequency = models.CharField(max_length=10, choices=Frequency.choices, default=Frequency.DAILY)
    hour = models.PositiveSmallIntegerField(default=2, help_text="Hora local da organização (0–23).")
    weekday = models.PositiveSmallIntegerField(default=6, help_text="Dia da semana na frequência semanal (0 = segunda).")
    retention = models.PositiveSmallIntegerField(default=30, help_text="Cópias verificadas mantidas no destino (definido pela plataforma).")
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")

    class Meta(BaseModel.Meta):
        constraints = [models.CheckConstraint(condition=models.Q(hour__lte=23, weekday__lte=6), name="backup_policy_valid_time")]


class BackupRun(BaseModel):
    class Status(models.TextChoices):
        QUEUED = "queued", "Na fila"
        GENERATING = "generating", "Gerando"
        TRANSFERRING = "transferring", "Enviando"
        VERIFYING = "verifying", "Verificando"
        VERIFIED = "verified", "Verificada"
        FAILED = "failed", "Falhou"
        EXPIRED = "expired", "Removida pela retenção"

    class Stage(models.TextChoices):
        GENERATE = "generate", "Geração"
        TRANSFER = "transfer", "Transferência"
        VERIFY = "verify", "Verificação"

    class Trigger(models.TextChoices):
        SCHEDULED = "scheduled", "Agendada"
        MANUAL = "manual", "Manual"

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="backup_runs")
    trigger = models.CharField(max_length=10, choices=Trigger.choices, default=Trigger.SCHEDULED)
    scheduled_for = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.QUEUED)
    # Per stage: "pending" | "running" | "done" | "failed" (only the failed stage is repeated).
    stages = models.JSONField(default=dict, blank=True)
    attempts = models.JSONField(default=list, blank=True)
    error_stage = models.CharField(max_length=10, choices=Stage.choices, blank=True)
    error_code = models.CharField(max_length=60, blank=True)
    lease_token = models.UUIDField(null=True, blank=True)
    lease_until = models.DateTimeField(null=True, blank=True)
    # Encrypted package kept privately until verified (then removed from the server).
    local_name = models.CharField(max_length=300, blank=True)
    size = models.PositiveBigIntegerField(null=True, blank=True)
    sha256 = models.CharField(max_length=64, blank=True, help_text="SHA-256 do arquivo criptografado.")
    md5 = models.CharField(max_length=32, blank=True, help_text="MD5 do arquivo criptografado (conferência do Google Drive).")
    plaintext_sha256 = models.CharField(max_length=64, blank=True)
    key_version = models.CharField(max_length=20, blank=True)
    wrapped_key = models.TextField(blank=True, help_text="Chave de dados protegida pela chave da organização (nunca a chave em claro).")
    summary = models.JSONField(default=dict, blank=True)
    destination = models.ForeignKey("integrations.IntegrationConfiguration", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    destination_name = models.CharField(max_length=80, blank=True)
    upload_session = models.TextField(blank=True)
    remote_id = models.CharField(max_length=200, blank=True)
    remote_name = models.CharField(max_length=300, blank=True)
    generated_at = models.DateTimeField(null=True, blank=True)
    transferred_at = models.DateTimeField(null=True, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    expired_at = models.DateTimeField(null=True, blank=True)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["organization", "status", "-created_at"])]
        constraints = [
            # One open run per organization: the queue never piles up copies of the same organization.
            models.UniqueConstraint(fields=["organization"], condition=models.Q(status__in=["queued", "generating", "transferring", "verifying"]), name="one_open_backup_run"),
        ]
