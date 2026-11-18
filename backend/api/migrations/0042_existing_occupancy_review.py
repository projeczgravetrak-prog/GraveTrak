from django.db import migrations


def seed_review(apps, schema_editor):
    Record = apps.get_model('api', 'BurialRecord')
    Application = apps.get_model('api', 'BurialApplication')
    db = schema_editor.connection.alias
    applications = list(Application.objects.using(db).all())
    used = set()
    for model_name, field in [('ColumbariumSlot', 'niche'), ('Grave', 'grave'), ('BurialPlot', 'plot')]:
        Model = apps.get_model('api', model_name)
        for item in Model.objects.using(db).all().iterator():
            matches = [a for a in applications if
                       (field == 'plot' and a.assigned_plot_id == item.pk) or
                       (field != 'plot' and a.burial_location.endswith('[' + str(item.pk if field == 'niche' else item.grave_id) + ']'))]
            held = item.status in ('occupied', 'reserved') or (item.status == 'maintenance' and getattr(item, 'maintenance_previous_status', '') in ('occupied', 'reserved'))
            if not held and not matches:
                continue
            app = matches[0] if len(matches) == 1 and matches[0].pk not in used else None
            confirmed = bool(app and app.status == 'completed')
            values = dict(is_legacy=True, verification='confirmed' if confirmed else 'pending')
            if app:
                values['application_id'] = app.pk
                values['actual_burial_date'] = app.burial_executed_date if confirmed else None
                values['burial_location'] = app.burial_location if confirmed else ''
                used.add(app.pk)
            Record.objects.using(db).get_or_create(**{field + '_id': item.pk}, defaults=values)
            # Preserve existing occupied states: these are verification tasks, not inferred burials.
            if item.status == 'available' and app and app.status not in ('cancelled', 'rejected'):
                item.status = 'reserved'
                item.save(using=db, update_fields=['status'])


class Migration(migrations.Migration):
    dependencies = [('api', '0041_burialrecord_alter_burialplot_status_and_more')]
    operations = [migrations.RunPython(seed_review, migrations.RunPython.noop)]
