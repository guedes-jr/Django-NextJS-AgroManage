from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("livestock", "0052_dairy_reproduction_goal")]

    operations = [
        migrations.AddField(
            model_name="cattleprotocolrun",
            name="cycle_status",
            field=models.CharField(
                blank=True,
                choices=[("cycling", "Ciclando"), ("not_cycling", "Não ciclando")],
                default="",
                max_length=12,
            ),
        ),
    ]
