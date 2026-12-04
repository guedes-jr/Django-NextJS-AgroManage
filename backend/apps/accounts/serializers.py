"""
Accounts app serializers — auth, user, profile.
"""
from django.utils.translation import gettext as translate_message
from common.authentication import is_active_platform_staff
from django.core.exceptions import ObjectDoesNotExist
from rest_framework import serializers

from apps.livestock.models import Species

from .models import User


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)

    def validate(self, data):
        email = User.objects.normalize_email((data.get("email") or "").strip())
        password = data.get("password")

        if email and password:
            user = User.objects.filter(email__iexact=email).first()
            if not user:
                raise serializers.ValidationError(translate_message("Credenciais inválidas."))

            if not user.check_password(password):
                raise serializers.ValidationError(translate_message("Credenciais inválidas."))

            if not user.is_active:
                raise serializers.ValidationError(translate_message("Usuário inativo."))

            if (
                user.organization
                and not user.organization.is_active
                and not is_active_platform_staff(user)
            ):
                raise serializers.ValidationError(
                    user.organization.access_denied_message
                )

            data["user"] = user
            data["email"] = user.email
        else:
            raise serializers.ValidationError(translate_message("Email e senha são obrigatórios."))

        return data


class UserContactSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    kind = serializers.ChoiceField(choices=("phone", "email"))
    value = serializers.CharField(max_length=255)
    is_whatsapp = serializers.BooleanField(default=False)
    is_telegram = serializers.BooleanField(default=False)
    notifications = serializers.ListField(
        child=serializers.ChoiceField(choices=("email", "whatsapp", "telegram")), max_length=3,
    )

    def validate(self, attrs):
        missing = [field for field in ("name", "kind", "value", "notifications") if field not in attrs]
        if missing:
            raise serializers.ValidationError({field: "Campo obrigatório." for field in missing})
        attrs.setdefault("is_whatsapp", False)
        attrs.setdefault("is_telegram", False)
        channels = attrs["notifications"]
        if len(set(channels)) != len(channels):
            raise serializers.ValidationError("O canal de notificação está duplicado.")
        if attrs["kind"] == "email":
            attrs["value"] = serializers.EmailField().run_validation(attrs["value"])
            if attrs["is_whatsapp"] or attrs["is_telegram"] or set(channels) - {"email"}:
                raise serializers.ValidationError("Um e-mail pode receber apenas notificações por e-mail.")
        else:
            from apps.notifications.tasks import _whatsapp_phone

            if not _whatsapp_phone(attrs["value"]):
                raise serializers.ValidationError({"value": "Informe um número brasileiro válido com DDD."})
            if set(channels) - {channel for channel in ("whatsapp", "telegram") if attrs[f"is_{channel}"]}:
                raise serializers.ValidationError("Marque os aplicativos disponíveis antes de selecionar as notificações.")
        return attrs


class WhatsAppContactMixin:
    """Keep profile consent in the existing notification preference."""

    def validate(self, attrs):
        attrs = super().validate(attrs)
        instance = getattr(self, "instance", None)
        phone = attrs.get("phone", getattr(instance, "phone", ""))
        enabled = attrs.get("phone_is_whatsapp", getattr(instance, "phone_is_whatsapp", False))
        preference = attrs.get("notification_preference", {})
        if "contacts" in attrs and attrs["contacts"] is None:
            raise serializers.ValidationError({"contacts": "Envie uma lista de contatos."})
        contacts = attrs.get("contacts", getattr(instance, "contacts", None))
        if contacts is not None:
            channels = [channel for contact in contacts for channel in contact["notifications"]]
            if len(set(channels)) != len(channels):
                raise serializers.ValidationError({"contacts": "Selecione somente um contato por canal de notificação."})
            enabled = "whatsapp" in channels
            if "contacts" in attrs or "phone_is_whatsapp" in attrs:
                attrs["phone_is_whatsapp"] = enabled
        if attrs.get("phone_is_telegram", getattr(instance, "phone_is_telegram", False)) and not phone.strip():
            raise serializers.ValidationError({"phone": "Informe o telefone que possui Telegram."})
        if enabled and contacts is None and not phone.strip():
            raise serializers.ValidationError({"phone": translate_message("Informe o telefone que possui WhatsApp.")})
        if preference.get("whatsapp_reproductive_alerts") and not enabled:
            raise serializers.ValidationError({"whatsapp_reproductive_alerts": translate_message("Marque que este contato possui WhatsApp para receber alertas.")})
        if "phone_is_whatsapp" in attrs:
            # The contact checkbox authorizes the available WhatsApp alert channel;
            # the master preference gates every channel independently.
            if enabled and (contacts is None or not getattr(instance, "phone_is_whatsapp", False)):
                attrs.setdefault("notification_preference", {}).setdefault("whatsapp_reproductive_alerts", True)
            elif not enabled:
                attrs.setdefault("notification_preference", {})["whatsapp_reproductive_alerts"] = False
        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        if request and request.user.pk != instance.pk and request.user.role != "admin":
            data.pop("contacts", None)
        return data

    def update(self, instance, validated_data):
        from django.db import transaction

        from apps.notifications.models import NotificationPreference

        preference = validated_data.pop("notification_preference", None)
        with transaction.atomic():
            user = super().update(instance, validated_data)
            if preference is not None:
                user.notification_preference, _ = NotificationPreference.objects.update_or_create(user=user, defaults=preference)
        return user


