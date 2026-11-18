from datetime import timedelta
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase
from api.models import Cemetery, CemeterySection, ColumbariumSlot, MaintenanceReport, Notification, UserProfile


class MaintenanceWorkflowTests(APITestCase):
    def setUp(self):
        self.staff = self.user('staff')
        self.cpdo = self.user('planning')
        self.citizen = self.user('user')
        cemetery, _ = Cemetery.objects.get_or_create(code='old', defaults={'name': 'Old Cemetery'})
        self.section = CemeterySection.objects.create(cemetery=cemetery, name='Maintenance test', status='active')
        self.niche = ColumbariumSlot.objects.create(id='maintenance-test-F1-C1', section=self.section.name, floor=1, col=1, cemetery_map='old', name='Preserved occupant', status='occupied')
        self.base = '/api/maintenance-requests/'

    def user(self, role):
        user = get_user_model().objects.create_user(username=f'maintenance-{role}')
        UserProfile.objects.update_or_create(user=user, defaults={'role': role})
        return user

    def create_report(self, **extra):
        self.client.force_authenticate(self.staff)
        data = {'niche_id': self.niche.pk, 'issue_type': 'cover', 'description': 'Cracked cover', 'urgency': 'urgent', **extra}
        return self.client.post(self.base, data, format='json')

    def step(self, report, user, operation, **extra):
        self.client.force_authenticate(user)
        return self.client.post(f'{self.base}{report["id"]}/update-status/', {'operation': operation, 'expected_updated_at': report['updated_at'], 'notes': 'Checked repair condition.', **extra}, format='json')

    def test_full_workflow_preserves_occupant_and_notifies(self):
        created = self.create_report()
        self.assertEqual(created.status_code, 201, created.data)
        self.niche.refresh_from_db()
        self.assertEqual(self.niche.status, 'occupied')
        self.assertTrue(Notification.objects.filter(recipient=self.cpdo, event_key__startswith='maintenance:').exists())
        scheduled = self.step(created.data, self.cpdo, 'schedule', scheduled_date=timezone.localdate(), assigned_team='Repair team')
        self.assertEqual(scheduled.status_code, 200, scheduled.data)
        started = self.step(scheduled.data, self.cpdo, 'start')
        self.assertEqual(started.status_code, 200, started.data)
        self.niche.refresh_from_db()
        self.assertEqual(self.niche.status, 'maintenance')
        self.assertEqual(self.niche.name, 'Preserved occupant')
        bypass = self.client.post(f'/api/columbariums/{self.niche.pk}/maintenance/', {'operation': 'complete', 'notes': 'Bypass', 'expected_updated_at': self.niche.updated_at.isoformat()}, format='json')
        self.assertEqual(bypass.status_code, 409)
        completed = self.step(started.data, self.cpdo, 'complete')
        self.assertEqual(completed.status_code, 200, completed.data)
        self.niche.refresh_from_db()
        self.assertEqual(self.niche.status, 'occupied')
        closed = self.step(completed.data, self.staff, 'close')
        self.assertEqual(closed.data['status'], 'closed')
        self.assertEqual(len(closed.data['history']), 5)
        self.assertTrue(Notification.objects.filter(recipient=self.staff, send_via_email=False).exists())

    def test_permissions_duplicates_and_stale_changes(self):
        created = self.create_report().data
        self.assertEqual(self.create_report().status_code, 409)
        self.assertEqual(self.step(created, self.staff, 'schedule').status_code, 403)
        self.assertEqual(self.step(created, self.cpdo, 'close').status_code, 403)
        self.assertEqual(self.step(created, self.cpdo, 'start').status_code, 409)
        update = self.step(created, self.cpdo, 'request_information')
        self.assertEqual(update.status_code, 200)
        self.assertEqual(self.step(created, self.cpdo, 'decline').status_code, 409)
        reply = self.step(update.data, self.staff, 'reply')
        self.assertEqual(reply.data['status'], 'pending_review')
        self.client.force_authenticate(self.citizen)
        self.assertEqual(self.client.get(self.base).status_code, 403)
        self.assertEqual(self.client.get(f'{self.base}{created["id"]}/photo/').status_code, 403)
        self.client.force_authenticate(self.cpdo)
        self.assertEqual(self.client.post(self.base, {}).status_code, 403)

    def test_section_report_and_date_validation(self):
        self.client.force_authenticate(self.staff)
        response = self.client.post(self.base, {'section_id': self.section.pk, 'issue_type': 'drainage', 'description': 'Blocked drainage', 'urgency': 'normal'})
        self.assertEqual(response.status_code, 201, response.data)
        self.assertIsNone(response.data['niche_id'])
        self.assertEqual(self.step(response.data, self.cpdo, 'schedule', scheduled_date=timezone.localdate() - timedelta(days=1), assigned_team='Team').status_code, 400)
        self.assertEqual(self.step(response.data, self.cpdo, 'decline', notes='').status_code, 400)
        self.assertEqual(self.step(response.data, self.cpdo, 'decline').data['status'], 'declined')

    def test_notifications_acknowledge_only_recipient_rows(self):
        report = self.create_report().data
        self.client.force_authenticate(self.cpdo)
        notices = self.client.get(self.base + 'updates/').data
        self.assertEqual(notices[0]['report_id'], report['id'])
        self.client.force_authenticate(self.staff)
        self.client.post(self.base + 'updates/', {'ids': [notices[0]['id']]}, format='json')
        self.assertFalse(Notification.objects.get(pk=notices[0]['id']).read)

    def test_photo_validation_and_authorized_retrieval(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        self.client.force_authenticate(self.staff)
        fields = {'niche_id': self.niche.pk, 'issue_type': 'cover', 'description': 'Damage', 'urgency': 'normal'}
        bad = SimpleUploadedFile('bad.png', b'<script>not an image</script>', content_type='image/png')
        self.assertEqual(self.client.post(self.base, {**fields, 'photo': bad}, format='multipart').status_code, 400)
        import base64
        image = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB1sAAAAASUVORK5CYII=')
        good = SimpleUploadedFile('issue.png', image, content_type='image/png')
        response = self.client.post(self.base, {**fields, 'photo': good}, format='multipart')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(response.data['has_photo'])
        self.client.force_authenticate(self.cpdo)
        photo = self.client.get(f'{self.base}{response.data["id"]}/photo/')
        self.assertEqual(photo.status_code, 200)
        self.assertEqual(photo.content, image)
        self.assertEqual(photo['Cache-Control'], 'private, no-store')
