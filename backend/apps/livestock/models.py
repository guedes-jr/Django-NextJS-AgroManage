"""
Livestock domain models — species, breeds, animals, batches.
Generic model supports cattle, swine, poultry, sheep and more.
"""
from common.models import BaseModel
from django.conf import settings
from django.db import models

CATTLE_PURPOSES = [("unknown", "Não informado"), ("beef", "Corte"), ("dairy", "Leite"), ("dual", "Dupla finalidade")]


class RegistrationReceipt(models.Model):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    request_key = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    result = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "recorded_by", "request_key"],
                name="livestock_unique_registration_command",
            )
        ]


class CattlePasture(BaseModel):
    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="cattle_pastures")
    name = models.CharField(max_length=100)
    area_ha = models.DecimalField(max_digits=10, decimal_places=2)
    max_stocking_ua_ha = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)
    availability = models.CharField(max_length=12, choices=[("unknown", "Não informada"), ("available", "Liberado"), ("resting", "Em descanso"), ("blocked", "Interditado")], default="unknown")
    availability_reason = models.CharField(max_length=255, blank=True)

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["farm", "name"], name="unique_cattle_pasture_name")]


class CattleGrazing(BaseModel):
    pasture = models.ForeignKey(CattlePasture, on_delete=models.PROTECT, related_name="grazings")
    batch = models.ForeignKey("AnimalBatch", on_delete=models.PROTECT, related_name="grazings")
    entry_date = models.DateField()
    exit_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=["batch"], condition=models.Q(exit_date__isnull=True), name="unique_active_cattle_grazing"),
            models.CheckConstraint(condition=models.Q(exit_date__isnull=True) | models.Q(exit_date__gte=models.F("entry_date")), name="cattle_grazing_date_order"),
        ]


class CattleMilkRecord(BaseModel):
    class Session(models.TextChoices):
        MORNING = "morning", "Manhã"
        AFTERNOON = "afternoon", "Tarde"
        EVENING = "evening", "Noite"

    animal = models.ForeignKey("Animal", on_delete=models.PROTECT, related_name="milk_records")
    date = models.DateField()
    session = models.CharField(max_length=10, choices=Session.choices)
    liters = models.DecimalField(max_digits=9, decimal_places=2)
    discarded_liters = models.DecimalField(max_digits=9, decimal_places=2, default=0)
    discard_reason = models.CharField(max_length=200, blank=True)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-date", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["animal", "date", "session"], name="unique_cattle_milking_session"),
            models.CheckConstraint(condition=models.Q(liters__gt=0) & models.Q(discarded_liters__gte=0) & models.Q(discarded_liters__lte=models.F("liters")), name="valid_cattle_milk_volume"),
        ]


class CattleMilkDailyTotal(BaseModel):
    """Daily aggregate entry, mutually exclusive with individual milkings per farm/day."""
    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT, related_name="milk_daily_totals")
    date = models.DateField()
    period_start = models.DateField(null=True, blank=True)
    liters = models.DecimalField(max_digits=11, decimal_places=2)
    discarded_liters = models.DecimalField(max_digits=11, decimal_places=2, default=0)
    discard_reason = models.CharField(max_length=200, blank=True)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-date", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["farm", "date"], name="unique_cattle_daily_milk_total"),
            models.CheckConstraint(condition=models.Q(liters__gt=0) & models.Q(discarded_liters__gte=0) & models.Q(discarded_liters__lte=models.F("liters")), name="valid_daily_milk_total_volume"),
            models.CheckConstraint(condition=models.Q(period_start__isnull=True) | models.Q(period_start__lte=models.F("date")), name="valid_dairy_milk_period"),
        ]


class CattleAnimalProfile(BaseModel):
    """Cattle-specific states, independent of the shared reproduction workflow."""

    animal = models.OneToOneField("Animal", on_delete=models.CASCADE, related_name="cattle_profile")
    name = models.CharField(max_length=100, blank=True, default="")
    coat_color = models.CharField(max_length=80, blank=True, default="")
    birth_weight_kg = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    genealogical_registration = models.CharField(max_length=80, blank=True, default="")
    dairy_aptitude = models.BooleanField(default=False)
    beef_aptitude = models.BooleanField(default=False)
    embryo_role = models.CharField(max_length=12, blank=True, default="", choices=[("", "Não informado"), ("donor", "Doadora"), ("recipient", "Receptora")])
    historical_birth_count = models.PositiveSmallIntegerField(default=0)
    historical_last_birth_date = models.DateField(null=True, blank=True)
    is_lactating = models.BooleanField(default=False)
    is_castrated = models.BooleanField(default=False)
    weaning_date = models.DateField(null=True, blank=True)
    management_group = models.CharField(max_length=100, blank=True)
    # "De onde veio?" of the registration: a purchased animal with a paid value opens a
    # payable titled PURCHASE-ANIMAL-<animal id> (apps/livestock/animal_purchase.py).
    origin = models.CharField(max_length=10, blank=True, default="", choices=[("", "Não informado"), ("born", "Nascido na fazenda"), ("purchased", "Comprado")])
    purchase_value = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    supplier = models.CharField(max_length=200, blank=True, default="")


class DairyWorksheetState(BaseModel):
    """Supplement to existing milk records; never a second source of milk volumes."""

    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT)
    animal = models.ForeignKey("Animal", on_delete=models.PROTECT, related_name="dairy_worksheets", null=True, blank=True)
    total = models.OneToOneField("CattleMilkDailyTotal", on_delete=models.CASCADE, related_name="worksheet", null=True, blank=True)
    date = models.DateField()
    oxytocin_ml = models.DecimalField(max_digits=9, decimal_places=2, default=0)
    # Private stock allocation snapshots support audited replacement/cancellation.
    feed_allocations = models.JSONField(default=list)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=["animal", "date"], name="unique_dairy_animal_day"),
            models.CheckConstraint(condition=(models.Q(animal__isnull=False, total__isnull=True) | models.Q(animal__isnull=True, total__isnull=False)), name="dairy_worksheet_single_target"),
            models.CheckConstraint(condition=models.Q(oxytocin_ml__gte=0), name="valid_dairy_oxytocin_usage"),
        ]


class DairyWorksheetCommand(BaseModel):
    """Durable receipt and before/after audit for one atomic worksheet submission."""

    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    request_key = models.UUIDField()
    fingerprint = models.CharField(max_length=64)
    before = models.JSONField(default=list)
    effects = models.JSONField(default=list)
    receipt = models.JSONField(default=dict)

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["farm", "request_key"], name="unique_dairy_worksheet_command")]


