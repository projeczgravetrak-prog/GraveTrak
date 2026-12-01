"""Coverage tests for the forecast command and deployment entry points."""

import json
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase


class ForecastCommandCoverageTests(TestCase):
    def test_evaluate_cause_ets_writes_read_only_report(self):
        output_path = Path('cause-forecast.json')
        history = {
            'as_of': '2026-11-30',
            'quality': {'eligible_records': 0, 'synthetic_demo_records': 0},
            'causes': [],
            'monthly': [],
            'yearly': [],
        }
        report = {
            'as_of': '2026-11-30', 'months': [], 'years': [],
            'decision': {'evaluated_ets': None},
        }
        with patch('api.management.commands.evaluate_cause_ets.historical_rows', return_value=[]), \
                patch('api.management.commands.evaluate_cause_ets.aggregate_history', return_value=history), \
                patch('api.management.commands.evaluate_cause_ets.run_study', return_value=report), \
                patch('api.management.commands.evaluate_cause_ets.version', return_value='test'), \
                patch.object(Path, 'mkdir'), patch.object(Path, 'write_text') as write_text:
            stdout = StringIO()
            call_command('evaluate_cause_ets', output=output_path, stdout=stdout)

        saved = json.loads(write_text.call_args.args[0])
        assert saved == {**report, 'runtime': {
            'Django': 'test', 'numpy': 'test', 'scipy': 'test', 'statsmodels': 'test'}}
        summary = json.loads(stdout.getvalue())
        assert summary['report'] == str(output_path)
        assert summary['eligible_records'] == 0
        assert summary['complete_months'] == 0
        assert summary['decision']['evaluated_ets'] is None


class DeploymentEntrypointCoverageTests(TestCase):
    def test_wsgi_and_asgi_expose_applications(self):
        import gravetrak_backend.asgi as asgi
        import gravetrak_backend.wsgi as wsgi

        assert asgi.application is not None
        assert wsgi.application is not None
