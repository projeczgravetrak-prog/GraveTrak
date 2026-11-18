"""Cemetery operations: actual burials in the period and current follow-up."""
import re
from django.utils import timezone
from api.models import BurialPlot, ColumbariumSlot, Grave
from api.shared.inventory_visibility import active_niches, active_plots
from api.offices.cemetery.burial_records import BurialRecordSerializer

SEX_LABELS = {'M': 'Male', 'F': 'Female', 'O': 'Other', 'unknown': 'Not recorded'}


def burial_demographics(burials):
    rows = [dict(age_group=f'{index * 10}–{index * 10 + 9}' if index < 9 else '90+',
                 M=0, F=0, O=0, unknown=0, total=0) for index in range(10)]
    sexes = dict.fromkeys(SEX_LABELS, 0)
    missing_age = 0
    for burial in burials:
        sex = burial.get('sex') if burial.get('sex') in SEX_LABELS else 'unknown'
        sexes[sex] += 1
        age = burial.get('age')
        if age is None:
            missing_age += 1
            continue
        row = rows[min(9, age // 10)]
        row[sex] += 1
        row['total'] += 1
    return dict(rows=rows, by_sex=[dict(key=key, label=label, count=sexes[key]) for key, label in SEX_LABELS.items()],
                total=len(burials), known_age=len(burials) - missing_age, missing_age=missing_age, missing_sex=sexes['unknown'])


def staff_operations_report(start, end):
    sections, maintenance, checks, verification = {}, [], [], []
    confirmed_undated = 0
    serializer = BurialRecordSerializer()

    def follow_up(item, location):
        nonlocal confirmed_undated
        record = getattr(item, 'burial_record', None)
        status = item.status
        held = status in ('occupied', 'reserved') or (status == 'maintenance' and getattr(item, 'maintenance_previous_status', '') in ('occupied', 'reserved'))
        if status == 'maintenance':
            maintenance.append(dict(**location, notes=getattr(item, 'maintenance_notes', '') or getattr(item, 'notes', '')))
        if not held:
            return record
        app = record.application if record and record.application_id else None
        occupant = (app.deceased_name if app else getattr(item, 'name', '')) or ''
        if not record or record.verification == 'pending':
            verification.append(dict(**location, occupant=occupant or 'Unnamed occupant',
                                     verification='Needs verification', reason='Check the burial register and verify occupancy.'))
        reasons = []
        if not occupant.strip():
            reasons.append('Missing occupant name')
        if record:
            if record.verification == 'confirmed' and not record.actual_burial_date:
                confirmed_undated += 1
                reasons.append('Confirmed burial has no actual burial date')
            if not serializer.get_deceased_gender(record):
                reasons.append('Sex needs verification')
            if status == 'occupied' and not serializer.get_deceased_date_of_death(record):
                reasons.append('Missing or inconsistent birth/death dates')
        elif status == 'occupied':
            if not re.search(r'\d{4}', occupant):
                reasons.append('Death date not detected in recorded name')
            reasons.append('Sex needs verification')
        if reasons:
            checks.append(dict(**location, occupant=occupant or 'Unnamed occupant', reason='; '.join(reasons)))
        return record

    slots = active_niches(ColumbariumSlot.objects.all()).select_related('burial_record__application').order_by('cemetery_map', 'section', 'floor', 'col')
    for slot in slots:
        key = (slot.cemetery_map, slot.section)
        counts = sections.setdefault(key, dict(cemetery=slot.cemetery_map, section=slot.section,
            total=0, available=0, occupied=0, reserved=0, maintenance=0, other=0, confirmed_occupied=0, pending_verification=0))
        counts['total'] += 1
        counts[slot.status if slot.status in ('available', 'occupied', 'reserved', 'maintenance') else 'other'] += 1
        location = dict(reference=slot.pk, kind='Niche', cemetery=slot.cemetery_map, section=slot.section,
                        position=f'Floor {slot.floor}, Column {slot.col}, Slot {chr(64 + slot.slot_index)}')
        record = follow_up(slot, location)
        if slot.status == 'occupied':
            counts['confirmed_occupied' if record and record.verification == 'confirmed' else 'pending_verification'] += 1
    for plot in active_plots(BurialPlot.objects.all()).select_related('cemetery', 'section_record', 'burial_record__application'):
        follow_up(plot, dict(reference=plot.plot_id, kind='Ground layout', cemetery=plot.cemetery.code if plot.cemetery else 'unknown',
                  section=plot.section_record.name if plot.section_record else plot.section, position=plot.location_description))
    for grave in Grave.objects.select_related('burial_record__application').all():
        match = re.search(r'\b(old|new)\b', grave.location or '', re.I)
        follow_up(grave, dict(reference=grave.grave_id, kind='Ground grave', cemetery=match[1].lower() if match else 'unknown',
                             section='', position=grave.location))
    from api.offices.cemetery.burial_reporting import completed_burials
    burials = completed_burials(start, end)
    demographics = burial_demographics(burials)
    section_rows = sorted(sections.values(), key=lambda row: (row['cemetery'], row['section']))
    total = lambda key: sum(row[key] for row in section_rows)
    summary = dict(burials=len(burials), total_niches=total('total'), available_niches=total('available'),
        occupied_niches=total('occupied'), confirmed_occupied_niches=total('confirmed_occupied'),
        awaiting_burial_niches=total('reserved'), pending_verification=len(verification),
        pending_verification_niches=total('pending_verification'), maintenance_records=len(maintenance),
        niches_under_maintenance=total('maintenance'), records_for_review=len(checks),
        confirmed_without_burial_date=confirmed_undated, missing_age_burials=demographics['missing_age'],
        missing_sex_burials=demographics['missing_sex'])
    return dict(schema_version=2, generated_at=timezone.now().isoformat(), burials=burials, burials_basis='actual_completion',
                sections=section_rows, maintenance=maintenance, checks=checks, verification=verification,
                age_sex=demographics, summary=summary)


def staff_report_payload(start, end, period='custom'):
    operations = staff_operations_report(start, end)
    return dict(scope='cemetery', period=period, **{'from': start.isoformat(), 'to': end.isoformat()},
        staff_operations=operations, metrics=operations['summary'],
        records=[dict(id=row['reference'], deceased_name=row['deceased'], funeral_home=row['funeral_home'],
                      event_date=row['date'], status=row['status']) for row in operations['burials']])
