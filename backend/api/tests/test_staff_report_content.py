from datetime import date
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from api.models import BurialApplication, BurialRecord, ColumbariumSlot, Grave, UserProfile


class StaffReportContentTests(APITestCase):
    def setUp(self):
        user = get_user_model().objects.create_user('staff-report-content')
        UserProfile.objects.create(user=user, role='staff')
        self.client.force_authenticate(user)
        self.query = {'period': 'custom', 'from': '2026-01-01', 'to': '2026-01-31'}

    def fixture(self):
        self.baseline = self.client.get('/api/reports/analytics/', self.query).data['staff_operations']['summary']
        def slot(identifier, status, col, name='Fixture occupant'):
            return ColumbariumSlot.objects.create(id=identifier, section='Section A', cemetery_map='old', floor=1,
                                                   col=col, status=status, name=name)
        app = BurialApplication.objects.create(application_id='PERIOD-CONFIRMED', deceased_name='Fixture adult',
            applicant_name='Applicant', deceased_date_of_birth=date(1940, 1, 1), deceased_date_of_death=date(2026, 1, 1),
            deceased_gender='F', status='completed', burial_executed_date=date(2026, 1, 2))
        self.confirmed = BurialRecord.objects.create(niche=slot('REP-CONFIRMED', 'occupied', 9901), application=app,
            verification='confirmed', actual_burial_date=date(2026, 1, 2), burial_cemetery='old')
        self.pending = slot('REP-PENDING', 'occupied', 9902)
        BurialRecord.objects.create(niche=self.pending, is_legacy=True)
        slot('REP-AVAILABLE', 'available', 9903)
        BurialRecord.objects.create(niche=slot('REP-RESERVED', 'reserved', 9904), verification='reserved', is_legacy=True)
        slot('REP-MAINTENANCE', 'maintenance', 9905)
        BurialRecord.objects.create(niche=slot('REP-UNDATED', 'occupied', 9906, 'Fixture (1/1/1950 - 1/1/2025)'),
            verification='confirmed', deceased_gender='M', is_legacy=True)
        BurialRecord.objects.create(niche=slot('REP-MISSING-AGE', 'occupied', 9907), verification='confirmed',
            actual_burial_date=date(2026, 1, 4), is_legacy=True)
        Grave.objects.create(grave_id='REP-GRAVE-REPAIR', name='Fixture', location='Old Cemetery', status='maintenance', notes='Repair follow-up')
        BurialApplication.objects.create(application_id='OLDER-COMPLETION', deceased_name='Legacy fixture',
            applicant_name='Applicant', deceased_date_of_birth=date(1950, 1, 1), deceased_date_of_death=date(2026, 1, 1),
            deceased_gender='M', status='completed', burial_executed_date=date(2026, 1, 3))
        BurialApplication.objects.create(application_id='ONLY-SCHEDULED', deceased_name='Future fixture',
            applicant_name='Applicant', deceased_date_of_death=date(2026, 1, 1), status='scheduled', burial_date=date(2026, 1, 5))

    def test_report_categories_and_counts_use_their_own_reporting_basis(self):
        self.fixture()
        response = self.client.get('/api/reports/analytics/', self.query)
        self.assertEqual(response.status_code, 200, response.data)
        report = response.data; data = report['staff_operations']; summary = data['summary']
        self.assertEqual(summary['burials'], 3)
        self.assertEqual(len(report['records']), 3)
        for key, added in {'total_niches': 7, 'available_niches': 1, 'occupied_niches': 4,
                           'confirmed_occupied_niches': 3, 'awaiting_burial_niches': 1,
                           'pending_verification': 1, 'maintenance_records': 2,
                           'confirmed_without_burial_date': 1}.items():
            self.assertEqual(summary[key], self.baseline[key] + added, key)
        self.assertEqual(data['verification'][0]['reference'], self.pending.pk)
        demographics = data['age_sex']
        self.assertEqual((demographics['known_age'], demographics['missing_age'], demographics['missing_sex']), (2, 1, 1))
        self.assertEqual(demographics['rows'][7]['M'], 1)
        self.assertEqual(demographics['rows'][8]['F'], 1)
        self.assertEqual(sum(row['total'] for row in demographics['rows']), demographics['known_age'])
        self.assertEqual(sum(row['count'] for row in demographics['by_sex']), summary['burials'])
        for key in ('applications_submitted', 'appointments_scheduled', 'applications_approved'):
            self.assertNotIn(key, report['metrics'])
        self.assertNotIn('application_records', report)
        self.assertNotIn('funeral_home_breakdown', report)

    def test_submitted_snapshot_matches_generated_report_and_stays_unchanged(self):
        self.fixture()
        generated = self.client.get('/api/reports/analytics/', self.query).data
        submitted = self.client.post('/api/operations-reports/', {
            'title': 'Cemetery report', 'period_from': self.query['from'], 'period_to': self.query['to'],
            'snapshot': {'metrics': {'burials': 999}},
        }, format='json')
        self.assertEqual(submitted.status_code, 201, submitted.data)
        snapshot = submitted.data['snapshot']
        for key in ('summary', 'burials', 'verification', 'sections', 'age_sex', 'maintenance', 'checks'):
            self.assertEqual(snapshot['staff_operations'][key], generated['staff_operations'][key])
        self.confirmed.actual_burial_date = date(2026, 2, 1); self.confirmed.save()
        self.pending.status = 'available'; self.pending.save()
        saved = self.client.get(f"/api/operations-reports/{submitted.data['id']}/").data['snapshot']
        current = self.client.get('/api/reports/analytics/', self.query).data
        self.assertEqual(saved['metrics']['burials'], 3)
        self.assertEqual(current['metrics']['burials'], 2)
        self.assertEqual(saved['metrics']['available_niches'], self.baseline['available_niches'] + 1)
        self.assertEqual(current['metrics']['available_niches'], self.baseline['available_niches'] + 2)

    def test_every_burial_is_retained_after_the_old_250_row_limit(self):
        BurialApplication.objects.bulk_create([BurialApplication(application_id=f'FULL-REPORT-{index}', deceased_name='Fixture',
            applicant_name='Applicant', deceased_date_of_death=date(2026, 1, 1), status='completed',
            burial_executed_date=date(2026, 1, 2)) for index in range(251)])
        report = self.client.get('/api/reports/analytics/', self.query).data
        self.assertEqual(report['metrics']['burials'], 251)
        self.assertEqual(len(report['records']), 251)
        self.assertEqual(len(report['staff_operations']['burials']), 251)
        self.assertEqual(report['staff_operations']['age_sex']['missing_age'], 251)

    def test_future_custom_period_is_rejected(self):
        response = self.client.get('/api/reports/analytics/', {'period': 'custom', 'from': '2099-01-01', 'to': '2099-01-02'})
        self.assertEqual(response.status_code, 400)
