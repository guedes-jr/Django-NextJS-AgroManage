"""Registered provider adapters. Importing this module registers every adapter."""
from apps.billing import gateways  # noqa: F401  (Asaas, Efí)

from . import expo_push, google_drive, meta_whatsapp, smtp, telegram, web_push, wppconnect  # noqa: F401
from ..contracts import ai  # noqa: F401,E402  (AI providers: catalog, schema and operation history)
