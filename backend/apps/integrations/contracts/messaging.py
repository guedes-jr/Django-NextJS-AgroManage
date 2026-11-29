"""Messaging: WhatsApp (WPPConnect, Meta Cloud API), Telegram, SMS and push.

Channel and provider are separate: ``channel`` is what the user opts into (whatsapp,
telegram, push), ``code`` is who delivers it. Two providers may serve the same channel.
"""
from abc import abstractmethod
from dataclasses import dataclass, field
from typing import Any

from ..base import Provider
from ..results import OperationResult


@dataclass(frozen=True)
class Message:
    destination: str           # phone, chat id or device token, already resolved by the caller
    text: str = ""
    template: str = ""         # approved template name (Meta) when required
    language: str = "pt_BR"
    variables: tuple[str, ...] = ()
    link: str = ""
    metadata: dict[str, Any] = field(default_factory=dict)


class MessagingProvider(Provider):
    purpose = "messaging"
    supports_templates = False

    @abstractmethod
    def send(self, message: Message) -> OperationResult:
        """Send one message. Raise :mod:`..results` errors; never retry internally."""

    def parse_status_event(self, payload: dict) -> list[dict]:
        """Translate a provider webhook into ``[{event_id, external_reference, status, occurred_at}]``."""
        return []


@dataclass(frozen=True)
class PushMessage:
    token: str
    title: str
    body: str
    data: dict[str, Any] = field(default_factory=dict)
    badge: int | None = None
    channel_id: str = ""
    priority: str = "default"
    ttl: int | None = None


class PushProvider(MessagingProvider):
    channel = "push"
    batch_size = 100

    def send(self, message):
        return self.send_batch([message])[0]

    @abstractmethod
    def send_batch(self, messages: list[PushMessage]) -> list[OperationResult]:
        """Return one result per message, in order. ``external_reference`` holds the ticket."""

    def fetch_receipts(self, references: list[str]) -> dict[str, OperationResult]:
        """Final results for previously accepted tickets (two-step confirmation)."""
        return {}
