from . import whatsapp_queue
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views, notification_views, marketing_views, integration_views, push_views
from .batch_views import OrganizationBatchViewSet
from .billing_catalog_views import PlatformCouponViewSet, PlatformSegmentCatalogViewSet
from .exports.views import OrganizationExportViewSet
from .recovery.views import RecoveryViewSet

router = DefaultRouter()
router.register(r"organizations/(?P<organization_pk>[^/.]+)/recoveries", RecoveryViewSet, basename="platform-organization-recovery")
router.register(r"organizations/(?P<organization_pk>[^/.]+)/exports", OrganizationExportViewSet, basename="platform-organization-export")
router.register("organization-batches", OrganizationBatchViewSet, basename="platform-organization-batch")
router.register("organizations", views.PlatformOrganizationViewSet, basename="platform-organization")
router.register("users", views.PlatformUserViewSet, basename="platform-user")
router.register("team", views.PlatformTeamViewSet, basename="platform-team")
router.register("audit-logs", views.PlatformAuditLogViewSet, basename="platform-audit-log")
router.register("demo-requests", views.PlatformDemoRequestViewSet, basename="platform-demo-request")
router.register("plans", views.PlatformPlanViewSet, basename="platform-plan")
router.register("segment-catalog", PlatformSegmentCatalogViewSet, basename="platform-segment-catalog")
router.register("coupons", PlatformCouponViewSet, basename="platform-coupon")
router.register("features", views.PlatformFeatureViewSet, basename="platform-feature")
router.register("subscriptions", views.PlatformSubscriptionViewSet, basename="platform-subscription")
router.register("invoices", views.PlatformInvoiceViewSet, basename="platform-invoice")
router.register("payments", views.PlatformPaymentViewSet, basename="platform-payment")
router.register("support-access", views.PlatformSupportAccessViewSet, basename="platform-support-access")
router.register("task-runs", views.PlatformTaskRunViewSet, basename="platform-task-run")
router.register("feature-flags", views.PlatformFeatureFlagViewSet, basename="platform-feature-flag")
router.register("announcements", views.PlatformAnnouncementViewSet, basename="platform-announcement")
router.register("maintenance", views.PlatformMaintenanceViewSet, basename="platform-maintenance")
router.register("sql-history", views.PlatformSqlHistoryViewSet, basename="platform-sql-history")
router.register("sandbox-grants", views.DeveloperSandboxGrantViewSet, basename="platform-sandbox-grant")
router.register("sandbox-executions", views.SandboxExecutionViewSet, basename="platform-sandbox-execution")

router.register("marketing/audiences", marketing_views.MarketingAudienceViewSet, basename="marketing-audience")
router.register("marketing/campaigns", marketing_views.MarketingCampaignViewSet, basename="marketing-campaign")

