"""E-mail: SMTP first, with room for API providers."""
from abc import abstractmethod
from dataclasses import dataclass

from ..base import Provider
from ..results import OperationResult


@dataclass(frozen=True)
class EmailMessage:
    to: tuple[str, ...]
    subject: str
    text: str
    html: str = ""
    reply_to: str = ""


class EmailProvider(Provider):
    purpose = "email"
    channel = "email"

    @abstractmethod
    def send(self, message: EmailMessage) -> OperationResult:
        """Send one e-mail. Content and addresses are never written to logs."""
