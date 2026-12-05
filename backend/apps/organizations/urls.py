from django.urls import path, include
from rest_framework.routers import DefaultRouter
from apps.billing.plan_usage import PlanUsageView

from . import card_views, views

router = DefaultRouter()
router.register(r"addresses", views.OrganizationAddressViewSet, basename="org-address")
router.register(r"contacts", views.OrganizationContactViewSet, basename="org-contact")

urlpatterns = [
    path("", include(router.urls)),
    path("me/", views.my_organization_view, name="my-organization"),
    path("segment-features/", views.segment_features_view, name="segment-features"),
    path("me/subscription/change-preview/", views.subscription_change_preview_view, name="subscription-change-preview"),
    path("me/subscription/change/", views.subscription_change_confirm_view, name="subscription-change-confirm"),
    path("me/subscription/plan-usage/", PlanUsageView.as_view(), name="subscription-plan-usage"),
    path("me/subscription/cards/", card_views.subscription_cards, name="subscription-cards"),
    path("me/subscription/cards/<uuid:card_id>/", card_views.subscription_remove_card, name="subscription-remove-card"),
    path("me/subscription/cards/<uuid:card_id>/default/", card_views.subscription_default_card, name="subscription-default-card"),
    path("me/invoices/<uuid:invoice_id>/saved-card/", card_views.invoice_saved_card_payment, name="invoice-saved-card-payment"),
    path("me/invoices/", views.my_invoices_view, name="my-invoices"),
    path("me/invoices/advance/", views.my_invoice_advance_view, name="my-invoice-advance"),
    path("me/invoices/<uuid:invoice_id>/payment/", views.my_invoice_payment_view, name="my-invoice-payment"),
    path("me/onboarding/", views.onboarding_state_view, name="onboarding-state"),
    path("me/onboarding/preview/", views.onboarding_preview_view, name="onboarding-preview"),
    path("me/onboarding/complete/", views.onboarding_complete_view, name="onboarding-complete"),
    path("me/subscription/payment-method/", views.subscription_payment_method_view, name="subscription-payment-method"),
    path("me/setup/", views.organization_setup_view, name="organization-setup"),
    path("me/getting-started/", views.getting_started_view, name="organization-getting-started"),
    path("me/subscription/subscribe/", views.subscription_subscribe_view, name="subscription-subscribe"),
    path("me/subscription/coupon/", views.subscription_coupon_view, name="subscription-coupon"),
    path("update-project/", views.update_project_view, name="update-project"),
    path("update-logs/", views.update_logs_view, name="update-logs"),
]

