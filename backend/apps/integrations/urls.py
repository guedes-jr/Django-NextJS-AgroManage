from django.urls import path

from .views import meta_whatsapp_webhook

urlpatterns = [
    path("integrations/webhooks/meta-whatsapp/", meta_whatsapp_webhook, name="integration-meta-whatsapp-webhook"),
]
