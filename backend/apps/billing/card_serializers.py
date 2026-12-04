from django.utils import timezone
from rest_framework import serializers


class CardRegistrationSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    number = serializers.RegexField(r"^[0-9]{13,19}\Z", write_only=True)
    expiry_month = serializers.IntegerField(min_value=1, max_value=12)
    expiry_year = serializers.IntegerField(min_value=2000, max_value=2099)
    cvv = serializers.RegexField(r"^[0-9]{3,4}\Z", write_only=True)
    document = serializers.RegexField(r"^(?:[0-9]{11}|[0-9]{14})\Z")
    email = serializers.EmailField()
    postal_code = serializers.RegexField(r"^[0-9]{8}\Z")
    address_number = serializers.CharField(max_length=20)
    phone = serializers.RegexField(r"^[0-9]{10,11}\Z")

    def validate(self, data):
        today = timezone.localdate()
        if (data["expiry_year"], data["expiry_month"]) < (today.year, today.month):
            raise serializers.ValidationError("Informe a validade de um cartão vigente.")
        return data


class CardSelectionSerializer(serializers.Serializer):
    card_id = serializers.UUIDField()
    expected_amount = serializers.DecimalField(max_digits=14, decimal_places=2)
