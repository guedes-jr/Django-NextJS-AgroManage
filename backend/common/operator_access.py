"""Organization operator scope, independent of UI visibility."""

from django.utils.translation import gettext as translate_message, gettext_lazy as translate_message_lazy

from functools import wraps

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Model, Q
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.permissions import SAFE_METHODS

SPECIES_PATHS = {
    "CattleMilkRecord": ["animal__species"],
    "Animal": ["species"],
    "AnimalBatch": ["species"],
    "Species": [""],
    "Breed": ["species"],
    "Mating": ["female__species"],
    "Pregnancy": ["female__species"],
    "Birth": ["female__species"],
    "Litter": ["birth__female__species"],
    "Incubation": ["batch__species"],
    "VaccinationRecord": ["species"],
    "WeightRecord": ["species"],
    "HealthRecord": ["animal__species"],
    "FeedingRecord": ["animal__species", "batch__species"],
    "ClinicalRecord": ["animal__species", "batch__species"],
    "HeatRecord": ["animal__species"],
    "LitterMedication": ["batch__species"],
    "HistoricoEvento": ["matriz__species", "lote__species"],
    "ConsumoRacao": ["lote_animal__species", "animais__species"],
}
# Tables of one cattle production or of cattle only (farm scoped, no species/purpose on the row).
DAIRY_ONLY_MODELS = {"CattleMilkDailyTotal", "DairyWorksheetState", "DairyWorksheetCommand", "MilkTank", "MilkTankMovement", "MilkTankQuality"}
CATTLE_ONLY_MODELS = {
    "CattlePasture", "CattleGrazing", "CattleAnimalProfile", "CattleManagement", "CattleManagementEntry", "CattleFeedPlan",
    "CattleFeedDelivery", "CattleTroughReading", "CattlePurposeChange", "CattleTransfer", "CattleOccurrence", "CattleProtocol",
    "CattleProtocolRun", "CattleProtocolStep",
}
# Inventory rows owned by a segment through ``segmento`` ("" = shared by every segment).
INVENTORY_SEGMENT_PATHS = {
    "ItemEstoque": "segmento", "FormulaRacao": "segmento", "LoteEstoque": "item__segmento",
    "MovimentacaoEstoque": "item__segmento", "AlertaEstoque": "item__segmento", "ProducaoRacao": "formula__segmento",
}
OPERATIONAL_MODELS = {
    "CattleMilkDailyTotal",
    "CattleMilkRecord",
    "Animal",
    "AnimalBatch",
    "Mating",
    "Pregnancy",
    "Birth",
    "Litter",
    "Incubation",
    "VaccinationRecord",
    "WeightRecord",
    "HealthRecord",
    "ClinicalRecord",
    "Planting",
    "Fertilization",
    "Fertigation",
    "PesticideApplication",
    "Irrigation",
    "SoilAnalysis",
    "LandPreparation",
    "ConsumoRacao",
}
OPERATIONAL_ACTIONS = {
    "record_birth",
    "register_weight",
    "registrar_vacinacao",
    "registrar_mortalidade",
    "register_mating",
    "register_vaccination",
    "diagnose_pregnancy",
    "register_heat",
    "registrar_perda",
    "desmamar",
    "registrar_procedimento",
}
FINANCIAL_ACTIONS = {
    "financial_details",
    "sales",
    "register_sale",
    "dashboard",
    "indicators",
    "export",
    "download",
}


def is_operator(user):
    """Scoped members: operators and veterinarians (outside the Área do veterinário)."""
    return getattr(user, "role", None) in {"operator", "veterinarian"}