class CattleManagement(BaseModel):
    class Kind(models.TextChoices):
        WEIGHING = "weighing", "Pesagem"
        SANITARY = "sanitary", "Sanitário"
        CASTRATION = "castration", "Castração"

    class Status(models.TextChoices):
        DRAFT = "draft", "Rascunho"
        CONFIRMED = "confirmed", "Confirmado"
        CANCELLED = "cancelled", "Cancelado"

    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT, related_name="cattle_managements")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    date = models.DateField()
    description = models.CharField(max_length=200)
    responsible = models.CharField(max_length=100, blank=True)
    treatment_type = models.CharField(max_length=20, default="other")
    inventory_lot = models.ForeignKey("inventory.LoteEstoque", on_delete=models.PROTECT, null=True, blank=True, related_name="cattle_managements")
    inventory_quantity_per_animal = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    inventory_movement = models.OneToOneField("inventory.MovimentacaoEstoque", on_delete=models.PROTECT, null=True, blank=True, related_name="cattle_management")
    inventory_cost_snapshot = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    cost_per_animal = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    next_procedure_date = models.DateField(null=True, blank=True)
    milk_withdrawal_until = models.DateField(null=True, blank=True)
    meat_withdrawal_until = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_cattle_managements")
    confirmed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="confirmed_cattle_managements")
    confirmed_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.CharField(max_length=300, blank=True)
    follow_up_status = models.CharField(max_length=12, choices=[("pending", "Pendente"), ("done", "Executado"), ("cancelled", "Cancelado")], default="pending")
    follow_up_execution = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="resolved_follow_ups")
    follow_up_note = models.CharField(max_length=500, blank=True)
    follow_up_resolved_at = models.DateTimeField(null=True, blank=True)
    follow_up_resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="resolved_cattle_follow_ups")


    class Meta(BaseModel.Meta):
        ordering = ["-date", "-created_at"]


class CattleManagementEntry(BaseModel):
    management = models.ForeignKey(CattleManagement, on_delete=models.CASCADE, related_name="entries")
    animal = models.ForeignKey("Animal", on_delete=models.PROTECT, related_name="cattle_management_entries")
    weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["management", "animal"], name="unique_cattle_management_animal")]


class Species(BaseModel):
    """Animal species (e.g. Bovino, Suíno, Aves, Ovino)."""

    name = models.CharField(max_length=100, unique=True)
    code = models.CharField(max_length=20, unique=True)
    description = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Species"
        verbose_name_plural = "Species"

    def __str__(self) -> str:
        return self.name


class Breed(BaseModel):
    """Breed within a species (e.g. Nelore, Landrace, Cobb)."""

    species = models.ForeignKey(Species, on_delete=models.CASCADE, related_name="breeds")
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Breed"
        verbose_name_plural = "Breeds"
        unique_together = [["species", "name"]]

    def __str__(self) -> str:
        return f"{self.species.name} — {self.name}"


class AnimalBatch(BaseModel):
    """
    A batch / lot of animals of the same species managed collectively.
    Used for poultry, swine lots, and cattle groups.
    """

    class Origin(models.TextChoices):
        PURCHASED = "purchased", "Comprado"
        BORN = "born", "Nascido"
        DONATED = "donated", "Doado"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        SOLD = "sold", "Sold"
        FINISHED = "finished", "Finished"
        DEAD = "dead", "Dead"

    class Category(models.TextChoices):
        BEZERRO = "Bezerro", "Bezerro"
        GARROTE = "Garrote", "Garrote"
        NOVILHA = "Novilha", "Novilha"
        TOURO = "Touro", "Touro"
        MATRIZ = "Matriz", "Matriz"
        MARRA = "Marrã", "Marrã"
        VACA = "Vaca", "Vaca"
        LEITAO = "Leitão", "Leitão"
        TERMINACAO = "Terminação", "Terminação"
        CACHACO = "Cachaço", "Cachaço"
        REPRODUTOR = "Reprodutor", "Reprodutor"
        AGUARDANDO_COBERTURA = "Aguardando Cobertura", "Aguardando Cobertura"
        PINTO = "Pinto", "Pinto"
        FRANGO_CORTE = "Frango de Corte", "Frango de Corte"
        POEDEIRA = "Poedeira", "Poedeira"

    class Phase(models.TextChoices):
        CRECHE = "creche", "Creche"
        CRESCIMENTO = "crescimento", "Crescimento"
        ENGORDA = "engorda", "Engorda"
        GESTACAO_MATERNIDADE = "gestacao_maternidade", "Gestação/Maternidade"
        REPRODUCAO = "reproducao", "Reprodução"
        AGUARDANDO_COBERTURA = "aguardando_cobertura", "Aguardando Cobertura"
        OUTRO = "outro", "Outro"

    phase = models.CharField(max_length=30, choices=Phase.choices, null=True, blank=True, help_text="Fase produtiva do lote (creche, crescimento, engorda, etc.)")

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="animal_batches")
    sector = models.ForeignKey(
        "farms.Sector", on_delete=models.SET_NULL, null=True, blank=True, related_name="animal_batches"
    )
    species = models.ForeignKey(Species, on_delete=models.PROTECT, related_name="batches")
    breed = models.ForeignKey(Breed, on_delete=models.SET_NULL, null=True, blank=True)
    batch_code = models.CharField(max_length=50)
    cattle_purpose = models.CharField(max_length=10, choices=CATTLE_PURPOSES, default="unknown")
    quantity = models.PositiveIntegerField(default=0)
    birth_date = models.DateField(null=True, blank=True)
    entry_date = models.DateField()
    exit_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    origin = models.CharField(max_length=20, choices=Origin.choices, default=Origin.PURCHASED)
    purchase_value = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    sale_value = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    gender = models.CharField(max_length=20, null=True, blank=True)
    category = models.CharField(max_length=50, choices=Category.choices, null=True, blank=True)
    name = models.CharField(max_length=100, null=True, blank=True)
    mother = models.ForeignKey('Animal', on_delete=models.SET_NULL, null=True, blank=True, related_name="offspring_batches")
    avg_weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)
    source_batches = models.ManyToManyField('self', blank=True, symmetrical=False, related_name='merged_into')

    class Meta(BaseModel.Meta):
        verbose_name = "Animal Batch"
        verbose_name_plural = "Animal Batches"
        unique_together = [["farm", "batch_code"]]
        # Segment scope (common/operator_access.segment_rows_q) filters by farm, species and purpose.
        indexes = [models.Index(fields=["farm", "species", "cattle_purpose"], name="livestock_batch_segment")]

    def __str__(self) -> str:
        return f"{self.batch_code} ({self.species}) @ {self.farm}"


class BatchPhaseHistory(BaseModel):
    batch = models.ForeignKey(AnimalBatch, on_delete=models.CASCADE, related_name='phase_histories')
    phase = models.CharField(max_length=50)
    quantity = models.PositiveIntegerField()
    avg_weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    entry_date = models.DateField()
    exit_date = models.DateField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Batch Phase History"
        verbose_name_plural = "Batch Phase Histories"
        ordering = ['entry_date']

    def __str__(self):
        return f"{self.batch.batch_code} - {self.phase}"


