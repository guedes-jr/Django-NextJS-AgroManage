"""Contracts per purpose. Adapters subclass one of these and register in ``registry``."""
from .email import EmailMessage, EmailProvider
from .messaging import Message, MessagingProvider, PushMessage, PushProvider
from .payments import ChargeRequest, ChargeResult, PaymentProvider
from .storage import StorageObject, StorageProvider

__all__ = [
    "ChargeRequest", "ChargeResult", "EmailMessage", "EmailProvider", "Message", "MessagingProvider",
    "PaymentProvider", "PushMessage", "PushProvider", "StorageObject", "StorageProvider",
]
