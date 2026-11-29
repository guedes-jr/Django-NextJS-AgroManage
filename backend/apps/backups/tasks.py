from celery import shared_task


@shared_task(name="apps.backups.tasks.process_backup", acks_late=True)
def process_backup(run_id):
    """Runs on the dedicated ``backups`` queue (its own worker and concurrency)."""
    from .service import process

    run = process(run_id)
    return run.status if run else None


@shared_task(name="apps.backups.tasks.schedule_backups")
def schedule_backups():
    from .service import maintain, schedule_due, send_alert_emails

    maintain()
    queued = schedule_due()
    send_alert_emails()
    return queued
