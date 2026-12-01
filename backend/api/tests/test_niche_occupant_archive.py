from unittest.mock import patch

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from api.models import BurialRecord, ColumbariumSlot, NicheOccupantArchive, UserProfile


class NicheOccupantArchiveTests(APITestCase):
    base = '/api/columbariums/'

    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.staff = users.create_user(username='niche-archive-staff')
        cls.planner = users.create_user(username='niche-archive-planning')
        for user, role in [(cls.staff, 'staff'), (cls.planner, 'planning')]:
            UserProfile.objects.update_or_create(user=user, defaults={'role': role})
        cls.citizen = users.create_user(username='niche-archive-citizen')
        cls.slot = ColumbariumSlot.objects.create(
            id='ARCHIVE-OLD-A', section='Section A', floor=1, col=999, status='occupied',
            name='Ana Reyes, Luis Ramos', cemetery_map='old',
        )

    def setUp(self):
        self.client.force_authenticate(self.staff)

    def change_occupants(self, action, **data):
        return self.client.post(f'{self.base}{self.slot.pk}/{action}/', {
            'expected_updated_at': self.slot.updated_at.isoformat(), **data,
        }, format='json')

    def archive(self):
        response = self.change_occupants('archive-occupants', reason='Review paper register.')
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def restore(self, entry_id):
        return self.client.post(f'{self.base}occupant-archives/{entry_id}/restore/')

    def test_archive_and_restore_are_shared_and_persist_both_records(self):
        result = self.archive()
        self.slot.refresh_from_db()
        self.assertEqual((self.slot.status, self.slot.name), ('available', ''))
        self.assertEqual(result['niche']['status'], 'available')
        self.assertEqual(result['archive']['name'], 'Ana Reyes, Luis Ramos')
        self.assertEqual(result['archive']['reason'], 'Review paper register.')

        self.client.force_authenticate(self.planner)
        listing = self.client.get(f'{self.base}occupant-archives/')
        self.assertEqual(listing.data, [result['archive']])
        self.assertIn('no-store', listing['Cache-Control'])

        response = self.restore(result['archive']['id'])
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['niche']['burial_verification'], 'pending')
        self.slot.refresh_from_db()
        entry = NicheOccupantArchive.objects.get(pk=result['archive']['id'])
        self.assertEqual((self.slot.status, self.slot.name), ('occupied', entry.name))
        self.assertEqual((entry.archived_by, entry.restored_by), (self.staff, self.planner))
        self.assertIsNotNone(entry.restored_at)
        self.assertEqual(self.client.get(f'{self.base}occupant-archives/').data, [])
        self.assertEqual(self.restore(entry.pk).status_code, 409)

    def test_restore_cannot_replace_a_new_occupant_or_recreated_niche(self):
        entry_id = self.archive()['archive']['id']
        ColumbariumSlot.objects.filter(pk=self.slot.pk).update(status='occupied', name='New occupant')
        response = self.restore(entry_id)
        self.assertEqual(response.status_code, 409)
        self.slot.refresh_from_db()
        self.assertEqual(self.slot.name, 'New occupant')
        self.slot.delete()
        ColumbariumSlot.objects.create(id='ARCHIVE-OLD-A', section='Section A', floor=1, col=999)
        self.assertEqual(self.restore(entry_id).status_code, 409)
        self.assertIsNone(NicheOccupantArchive.objects.get(pk=entry_id).restored_at)

    def test_save_occupants_persists_and_returns_saved_verification_state(self):
        response = self.change_occupants('save-occupants', name='Ana Reyes, Luis Ramos, Isabel Cruz')
        self.assertEqual(response.status_code, 200, response.data)
        self.slot.refresh_from_db()
        self.assertEqual(self.slot.name, 'Ana Reyes, Luis Ramos, Isabel Cruz')
        self.assertEqual(response.data['burial_verification'], 'pending')
        self.assertEqual(self.change_occupants('save-occupants', name='Different name').status_code, 409)

    def test_save_occupants_assigns_an_empty_niche(self):
        self.slot.status = 'available'
        self.slot.name = ''
        self.slot.save()
        response = self.change_occupants('save-occupants', name='Isabel Cruz')
        self.assertEqual(response.status_code, 200, response.data)
        self.slot.refresh_from_db()
        self.assertEqual((self.slot.status, self.slot.name), ('occupied', 'Isabel Cruz'))
        self.assertEqual(self.slot.burial_record.verification, 'pending')

    def test_stale_or_protected_niche_cannot_be_updated_or_cleared(self):
        ColumbariumSlot.objects.filter(pk=self.slot.pk).update(updated_at=self.slot.created_at)
        self.assertEqual(self.change_occupants('archive-occupants').status_code, 409)
        self.assertEqual(self.change_occupants('save-occupants', name='Other name').status_code, 409)
        self.slot.refresh_from_db()
        protected = BurialRecord.objects.create(niche=self.slot, is_legacy=True)
        self.assertEqual(self.change_occupants('archive-occupants').status_code, 409)
        self.assertEqual(self.change_occupants('save-occupants', name='Other name').status_code, 409)
        protected.refresh_from_db()
        self.assertEqual(protected.niche_id, self.slot.pk)
        self.assertFalse(NicheOccupantArchive.objects.exists())

    def test_archive_and_clear_roll_back_together(self):
        with patch.object(ColumbariumSlot, 'save', side_effect=RuntimeError('fixture failure')):
            with self.assertRaisesMessage(RuntimeError, 'fixture failure'):
                self.change_occupants('archive-occupants')
        self.assertFalse(NicheOccupantArchive.objects.exists())
        self.slot.refresh_from_db()
        self.assertEqual((self.slot.status, self.slot.name), ('occupied', 'Ana Reyes, Luis Ramos'))

    def test_archive_endpoints_require_persistent_inventory_permissions(self):
        entry_id = self.archive()['archive']['id']
        for user, expected in [(None, 401), (self.citizen, 403)]:
            with self.subTest(user=user):
                self.client.force_authenticate(user)
                self.assertEqual(self.client.get(f'{self.base}occupant-archives/').status_code, expected)
                self.assertEqual(self.change_occupants('archive-occupants').status_code, expected)
                self.assertEqual(self.change_occupants('save-occupants', name='Other name').status_code, expected)
                self.assertEqual(self.restore(entry_id).status_code, expected)