def effective_access(user):
    from apps.billing import segments as catalog
    from apps.organizations.segment_features import feature_map

    role = getattr(user, "role", None)
    granted = catalog.user_segments(user)
    scoped = is_operator(user)
    livestock = sorted(catalog.species_for(granted))
    return {
        "role": role,
        "can_manage_users": role == "admin",
        "can_view_financial": role in ("admin", "manager"),
        "can_operate_crops": catalog.CROPS in granted,
        "livestock_species": livestock if scoped else None,
        "segments": [code for code in catalog.ALL_SEGMENTS if code in granted],
        "contracted_segments": [code for code in catalog.ALL_SEGMENTS if code in catalog.contracted_segments(user.organization)],
        "read_only": scoped and user.operator_read_only,
        "veterinary": catalog.VETERINARY in granted,
        "segment_features": feature_map(user.organization),
        # "suspended": clients send every route to the payment page (see enforce_request).
        "subscription_status": subscription_status(user),
        # "onboarding" | "trial_expired" | "suspended" | None: the screen that replaces the workspace.
        "access_stage": access_stage(user),
        "trial_ends_at": _trial_ends_at(user),
        "welcome_tour_pending": bool(getattr(user, "welcome_tour_pending", False)),
        # "pending" only for the founder after the first access: optional organization setup step.
        "organization_setup": organization_setup(user),
    }


def _trial_ends_at(user):
    row = _subscription_row(user)
    return row["trial_ends_at"].isoformat() if row and row["status"] == "trialing" and row["trial_ends_at"] else None


VETERINARIAN_PATHS = (
    "auth/me", "auth/security", "auth/preferences", "auth/change-password", "auth/force-change-password", "auth/token",
    "auth/logout", "notifications", "support", "veterinary",
)
PERSONAL_PATHS = (
    "auth/me",
    "auth/security",
    "auth/preferences",
    "auth/change-password",
    "auth/force-change-password",
    "auth/token",
    "auth/logout",
    "notifications",
    "support",
    "affiliates",
    "wiki",
)


def _production_allowed(granted, request):
    """Cattle API calls naming a production (beef/dairy) need the matching segment."""
    from apps.billing import segments as catalog

    params = getattr(request, "query_params", None) or getattr(request, "GET", {})
    production = params.get("production") if hasattr(params, "get") else None
    if production in ("beef", "dairy"):
        return production in catalog.productions_for(granted)
    return True


def _segment_path_allowed(granted, path):
    """Module paths follow the segments the user can open (contracted ∩ role scope)."""
    from apps.billing import segments as catalog

    if path.startswith(("crops/", "reports/crops/")):
        return catalog.CROPS in granted
    if path.startswith(("reports/livestock/productivity", "reports/livestock/lot-indicators")):
        return catalog.SWINE in granted
    if path.startswith("reports/livestock/"):
        return any(code in granted for code in catalog.LIVESTOCK_SEGMENTS)
    if path.startswith(("livestock/cattle/milk", "livestock/cattle/dairy-")):
        return catalog.DAIRY in granted
    if path.startswith("livestock/cattle/"):
        return any(code in granted for code in catalog.CATTLE_SEGMENTS)
    if path.startswith(("livestock/swine/", "livestock/semen-sales", "livestock/semen-collections")):
        return catalog.SWINE in granted
    if path.startswith("livestock/"):
        return any(code in granted for code in catalog.LIVESTOCK_SEGMENTS)
    if path == "veterinary" or path.startswith("veterinary/"):
        return catalog.VETERINARY in granted
    return True


def _request_segments(user, request):
    """Segments for this request only (authentication and permission share one lookup)."""
    from apps.billing import segments as catalog

    key = (getattr(user, "pk", None), getattr(user, "role", None))
    cached = getattr(request, "_fm_segments", None)
    if cached is not None and cached[0] == key:
        return cached[1]
    granted = catalog.user_segments(user)
    try:
        request._fm_segments = (key, granted)
    except AttributeError:
        pass
    return granted


