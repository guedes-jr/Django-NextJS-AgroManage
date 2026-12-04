from rest_framework_simplejwt.tokens import RefreshToken


def issue_tokens_for_user(user, request=None, *, challenge_id=None):
    """Issue tokens bound to the user's current revocable session version."""

    refresh = RefreshToken.for_user(user)
    refresh["session_version"] = user.session_version
    if request is not None:
        from .security import new_session

        new_session(user, refresh, request, challenge_id)
    return refresh
