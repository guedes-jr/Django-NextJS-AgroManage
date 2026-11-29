from django.utils.translation import gettext as translate_message
from rest_framework import serializers

from .models import Task, Holiday


class TaskSerializer(serializers.ModelSerializer):
    operational_link = serializers.SerializerMethodField()

    def get_operational_link(self, obj):
        if hasattr(obj, "cattleprotocolstep"):
            purpose = obj.cattleprotocolstep.run.animal.cattle_purpose
            segment = "pecuaria-leiteira" if purpose == "dairy" else "gado-de-corte"
            return f"/home/seguimento/{segment}/operacoes?tab=protocols"
        if hasattr(obj, "cattleoccurrence"):
            occurrence = obj.cattleoccurrence
            target = occurrence.animal or occurrence.batch
            segment = "pecuaria-leiteira" if target and target.cattle_purpose == "dairy" else "gado-de-corte"
            return f"/home/seguimento/{segment}/operacoes?tab=occurrences"
        return None

    farm_name = serializers.CharField(source="farm.name", read_only=True)
    assigned_to_name = serializers.CharField(source="assigned_to.full_name", read_only=True)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True)

    reminder_status = serializers.CharField(source="reminder_delivery.status", read_only=True, default=None)
    # New name for the reminder time; ``whatsapp_remind_at`` stays for older clients.
    remind_at = serializers.DateTimeField(source="whatsapp_remind_at", required=False, allow_null=True)
    reminder_channels = serializers.ListField(child=serializers.ChoiceField(choices=("whatsapp", "telegram")), required=False, max_length=2)

    class Meta:
        model = Task
        fields = (
            "id", "operational_link", "farm", "farm_name", "title", "description", "priority", "status", "due_date",
            "event_kind", "start_time", "end_time", "location", "whatsapp_remind_at", "remind_at", "reminder_channels", "reminder_sent_at", "reminder_status", "assigned_to", "assigned_to_name", "created_by", "created_by_name", "created_at", "updated_at",
        )
        read_only_fields = ("id", "created_by", "reminder_sent_at", "created_at", "updated_at")

    def validate(self, attrs):
        if self.instance and (hasattr(self.instance, "cattleprotocolstep") or hasattr(self.instance, "cattleoccurrence")):
            protected = {"status", "farm", "due_date", "title", "description", "assigned_to"}
            if any(key in attrs and attrs[key] != getattr(self.instance, key) for key in protected):
                raise serializers.ValidationError(translate_message("Atualize esta atividade pela Central de manejo bovino para preservar a execução e sua origem."))
        organization = getattr(getattr(self.context.get("request"), "user", None), "organization", None)
        farm = attrs.get("farm", getattr(self.instance, "farm", None))
        assigned_to = attrs.get("assigned_to", getattr(self.instance, "assigned_to", None))
        if not organization:
            raise serializers.ValidationError({"organization": translate_message("Usuário não possui organização vinculada.")})
        if farm and farm.organization_id != organization.id:
            raise serializers.ValidationError({"farm": translate_message("A propriedade pertence a outra organização.")})
        if assigned_to and assigned_to.organization_id != organization.id:
            raise serializers.ValidationError({"assigned_to": translate_message("O responsável pertence a outra organização.")})
        from datetime import datetime, time
        from django.utils import timezone
        value = lambda field: attrs.get(field, getattr(self.instance, field, None))
        day, start, end, reminder = (value(field) for field in ("due_date", "start_time", "end_time", "whatsapp_remind_at"))
        if (value("event_kind") in ("event", "appointment") or start or end) and not day:
            raise serializers.ValidationError({"due_date":translate_message("Informe a data do evento.")})
        if end and (not start or end <= start):
            raise serializers.ValidationError({"end_time":translate_message("O fim deve ser posterior ao início no mesmo dia.")})
        data = getattr(self, "initial_data", {}) or {}
        if data.get("whatsapp_remind_at") and "remind_at" not in data and "reminder_channels" not in data:
            # Older clients only knew the WhatsApp reminder.
            attrs["reminder_channels"] = ["whatsapp"]
        channels = sorted(set(attrs.get("reminder_channels", getattr(self.instance, "reminder_channels", None) or [])))
        if "reminder_channels" in attrs:
            attrs["reminder_channels"] = channels
        if reminder:
            if not day:
                raise serializers.ValidationError({"due_date":translate_message("Informe a data para agendar o lembrete.")})
            event_at = timezone.make_aware(datetime.combine(day, start or time(23,59,59)))
            changed = self.instance is None or any(field in attrs and attrs[field] != getattr(self.instance,field) for field in ("due_date","start_time","whatsapp_remind_at","reminder_channels"))
            if reminder > event_at or changed and reminder <= timezone.now():
                raise serializers.ValidationError({"remind_at":translate_message("Agende o lembrete no futuro e até o início do evento (ou fim do dia, se não houver horário).")})
            user = self.context["request"].user
            if changed and self.instance and self.instance.created_by_id != user.pk:
                raise serializers.ValidationError({"remind_at":translate_message("Apenas o criador pode configurar seu lembrete.")})
            if changed and channels:
                from apps.notifications.policy import external_role_allowed
                from .reminders import available_channels
                if not external_role_allowed(user):
                    raise serializers.ValidationError({"reminder_channels":translate_message("Seu cargo recebe lembretes apenas no sistema e no aplicativo.")})
                available = available_channels(user)
                if not available["whatsapp"] and "whatsapp" in channels:
                    raise serializers.ValidationError({"reminder_channels":translate_message("Cadastre um WhatsApp válido e autorize os alertas no seu perfil.")})
                if not available["telegram"] and "telegram" in channels:
                    raise serializers.ValidationError({"reminder_channels":translate_message("Vincule o Telegram ao seu perfil para receber lembretes por ele.")})
        return attrs

    def update(self, instance, validated_data):
        import uuid
        relevant = {"title", "description", "due_date", "start_time", "end_time", "location", "whatsapp_remind_at", "reminder_channels", "status", "farm", "event_kind"}
        if any(field in validated_data and validated_data[field] != getattr(instance,field) for field in relevant):
            validated_data.update(reminder_version=uuid.uuid4(), reminder_delivery=None, reminder_sent_at=None, reminder_notification=None)
        return super().update(instance, validated_data)


class HolidaySerializer(serializers.ModelSerializer):
    class Meta:
        model = Holiday
        fields = ("id", "name", "date", "source", "created_at")
        read_only_fields = ("id", "source", "created_at")

    def validate(self, attrs):
        from .models import Holiday
        if Holiday.objects.filter(organization=self.context["request"].user.organization, date=attrs["date"], name=attrs["name"]).exists():
            raise serializers.ValidationError(translate_message("Este feriado já está cadastrado nesta data."))
        return attrs


class HolidayYearQuery(serializers.Serializer):
    year = serializers.IntegerField(min_value=1900, max_value=2199)


class HolidayImportInput(HolidayYearQuery):
    dates = serializers.ListField(child=serializers.DateField(), allow_empty=False, max_length=100)

    def validate(self, attrs):
        if any(day.year != attrs["year"] for day in attrs["dates"]):
            raise serializers.ValidationError(translate_message("As datas devem pertencer ao ano selecionado."))
        return attrs