def request_allowed(user, request):
    from apps.billing import segments as catalog

    role = getattr(user, "role", None)
    path = request.path.removeprefix("/api/v1/").strip("/")
    if path.startswith(("livestock/", "reports/livestock/")):
        params = getattr(request, "query_params", None) or getattr(request, "GET", {})
        if any(str(params.get(key, "")).lower() in {"ave", "aves", "avicultura"} for key in ("species", "especie")):
            return False
    if role in ("admin", "manager"):
        gated = path.startswith(("crops/", "livestock/", "veterinary/", "reports/crops/", "reports/livestock/")) or path == "veterinary"
        if not gated:
            return True
        granted = _request_segments(user, request)
        return _segment_path_allowed(granted, path) and (not path.startswith("livestock/") or _production_allowed(granted, request))
    if role not in ("operator", "veterinarian"):
        return False
    granted = _request_segments(user, request)
    if any(path == prefix or path.startswith(prefix + "/") for prefix in PERSONAL_PATHS):
        return True
    if path == "veterinary" or path.startswith("veterinary/"):
        return catalog.VETERINARY in granted
    if role == "veterinarian":
        if path in ("organizations/me", "platform/client-state"):
            return request.method in SAFE_METHODS
        if path in ("tasks/agenda", "tasks/agenda-options") and not granted - {catalog.VETERINARY}:
            # A vet without other segments follows the area's returns when the admin turned it on.
            from apps.organizations import segment_features as features

            return request.method in SAFE_METHODS and features.enabled(user.organization, features.VETERINARY, features.AGENDA)
        if not granted - {catalog.VETERINARY}:
            return False
    if user.operator_read_only and request.method not in SAFE_METHODS:
        return False
    if path == "auth/operator-options":
        return True
    livestock = any(code in granted for code in catalog.LIVESTOCK_SEGMENTS)
    if path == "reports/dashboard":
        return True
    if path == "inventory/consumos" and request.method == "POST":
        return livestock
    if path.startswith("inventory/"):
        resource = path.split("/")[1]
        return (
            request.method in SAFE_METHODS
            and resource in ("items", "lotes", "formulas", "consumos")
            and (catalog.CROPS in granted or livestock)
        )
    if path.startswith("tasks"):
        return True
    if path.startswith("crops/") or path.startswith("livestock/"):
        return _segment_path_allowed(granted, path) and (not path.startswith("livestock/") or _production_allowed(granted, request))
    if path.startswith("farms/qr/") or path == "farms/inspections":
        # QR reads and field inspections: the service checks the item and the segment (plan section 13).
        return True
    if path.startswith("farms/") or path in ("farms", "organizations/me"):
        restricted = (
            "farms/assets",
            "farms/asset-implements",
            "farms/structures",
            "farms/structure-items",
        )
        return request.method in SAFE_METHODS and not any(
            path == prefix or path.startswith(prefix + "/") for prefix in restricted
        )
    return False


# With the subscription suspended for non-payment, only the session and the payment page work.
SUSPENDED_PATHS = (
    "auth/me", "auth/token", "auth/logout", "auth/preferences", "auth/change-password",
    "auth/force-change-password", "organizations/me/invoices",
)
# First access pending (self-service signup): only the session and the onboarding endpoints.
ONBOARDING_PATHS = (
    "auth/me", "auth/token", "auth/logout", "auth/preferences", "auth/change-password",
    "auth/force-change-password", "organizations/me/onboarding", "public",
)
# Free trial over: the session, the subscription confirmation and the plan invoices.
TRIAL_EXPIRED_PATHS = SUSPENDED_PATHS + ("organizations/me/subscription/subscribe", "organizations/me/subscription/payment-method", "public")


class SubscriptionSuspended(APIException):
    status_code = 402
    default_code = "subscription_suspended"
    default_detail = translate_message_lazy("Acesso suspenso por falta de pagamento. Regularize a fatura vencida para reativar.")


class _StageBlocked(APIException):
    """402 whose body names the stage, so clients open the right screen (see frontend api.ts)."""
    status_code = 402
    stage = ""
    message = ""

    def __init__(self):
        super().__init__(detail={"detail": str(self.message), "code": self.stage})


class OnboardingRequired(_StageBlocked):
    stage = "onboarding_required"
    message = translate_message_lazy("Conclua o primeiro acesso: escolha os segmentos e aceite os termos da assinatura.")


class TrialExpired(_StageBlocked):
    stage = "trial_expired"
    message = translate_message_lazy("O período gratuito terminou. Confirme a assinatura para continuar usando o sistema.")


def _subscription_row(user, request=None):
    cached = getattr(request, "_fm_subscription_row", None) if request is not None else None
    if cached is not None:
        return cached[0]
    from apps.billing.models import Subscription

    organization_id = getattr(user, "organization_id", None)
    row = Subscription.objects.filter(organization_id=organization_id).values(
        "status", "onboarding_required", "onboarding_completed_at", "trial_ends_at", "setup_state", "setup_owner_id",
    ).first() if organization_id else None
    if request is not None:
        try:
            request._fm_subscription_row = (row,)
        except AttributeError:
            pass
    return row


