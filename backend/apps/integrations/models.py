from django.conf import settings as django_settings
from django.db import models

from common.models import BaseModel

from .results import Status
from .secrets import decrypt_mapping, encrypt_mapping, mask


class Purpose(models.TextChoices):
    MESSAGING = "messaging", "Mensageria"
    EMAIL = "email", "E-mail"
    PAYMENTS = "payments", "Pagamentos"
    STORAGE = "storage", "Armazenamento e backup"
    AI = "ai", "Inteligência artificial"


class Environment(models.TextChoices):
    SANDBOX = "sandbox", "Homologação"
    PRODUCTION = "production", "Produção"


class IntegrationConfiguration(BaseModel):
    """One configured provider for a purpose and environment.

    Platform-wide by default (``organization`` empty). An organization row overrides the
    platform default for that organization, for pilots or per-customer assignment.
    """

    class Health(models.TextChoices):
        UNKNOWN = "unknown", "Não verificado"
        HEALTHY = "healthy", "Disponível"
        ERROR = "error", "Com erro"

    purpose = models.CharField(max_length=20, choices=Purpose.choices, db_index=True)
    provider = models.SlugField(max_length=50)
    channel = models.SlugField(max_length=30, blank=True, help_text="Canal atendido (mensageria), ex.: whatsapp, telegram, push.")
    display_name = models.CharField(max_length=100)
    environment = models.CharField(max_length=20, choices=Environment.choices, default=Environment.SANDBOX)
    organization = models.ForeignKey(
        "organizations.Organization", null=True, blank=True, on_delete=models.CASCADE, related_name="integration_configurations",
    )
    is_enabled = models.BooleanField(default=False)
    is_default = models.BooleanField(default=False)
    options = models.JSONField(default=dict, blank=True, help_text="Escolhas que definem os campos aplicáveis (ex.: modalidades).")
    settings = models.JSONField(default=dict, blank=True, help_text="Valores públicos da configuração.")
    encrypted_secrets = models.TextField(blank=True, editable=False)
    last_health_status = models.CharField(max_length=20, choices=Health.choices, default=Health.UNKNOWN)
    last_health_message = models.CharField(max_length=500, blank=True)
    last_health_check_at = models.DateTimeField(null=True, blank=True)
    updated_by = models.ForeignKey(django_settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    # Entered by the platform team for credentials that expire (APNs, certificates, tokens); reminder 30 days before.
    credentials_expire_at = models.DateField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("purpose", "display_name")
        constraints = [
            models.UniqueConstraint(
                fields=("purpose", "provider", "environment"), condition=models.Q(organization__isnull=True),
                name="unique_platform_integration",
            ),
            models.UniqueConstraint(
                fields=("purpose", "provider", "environment", "organization"), condition=models.Q(organization__isnull=False),
                name="unique_organization_integration",
            ),
            models.UniqueConstraint(
                fields=("purpose", "channel", "environment"),
                condition=models.Q(is_default=True, organization__isnull=True),
                name="unique_default_integration_per_channel",
            ),
        ]

    def __str__(self):
        return f"{self.display_name} ({self.get_environment_display()})"

    def set_secrets(self, values, *, keep_existing=True):
        current = self.get_secrets() if keep_existing else {}
        current.update({key: value for key, value in (values or {}).items() if str(value).strip()})
        self.encrypted_secrets = encrypt_mapping(current)

    def clear_secret(self, key):
        current = self.get_secrets()
        current.pop(key, None)
        self.encrypted_secrets = encrypt_mapping(current)

    def get_secrets(self):
        return decrypt_mapping(self.encrypted_secrets)

    def masked_secrets(self):
        return {key: mask(value) for key, value in self.get_secrets().items()}


class IntegrationOperation(BaseModel):
    """Every call to an external provider: send, charge, upload, test or webhook."""

    purpose = models.CharField(max_length=20, choices=Purpose.choices, db_index=True)
    provider = models.SlugField(max_length=50, db_index=True)
    channel = models.SlugField(max_length=30, blank=True)
    operation = models.SlugField(max_length=40)
    configuration = models.ForeignKey(IntegrationConfiguration, null=True, blank=True, on_delete=models.SET_NULL, related_name="operations")
    organization = models.ForeignKey("organizations.Organization", null=True, blank=True, on_delete=models.SET_NULL, related_name="integration_operations")
    idempotency_key = models.CharField(max_length=200, unique=True)
    source_type = models.CharField(max_length=60, blank=True, help_text="Origem interna, ex.: notifications.notificationdelivery.")
    source_id = models.CharField(max_length=64, blank=True)
    external_reference = models.CharField(max_length=200, blank=True, db_index=True)
    status = models.CharField(max_length=20, choices=Status.CHOICES, default=Status.PENDING, db_index=True)
    reason = models.CharField(max_length=60, blank=True, db_index=True)
    detail = models.CharField(max_length=500, blank=True, help_text="Mensagem sem segredos, contatos nem conteúdo.")
    attempts = models.PositiveSmallIntegerField(default=0)
    processing_until = models.DateTimeField(null=True, blank=True)
    retry_after = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    latency_ms = models.PositiveIntegerField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        indexes = [
            models.Index(fields=("purpose", "provider", "status", "created_at")),
            models.Index(fields=("source_type", "source_id")),
        ]


class IntegrationWebhookEvent(BaseModel):
    """Received provider events, deduplicated by the provider's own event identifier."""

    class State(models.TextChoices):
        RECEIVED = "received", "Recebido"
        PROCESSED = "processed", "Processado"
        IGNORED = "ignored", "Ignorado"
        FAILED = "failed", "Falhou"

    purpose = models.CharField(max_length=20, choices=Purpose.choices)
    provider = models.SlugField(max_length=50)
    event_id = models.CharField(max_length=200)
    event_type = models.CharField(max_length=80, blank=True)
    external_reference = models.CharField(max_length=200, blank=True, db_index=True)
    occurred_at = models.DateTimeField(null=True, blank=True)
    state = models.CharField(max_length=20, choices=State.choices, default=State.RECEIVED)
    detail = models.CharField(max_length=500, blank=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=("provider", "event_id"), name="unique_integration_webhook_event"),
        ]
