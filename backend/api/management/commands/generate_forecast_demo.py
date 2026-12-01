"""Write an explicitly synthetic forecast fixture without touching the database."""
import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from api.offices.mayor.cause_forecasting import synthetic_demo_fixture


class Command(BaseCommand):
    help = 'Generate a synthetic monthly forecast fixture; this command never writes to PostgreSQL.'

    def add_arguments(self, parser):
        default_output = Path(__file__).resolve().parents[4] / '.tmp' / 'cause-forecast-demo.json'
        parser.add_argument('--output', type=Path, default=default_output,
            help='Fixture JSON output path (defaults to .tmp/cause-forecast-demo.json).')
        parser.add_argument('--months', type=int, default=120,
            help='Number of complete historical months to generate (minimum 96).')
        parser.add_argument('--seed', type=int, default=20261129,
            help='Deterministic pseudo-random seed for the synthetic counts.')
        parser.add_argument('--as-of', help='Optional ISO date used for the fixture timeline (YYYY-MM-DD).')

    def handle(self, *args, **options):
        as_of = timezone.localdate()
        if options['as_of']:
            from datetime import date
            try:
                as_of = date.fromisoformat(options['as_of'])
            except ValueError as error:
                raise CommandError('--as-of must use YYYY-MM-DD.') from error
        try:
            payload = synthetic_demo_fixture(as_of, options['months'], options['seed'])
        except ValueError as error:
            raise CommandError(str(error)) from error

        destination = options['output'].expanduser().resolve()
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(payload, indent=2) + '\n', encoding='utf-8')
        self.stdout.write(self.style.SUCCESS(
            f'Wrote synthetic-only fixture to {destination}; no application rows or database tables were changed.'
        ))