def subscription_status(user, request=None):
    """Status of the user's organization subscription (cached on the request)."""
    row = _subscription_row(user, request)
    return row["status"] if row else None


def organization_setup(user, request=None):
    row = _subscription_row(user, request)
    if not row or row.get("setup_state") != "pending" or row.get("setup_owner_id") != getattr(user, "pk", None):
        return None
    return "pending"


def access_stage(user, request=None):
    """What the client must show instead of the workspace: "onboarding", "trial_expired",
    "suspended" or None (normal access)."""
    row = _subscription_row(user, request)
    if not row:
        return None
    if row["onboarding_required"] and row["onboarding_completed_at"] is None:
        return "onboarding"
    if row["status"] == "suspended":
        return "suspended"
    if row["status"] == "trialing" and row["trial_ends_at"] and row["trial_ends_at"] <= timezone.now():
        return "trial_expired"
    return None


def _path_in(request, paths):
    path = request.path.removeprefix("/api/v1/").strip("/")
    if path == "organizations/me":
        return request.method in SAFE_METHODS
    return any(path == prefix or path.startswith(prefix + "/") for prefix in paths)


def suspended_request_allowed(request):
    return _path_in(request, SUSPENDED_PATHS)


def enforce_request(user, request):
    stage = access_stage(user, request)
    if stage == "suspended" and not suspended_request_allowed(request):
        raise SubscriptionSuspended()
    if stage == "onboarding" and not _path_in(request, ONBOARDING_PATHS):
        raise OnboardingRequired()
    if stage == "trial_expired" and not _path_in(request, TRIAL_EXPIRED_PATHS):
        raise TrialExpired()
    if not request_allowed(user, request):
        raise PermissionDenied(
            translate_message("Seu perfil não permite acessar esta área. Solicite autorização ao administrador.")
        )


def ensure_in_segment_scope(instance, user):
    """A saved row of a segment the user cannot open (inactive segment, other production) rolls back."""
    if not isinstance(instance, Model):
        return
    model = type(instance)
    if model.__name__ not in SPECIES_PATHS and model.__name__ not in INVENTORY_SEGMENT_PATHS:
        if model.__name__ not in DAIRY_ONLY_MODELS | CATTLE_ONLY_MODELS:
            return
    if not scoped_queryset(model._default_manager.filter(pk=instance.pk), user).exists():
        raise PermissionDenied(translate_message("Este segmento não está ativo na sua organização. Ative-o em Configurações › Assinatura para registrar dados nele."))


def species_codes(user):
    from apps.billing import segments as catalog

    return catalog.species_for(catalog.user_segments(user))


def _granted(user):
    """Segments the user opens now (contracted ∩ role scope). Read fresh: the same user object can
    cross requests (tests, force_authenticate) and segments change at any time."""
    from apps.billing import segments as catalog

    return frozenset(catalog.user_segments(user))


def _purpose_path(model, path):
    """``…cattle_purpose`` next to a species path when the row (or its animal/batch) has a purpose."""
    from django.core.exceptions import FieldDoesNotExist

    prefix = path[: -len("species")] if path.endswith("species") else None
    if prefix is None:
        return None
    target = model
    try:
        for part in [part for part in prefix.split("__") if part]:
            target = target._meta.get_field(part).related_model
        target._meta.get_field("cattle_purpose")
    except (FieldDoesNotExist, AttributeError):
        return None
    return f"{prefix}cattle_purpose"


