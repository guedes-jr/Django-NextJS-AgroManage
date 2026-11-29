"""JSON over HTTP with timeouts and standard error mapping.

* ``429`` → :class:`RateLimited` with ``Retry-After``.
* other ``4xx`` → :class:`DefinitiveFailure` (the request was rejected).
* ``5xx``, timeouts and dropped connections → :class:`UncertainOutcome`.
* failures before the request is sent (DNS, refused connection) → :class:`IntegrationError`.
"""
import json
import socket
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from .results import DefinitiveFailure, IntegrationError, RateLimited, UncertainOutcome
from .secrets import redact

DEFAULT_TIMEOUT = 15


def _retry_after(headers):
    try:
        return max(int(float((headers or {}).get("Retry-After", "60"))), 1)
    except (TypeError, ValueError):
        return 60


def _body(raw):
    if not raw:
        return {}
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return {"raw": redact(raw[:300].decode("utf-8", "replace"))}


def request_json(method, url, *, payload=None, headers=None, timeout=DEFAULT_TIMEOUT, opener=urlopen):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = Request(url, data=data, method=method, headers={"Accept": "application/json", **({"Content-Type": "application/json"} if data else {}), **(headers or {})})
    try:
        with opener(request, timeout=timeout) as response:
            return response.status, _body(response.read())
    except HTTPError as exc:
        body = _body(exc.read() if hasattr(exc, "read") else b"")
        detail = redact(json.dumps(body, ensure_ascii=False)[:300]) if body else f"HTTP {exc.code}"
        if exc.code == 429:
            error = RateLimited(detail, retry_after=_retry_after(exc.headers))
        elif 400 <= exc.code < 500:
            error = DefinitiveFailure(detail, reason=f"http_{exc.code}")
        else:
            error = UncertainOutcome(detail, reason=f"http_{exc.code}")
        # Adapters read provider-specific fields (e.g. Telegram's retry_after) from the body.
        error.status_code, error.body = exc.code, body
        raise error from exc
    except (TimeoutError, socket.timeout) as exc:
        raise UncertainOutcome("Tempo limite excedido.", reason="timeout") from exc
    except URLError as exc:
        reason = getattr(exc, "reason", None)
        if isinstance(reason, (TimeoutError, socket.timeout)):
            raise UncertainOutcome("Tempo limite excedido.", reason="timeout") from exc
        raise IntegrationError("Não foi possível conectar ao provedor.", reason="connection_error") from exc
    except (HTTPException, ConnectionResetError, OSError) as exc:
        raise UncertainOutcome("Conexão interrompida.", reason="connection_lost") from exc
