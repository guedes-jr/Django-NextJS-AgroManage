"""Administration of integration configurations (used by /platform → Integrações)."""
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from . import fields as field_utils
from .models import IntegrationConfiguration
from .registry import registry
from .results import ConfigurationError, IntegrationError


def describe(configuration):
    """Public representation: secrets only as masks, never their values."""
    try:
        provider_class = registry.get_class(configuration.purpose, configuration.provider)
    except ConfigurationError:
        provider_class = None
    secrets = configuration.masked_secrets()
    missing = provider_class(configuration).missing_fields() if provider_class else []
    return {
        "id": str(configuration.pk), "purpose": configuration.purpose, "purpose_display": configuration.get_purpose_display(),
        "provider": configuration.provider, "provider_name": provider_class.display_name if provider_class else configuration.provider,
        "channel": configuration.channel, "display_name": configuration.display_name,
        "environment": configuration.environment, "environment_display": configuration.get_environment_display(),
        "organization": ({"id": str(configuration.organization_id), "name": configuration.organization.name} if configuration.organization_id else None),
        "is_enabled": configuration.is_enabled, "is_default": configuration.is_default,
        "options": configuration.options, "settings": configuration.settings, "secrets": secrets,
        "missing_fields": missing, "ready": not missing,
        "health": {"status": configuration.last_health_status, "message": configuration.last_health_message, "checked_at": configuration.last_health_check_at},
        "links": [{"label": label, "url": url} for label, url in (provider_class.links if provider_class else ())],
        "updated_at": configuration.updated_at,
        "updated_by": configuration.updated_by.full_name if configuration.updated_by_id else None,
        "credentials_expire_at": configuration.credentials_expire_at,
    }


def _date(value):
    from datetime import date

    if not value:
        return None
    try:
        return date.fromisoformat(str(value))
    except ValueError as exc:
        raise ValidationError({"credentials_expire_at": "Validade inválida (use AAAA-MM-DD)."}) from exc


def expiring_credentials(days=30, today=None):
    """Configurations whose credentials expire within ``days`` (or already expired)."""
    from datetime import timedelta

    from django.utils import timezone

    from .models import IntegrationConfiguration

    today = today or timezone.localdate()
    return list(IntegrationConfiguration.objects.filter(credentials_expire_at__isnull=False, credentials_expire_at__lte=today + timedelta(days=days)).order_by("credentials_expire_at"))


def _clean_values(provider_class, options, settings, secrets):
    known = {item.key: item for item in provider_class.fields}
    for source, secret in ((options, None), (settings, False), (secrets, True)):
        for key in source:
            item = known.get(key)
            if item is None or (secret is not None and item.secret != secret) or (secret is None and not item.is_option):
                raise ValidationError({key: "Campo desconhecido para este provedor."})
    for item in provider_class.option_fields():
        if item.key in options and item.kind == "multiselect":
            values = options[item.key]
            allowed = {value for value, _ in item.choices}
            if not isinstance(values, list) or not set(values) <= allowed:
                raise ValidationError({item.key: "Opção inválida."})
    for key, value in settings.items():
        if known[key].kind == "number" and value not in ("", None):
            try:
                settings[key] = int(value)
            except (TypeError, ValueError) as exc:
                raise ValidationError({key: "Informe um número."}) from exc


@transaction.atomic
def save(*, data, user, instance=None):
    purpose = instance.purpose if instance else data.get("purpose")
    code = instance.provider if instance else data.get("provider")
    try:
        provider_class = registry.get_class(purpose, code)
    except ConfigurationError as exc:
        raise ValidationError({"provider": "Provedor não disponível para esta finalidade."}) from exc
    managed_at = getattr(provider_class, "managed_at", "")
    if managed_at:
        raise ValidationError({"provider": f"Este provedor é administrado em {managed_at}."})
    options = dict(data.get("options") or {})
    settings = dict(data.get("settings") or {})
    secrets = {key: value for key, value in dict(data.get("secrets") or {}).items() if str(value).strip()}
    _clean_values(provider_class, options, settings, secrets)
    if instance is None:
        instance = IntegrationConfiguration(
            purpose=purpose, provider=code, channel=provider_class.channel,
            environment=data.get("environment") or "sandbox", display_name=data.get("display_name") or provider_class.display_name,
        )
        if data.get("organization"):
            instance.organization_id = data["organization"]
    else:
        instance = IntegrationConfiguration.objects.select_for_update().get(pk=instance.pk)
        if "display_name" in data:
            instance.display_name = str(data["display_name"]).strip() or instance.display_name
    instance.options = {**instance.options, **options}
    instance.settings = {**instance.settings, **settings}
    if secrets:
        instance.set_secrets(secrets)
    for key in data.get("clear_secrets") or []:
        instance.clear_secret(key)
    if "is_enabled" in data:
        instance.is_enabled = bool(data["is_enabled"])
    if "credentials_expire_at" in data:
        instance.credentials_expire_at = _date(data["credentials_expire_at"])
    if "is_default" in data:
        instance.is_default = bool(data["is_default"])
    if instance.is_default and instance.organization_id:
        raise ValidationError({"is_default": "O padrão vale para a plataforma; configurações de organização já têm prioridade."})
    if instance.is_default and not instance.is_enabled:
        raise ValidationError({"is_default": "O provedor padrão deve permanecer habilitado."})
    missing = field_utils.missing(provider_class.fields, instance.options, instance.settings, instance.get_secrets())
    if instance.is_enabled and missing:
        raise ValidationError({"missing_fields": missing, "detail": "Preencha os campos obrigatórios antes de habilitar."})
    instance.updated_by = user
    if instance.is_default:
        siblings = IntegrationConfiguration.objects.filter(purpose=instance.purpose, channel=instance.channel, organization__isnull=True, is_default=True)
        if instance.purpose != "payments":
            siblings = siblings.filter(environment=instance.environment)
        siblings.exclude(pk=instance.pk).update(is_default=False, updated_at=timezone.now())
    instance.save()
    return instance


def test(configuration):
    """Run the provider's connection test and store the outcome (no end-user side effects)."""
    try:
        result = registry.create(configuration).test_connection()
        healthy, message = result.healthy, result.detail
    except IntegrationError as exc:
        healthy, message = False, exc.detail or "Falha no teste de conexão."
    configuration.last_health_status = IntegrationConfiguration.Health.HEALTHY if healthy else IntegrationConfiguration.Health.ERROR
    configuration.last_health_message = message[:500]
    configuration.last_health_check_at = timezone.now()
    configuration.save(update_fields=["last_health_status", "last_health_message", "last_health_check_at", "updated_at"])
    return healthy, message


def send_test_email(configuration, to):
    from .contracts.email import EmailMessage

    if configuration.purpose != "email":
        raise ValidationError({"detail": "Envio de teste disponível apenas para e-mail."})
    provider = registry.create(configuration)
    try:
        provider.send(EmailMessage(to=(to,), subject="Teste de envio — Fazenda Mais", text="Este é um e-mail de teste enviado pela administração da plataforma."))
    except IntegrationError as exc:
        return False, exc.detail, exc.reason
    return True, "E-mail de teste enviado.", ""