def segment_rows_q(model, granted, keep_unsegmented=False):
    """Rows of a species model that belong to the given segments, or None for other models.

    Cattle rows follow the production: with only Gado de corte (or only Pecuária leiteira) the other
    purpose is left out; "dual" and "unknown" animals belong to either cattle segment."""
    from apps.billing import segments as catalog

    paths = SPECIES_PATHS.get(model.__name__)
    if not paths:
        return None
    species = catalog.species_for(granted)
    productions = catalog.productions_for(granted)
    split = "bovinos" in species and productions != {"beef", "dairy"}
    purposes = {"unknown", "dual", ""} | productions
    every_species = catalog.species_for(catalog.ALL_SEGMENTS)
    query = Q()
    for path in paths:
        code = f"{path}__code" if path else "code"
        clause = Q(**{f"{code}__in": species - {"bovinos"} if split else species})
        if keep_unsegmented:
            # Species outside the segment catalog belong to no segment: nothing hides them.
            clause |= ~Q(**{f"{code}__in": every_species})
        if split:
            purpose = _purpose_path(model, path) if path else None
            cattle = Q(**{code: "bovinos"})
            clause |= cattle & Q(**{f"{purpose}__in": purposes}) if purpose else cattle
        query |= clause
    return query


def _scope_rows(queryset, granted, hidden_codes):
    from apps.billing import segments as catalog

    name = queryset.model.__name__
    if queryset.model._meta.app_label == "livestock":
        for path in SPECIES_PATHS.get(name, ()):
            field = f"{path}__code" if path else "code"
            queryset = queryset.exclude(**{f"{field}__in": ("ave", "aves")})
    inventory = INVENTORY_SEGMENT_PATHS.get(name)
    if inventory:
        return queryset.exclude(**{f"{inventory}__in": hidden_codes}) if hidden_codes else queryset
    if queryset.model._meta.app_label != "livestock" or not set(catalog.LIVESTOCK_SEGMENTS) - set(granted):
        return queryset
    if name in DAIRY_ONLY_MODELS:
        return queryset if catalog.DAIRY in granted else queryset.none()
    if name in CATTLE_ONLY_MODELS:
        return queryset if set(granted) & set(catalog.CATTLE_SEGMENTS) else queryset.none()
    query = segment_rows_q(queryset.model, granted, keep_unsegmented=True)
    if query is None:
        return queryset
    result = queryset.filter(query)
    if name == "ConsumoRacao":
        # Consumption with several animals: hidden when any of them belongs to a hidden segment.
        result = result.exclude(pk__in=queryset.exclude(query).values("pk"))
    return result.distinct()


def segment_scoped_queryset(queryset, user):
    """Hide rows of segments the user cannot open (inactive for the organization or out of the
    member's scope). Platform audit and exports read the tables directly and keep every row."""
    from apps.billing import segments as catalog

    return _scope_rows(queryset, _granted(user), catalog.inactive_stored_codes(getattr(user, "organization", None)))


def organization_scoped_queryset(queryset, organization):
    """Same as segment_scoped_queryset for background work without a user (alerts, reports
    services): only the segments active in the organization's subscription."""
    from apps.billing import segments as catalog

    inactive = catalog.inactive_segments(organization)
    return _scope_rows(queryset, set(catalog.ALL_SEGMENTS) - inactive, catalog.stored_codes(inactive))


def scoped_queryset(queryset, user):
    if not is_operator(user):
        return segment_scoped_queryset(queryset, user)
    name = queryset.model.__name__
    if name in INVENTORY_SEGMENT_PATHS:
        return segment_scoped_queryset(queryset, user)
    if name in DAIRY_ONLY_MODELS | CATTLE_ONLY_MODELS:
        return segment_scoped_queryset(queryset, user) if "bovinos" in species_codes(user) else queryset.none()
    query = segment_rows_q(queryset.model, _granted(user))
    if query is not None:
        if name == "Disease":
            query |= Q(species__isnull=True)
        result = queryset.filter(query).distinct()
        if name in ("ConsumoRacao", "SanitaryAlert"):
            result = result.exclude(pk__in=queryset.exclude(query).values("pk"))
        return result
    # Non-species clinical catalogs are shared; farm scoping stays in the view.
    if (
        queryset.model._meta.app_label == "livestock"
        and queryset.model.__name__ not in ("MedicationInventory",)
    ):
        return queryset.none()
    return queryset


