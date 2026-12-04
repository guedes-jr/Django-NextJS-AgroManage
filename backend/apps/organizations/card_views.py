from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from rest_framework.decorators import api_view, parser_classes, permission_classes, throttle_classes
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.billing.card_serializers import CardRegistrationSerializer, CardSelectionSerializer
from apps.billing.gateways.asaas import CardPaymentDeclined
from apps.billing.gateways.base import PaymentGatewayError
from apps.billing.models import Invoice, SavedPaymentCard
from apps.billing.saved_cards import card_gateway, card_info, cards_for, pay_invoice_with_card, register_card, remove_card, set_default_card
from common.permissions import IsTenantAccessAllowed


def _organization(request, *, admin_only=False):
    organization = getattr(request.user, "organization", None)
    roles = ("admin",) if admin_only else ("admin", "manager")
    if organization is None or request.user.role not in roles:
        raise PermissionDenied("Você não tem permissão para esta operação com cartões.")
    return organization


def _gateway(organization):
    gateway = card_gateway(organization)
    if gateway is None:
        raise NotFound("O cadastro de cartões não está disponível no gateway da organização.")
    return gateway


@never_cache
@sensitive_post_parameters()
@api_view(["GET", "POST"])
@permission_classes([IsTenantAccessAllowed])
@parser_classes([JSONParser])
@throttle_classes([ScopedRateThrottle])
@sensitive_variables("serializer")
def subscription_cards(request):
    organization = _organization(request, admin_only=request.method == "POST")
    if request.method == "GET":
        gateway = card_gateway(organization)
        cards = cards_for(organization, gateway).order_by("-is_default", "-created_at") if gateway else []
        return Response({"available": gateway is not None, "cards": [card_info(card) for card in cards]})
    gateway = _gateway(organization)
    if gateway.configuration.environment == "production" and not request.is_secure():
        return Response({"detail": "O cadastro de cartões em produção exige HTTPS."}, status=400)
    serializer = CardRegistrationSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
    remote_ip = forwarded_for.split(",")[0].strip() if forwarded_for else request.META.get("REMOTE_ADDR", "")
    try:
        card = register_card(organization, gateway, serializer.validated_data, remote_ip)
    except CardPaymentDeclined as error:
        return Response({"detail": str(error)}, status=400)
    except PaymentGatewayError:
        return Response({"detail": "Não foi possível cadastrar o cartão no Asaas."}, status=503)
    return Response(card_info(card), status=201)


@api_view(["PUT"])
@permission_classes([IsTenantAccessAllowed])
@throttle_classes([ScopedRateThrottle])
def subscription_default_card(request, card_id):
    organization = _organization(request, admin_only=True)
    gateway = _gateway(organization)
    try:
        card = set_default_card(organization, gateway, card_id)
    except SavedPaymentCard.DoesNotExist:
        raise NotFound("Cartão não encontrado.") from None
    return Response(card_info(card))


@api_view(["DELETE"])
@permission_classes([IsTenantAccessAllowed])
@throttle_classes([ScopedRateThrottle])
def subscription_remove_card(request, card_id):
    organization = _organization(request, admin_only=True)
    gateway = _gateway(organization)
    try:
        remove_card(organization, gateway, card_id)
    except SavedPaymentCard.DoesNotExist:
        raise NotFound("Cartão não encontrado.") from None
    except CardPaymentDeclined as error:
        return Response({"detail": str(error)}, status=409)
    return Response(status=204)


@api_view(["POST"])
@permission_classes([IsTenantAccessAllowed])
@throttle_classes([ScopedRateThrottle])
def invoice_saved_card_payment(request, invoice_id):
    organization = _organization(request)
    gateway = _gateway(organization)
    get_object_or_404(Invoice.objects.only("id"), pk=invoice_id, organization=organization)
    serializer = CardSelectionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    card = get_object_or_404(cards_for(organization, gateway), pk=serializer.validated_data["card_id"])
    try:
        result = pay_invoice_with_card(organization, gateway, invoice_id, card, serializer.validated_data["expected_amount"])
    except CardPaymentDeclined as error:
        return Response({"detail": str(error)}, status=400)
    except PaymentGatewayError:
        return Response({"detail": "Não foi possível consultar a cobrança no Asaas."}, status=503)
    if result == "closed":
        return Response({"detail": "Esta fatura não pode ser paga."}, status=409)
    return Response({"status": result}, status=202 if result == "pending" else 200)


subscription_cards.cls.throttle_scope = "saved_cards"
subscription_default_card.cls.throttle_scope = "saved_cards"
subscription_remove_card.cls.throttle_scope = "saved_cards"
invoice_saved_card_payment.cls.throttle_scope = "invoice_payment"
