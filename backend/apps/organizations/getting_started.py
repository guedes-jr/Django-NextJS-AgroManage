"""First-operation checklist (plan section 11), starting with dairy.

Progress comes only from records confirmed on the server, in the organization scope, so it is the
same on every device and counts records that existed before the checklist.
"""
from django.utils import timezone
from rest_framework.exceptions import ValidationError

DAIRY = "pecuaria-leiteira"


def _dairy_steps(organization, user):
    from apps.farms.models import Farm
    from apps.livestock.models import Animal, AnimalBatch, CattleMilkDailyTotal, CattleMilkRecord
    from common.operator_access import effective_access

    access = effective_access(user)
    manager = user.role in ("admin", "manager")
    can_record = manager or (DAIRY in (access.get("segments") or []) and not access.get("read_only"))
    farm = Farm.objects.filter(organization=organization).order_by("created_at").first()
    animals = (
        Animal.objects.filter(farm__organization=organization, species__code="bovinos", cattle_purpose="dairy").exists()
        or AnimalBatch.objects.filter(farm__organization=organization, species__code="bovinos", cattle_purpose="dairy").exists()
    )
    first_milk = (
        CattleMilkRecord.objects.filter(animal__farm__organization=organization).order_by("created_at").values_list("created_at", flat=True).first()
        or CattleMilkDailyTotal.objects.filter(farm__organization=organization).order_by("created_at").values_list("created_at", flat=True).first()
    )
    return [
        {"code": "farm", "done": farm is not None, "allowed": manager, "farm": {"id": str(farm.pk), "name": farm.name} if farm else None},
        {"code": "dairy_animals", "done": animals, "allowed": can_record},
        {"code": "first_milk", "done": bool(first_milk), "allowed": can_record},
    ], first_milk


def checklist(user):
    from apps.billing.models import Subscription
    from apps.billing.segments import contracted_segments

    organization = getattr(user, "organization", None)
    subscription = Subscription.objects.filter(organization=organization).first() if organization else None
    empty = {"visible": False, "state": "", "segments": []}
    # Self-service organizations after their first access; platform-created ones never see it.
    # Administrators and managers set the organization up; other roles keep their usual home.
    if subscription is None or not subscription.onboarding_required or not subscription.onboarding_completed_at or user.role not in ("admin", "manager"):
        return empty
    segments = []
    if DAIRY in contracted_segments(organization):
        steps, first_milk = _dairy_steps(organization, user)
        if first_milk and subscription.first_operation_at is None:
            subscription.first_operation_at = first_milk
            subscription.save(update_fields=["first_operation_at", "updated_at"])
        segments.append({"code": DAIRY, "steps": steps, "completed": all(step["done"] for step in steps)})
    if not segments:
        return empty
    completed = all(item["completed"] for item in segments)
    if completed and subscription.checklist_completed_at is None:
        subscription.checklist_completed_at = timezone.now()
        subscription.save(update_fields=["checklist_completed_at", "updated_at"])
    visible = not completed and subscription.checklist_state != "dismissed"
    return {
        "visible": visible, "state": subscription.checklist_state or "active", "completed": completed, "segments": segments,
        "metrics": {"onboarding_completed_at": subscription.onboarding_completed_at, "first_operation_at": subscription.first_operation_at},
    }


def update_checklist(user, action):
    from apps.billing.models import Subscription

    if user.role not in ("admin", "manager"):
        raise ValidationError({"detail": "Somente administradores e gerentes adiam ou retomam o checklist."})
    subscription = Subscription.objects.filter(organization_id=user.organization_id).first()
    states = {"postpone": "postponed", "resume": "", "dismiss": "dismissed"}
    if subscription is None or action not in states:
        raise ValidationError({"action": "Ação inválida."})
    subscription.checklist_state = states[action]
    subscription.save(update_fields=["checklist_state", "updated_at"])
    return checklist(user)