class Animal(BaseModel):
    """
    Individual animal tracking (mainly for Swine and Cattle reproductive phases).
    """

    class Gender(models.TextChoices):
        MALE = "M", "Macho"
        FEMALE = "F", "Fêmea"

    class ReproductiveStatus(models.TextChoices):
        VAZIA = "vazia", "Vazia"
        EM_PREPARO = "em_preparo", "Em Preparo"
        PRONTA = "pronta", "Pronta para Serviço"
        COBERTA = "coberta", "Coberta (Aguardando DG)"
        GESTANTE = "gestante", "Gestante"
        LACTANTE = "lactante", "Lactante"
        DESCANSO = "descanso", "Em Descanso"
        ATIVA = "ativa", "Ativa (Macho)"
        AGUARDANDO_COBERTURA = "aguardando_cobertura", "Aguardando Cobertura"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="animals")
    species = models.ForeignKey(Species, on_delete=models.PROTECT, related_name="animals")
    breed = models.ForeignKey(Breed, on_delete=models.SET_NULL, null=True, blank=True)
    batch = models.ForeignKey(AnimalBatch, on_delete=models.SET_NULL, null=True, blank=True, help_text="Lote de origem, se houver")
    
    cattle_purpose = models.CharField(max_length=10, choices=CATTLE_PURPOSES, default="unknown")
    identifier = models.CharField(max_length=50, help_text="Brinco, tatuagem ou nome")
    birth_date = models.DateField(null=True, blank=True)
    entry_date = models.DateField(null=True, blank=True)
    
    gender = models.CharField(max_length=1, choices=Gender.choices, default=Gender.FEMALE)
    category = models.CharField(max_length=50, choices=AnimalBatch.Category.choices, null=True, blank=True)
    status = models.CharField(max_length=20, choices=AnimalBatch.Status.choices, default=AnimalBatch.Status.ACTIVE)
    reproductive_status = models.CharField(max_length=20, choices=ReproductiveStatus.choices, default=ReproductiveStatus.EM_PREPARO)
    
    initial_weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    current_weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)

    # Controle reprodutivo
    birth_count = models.PositiveIntegerField(default=0, help_text="Nº total de partos da fêmea")
    previous_phase = models.CharField(
        max_length=30, blank=True,
        help_text="Status reprodutivo anterior (para retorno após DG negativo)"
    )

    # Filiação (opcional)
    sire_ref = models.ForeignKey(
        'self', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='offspring_as_sire', verbose_name='Pai (Reprodutor)',
        help_text='Reprodutor pai, se cadastrado no sistema'
    )
    dam_ref = models.ForeignKey(
        'self', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='offspring_as_dam', verbose_name='Mãe',
        help_text='Mãe, se cadastrada no sistema'
    )
    sire_name = models.CharField(
        max_length=100, blank=True,
        help_text='Nome/registro do pai se não cadastrado no sistema'
    )
    dam_name = models.CharField(
        max_length=100, blank=True,
        help_text='Nome/registro da mãe se não cadastrada no sistema'
    )
    # Free-form metadata: origin of the record (e.g. {"source": "veterinary", ...}) and data
    # received from API integrations. Do not store business rules that need queries here.
    data = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Animal"
        verbose_name_plural = "Animals"
        unique_together = [["farm", "identifier"]]
        # Segment scope (common/operator_access.segment_rows_q) filters by farm, species and purpose.
        indexes = [models.Index(fields=["farm", "species", "cattle_purpose"], name="livestock_animal_segment")]

    def __str__(self) -> str:
        return f"{self.identifier} ({self.species})"


class Mating(BaseModel):
    """
    Cobertura ou Inseminação Artificial.
    """
    
    class MatingType(models.TextChoices):
        NATURAL = "natural", "Monta Natural"
        AI = "ai", "Inseminação Artificial"
        IATF = "iatf", "IATF"

    class Status(models.TextChoices):
        PENDING_DG = "pending_dg", "Aguardando Diagnóstico"
        CONFIRMED = "confirmed", "Prenhez Confirmada"
        FAILED = "failed", "Falha/Vazia"

    female = models.ForeignKey(Animal, on_delete=models.CASCADE, related_name="matings_as_female")
    sire = models.ForeignKey(Animal, on_delete=models.SET_NULL, null=True, blank=True, related_name="matings_as_sire", help_text="Touro ou cachaço")
    sire_info = models.CharField(max_length=100, blank=True, help_text="Informação do sêmen se não for animal cadastrado")
    
    mating_date = models.DateField()
    mating_type = models.CharField(max_length=20, choices=MatingType.choices, default=MatingType.AI)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING_DG)
    
    expected_birth_date = models.DateField(null=True, blank=True)
    expected_diagnosis_date = models.DateField(null=True, blank=True)
    reproductive_vaccine_item = models.ForeignKey(
        "inventory.ItemEstoque",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="scheduled_mating_reproductive_vaccinations",
    )
    reproductive_vaccine_days = models.PositiveSmallIntegerField(null=True, blank=True)
    reproductive_vaccine_due_date = models.DateField(null=True, blank=True)
    reproductive_vaccine_notification_sent = models.BooleanField(default=False)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Mating"
        verbose_name_plural = "Matings"

    def __str__(self) -> str:
        return f"Mating {self.female.identifier} on {self.mating_date}"


class Pregnancy(BaseModel):
    """
    Gestação confirmada.
    """
    
    class Status(models.TextChoices):
        ONGOING = "ongoing", "Em andamento"
        COMPLETED = "completed", "Concluída (Parto)"
        LOST = "lost", "Perda/Aborto"

    mating = models.OneToOneField(Mating, on_delete=models.CASCADE, related_name="pregnancy")
    female = models.ForeignKey(Animal, on_delete=models.CASCADE, related_name="pregnancies")
    
    start_date = models.DateField()
    expected_birth_date = models.DateField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ONGOING)
    
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Pregnancy"
        verbose_name_plural = "Pregnancies"

    def __str__(self) -> str:
        return f"Pregnancy of {self.female.identifier}"


