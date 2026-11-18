"""Validation, permission, and recovery responses at public API boundaries."""
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.utils import timezone
from rest_framework.authtoken.models import Token

from api.models import Application, BurialApplication, BurialDocument, BurialRecord, Cemetery, CemeterySection, ColumbariumSlot, Grave, InterviewSchedule
from api.tests.test_view_workflows import WorkflowAPIFixture


class ViewAPIBoundaryTests(WorkflowAPIFixture):
    def test_legacy_application_list_is_admin_only_and_filters_status(self):
        pending = Application.objects.create(id='LEGACY-PENDING-FIXTURE', name='Fixture',
            applicant='Fixture', submitted='November 2026', status='Review')
        approved = Application.objects.create(id='LEGACY-APPROVED-FIXTURE', name='Fixture',
            applicant='Fixture', submitted='November 2026', status='Approved')
        response = self.client.get('/api/applications/', {'status': 'Review'})
        self.assertEqual(response.status_code, 200, response.data)
        identities = [row['id'] for row in response.data]
        self.assertIn(pending.pk, identities)
        self.assertNotIn(approved.pk, identities)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get('/api/applications/').status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get('/api/applications/').status_code, 401)

    def test_archived_section_filter_returns_archived_sections_without_writing(self):
        cemetery = Cemetery.objects.get(code='old')
        archived = CemeterySection.objects.create(cemetery=cemetery, name='Fixture Archived', is_active=False)
        active = CemeterySection.objects.create(cemetery=cemetery, name='Fixture Active')
        before = list(CemeterySection.objects.order_by('pk').values())
        response = self.client.get('/api/cemetery-sections/', {'active': 'false', 'cemetery': 'old'})
        self.assertEqual(response.status_code, 200, response.data)
        identities = [row['id'] for row in response.data['features']]
        self.assertIn(archived.pk, identities)
        self.assertNotIn(active.pk, identities)
        self.assertEqual(list(CemeterySection.objects.order_by('pk').values()), before)

    def test_citizen_cannot_update_or_delete_application_through_generic_endpoints(self):
        self.client.force_authenticate(self.owner)
        before = self.snapshot()
        for method in ('patch', 'put', 'delete'):
            response = getattr(self.client, method)(self.base, {'status': 'approved'}, format='json')
            self.assertEqual(response.status_code, 403, response.data)
            self.assertEqual(self.snapshot(), before)

    def test_planner_cannot_cancel_another_applicants_application_or_replace_documents(self):
        # Planning can read applications but must not act as their applicant.
        self.mayor.profile.role = 'planning'
        self.mayor.profile.save()
        BurialApplication.objects.filter(pk=self.app.pk).update(status='pending_review')
        before = self.snapshot()
        response = self.client.post(self.base + 'cancel/', {'reason': 'Fixture reason'}, format='json')
        self.assertEqual(response.status_code, 403, response.data)
        response = self.client.post(self.base + 'upload-documents/',
            {'valid_id': SimpleUploadedFile('fixture.pdf', b'%PDF fixture')}, format='multipart')
        self.assertEqual(response.status_code, 403, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_citizen_cannot_request_document_action(self):
        self.client.force_authenticate(self.owner)
        before = self.snapshot()
        response = self.client.post(self.base + 'request-action/', {'reason': 'Fixture'}, format='json')
        self.assertEqual(response.status_code, 403, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_completion_without_assigned_burial_record_returns_validation_error(self):
        BurialApplication.objects.filter(pk=self.app.pk).update(status='slot_assigned')
        self.client.force_authenticate(self.staff)
        before = self.snapshot()
        response = self.client.post(self.base + 'mark-completed/', {}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('Burial Records', str(response.data))
        self.assertEqual(self.snapshot(), before)

    def test_oversized_replacement_document_preserves_original_document(self):
        BurialApplication.objects.filter(pk=self.app.pk).update(status='pending_review')
        before = list(BurialDocument.objects.filter(application=self.app).order_by('pk').values())
        upload = SimpleUploadedFile('oversized.pdf', b'x' * (10 * 1024 * 1024 + 1), content_type='application/pdf')
        response = self.client.post(self.base + 'upload-documents/', {'valid_id': upload}, format='multipart')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('10 MB', str(response.data))
        self.assertEqual(list(BurialDocument.objects.filter(application=self.app).order_by('pk').values()), before)

    def test_login_requires_email_and_password_without_creating_tokens(self):
        before = Token.objects.count()
        for payload in ({}, {'email': 'fixture@example.test'}, {'password': 'FixturePassword!123'}):
            with self.subTest(payload=payload):
                response = self.client.post('/api/login/', payload, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(Token.objects.count(), before)

    def test_manual_notification_requires_valid_request_key(self):
        before = self.snapshot()
        for value in (None, '', 'not-a-uuid'):
            with self.subTest(key=value):
                response = self.client.post(self.base + 'notify/',
                    {'message': 'Fixture update', 'idempotency_key': value}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(self.snapshot(), before)

    def test_manual_notification_cannot_target_application_without_owner(self):
        BurialApplication.objects.filter(pk=self.app.pk).update(submitted_by=None)
        before = self.snapshot()
        response = self.client.post(self.base + 'notify/',
            {'message': 'Fixture update', 'idempotency_key': 'cda46098-8a47-45fe-9f5a-d143273e99e1'}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_invalid_document_review_keeps_prior_verification(self):
        document = self.app.documents.first()
        before = BurialDocument.objects.values().get(pk=document.pk)
        for state in (None, 'approved', 'pending_review'):
            with self.subTest(state=state):
                response = self.client.post(f'/api/burial-documents/{document.pk}/review/',
                    {'verification_status': state}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(BurialDocument.objects.values().get(pk=document.pk), before)

    def test_missing_document_file_returns_404(self):
        document = self.app.documents.first()
        BurialDocument.objects.filter(pk=document.pk).update(document_file='')
        before = self.snapshot()
        response = self.client.get(f'/api/burial-documents/{document.pk}/download/')
        self.assertEqual(response.status_code, 404, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_document_review_cannot_finish_with_missing_documents(self):
        self.app.documents.first().delete()
        before = self.snapshot()
        response = self.client.post(self.base + 'complete-document-review/', {}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_repeated_complete_document_review_is_idempotent(self):
        BurialApplication.objects.filter(pk=self.app.pk).update(status='pending_review')
        first = self.client.post(self.base + 'complete-document-review/', {}, format='json')
        self.assertEqual(first.status_code, 200, first.data)
        before = self.snapshot()
        repeated = self.client.post(self.base + 'complete-document-review/', {}, format='json')
        self.assertEqual(repeated.status_code, 200, repeated.data)
        self.assertEqual(self.snapshot(), before)

    def test_correction_review_cannot_reopen_an_application_past_document_review(self):
        self.app.documents.filter(pk=self.app.documents.first().pk).update(verification_status='needs_correction')
        before = self.snapshot()
        response = self.client.post(self.base + 'complete-document-review/', {}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_completed_application_cannot_return_to_document_review_or_action_required(self):
        BurialApplication.objects.filter(pk=self.app.pk).update(status='completed')
        before = self.snapshot()
        for endpoint in ('request-action/', 'complete-document-review/', 'approve/'):
            with self.subTest(endpoint=endpoint):
                response = self.client.post(self.base + endpoint, {'reason': 'Fixture'}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(self.snapshot(), before)

    def test_interview_endpoint_rejects_wrong_stage_and_invalid_payload(self):
        before = self.snapshot()
        response = self.client.post(self.base + 'schedule-interview/', {}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)
        BurialApplication.objects.filter(pk=self.app.pk).update(status='pending_review')
        before = self.snapshot()
        response = self.client.post(self.base + 'schedule-interview/',
            {'scheduled_date': str(self.day), 'scheduled_time': '10:00', 'location': 'Demo Office'}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_reschedule_rejects_unauthorized_actor_and_invalid_payload(self):
        appointment = InterviewSchedule.objects.create(application=self.app, scheduled_date=self.day,
            scheduled_time='10:00', duration_minutes=5, location='Demo Office')
        url = f'/api/interview-schedules/{appointment.pk}/reschedule/'
        before = self.snapshot()
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(url, {}, format='json').status_code, 403)
        self.client.force_authenticate(self.mayor)
        self.assertEqual(self.client.post(url, {}, format='json').status_code, 400)
        self.assertEqual(self.snapshot(), before)

    def test_completed_interview_cannot_be_cancelled(self):
        appointment = InterviewSchedule.objects.create(application=self.app, scheduled_date=self.day,
            scheduled_time='10:00', duration_minutes=5, location='Demo Office', status='completed')
        before = self.snapshot()
        response = self.client.post(f'/api/interview-schedules/{appointment.pk}/cancel/', {}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.snapshot(), before)

    def test_staff_interview_list_excludes_applications_before_scheduling(self):
        hidden = InterviewSchedule.objects.create(application=self.app, scheduled_date=self.day,
            scheduled_time='10:00', duration_minutes=5, location='Demo Office')
        completed = BurialApplication.objects.create(application_id='VIEW-BOUNDARY-COMPLETE',
            deceased_name='Fixture', deceased_date_of_death=timezone.localdate(), applicant_name='Fixture', status='completed')
        visible = InterviewSchedule.objects.create(application=completed, scheduled_date=self.day,
            scheduled_time='11:00', duration_minutes=5, location='Demo Office')
        self.client.force_authenticate(self.staff)
        response = self.client.get('/api/interview-schedules/')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIn(visible.pk, [row['id'] for row in response.data])
        self.assertNotIn(hidden.pk, [row['id'] for row in response.data])

    def test_unknown_user_edit_returns_404_without_creating_user(self):
        before = get_user_model().objects.count()
        response = self.client.patch('/api/users/99999999/', {'first_name': 'Fixture'}, format='json')
        self.assertEqual(response.status_code, 404, response.data)
        self.assertEqual(get_user_model().objects.count(), before)

    def test_user_create_race_returns_validation_error_without_new_user(self):
        before = get_user_model().objects.count()
        with patch('api.shared.accounts.AdminUserCreateSerializer.save', side_effect=IntegrityError('Fixture duplicate race')):
            response = self.client.post('/api/users/', {'email': 'new-fixture@example.test',
                'password': 'Cedar!River-4927', 'role': 'user'}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('email', response.data)
        self.assertEqual(get_user_model().objects.count(), before)

    def test_user_edit_race_returns_validation_error_and_preserves_account(self):
        before = get_user_model().objects.values().get(pk=self.owner.pk)
        with patch('api.shared.accounts.UserUpdateSerializer.save', side_effect=IntegrityError('Fixture duplicate race')):
            response = self.client.patch(f'/api/users/{self.owner.pk}/',
                {'first_name': 'Must not be saved'}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(get_user_model().objects.values().get(pk=self.owner.pk), before)

    def test_grave_status_and_niche_section_filters_do_not_modify_inventory(self):
        available = Grave.objects.create(grave_id='VIEW-DEMO-AVAILABLE', name='', location='Demo', status='available')
        occupied = Grave.objects.create(grave_id='VIEW-DEMO-OCCUPIED', name='Fixture', location='Demo', status='occupied')
        matching = ColumbariumSlot.objects.create(id='VIEW-DEMO-NICHE', section='Demo Filter', floor=1, col=1)
        ColumbariumSlot.objects.create(id='VIEW-DEMO-OTHER', section='Demo Other', floor=1, col=1)
        counts = (Grave.objects.count(), ColumbariumSlot.objects.count())
        response = self.client.get('/api/graves/', {'status': 'available'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIn(available.pk, [row['id'] for row in response.data])
        self.assertNotIn(occupied.pk, [row['id'] for row in response.data])
        response = self.client.get('/api/columbariums/', {'section': 'Demo Filter', 'status': 'available'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([row['id'] for row in response.data], [matching.pk])
        self.assertEqual((Grave.objects.count(), ColumbariumSlot.objects.count()), counts)


class NicheAPIGuardTests(WorkflowAPIFixture):
    def test_unused_niche_can_be_deleted_without_affecting_other_inventory(self):
        niche = ColumbariumSlot.objects.create(id='DELETE-UNUSED-FIXTURE', section='Fixture', floor=1, col=1)
        before = ColumbariumSlot.objects.count()
        response = self.client.delete(f'/api/columbariums/{niche.pk}/')
        self.assertEqual(response.status_code, 204)
        self.assertFalse(ColumbariumSlot.objects.filter(pk=niche.pk).exists())
        self.assertEqual(ColumbariumSlot.objects.count(), before - 1)

    def test_niche_cannot_be_reserved_through_generic_create(self):
        before = ColumbariumSlot.objects.count()
        response = self.client.post('/api/columbariums/', dict(id='RESERVE-BYPASS-FIXTURE',
            section='Fixture', floor=1, col=1, cemetery_map='old', status='reserved'), format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('application workflow', str(response.data))
        self.assertEqual(ColumbariumSlot.objects.count(), before)

    def test_niche_section_rejects_invalid_dimensions_and_names(self):
        before = list(ColumbariumSlot.objects.order_by('pk').values())
        payload = {'section': 'Demo Guard', 'cemetery_map': 'old', 'floors': 1, 'columns': 1, 'rows': 1}
        for changes in ({'floors': 'invalid'}, {'section': ''}, {'cemetery_map': 'unknown'},
                        {'floors': 11}, {'columns': 133}):
            with self.subTest(changes=changes):
                response = self.client.post('/api/columbariums/create-section/', {**payload, **changes}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertEqual(list(ColumbariumSlot.objects.order_by('pk').values()), before)

    def test_renaming_into_existing_niche_section_is_rejected(self):
        for identity, section in (('NICHES-OLD-DEMO', 'Old Demo'), ('NICHES-NEW-DEMO', 'New Demo')):
            ColumbariumSlot.objects.create(id=identity, section=section, cemetery_map='old', floor=1, col=1, name='')
        before = list(ColumbariumSlot.objects.order_by('pk').values())
        response = self.client.post('/api/columbariums/create-section/', {'section': 'New Demo',
            'previous_section': 'Old Demo', 'cemetery_map': 'old', 'floors': 1, 'columns': 1}, format='json')
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(list(ColumbariumSlot.objects.order_by('pk').values()), before)

    def test_rename_cannot_move_occupied_niche_outside_new_dimensions(self):
        ColumbariumSlot.objects.create(id='NICHES-OCCUPIED-DEMO', section='Old Demo', cemetery_map='old',
                                      floor=3, col=3, status='occupied', name='Fixture Occupant')
        before = list(ColumbariumSlot.objects.order_by('pk').values())
        response = self.client.post('/api/columbariums/create-section/', {'section': 'New Demo',
            'previous_section': 'Old Demo', 'cemetery_map': 'old', 'floors': 1, 'columns': 1}, format='json')
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(list(ColumbariumSlot.objects.order_by('pk').values()), before)

    def test_failed_custom_stack_rename_preserves_original_section_name(self):
        ColumbariumSlot.objects.create(id='NICHES-CUSTOM-DEMO', section='Old Demo', cemetery_map='old',
                                      floor=1, col=3, custom_layout=True, name='')
        before = list(ColumbariumSlot.objects.order_by('pk').values())
        response = self.client.post('/api/columbariums/create-section/', {'section': 'New Demo',
            'previous_section': 'Old Demo', 'cemetery_map': 'old', 'floors': 1, 'columns': 1, 'rows': 1}, format='json')
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(list(ColumbariumSlot.objects.order_by('pk').values()), before)

    def test_transfer_requires_existing_destination_and_verified_occupancy(self):
        source = ColumbariumSlot.objects.create(id='TRANSFER-SOURCE-DEMO', section='Demo', floor=1,
            col=1, status='occupied', name='Fixture Occupant')
        destination = ColumbariumSlot.objects.create(id='TRANSFER-DESTINATION-DEMO', section='Demo', floor=1, col=2)
        before = list(ColumbariumSlot.objects.order_by('pk').values())
        for source_id, payload, expected in (
            (source.pk, {}, 400), ('UNKNOWN-FIXTURE', {'target_id': destination.pk}, 404),
            (source.pk, {'target_id': 'UNKNOWN-FIXTURE'}, 404), (source.pk, {'target_id': destination.pk}, 409)):
            with self.subTest(source=source_id, payload=payload):
                response = self.client.post(f'/api/columbariums/{source_id}/transfer/', payload, format='json')
                self.assertEqual(response.status_code, expected, response.data)
                self.assertEqual(list(ColumbariumSlot.objects.order_by('pk').values()), before)

    def test_transfer_cannot_overwrite_protected_destination_with_stale_available_status(self):
        source = ColumbariumSlot.objects.create(id='TRANSFER-VERIFIED-DEMO', section='Demo', floor=1,
            col=1, status='occupied', name='Fixture Occupant')
        destination = ColumbariumSlot.objects.create(id='TRANSFER-PROTECTED-DEMO', section='Demo',
                                                    floor=1, col=2, name='')
        BurialRecord.objects.create(niche=source, verification='confirmed', is_legacy=True)
        BurialRecord.objects.create(niche=destination, is_legacy=True)
        before = list(ColumbariumSlot.objects.order_by('pk').values())
        records = list(BurialRecord.objects.order_by('pk').values())
        response = self.client.post(f'/api/columbariums/{source.pk}/transfer/',
            {'target_id': destination.pk}, format='json')
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(list(ColumbariumSlot.objects.order_by('pk').values()), before)
        self.assertEqual(list(BurialRecord.objects.order_by('pk').values()), records)
