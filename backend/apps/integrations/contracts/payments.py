"""Payments: Asaas, Efí and future gateways.

``supported_methods`` lists what the adapter can do; the configuration's
``options["methods"]`` lists what is enabled. Only enabled methods are offered.
"""
from abc import abstractmethod
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any, ClassVar

from ..base import Provider

METHODS = (("credit_card", "Cartão de crédito"), ("pix", "Pix"), ("boleto", "Boleto"))


@dataclass(frozen=True)
class ChargeRequest:
    reference: str
    amount: Decimal
    currency: str
    customer: dict[str, Any]
    payment_method: str
    due_date: Any = None
    metadata: dict[str, Any] = field(default_factory=dict)
    idempotency_key: str = ""


@dataclass(frozen=True)
class ChargeResult:
    external_id: str
    status: str
    raw: dict[str, Any] = field(default_factory=dict)


class PaymentProvider(Provider):
    purpose = "payments"
    channel = "payments"
    supported_methods: ClassVar[tuple[str, ...]] = ()

    def enabled_methods(self):
        selected = self.options.get("methods") or []
        return tuple(method for method in self.supported_methods if method in selected)

    @abstractmethod
    def create_charge(self, request: ChargeRequest) -> ChargeResult: ...

    @abstractmethod
    def get_charge(self, external_id: str) -> ChargeResult: ...

    @abstractmethod
    def refund(self, external_id: str, amount: Decimal | None = None) -> ChargeResult: ...

    @abstractmethod
    def payment_options(self, external_id: str, method: str, *, due_date=None) -> dict[str, Any]: ...

    @abstractmethod
    def parse_webhook(self, payload: bytes, headers: dict[str, str]) -> ChargeResult: ...
