from django.db import migrations


def marketing_push_off(apps, schema_editor):
    """Commercial communications start without native push (plan section 6.4)."""
    Policy = apps.get_model("notifications", "NotificationCategoryPolicy")
    Policy.objects.filter(category="marketing").update(push_enabled=False)


class Migration(migrations.Migration):
    dependencies = [("notifications", "0015_push_devices")]
    operations = [migrations.RunPython(marketing_push_off, migrations.RunPython.noop)]
