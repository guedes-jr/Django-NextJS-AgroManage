from datetime import timedelta
from types import SimpleNamespace

from django.test import TestCase
from django.utils import timezone

from apps.platform_admin import task_signals as signals
from apps.platform_admin.models import BackgroundTaskRun
from apps.platform_admin.tasks import purge_background_task_runs

ROUTINE = "apps.notifications.tasks.process_whatsapp_outbox"  # every 30 s
DAILY = "apps.billing.tasks.run_recurring_billing"  # crontab


def run(name, task_id, *, state="SUCCESS", retval=None, started_ago=None):
    task = SimpleNamespace(name=name)
    signals.task_queued(sender=name, headers={"id": task_id})
    signals.task_started(task_id=task_id, task=task)
    if started_ago is not None:
        signals._started[task_id] = timezone.now() - started_ago
    signals.task_finished(task_id=task_id, task=task, retval=retval, state=state)


class BackgroundTaskRunHistoryTests(TestCase):
    def test_routines_come_from_the_short_interval_beat_entries(self):
        routines = signals.routine_tasks()
        self.assertIn(ROUTINE, routines)
        self.assertIn("apps.tasks.tasks.collect_agenda_reminders", routines)
        self.assertNotIn(DAILY, routines)

    def test_fast_routine_runs_refresh_a_single_row(self):
        for number in range(5):
            run(ROUTINE, f"id-{number}", retval={"sent": number})
        rows = BackgroundTaskRun.objects.filter(task_name=ROUTINE)
        self.assertEqual(rows.count(), 1)
        row = rows.get()
        self.assertEqual((row.task_id, row.status, row.result_summary), (signals.routine_task_id(ROUTINE), "success", "{'sent': 4}"))
        self.assertIsNotNone(row.finished_at)
        self.assertEqual(signals._started, {})

    def test_slow_or_failed_routine_runs_keep_their_own_row(self):
        run(ROUTINE, "slow", started_ago=timedelta(seconds=10))
        task = SimpleNamespace(name=ROUTINE)
        signals.task_started(task_id="broken", task=task)
        signals.task_failed(task_id="broken", exception=ValueError("boom"), sender=task)
        signals.task_finished(task_id="broken", task=task, state="FAILURE")
        slow = BackgroundTaskRun.objects.get(task_id="slow")
        self.assertEqual(slow.status, "success")
        self.assertGreaterEqual(slow.duration_ms, 10000)
        broken = BackgroundTaskRun.objects.get(task_id="broken")
        self.assertEqual((broken.status, broken.error_class, broken.error_message), ("failure", "ValueError", "boom"))
        self.assertIsNotNone(broken.started_at)

    def test_other_tasks_keep_full_history(self):
        run(DAILY, "daily-1")
        run(DAILY, "daily-2")
        self.assertEqual(BackgroundTaskRun.objects.filter(task_name=DAILY, status="success").count(), 2)

    def test_retention_purges_old_rows_and_keeps_recent_failures_and_routine_rows(self):
        now = timezone.now()

        def old(days, **fields):
            return BackgroundTaskRun.objects.create(task_name=DAILY, **fields).pk, days

        rows = {
            "old-success": old(15, task_id="a", status="success"),
            "recent-success": old(13, task_id="b", status="success"),
            "old-failure": old(91, task_id="c", status="failure"),
            "recent-failure": old(30, task_id="d", status="failure"),
            "stuck-queued": old(8, task_id="e", status="queued"),
            "routine": old(400, task_id=signals.routine_task_id(ROUTINE), status="success"),
        }
        for pk, days in rows.values():
            BackgroundTaskRun.objects.filter(pk=pk).update(created_at=now - timedelta(days=days))
        self.assertEqual(purge_background_task_runs(), {"removed": 3})
        kept = set(BackgroundTaskRun.objects.values_list("task_id", flat=True))
        self.assertEqual(kept, {"b", "d", signals.routine_task_id(ROUTINE)})
