"""Tokenized Asaas cards and explicit payments of existing invoices."""
import hashlib
from decimal import Decimal, InvalidOperation
from ipaddress import ip_address

from django.conf import settings
from django.db import transaction
from django.views.decorators.debug import sensitive_variables

from apps.integrations.secrets import decrypt_mapping, encrypt_mapping

from .gateways.asaas import AsaasGateway, CardPaymentDeclined
from .gateways.base import PaymentGatewayError
from .gateways.registry import enabled_methods, gateway_for
from .models import Invoice, Payment, SavedPaymentCard, Subscription
from .recurring import _customer, apply_gateway_status, charge_invoice


def card_gateway(organization):
    if not hasattr(organization, "subscription"):
        return None
    try:
        gateway = gateway_for(organization)
        if (
            isinstance(gateway, AsaasGateway)
            and "credit_card" in enabled_methods(gateway)
            and (gateway.configuration.environment == "sandbox" or settings.BILLING_ASAAS_CARD_REGISTRATION_ENABLED)
        ):
            return gateway
    except PaymentGatewayError:
        pass
    return None


def cards_for(organization, gateway):
    return SavedPaymentCard.objects.filter(organization=organization, gateway_id=gateway.configuration.pk)


def card_info(card):
    return {
        "id": str(card.pk), "last_four": card.last_four, "brand": card.brand,
        "is_default": card.is_default, "last_used_at": card.last_used_at,
    }


@sensitive_variables("data", "token", "result")
def register_card(organization, gateway, data, remote_ip):
    try:
        ip = str(ip_address(remote_ip))
    except ValueError:
        raise CardPaymentDeclined("Não foi possível identificar o endereço da conexão.") from None
    from .recurring import MISSING_DOCUMENT, has_billing_document

    if not has_billing_document(organization):
        raise CardPaymentDeclined(MISSING_DOCUMENT)
    customer_id = gateway._customer_id(_customer(organization), str(organization.pk))
    result = gateway.tokenize_card(customer_id, data, ip)
    token = result.get("creditCardToken")
    if not isinstance(token, str) or not token or len(token) > 1024:
        raise PaymentGatewayError("O Asaas não retornou um cartão reutilizável.")
    brand = result.get("creditCardBrand")
    brand = brand[:32] if isinstance(brand, str) and brand.replace("_", "").replace(" ", "").isalpha() else ""
    with transaction.atomic():
        Subscription.objects.select_for_update().get(organization=organization)
        cards = cards_for(organization, gateway)
        card, _ = cards.get_or_create(
            token_fingerprint=hashlib.sha256(token.encode()).hexdigest(),
            defaults={
                "organization": organization, "gateway_id": gateway.configuration.pk, "customer_id": customer_id, "last_four": data["number"][-4:],
                "brand": brand, "encrypted_token": encrypt_mapping({"token": token}),
                "is_default": not cards.filter(is_default=True).exists(),
            },
        )
    return card


@transaction.atomic
def set_default_card(organization, gateway, card_id):
    Subscription.objects.select_for_update().get(organization=organization)
    cards = cards_for(organization, gateway)
    card = cards.get(pk=card_id)
    cards.filter(is_default=True).exclude(pk=card_id).update(is_default=False)
    card.is_default = True
    card.save(update_fields=["is_default", "updated_at"])
    return card


@transaction.atomic
def remove_card(organization, gateway, card_id):
    Subscription.objects.select_for_update().get(organization=organization)
    cards = cards_for(organization, gateway)
    card = cards.select_for_update().get(pk=card_id)
    if Payment.objects.filter(
        organization=organization, status=Payment.Status.PENDING, metadata__saved_card_pending=str(card.pk),
    ).exists():
        raise CardPaymentDeclined("Aguarde a confirmação do pagamento antes de remover este cartão.")
    was_default = card.is_default
    card.delete()
    if was_default:
        replacement = cards.first()
        if replacement:
            replacement.is_default = True
            replacement.save(update_fields=["is_default", "updated_at"])


def _payable(invoice):
    return invoice.status in {Invoice.Status.OPEN, Invoice.Status.OVERDUE} and invoice.amount_due > 0


@transaction.atomic
def _reserve_invoice(organization, invoice_id, gateway):
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id, organization=organization)
    if not _payable(invoice):
        return None
    payment = charge_invoice(invoice, method="credit_card")
    if not payment or payment.provider != gateway.provider_code or not payment.external_id:
        raise CardPaymentDeclined("Não há uma cobrança Asaas disponível para esta fatura.")
    return payment


@transaction.atomic
def _reserve_card_attempt(payment, card):
    payment = Payment.objects.select_for_update().get(pk=payment.pk)
    invoice = Invoice.objects.select_for_update().get(pk=payment.invoice_id)
    if payment.status != Payment.Status.PENDING or not _payable(invoice) or payment.amount != invoice.amount_due:
        return False
    if payment.metadata.get("saved_card_pending"):
        return False
    if not SavedPaymentCard.objects.select_for_update().filter(pk=card.pk, organization_id=payment.organization_id).exists():
        raise CardPaymentDeclined("Este cartão já foi removido.")
    payment.metadata = {**payment.metadata, "saved_card_pending": str(card.pk)}
    payment.save(update_fields=["metadata", "updated_at"])
    return True


def _clear_card_attempt(payment):
    with transaction.atomic():
        row = Payment.objects.select_for_update().get(pk=payment.pk)
        row.metadata.pop("saved_card_pending", None)
        row.save(update_fields=["metadata", "updated_at"])


def pay_invoice_with_card(organization, gateway, invoice_id, card, expected_amount):
    token = decrypt_mapping(card.encrypted_token).get("token")
    if not token:
        raise CardPaymentDeclined("Cartão indisponível. Cadastre-o novamente.")
    payment = _reserve_invoice(organization, invoice_id, gateway)
    if payment is None:
        return "paid" if Invoice.objects.filter(pk=invoice_id, organization=organization, status=Invoice.Status.PAID).exists() else "closed"

    current = gateway.get_charge(payment.external_id)
    if current.raw.get("customer") != card.customer_id:
        raise CardPaymentDeclined("Este cartão não pertence ao cliente vinculado à fatura.")
    if current.status != "pending":
        apply_gateway_status(payment.provider, payment.external_id, current.status)
        return "paid" if current.status == "succeeded" else "closed"
    try:
        amount_matches = Decimal(str(current.raw.get("value"))) == payment.invoice.amount_due == payment.amount == expected_amount
    except (InvalidOperation, ValueError):
        amount_matches = False
    if not amount_matches:
        raise CardPaymentDeclined("O valor da cobrança precisa ser atualizado antes do pagamento.")
    if not _reserve_card_attempt(payment, card):
        return "paid" if Invoice.objects.filter(pk=invoice_id, organization=organization, status=Invoice.Status.PAID).exists() else "pending"
    if current.raw.get("billingType") in {"PIX", "BOLETO"}:
        try:
            gateway.payment_options(payment.external_id, "credit_card")
        except PaymentGatewayError:
            _clear_card_attempt(payment)
            raise
    try:
        result = gateway.pay_with_token(payment.external_id, token)
    except CardPaymentDeclined:
        _clear_card_attempt(payment)
        raise
    except PaymentGatewayError:
        # An uncertain outcome is reconciled with the existing charge before any further charge attempt.
        return "pending"

    if result.status != "pending":
        apply_gateway_status(payment.provider, payment.external_id, result.status)
        _clear_card_attempt(payment)
    return "paid" if result.status == "succeeded" else "pending" if result.status == "pending" else "closed"