def sensitive_key(key):
    key = str(key).lower()
    return key in {
        "amount",
        "price",
        "cost",
        "revenue",
        "expense",
        "profit",
        "margin",
        "salary",
        "balance",
        "financial",
        "financial_details",
        "financial_summary",
        "expenses",
        "revenues",
        "costs",
        "prices",
        "roi",
        "unit_value",
        "packing_labor_per_package",
        "kwh_value",
        "total_amount",
        "total_expenses",
        "total_revenues",
    } or any(
        word in key
        for word in (
            "purchase_value",
            "acquisition_value",
            "current_value",
            "depreciation",
            "estimated_value",
            "sale_value",
            "unit_cost",
            "total_cost",
            "total_value",
            "cost",
            "expense",
            "revenue",
            "profit",
            "margin",
            "price",
            "cost_",
            "_cost",
            "_price",
            "price_",
            "valor",
            "preco",
            "custo",
            "lucro",
            "receita",
            "despesa",
            "saldo",
            "financial",
            "payment",
            "transaction",
            "supplier_price",
            "hourly_rate",
            "daily_rate",
            "salary",
            "investment",
            "_revenue",
            "revenue_",
            "_expense",
            "expense_",
            "_profit",
            "profit_",
            "_margin",
            "margin_",
        )
    )


def contains_sensitive_data(data):
    if isinstance(data, dict):
        return any(
            sensitive_key(key) or contains_sensitive_data(value)
            for key, value in data.items()
        )
    if isinstance(data, (list, tuple)):
        return any(contains_sensitive_data(value) for value in data)
    return False


def record_closed(instance):
    if getattr(instance, "status", "") in (
        "paid",
        "approved",
        "sold",
        "finished",
        "closed",
        "completed",
        "lost",
        "failed",
        "dead",
        "hatched",
        "cancelled",
    ):
        return True
    if instance._meta.model_name == "birth":
        return bool(getattr(getattr(instance, "litter", None), "weaning_date", None))
    if instance._meta.model_name == "litter":
        return bool(instance.weaning_date)
    if hasattr(instance, "plantation_id"):
        return instance.plantation.status in ("finished", "cancelled")
    return False


def operational_data(data):
    if isinstance(data, dict):
        return {
            key: operational_data(value)
            for key, value in data.items()
            if not sensitive_key(key)
        }
    if isinstance(data, (list, tuple)):
        return [operational_data(value) for value in data]
    if isinstance(data, str) and "R$" in data:
        return "Informação financeira restrita."
    return data


def validate_related(value, user):
    if isinstance(value, Model):
        if (
            hasattr(value, "organization_id")
            and value.organization_id != user.organization_id
        ):
            raise PermissionDenied(translate_message("Registro fora da sua organização."))
        if (
            hasattr(value, "organization")
            and value.organization
            and value.organization.pk != user.organization_id
        ):
            raise PermissionDenied(translate_message("Registro fora da sua organização."))
        if (
            hasattr(value, "farm_id")
            and value.farm.organization_id != user.organization_id
        ):
            raise PermissionDenied(translate_message("Registro fora da sua organização."))
        parent_paths = {
            "Birth": "female__farm__organization_id",
            "Mating": "female__farm__organization_id",
            "Pregnancy": "female__farm__organization_id",
            "Litter": "birth__female__farm__organization_id",
            "HeatRecord": "animal__farm__organization_id",
        }
        parent_path = parent_paths.get(value.__class__.__name__)
        if (
            parent_path
            and not value.__class__.objects.filter(
                pk=value.pk, **{parent_path: user.organization_id}
            ).exists()
        ):
            raise PermissionDenied(translate_message("Registro fora da sua organização."))
        if (
            value._meta.app_label == "livestock"
            and value.__class__.__name__ in SPECIES_PATHS
            and not scoped_queryset(
                value.__class__.objects.filter(pk=value.pk), user
            ).exists()
        ):
            raise PermissionDenied(translate_message("Rebanho não autorizado."))
    elif isinstance(value, dict):
        for item in value.values():
            validate_related(item, user)
    elif isinstance(value, (list, tuple)):
        for item in value:
            validate_related(item, user)


