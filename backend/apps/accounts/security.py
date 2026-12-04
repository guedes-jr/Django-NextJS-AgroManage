"""Account-scoped session records and RFC 6238 authenticator verification."""
import base64
import hmac
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone as utc

from django.core import signing
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.settings import api_settings

from apps.integrations.secrets import decrypt_mapping, encrypt_mapping

from .security_models import AccountSecurity, AccountSecurityEvent, AccountSession

CHALLENGE_SALT = "accounts.login.authenticator"
CHALLENGE_TTL = 300
REAUTH_WINDOW = timedelta(minutes=10)


def device_info(request):
    agent = request.headers.get("User-Agent", "")[:512].lower()
    devices = (("android", "Android"), ("iphone", "iOS"), ("ipad", "iOS"), ("windows", "Windows"), ("macintosh", "macOS"), ("linux", "Linux"))
    browsers = (("edg", "Edge"), ("opr", "Opera"), ("firefox", "Firefox"), ("fxios", "Firefox"), ("chrome", "Chrome"), ("crios", "Chrome"), ("safari", "Safari"), ("okhttp", "App"), ("fazenda", "App"))
    return {
        "device": next((name for marker, name in devices if marker in agent), ""),
        "browser": next((name for marker, name in browsers if marker in agent), ""),
    }


def record_event(user, kind, request):
    AccountSecurityEvent.objects.create(user=user, kind=kind, **device_info(request))


def new_session(user, refresh, request, challenge_id=None):
    now = timezone.now()
    session = AccountSession.objects.create(
        id=challenge_id or uuid.uuid4(), user=user, version=user.session_version, last_seen_at=now,
        expires_at=datetime.fromtimestamp(refresh["exp"], tz=utc.utc), **device_info(request),
    )
    refresh["sid"] = str(session.pk)
    record_event(user, "login", request)


def active_sessions(user):
    return AccountSession.objects.filter(
        user=user, version=user.session_version, revoked_at__isnull=True, expires_at__gt=timezone.now(),
    )


def session_id(token):
    try:
        return uuid.UUID(str(token.get("sid"))) if token else None
    except ValueError:
        return None


def enforce_session(user, token, *, touch=False):
    if token.get("sid"):
        session = active_sessions(user).filter(pk=session_id(token)).first()
        if session is None:
            raise AuthenticationFailed("Sessão encerrada. Entre novamente.", code="session_revoked")
        now = timezone.now()
        if touch and session.last_seen_at < now - timedelta(minutes=5):
            AccountSession.objects.filter(pk=session.pk).update(last_seen_at=now)
    elif not token.get("support_grant_id"):
        profile = AccountSecurity.objects.filter(user=user).values("secret", "legacy_revoked_at").first()
        issued = token.get("iat")
        cutoff = profile["legacy_revoked_at"] if profile else None
        if (profile and profile["secret"]) or (cutoff and (not isinstance(issued, int) or issued <= int(cutoff.timestamp()))):
            raise AuthenticationFailed("Sessão encerrada. Entre novamente.", code="session_revoked")


def revoke_token_session(token):
    sid = session_id(token)
    if sid:
        AccountSession.objects.filter(pk=sid, user_id=token[api_settings.USER_ID_CLAIM], revoked_at__isnull=True).update(revoked_at=timezone.now())


def profile_for_update(user):
    return AccountSecurity.objects.select_for_update().get_or_create(user=user)[0]


def challenge_for(user):
    return signing.dumps({"u": str(user.pk), "v": user.session_version, "nonce": str(uuid.uuid4()), "auth": user.get_session_auth_hash()}, salt=CHALLENGE_SALT)


def decode_challenge(value):
    if not isinstance(value, str) or len(value) > 512:
        raise signing.BadSignature
    return signing.loads(value, salt=CHALLENGE_SALT, max_age=CHALLENGE_TTL)


def generate_secret():
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii")


def encrypt_secret(secret):
    return encrypt_mapping({"totp": secret})


def totp_code(secret, step, digits=6):
    digest = hmac.digest(base64.b32decode(secret), step.to_bytes(8, "big"), "sha1")
    offset = digest[-1] & 15
    number = int.from_bytes(digest[offset:offset + 4], "big") & 0x7FFFFFFF
    return str(number % (10 ** digits)).zfill(digits)


def recovery_digest(value):
    return salted_hmac("accounts.recovery-code", value, algorithm="sha256").hexdigest()


def generate_recovery_codes():
    return [secrets.token_hex(8) for _ in range(8)]


def verify_code(profile, value, *, pending=False):
    """Require a locked profile row; failed attempts persist without rollback."""
    now = timezone.now()
    if profile.locked_until and profile.locked_until > now:
        return False
    code = value.strip().lower() if isinstance(value, str) and len(value) <= 64 else ""
    secret = decrypt_mapping(profile.pending_secret if pending else profile.secret).get("totp")
    matched = False
    if secret and re.fullmatch(r"[0-9]{6}", code):
        step = int(now.timestamp()) // 30
        for candidate in (step, step - 1, step + 1):
            if candidate > profile.last_step and hmac.compare_digest(code, totp_code(secret, candidate)):
                profile.last_step = candidate
                matched = True
                break
    if secret and not pending and re.fullmatch(r"[0-9a-f]{16}", code):
        digest = recovery_digest(code)
        if any(hmac.compare_digest(digest, expected) for expected in profile.recovery_codes):
            profile.recovery_codes = [expected for expected in profile.recovery_codes if not hmac.compare_digest(digest, expected)]
            matched = True
    if matched:
        profile.failed_attempts = 0
        profile.locked_until = None
    else:
        profile.failed_attempts = (profile.failed_attempts if profile.locked_until is None else 0) + 1
        profile.locked_until = now + timedelta(minutes=5) if profile.failed_attempts >= 5 else None
    profile.save(update_fields=["last_step", "recovery_codes", "failed_attempts", "locked_until"])
    return matched


@transaction.atomic
def revoke_others(user, current_id):
    profile = profile_for_update(user)
    current = active_sessions(user).select_for_update().filter(pk=current_id).first()
    if not current:
        return False
    now = timezone.now()
    profile.legacy_revoked_at = now
    profile.save(update_fields=["legacy_revoked_at"])
    active_sessions(user).exclude(pk=current.pk).update(revoked_at=now)
    return True