class UserSerializer(WhatsAppContactMixin, serializers.ModelSerializer):
    contacts = UserContactSerializer(many=True, required=False, allow_null=True)
    whatsapp_reproductive_alerts = serializers.BooleanField(source="notification_preference.whatsapp_reproductive_alerts", required=False, default=False)
    avatar = serializers.ImageField(required=False, allow_null=True)
    is_platform_staff = serializers.SerializerMethodField()
    is_affiliate = serializers.SerializerMethodField()
    affiliate_portal_only = serializers.SerializerMethodField()
    access = serializers.SerializerMethodField()

    def validate_document(self, value):
        digits = "".join(char for char in value or "" if char.isdigit())
        if digits and len(digits) not in (11, 14):
            raise serializers.ValidationError(translate_message("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos)."))
        return digits

    def get_access(self, user):
        from common.operator_access import effective_access
        return effective_access(user)

    def get_is_platform_staff(self, user):
        return is_active_platform_staff(user)

    def get_is_affiliate(self, user):
        try:
            return user.affiliate_profile.status == "active"
        except (AttributeError, ObjectDoesNotExist):
            return False

    def get_affiliate_portal_only(self, user):
        try:
            return user.affiliate_profile.portal_access_only
        except (AttributeError, ObjectDoesNotExist):
            return False
    
    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "role", "can_operate_crops", "allowed_livestock", "operator_read_only", "organization_responsible", "access",
            "phone",
            "document",
            "phone_is_whatsapp", "phone_is_telegram", "contacts",
            "receive_system_alerts",
            "whatsapp_reproductive_alerts",
            "avatar",
            "theme",
            "email_notifications",
            "stock_alerts",
            "default_unit",
            "min_stock_alert",
            "is_active",
            "force_password_change",
            "is_platform_staff",
            "is_affiliate",
            "affiliate_portal_only",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "role", "can_operate_crops", "allowed_livestock", "operator_read_only", "organization_responsible", "access", "is_active", "created_at", "updated_at"]
        extra_kwargs = {
            "avatar": {"required": False, "allow_null": True},
        }


class UserCreateSerializer(WhatsAppContactMixin, serializers.ModelSerializer):
    contacts = UserContactSerializer(many=True, required=False, allow_null=True)
    receive_system_alerts = serializers.BooleanField(required=False, default=False)
    whatsapp_reproductive_alerts = serializers.BooleanField(source="notification_preference.whatsapp_reproductive_alerts", required=False)
    password = serializers.CharField(write_only=True, min_length=8)
    password_confirm = serializers.CharField(write_only=True)
    referral_token = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = User
        fields = [
            "email",
            "full_name",
            "password",
            "password_confirm",
            "role",
            "phone",
            "phone_is_whatsapp", "phone_is_telegram", "contacts",
            "receive_system_alerts",
            "whatsapp_reproductive_alerts",
            "referral_token",
        ]

    def validate(self, data):
        if data.get("password") != data.get("password_confirm"):
            raise serializers.ValidationError({"password_confirm": translate_message("As senhas não conferem.")})
        return super().validate(data)

    def create(self, validated_data):
        validated_data.pop("password_confirm")
        validated_data.pop("referral_token", None)
        password = validated_data.pop("password")
        from django.db import transaction

        from apps.notifications.models import NotificationPreference

        preference = validated_data.pop("notification_preference", {})
        with transaction.atomic():
            livestock = validated_data.pop("allowed_livestock", [])
            user = User.objects.create_user(password=password, **validated_data)
            user.allowed_livestock.set(livestock)
            if preference is not None:
                user.notification_preference, _ = NotificationPreference.objects.update_or_create(user=user, defaults=preference)
        return user


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)
    new_password_confirm = serializers.CharField(write_only=True)

    def validate(self, data):
        if data.get("new_password") != data.get("new_password_confirm"):
            raise serializers.ValidationError({"new_password_confirm": translate_message("As senhas não conferem.")})
        return data


class UserPreferencesSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "theme",
            "email_notifications",
            "stock_alerts",
            "default_unit",
            "min_stock_alert",
        ]

    def validate_default_unit(self, value):
        allowed_units = {"kg", "ton", "head", "liters"}
        if value not in allowed_units:
            raise serializers.ValidationError(translate_message("Unidade padrão inválida."))
        return value

class OperatorScopeValidationMixin:
    """Members' segment scope. ``segments`` is the public contract, stored in ``segment_access``;
    the crops flag, livestock species and ``veterinary_access`` are derived for older readers."""

    def get_segments(self, user):
        from apps.billing.segments import ALL_SEGMENTS, member_segments

        codes = member_segments(user)
        return [code for code in ALL_SEGMENTS if code in codes]

    def validate(self, attrs):
        from django.core.exceptions import ValidationError as DjangoValidationError

        from apps.billing import segments as catalog

        attrs = super().validate(attrs)
        role = attrs.get("role", getattr(self.instance, "role", "operator"))
        requested = self.initial_data.get("segments") if hasattr(self, "initial_data") else None
        if role not in ("operator", "veterinarian"):
            if requested or attrs.get("can_operate_crops") or attrs.get("allowed_livestock") or attrs.get("operator_read_only"):
                raise serializers.ValidationError(translate_message("Administrador e gerente acessam todos os segmentos contratados; restrições valem para operador e veterinário."))
            attrs.update(can_operate_crops=False, allowed_livestock=[], operator_read_only=False, veterinary_access=False, segment_access=[])
            return attrs
        if requested is None and self.instance is not None and "role" not in attrs:
            return attrs
        if requested is None:
            if self.instance is not None:
                codes = set(self.instance.segment_access or [])
            else:
                # Older payload (crops flag + species): map species to their segments.
                codes = {catalog.CROPS} if attrs.get("can_operate_crops") else set()
                for species in attrs.get("allowed_livestock", []):
                    codes |= {segment.code for segment in catalog.REGISTRY if segment.species == species.code}
        else:
            if not isinstance(requested, (list, tuple)):
                raise serializers.ValidationError({"segments": translate_message("Informe a lista de segmentos.")})
            codes = set(requested)
        if role == "veterinarian":
            codes.discard(catalog.VETERINARY)
        organization = self.context.get("organization") or getattr(self.instance, "organization", None)
        try:
            codes = catalog.validate_member_segments(codes, organization, role)
        except DjangoValidationError as error:
            raise serializers.ValidationError({"segments": error.messages})
        from apps.livestock.models import Species

        legacy = catalog.legacy_scope(codes)
        attrs["segment_access"] = [code for code in catalog.ALL_SEGMENTS if code in codes]
        attrs["can_operate_crops"] = legacy["can_operate_crops"]
        attrs["allowed_livestock"] = list(Species.objects.filter(code__in=legacy["species"]))
        attrs["veterinary_access"] = role == "operator" and legacy["veterinary_access"]
        return attrs


class OrganizationMemberSerializer(OperatorScopeValidationMixin, WhatsAppContactMixin, serializers.ModelSerializer):
    contacts = UserContactSerializer(many=True, required=False, allow_null=True)
    whatsapp_reproductive_alerts = serializers.BooleanField(source="notification_preference.whatsapp_reproductive_alerts", required=False, default=False)
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    segments = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'email', 'full_name', 'role', 'role_display', 'segments', 'can_operate_crops', 'allowed_livestock', 'operator_read_only', 'organization_responsible',
            'phone', 'phone_is_whatsapp', 'phone_is_telegram', 'contacts', 'receive_system_alerts', 'whatsapp_reproductive_alerts', 'avatar', 'is_active', 'created_at'
        ]
        read_only_fields = ['id', 'email', 'created_at', 'organization_responsible']


class CreateMemberSerializer(OperatorScopeValidationMixin, UserCreateSerializer):
    can_operate_crops = serializers.BooleanField(default=False)
    operator_read_only = serializers.BooleanField(default=False)
    allowed_livestock = serializers.PrimaryKeyRelatedField(queryset=Species.objects.all(), many=True, required=False)

    class Meta(UserCreateSerializer.Meta):
        fields = [*UserCreateSerializer.Meta.fields, "can_operate_crops", "allowed_livestock", "operator_read_only"]
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(choices=User.Role.choices, default='operator')
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, min_length=8)
    password_confirm = serializers.CharField(write_only=True)

    def validate(self, data):
        if data.get("password") != data.get("password_confirm"):
            raise serializers.ValidationError({"password_confirm": translate_message("As senhas não conferem.")})
        return super().validate(data)