def validate_raw_references(data, user):
    from apps.livestock import models

    references = {
        "animal": models.Animal,
        "female": models.Animal,
        "male": models.Animal,
        "mother": models.Animal,
        "father": models.Animal,
        "batch": models.AnimalBatch,
        "lote_animal": models.AnimalBatch,
        "birth": models.Birth,
        "litter": models.Litter,
        "mating": models.Mating,
        "pregnancy": models.Pregnancy,
        "sire": models.Animal,
        "destino_birth": models.Birth,
    }
    if isinstance(data, dict):
        for key, value in data.items():
            name = key.removesuffix("_id")
            if name in references and value and not isinstance(value, (dict, list)):
                try:
                    obj = references[name].objects.get(pk=value)
                except (
                    references[name].DoesNotExist,
                    ValueError,
                    DjangoValidationError,
                ):
                    raise PermissionDenied(
                        translate_message("Referência inválida ou não autorizada.")
                    ) from None
                validate_related(obj, user)
            elif isinstance(value, (dict, list)):
                validate_raw_references(value, user)
    elif isinstance(data, list):
        for item in data:
            validate_raw_references(item, user)


def remember_operator_record(user, instance):
    from apps.accounts.models import OperatorRecordOwnership

    if is_operator(user):
        OperatorRecordOwnership.objects.get_or_create(
            user=user,
            organization_id=user.organization_id,
            model_label=instance._meta.label_lower,
            object_id=instance.pk,
        )


