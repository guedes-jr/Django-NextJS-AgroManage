"""
Accounts app URLs — authentication and user management.
"""
from django.urls import path, include, re_path
from rest_framework.routers import DefaultRouter

from . import views, invitation_views, security_views

router = DefaultRouter()
router.register(r"users", views.UserViewSet, basename="user")

urlpatterns = [
    path("login/verify/", security_views.confirm_login, name="auth_verify_login"),
    path("security/", security_views.overview, name="auth_security"),
    path("security/sessions/revoke-others/", security_views.revoke_others, name="auth_revoke_other_sessions"),
    path("security/authenticator/<str:action>/", security_views.authenticator, name="auth_authenticator"),

    path("organization-invitations/inspect/", invitation_views.invitation_inspect, name="organization-invitation-inspect"),
    path("organization-invitations/accept/", invitation_views.invitation_accept, name="organization-invitation-accept"),
    path("operator-options/", views.operator_options, name="operator-options"),
    re_path(r"^login/?$", views.login_view, name="auth_login"),
    re_path(r"^google/?$", views.google_login_view, name="auth_google"),
    re_path(r"^register/?$", views.register_view, name="auth_register"),
    re_path(r"^password-recovery/?$", views.password_recovery_view, name="auth_password_recovery"),
    re_path(r"^logout/?$", views.logout_view, name="auth_logout"),
    re_path(r"^welcome-tour/?$", views.welcome_tour_view, name="auth_welcome_tour"),
    re_path(r"^token/refresh/?$", views.refresh_token_view, name="auth_token_refresh"),
    re_path(r"^me/?$", views.me_view, name="auth_me"),
    re_path(r"^preferences/?$", views.preferences_view, name="auth_preferences"),
    re_path(r"^change-password/?$", views.change_password_view, name="auth_change_password"),
    re_path(r"^force-change-password/?$", views.force_change_password_view, name="auth_force_change_password"),
    re_path(r"^members/?$", views.members_view, name="auth_members"),
    re_path(r"^members/create/?$", views.create_member_view, name="auth_members_create"),
    path("members/<uuid:pk>/", views.member_detail_view, name="auth_member_detail"),
    path("", include(router.urls)),
]
