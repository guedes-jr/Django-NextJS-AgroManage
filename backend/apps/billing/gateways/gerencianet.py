import hashlib
import json
import re
import tempfile
import base64
import ssl
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from contextlib import contextmanager
from decimal import Decimal

from django.core.cache import cache

from .base import BasePaymentGateway, GatewayChargeRequest, GatewayResult, PaymentGatewayError


class GerencianetGateway(BasePaymentGateway):
    provider_code = "gerencianet"
    display_name = "Gerencianet / Efí"
    credential_fields = ("client_id", "client_secret", "certificate_pem", "private_key_pem", "webhook_secret", "billing_client_id", "billing_client_secret")
    supported_methods = ("pix", "boleto", "credit_card")
    settings_fields = ("pix_key",)
    # Pix uses the Pix API (mTLS certificate); boleto and card use the Cobranças API (own app credentials).
    field_methods = {
        "client_id": ("pix",), "client_secret": ("pix",), "certificate_pem": ("pix",), "private_key_pem": ("pix",),
        "webhook_secret": ("pix",), "pix_key": ("pix",),
        "billing_client_id": ("boleto", "credit_card"), "billing_client_secret": ("boleto", "credit_card"),
    }
    base_urls = {"sandbox": "https://pix-h.api.efipay.com.br", "production": "https://pix.api.efipay.com.br"}
    billing_urls = {"sandbox": "https://cobrancas-h.api.efipay.com.br", "production": "https://cobrancas.api.efipay.com.br"}
    charge_statuses = {
        "new": "pending", "waiting": "pending", "link": "pending", "unpaid": "pending",
        "paid": "succeeded", "settled": "succeeded", "refunded": "refunded",
        "canceled": "cancelled", "expired": "cancelled", "contested": "pending",
    }

    def validate_configuration(self):
        missing = self.missing_fields()
        if missing:
            raise PaymentGatewayError(f"Credenciais ausentes: {', '.join(missing)}")

    @property
    def base_url(self):
        return self.base_urls[self.configuration.environment]

    @contextmanager
    def _certificate_files(self):
        certificate = self.credentials.get("certificate_pem", "").replace("\\n", "\n")
        private_key = self.credentials.get("private_key_pem", "").replace("\\n", "\n")
        with tempfile.NamedTemporaryFile(mode="w", suffix=".pem") as cert_file, tempfile.NamedTemporaryFile(mode="w", suffix=".key") as key_file:
            cert_file.write(certificate); key_file.write(private_key); cert_file.flush(); key_file.flush()
            yield cert_file.name, key_file.name

    def _token(self):
        self.validate_configuration()
        cache_key = f"billing:gateway-token:{self.configuration.id}:{self.configuration.environment}"
        cached = cache.get(cache_key)
        if cached:
            return cached
        with self._certificate_files() as certificate:
            try:
                basic = base64.b64encode(f'{self.credentials["client_id"]}:{self.credentials["client_secret"]}'.encode()).decode()
                body = self._urlopen("POST", "/oauth/token", {"grant_type": "client_credentials"}, certificate, {"Authorization": f"Basic {basic}"})
            except (HTTPError, URLError, OSError, ValueError) as exc:
                raise PaymentGatewayError(f"Falha na autenticação Efí: {exc}") from exc
        token = body.get("access_token")
        if not token:
            raise PaymentGatewayError("A Efí não retornou um token de acesso.")
        cache.set(cache_key, token, max(int(body.get("expires_in", 3600)) - 60, 60))
        return token

    def _request(self, method, path, *, payload=None):
        with self._certificate_files() as certificate:
            try:
                return self._urlopen(method, path, payload, certificate, {"Authorization": f"Bearer {self._token()}"})
            except (HTTPError, URLError, OSError, ValueError) as exc:
                detail = exc.read().decode(errors="replace") if isinstance(exc, HTTPError) else str(exc)
                raise PaymentGatewayError(f"Falha na API Efí: {detail}") from exc

    def _urlopen(self, method, path, payload, certificate, headers):
        context = ssl.create_default_context()
        context.load_cert_chain(certfile=certificate[0], keyfile=certificate[1])
        data = json.dumps(payload).encode() if payload is not None else None
        request = Request(f"{self.base_url}{path}", data=data, method=method, headers={"Content-Type": "application/json", "Accept-Encoding": "identity", **headers})
        with urlopen(request, context=context, timeout=30) as response:
            content = response.read()
        return json.loads(content) if content else {}

    @staticmethod
    def _txid(value):
        clean = re.sub(r"[^a-zA-Z0-9]", "", value or "")
        return clean if 26 <= len(clean) <= 35 else hashlib.sha256((value or "quote").encode()).hexdigest()[:35]

    @staticmethod
    def _status(value):
        return {"ATIVA": "pending", "CONCLUIDA": "succeeded", "REMOVIDA_PELO_USUARIO_RECEBEDOR": "cancelled", "REMOVIDA_PELO_PSP": "cancelled"}.get(value, "pending")

    # --- Cobranças API (boleto and hosted card link) -----------------------------------------
    def _billing_token(self):
        if not self.credentials.get("billing_client_id") or not self.credentials.get("billing_client_secret"):
            raise PaymentGatewayError("Configure as credenciais da API de cobranças da Efí.")
        cache_key = f"billing:gateway-token:{self.configuration.id}:{self.configuration.environment}:cobrancas"
        cached = cache.get(cache_key)
        if cached:
            return cached
        basic = base64.b64encode(f'{self.credentials["billing_client_id"]}:{self.credentials["billing_client_secret"]}'.encode()).decode()
        body = self._billing_call("POST", "/v1/authorize", {"grant_type": "client_credentials"}, {"Authorization": f"Basic {basic}"})
        token = body.get("access_token")
        if not token:
            raise PaymentGatewayError("A Efí não retornou um token da API de cobranças.")
        cache.set(cache_key, token, max(int(body.get("expires_in", 600)) - 60, 60))
        return token

    def _billing_call(self, method, path, payload, headers):
        data = json.dumps(payload).encode() if payload is not None else None
        request = Request(f"{self.billing_urls[self.configuration.environment]}{path}", data=data, method=method,
                          headers={"Content-Type": "application/json", "Accept-Encoding": "identity", **headers})
        try:
            with urlopen(request, timeout=30) as response:
                content = response.read()
        except (HTTPError, URLError, OSError, ValueError) as exc:
            detail = exc.read().decode(errors="replace")[:300] if isinstance(exc, HTTPError) else "Falha de conexão."
            raise PaymentGatewayError(f"Falha na API de cobranças Efí: {detail}") from exc
        return json.loads(content) if content else {}

    def _billing(self, method, path, payload=None):
        body = self._billing_call(method, path, payload, {"Authorization": f"Bearer {self._billing_token()}"})
        return body.get("data", body) if isinstance(body, dict) else {}

    def _items(self, request):
        cents = int((request.amount * 100).quantize(Decimal("1")))
        return [{"name": str(request.metadata.get("description", request.reference))[:255], "value": cents, "amount": 1}]

    @staticmethod
    def _billet_customer(customer):
        document = re.sub(r"\D", "", str(customer.get("document", "")))
        name = str(customer.get("name", "")).strip()[:255]
        if len(document) == 14:
            data = {"juridical_person": {"corporate_name": name, "cnpj": document}}
        elif len(document) == 11:
            data = {"name": name, "cpf": document}
        else:
            raise PaymentGatewayError("O boleto Efí exige CPF ou CNPJ válido da organização.")
        if customer.get("email"):
            data["email"] = str(customer["email"])[:255]
        return data

    def _charge_result(self, data):
        charge_id = str(data.get("charge_id") or data.get("id") or "")
        raw = {**data, "bankSlipUrl": (data.get("pdf") or {}).get("charge") or data.get("billet_link") or "", "invoiceUrl": data.get("payment_url") or data.get("link") or ""}
        return GatewayResult(external_id=charge_id, status=self.charge_statuses.get(str(data.get("status", "")).lower(), "pending"), raw=raw)

    def _create_billing_charge(self, request):
        metadata = {"custom_id": request.reference[:255]}
        if request.metadata.get("notification_url"):
            metadata["notification_url"] = request.metadata["notification_url"]
        due = str(request.metadata.get("due_date") or "")
        if request.payment_method == "boleto":
            payload = {"items": self._items(request), "metadata": metadata,
                       "payment": {"banking_billet": {"customer": self._billet_customer(request.customer), "expire_at": due}}}
            return self._charge_result(self._billing("POST", "/v1/charge/one-step", payload))
        payload = {"items": self._items(request), "metadata": metadata,
                   "settings": {"payment_method": "credit_card", "expire_at": due, "request_delivery_address": False}}
        return self._charge_result(self._billing("POST", "/v1/charge/one-step/link", payload))

    def create_charge(self, request: GatewayChargeRequest) -> GatewayResult:
        if request.payment_method in ("boleto", "credit_card"):
            return self._create_billing_charge(request)
        if request.payment_method != "pix":
            raise PaymentGatewayError("A Efí aceita Pix, boleto ou cartão de crédito.")
        pix_key = self.configuration.settings.get("pix_key")
        if not pix_key:
            raise PaymentGatewayError("Configure a chave PIX do recebedor.")
        txid = self._txid(request.idempotency_key or request.reference)
        payload = {"calendario": {"expiracao": int(request.metadata.get("expiration_seconds", 3600))}, "valor": {"original": f"{request.amount:.2f}"}, "chave": pix_key, "solicitacaoPagador": str(request.metadata.get("description", request.reference))[:140]}
        document = re.sub(r"\D", "", str(request.customer.get("document", ""))); name = str(request.customer.get("name", "")).strip()
        if name and len(document) in (11, 14):
            payload["devedor"] = {"nome": name, "cpf" if len(document) == 11 else "cnpj": document}
        body = self._request("PUT", f"/v2/cob/{txid}", payload=payload)
        return GatewayResult(external_id=body.get("txid", txid), status=self._status(body.get("status")), raw=body)

    @staticmethod
    def _is_billing_charge(external_id):
        # Cobranças charge ids are numeric; Pix txids are 26–35 alphanumeric characters.
        return str(external_id).isdigit()

    def get_charge(self, external_id: str) -> GatewayResult:
        if self._is_billing_charge(external_id):
            return self._charge_result(self._billing("GET", f"/v1/charge/{external_id}"))
        body = self._request("GET", f"/v2/cob/{external_id}")
        return GatewayResult(external_id=body.get("txid", external_id), status=self._status(body.get("status")), raw=body)

    def refund(self, external_id: str, amount: Decimal | None = None) -> GatewayResult:
        if self._is_billing_charge(external_id):
            # Card refunds go through the card endpoint; an unpaid boleto is cancelled instead.
            current = self.get_charge(external_id)
            if current.status == "succeeded":
                payload = {"amount": int((amount * 100).quantize(Decimal("1")))} if amount is not None else None
                self._billing("POST", f"/v1/charge/card/{external_id}/refund", payload)
                return GatewayResult(external_id=external_id, status="refunded", raw={})
            self._billing("PUT", f"/v1/charge/{external_id}/cancel")
            return GatewayResult(external_id=external_id, status="cancelled", raw={})
        if amount is None:
            raise PaymentGatewayError("Informe o valor da devolução PIX.")
        refund_id = hashlib.sha256(f"{external_id}:{amount:.2f}".encode()).hexdigest()[:35]
        body = self._request("PUT", f"/v2/pix/{external_id}/devolucao/{refund_id}", payload={"valor": f"{amount:.2f}"})
        return GatewayResult(external_id=body.get("id", refund_id), status="refunded" if body.get("status") == "DEVOLVIDO" else "pending", raw=body)

    def payment_options(self, external_id, method, *, due_date=None):
        if method in ("boleto", "credit_card"):
            if not self._is_billing_charge(external_id):
                raise PaymentGatewayError("Esta cobrança foi criada para Pix. Fale com o suporte para trocar a forma de pagamento.")
            data = self._billing("GET", f"/v1/charge/{external_id}")
            if method == "boleto":
                if due_date and str(data.get("status", "")).lower() in ("waiting", "unpaid") and str((data.get("payment") or {}).get("banking_billet", {}).get("expire_at", "")) < str(due_date):
                    self._billing("PUT", f"/v1/charge/{external_id}/billet", {"expire_at": str(due_date)})
                    data = self._billing("GET", f"/v1/charge/{external_id}")
                billet = (data.get("payment") or {}).get("banking_billet") or {}
                return {"method": "boleto", "barcode": billet.get("barcode", ""), "pdf_url": (billet.get("pdf") or {}).get("charge") or billet.get("link", ""),
                        "due_date": billet.get("expire_at", ""), "payment_url": billet.get("link", "")}
            return {"method": "credit_card", "payment_url": data.get("payment_url") or (data.get("link") or "")}
        if method != "pix":
            raise PaymentGatewayError("Forma de pagamento não suportada pela Efí.")
        body = self._request("GET", f"/v2/cob/{external_id}")
        if not body.get("pixCopiaECola"):
            raise PaymentGatewayError("A cobrança PIX não está mais disponível. Fale com o suporte.")
        return {"method": "pix", "pix_copy_paste": body["pixCopiaECola"], "pix_qr_image": "", "expires_at": ""}

    def parse_webhook(self, payload: bytes, headers: dict[str, str]) -> GatewayResult:
        from urllib.parse import parse_qs

        # Cobranças send only a notification token; the change is read back from the API with our
        # credentials, so a forged token cannot settle a charge.
        token = (parse_qs(payload.decode(errors="replace")).get("notification") or [""])[0] if payload.startswith(b"notification=") else ""
        if token:
            events = self._billing("GET", f"/v1/notification/{re.sub(r'[^A-Za-z0-9-]', '', token)}")
            events = events if isinstance(events, list) else []
            if not events:
                raise PaymentGatewayError("Notificação Efí sem eventos.")
            last = events[-1]
            charge_id = str((last.get("identifiers") or {}).get("charge_id") or "")
            status = self.charge_statuses.get(str((last.get("status") or {}).get("current", "")).lower(), "pending")
            return GatewayResult(external_id=charge_id, status=status, raw={"events": len(events)})
        try:
            body = json.loads(payload); pix = body.get("pix", [])[0]
        except (json.JSONDecodeError, IndexError, KeyError, TypeError) as exc:
            raise PaymentGatewayError("Webhook PIX inválido.") from exc
        return GatewayResult(external_id=pix.get("txid") or pix.get("endToEndId", ""), status="succeeded", raw=body)
