from threading import Event
from unittest.mock import patch

from django.db import OperationalError
from django.test import SimpleTestCase

from api.shared.email_worker import run_email_queue


class EmailQueueWorkerTests(SimpleTestCase):
    def test_recovers_from_database_error_and_stops_between_deliveries(self):
        stop = Event()

        def deliver_and_stop(pk):
            stop.set()

        with (
            patch('api.shared.email_worker.pending_email_ids',
                  side_effect=[OperationalError('database disconnected'), [1, 2]]) as pending,
            patch('api.shared.email_worker.EmailService.deliver', side_effect=deliver_and_stop) as deliver,
            patch('api.shared.email_worker.close_old_connections'),
            patch('api.shared.email_worker.connections.close_all') as close_connections,
            patch.object(stop, 'wait', side_effect=[False, AssertionError('worker failed to stop')]),
            self.assertLogs('api.shared.email_worker', level='ERROR'),
        ):
            run_email_queue(stop, poll_seconds=0)

        self.assertEqual(pending.call_count, 2)
        deliver.assert_called_once_with(1)
        close_connections.assert_called_once()
