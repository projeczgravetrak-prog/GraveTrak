from datetime import timedelta
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from django.test import override_settings
from rest_framework.test import APITestCase
from api.models import Cemetery, CemeterySection, ColumbariumSlot, UserProfile, BurialRecord, BurialApplication, BurialDocument, NicheLayoutEvent, Notification, EmailOutbox

@override_settings(BREVO_EMAIL_ENABLED=False, PHILSMS_ENABLED=False)
class IndividualNicheLayoutTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('layout-cpdo')
        UserProfile.objects.create(user=self.user, role='planning')
        self.client.force_authenticate(self.user)
        cemetery, _ = Cemetery.objects.get_or_create(code='old', defaults={'name': 'Old'})
        self.section = CemeterySection.objects.create(cemetery=cemetery, name='Individual Trial', zone_code='IND', status='active', layout_rows=1, layout_columns=2, estimated_stack_height=5)
        for column in (1, 2):
            for floor in range(1, 6):
                ColumbariumSlot.objects.create(id=f'IND-C{column}-F{floor}', section=self.section.name, col=column, floor=floor, status='available', name='')
        self.url = '/api/columbariums/IND-C1-F1/stack-layout/'

    def config(self, counts, version=None):
        if version is None: version = self.client.get(self.url).data['version']
        return self.client.post(self.url, {'floors': len(counts), 'slots_per_floor': counts, 'expected_version': version}, format='json')

    def test_one_plot_six_floors_and_two_slots_preserves_neighbor_default_and_ids(self):
        original = set(ColumbariumSlot.objects.filter(section=self.section.name).values_list('pk', flat=True))
        response = self.config([2, 1, 1, 1, 1, 2])
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(len(response.data['slots']), 8)
        self.assertTrue(original.issubset(set(ColumbariumSlot.objects.values_list('pk', flat=True))))
        self.assertEqual(ColumbariumSlot.objects.filter(section=self.section.name, col=2).count(), 5)
        self.section.refresh_from_db(); self.assertEqual(self.section.estimated_stack_height, 5)
        self.assertEqual(NicheLayoutEvent.objects.count(), 1)
        self.assertEqual(Notification.objects.count(), 0)
        self.assertEqual(EmailOutbox.objects.count(), 0)
        # Repeated section sync must not flatten the individual layout.
        sync = self.client.post('/api/columbariums/create-section/', {'section': self.section.name, 'cemetery_map': 'old', 'floors': 5, 'columns': 2, 'rows': 1}, format='json')
        self.assertEqual(sync.status_code, 200, sync.data)
        self.assertEqual(len(sync.data), 13)
        capacity = self.client.get(f'/api/cemetery-sections/{self.section.pk}/').data['properties']
        self.assertEqual(capacity['total_floor_capacity'], 13)
        self.assertEqual(capacity['recorded_stack_count'], 2)
        self.assertTrue(ColumbariumSlot.objects.filter(section=self.section.name, col=1, floor=6, slot_index=2).exists())

    def test_occupied_a_is_kept_when_b_added_and_protected_b_cannot_be_removed(self):
        a = ColumbariumSlot.objects.get(pk='IND-C1-F1'); a.status='occupied'; a.name='Existing occupant'; a.save()
        record = BurialRecord.objects.create(niche=a, is_legacy=True)
        response = self.config([2, 1, 1, 1, 1]); self.assertEqual(response.status_code, 200, response.data)
        a.refresh_from_db(); record.refresh_from_db(); self.assertEqual(a.name, 'Existing occupant'); self.assertEqual(record.niche_id, a.pk)
        b = ColumbariumSlot.objects.get(section=self.section.name, col=1, floor=1, slot_index=2)
        b.status='reserved'; b.save()
        before = list(ColumbariumSlot.objects.filter(section=self.section.name).values('pk','floor','slot_index','status'))
        self.assertEqual(self.config([1, 1, 1, 1, 1]).status_code, 409)
        self.assertEqual(before, list(ColumbariumSlot.objects.filter(section=self.section.name).values('pk','floor','slot_index','status')))

    def test_floor_removal_and_stale_saves_and_validation(self):
        self.assertEqual(self.config([1, 1, 1, 1, 1, 1]).status_code, 200)
        slot = ColumbariumSlot.objects.get(section=self.section.name, col=1, floor=6)
        BurialRecord.objects.create(niche=slot, is_legacy=True)
        self.assertEqual(self.config([1]*5).status_code, 409)
        old = self.client.get(self.url).data['version']
        slot.name='Protected'; slot.save()
        self.assertEqual(self.config([2]*6, old).status_code, 409)
        for counts in ([], [3], [True], [1]*11): self.assertEqual(self.config(counts).status_code, 400)

    def test_empty_b_can_be_removed_and_no_duplicate_on_retry(self):
        response = self.config([2]*5); self.assertEqual(response.status_code,200)
        version=response.data['version']
        self.assertEqual(self.config([2]*5, version).status_code,200)
        self.assertEqual(ColumbariumSlot.objects.filter(section=self.section.name,col=1).count(),10)
        self.assertEqual(self.config([1]*5).status_code,200)
        self.assertEqual(ColumbariumSlot.objects.filter(section=self.section.name,col=1).count(),5)

    def test_roles_and_archived_section(self):
        for role in ('staff','user'):
            user=get_user_model().objects.create_user('layout-'+role); UserProfile.objects.create(user=user,role=role);self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.url).status_code,403)
            self.assertEqual(self.client.post(self.url,{},format='json').status_code,403)
        self.client.force_authenticate(self.user)
        self.section.is_active=False;self.section.save()
        self.assertEqual(self.client.get(self.url).status_code,409)

    def test_slot_b_assignment_has_own_reservation_and_burial_record(self):
        from api.offices.mayor.application_assignment import approve_and_assign
        self.assertEqual(self.config([2]*5).status_code,200)
        b=ColumbariumSlot.objects.get(section=self.section.name,col=1,floor=1,slot_index=2)
        app=BurialApplication.objects.create(application_id='SPLIT-B',deceased_name='New occupant',deceased_date_of_death=timezone.localdate()-timedelta(days=3),applicant_name='Applicant',status='for_interview')
        for kind in BurialDocument.required_document_types():
            BurialDocument.objects.create(application=app,document_type=kind,document_file=SimpleUploadedFile(kind+'.pdf',b'%PDF'),verification_status='complete')
        approve_and_assign(app.pk,'columbarium',b.pk,self.user)
        b.refresh_from_db();app.refresh_from_db()
        self.assertEqual(b.status,'reserved');self.assertIn('Slot B',app.burial_location)
        self.assertTrue(BurialRecord.objects.filter(niche=b,application=app).exists())
        self.assertEqual(ColumbariumSlot.objects.get(pk='IND-C1-F1').status,'available')
        self.assertEqual(self.config([1]*5).status_code,409)

    def test_custom_position_cannot_be_moved_or_deleted_by_generic_endpoint(self):
        self.assertEqual(self.config([2]*5).status_code,200)
        self.assertEqual(self.client.patch('/api/columbariums/IND-C1-F1/', {'col': 22},format='json').status_code,400)
        self.assertEqual(self.client.delete('/api/columbariums/IND-C1-F1/').status_code,400)
        self.assertTrue(ColumbariumSlot.objects.filter(pk='IND-C1-F1').exists())

    def test_maintenance_history_protects_even_an_available_slot(self):
        from api.models import MaintenanceReport
        self.assertEqual(self.config([2]*5).status_code,200)
        b=ColumbariumSlot.objects.get(section=self.section.name,col=1,floor=1,slot_index=2)
        MaintenanceReport.objects.create(niche=b, section_record=self.section, cemetery_code='old', section_name=self.section.name, floor=1, column=1, issue_type='cover',description='Historical repair',reported_by=self.user,status='closed')
        self.assertEqual(self.config([1]*5).status_code,409)
        self.assertTrue(ColumbariumSlot.objects.filter(pk=b.pk).exists())
