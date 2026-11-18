"""Development seeding must be explicit, repeatable, and safe for existing data."""
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from api.models import Application, ColumbariumSlot, UserProfile


class DemoDataCommandTests(TestCase):
    def snapshot(self):
        return {
            'users': list(get_user_model().objects.order_by('pk').values()),
            'profiles': list(UserProfile.objects.order_by('pk').values()),
            'slots': list(ColumbariumSlot.objects.order_by('pk').values()),
            'applications': list(Application.objects.order_by('pk').values()),
        }

    @override_settings(DEBUG=False)
    def test_production_refuses_seeding_without_any_writes(self):
        before = self.snapshot()
        with self.assertRaisesMessage(CommandError, 'DEBUG=True'):
            call_command('seed_demo_data', stdout=StringIO())
        self.assertEqual(self.snapshot(), before)

    @override_settings(DEBUG=True)
    def test_empty_inventory_is_seeded_once_with_all_expected_coordinates(self):
        ColumbariumSlot.objects.all().delete()
        output = StringIO()
        call_command('seed_demo_data', stdout=output)
        self.assertIn('5760 columbarium slots created', output.getvalue())
        self.assertEqual(ColumbariumSlot.objects.filter(cemetery_map='old').count(), 4704)
        self.assertEqual(ColumbariumSlot.objects.filter(cemetery_map='new').count(), 1056)
        self.assertFalse(ColumbariumSlot.objects.exclude(status='available', name='').exists())
        for identity in ('Section A-old-F1-C1', 'Section N-old-F4-C84', 'Section B-new-F4-C132'):
            self.assertTrue(ColumbariumSlot.objects.filter(pk=identity).exists())
        mayor = get_user_model().objects.get(username='officeofmayors')
        self.assertTrue(mayor.is_superuser)
        self.assertTrue(mayor.check_password('mayorsoffice'))
        self.assertEqual(mayor.profile.role, 'mayor')
        for username, role in (('cpdo', 'planning'), ('cemetery_staff', 'staff')):
            user = get_user_model().objects.get(username=username)
            self.assertFalse(user.is_superuser)
            self.assertEqual(user.profile.role, role)
        before = self.snapshot()
        call_command('seed_demo_data', stdout=StringIO())
        self.assertEqual(self.snapshot(), before)

    @override_settings(DEBUG=True)
    def test_existing_credentials_roles_inventory_and_application_are_preserved(self):
        user = get_user_model().objects.create_user(
            'officeofmayors', email='existing@example.test', password='Existing-password!')
        UserProfile.objects.create(user=user, role='staff')
        Application.objects.update_or_create(pk='BUR-DEMO-001', defaults={
            'name': 'Existing occupant', 'applicant': 'Existing applicant',
            'submitted': 'Existing date', 'status': 'Approved'})
        before_user = get_user_model().objects.values().get(pk=user.pk)
        before_slots = list(ColumbariumSlot.objects.order_by('pk').values())
        before_application = Application.objects.values().get(pk='BUR-DEMO-001')
        call_command('seed_demo_data', stdout=StringIO())
        self.assertEqual(get_user_model().objects.values().get(pk=user.pk), before_user)
        user.refresh_from_db()
        self.assertEqual(user.profile.role, 'staff')
        self.assertEqual(list(ColumbariumSlot.objects.order_by('pk').values()), before_slots)
        self.assertEqual(Application.objects.values().get(pk='BUR-DEMO-001'), before_application)

    @override_settings(DEBUG=True)
    def test_inventory_failure_rolls_back_new_demo_accounts(self):
        ColumbariumSlot.objects.all().delete()
        before = self.snapshot()
        with patch('api.management.commands.seed_demo_data.ColumbariumSlot.objects.bulk_create',
                   side_effect=RuntimeError('Fixture storage failure')):
            with self.assertRaisesMessage(RuntimeError, 'Fixture storage failure'):
                call_command('seed_demo_data', stdout=StringIO())
        self.assertEqual(self.snapshot(), before)
