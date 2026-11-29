from decimal import Decimal
from rest_framework import serializers
from .models import Organization, OrganizationAddress, OrganizationContact

class OrganizationAddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizationAddress
        fields = [
            'id', 'label', 'postal_code', 'street', 'number', 
            'complement', 'neighborhood', 'city', 'state', 'is_main'
        ]

class OrganizationContactSerializer(serializers.ModelSerializer):
    contact_type_display = serializers.CharField(source='get_contact_type_display', read_only=True)

    class Meta:
        model = OrganizationContact
        fields = [
            'id', 'name', 'contact_type', 'contact_type_display', 'value', 'is_main'
        ]

class OrganizationSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    plan_display = serializers.CharField(source='get_plan_display', read_only=True)
    addresses = OrganizationAddressSerializer(many=True, read_only=True)
    contacts = OrganizationContactSerializer(many=True, read_only=True)
    farms_count = serializers.SerializerMethodField()
    storage_used = serializers.SerializerMethodField()
    subscription = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = [
            'id', 'name', 'slug', 'document', 'plan', 'plan_display', 'language',
            'is_active', 'status', 'status_display', 'status_changed_at', 'logo', 'address', 'phone', 'email',
            'addresses', 'contacts', 'farms_count', 'storage_used',
            'subscription', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'slug', 'plan', 'is_active', 'status', 'status_changed_at', 'created_at', 'updated_at']

    def get_farms_count(self, obj):
        return obj.farms.filter(is_active=True).count()

    def get_storage_used(self, obj):
        from apps.billing.quotas import organization_storage_usage
        return organization_storage_usage(obj.pk) / (1024 * 1024)

    def get_subscription(self, obj):
        subscription = getattr(obj, "subscription", None)
        if not subscription:
            return None
        items = [{
            "id": str(item.id),
            "tier_id": str(item.tier_id),
            "segment_code": item.segment_code,
            "segment_name": item.segment_name,
            "segment_subtitle": item.segment_subtitle,
            "tier_label": item.tier_label,
            "monthly_price": item.monthly_price,
            "discount_percent": item.discount_percent,
            "final_monthly_price": item.final_monthly_price,
        } for item in subscription.items.all() if item.is_active]  # Inactive segments stay hidden from the client.
        from apps.billing.gateways.registry import enabled_methods_for
        from apps.billing.pricing import breakdown

        price = breakdown(subscription)
        monthly_total = Decimal(price["total"])
        return {
            "plan_name": subscription.plan.name,
            "plan_code": subscription.plan.code,
            "status": subscription.status,
            "billing_cycle": subscription.billing_cycle,
            "current_period_ends_at": subscription.current_period_ends_at,
            "trial_ends_at": subscription.trial_ends_at,
            "preferred_payment_method": subscription.preferred_payment_method,
            # Methods enabled in the organization's gateway (Web and Mobile show only these).
            "payment_methods": list(enabled_methods_for(subscription.organization)),
            "price": price,
            "has_active_discount": Decimal(price["discount_total"]) > 0,
            "monthly_total": monthly_total,
            "billing_total": monthly_total * (12 if subscription.billing_cycle == "yearly" else 1),
            "items": items,
        }
