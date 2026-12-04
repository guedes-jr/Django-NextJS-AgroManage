"""Background task history (platform panel).

Routines that Celery Beat runs every few seconds/minutes (``ROUTINE_MAX_INTERVAL``) used to leave
three writes and one new row per run (~14k rows/day, all "success, nothing to do"). Now a fast,
successful routine run only refreshes one row per task (``routine:<task name>``), which keeps the
"last run" visible in the panel; failures, retries and slow runs still get their own row. Old rows
are purged by ``purge_background_task_runs``.
"""
from celery.signals import before_task_publish, task_failure, task_postrun, task_prerun, task_retry
from django.conf import settings
from django.utils import timezone

from .models import BackgroundTaskRun

ROUTINE_MAX_INTERVAL = 300  # seconds between runs for a beat task to count as a routine
SLOW_ROUTINE_MS = 5000  # a routine run slower than this is kept as its own row
_started = {}  # task_id -> start time of routine runs (prerun and postrun run in the same worker process)


def _safe_text(value, limit=1000):
    return str(value or "")[:limit]


def routine_tasks():
    names = set()
    for entry in getattr(settings, "CELERY_BEAT_SCHEDULE", {}).values():
        schedule = entry.get("schedule")
        if isinstance(schedule, (int, float)):
            seconds = schedule
        elif hasattr(getattr(schedule, "run_every", None), "total_seconds"):  # celery.schedules.schedule
            seconds = schedule.run_every.total_seconds()
        else:  # crontab: daily/hourly jobs keep their full history
            continue
        if seconds <= ROUTINE_MAX_INTERVAL:
            names.add(entry["task"])
    return names


def routine_task_id(task_name):
    return f"routine:{task_name}"


def is_routine(task_name):
    return task_name in routine_tasks()


@before_task_publish.connect
def task_queued(sender=None, headers=None, **kwargs):
    task_id = (headers or {}).get("id")
    if task_id and not is_routine(sender):
        BackgroundTaskRun.objects.get_or_create(task_id=task_id, defaults={"task_name": sender or "unknown"})


@task_prerun.connect
def task_started(task_id=None, task=None, **kwargs):
    if is_routine(task.name):
        _started[task_id] = timezone.now()
        return
    BackgroundTaskRun.objects.update_or_create(
        task_id=task_id,
        defaults={"task_name": task.name, "status": BackgroundTaskRun.Status.RUNNING, "started_at": timezone.now()},
    )


def _finish_routine(task_id, task, retval, state):
    """Fast successful routine run: refresh the task's single row. Returns False to keep a full row."""
    started = _started.pop(task_id, None)
    finished = timezone.now()
    duration = int((finished - started).total_seconds() * 1000) if started else None
    if state != "SUCCESS" or (duration or 0) >= SLOW_ROUTINE_MS:
        if started:
            BackgroundTaskRun.objects.update_or_create(task_id=task_id, defaults={"task_name": task.name, "started_at": started})
        return False
    BackgroundTaskRun.objects.update_or_create(task_id=routine_task_id(task.name), defaults={
        "task_name": task.name, "status": BackgroundTaskRun.Status.SUCCESS, "started_at": started,
        "finished_at": finished, "duration_ms": duration, "result_summary": _safe_text(retval),
        "error_class": "", "error_message": "",
    })
    return True


@task_postrun.connect
def task_finished(task_id=None, task=None, retval=None, state=None, **kwargs):
    if is_routine(task.name) and _finish_routine(task_id, task, retval, state):
        return
    run, _ = BackgroundTaskRun.objects.get_or_create(task_id=task_id, defaults={"task_name": task.name})
    run.status = BackgroundTaskRun.Status.SUCCESS if state == "SUCCESS" else run.status
    run.finished_at = timezone.now()
    if run.started_at:
        run.duration_ms = int((run.finished_at - run.started_at).total_seconds() * 1000)
    run.result_summary = _safe_text(retval)
    run.save()


@task_failure.connect
def task_failed(task_id=None, exception=None, sender=None, **kwargs):
    run, _ = BackgroundTaskRun.objects.get_or_create(task_id=task_id, defaults={"task_name": getattr(sender, "name", "unknown")})
    run.status = BackgroundTaskRun.Status.FAILURE
    run.finished_at = timezone.now()
    run.error_class = exception.__class__.__name__ if exception else "Error"
    run.error_message = _safe_text(exception)
    run.save()


@task_retry.connect
def task_retried(request=None, reason=None, sender=None, **kwargs):
    task_id = getattr(request, "id", None)
    if not task_id:
        return
    run, _ = BackgroundTaskRun.objects.get_or_create(
        task_id=task_id,
        defaults={"task_name": getattr(sender, "name", "unknown")},
    )
    run.status = BackgroundTaskRun.Status.RETRY
    run.error_class = reason.__class__.__name__ if reason else "Retry"
    run.error_message = _safe_text(reason)
    run.save(update_fields=("status", "error_class", "error_message", "updated_at"))
