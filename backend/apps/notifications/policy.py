"""Who may receive notifications through external channels.

External channels (e-mail, Web Push, WhatsApp, Telegram and any future one) cost per
message or depend on paid integrations, so only these roles receive them. Every other
role still gets the in-app notification on the web system and in the mobile app.
Account e-mails (password recovery, invitations) are not notifications and are not
covered here.
"""

EXTERNAL_CHANNEL_ROLES = frozenset({"admin", "manager", "veterinarian"})
ROLE_NOT_ALLOWED = "role_not_allowed"
ROLE_NOT_ALLOWED_MESSAGE = "Cargo sem envio por canais externos; a notificação fica no sistema e no aplicativo."


def external_role_allowed(user):
    return getattr(user, "role", None) in EXTERNAL_CHANNEL_ROLES


def external_block_reason(user):
    """Return the reason code that blocks external delivery for ``user``, or ``""``."""
    return "" if external_role_allowed(user) else ROLE_NOT_ALLOWED


def external_channels_status(user):
    """Contract shared by Web and Mobile to show whether external channels are offered."""
    reason = external_block_reason(user)
    return {"allowed": not reason, "reason": reason, "roles": sorted(EXTERNAL_CHANNEL_ROLES)}
