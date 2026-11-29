"""/platform → Integrações: catalog, configuration, connection tests and operation history."""
from django.core.validators import validate_email
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.integrations import management
from apps.integrations.models import IntegrationConfiguration, IntegrationOperation, Purpose
from apps.integrations.registry import registry
from common.permissions import IsPlatformAdmin, IsPlatformStaff

from .services import record_platform_action

OPERATION_LIMIT = 200


def _audit(request, configuration, action, description, **extra):
    # Only identifiers and flags: values and secrets never reach the audit log.
    record_platform_action(
        request=request, action=action, organization=configuration.organization, object_type="IntegrationConfiguration",
        object_id=configuration.pk, description=description,
        extra_data={"purpose": configuration.purpose, "provider": configuration.provider, "environment": configuration.environment,
                    "is_enabled": configuration.is_enabled, "is_default": configuration.is_default, **extra},
    )


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def integration_catalog(request):
    return Response({
        "purposes": [{"value": value, "label": label} for value, label in Purpose.choices],
        "providers": registry.catalog(request.query_params.get("purpose") or None),
    })


@api_view(["GET", "POST"])
@permission_classes([IsPlatformStaff])
def integrations(request):
    if request.method == "POST":
        if not IsPlatformAdmin().has_permission(request, None):
            return Response({"detail": "Apenas administradores da plataforma podem configurar integrações."}, status=status.HTTP_403_FORBIDDEN)
        if IntegrationConfiguration.objects.filter(
            purpose=request.data.get("purpose"), provider=request.data.get("provider"),
            environment=request.data.get("environment") or "sandbox", organization_id=request.data.get("organization") or None,
        ).exists():
            return Response({"detail": "Já existe uma configuração deste provedor neste ambiente."}, status=status.HTTP_409_CONFLICT)
        configuration = management.save(data=request.data, user=request.user)
        _audit(request, configuration, "integration.created", f"Integração {configuration.display_name} criada.")
        return Response(management.describe(configuration), status=status.HTTP_201_CREATED)
    queryset = IntegrationConfiguration.objects.select_related("organization").order_by("purpose", "channel", "display_name")
    purpose = request.query_params.get("purpose")
    if purpose:
        queryset = queryset.filter(purpose=purpose)
    return Response([management.describe(item) for item in queryset])


@api_view(["PATCH"])
@permission_classes([IsPlatformAdmin])
def integration_detail(request, configuration_id):
    configuration = IntegrationConfiguration.objects.select_related("organization").filter(pk=configuration_id).first()
    if configuration is None:
        return Response({"detail": "Integração não encontrada."}, status=status.HTTP_404_NOT_FOUND)
    changed_secrets = sorted(key for key, value in dict(request.data.get("secrets") or {}).items() if str(value).strip())
    configuration = management.save(data=request.data, user=request.user, instance=configuration)
    _audit(request, configuration, "integration.updated", f"Integração {configuration.display_name} atualizada.",
           secrets_changed=changed_secrets, secrets_cleared=list(request.data.get("clear_secrets") or []))
    return Response(management.describe(configuration))


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def integration_test(request, configuration_id):
    configuration = IntegrationConfiguration.objects.select_related("organization").filter(pk=configuration_id).first()
    if configuration is None:
        return Response({"detail": "Integração não encontrada."}, status=status.HTTP_404_NOT_FOUND)
    healthy, message = management.test(configuration)
    _audit(request, configuration, "integration.tested", f"Teste de conexão de {configuration.display_name}.", healthy=healthy)
    return Response({"healthy": healthy, "message": message, "configuration": management.describe(configuration)})


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def integration_test_email(request, configuration_id):
    configuration = IntegrationConfiguration.objects.select_related("organization").filter(pk=configuration_id).first()
    if configuration is None:
        return Response({"detail": "Integração não encontrada."}, status=status.HTTP_404_NOT_FOUND)
    to = str(request.data.get("to") or "").strip()
    try:
        validate_email(to)
    except DjangoValidationError:
        return Response({"to": "Informe um e-mail válido."}, status=status.HTTP_400_BAD_REQUEST)
    sent, message, reason = management.send_test_email(configuration, to)
    _audit(request, configuration, "integration.test_email", f"E-mail de teste de {configuration.display_name}.", sent=sent, reason=reason)
    return Response({"sent": sent, "message": message, "reason": reason}, status=status.HTTP_200_OK if sent else status.HTTP_502_BAD_GATEWAY)


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def integration_operations(request):
    queryset = IntegrationOperation.objects.select_related("organization").order_by("-created_at")
    for param in ("purpose", "provider", "status", "channel"):
        value = request.query_params.get(param)
        if value:
            queryset = queryset.filter(**{param: value})
    if request.query_params.get("organization"):
        queryset = queryset.filter(organization_id=request.query_params["organization"])
    rows = queryset[:OPERATION_LIMIT]
    return Response([
        {
            "id": str(row.pk), "created_at": row.created_at, "completed_at": row.completed_at, "purpose": row.purpose,
            "provider": row.provider, "channel": row.channel, "operation": row.operation, "status": row.status,
            "status_display": row.get_status_display(), "reason": row.reason, "detail": row.detail, "attempts": row.attempts,
            "latency_ms": row.latency_ms, "external_reference": row.external_reference, "source_type": row.source_type,
            "organization": {"id": str(row.organization_id), "name": row.organization.name} if row.organization_id else None,
        }
        for row in rows
    ])


