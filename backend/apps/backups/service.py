"""Backup pipeline: generate (export generator) → encrypt → transfer (storage provider) → verify.

Each stage records its own state and attempt; a retry repeats only the failed stage of the
same run. The encrypted package stays in the private export storage until the copy is
verified at the destination, then it is removed. Keys, credentials and content never reach
logs or the audit trail: errors keep only stable codes.
"""
import hashlib
import tempfile
import uuid
from datetime import datetime, time, timedelta
from pathlib import Path
from types import SimpleNamespace

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Sum
from django.utils import timezone

from apps.integrations.results import ConfigurationError, IntegrationError
from apps.platform_admin.exports.capture import Capture, sha256_file
from apps.platform_admin.exports.storage import ExportStorage

from . import crypto
from .models import BackupPolicy, BackupRun

OPEN = (BackupRun.Status.QUEUED, BackupRun.Status.GENERATING, BackupRun.Status.TRANSFERRING, BackupRun.Status.VERIFYING)
STAGES = ("generate", "transfer", "verify")
LEASE = timedelta(hours=3)
MAX_STAGE_ATTEMPTS = 3


def policy_for(organization):
    policy, _ = BackupPolicy.objects.get_or_create(organization=organization, defaults={"retention": settings.BACKUP_DEFAULT_RETENTION})
    return policy


def next_run_at(policy, now=None):
    """Next scheduled moment in the server timezone (``TIME_ZONE``)."""
    if not policy.enabled:
        return None
    now = timezone.localtime(now or timezone.now())
    candidate = timezone.make_aware(datetime.combine(now.date(), time(policy.hour)), now.tzinfo)
    if policy.frequency == BackupPolicy.Frequency.WEEKLY:
        candidate += timedelta(days=(policy.weekday - candidate.weekday()) % 7)
    if candidate <= now:
        candidate += timedelta(days=7 if policy.frequency == BackupPolicy.Frequency.WEEKLY else 1)
    return candidate


def destination(organization):
    from apps.integrations.registry import provider_for

    return provider_for("storage", organization=organization)


def request_run(organization, *, trigger=BackupRun.Trigger.MANUAL, user=None, scheduled_for=None):
    """Queues one run; an open run of the organization is returned instead of a second one."""
    try:
        with transaction.atomic():
            run = BackupRun.objects.create(organization=organization, trigger=trigger, requested_by=user, scheduled_for=scheduled_for,
                                           stages={stage: "pending" for stage in STAGES})
    except IntegrityError:
        return BackupRun.objects.filter(organization=organization, status__in=OPEN).first(), False
    from .tasks import process_backup

    transaction.on_commit(lambda: process_backup.apply_async(args=[str(run.pk)], queue=settings.BACKUP_QUEUE))
    return run, True


def _attempt(run, stage, result, code=""):
    run.attempts = [*run.attempts, {"stage": stage, "result": result, "code": code, "at": timezone.now().isoformat()}][-30:]


def _claim(run_id):
    token = uuid.uuid4()
    with transaction.atomic():
        run = BackupRun.objects.select_for_update().select_related("organization").get(pk=run_id)
        if run.status not in OPEN or (run.lease_until and run.lease_until > timezone.now()):
            return None, None
        run.lease_token, run.lease_until = token, timezone.now() + LEASE
        run.save(update_fields=["lease_token", "lease_until", "updated_at"])
    return run, token


def _stage_attempts(run, stage):
    return sum(1 for item in run.attempts if item["stage"] == stage and item["result"] == "failed")


def _fail(run, stage, code):
    run.stages = {**run.stages, stage: "failed"}
    _attempt(run, stage, "failed", code)
    run.error_stage, run.error_code = stage, code[:60]
    run.status = BackupRun.Status.FAILED if _stage_attempts(run, stage) >= MAX_STAGE_ATTEMPTS else BackupRun.Status.QUEUED
    run.lease_token = run.lease_until = None
    run.save()


def _done(run, stage, **fields):
    run.stages = {**run.stages, stage: "done"}
    _attempt(run, stage, "done")
    for key, value in fields.items():
        setattr(run, key, value)
    run.save()


def _generate(run, storage):
    run.status = BackupRun.Status.GENERATING
    run.stages = {**run.stages, "generate": "running"}
    run.save(update_fields=["status", "stages", "updated_at"])
    from apps.platform_admin.exports.service import package_capture

    work = Path(storage.path("work"))
    work.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(prefix=f"backup-{run.pk}-", dir=work) as directory:
        capture = Capture(run.organization_id, directory).run()
        package = Path(directory) / "package.zip"
        job = SimpleNamespace(format="recovery", organization_id=run.organization_id, pk=run.pk)
        summary = package_capture(job, capture, package)
        name = f"backups/{run.organization_id}/{run.pk}.fmbk"
        target = Path(storage.path(name))
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        meta = crypto.encrypt_file(package, target, organization_id=run.organization_id)
    _done(run, "generate", local_name=name, size=target.stat().st_size, sha256=sha256_file(target), md5=_md5(target),
          plaintext_sha256=meta["plaintext_sha256"], key_version=meta["key_version"], wrapped_key=meta["wrapped_key"],
          summary={key: summary[key] for key in ("format_version", "snapshot_at", "records", "files") if key in summary}, generated_at=timezone.now())


