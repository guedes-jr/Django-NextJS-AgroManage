# Backend Guide

Read this document only for backend/Django/DRF tasks.

## Location

Backend source lives under `backend/`.

The project is organized around Django apps/domains such as accounts, organizations, farms, livestock, crops, inventory, finance, reports, tasks and audit. Confirm the current directory names before changing code.

## Working rules

- Inspect the affected app first; do not scan every Django app.
- Keep HTTP concerns in views/viewsets and serializers.
- Put reusable or non-trivial business logic in the project's service/domain layer.
- Keep reusable/complex read logic in selectors/query helpers where the local app follows that pattern.
- Reuse shared helpers from `backend/common/` when appropriate.
- Preserve organization/tenant boundaries in every query and mutation.
- Avoid N+1 database access.
- Keep serializers explicit about writable/read-only fields.
- Use transactions for multi-write operations that must be atomic.
- Do not silently swallow domain errors.

## Django changes

For model changes:
1. Inspect related model, serializer/service, admin and tests.
2. Create a migration only when schema state changes.
3. Review migration safety before applying it.
4. Update API/types if the public shape changed.

For endpoint changes:
1. Inspect URL/router registration.
2. Inspect serializer and permissions.
3. Inspect service/query path.
4. Update targeted tests.
5. Update `docs/ai/api.md` only for meaningful contract changes.

## Performance

Check for:
- repeated queries in loops,
- missing `select_related`/`prefetch_related`,
- unnecessary `.all()` materialization,
- large unpaginated endpoints,
- expensive annotations repeated per row,
- avoidable serialization work.

Do not optimize speculatively; verify the query path first.

## Security

Never weaken:
- authentication,
- tenant/organization isolation,
- object-level authorization,
- validation,
- audit requirements for critical actions.

Never print or commit secrets.

## External integrations

Every external provider (messaging, e-mail, payments, storage, AI) lives in
`apps/integrations`:

- `base.Provider` plus a contract per purpose in `contracts/` (`MessagingProvider`,
  `PushProvider`, `EmailProvider`, `PaymentProvider`, `StorageProvider`).
- `IntegrationConfiguration` stores one provider per purpose, channel and environment
  (platform default, optional organization override). Secrets are encrypted
  (`set_secrets` / `get_secrets`) and only returned masked.
- `operations.run(idempotency_key=..., provider=..., call=...)` calls the provider at
  most once per key and records `IntegrationOperation` (status, reason, external
  reference, latency). Uncertain outcomes become `unknown` and are never retried
  automatically. `operations.record_skip` records policy blocks without a call.
- `webhooks.receive` deduplicates provider events; `webhooks.is_stale` detects
  out-of-order delivery. `http.request_json` maps 429/4xx/5xx/timeouts to the
  standard errors in `results.py`.
- Recipient selection, consent and role rules stay outside adapters
  (`apps/notifications/policy.py`).

To add a provider: subclass the purpose contract, declare `fields` (use
`depends_on` for fields that apply only to some options, `is_option=True` for the
choices made first, such as payment methods), implement the contract methods and
`test_connection`, decorate the class with `@register` and import the module in
`apps/integrations/providers/__init__.py`. Telegram (`providers/telegram.py`) is the
reference adapter; it falls back to the legacy environment variables until a
configuration is saved. WPPConnect (`providers/wppconnect.py`, transport still in
`common/wppconnect.py`) and SMTP (`providers/smtp.py`) follow the same fallback. Every
e-mail goes through `apps.integrations.mail_backend.IntegrationEmailBackend`, which uses a
saved SMTP integration or `INTEGRATIONS_FALLBACK_EMAIL_BACKEND` (set per settings module).
`INTEGRATIONS_ENVIRONMENT` (default `production`) selects which saved configurations are active.

### Rotating SMTP credentials

1. In `/platform → Integrações → E-mail`, open the active SMTP configuration. Type only the
   fields that change (a blank secret keeps the stored password; saved secrets are shown masked).
2. Click **Testar conexão** (stores result and time on the configuration) and **Enviar teste** to
   a team address (recorded in the platform audit). Fix authentication, certificate or sender
   errors shown by `SMTPProvider.translate` before going on.
3. Revoke the old password at the mail provider only after the test passes. Messages already
   queued use the configuration current at send time; no restart is needed.
4. To move to another server, create a second SMTP configuration, test it and mark it as
   default; the previous one stays disabled for rollback. Removing every saved configuration
   falls back to `INTEGRATIONS_FALLBACK_EMAIL_BACKEND` / Django `EMAIL_*` settings.
5. Never paste credentials in tickets or logs; the operation history keeps only status codes.
