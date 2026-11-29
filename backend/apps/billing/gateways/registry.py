from apps.integrations.registry import registry as integration_registry

from .base import BasePaymentGateway, PaymentGatewayError
from .asaas import AsaasGateway
from .gerencianet import GerencianetGateway


class PaymentGatewayRegistry:
    def __init__(self):
        self._gateways: dict[str, type[BasePaymentGateway]] = {}

    def register(self, gateway_class: type[BasePaymentGateway]):
        self._gateways[gateway_class.provider_code] = gateway_class
        return gateway_class

    def get_class(self, provider):
        try:
            return self._gateways[provider]
        except KeyError as exc:
            raise PaymentGatewayError(f'Gateway "{provider}" não registrado.') from exc

    def create(self, configuration):
        return self.get_class(configuration.provider)(configuration)

    def catalog(self):
        return [{"provider": code, "display_name": cls.display_name, "credential_fields": cls.credential_fields, "supported_methods": cls.supported_methods, "settings_fields": cls.settings_fields} for code, cls in self._gateways.items()]


gateway_registry = PaymentGatewayRegistry()
for _gateway in (GerencianetGateway, AsaasGateway):
    gateway_registry.register(_gateway)
    # Same adapters in the shared catalog used by /platform → Integrações.
    integration_registry.register(_gateway)


def get_default_gateway():
    from ..models import PaymentGatewayConfiguration

    configuration = PaymentGatewayConfiguration.objects.filter(is_default=True, is_enabled=True).first()
    if not configuration:
        raise PaymentGatewayError("Nenhum gateway de pagamento padrão está habilitado.")
    return gateway_registry.create(configuration)


def gateway_for(organization):
    """Gateway of an organization: its own assignment when enabled, else the platform default."""
    from ..models import PaymentGatewayConfiguration

    subscription = getattr(organization, "subscription", None) if organization is not None else None
    assigned = getattr(subscription, "payment_gateway", None)
    if assigned is not None and assigned.is_enabled and assigned.purpose == "payments":
        return gateway_registry.create(PaymentGatewayConfiguration.objects.get(pk=assigned.pk))
    return get_default_gateway()


def enabled_methods(gateway):
    """Methods offered to customers: enabled in the configuration and supported by the adapter.
    Boleto, Pix and card only; the generic "any" (customer picks on the gateway page) is never offered."""
    selected = (gateway.configuration.options or {}).get("methods")
    supported = [method for method in gateway.supported_methods if method != "any"]
    if selected is None:
        return tuple(supported)
    return tuple(method for method in supported if method in selected)


def enabled_methods_for(organization):
    try:
        return enabled_methods(gateway_for(organization))
    except PaymentGatewayError:
        return ()

