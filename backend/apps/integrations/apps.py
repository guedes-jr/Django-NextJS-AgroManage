from django.apps import AppConfig


class IntegrationsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.integrations"
    verbose_name = "Integrações"

    def ready(self):
        from . import providers  # noqa: F401  (registers adapters)
