from datetime import date
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APITestCase

from api.models import BurialApplication, BurialRecord, ColumbariumSlot, Grave, UserProfile
from api.offices.cemetery.burial_records import BurialRecordSerializer, BurialRecordViewSet, legacy_lifespan


def make_age_record(reference, application=None, col=9901):
    slot = ColumbariumSlot.objects.create(id=reference, section='Section A', floor=1, col=col, status='occupied')
    return BurialRecord.objects.create(niche=slot, application=application, verification='confirmed', actual_burial_date=date(2026, 1, 3))


class StaffAgeAnalyticsAPITests(APITestCase):
    def test_staff_receives_deceased_demographics_and_nulls_for_historical_occupants(self):
        staff = get_user_model().objects.create_user('age-analytics-staff')
        UserProfile.objects.create(user=staff, role='staff')
        self.client.force_authenticate(staff)
        application = BurialApplication.objects.create(
            application_id='AGE-APP', deceased_name='Analytics Fixture', applicant_name='Applicant',
            deceased_date_of_birth=date(1950, 2, 1), deceased_date_of_death=date(2026, 1, 1),
            deceased_age=75, deceased_gender='F')
        linked = make_age_record('AGE-LINKED', application)
        historical = make_age_record('AGE-HISTORICAL', col=9902)
        response = self.client.get('/api/burial-records/')
        self.assertEqual(response.status_code, 200)
        records = {row['id']: row for row in response.data}
        self.assertEqual(records[linked.pk]['deceased_date_of_birth'], '1950-02-01')
        self.assertEqual(records[linked.pk]['deceased_date_of_death'], '2026-01-01')
        self.assertEqual(records[linked.pk]['deceased_age'], 75)
        self.assertEqual(records[linked.pk]['deceased_gender'], 'F')
        for field in ('deceased_date_of_birth', 'deceased_date_of_death', 'deceased_age', 'deceased_gender'):
            self.assertIsNone(records[historical.pk][field])


class StaffAgeAnalyticsQueryTests(TestCase):
    def test_historical_niche_dates_reach_the_chart_without_an_application_or_invented_sex(self):
        record = make_age_record('AGE-LEGACY-DATED')
        record.niche.name = 'Historical Fixture (2/1/1950 - 1/1/2026)'
        record.niche.save(update_fields=['name'])
        data = BurialRecordSerializer(record).data
        self.assertEqual(data['deceased_date_of_birth'], '1950-02-01')
        self.assertEqual(data['deceased_date_of_death'], '2026-01-01')
        self.assertIsNone(data['deceased_age'])
        self.assertIsNone(data['deceased_gender'])

    def test_historical_dates_are_complete_valid_single_occupant_dates(self):
        record = make_age_record('AGE-LEGACY-VALIDATION')
        for label in ('Fixture (1950 - 2026)', 'Fixture (2/30/1950 - 1/1/2026)',
                      'Fixture (2/1/2026 - 1/1/1950)', 'Fixture (? - 1/1/2026)',
                      'Fixture (2/1/1950 - 1/4/2026)',
                      'One (2/1/1950 - 1/1/2026), Two (2/1/1960 - 1/1/2026)'):
            with self.subTest(label=label):
                record.niche.name = label
                self.assertEqual(legacy_lifespan(record), (None, None))
        record.niche.name = 'Fixture (1950-02-01 - 2026-01-01)'
        self.assertEqual(legacy_lifespan(record), (date(1950, 2, 1), date(2026, 1, 1)))

    def test_grave_uses_its_dedicated_dates_field(self):
        grave = Grave.objects.create(grave_id='AGE-LEGACY-GRAVE', name='Historical Fixture',
                                     dates='2/1/1950 - 1/1/2026', location='Old Cemetery')
        record = BurialRecord.objects.create(grave=grave, verification='confirmed', actual_burial_date=date(2026, 1, 3))
        self.assertEqual(legacy_lifespan(record), (date(1950, 2, 1), date(2026, 1, 1)))

    def test_linked_applications_remain_the_source_even_if_an_old_label_differs(self):
        application = BurialApplication.objects.create(
            application_id='AGE-SOURCE', deceased_name='Analytics Fixture', applicant_name='Applicant',
            deceased_date_of_birth=date(1940, 1, 1), deceased_date_of_death=date(2026, 1, 1))
        record = make_age_record('AGE-SOURCE', application)
        record.niche.name = 'Old Label (2/1/1950 - 1/1/2026)'
        data = BurialRecordSerializer(record).data
        self.assertEqual(data['deceased_date_of_birth'], '1940-01-01')

    def test_demographic_fields_use_the_existing_join_without_per_record_queries(self):
        for index in range(3):
            application = BurialApplication.objects.create(
                application_id=f'AGE-QUERY-{index}', deceased_name='Analytics Fixture', applicant_name='Applicant',
                deceased_date_of_death=date(2026, 1, 1), deceased_age=index * 10, deceased_gender='M')
            make_age_record(f'AGE-QUERY-{index}', application, col=9901 + index)
        with self.assertNumQueries(1):
            rows = BurialRecordSerializer(BurialRecordViewSet.queryset.all(), many=True,
                                          context={'view': SimpleNamespace(action='list')}).data
        self.assertEqual(len(rows), 3)
        self.assertEqual(sorted(row['deceased_age'] for row in rows), [0, 10, 20])
