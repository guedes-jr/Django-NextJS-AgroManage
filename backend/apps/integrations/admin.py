from django.contrib import admin

from .models import IntegrationConfiguration, IntegrationOperation, IntegrationWebhookEvent


@admin.register(IntegrationConfiguration)
class IntegrationConfigurationAdmin(admin.ModelAdmin):
    list_display = ("display_name", "purpose", "provider", "channel", "environment", "organization", "is_enabled", "is_default", "last_health_status")
    list_filter = ("purpose", "environment", "is_enabled")
    exclude = ("encrypted_secrets",)


@admin.register(IntegrationOperation)
class IntegrationOperationAdmin(admin.ModelAdmin):
    list_display = ("created_at", "purpose", "provider", "operation", "status", "reason", "organization")
    list_filter = ("purpose", "provider", "status")
    readonly_fields = [field.name for field in IntegrationOperation._meta.fields]


@admin.register(IntegrationWebhookEvent)
class IntegrationWebhookEventAdmin(admin.ModelAdmin):
    list_display = ("created_at", "provider", "event_type", "state")
    list_filter = ("provider", "state")
    readonly_fields = [field.name for field in IntegrationWebhookEvent._meta.fields]
