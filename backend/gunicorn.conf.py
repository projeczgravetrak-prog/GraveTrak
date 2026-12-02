"""Start the email queue consumer in the existing Render web service."""

from threading import Event, Thread


def post_worker_init(worker):
    from django.conf import settings
    from api.shared.email_notifications import email_configuration_issues
    from api.shared.email_worker import run_email_queue

    if not settings.ON_RENDER:
        return

    issues = email_configuration_issues()
    if issues:
        worker.log.warning('Email queue paused. Check Render environment variables: %s', ', '.join(issues))
        return

    worker.email_queue_stop = Event()
    Thread(
        target=run_email_queue,
        args=(worker.email_queue_stop,),
        daemon=True,
        name='gravetrak-email-queue',
    ).start()
    worker.log.info('Brevo email queue worker started.')


def worker_exit(server, worker):
    stop = getattr(worker, 'email_queue_stop', None)
    if stop:
        stop.set()
