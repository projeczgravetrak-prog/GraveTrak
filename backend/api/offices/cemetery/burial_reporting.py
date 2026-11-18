"""Dated, confirmed interments, deduplicated across legacy and application records."""
from datetime import date
import re
from django.utils import timezone
from api.models import BurialApplication, BurialRecord
from api.offices.cemetery.burial_records import BurialRecordSerializer, location_details


def age_at_death(birth, death, recorded_age=None):
    if death and death > timezone.localdate():
        return None
    if birth and death:
        if birth > death:
            return None
        return death.year - birth.year - ((death.month, death.day) < (birth.month, birth.day))
    return recorded_age if isinstance(recorded_age, int) and recorded_age >= 0 else None


def completed_burials(start, end):
    end = min(end, timezone.localdate())
    records = BurialRecord.objects.filter(verification='confirmed', actual_burial_date__range=(start, end)).select_related('application', 'niche', 'grave', 'plot__cemetery')
    rows = []
    serializer = BurialRecordSerializer()
    for record in records:
        app = record.application
        item = record.niche or record.grave or record.plot
        birth = serializer.get_deceased_date_of_birth(record)
        death = serializer.get_deceased_date_of_death(record)
        cemetery, location = location_details(item)
        rows.append(dict(reference=app.application_id if app else f'HIST-{record.pk}',
            deceased=app.deceased_name if app else getattr(item, 'name', '') or 'Historical occupant',
            date=record.actual_burial_date.isoformat(), status='Burial Confirmed',
            cemetery=record.burial_cemetery or cemetery or 'unknown', location=record.burial_location or location,
            age=age_at_death(date.fromisoformat(birth) if birth else None, date.fromisoformat(death) if death else None, app.deceased_age if app else None),
            sex=serializer.get_deceased_gender(record) or 'unknown', source='burial_record',
            funeral_home=app.funeral_home or 'Not recorded' if app else 'Not recorded'))
    # Older completed applications that have no matchable inventory are retained once.
    for app in BurialApplication.objects.filter(status='completed', burial_executed_date__range=(start, end), burial_record__isnull=True).select_related('assigned_plot__cemetery'):
        cemetery = app.assigned_plot.cemetery.code if app.assigned_plot_id and app.assigned_plot.cemetery_id else ''
        if not cemetery:
            match = re.search(r'\b(old|new)\b', app.burial_location or '', re.I)
            cemetery = match[1].lower() if match else 'unknown'
        rows.append(dict(reference=app.application_id, deceased=app.deceased_name,
            date=app.burial_executed_date.isoformat(), status='Burial Confirmed', funeral_home=app.funeral_home or 'Not recorded',
            cemetery=cemetery, location=app.burial_location or 'Not recorded', source='completed_application',
            age=age_at_death(app.deceased_date_of_birth, app.deceased_date_of_death, app.deceased_age),
            sex=app.deceased_gender if app.deceased_gender in ('M', 'F', 'O') else 'unknown'))
    return sorted(rows, key=lambda row: (row['date'], row['reference']))
