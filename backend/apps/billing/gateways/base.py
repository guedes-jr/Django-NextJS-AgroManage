from abc import abstractmethod
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from apps.integrations.contracts.payments import METHODS, PaymentProvider
from apps.integrations.fields import Field


@dataclass(frozen=True)
class GatewayChargeRequest:
    reference: str
    amount: Decimal
    currency: str
    customer: dict[str, Any]
    payment_method: str
    metadata: dict[str, Any] = field(default_factory=dict)
    idempotency_key: str = ""


@dataclass(frozen=True)
class GatewayResult:
    external_id: str
    status: str
    raw: dict[str, Any] = field(default_factory=dict)


class PaymentGatewayError(Exception):
    pass


FIELD_LABELS = {
    "api_key": "Chave de API", "webhook_token": "Token do webhook", "client_id": "Client ID",
    "client_secret": "Client Secret", "certificate_pem": "Certificado (PEM)", "private_key_pem": "Chave privada (PEM)",
    "webhook_secret": "Segredo do webhook", "pix_key": "Chave Pix recebedora",
}
METHOD_LABELS = dict(METHODS)


class BasePaymentGateway(PaymentProvider):
    """Payment gateway on the shared payments contract (``apps.integrations``)."""

    provider_code = "base"
    display_name = "Gateway base"
    credential_fields: tuple[str, ...] = ()
    supported_methods: tuple[str, ...] = ()
    # Non-secret settings required before the gateway can become the default (e.g. receiver PIX key).
    settings_fields: tuple[str, ...] = ()
    # Fields used only by some methods: {"pix_key": ("pix",)}.
    field_methods: dict[str, tuple[str, ...]] = {}

    def __init_subclass__(cls, **kwargs):
        super().__init_subclass__(**kwargs)
        cls.code = cls.provider_code
        methods = tuple((method, METHOD_LABELS[method]) for method in cls.supported_methods if method in METHOD_LABELS)
        cls.fields = (
            Field("methods", "Modalidades habilitadas", kind="multiselect", is_option=True, choices=methods),
            *(Field(key, FIELD_LABELS.get(key, key), kind="secret", depends_on={"methods": cls.field_methods[key]} if key in cls.field_methods else {}) for key in cls.credential_fields),
            *(Field(key, FIELD_LABELS.get(key, key), depends_on={"methods": cls.field_methods[key]} if key in cls.field_methods else {}) for key in cls.settings_fields),
        )

    def __init__(self, configuration):
        super().__init__(configuration)
        self.credentials = self.secrets

    def validate_configuration(self):
        missing = [field for field in self.credential_fields if not self.credentials.get(field)]
        if missing:
            raise PaymentGatewayError(f"Credenciais ausentes: {', '.join(missing)}")

    @abstractmethod
    def create_charge(self, request: GatewayChargeRequest) -> GatewayResult:
        raise NotImplementedError

    @abstractmethod
    def get_charge(self, external_id: str) -> GatewayResult:
        raise NotImplementedError

    @abstractmethod
    def refund(self, external_id: str, amount: Decimal | None = None) -> GatewayResult:
        raise NotImplementedError

    def payment_options(self, external_id: str, method: str, *, due_date=None) -> dict[str, Any]:
        """How to pay an existing charge with ``method`` (pix, boleto, credit_card): links and codes
        shown on the payment page. ``due_date`` renews an expired charge (segunda via)."""
        raise PaymentGatewayError("Este gateway não oferece esta forma de pagamento.")

    @abstractmethod
    def parse_webhook(self, payload: bytes, headers: dict[str, str]) -> GatewayResult:
        raise NotImplementedError
