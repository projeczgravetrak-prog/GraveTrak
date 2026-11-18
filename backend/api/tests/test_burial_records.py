from datetime import timedelta
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework.authtoken.models import Token
from rest_framework.exceptions import PermissionDenied
from api.models import BurialApplication, BurialDocument, BurialRecord, BurialVerificationEvent, ColumbariumSlot, Notification, EmailOutbox, UserProfile, OfficeAuditEvent, StatusAuditLog
from api.offices.cemetery.burial_records import track_legacy_occupancy, verify_burial, VerificationInput


@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False,
    STORAGES={'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
              'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'}})
class BurialConfirmationTests(APITestCase):
    def setUp(self):
        self.mayor = get_user_model().objects.create_user('burial-mayor')
        self.staff = get_user_model().objects.create_user('burial-staff')
        self.owner = get_user_model().objects.create_user('burial-owner', email='owner@example.com')
        for user, role in [(self.mayor, 'mayor'), (self.staff, 'staff'), (self.owner, 'user')]:
            UserProfile.objects.create(user=user, role=role)
        self.app = BurialApplication.objects.create(application_id='BR-TEST', deceased_name='Test Burial',
            deceased_date_of_death=timezone.localdate()-timedelta(days=10), applicant_name='Owner',
            submitted_by=self.owner, status='for_interview')
        for kind in BurialDocument.required_document_types():
            BurialDocument.objects.create(application=self.app, document_type=kind,
                document_file=SimpleUploadedFile(kind+'.pdf', b'%PDF test'), verification_status='complete')
        self.slot = ColumbariumSlot.objects.create(id='BR-SLOT', section='Section A', floor=1, col=9907)
        self.client.force_authenticate(self.mayor)
        response = self.client.post(f'/api/burial-applications/{self.app.pk}/approve-and-assign/',
            {'type': 'columbarium', 'target_id': self.slot.pk}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.record = BurialRecord.objects.get(application=self.app)
        self.client.force_authenticate(self.staff)

    def payload(self, **extra):
        return dict(outcome='buried', actual_burial_date=str(timezone.localdate()-timedelta(days=2)),
                    expected_updated_at=self.record.updated_at.isoformat(), **extra)

    def token_login(self, user):
        self.client.force_authenticate(user=None)
        token, _ = Token.objects.get_or_create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

    def business_snapshot(self):
        return {
            'record': BurialRecord.objects.values().get(pk=self.record.pk),
            'slot': ColumbariumSlot.objects.values().get(pk=self.slot.pk),
            'application': BurialApplication.objects.values().get(pk=self.app.pk),
            'events': list(BurialVerificationEvent.objects.order_by('pk').values()),
            'notifications': list(Notification.objects.order_by('pk').values()),
            'email': list(EmailOutbox.objects.order_by('pk').values()),
            'audit': list(OfficeAuditEvent.objects.order_by('pk').values()),
            'status_history': list(StatusAuditLog.objects.order_by('pk').values()),
        }

    def test_mayor_can_read_staff_confirmation_details_and_history_without_writing(self):
        self.assertEqual(self.client.post(f'/api/burial-records/{self.record.pk}/confirm/', self.payload(), format='json').status_code, 200)
        self.token_login(self.mayor)
        before = self.business_snapshot()
        response = self.client.get('/api/burial-records/')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(any(row['id'] == self.record.pk for row in response.data))
        response = self.client.get(f'/api/burial-records/{self.record.pk}/')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['verified_by_name'], self.staff.username)
        self.assertEqual(response.data['verification'], 'confirmed')
        self.assertEqual(response.data['history'][0]['actor'], self.staff.username)
        self.assertIsNotNone(response.data['verified_at'])
        self.assertEqual(self.client.head('/api/burial-records/').status_code, 200)
        self.assertEqual(self.business_snapshot(), before)

    def test_mayor_cannot_confirm_verify_or_correct_via_any_completion_endpoint(self):
        self.token_login(self.mayor)
        urls = [f'/api/burial-records/{self.record.pk}/confirm/',
                f'/api/burial-records/{self.record.pk}/verify/',
                f'/api/burial-applications/{self.app.pk}/mark-completed/']
        for verification in ('reserved', 'pending', 'confirmed'):
            self.record.verification = verification
            self.record.is_legacy = verification != 'reserved'
            self.record.actual_burial_date = timezone.localdate()-timedelta(days=3) if verification == 'confirmed' else None
            self.record.save()
            before = self.business_snapshot()
            for url in urls:
                response = self.client.post(url, self.payload(notes='Attempted office correction', role='staff'), format='json')
                self.assertEqual(response.status_code, 403, (url, response.data))
                self.assertEqual(self.business_snapshot(), before)
        for method in ('patch', 'put', 'delete'):
            response = getattr(self.client, method)(f'/api/burial-records/{self.record.pk}/', {'actual_burial_date': '2001-01-01'}, format='json')
            self.assertIn(response.status_code, (403, 405))
        self.assertEqual(self.business_snapshot(), before)

    def test_mayor_superuser_and_explicit_capability_override_do_not_allow_confirmation(self):
        self.mayor.is_superuser = True
        self.mayor.save(update_fields=['is_superuser'])
        UserProfile.objects.filter(user=self.mayor).update(permissions=['manage_grave_status', 'manage_burial_records', 'manage_users'])
        self.token_login(self.mayor)
        before = self.business_snapshot()
        self.assertEqual(self.client.get('/api/burial-records/').status_code, 200)
        for url in (f'/api/burial-records/{self.record.pk}/confirm/', f'/api/burial-records/{self.record.pk}/verify/', f'/api/burial-applications/{self.app.pk}/mark-completed/'):
            self.assertEqual(self.client.post(url, self.payload(notes='Override attempt'), format='json').status_code, 403)
        self.assertEqual(self.business_snapshot(), before)

    def test_other_roles_cannot_gain_confirmation_by_overriding_the_capability(self):
        before = self.business_snapshot()
        for role in ('planning', 'user'):
            user = get_user_model().objects.create_user('burial-forbidden-' + role)
            UserProfile.objects.create(user=user, role=role, permissions=['manage_grave_status', 'manage_burial_records'])
            self.token_login(user)
            self.assertEqual(self.client.get('/api/burial-records/').status_code, 403)
            for action in ('confirm', 'verify'):
                self.assertEqual(self.client.post(f'/api/burial-records/{self.record.pk}/{action}/', self.payload(), format='json').status_code, 403)
        self.client.credentials()
        self.assertIn(self.client.get('/api/burial-records/').status_code, (401, 403))
        self.assertEqual(self.business_snapshot(), before)

    def test_staff_need_the_capability_and_normalized_staff_roles_still_work(self):
        UserProfile.objects.filter(user=self.staff).update(permissions=['manage_burial_records'])
        self.token_login(self.staff)
        self.assertEqual(self.client.get('/api/burial-records/').status_code, 200)
        self.assertEqual(self.client.post(f'/api/burial-records/{self.record.pk}/confirm/', self.payload(), format='json').status_code, 403)
        UserProfile.objects.filter(user=self.staff).update(role='cemetery_staff', permissions=[])
        response = self.client.post(f'/api/burial-records/{self.record.pk}/confirm/', self.payload(), format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.record.refresh_from_db()
        self.assertEqual(self.record.verified_by_id, self.staff.pk)

    def test_service_guard_blocks_non_staff_before_any_record_update(self):
        payload = VerificationInput(data=self.payload())
        payload.is_valid(raise_exception=True)
        before = self.business_snapshot()
        for historical in (False, True):
            with self.assertRaises(PermissionDenied):
                verify_burial(self.record.pk, payload.validated_data, self.mayor, historical=historical)
        self.assertEqual(self.business_snapshot(), before)

    def test_staff_legacy_completion_and_date_correction_still_preserve_history(self):
        self.token_login(self.staff)
        response = self.client.post(f'/api/burial-applications/{self.app.pk}/mark-completed/', self.payload(), format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.record.refresh_from_db()
        payload = self.payload(notes='Checked the cemetery register; corrected actual date.')
        payload['actual_burial_date'] = str(timezone.localdate()-timedelta(days=1))
        response = self.client.post(f'/api/burial-records/{self.record.pk}/verify/', payload, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.record.refresh_from_db(); self.app.refresh_from_db()
        self.assertEqual(str(self.record.actual_burial_date), payload['actual_burial_date'])
        self.assertEqual(self.app.burial_executed_date, self.record.actual_burial_date)
        self.assertEqual(BurialVerificationEvent.objects.filter(record=self.record, actor=self.staff).count(), 2)
        self.assertEqual(Notification.objects.filter(notification_type='burial_completed').count(), 1)

    def test_reservation_then_confirmation_is_once_and_preserves_actual_date(self):
        self.slot.refresh_from_db(); self.app.refresh_from_db()
        self.assertEqual(self.slot.status, 'reserved')
        self.assertIsNone(self.app.burial_executed_date)
        approval = EmailOutbox.objects.get(notification__notification_type='approved')
        self.assertIn('Awaiting Burial', approval.subject)
        self.assertIn('assigned to your application and is awaiting burial', approval.body)
        self.assertNotIn('reserved', approval.body.lower())
        self.assertEqual(len(self.client.get('/api/burial-applications/').data), 1)
        url = f'/api/burial-records/{self.record.pk}/confirm/'
        payload = self.payload()
        with patch('api.shared.email_notifications.BrevoEmailProvider.send') as send:
            for _ in range(2):
                result = self.client.post(url, payload, format='json')
                self.assertEqual(result.status_code, 200, result.data)
            send.assert_not_called()
        self.slot.refresh_from_db(); self.app.refresh_from_db()
        self.assertEqual(self.slot.status, 'occupied'); self.assertEqual(self.app.status, 'completed')
        self.assertEqual(str(self.app.burial_executed_date), payload['actual_burial_date'])
        self.assertEqual(self.app.completed_at.astimezone(timezone.get_current_timezone()).date(), timezone.localdate())
        self.record.refresh_from_db()
        self.assertEqual(self.record.notes, 'Burial confirmed by cemetery staff.')
        self.assertEqual(self.app.burial_notes, self.record.notes)
        self.assertEqual(BurialVerificationEvent.objects.get(record=self.record).notes, self.record.notes)
        self.assertEqual(Notification.objects.filter(notification_type='burial_completed').count(), 1)
        self.assertEqual(EmailOutbox.objects.filter(notification__notification_type='burial_completed').count(), 1)
        self.assertEqual(BurialVerificationEvent.objects.count(), 1)

    def test_invalid_dates_stale_requests_and_role_boundaries(self):
        url = f'/api/burial-records/{self.record.pk}/confirm/'
        for day in [None, str(timezone.localdate()+timedelta(days=1)), str(self.app.deceased_date_of_death-timedelta(days=1))]:
            payload = self.payload(); payload['actual_burial_date'] = day
            self.assertEqual(self.client.post(url, payload, format='json').status_code, 400)
        payload = self.payload(); payload['expected_updated_at'] = timezone.now().isoformat()
        self.assertEqual(self.client.post(url, payload, format='json').status_code, 400)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get('/api/burial-records/').status_code, 403)
        self.assertEqual(self.client.post(url, self.payload(), format='json').status_code, 403)

    def test_historical_unknown_date_is_occupied_without_notification(self):
        self.record.is_legacy=True; self.record.verification='pending'; self.record.save()
        payload = self.payload(date_unknown=True, notes='Verified from old register; date illegible.')
        payload['actual_burial_date'] = None
        response = self.client.post(f'/api/burial-records/{self.record.pk}/verify/', payload, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.app.refresh_from_db(); self.assertEqual(self.app.status, 'completed'); self.assertIsNone(self.app.burial_executed_date)
        self.assertFalse(Notification.objects.filter(notification_type='burial_completed').exists())

    def test_unlinked_legacy_record_can_be_verified_without_application(self):
        slot = ColumbariumSlot.objects.create(id='LEGACY', section='Section A', floor=1, col=9908, name='Historical occupant', status='occupied')
        record = track_legacy_occupancy(slot)
        payload = self.payload(notes='Checked cemetery register.'); payload['expected_updated_at'] = record.updated_at.isoformat()
        result = self.client.post(f'/api/burial-records/{record.pk}/verify/', payload, format='json')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(BurialApplication.objects.count(), 1)
        self.assertFalse(Notification.objects.filter(notification_type='burial_completed').exists())

    def test_generic_edit_delete_and_transfer_cannot_bypass_confirmation(self):
        self.assertEqual(self.client.patch(f'/api/columbariums/{self.slot.pk}/', {'status': 'available'}, format='json').status_code, 400)
        self.assertEqual(self.client.delete(f'/api/columbariums/{self.slot.pk}/').status_code, 400)
        self.slot.status='occupied'; self.slot.save()
        target = ColumbariumSlot.objects.create(id='DEST', section='Section A', floor=1, col=9909)
        result = self.client.post(f'/api/columbariums/{self.slot.pk}/transfer/', {'target_id': target.pk}, format='json')
        self.assertEqual(result.status_code, 409)

    def test_notification_failure_rolls_back_confirmation(self):
        with patch('api.shared.notifications.NotificationService.create', side_effect=RuntimeError('failed')):
            with self.assertRaises(RuntimeError):
                self.client.post(f'/api/burial-records/{self.record.pk}/confirm/', self.payload(), format='json')
        self.record.refresh_from_db(); self.slot.refresh_from_db(); self.app.refresh_from_db()
        self.assertEqual(self.record.verification, 'reserved'); self.assertEqual(self.slot.status, 'reserved')
        self.assertEqual(self.app.status, 'slot_assigned'); self.assertEqual(BurialVerificationEvent.objects.count(), 0)

    def test_maintenance_preserves_reservation(self):
        self.slot.refresh_from_db()
        url = f'/api/columbariums/{self.slot.pk}/maintenance/'
        for operation in ['start', 'complete']:
            response = self.client.post(url, {'operation': operation, 'notes': 'Inspection', 'expected_updated_at': self.slot.updated_at.isoformat()}, format='json')
            self.assertEqual(response.status_code, 200, response.data); self.slot.refresh_from_db()
        self.assertEqual(self.slot.status, 'reserved')

    def test_reports_include_dated_historical_burials_once_and_exclude_unknown_dates(self):
        from api.offices.cemetery.burial_reporting import completed_burials
        day = timezone.localdate()-timedelta(days=2)
        self.assertEqual(self.client.post(f'/api/burial-records/{self.record.pk}/confirm/', self.payload(), format='json').status_code, 200)
        for col, actual in [(9910, day), (9911, None)]:
            slot = ColumbariumSlot.objects.create(id=f'H-{col}', section='Section A', floor=1, col=col, name='Historical occupant', status='occupied')
            BurialRecord.objects.create(niche=slot, is_legacy=True, verification='confirmed', actual_burial_date=actual)
        self.assertEqual(len(completed_burials(day, day)), 2)
        result = self.client.get('/api/reports/analytics/', {'period': 'custom', 'from': str(day), 'to': str(day)})
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['metrics']['burials'], 2)

    def test_backfill_is_idempotent_and_does_not_infer_completion_or_send_notifications(self):
        import importlib
        from django.apps import apps
        from django.db import connection
        from types import SimpleNamespace
        slot = ColumbariumSlot.objects.create(id='BACKFILL', section='Section A', floor=1, col=9912,
            name='Existing occupant', status='occupied')
        before = Notification.objects.count()
        seed = importlib.import_module('api.migrations.0042_existing_occupancy_review').seed_review
        for _ in range(2): seed(apps, SimpleNamespace(connection=connection))
        record = BurialRecord.objects.get(niche=slot)
        self.assertEqual(record.verification, 'pending'); self.assertIsNone(record.actual_burial_date)
        slot.refresh_from_db(); self.assertEqual(slot.status, 'occupied')
        self.assertEqual(Notification.objects.count(), before)

    def test_verification_of_pending_legacy_assignment_then_normal_confirmation(self):
        self.record.verification='pending'; self.record.is_legacy=True; self.record.save()
        self.slot.status='occupied'; self.slot.save()
        data={'outcome':'reserved', 'expected_updated_at':self.record.updated_at.isoformat(), 'notes':'Staff checked: not buried yet.'}
        result=self.client.post(f'/api/burial-records/{self.record.pk}/verify/',data,format='json')
        self.assertEqual(result.status_code,200,result.data)
        self.slot.refresh_from_db(); self.record.refresh_from_db()
        self.assertEqual(self.slot.status,'reserved')
        self.assertFalse(Notification.objects.filter(notification_type='burial_completed').exists())
        result=self.client.post(f'/api/burial-records/{self.record.pk}/confirm/',self.payload(),format='json')
        self.assertEqual(result.status_code,200,result.data)
        self.assertEqual(Notification.objects.filter(notification_type='burial_completed').count(),1)
