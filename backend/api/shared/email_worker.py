"""Deliver pending notification emails off the HTTP request threads."""

import logging

from django.db import close_old_connections, connections

from api.shared.email_notifications import EmailService, pending_email_ids


logger = logging.getLogger(__name__)


def run_email_queue(stop, poll_seconds=10):
    try:
        while not stop.is_set():
            try:
                close_old_connections()
                for pk in pending_email_ids(limit=20):
                    if stop.is_set():
                        return
                    EmailService.deliver(pk)
            except Exception:
                logger.exception('Email queue could not finish processing pending notifications.')
            stop.wait(poll_seconds)
    finally:
        connections.close_all()
