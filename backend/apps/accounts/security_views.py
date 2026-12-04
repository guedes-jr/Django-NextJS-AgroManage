"""Self-service security. Session and history queries are always scoped to the signed-in user."""
from django.core import signing
from django.core.exceptions import ObjectDoesNotExist
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.response import Response

from common.authentication import is_active_platform_staff
from common.permissions import IsTenantAccessAllowed

from . import security
from .models import User
from .security_models import AccountSecurity, AccountSecurityEvent, AccountSession
from .serializers import UserSerializer
from .tokens import issue_tokens_for_user


def can_manage(user):
    try:
        if user.affiliate_profile.portal_access_only:
            return False
    except (AttributeError, ObjectDoesNotExist):
        pass
    return bool(user.organization_id and not user.force_password_change and not getattr(user, "support_access_grant", None) and not is_active_platform_staff(user))


def problem(message, status=400):
    return Response({"detail": message}, status=status)


def login_response(user, request, *, challenge_id=None):
    refresh = issue_tokens_for_user(user, request, challenge_id=challenge_id)
    from apps.platform_admin.adoption import queue_activity

    queue_activity(user, "login")
    return Response({"access": str(refresh.access_token), "refresh": str(refresh), "user": UserSerializer(user).data})


@api_view(["POST"])
@permission_classes([AllowAny])
@authentication_classes([])
def confirm_login(request):
    try:
        challenge = security.decode_challenge(request.data.get("challenge"))
    except signing.BadSignature:
        return problem("A verificação expirou. Entre novamente.")
    from apps.platform_admin.operational import active_maintenance_window

    with transaction.atomic():
        user = User.objects.select_for_update().filter(pk=challenge["u"], is_active=True).first()
        if (not user or user.session_version != challenge["v"] or not user.organization_id
                or not user.organization.is_active or user.organization.recovery_isolated
                or not constant_time_compare(user.get_session_auth_hash(), challenge["auth"])):
            return problem("A verificação expirou. Entre novamente.")
        if active_maintenance_window():
            return problem("A plataforma está temporariamente em manutenção.", 503)
        profile = AccountSecurity.objects.select_for_update().filter(user=user).first()
        if AccountSession.objects.filter(pk=challenge["nonce"], user=user).exists():
            return problem("A verificação já foi utilizada. Entre novamente.")
        if not profile or not profile.secret or not security.verify_code(profile, request.data.get("code")):
            return problem("Código inválido, já utilizado ou temporariamente bloqueado.")
        return login_response(user, request, challenge_id=challenge["nonce"])


def require_customer(request):
    if not can_manage(request.user) or (request.auth and request.auth.get("affiliate_portal")):
        raise PermissionDenied("As configurações de segurança estão disponíveis na conta da organização.")


@api_view(["GET"])
@permission_classes([IsTenantAccessAllowed])
def overview(request):
    require_customer(request)
    user = request.user
    current_id = security.session_id(request.auth)
    sessions = list(security.active_sessions(user).order_by("-last_seen_at").values("id", "device", "browser", "last_seen_at")[:50])
    for item in sessions:
        item["current"] = item["id"] == current_id
    events = list(AccountSecurityEvent.objects.filter(user=user).order_by("-created_at", "-pk").values("id", "kind", "device", "browser", "created_at")[:50])
    response = Response({
        "mfa_enabled": AccountSecurity.objects.filter(user=user).exclude(secret="").exists(),
        "has_password": user.has_usable_password(),
        "can_revoke_others": current_id is not None,
        "sessions": sessions, "events": events,
    })
    response["Cache-Control"] = "no-store"
    return response


@api_view(["POST"])
@permission_classes([IsTenantAccessAllowed])
def revoke_others(request):
    require_customer(request)
    if not security.revoke_others(request.user, security.session_id(request.auth)):
        return problem("Entre novamente antes de encerrar outras sessões.")
    security.record_event(request.user, "sessions_revoked", request)
    return Response(status=204)


def reauthenticated(user, session, password):
    if not session:
        return False
    if user.has_usable_password():
        return isinstance(password, str) and len(password) <= 256 and user.check_password(password)
    return session.created_at >= timezone.now() - security.REAUTH_WINDOW


@api_view(["POST"])
@permission_classes([IsTenantAccessAllowed])
def authenticator(request, action):
    require_customer(request)
    user = request.user
    sid = security.session_id(request.auth)
    with transaction.atomic():
        profile = security.profile_for_update(user)
        session = security.active_sessions(user).select_for_update().filter(pk=sid).first()
        if not session:
            return problem("Entre novamente para gerenciar a autenticação em dois fatores.")
        if action == "start":
            if profile.secret or not reauthenticated(user, session, request.data.get("password")):
                return problem("Confirme sua senha atual ou entre novamente com o Google.")
            secret = security.generate_secret()
            profile.pending_secret = security.encrypt_secret(secret)
            profile.pending_until = timezone.now() + security.REAUTH_WINDOW
            profile.pending_session = sid
            profile.save(update_fields=["pending_secret", "pending_until", "pending_session"])
            response = Response({"secret": secret})
            response["Cache-Control"] = "no-store"
            return response
        if action == "enable":
            if (profile.secret or profile.pending_session != sid or not profile.pending_until
                    or profile.pending_until <= timezone.now()):
                return problem("Inicie novamente a configuração do autenticador.")
            if not security.verify_code(profile, request.data.get("code"), pending=True):
                return problem("Código inválido ou temporariamente bloqueado.")
            recovery_codes = security.generate_recovery_codes()
            profile.secret = profile.pending_secret
            profile.pending_secret = ""
            profile.pending_until = None
            profile.pending_session = None
            profile.recovery_codes = [security.recovery_digest(code) for code in recovery_codes]
            profile.save(update_fields=["secret", "pending_secret", "pending_until", "pending_session", "recovery_codes"])
            security.revoke_others(user, sid)
            security.record_event(user, "mfa_enabled", request)
            response = Response({"recovery_codes": recovery_codes})
            response["Cache-Control"] = "no-store"
            return response
        if action == "disable":
            if not profile.secret or not reauthenticated(user, session, request.data.get("password")):
                return problem("Confirme sua senha atual ou entre novamente com o Google.")
            if not security.verify_code(profile, request.data.get("code")):
                return problem("Código inválido, já utilizado ou temporariamente bloqueado.")
            profile.secret = ""
            profile.last_step = -1
            profile.recovery_codes = []
            profile.save(update_fields=["secret", "last_step", "recovery_codes"])
            security.revoke_others(user, sid)
            security.record_event(user, "mfa_disabled", request)
            return Response(status=204)
    return problem("Ação desconhecida.", 404)


for endpoint in (authenticator, confirm_login):
    endpoint.cls.throttle_scope = "account_security"
    endpoint.cls.throttle_classes = [ScopedRateThrottle]
