"""Secret storage and masking shared by every integration.

The cipher matches the one already used by payment gateways and AI providers, so
existing encrypted values can be moved into ``IntegrationConfiguration`` unchanged.
"""
import base64
import hashlib
import json
import re

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def cipher():
    digest = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_mapping(values):
    clean = {str(key): str(value).strip() for key, value in (values or {}).items() if str(value).strip()}
    return cipher().encrypt(json.dumps(clean).encode()).decode("ascii") if clean else ""


def decrypt_mapping(token):
    if not token:
        return {}
    try:
        return json.loads(cipher().decrypt(token.encode("ascii")).decode())
    except (InvalidToken, ValueError, json.JSONDecodeError):
        return {}


def mask(value, visible=4):
    """Keep only the last characters of a secret for display (``••••abcd``)."""
    text = str(value or "")
    if not text:
        return ""
    return "••••" + text[-visible:] if len(text) > visible * 2 else "••••"


_SENSITIVE = re.compile(
    r"(?i)(bearer\s+|token[=:]\s*|key[=:]\s*|password[=:]\s*|secret[=:]\s*|/bot)[A-Za-z0-9._:\-]{6,}"
)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE = re.compile(r"\+?\d[\d\s().-]{8,}\d")


def redact(text, limit=500):
    """Remove tokens, e-mail addresses and phone numbers from provider messages before storing them."""
    value = _SENSITIVE.sub(lambda match: match.group(1) + "••••", str(text or ""))
    value = _EMAIL.sub("••••@••••", value)
    value = _PHONE.sub("••••", value)
    return value[:limit]
