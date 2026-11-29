"""Move payment gateways to the shared integration table.

Credentials use the same cipher and JSON layout, so the encrypted value is copied as is.
``PaymentGatewayConfiguration`` becomes a proxy over ``IntegrationConfiguration``.
"""
from django.db import migrations

DEFAULT_METHODS = {"asaas": ["pix", "credit_card", "boleto"], "gerencianet": ["pix"]}


def copy_gateways(apps, schema_editor):
    Old = apps.get_model("billing", "PaymentGatewayConfiguration")
    Integration = apps.get_model("integrations", "IntegrationConfiguration")
    for row in Old.objects.all():
        Integration.objects.update_or_create(
            purpose="payments", provider=row.provider, environment=row.environment, organization=None,
            defaults={
                "id": row.id, "channel": "payments", "display_name": row.display_name, "is_enabled": row.is_enabled,
                "is_default": row.is_default, "settings": row.settings or {}, "encrypted_secrets": row.encrypted_credentials,
                "options": {"methods": DEFAULT_METHODS.get(row.provider, [])},
                "last_health_status": row.last_health_status, "last_health_message": row.last_health_message,
                "last_health_check_at": row.last_health_check_at,
            },
        )


def restore_gateways(apps, schema_editor):
    Old = apps.get_model("billing", "PaymentGatewayConfiguration")
    Integration = apps.get_model("integrations", "IntegrationConfiguration")
    for row in Integration.objects.filter(purpose="payments", organization__isnull=True):
        Old.objects.update_or_create(
            provider=row.provider,
            defaults={
                "id": row.id, "display_name": row.display_name, "environment": row.environment, "is_enabled": row.is_enabled,
                "is_default": row.is_default, "settings": row.settings, "encrypted_credentials": row.encrypted_secrets,
                "last_health_status": row.last_health_status, "last_health_message": row.last_health_message,
                "last_health_check_at": row.last_health_check_at,
            },
        )


class Migration(migrations.Migration):
    dependencies = [
        ("billing", "0017_segment_lifecycle"),
        ("integrations", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(copy_gateways, restore_gateways),
        migrations.DeleteModel(name="PaymentGatewayConfiguration"),
        migrations.CreateModel(
            name="PaymentGatewayConfiguration",
            fields=[],
            options={"verbose_name": "Gateway de pagamento", "verbose_name_plural": "Gateways de pagamento", "ordering": ("display_name",), "proxy": True, "indexes": [], "constraints": []},
            bases=("integrations.integrationconfiguration",),
        ),
    ]
