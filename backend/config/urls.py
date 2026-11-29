"""
AgroManage URL Configuration.
"""
from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
    SpectacularRedocView,
)

# ---------------------------------------------------------------------------
# API v1 routes
# ---------------------------------------------------------------------------
api_v1_patterns = [
    path("public/", include("apps.affiliates.urls")),
    path("public/", include("apps.billing.urls")),
    path("public/", include("apps.integrations.urls")),
    path("public/", include("apps.platform_admin.public_urls")),
    path("public/wiki/", include("apps.wiki.public_urls")),
    path("wiki/", include("apps.wiki.engagement_urls")),
    path("platform/", include("apps.affiliates.platform_urls")),
    path("platform/support/", include("apps.ai_assistant.support_admin_urls")),
    path("platform/wiki/", include("apps.wiki.urls")),
    path("platform/backups/", include("apps.backups.platform_urls")),
    path("platform/", include("apps.platform_admin.urls")),
    path("affiliates/", include("apps.affiliates.member_urls")),
    path("auth/", include("apps.accounts.urls")),
    path("organizations/me/backup/", include("apps.backups.urls")),
    path("organizations/", include("apps.organizations.urls")),
    path("farms/", include("apps.farms.urls")),
    path("livestock/", include("apps.livestock.urls")),
    path("crops/", include("apps.crops.urls")),
    path("inventory/", include("apps.inventory.urls")),
    path("finance/", include("apps.finance.urls")),
    path("reports/", include("apps.reports.urls")),
    path("tasks/", include("apps.tasks.urls")),
    path("veterinary/", include("apps.veterinary.urls")),
    path("audit/", include("apps.audit.urls")),
    path("notifications/", include("apps.notifications.urls")),
    path("ai/", include("apps.ai_assistant.urls")),
    path("support/", include("apps.ai_assistant.support_urls")),
]

# ---------------------------------------------------------------------------
# Root patterns
# ---------------------------------------------------------------------------
urlpatterns = [
    path("admin/", admin.site.urls),
    # API v1
    path("api/v1/", include(api_v1_patterns)),
    # OpenAPI schema
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/schema/swagger/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/schema/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
