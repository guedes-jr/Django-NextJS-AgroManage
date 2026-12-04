from celery import shared_task
from apps.organizations.models import Organization
from .adoption import aggregate_organization


@shared_task
def refresh_organization_adoption():
    completed = 0
    for organization_id in Organization.objects.values_list("pk", flat=True).iterator(chunk_size=200):
        aggregate_organization(organization_id)
        completed += 1
    return {"completed": completed}


@shared_task
def process_organization_batch(batch_id):
    from .organization_batches import process_batch
    process_batch(batch_id)


@shared_task
def resume_organization_batches():
    from .models import OrganizationBatch
    for batch_id in OrganizationBatch.objects.filter(status__in=["queued", "running"]).values_list("pk", flat=True).iterator(chunk_size=100):
        process_organization_batch.delay(str(batch_id))


@shared_task
def refresh_organization_quota_snapshots():
    from django.utils import timezone
    from apps.billing.quotas import organization_usage
    from .models import OrganizationQuotaSnapshot
    completed = 0
    for organization_id in Organization.objects.values_list("pk", flat=True).iterator(chunk_size=200):
        usage = organization_usage(organization_id)
        near_limit = any(resource["status"] != "normal" for resource in usage["resources"].values())
        OrganizationQuotaSnapshot.objects.update_or_create(organization_id=organization_id, defaults={"near_limit": near_limit, "calculated_at": timezone.now()})
        completed += 1
    return {"completed": completed}


@shared_task
def generate_organization_export(job_id):
    from .exports.service import generate_export
    generate_export(job_id)


@shared_task
def maintain_organization_exports():
    from .exports.service import maintain_exports
    maintain_exports()


@shared_task
def process_organization_recovery(job_id):
    from .recovery.service import process_recovery
    process_recovery(job_id)


@shared_task
def maintain_organization_recoveries():
    from .recovery.service import maintain_recoveries
    maintain_recoveries()


@shared_task
def purge_background_task_runs():
    """Retention of the background task history: successes 14 days, failures/retries 90 days.

    Runs that stayed queued/running for more than 7 days were lost by the broker or a restarted
    worker and are removed too. Deletes in batches to keep locks short."""
    from datetime import timedelta

    from django.db.models import Q
    from django.utils import timezone

    from .models import BackgroundTaskRun
    from .task_signals import routine_task_id, routine_tasks

    now = timezone.now()
    S = BackgroundTaskRun.Status
    expired = (
        Q(status=S.SUCCESS, created_at__lt=now - timedelta(days=14))
        | Q(status__in=[S.FAILURE, S.RETRY], created_at__lt=now - timedelta(days=90))
        | Q(status__in=[S.QUEUED, S.RUNNING], created_at__lt=now - timedelta(days=7))
    )
    keep = [routine_task_id(name) for name in routine_tasks()]
    queryset = BackgroundTaskRun.objects.filter(expired).exclude(task_id__in=keep)
    removed = 0
    while True:
        ids = list(queryset.values_list("pk", flat=True)[:5000])
        if not ids:
            break
        removed += BackgroundTaskRun.objects.filter(pk__in=ids).delete()[0]
    return {"removed": removed}