def _md5(path):
    digest = hashlib.md5(usedforsecurity=False)
    with open(path, "rb") as reader:
        for block in iter(lambda: reader.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _transfer(run, storage, provider):
    run.status = BackupRun.Status.TRANSFERRING
    run.stages = {**run.stages, "transfer": "running"}
    run.destination, run.destination_name = provider.configuration, provider.display_name
    run.save(update_fields=["status", "stages", "destination", "destination_name", "updated_at"])
    quota = provider.quota() if hasattr(provider, "quota") else {}
    if quota.get("limit") and quota["limit"] - quota.get("usage", 0) < (run.size or 0):
        raise IntegrationError("Cota insuficiente no destino.", reason="quota_exceeded")
    stamp = timezone.localtime(run.generated_at or timezone.now()).strftime("%Y%m%d-%H%M")
    remote_name = f"fazenda-mais-{run.organization_id}-{stamp}-{str(run.pk)[:8]}.fmbk"

    def keep_session(uri):
        # Saved at once (and in memory, so a failure save keeps it) to resume after a drop.
        run.upload_session = uri
        BackupRun.objects.filter(pk=run.pk).update(upload_session=uri)

    stored = provider.upload(storage.path(run.local_name), name=remote_name, session_uri=run.upload_session, on_session=keep_session)
    _done(run, "transfer", remote_id=stored.remote_id, remote_name=stored.name, upload_session="", transferred_at=timezone.now())


def _verify(run, storage, provider):
    run.status = BackupRun.Status.VERIFYING
    run.stages = {**run.stages, "verify": "running"}
    run.save(update_fields=["status", "stages", "updated_at"])
    remote = provider.stat(run.remote_id)
    if remote.size != run.size or (remote.checksum and remote.checksum != run.md5):
        raise IntegrationError("A cópia no destino difere do pacote gerado.", reason="checksum_mismatch")
    _done(run, "verify", status=BackupRun.Status.VERIFIED, verified_at=timezone.now(), error_stage="", error_code="", lease_token=None, lease_until=None)
    try:
        storage.delete(run.local_name)
    except OSError:
        pass  # the maintenance sweep removes leftovers
    BackupRun.objects.filter(pk=run.pk).update(local_name="")


def process(run_id):
    run, token = _claim(run_id)
    if run is None:
        return None
    storage = ExportStorage()
    stage = next((item for item in STAGES if run.stages.get(item) != "done"), None)
    try:
        if run.stages.get("generate") != "done":
            stage = "generate"
            _generate(run, storage)
        provider = destination(run.organization)
        if run.stages.get("transfer") != "done":
            stage = "transfer"
            _transfer(run, storage, provider)
        if run.stages.get("verify") != "done":
            stage = "verify"
            _verify(run, storage, provider)
    except crypto.BackupKeyError:
        _fail(run, stage, "key_unavailable")
    except ConfigurationError:
        _fail(run, stage, "destination_not_configured")
    except IntegrationError as exc:
        _fail(run, stage, exc.reason or "provider_error")
    except Exception as exc:  # noqa: BLE001 — stored as a code only; content stays out of logs
        _fail(run, stage, getattr(exc, "code", "") or "failed")
    run.refresh_from_db()
    if run.status == BackupRun.Status.QUEUED:
        from .tasks import process_backup

        process_backup.apply_async(args=[str(run.pk)], queue=settings.BACKUP_QUEUE, countdown=300)
    elif run.status == BackupRun.Status.VERIFIED:
        apply_retention(run.organization)
    return run


def apply_retention(organization):
    policy = policy_for(organization)
    verified = BackupRun.objects.filter(organization=organization, status=BackupRun.Status.VERIFIED).order_by("-verified_at")
    for run in verified[max(policy.retention, 1):]:
        try:
            destination(organization).delete(run.remote_id)
        except (ConfigurationError, IntegrationError):
            continue  # tried again on the next sweep
        BackupRun.objects.filter(pk=run.pk).update(status=BackupRun.Status.EXPIRED, expired_at=timezone.now())


def schedule_due(now=None):
    """Beat (every 15 min): queue the organizations whose time arrived, without piling up copies."""
    now = now or timezone.now()
    queued = 0
    for policy in BackupPolicy.objects.filter(enabled=True, organization__is_active=True).select_related("organization"):
        last = BackupRun.objects.filter(organization=policy.organization, trigger=BackupRun.Trigger.SCHEDULED).order_by("-created_at").first()
        # Without a scheduled run yet, the first copy goes at the next slot after the policy was saved.
        reference = (last.scheduled_for or last.created_at) if last else policy.updated_at
        due = next_run_at(policy, reference)
        if due and due <= now:
            _, created = request_run(policy.organization, trigger=BackupRun.Trigger.SCHEDULED, scheduled_for=due)
            queued += int(created)
    return queued


def maintain(now=None):
    """Expired leases go back to the queue; temp packages of finished runs are removed."""
    now = now or timezone.now()
    from .tasks import process_backup

    for run in BackupRun.objects.filter(status__in=OPEN, lease_until__lt=now):
        BackupRun.objects.filter(pk=run.pk, lease_until__lt=now).update(lease_token=None, lease_until=None)
        process_backup.apply_async(args=[str(run.pk)], queue=settings.BACKUP_QUEUE)
    storage = ExportStorage()
    for run in BackupRun.objects.filter(status__in=[BackupRun.Status.FAILED, BackupRun.Status.EXPIRED]).exclude(local_name=""):
        try:
            storage.delete(run.local_name)
        except OSError:
            continue
        BackupRun.objects.filter(pk=run.pk).update(local_name="")


def alerts(organization, now=None):
    """Late copy, consecutive failures and insufficient quota (codes only)."""
    now = now or timezone.now()
    policy = policy_for(organization)
    result = []
    if not policy.enabled:
        return result
    last_verified = BackupRun.objects.filter(organization=organization, status=BackupRun.Status.VERIFIED).order_by("-verified_at").first()
    window = timedelta(days=8 if policy.frequency == BackupPolicy.Frequency.WEEKLY else 1, hours=6)
    if not last_verified and policy.created_at < now - window or last_verified and last_verified.verified_at < now - window:
        result.append({"code": "late", "severity": "warning"})
    recent = list(BackupRun.objects.filter(organization=organization).exclude(status__in=OPEN).order_by("-created_at").values_list("status", "error_code")[:3])
    if len(recent) == 3 and all(status == BackupRun.Status.FAILED for status, _ in recent):
        result.append({"code": "consecutive_failures", "severity": "critical"})
    if recent and recent[0][1] == "quota_exceeded":
        result.append({"code": "quota_exceeded", "severity": "critical"})
    return result


def describe_run(run):
    return {
        "id": str(run.pk), "status": run.status, "trigger": run.trigger, "stages": run.stages, "error_stage": run.error_stage, "error_code": run.error_code,
        "size": run.size, "destination": run.destination_name, "created_at": run.created_at, "generated_at": run.generated_at,
        "transferred_at": run.transferred_at, "verified_at": run.verified_at, "records": (run.summary or {}).get("records"),
    }


def overview(organization, *, limit=20):
    policy = policy_for(organization)
    runs = list(BackupRun.objects.filter(organization=organization).order_by("-created_at")[:limit])
    verified = BackupRun.objects.filter(organization=organization, status=BackupRun.Status.VERIFIED)
    last_verified = verified.order_by("-verified_at").first()
    storage = verified.aggregate(verified_count=Count("pk"), verified_bytes=Sum("size", default=0))
    try:
        destination_name = destination(organization).display_name
    except ConfigurationError:
        destination_name = None
    return {
        "policy": {"enabled": policy.enabled, "frequency": policy.frequency, "hour": policy.hour, "weekday": policy.weekday, "retention": policy.retention},
        "destination": destination_name, "next_run_at": next_run_at(policy),
        "last_verified": describe_run(last_verified) if last_verified else None, "storage": storage,
        "runs": [describe_run(run) for run in runs], "alerts": alerts(organization),
    }



ALERT_TEXT = {"late": "backup atrasado", "consecutive_failures": "três falhas seguidas", "quota_exceeded": "cota insuficiente no destino"}


def send_alert_emails(now=None):
    """E-mail platform administrators about backup alerts (each organization/alert at most once a day)."""
    from django.core.cache import cache
    from django.core.mail import send_mail

    from apps.platform_admin.models import PlatformStaffProfile

    lines = []
    for policy in BackupPolicy.objects.filter(enabled=True, organization__is_active=True).select_related("organization"):
        for alert in alerts(policy.organization, now):
            if cache.add(f"backup-alert:{policy.organization_id}:{alert['code']}", 1, timeout=86400):
                lines.append(f"- {policy.organization.name}: {ALERT_TEXT.get(alert['code'], alert['code'])}")
    if not lines:
        return 0
    recipients = sorted(set(PlatformStaffProfile.objects.filter(is_active=True, user__is_active=True, role__in=("platform_owner", "platform_admin"))
                            .exclude(user__email="").values_list("user__email", flat=True)))
    if recipients:
        send_mail(subject="Alertas de backup — Fazenda Mais", message="\n".join(lines) + f"\n\nPainel: {settings.FRONTEND_URL.rstrip('/')}/platform/backups",
                  from_email=settings.DEFAULT_FROM_EMAIL, recipient_list=recipients, fail_silently=True)
    return len(lines)
