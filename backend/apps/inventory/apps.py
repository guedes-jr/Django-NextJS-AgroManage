from django.apps import AppConfig


class InventoryConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.inventory"
    verbose_name = "Inventory"

    def ready(self):
        from . import planned_purchases  # noqa: F401  (closes planned purchases on entry movements)
