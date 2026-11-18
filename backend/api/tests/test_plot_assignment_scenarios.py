"""Plot reservation scenarios use only generated test-database inventory."""
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from api.models import BurialApplication, BurialDocument, BurialPlot, BurialRecord, Cemetery, CemeterySection, Notification, UserProfile


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False, UNISMS_ENABLED=False,
                   STORAGES={'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
                             'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'}})
class PlotAssignmentScenarioTests(APITestCase):
    def setUp(self):
        self.mayor = get_user_model().objects.create_user('plot-demo-mayor')
        self.owner = get_user_model().objects.create_user('plot-demo-citizen')
        UserProfile.objects.create(user=self.mayor, role='mayor')
        UserProfile.objects.create(user=self.owner, role='user')
        self.cemetery = Cemetery.objects.create(code='plot-demo', name='Fictitious Plot Cemetery')
        self.section = CemeterySection.objects.create(cemetery=self.cemetery, name='Demo Section', status='active')
        self.application = self.make_application('MAIN')
        for kind in BurialDocument.required_document_types():
            BurialDocument.objects.create(application=self.application, document_type=kind,
                document_file=SimpleUploadedFile(kind + '.pdf', b'%PDF test fixture'), verification_status='complete')
        self.client.force_authenticate(self.mayor)
        self.url = f'/api/burial-applications/{self.application.pk}/assign-plot/'

    def make_application(self, suffix):
        return BurialApplication.objects.create(application_id='PLOT-DEMO-' + suffix,
            deceased_name='Demo Deceased', deceased_date_of_death=timezone.localdate(),
            applicant_name='Demo Applicant', applicant_relationship='other',
            applicant_contact_email='demo@example.test', applicant_contact_phone='09123456789',
            applicant_address='Fictitious test address', submitted_by=self.owner)

    def plot(self, number, **changes):
        return BurialPlot.objects.create(**{
            'plot_id': f'PLOT-DEMO-{number}', 'cemetery': self.cemetery,
            'section_record': self.section, 'section': 'Demo', 'plot_number': number, **changes})

    def assert_unassigned(self, expected_status='pending_review'):
        self.application.refresh_from_db()
        self.assertEqual(self.application.status, expected_status)
        self.assertIsNone(self.application.assigned_plot_id)
        self.assertFalse(BurialRecord.objects.filter(application=self.application).exists())
        self.assertFalse(self.application.status_history.exists())
        self.assertFalse(Notification.objects.filter(application=self.application).exists())

    def test_assignment_reserves_first_available_plot_without_completing_burial(self):
        later = self.plot(2)
        first = self.plot(1)
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        self.application.refresh_from_db()
        first.refresh_from_db()
        later.refresh_from_db()
        self.assertEqual(self.application.assigned_plot, first)
        self.assertEqual(self.application.status, 'slot_assigned')
        self.assertIsNone(self.application.approved_at)
        self.assertIsNone(self.application.completed_at)
        self.assertEqual(first.status, 'reserved')
        self.assertEqual(first.assigned_to, self.application)
        self.assertIsNone(first.occupied_by_application)
        self.assertEqual(later.status, 'available')
        record = BurialRecord.objects.get(application=self.application)
        self.assertEqual(record.plot, first)
        self.assertEqual(record.verification, 'reserved')
        self.assertIsNone(record.actual_burial_date)
        self.assertEqual(self.application.status_history.count(), 1)

    def test_duplicate_assignment_preserves_existing_reservation_and_history(self):
        first = self.plot(1)
        second = self.plot(2)
        self.assertEqual(self.client.post(self.url).status_code, 200)
        notifications = Notification.objects.count()
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 400, response.data)
        self.application.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(self.application.assigned_plot, first)
        self.assertEqual(second.status, 'available')
        self.assertEqual(BurialRecord.objects.filter(application=self.application).count(), 1)
        self.assertEqual(self.application.status_history.count(), 1)
        self.assertEqual(Notification.objects.count(), notifications)

    def test_no_available_plot_leaves_application_and_history_unchanged(self):
        self.plot(1, status='occupied')
        self.plot(2, status='maintenance')
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 400, response.data)
        self.assert_unassigned()

    def test_disallowed_application_states_cannot_receive_plot(self):
        plot = self.plot(1)
        for state in ('completed', 'rejected', 'scheduled'):
            with self.subTest(state=state):
                BurialApplication.objects.filter(pk=self.application.pk).update(status=state)
                response = self.client.post(self.url)
                self.assertEqual(response.status_code, 400, response.data)
                self.assert_unassigned(expected_status=state)
        plot.refresh_from_db()
        self.assertEqual(plot.status, 'available')

    def test_inactive_and_unavailable_inventory_is_excluded_from_assignment(self):
        archived = CemeterySection.objects.create(cemetery=self.cemetery, name='Archived Demo', is_active=False)
        inactive = Cemetery.objects.create(code='plot-demo-inactive', name='Inactive Demo', is_active=False)
        inactive_section = CemeterySection.objects.create(cemetery=inactive, name='Inactive Demo Section')
        skipped = [self.plot(1, section_record=archived),
                   self.plot(2, cemetery=inactive, section_record=inactive_section),
                   self.plot(3, status='occupied'), self.plot(4, status='maintenance'),
                   self.plot(5, assigned_to=self.make_application('ALREADY-ASSIGNED'))]
        before = list(BurialPlot.objects.filter(pk__in=[plot.pk for plot in skipped]).order_by('pk').values())
        available = self.plot(10)
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        self.application.refresh_from_db()
        self.assertEqual(self.application.assigned_plot, available)
        self.assertEqual(list(BurialPlot.objects.filter(pk__in=[plot.pk for plot in skipped]).order_by('pk').values()), before)

    def test_reservation_failure_rolls_back_inventory_application_and_audit(self):
        plot = self.plot(1)
        with patch('api.offices.cemetery.burial_records.reserve_record', side_effect=RuntimeError('Fixture reservation failure')):
            with self.assertRaises(RuntimeError):
                self.client.post(self.url)
        plot.refresh_from_db()
        self.assertEqual(plot.status, 'available')
        self.assertIsNone(plot.assigned_to)
        self.assert_unassigned()

    def test_citizen_cannot_assign_inventory(self):
        plot = self.plot(1)
        self.client.force_authenticate(self.owner)
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 403, response.data)
        plot.refresh_from_db()
        self.assertEqual(plot.status, 'available')
        self.assert_unassigned()

    def test_incomplete_documents_prevent_reservation(self):
        self.plot(1)
        self.application.documents.filter(pk=self.application.documents.first().pk).update(verification_status='pending_review')
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 400, response.data)
        self.assert_unassigned()

    def test_rejecting_legacy_reservation_preserves_maintenance_status(self):
        plot = self.plot(1, status='maintenance', maintenance_previous_status='reserved', assigned_to=self.application)
        BurialApplication.objects.filter(pk=self.application.pk).update(status='slot_assigned', assigned_plot=plot)
        response = self.client.post(f'/api/burial-applications/{self.application.pk}/reject/',
                                     {'reason': 'Close legacy fixture'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        plot.refresh_from_db()
        self.application.refresh_from_db()
        self.assertEqual(self.application.status, 'rejected')
        self.assertEqual(plot.status, 'maintenance')
        self.assertEqual(plot.maintenance_previous_status, 'available')
        self.assertIsNone(plot.assigned_to)

    def test_rejecting_legacy_reservation_releases_available_inventory(self):
        plot = self.plot(1, status='reserved', assigned_to=self.application)
        BurialApplication.objects.filter(pk=self.application.pk).update(status='slot_assigned', assigned_plot=plot)
        response = self.client.post(f'/api/burial-applications/{self.application.pk}/reject/',
                                     {'reason': 'Close legacy fixture'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        plot.refresh_from_db()
        self.assertEqual(plot.status, 'available')
        self.assertIsNone(plot.assigned_to)