def operator_scoped(cls):
    """Wrap domain views once so custom get_queryset/actions retain operator scope."""
    initial = cls.initial

    @wraps(initial)
    def guarded_initial(self, request, *args, **kwargs):
        initial(self, request, *args, **kwargs)
        enforce_request(request.user, request)
        if self.__module__.endswith("livestock.views") and request.method not in SAFE_METHODS and isinstance(request.data, dict):
            from uuid import UUID
            from apps.livestock.models import Species

            for key in ("species", "especie"):
                value = request.data.get(key)
                if not value:
                    continue
                if str(value).lower() in {"ave", "aves", "avicultura"}:
                    raise PermissionDenied(translate_message("O segmento de aves está indisponível."))
                try:
                    species_id = UUID(str(value))
                except (ValueError, TypeError, AttributeError):
                    continue
                if Species.objects.filter(pk=species_id, code__in=("ave", "aves")).exists():
                    raise PermissionDenied(translate_message("O segmento de aves está indisponível."))
        requested_species = request.query_params.get("species")
        if requested_species and self.__module__.endswith("livestock.views") and requested_species not in species_codes(request.user):
            from apps.billing import segments as catalog

            # Admin and manager: only herds of a segment that is not active (others are unsegmented).
            if is_operator(request.user) or requested_species in catalog.species_for(catalog.ALL_SEGMENTS):
                raise PermissionDenied(translate_message("Rebanho não autorizado."))
        if not is_operator(request.user):
            return
        if request.method not in SAFE_METHODS:
            if isinstance(request.data, dict) and request.data.get("status") in (
                "sold",
                "paid",
                "approved",
                "cancelled",
                "closed",
                "finished",
                "completed",
                "lost",
                "failed",
                "dead",
                "hatched",
            ):
                raise PermissionDenied(
                    translate_message("Esta mudança de situação exige um gerente ou administrador.")
                )
            if contains_sensitive_data(request.data):
                raise PermissionDenied(translate_message("Campos financeiros são restritos."))
            validate_raw_references(request.data, request.user)
        action = getattr(self, "action", None)
        if action in FINANCIAL_ACTIONS and not (
            self.__module__.endswith("crops.views")
            and action in ("dashboard", "indicators")
        ):
            raise PermissionDenied(
                translate_message("Indicadores gerenciais e operações financeiras são restritos.")
            )
        if (
            request.method not in SAFE_METHODS
            and cls.__name__ != "AcknowledgeOperationalAlertView"
        ):
            model = (
                self.get_serializer_class().Meta.model
                if hasattr(self, "get_serializer_class")
                else None
            )
            if request.user.operator_read_only or request.method == "DELETE":
                raise PermissionDenied(translate_message("Seu acesso não permite alterar este registro."))
            crop_bulk = (
                self.__module__.endswith("crops.views")
                and action == "bulk_create"
                and model
                and model.__name__ in ("Fertigation", "PesticideApplication")
            )
            if (
                not crop_bulk
                and action not in ("create", "update", "partial_update")
                and action not in OPERATIONAL_ACTIONS
            ):
                raise PermissionDenied(
                    translate_message("Esta operação exige um gerente ou administrador.")
                )
            if action in ("create", "update", "partial_update") and (
                not model or model.__name__ not in OPERATIONAL_MODELS
            ):
                raise PermissionDenied(
                    translate_message("Este cadastro exige um gerente ou administrador.")
                )
        if not hasattr(self, "get_queryset") and self.__module__.endswith(
            "livestock.views"
        ):
            code = request.query_params.get("species", "suinos")
            if code not in species_codes(request.user):
                raise PermissionDenied(translate_message("Rebanho não autorizado."))

    cls.initial = guarded_initial
    if hasattr(cls, "get_queryset"):
        original_queryset = cls.get_queryset

        @wraps(original_queryset)
        def get_queryset(self):
            return scoped_queryset(original_queryset(self), self.request.user)

        cls.get_queryset = get_queryset
    if hasattr(cls, "get_serializer"):
        original_serializer = cls.get_serializer

        @wraps(original_serializer)
        def get_serializer(self, *args, **kwargs):
            serializer = original_serializer(self, *args, **kwargs)
            if is_operator(self.request.user):
                target = (
                    serializer.child if hasattr(serializer, "child") else serializer
                )
                for field in list(target.fields):
                    if sensitive_key(field):
                        target.fields.pop(field)
                if "data" in kwargs and contains_sensitive_data(kwargs["data"]):
                    raise PermissionDenied(translate_message("Campos financeiros são restritos."))
            return serializer

        cls.get_serializer = get_serializer
        for method in ("perform_create", "perform_update"):
            original = getattr(cls, method, None)
            if original is None:
                continue

            def wrap_save(original, creating):
                @wraps(original)
                def save(self, serializer):
                    from apps.accounts.models import OperatorRecordOwnership

                    if is_operator(self.request.user):
                        validate_related(serializer.validated_data, self.request.user)
                        if (
                            not creating
                            and serializer.instance._meta.model_name
                            in (
                                "planting",
                                "fertilization",
                                "fertigation",
                                "pesticideapplication",
                                "irrigation",
                                "landpreparation",
                                "laborrecord",
                                "birth",
                                "vaccinationrecord",
                            )
                            and set(serializer.validated_data) - {"notes", "operator"}
                        ):
                            raise PermissionDenied(
                                translate_message("Correções de quantidades, datas ou estoque exigem um gerente ou administrador.")
                            )
                        if not creating:
                            instance = serializer.instance
                            own = OperatorRecordOwnership.objects.filter(
                                user=self.request.user,
                                organization_id=self.request.user.organization_id,
                                model_label=instance._meta.label_lower,
                                object_id=instance.pk,
                            ).exists()
                            if (
                                instance._meta.model_name == "consumoracao"
                                or not own
                                or record_closed(instance)
                            ):
                                raise PermissionDenied(
                                    translate_message("Somente registros próprios ainda abertos podem ser corrigidos.")
                                )
                    with transaction.atomic():
                        original(self, serializer)
                        ensure_in_segment_scope(serializer.instance, self.request.user)
                        if (
                            creating
                            and is_operator(self.request.user)
                            and serializer.instance
                        ):
                            instance = serializer.instance
                            OperatorRecordOwnership.objects.get_or_create(
                                user=self.request.user,
                                organization_id=self.request.user.organization_id,
                                model_label=instance._meta.label_lower,
                                object_id=instance.pk,
                            )

                return save

            setattr(cls, method, wrap_save(original, method == "perform_create"))
    finalize = cls.finalize_response

    @wraps(finalize)
    def finalize_response(self, request, response, *args, **kwargs):
        if (
            is_operator(getattr(request, "user", None))
            and response.status_code < 400
            and hasattr(response, "data")
        ):
            response.data = operational_data(response.data)
        return finalize(self, request, response, *args, **kwargs)

    cls.finalize_response = finalize_response
    return cls