@api_view(["GET", "PATCH"])
@permission_classes([IsPlatformStaff])
def organization_payment_gateway(request, organization_id):
    """Gateway of one organization's next invoices (empty = platform default)."""
    from django.db import transaction

    from apps.billing.gateways.registry import enabled_methods_for
    from apps.billing.models import PaymentGatewayConfiguration, Subscription

    subscription = Subscription.objects.select_related("organization", "payment_gateway").filter(organization_id=organization_id).first()
    if subscription is None:
        return Response({"detail": "Organização sem assinatura."}, status=status.HTTP_404_NOT_FOUND)
    if request.method == "PATCH":
        if not IsPlatformAdmin().has_permission(request, None):
            return Response({"detail": "Apenas administradores da plataforma alteram o gateway."}, status=status.HTTP_403_FORBIDDEN)
        from .organization_batches import change_gateway

        if "payment_reminder_enabled" in request.data or "payment_reminder_days" in request.data:
            try:
                days = int(request.data.get("payment_reminder_days", subscription.payment_reminder_days))
            except (TypeError, ValueError):
                days = 0
            if not 1 <= days <= 30:
                return Response({"payment_reminder_days": "Informe de 1 a 30 dias."}, status=status.HTTP_400_BAD_REQUEST)
            subscription.payment_reminder_enabled = bool(request.data.get("payment_reminder_enabled", subscription.payment_reminder_enabled))
            subscription.payment_reminder_days = days
            subscription.save(update_fields=["payment_reminder_enabled", "payment_reminder_days", "updated_at"])
            record_platform_action(request=request, action="billing.invoice_reminder_changed", organization=subscription.organization,
                                   object_type="Subscription", object_id=subscription.pk, description="Aviso de cobrança por e-mail atualizado.",
                                   extra_data={"enabled": subscription.payment_reminder_enabled, "days": days})
        if "payment_gateway" in request.data:
            gateway = request.data.get("payment_gateway") or None
            if gateway and not PaymentGatewayConfiguration.objects.filter(pk=gateway, is_enabled=True).exists():
                return Response({"payment_gateway": "Escolha um gateway habilitado."}, status=status.HTTP_400_BAD_REQUEST)
            with transaction.atomic():
                result, message = change_gateway(subscription.organization, gateway)
            record_platform_action(request=request, action="billing.organization_gateway_changed", organization=subscription.organization,
                                   object_type="Subscription", object_id=subscription.pk, description=message, extra_data={"payment_gateway": gateway, "result": result})
        subscription.refresh_from_db()
    gateways = PaymentGatewayConfiguration.objects.filter(is_enabled=True).order_by("display_name")
    return Response({
        "payment_gateway": str(subscription.payment_gateway_id) if subscription.payment_gateway_id else None,
        "payment_methods": list(enabled_methods_for(subscription.organization)),
        "payment_reminder_enabled": subscription.payment_reminder_enabled, "payment_reminder_days": subscription.payment_reminder_days,
        "options": [{"id": str(item.pk), "display_name": item.display_name, "is_default": item.is_default, "methods": (item.options or {}).get("methods", [])} for item in gateways],
    })