class Birth(BaseModel):
    """
    Registro de Parto.
    """
    
    pregnancy = models.OneToOneField(Pregnancy, on_delete=models.CASCADE, related_name="birth")
    female = models.ForeignKey(Animal, on_delete=models.CASCADE, related_name="births")
    
    birth_date = models.DateField()
    birth_time_start = models.TimeField(null=True, blank=True, help_text="Horário de início do parto")
    birth_time_end = models.TimeField(null=True, blank=True, help_text="Horário de término do parto")
    birth_order = models.PositiveIntegerField(default=1, help_text="Número/ordem do parto (1ª cria, 2ª cria...)")
    live_born = models.PositiveIntegerField(default=0)
    stillborn = models.PositiveIntegerField(default=0)
    mummified = models.PositiveIntegerField(default=0)
    mortality = models.PositiveIntegerField(default=0, help_text="Mortalidade pós-parto (registrada durante maternidade)")
    avg_weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True, help_text="Peso médio dos leitões ao nascimento")
    expected_weaning_days = models.PositiveSmallIntegerField(
        default=21,
        help_text="Quantidade de dias após o parto prevista para o desmame",
    )
    reproductive_vaccine_item = models.ForeignKey(
        "inventory.ItemEstoque",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="scheduled_reproductive_vaccinations",
    )
    reproductive_vaccine_days = models.PositiveSmallIntegerField(null=True, blank=True)
    reproductive_vaccine_due_date = models.DateField(null=True, blank=True)
    reproductive_vaccine_notification_sent = models.BooleanField(default=False)
    
    notes = models.TextField(blank=True)
    batch = models.ForeignKey("AnimalBatch", on_delete=models.SET_NULL, null=True, blank=True, related_name="birth_records")

    class Meta(BaseModel.Meta):
        verbose_name = "Birth"
        verbose_name_plural = "Births"

    @property
    def total_born(self) -> int:
        return self.live_born + self.stillborn + self.mummified

    def __str__(self) -> str:
        return f"Birth by {self.female.identifier} on {self.birth_date}"

    def save(self, *args, **kwargs):
        is_new = self._state.adding
        
        # Calcular ordem do parto antes de salvar
        if is_new:
            self.birth_order = self.female.birth_count + 1
        
        super().save(*args, **kwargs)
        
        if is_new:
            # A gestação deixa de estar ativa assim que seu parto é registrado.
            # Isso mantém as fases Gestação e Maternidade mutuamente exclusivas.
            Pregnancy.objects.filter(
                pk=self.pregnancy_id,
                status=Pregnancy.Status.ONGOING,
            ).update(status=Pregnancy.Status.COMPLETED)

            female = self.female
            update_fields = []

            # Promover categoria na primeira cria
            if female.category == "Marrã":
                female.category = "Matriz"
                update_fields.append('category')
            elif female.category == "Novilha":
                female.category = "Vaca"
                update_fields.append('category')

            # Incrementar contador de partos
            female.birth_count = female.birth_count + 1
            update_fields.append('birth_count')

            # Mover status reprodutivo para Lactante
            female.reproductive_status = Animal.ReproductiveStatus.LACTANTE
            update_fields.append('reproductive_status')

            if update_fields:
                female.save(update_fields=update_fields)


class Litter(BaseModel):
    """
    Leitegada vinculada a um parto, antes de virar lote na creche.
    """
    
    birth = models.OneToOneField(Birth, on_delete=models.CASCADE, related_name="litter")
    weaning_date = models.DateField(null=True, blank=True)
    weaned_quantity = models.PositiveIntegerField(default=0, help_text="Quantidade desmamada viva")
    avg_weaning_weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    next_mating_notice_days = models.PositiveSmallIntegerField(null=True, blank=True)
    next_mating_notice_date = models.DateField(null=True, blank=True)
    next_mating_notification_sent = models.BooleanField(default=False)
    
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Litter"
        verbose_name_plural = "Litters"

    def __str__(self) -> str:
        return f"Litter from birth {self.birth.id}"


class Incubation(BaseModel):
    """
    Registro de incubação de ovos (Aves).
    """
    
    class Status(models.TextChoices):
        INCUBATING = "incubating", "Incubando"
        HATCHED = "hatched", "Eclodido"
        FAILED = "failed", "Falha"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="incubations")
    batch = models.ForeignKey(AnimalBatch, on_delete=models.CASCADE, related_name="incubations", help_text="Lote de matrizes de origem")
    
    start_date = models.DateField()
    expected_hatch_date = models.DateField()
    eggs_incubated = models.PositiveIntegerField(default=0)
    eggs_hatched = models.PositiveIntegerField(default=0)
    
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.INCUBATING)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Incubation"
        verbose_name_plural = "Incubations"

    def __str__(self) -> str:
        return f"Incubation from batch {self.batch.batch_code} on {self.start_date}"


class VaccinationRecord(BaseModel):
    """
    Registro de aplicação de vacina em animal ou lote.
    """

    class DoseType(models.TextChoices):
        UNICA = "unica", "Dose Única"
        PRIMEIRA = "primeira", "1ª Dose"
        SEGUNDA = "segunda", "2ª Dose"
        TERCEIRA = "terceira", "3ª Dose"
        REFORCO = "reforco", "Reforço"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="vaccinations")
    species = models.ForeignKey(Species, on_delete=models.PROTECT, related_name="vaccinations")
    animal = models.ForeignKey("Animal", on_delete=models.SET_NULL, null=True, blank=True, related_name="vaccinations")
    batch = models.ForeignKey("AnimalBatch", on_delete=models.SET_NULL, null=True, blank=True, related_name="vaccinations")

    vaccine_name = models.CharField(max_length=100)
    vaccine_item = models.ForeignKey(
        "inventory.ItemEstoque",
        on_delete=models.PROTECT,
        null=True, blank=True,
        related_name="vacinacoes",
        help_text="Item do estoque (vacina) vinculado"
    )
    application_date = models.DateField()
    next_dose_date = models.DateField(null=True, blank=True)
    dose_type = models.CharField(max_length=20, choices=DoseType.choices, default=DoseType.UNICA)
    dosage_ml = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    batch_number = models.CharField(max_length=50, blank=True, help_text="Número do lote da vacina")
    applicator = models.CharField(max_length=100, blank=True, help_text="Responsável pela aplicação")
    notes = models.TextField(blank=True)
    inventory_cost_snapshot = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Custo real descontado do estoque no momento da vacinação (snapshot)"
    )

    class Meta(BaseModel.Meta):
        verbose_name = "Vaccination Record"
        verbose_name_plural = "Vaccination Records"
        ordering = ["-application_date"]

    def __str__(self) -> str:
        target = self.animal.identifier if self.animal else self.batch.batch_code if self.batch else "—"
        return f"{self.vaccine_name} → {target} em {self.application_date}"


