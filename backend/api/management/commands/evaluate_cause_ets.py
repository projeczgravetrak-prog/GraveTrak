"""Compare seven candidate forecasts against the configured GraveTrak database."""
import json
from importlib.metadata import version
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import connection, transaction
from django.utils import timezone

from api.models import StatusAuditLog
from api.offices.mayor.cause_forecast_study import run_study
from api.offices.mayor.cause_forecasting import aggregate_history, historical_rows


class Command(BaseCommand):
    help = 'Run a read-only ETS comparison and save an aggregate JSON report.'

    def add_arguments(self, parser):
        parser.add_argument('--output', required=True, type=Path)

    def handle(self, *args, **options):
        outermost_transaction = not connection.in_atomic_block
        with transaction.atomic():
            if connection.vendor == 'postgresql' and outermost_transaction:
                with connection.cursor() as cursor:
                    cursor.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
            rows = list(historical_rows(include_availability=True))
            logs = list(StatusAuditLog.objects.order_by('application_id', 'changed_at', 'pk')
                .values('application_id', 'old_status', 'new_status', 'changed_at'))
        history = aggregate_history(rows, timezone.localdate())
        report = run_study(history, rows, logs)
        report['runtime'] = {name: version(name) for name in ('Django', 'numpy', 'scipy', 'statsmodels')}
        path = options['output']
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n', encoding='utf-8')
        self.stdout.write(json.dumps({
            'report': str(path), 'as_of': report['as_of'],
            'eligible_records': history['quality'].get('eligible_records', 0),
            'demo_labels': history['quality'].get('synthetic_demo_records', 0),
            'complete_months': len(report['months']), 'complete_years': len(report['years']),
            'decision': report['decision'],
        }, allow_nan=False))
