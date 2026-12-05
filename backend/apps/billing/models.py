from common.models import BaseModel
from common.quotas import QuotaManager
from apps.integrations.models import Environment as IntegrationEnvironment, IntegrationConfiguration
import uuid

from django.db import models
from django.utils import timezone
from django.conf import settings


class Plan(BaseModel):
    """Commercial plan offered by the AgroManage SaaS."""

    code = models.SlugField(max_length=60, unique=True)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    monthly_price = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    yearly_price = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    trial_days = models.PositiveSmallIntegerField(default=0)
    max_users = models.PositiveIntegerField(null=True, blank=True)
    max_farms = models.PositiveIntegerField(null=True, blank=True)
    max_storage_mb = models.PositiveIntegerField(null=True, blank=True)
    max_reports_per_month = models.PositiveIntegerField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_public = models.BooleanField(default=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ("sort_order", "monthly_price", "name")

    def __str__(self):
        return self.name


class PlanSegment(BaseModel):
    """Public, composable product area offered in the plan builder."""

    class Accent(models.TextChoices):
        GREEN = "green", "Verde"
        WINE = "wine", "Vinho"

    code = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=120)
    subtitle = models.CharField(max_length=160)
    description = models.TextField()
    image_path = models.CharField(max_length=255, blank=True)
    icon = models.CharField(max_length=40, default="sprout")
    accent = models.CharField(max_length=12, choices=Accent.choices, default=Accent.GREEN)
    metric_label = models.CharField(max_length=80, blank=True)
    annual_discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=15)
    is_active = models.BooleanField(default=True)
    is_public = models.BooleanField(default=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ("sort_order", "name", "subtitle")

    def __str__(self):
        return f"{self.name} — {self.subtitle}"


class PlanTier(BaseModel):
    """Price band for a segment, based on the size of the customer's operation."""

    segment = models.ForeignKey(PlanSegment, on_delete=models.CASCADE, related_name="tiers")
    label = models.CharField(max_length=120)
    minimum_quantity = models.PositiveIntegerField(null=True, blank=True)
    maximum_quantity = models.PositiveIntegerField(null=True, blank=True)
    monthly_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    requires_quote = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ("sort_order", "minimum_quantity", "label")
        constraints = [
            models.UniqueConstraint(fields=("segment", "label"), name="unique_plan_segment_tier_label"),
        ]

    def __str__(self):
        return f"{self.segment}: {self.label}"


class SubscriptionQuote(BaseModel):
    """Server-calculated snapshot of a plan-builder selection."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Rascunho"
        CONVERTED = "converted", "Convertido"
        EXPIRED = "expired", "Expirado"

    class BillingCycle(models.TextChoices):
        MONTHLY = "monthly", "Mensal"
        YEARLY = "yearly", "Anual"

    public_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    billing_cycle = models.CharField(max_length=20, choices=BillingCycle.choices)
    currency = models.CharField(max_length=3, default="BRL")
    monthly_subtotal = models.DecimalField(max_digits=14, decimal_places=2)
    monthly_discount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    monthly_total = models.DecimalField(max_digits=14, decimal_places=2)
    billing_total = models.DecimalField(max_digits=14, decimal_places=2)
    requires_contact = models.BooleanField(default=False)
    expires_at = models.DateTimeField(db_index=True)

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)

    @property
    def is_expired(self):
        return self.expires_at <= timezone.now()


class SubscriptionQuoteItem(BaseModel):
    quote = models.ForeignKey(SubscriptionQuote, on_delete=models.CASCADE, related_name="items")
    tier = models.ForeignKey(PlanTier, on_delete=models.PROTECT, related_name="quote_items")
    segment_code = models.SlugField(max_length=80)
    segment_name = models.CharField(max_length=120)
    segment_subtitle = models.CharField(max_length=160)
    tier_label = models.CharField(max_length=120)
    monthly_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    final_monthly_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    requires_quote = models.BooleanField(default=False)

    class Meta(BaseModel.Meta):
        ordering = ("created_at",)


class SubscriptionItem(BaseModel):
    """A price snapshot for each segment currently contracted by an organization."""

    subscription = models.ForeignKey("Subscription", on_delete=models.CASCADE, related_name="items")
    tier = models.ForeignKey(PlanTier, on_delete=models.PROTECT, related_name="subscription_items")
    segment_code = models.SlugField(max_length=80)
    segment_name = models.CharField(max_length=120)
    segment_subtitle = models.CharField(max_length=160)
    tier_label = models.CharField(max_length=120)
    monthly_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    final_monthly_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    # Inactive: hidden and not charged, but tier and negotiated price stay for a quick reactivation.
    is_active = models.BooleanField(default=True)
    deactivated_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(fields=("subscription", "segment_code"), name="unique_subscription_segment"),
        ]


class PaymentGatewayManager(QuotaManager):
    def get_queryset(self):
        return super().get_queryset().filter(purpose="payments", organization__isnull=True)


class PaymentGatewayConfiguration(IntegrationConfiguration):
    """Platform payment gateways, stored in the shared integration table (purpose ``payments``)."""

    Environment = IntegrationEnvironment
    HealthStatus = IntegrationConfiguration.Health

    objects = PaymentGatewayManager()

    class Meta:
        proxy = True
        ordering = ("display_name",)
        verbose_name = "Gateway de pagamento"
        verbose_name_plural = "Gateways de pagamento"

    def save(self, *args, **kwargs):
        self.purpose = "payments"
        self.channel = self.channel or "payments"
        return super().save(*args, **kwargs)

    def set_credentials(self, credentials):
        self.set_secrets(credentials, keep_existing=False)

    def get_credentials(self):
        return self.get_secrets()

    @property
    def encrypted_credentials(self):
        return self.encrypted_secrets


class Feature(BaseModel):
    code = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ("name",)

    def __str__(self):
        return self.name


class PlanEntitlement(BaseModel):
    plan = models.ForeignKey(Plan, on_delete=models.CASCADE, related_name="entitlements")
    feature = models.ForeignKey(Feature, on_delete=models.CASCADE, related_name="plan_entitlements")
    is_enabled = models.BooleanField(default=True)
    limit_value = models.PositiveIntegerField(null=True, blank=True)
    config = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=("plan", "feature"), name="unique_plan_feature")
        ]


class PaymentMethod(models.TextChoices):
    PIX = "pix", "PIX"
    BOLETO = "boleto", "Boleto"
    CREDIT_CARD = "credit_card", "Cartão de crédito"


class Subscription(BaseModel):
    class Status(models.TextChoices):
        TRIALING = "trialing", "Em teste"
        ACTIVE = "active", "Ativa"
        PAST_DUE = "past_due", "Pagamento pendente"
        SUSPENDED = "suspended", "Suspensa"
        CANCELLED = "cancelled", "Cancelada"

    class BillingCycle(models.TextChoices):
        MONTHLY = "monthly", "Mensal"
        YEARLY = "yearly", "Anual"
        CUSTOM = "custom", "Personalizado"

    organization = models.OneToOneField(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="subscription",
    )
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name="subscriptions")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    billing_cycle = models.CharField(
        max_length=20,
        choices=BillingCycle.choices,
        default=BillingCycle.MONTHLY,
    )
    started_at = models.DateTimeField()
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    current_period_ends_at = models.DateTimeField(null=True, blank=True)
    cancel_at_period_end = models.BooleanField(default=False)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    custom_limits = models.JSONField(default=dict, blank=True)
    notes = models.TextField(blank=True)
    # Self-service signups choose their segments, see the price and accept the terms on the first
    # access (apps/billing/onboarding.py). Platform-created organizations never go through it.
    onboarding_required = models.BooleanField(default=False)
    onboarding_completed_at = models.DateTimeField(null=True, blank=True)
    # Method chosen by the customer for the plan invoices (each invoice can still be paid another way).
    preferred_payment_method = models.CharField(max_length=20, choices=PaymentMethod.choices, blank=True)
    # Gateway of this organization's next charges; empty uses the platform default (Asaas).
    payment_gateway = models.ForeignKey(
        "integrations.IntegrationConfiguration", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="subscriptions", limit_choices_to={"purpose": "payments"},
    )
    # E-mail reminder before the due date; configured only by the platform team.
    payment_reminder_enabled = models.BooleanField(default=True)
    payment_reminder_days = models.PositiveSmallIntegerField(default=3)
    # Optional "configure organization" step after the first access, shown only to its founder.
    setup_owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    setup_state = models.CharField(max_length=10, blank=True, choices=[("pending", "Pendente"), ("done", "Concluída"), ("later", "Adiada")])
    # First-operation checklist after the first access (organization-wide progress).
    checklist_state = models.CharField(max_length=10, blank=True, choices=[("postponed", "Adiado"), ("dismissed", "Dispensado")])
    checklist_completed_at = models.DateTimeField(null=True, blank=True)
    first_operation_at = models.DateTimeField(null=True, blank=True, help_text="Primeira produção de leite registrada (métrica de ativação).")

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)

    def __str__(self):
        return f"{self.organization} — {self.plan}"

    @property
    def onboarding_pending(self):
        return self.onboarding_required and self.onboarding_completed_at is None

    def trial_expired(self, moment=None):
        return self.status == self.Status.TRIALING and bool(self.trial_ends_at) and self.trial_ends_at <= (moment or timezone.now())


class SubscriptionTermsAcceptance(BaseModel):
    """Proof of the subscription terms accepted on the first access: who, when, which version and
    the exact composition and price shown at that moment."""

    subscription = models.ForeignKey(Subscription, on_delete=models.CASCADE, related_name="terms_acceptances")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="subscription_terms_acceptances")
    terms_version = models.CharField(max_length=20)
    accepted_at = models.DateTimeField()
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=500, blank=True)
    snapshot = models.JSONField(default=dict)

    class Meta(BaseModel.Meta):
        ordering = ("-accepted_at",)


class Invoice(BaseModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Rascunho"
        OPEN = "open", "Em aberto"
        PAID = "paid", "Paga"
        OVERDUE = "overdue", "Vencida"
        VOID = "void", "Cancelada"
        UNCOLLECTIBLE = "uncollectible", "Incobrável"

    number = models.CharField(max_length=50, unique=True, db_index=True)
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="billing_invoices"
    )
    subscription = models.ForeignKey(
        Subscription, on_delete=models.PROTECT, related_name="invoices"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    currency = models.CharField(max_length=3, default="BRL")
    subtotal = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    discount_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    amount_paid = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    issued_at = models.DateTimeField(null=True, blank=True)
    due_date = models.DateField()
    paid_at = models.DateTimeField(null=True, blank=True)
    external_id = models.CharField(max_length=120, blank=True, db_index=True)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("-due_date", "-created_at")

    @property
    def amount_due(self):
        return max(self.total - self.amount_paid, 0)

    def __str__(self):
        return self.number


class InvoiceItem(BaseModel):
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name="items")
    description = models.CharField(max_length=255)
    quantity = models.PositiveIntegerField(default=1)
    unit_amount = models.DecimalField(max_digits=14, decimal_places=2)
    total = models.DecimalField(max_digits=14, decimal_places=2)
    period_start = models.DateField(null=True, blank=True)
    period_end = models.DateField(null=True, blank=True)


class PendingSegmentAddition(BaseModel):
    """A quoted segment addition awaiting its own fully paid invoice."""

    class Status(models.TextChoices):
        PENDING = "pending", "Aguardando pagamento"
        APPLIED = "applied", "Aplicada"
        REVIEW = "review", "Requer análise"

    subscription = models.ForeignKey(Subscription, on_delete=models.PROTECT, related_name="pending_segment_additions")
    quote = models.OneToOneField(SubscriptionQuote, on_delete=models.PROTECT, related_name="pending_segment_addition")
    invoice = models.OneToOneField(Invoice, on_delete=models.PROTECT, related_name="pending_segment_addition")
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    segment_codes = models.JSONField(default=list)
    baseline = models.JSONField(default=dict)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    applied_at = models.DateTimeField(null=True, blank=True)


class Payment(BaseModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Pendente"
        SUCCEEDED = "succeeded", "Confirmado"
        FAILED = "failed", "Falhou"
        REFUNDED = "refunded", "Reembolsado"
        CANCELLED = "cancelled", "Cancelado"

    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="payments")
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="billing_payments"
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="BRL")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    payment_method = models.CharField(max_length=40, blank=True)
    provider = models.CharField(max_length=40, default="manual")
    external_id = models.CharField(max_length=120, blank=True, db_index=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    failure_code = models.CharField(max_length=80, blank=True)
    failure_message = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)


class PaymentAttempt(BaseModel):
    payment = models.ForeignKey(Payment, on_delete=models.CASCADE, related_name="attempts")
    attempted_at = models.DateTimeField(auto_now_add=True)
    succeeded = models.BooleanField(default=False)
    provider_response_code = models.CharField(max_length=80, blank=True)
    error_message = models.TextField(blank=True)
    response_data = models.JSONField(default=dict, blank=True)


class OrganizationStorageState(BaseModel):
    organization = models.OneToOneField("organizations.Organization", on_delete=models.CASCADE, related_name="storage_state")
    reconciled_at = models.DateTimeField(null=True, blank=True)
    unknown_files = models.PositiveIntegerField(default=0)
    missing_files = models.PositiveIntegerField(default=0)


class OrganizationStoredFile(BaseModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="stored_files")
    model_label = models.CharField(max_length=100)
    object_id = models.UUIDField()
    field_name = models.CharField(max_length=50)
    storage_name = models.CharField(max_length=1000)
    size_bytes = models.PositiveBigIntegerField(default=0)
    is_reserved = models.BooleanField(default=False)

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["model_label", "object_id", "field_name"], name="unique_quota_file_reference")]


class DiscountKind(models.TextChoices):
    PERCENTAGE = "percentage", "Percentual"
    FIXED_AMOUNT = "fixed_amount", "Valor em reais"
    FIXED_PRICE = "fixed_price", "Preço final fixo"
    EXEMPTION = "exemption", "Isenção total"


class Coupon(BaseModel):
    """Promotional code that creates a subscription discount when redeemed."""

    code = models.CharField(max_length=40, unique=True)
    description = models.CharField(max_length=255, blank=True)
    kind = models.CharField(max_length=20, choices=DiscountKind.choices)
    value = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    segment_code = models.SlugField(max_length=80, blank=True, help_text="Vazio: vale para a assinatura inteira.")
    duration_months = models.PositiveSmallIntegerField(null=True, blank=True, help_text="Vazio: sem prazo.")
    valid_from = models.DateTimeField(null=True, blank=True)
    valid_until = models.DateTimeField(null=True, blank=True)
    max_redemptions = models.PositiveIntegerField(null=True, blank=True)
    first_contract_only = models.BooleanField(default=False)
    cumulative = models.BooleanField(default=True, help_text="Falso: não se soma a outros descontos de cupom ou indicação.")
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ("-created_at",)

    def save(self, *args, **kwargs):
        self.code = self.code.strip().upper()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.code


class SubscriptionDiscount(BaseModel):
    """One discount applied to a subscription (whole subscription or a single segment)."""

    class Source(models.TextChoices):
        MANUAL = "manual", "Manual"
        COUPON = "coupon", "Cupom promocional"
        REFERRAL = "referral", "Indicação"
        CAMPAIGN = "campaign", "Campanha"

    subscription = models.ForeignKey(Subscription, on_delete=models.CASCADE, related_name="discounts")
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.MANUAL)
    kind = models.CharField(max_length=20, choices=DiscountKind.choices)
    value = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    segment_code = models.SlugField(max_length=80, blank=True, help_text="Vazio: vale para a assinatura inteira.")
    description = models.CharField(max_length=255)
    starts_at = models.DateTimeField(default=timezone.now)
    ends_at = models.DateTimeField(null=True, blank=True, help_text="Vazio: sem prazo.")
    cumulative = models.BooleanField(default=True)
    coupon = models.ForeignKey(Coupon, on_delete=models.PROTECT, null=True, blank=True, related_name="discounts")
    affiliate = models.ForeignKey("affiliates.AffiliateProfile", on_delete=models.PROTECT, null=True, blank=True, related_name="customer_discounts")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("created_at",)
        indexes = [models.Index(fields=("subscription", "revoked_at"))]

    def is_active_at(self, moment=None):
        moment = moment or timezone.now()
        return self.revoked_at is None and self.starts_at <= moment and (self.ends_at is None or self.ends_at > moment)

    def __str__(self):
        return f"{self.subscription} — {self.get_kind_display()} {self.value}"


class SegmentStatusEvent(BaseModel):
    """History of segments activated or removed by the organization or the platform (audit)."""

    class Action(models.TextChoices):
        ACTIVATED = "activated", "Ativado"
        DEACTIVATED = "deactivated", "Removido"

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="segment_events")
    segment_code = models.SlugField(max_length=80)
    action = models.CharField(max_length=20, choices=Action.choices)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="segment_events")
    occurred_at = models.DateTimeField(default=timezone.now)
    # Finance launches archived with the removal (hidden for good) and their totals by type.
    archived_transactions = models.PositiveIntegerField(default=0)
    archived_revenue = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    archived_expense = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    invoice_adjustment = models.CharField(max_length=40, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ("-occurred_at",)
        indexes = [models.Index(fields=["organization", "segment_code", "-occurred_at"], name="billing_segment_event_lookup")]


class SavedPaymentCard(BaseModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE)
    gateway = models.ForeignKey("integrations.IntegrationConfiguration", on_delete=models.PROTECT)
    customer_id = models.CharField(max_length=100, editable=False)
    last_four = models.CharField(max_length=4)
    brand = models.CharField(max_length=32, blank=True)
    encrypted_token = models.TextField(editable=False)
    token_fingerprint = models.CharField(max_length=64, editable=False)
    is_default = models.BooleanField(default=False)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=("organization", "gateway", "token_fingerprint"), name="unique_saved_card_token"),
            models.UniqueConstraint(fields=("organization", "gateway"), condition=models.Q(is_default=True), name="unique_default_saved_card"),
        ]