class WeightRecord(BaseModel):
    """
    Registro de pesagem de animal ou lote.
    """
    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="weights")
    species = models.ForeignKey(Species, on_delete=models.PROTECT, related_name="weights")
    animal = models.ForeignKey("Animal", on_delete=models.SET_NULL, null=True, blank=True, related_name="weights")
    batch = models.ForeignKey("AnimalBatch", on_delete=models.SET_NULL, null=True, blank=True, related_name="weights")

    weight_kg = models.DecimalField(max_digits=10, decimal_places=3)
    weighing_date = models.DateField()
    notes = models.TextField(blank=True)
    # Mobile idempotency key: a retried or offline-queued send returns the record already created.
    request_key = models.UUIDField(null=True, blank=True, unique=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Weight Record"
        verbose_name_plural = "Weight Records"
        ordering = ["-weighing_date"]

    def __str__(self) -> str:
        target = self.animal.identifier if self.animal else self.batch.batch_code if self.batch else "—"
        return f"{self.weight_kg}kg ← {target} em {self.weighing_date}"

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        # Update current weight on animal or batch
        if self.animal:
            self.animal.current_weight_kg = self.weight_kg
            self.animal.save(update_fields=['current_weight_kg'])
        if self.batch:
            self.batch.avg_weight_kg = self.weight_kg
            self.batch.save(update_fields=['avg_weight_kg'])


class HealthRecord(BaseModel):
    """
    Registro clínico do animal (além de vacinas).
    """
    class TreatmentType(models.TextChoices):
        MEDICACAO = "medication", "Medicação"
        EXAME = "exam", "Exame"
        CIRURGIA = "surgery", "Cirurgia"
        OUTRO = "other", "Outro"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="health_records")
    animal = models.ForeignKey(Animal, on_delete=models.CASCADE, related_name="health_records")
    
    cattle_management = models.ForeignKey("CattleManagement", null=True, blank=True, on_delete=models.PROTECT, related_name="health_records")
    treatment_type = models.CharField(max_length=20, choices=TreatmentType.choices, default=TreatmentType.MEDICACAO)
    description = models.TextField()
    application_date = models.DateField()
    veterinary = models.CharField(max_length=100, blank=True)
    cost = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Health Record"
        verbose_name_plural = "Health Records"
        ordering = ["-application_date"]

    def __str__(self) -> str:
        return f"{self.treatment_type} - {self.animal.identifier} em {self.application_date}"


class FeedingRecord(BaseModel):
    """
    Registro de consumo ou troca de dieta.
    """
    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="feeding_records")
    animal = models.ForeignKey(Animal, on_delete=models.SET_NULL, null=True, blank=True, related_name="feeding_records")
    batch = models.ForeignKey(AnimalBatch, on_delete=models.SET_NULL, null=True, blank=True, related_name="feeding_records")
    
    feed_type = models.CharField(max_length=100)
    quantity_kg = models.DecimalField(max_digits=10, decimal_places=3)
    date = models.DateField()
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Feeding Record"
        verbose_name_plural = "Feeding Records"
        ordering = ["-date"]

    def __str__(self) -> str:
        target = self.animal.identifier if self.animal else self.batch.batch_code if self.batch else "—"
        return f"{self.feed_type} ({self.quantity_kg}kg) para {target} em {self.date}"


class ClinicalRecord(BaseModel):
    """Registro Clínico do Animal"""
    
    RECORD_TYPES = [
        ('consultation', 'Consulta'),
        ('diagnosis', 'Diagnóstico'),
        ('treatment', 'Tratamento'),
        ('follow_up', 'Acompanhamento'),
        ('recovery', 'Recuperação'),
    ]
    
    SEVERITY_CHOICES = [
        ('mild', 'Leve'),
        ('moderate', 'Moderado'),
        ('severe', 'Grave'),
        ('critical', 'Crítico'),
    ]
    
    IMPROVEMENT_STATUS = [
        ('no_improvement', 'Sem melhora'),
        ('stable', 'Estável'),
        ('improving', 'Melhorando'),
        ('recovered', 'Curado'),
    ]
    
    OUTCOME_CHOICES = [
        ('cured', 'Curado'),
        ('death', 'Morte'),
        ('chronic', 'Crônico'),
        ('unknown', 'Desconhecido'),
        ('pending', 'Pendente'),
    ]
    
    # Identificação
    farm = models.ForeignKey(
        'farms.Farm',
        on_delete=models.CASCADE,
        related_name='clinical_records'
    )
    animal = models.ForeignKey(
        Animal,
        on_delete=models.CASCADE,
        related_name='clinical_records'
    )
    batch = models.ForeignKey(
        AnimalBatch,
        on_delete=models.SET_NULL,
        null=True,
        blank=True
    )
    
    # Tipo e Data
    record_type = models.CharField(
        max_length=20,
        choices=RECORD_TYPES,
        default='consultation'
    )
    record_date = models.DateField()
    record_time = models.TimeField(null=True, blank=True)
    
    # Sintomas Observados
    symptoms_observed = models.JSONField(default=list)
    clinical_notes = models.TextField()
    body_temperature = models.DecimalField(
        max_digits=4,
        decimal_places=1,
        null=True,
        blank=True
    )
    
    # Diagnóstico
    severity = models.CharField(
        max_length=20,
        choices=SEVERITY_CHOICES,
        default='moderate'
    )
    
    # Prescrição
    prescribed_medications = models.JSONField(
        default=list,
        help_text='Lista de medicamentos prescritos'
    )
    
    # Evolução
    followup_date = models.DateField(null=True, blank=True)
    improvement_status = models.CharField(
        max_length=20,
        choices=IMPROVEMENT_STATUS,
        null=True,
        blank=True
    )
    
    # Resultado
    outcome = models.CharField(
        max_length=20,
        choices=OUTCOME_CHOICES,
        default='pending'
    )
    outcome_date = models.DateField(null=True, blank=True)
    
    # Custo
    treatment_cost = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True
    )
    
    # Veterinário
    veterinarian = models.CharField(max_length=100, blank=True)
    
    # Notas
    notes = models.TextField(blank=True)
    is_critical = models.BooleanField(default=False)
    
    class Meta:
        ordering = ['-record_date', '-record_time']
        indexes = [
            models.Index(fields=['farm', '-record_date']),
            models.Index(fields=['animal', '-record_date']),
        ]
        verbose_name = "Clinical Record"
        verbose_name_plural = "Clinical Records"
    
    def __str__(self):
        return f"{self.animal.identifier} - {self.record_date}"


class HistoricoEvento(BaseModel):
    """
    Registro de histórico operacional genérico (Descartes, Mortalidade, Perdas, Transferências).
    """
    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="historicos_operacionais")
    tipo_evento = models.CharField(max_length=50)
    descricao = models.TextField()
    data_evento = models.DateField()
    matriz = models.ForeignKey(Animal, null=True, blank=True, on_delete=models.CASCADE, related_name="historicos")
    lote = models.ForeignKey(AnimalBatch, null=True, blank=True, on_delete=models.CASCADE, related_name="historicos")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Histórico de Evento"
        verbose_name_plural = "Históricos de Eventos"
        ordering = ["-data_evento"]

    def __str__(self):
        target = self.matriz.identifier if self.matriz else self.lote.batch_code if self.lote else "Geral"
        return f"{self.tipo_evento} - {target} em {self.data_evento}"


