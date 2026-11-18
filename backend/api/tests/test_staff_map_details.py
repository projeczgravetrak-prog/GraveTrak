from datetime import date

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from api.models import BurialApplication, BurialPlot, UserProfile


class StaffMapDetailsTests(APITestCase):
    def setUp(self):
        self.staff = get_user_model().objects.create_user(username='map-staff')
        UserProfile.objects.update_or_create(user=self.staff, defaults={'role': 'staff'})
        self.citizen = get_user_model().objects.create_user(username='map-citizen')
        UserProfile.objects.update_or_create(user=self.citizen, defaults={'role': 'user'})
        self.application = BurialApplication.objects.create(
            application_id='MAP-APP', deceased_name='Recorded occupant',
            deceased_date_of_death=date(2026, 1, 1), applicant_name='Private applicant',
            applicant_relationship='child', applicant_contact_email='private@example.com',
            applicant_contact_phone='09123456789', applicant_address='Lucena', status='completed',
        )
        self.plot = BurialPlot.objects.create(
            plot_id='MAP-1', section='MAP', plot_number=1, status='occupied',
            occupied_by_application=self.application,
        )

    def details(self):
        return self.client.get(f'/api/burial-plots/{self.plot.pk}/')

    def test_staff_sees_current_occupant_without_applicant_information(self):
        self.client.force_authenticate(self.staff)
        response = self.details()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['occupant']['name'], 'Recorded occupant')
        self.assertEqual(set(response.data['occupant']), {'name', 'date_of_birth', 'date_of_death', 'burial_date'})
        listing = self.client.get('/api/burial-plots/', {'search': 'MAP-1'})
        rows = listing.data if isinstance(listing.data, list) else listing.data['results']
        self.assertEqual(rows[0]['occupant']['name'], 'Recorded occupant')

    def test_public_and_citizen_responses_do_not_expose_staff_occupant_details(self):
        self.assertIsNone(self.details().data['occupant'])
        self.client.force_authenticate(self.citizen)
        self.assertIsNone(self.details().data['occupant'])

    def test_pending_or_historical_assignment_is_not_shown_as_current_occupant(self):
        self.client.force_authenticate(self.staff)
        self.plot.occupied_by_application = None
        self.plot.assigned_to = self.application
        self.plot.save()
        self.assertIsNone(self.details().data['occupant'])