urlpatterns = [
    path("marketing/options/", marketing_views.marketing_options),
    path("marketing/images/", marketing_views.marketing_images),
    path("notifications/metrics/", notification_views.notification_metrics),
    path("notifications/categories/", notification_views.notification_categories, name="platform-notification-categories"),
    path("notifications/categories/<str:category>/", notification_views.notification_category_detail, name="platform-notification-category-detail"),
    path("notifications/history/", notification_views.notification_history, name="platform-notification-history"),
    path("me/", views.platform_me, name="platform-me"),
    path("client-state/", views.client_state, name="platform-client-state"),
    path("dashboard/", views.dashboard_summary, name="platform-dashboard"),
    path("whatsapp-web/status/", views.whatsapp_web_status, name="platform-whatsapp-web-status"),
    path("whatsapp-web/start/", views.whatsapp_web_start, name="platform-whatsapp-web-start"),
    path("whatsapp-web/qrcode/", views.whatsapp_web_qrcode, name="platform-whatsapp-web-qrcode"),
    path("whatsapp-web/disconnect/", views.whatsapp_web_disconnect, name="platform-whatsapp-web-disconnect"),
    path("whatsapp-web/account/", views.whatsapp_web_account, name="platform-whatsapp-web-account"),
    path("whatsapp-web/reconnect/", views.whatsapp_web_reconnect, name="platform-whatsapp-web-reconnect"),
    path("whatsapp-web/sessions/", views.whatsapp_web_sessions, name="platform-whatsapp-web-sessions"),
    path("whatsapp-web/sessions/<str:session_name>/action/", views.whatsapp_web_session_action, name="platform-whatsapp-web-session-action"),
    path("whatsapp-web/restart-service/", views.whatsapp_web_restart_service, name="platform-whatsapp-web-restart-service"),
    path("whatsapp-web/queue/", whatsapp_queue.queue_list),
    path("whatsapp-web/queue/<uuid:pk>/", whatsapp_queue.queue_detail),
    path("whatsapp-web/alerts/", views.whatsapp_web_alerts, name="platform-whatsapp-web-alerts"),
    path("whatsapp-web/messages/", views.whatsapp_web_messages, name="platform-whatsapp-web-messages"),
    path("commercial/dashboard/", views.commercial_dashboard, name="platform-commercial-dashboard"),
    path("push/overview/", push_views.push_overview_view, name="platform-push-overview"),
    path("push/users/", push_views.push_user_diagnosis, name="platform-push-users"),
    path("push/devices/<uuid:device_id>/test/", push_views.push_test, name="platform-push-test"),
    path("push/pause/", push_views.push_pause, name="platform-push-pause"),
    path("push/receipts/", push_views.push_receipts_now, name="platform-push-receipts"),
    path("push/organizations/<uuid:organization_id>/", push_views.push_organization, name="platform-push-organization"),
    path("push/devices/deactivate/", push_views.push_devices_deactivate, name="platform-push-devices-deactivate"),
    path("push/credentials/", push_views.push_credentials, name="platform-push-credentials"),
    path("organizations/<uuid:organization_id>/payment-gateway/", integration_views.organization_payment_gateway, name="platform-organization-payment-gateway"),
    path("integrations/", integration_views.integrations, name="platform-integrations"),
    path("integrations/catalog/", integration_views.integration_catalog, name="platform-integration-catalog"),
    path("integrations/operations/", integration_views.integration_operations, name="platform-integration-operations"),
    path("integrations/<uuid:configuration_id>/", integration_views.integration_detail, name="platform-integration-detail"),
    path("integrations/<uuid:configuration_id>/test/", integration_views.integration_test, name="platform-integration-test"),
    path("integrations/<uuid:configuration_id>/test-email/", integration_views.integration_test_email, name="platform-integration-test-email"),
    path("payment-gateways/", views.payment_gateways, name="platform-payment-gateways"),
    path("payment-gateways/<uuid:gateway_id>/", views.update_payment_gateway, name="platform-payment-gateway-detail"),
    path("finance/dashboard/", views.finance_dashboard, name="platform-finance-dashboard"),
    path("activation/", views.activation_report, name="platform-activation"),
    path("ai/dashboard/", views.ai_dashboard, name="platform-ai-dashboard"),
    path("ai/operations/", views.ai_operations_view, name="platform-ai-operations"),
    path("ai/test/", views.ai_test_now, name="platform-ai-test"),
    path("ai/providers/", views.ai_providers, name="platform-ai-providers"),
    path("ai/providers/<uuid:provider_id>/", views.update_ai_provider, name="platform-ai-provider-detail"),
    path("ai/models/", views.ai_models, name="platform-ai-models"),
    path("ai/models/<uuid:model_id>/", views.update_ai_model, name="platform-ai-model-detail"),
    path("ai/model-sync-runs/", views.ai_model_sync_runs, name="platform-ai-model-sync-runs"),
    path("ai/model-sync/", views.trigger_ai_model_sync, name="platform-ai-model-sync"),
    path("ai/organizations/<uuid:organization_id>/", views.update_organization_ai, name="platform-ai-organization"),
    path("operations/health/", views.operations_health, name="platform-operations-health"),
    path("operations/sql/execute/", views.execute_sql_query, name="platform-sql-execute"),
    path("operations/sql/explain/", views.explain_sql_query, name="platform-sql-explain"),
    path("operations/approved-queries/", views.approved_queries, name="platform-approved-queries"),
    path("operations/sandbox/execute/", views.execute_sandbox_code, name="platform-sandbox-execute"),
    path("operations/sandbox/status/", views.sandbox_status, name="platform-sandbox-status"),
    path("", include(router.urls)),
]