class HeatRecord(BaseModel):
    """
    Registro de cio de uma Marrã ou Matriz.
    Ao registrar o 1º cio, o sistema gera automaticamente previsão
    do 2º (21 dias) e 3º cio (42 dias). Cobertura ocorre no 3º cio.
    """
    animal = models.ForeignKey(
        Animal, on_delete=models.CASCADE, related_name="heat_records"
    )
    heat_number = models.PositiveSmallIntegerField(
        default=1, help_text="Número do cio (1º, 2º, 3º...)"
    )
    heat_date = models.DateField(help_text="Data do cio (real ou prevista)")
    is_predicted = models.BooleanField(
        default=False, help_text="True se a data for uma previsão automática"
    )
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Registro de Cio"
        verbose_name_plural = "Registros de Cio"
        ordering = ["animal", "heat_number"]

    def __str__(self) -> str:
        tipo = "Previsto" if self.is_predicted else "Real"
        return f"{self.animal.identifier} — {self.heat_number}º Cio ({tipo}) em {self.heat_date}"

    def save(self, *args, **kwargs):
        is_new = self._state.adding
        super().save(*args, **kwargs)

        # Ao registrar o 1º cio real, gerar previsões para o 2º e 3º cios automaticamente
        if is_new and not self.is_predicted and self.heat_number == 1:
            import datetime
            # 2º cio: +21 dias
            HeatRecord.objects.get_or_create(
                animal=self.animal,
                heat_number=2,
                defaults={
                    "heat_date": self.heat_date + datetime.timedelta(days=21),
                    "is_predicted": True,
                }
            )
            # 3º cio: +42 dias (cobertura)
            HeatRecord.objects.get_or_create(
                animal=self.animal,
                heat_number=3,
                defaults={
                    "heat_date": self.heat_date + datetime.timedelta(days=42),
                    "is_predicted": True,
                }
            )


class LitterMedication(BaseModel):
    """
    Medicamento/procedimento aplicado em uma leitegada na Maternidade.
    Essa informação acompanha o lote ao ser transferido para Creche/Crescimento/Engorda.
    """
    birth = models.ForeignKey(
        Birth, on_delete=models.CASCADE, related_name="medications"
    )
    batch = models.ForeignKey(
        AnimalBatch, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="litter_medications",
        help_text="Lote da Creche/Crescimento/Engorda herdeiro do histórico"
    )
    inventory_item = models.ForeignKey(
        "inventory.ItemEstoque", on_delete=models.PROTECT, null=True, blank=True,
        related_name="litter_applications",
    )
    medicamento = models.CharField(max_length=150)
    dosagem = models.CharField(max_length=100, blank=True)
    animal_count = models.PositiveIntegerField(null=True, blank=True)
    inventory_quantity = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    data_aplicacao = models.DateField()
    motivo = models.CharField(max_length=200, blank=True)
    responsavel = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Medicamento da Leitegada"
        verbose_name_plural = "Medicamentos da Leitegada"
        ordering = ["-data_aplicacao"]

    def __str__(self) -> str:
        return f"{self.medicamento} — Leitegada {self.birth_id} em {self.data_aplicacao}"


class AcknowledgedOperationalAlert(BaseModel):
    """Alerta calculado que um usuário confirmou como tratado."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="acknowledged_operational_alerts",
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="acknowledged_operational_alerts",
    )
    alert_key = models.CharField(max_length=64)
    alert_text = models.CharField(max_length=500, blank=True)
    acknowledged_at = models.DateTimeField(auto_now_add=True)

    class Meta(BaseModel.Meta):
        verbose_name = "Alerta operacional confirmado"
        verbose_name_plural = "Alertas operacionais confirmados"
        constraints = [
            models.UniqueConstraint(
                fields=("user", "organization", "alert_key"),
                name="uniq_user_operational_alert_ack",
            )
        ]
        indexes = [models.Index(fields=("user", "organization", "alert_key"))]


class CattleFeedPlan(BaseModel):
    version = models.PositiveIntegerField(default=1)
    batch = models.ForeignKey(AnimalBatch, on_delete=models.PROTECT, related_name="cattle_feed_plans")
    item = models.ForeignKey("inventory.ItemEstoque", on_delete=models.PROTECT, related_name="cattle_feed_plans")
    kg_per_head_day = models.DecimalField(max_digits=8, decimal_places=3)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="cattle_feed_plans")

    class Meta(BaseModel.Meta):
        constraints = [
            models.CheckConstraint(condition=models.Q(kg_per_head_day__gt=0), name="positive_cattle_feed_plan_rate"),
            models.CheckConstraint(condition=models.Q(end_date__isnull=True) | models.Q(end_date__gte=models.F("start_date")), name="cattle_feed_plan_date_order"),
            models.UniqueConstraint(fields=["batch", "item"], condition=models.Q(is_active=True), name="unique_active_cattle_feed_plan"),
        ]


class CattleFeedDelivery(BaseModel):
    plan_version = models.PositiveIntegerField(null=True, blank=True)
    plan = models.ForeignKey(CattleFeedPlan, on_delete=models.PROTECT, related_name="deliveries")
    date = models.DateField()
    quantity_kg = models.DecimalField(max_digits=10, decimal_places=2)
    remaining_before_kg = models.DecimalField(max_digits=10, decimal_places=2)
    available_after_kg = models.DecimalField(max_digits=12, decimal_places=2)
    daily_requirement_kg = models.DecimalField(max_digits=14, decimal_places=3)
    head_count = models.PositiveIntegerField()
    cost = models.DecimalField(max_digits=16, decimal_places=2)
    request_key = models.UUIDField()
    notes = models.CharField(max_length=1000, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="cattle_feed_deliveries")

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=["plan", "request_key"], name="unique_cattle_delivery_request"),
            models.CheckConstraint(condition=models.Q(quantity_kg__gt=0) & models.Q(remaining_before_kg__gte=0), name="valid_cattle_feed_delivery_quantity"),
        ]


class CattleTroughReading(BaseModel):
    """A physical observation, independent from supply and warehouse consumption."""
    plan = models.ForeignKey(CattleFeedPlan, on_delete=models.PROTECT, related_name="trough_readings", null=True, blank=True)
    batch = models.ForeignKey(AnimalBatch, on_delete=models.PROTECT, related_name="trough_readings", null=True, blank=True)
    formula = models.ForeignKey("inventory.FormulaRacao", on_delete=models.PROTECT, related_name="cattle_trough_readings", null=True, blank=True)
    formula_name = models.CharField(max_length=150, blank=True)
    date = models.DateField()
    session = models.CharField(max_length=12, choices=[("morning", "Manhã"), ("afternoon", "Tarde"), ("evening", "Noite")])
    score = models.PositiveSmallIntegerField(choices=[(0, "Vazio"), (1, "Vestígios"), (2, "Camada fina"), (3, "Sobra moderada"), (4, "Sobra elevada")])
    remaining_kg = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    plan_version = models.PositiveIntegerField(null=True, blank=True)
    head_count = models.PositiveIntegerField()
    kg_per_head_day = models.DecimalField(max_digits=8, decimal_places=3, null=True, blank=True)
    request_key = models.UUIDField()
    notes = models.CharField(max_length=1000, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="cattle_trough_readings")

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=["plan", "request_key"], name="unique_cattle_trough_reading_request"),
            models.UniqueConstraint(fields=["batch", "request_key"], condition=models.Q(batch__isnull=False, plan__isnull=True), name="unique_cattle_batch_trough_request"),
            models.CheckConstraint(condition=models.Q(batch__isnull=False) | models.Q(plan__isnull=False), name="cattle_trough_reading_target"),
            models.CheckConstraint(condition=models.Q(score__gte=0, score__lte=4), name="valid_cattle_trough_score"),
            models.CheckConstraint(condition=models.Q(remaining_kg__isnull=True) | models.Q(remaining_kg__gte=0), name="nonnegative_cattle_trough_remaining"),
        ]


class CattlePurposeChange(BaseModel):
    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT)
    animal = models.ForeignKey(Animal, null=True, blank=True, on_delete=models.PROTECT, related_name="purpose_changes")
    batch = models.ForeignKey(AnimalBatch, null=True, blank=True, on_delete=models.PROTECT, related_name="purpose_changes")
    previous = models.CharField(max_length=10, choices=CATTLE_PURPOSES)
    purpose = models.CharField(max_length=10, choices=CATTLE_PURPOSES)
    date = models.DateField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta(BaseModel.Meta):
        constraints = [models.CheckConstraint(condition=(models.Q(animal__isnull=False, batch__isnull=True) | models.Q(animal__isnull=True, batch__isnull=False)), name="cattle_purpose_one_target")]


class CattleTransfer(BaseModel):
    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT)
    source = models.ForeignKey(AnimalBatch, on_delete=models.PROTECT, related_name="outgoing_cattle_transfers")
    destination = models.ForeignKey(AnimalBatch, on_delete=models.PROTECT, related_name="incoming_cattle_transfers")
    date = models.DateField()
    quantity = models.PositiveIntegerField()
    animal_ids = models.JSONField(default=list)
    reason = models.CharField(max_length=300)
    request_key = models.UUIDField()
    snapshot = models.JSONField(default=dict)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["farm", "request_key"], name="unique_cattle_transfer_request"), models.CheckConstraint(condition=models.Q(quantity__gt=0) & ~models.Q(source=models.F("destination")), name="valid_cattle_transfer")]
        ordering = ["-date", "-created_at"]


class CattleOccurrence(BaseModel):
    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT)
    animal = models.ForeignKey(Animal, null=True, blank=True, on_delete=models.PROTECT)
    batch = models.ForeignKey(AnimalBatch, null=True, blank=True, on_delete=models.PROTECT)
    kind = models.CharField(max_length=20, choices=[("animal", "Animal"), ("water", "Água"), ("fence", "Cerca"), ("pasture", "Pasto"), ("other", "Outro")])
    date = models.DateField()
    description = models.CharField(max_length=1000)
    task = models.OneToOneField("tasks.Task", on_delete=models.PROTECT)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="resolved_cattle_occurrences")
    resolution = models.CharField(max_length=1000, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_cattle_occurrences")

    class Meta(BaseModel.Meta):
        ordering = ["-date", "-created_at"]


class CattleProtocol(BaseModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    version = models.PositiveIntegerField(default=1)
    steps = models.JSONField(default=list)
    standard_dairy_days = models.PositiveSmallIntegerField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "name", "version"],
                condition=models.Q(standard_dairy_days__isnull=True),
                name="unique_cattle_protocol_version",
            ),
            models.UniqueConstraint(
                fields=["organization", "standard_dairy_days", "version"],
                condition=models.Q(standard_dairy_days__isnull=False),
                name="unique_standard_dairy_protocol_version",
            ),
            models.CheckConstraint(
                condition=models.Q(standard_dairy_days__isnull=True) | models.Q(standard_dairy_days__in=(10, 11)),
                name="valid_standard_dairy_management_days",
            ),
        ]


class CattleProtocolRun(BaseModel):
    class CycleStatus(models.TextChoices):
        CYCLING = "cycling", "Ciclando"
        NOT_CYCLING = "not_cycling", "Não ciclando"

    animal = models.ForeignKey(Animal, on_delete=models.PROTECT)
    protocol = models.ForeignKey(CattleProtocol, on_delete=models.PROTECT)
    start_date = models.DateField()
    request_key = models.UUIDField()
    cycle_status = models.CharField(max_length=12, choices=CycleStatus.choices, blank=True, default="")
    steps_snapshot = models.JSONField(default=list)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["animal", "request_key"], name="unique_cattle_protocol_run")]


class CattleProtocolStep(BaseModel):
    inventory_cost_snapshot = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    inventory_lot = models.ForeignKey("inventory.LoteEstoque", null=True, blank=True, on_delete=models.PROTECT)
    inventory_quantity = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    inventory_movement = models.OneToOneField("inventory.MovimentacaoEstoque", null=True, blank=True, on_delete=models.PROTECT)
    mating = models.ForeignKey("Mating", null=True, blank=True, on_delete=models.PROTECT, related_name="protocol_steps")
    run = models.ForeignKey(CattleProtocolRun, on_delete=models.PROTECT, related_name="executions")
    number = models.PositiveIntegerField()
    task = models.OneToOneField("tasks.Task", on_delete=models.PROTECT)
    executed_at = models.DateTimeField(null=True, blank=True)
    executed_date = models.DateField(null=True, blank=True)
    executed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True)
    notes = models.CharField(max_length=1000, blank=True)

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["run", "number"], name="unique_cattle_protocol_step")]


class MilkTank(BaseModel):
    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT, related_name="milk_tanks")
    name = models.CharField(max_length=100)
    capacity_liters = models.DecimalField(max_digits=11, decimal_places=2)
    is_active = models.BooleanField(default=True)
    notes = models.CharField(max_length=1000, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["farm__name", "name", "id"]
        constraints = [models.UniqueConstraint(fields=["farm", "name"], name="unique_milk_tank_name"), models.CheckConstraint(condition=models.Q(capacity_liters__gt=0), name="positive_milk_tank_capacity")]


class MilkTankMovement(BaseModel):
    tank = models.ForeignKey(MilkTank, on_delete=models.PROTECT, related_name="movements")
    kind = models.CharField(max_length=12, choices=[("production", "Entrada da produção"), ("collection", "Coleta"), ("discard", "Descarte")])
    date = models.DateField()
    liters = models.DecimalField(max_digits=11, decimal_places=2)
    buyer = models.CharField(max_length=200, blank=True)
    driver = models.CharField(max_length=200, blank=True)
    vehicle = models.CharField(max_length=30, blank=True)
    document = models.CharField(max_length=100, blank=True)
    reason = models.CharField(max_length=500, blank=True)
    notes = models.CharField(max_length=1000, blank=True)
    unit_price = models.DecimalField(max_digits=10, decimal_places=4, null=True, blank=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    receivable = models.OneToOneField("finance.Transaction", null=True, blank=True, on_delete=models.PROTECT, related_name="milk_tank_collection")
    request_key = models.UUIDField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="milk_tank_movements")
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="cancelled_milk_tank_movements")
    cancellation_reason = models.CharField(max_length=500, blank=True)
    # Discard registered together with a delivery (collection): listed and cancelled with it.
    delivery = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="delivery_discards")

    class Meta(BaseModel.Meta):
        ordering = ["-date", "-created_at", "-id"]
        constraints = [models.UniqueConstraint(fields=["tank", "request_key"], name="unique_milk_tank_movement_request"), models.CheckConstraint(condition=models.Q(liters__gt=0), name="positive_milk_tank_movement"), models.CheckConstraint(condition=models.Q(kind__in=["production", "collection", "discard"]), name="valid_milk_tank_movement_kind")]


class DairyMilkCostSetting(BaseModel):
    """Monthly milk costs the system does not record (Relatórios › Custo do leite), per farm or for all farms."""
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="dairy_milk_costs")
    farm = models.ForeignKey("farms.Farm", null=True, blank=True, on_delete=models.CASCADE, related_name="dairy_milk_costs")
    labor = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    energy = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    veterinary = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    maintenance = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    other = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta(BaseModel.Meta):
        constraints = [
            models.UniqueConstraint(fields=["organization", "farm"], name="unique_dairy_milk_cost_farm"),
            models.UniqueConstraint(fields=["organization"], condition=models.Q(farm__isnull=True), name="unique_dairy_milk_cost_all_farms"),
        ]


class MilkTankQuality(BaseModel):
    tank = models.ForeignKey(MilkTank, on_delete=models.PROTECT, related_name="quality_records")
    date = models.DateField()
    sample = models.CharField(max_length=100, blank=True)
    temperature_c = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    fat_percent = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    protein_percent = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    scc = models.PositiveIntegerField(null=True, blank=True, help_text="CCS em células/mL")
    tbc = models.PositiveIntegerField(null=True, blank=True, help_text="CBT em UFC/mL")
    antibiotics = models.CharField(max_length=12, choices=[("not_tested", "Não testado"), ("negative", "Negativo"), ("positive", "Positivo")], default="not_tested")
    notes = models.CharField(max_length=1000, blank=True)
    request_key = models.UUIDField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta(BaseModel.Meta):
        ordering = ["-date", "-created_at", "-id"]
        constraints = [models.UniqueConstraint(fields=["tank", "request_key"], name="unique_milk_tank_quality_request"), models.CheckConstraint(condition=models.Q(fat_percent__isnull=True) | models.Q(fat_percent__gte=0, fat_percent__lte=100), name="valid_milk_tank_fat"), models.CheckConstraint(condition=models.Q(protein_percent__isnull=True) | models.Q(protein_percent__gte=0, protein_percent__lte=100), name="valid_milk_tank_protein")]


class SemenCollection(BaseModel):
    """Semen collected from a breeding male; the doses produced enter the stock as semen.

    Diluent components are taken from stock (their cost becomes the dose cost) and
    the produced doses become a lot of the reproducer's semen item, used by matings.
    """

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="semen_collections")
    animal = models.ForeignKey(Animal, on_delete=models.PROTECT, related_name="semen_collections")
    collection_date = models.DateField()
    volume_ml = models.DecimalField(max_digits=10, decimal_places=2)
    diluted = models.BooleanField(default=True)
    doses_produced = models.PositiveIntegerField()
    responsible = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="semen_collections",
    )
    responsible_name = models.CharField(max_length=200, blank=True, help_text="Nome do responsável no momento da coleta")
    notes = models.TextField(blank=True)
    total_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    stock_lot = models.ForeignKey(
        "inventory.LoteEstoque", on_delete=models.SET_NULL, null=True, blank=True, related_name="semen_collections",
    )

    class Meta(BaseModel.Meta):
        ordering = ["-collection_date", "-created_at"]
        constraints = [models.CheckConstraint(condition=models.Q(volume_ml__gt=0), name="semen_collection_volume_positive")]

    def __str__(self) -> str:
        return f"{self.animal.identifier} — {self.collection_date}"


class SemenCollectionComponent(BaseModel):
    """One diluent component taken from stock for a semen collection."""

    collection = models.ForeignKey(SemenCollection, on_delete=models.CASCADE, related_name="components")
    item = models.ForeignKey("inventory.ItemEstoque", on_delete=models.PROTECT, related_name="semen_collection_components")
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit = models.CharField(max_length=20)
    stock_quantity = models.DecimalField(max_digits=12, decimal_places=3, help_text="Quantidade na unidade do estoque")
    cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)

    class Meta(BaseModel.Meta):
        ordering = ["created_at"]


class MilkMonthlyClosing(BaseModel):
    """Monthly management closing of milk production for one farm.

    Values are recomputed while open or in review; closing freezes them (``snapshot``) with the
    rules used, so later changes in the source records do not alter a closed month. Reopening
    keeps the previous version in ``history``.
    """

    class Status(models.TextChoices):
        OPEN = "open", "Aberto"
        REVIEW = "review", "Em revisão"
        CLOSED = "closed", "Fechado"

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="milk_closings")
    farm = models.ForeignKey("farms.Farm", on_delete=models.PROTECT, related_name="milk_closings")
    competence = models.DateField(help_text="Primeiro dia do mês de competência.")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    version = models.PositiveIntegerField(default=1)
    snapshot = models.JSONField(default=dict, blank=True)
    history = models.JSONField(default=list, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta(BaseModel.Meta):
        ordering = ["-competence", "farm__name"]
        constraints = [models.UniqueConstraint(fields=["organization", "farm", "competence"], name="unique_milk_closing_month")]


class MilkClosingAdjustment(BaseModel):
    """Justified manual adjustment of one indicator, added while the closing is not closed."""

    class Indicator(models.TextChoices):
        VOLUME = "volume", "Volume produzido (L)"
        REVENUE = "revenue", "Receita do leite (R$)"
        FEED_COST = "feed_cost", "Custo alimentar (R$)"

    closing = models.ForeignKey(MilkMonthlyClosing, on_delete=models.CASCADE, related_name="adjustments")
    indicator = models.CharField(max_length=12, choices=Indicator.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    justification = models.CharField(max_length=500)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    removed_at = models.DateTimeField(null=True, blank=True)


class DairyReproductionGoal(BaseModel):
    """Goal an organization sets for one 12-month dairy reproduction index (defaults in dairy_reproduction.GOALS)."""

    class Key(models.TextChoices):
        FIRST_SERVICE = "first_service_conception", "Prenhez na 1ª IA"
        SERVICES = "services_per_conception", "Serviços por concepção"
        DAYS_OPEN = "days_open", "Dias em aberto"
        CALVING_INTERVAL = "calving_interval", "Intervalo entre partos"
        HEAT_DETECTION = "heat_detection", "Detecção de cio"
        PREGNANCY_LOSS = "pregnancy_loss", "Perdas gestacionais"

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="dairy_reproduction_goals")
    key = models.CharField(max_length=40, choices=Key.choices)
    value = models.DecimalField(max_digits=7, decimal_places=2)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")

    class Meta(BaseModel.Meta):
        constraints = [models.UniqueConstraint(fields=["organization", "key"], name="unique_dairy_reproduction_goal")]
