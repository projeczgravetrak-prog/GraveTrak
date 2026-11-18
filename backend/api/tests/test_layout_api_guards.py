"""Layout generation must preserve occupied and protected fixture inventory."""
from copy import deepcopy

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from api.offices.cpdo.gis_validation import point_in_polygon
from api.models import BurialApplication, BurialPlot, BurialRecord, Cemetery, CemeterySection, ColumbariumSlot, UserProfile
from django.utils import timezone


class LayoutAPIGuardTests(APITestCase):
    def setUp(self):
        planner = get_user_model().objects.create_user('layout-guard-demo-planner')
        UserProfile.objects.create(user=planner, role='planning')
        self.client.force_authenticate(planner)
        self.geometry = {'type': 'Polygon', 'coordinates': [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]}
        self.cemetery = Cemetery.objects.get(code='old')
        self.section = CemeterySection.objects.create(cemetery=self.cemetery, name='Demo Guard Section',
            geometry=deepcopy(self.geometry), status='active')
        self.url = '/api/burial-plots/generate-layout/'
        self.payload = {'section': self.section.pk, 'rows': 2, 'columns': 2, 'floors': 1,
                        'orientation': 'horizontal', 'replace_existing': True}

    def snapshot(self):
        return {'section': CemeterySection.objects.values().get(pk=self.section.pk),
                'plots': list(BurialPlot.objects.order_by('pk').values()),
                'niches': list(ColumbariumSlot.objects.order_by('pk').values()),
                'burials': list(BurialRecord.objects.order_by('pk').values())}

    def post(self, **changes):
        return self.client.post(self.url, {**self.payload, **changes}, format='json')

    def assert_rejected_unchanged(self, status, **changes):
        before = self.snapshot()
        response = self.post(**changes)
        self.assertEqual(response.status_code, status, response.data)
        self.assertEqual(self.snapshot(), before)

    def plot(self, **changes):
        return BurialPlot.objects.create(**{'cemetery': self.cemetery, 'section_record': self.section,
            'plot_id': 'LAYOUT-DEMO', 'section': 'Demo', 'plot_number': 1, **changes})

    def test_invalid_dimensions_and_orientation_do_not_write_inventory(self):
        for changes in ({'section': 'invalid'}, {'rows': 0}, {'columns': 133},
                        {'rows': 50, 'columns': 11}, {'floors': 0}, {'floors': 11}, {'orientation': 'diagonal'}):
            with self.subTest(changes=changes):
                self.assert_rejected_unchanged(400, **changes)

    def test_unknown_section_returns_404_without_writes(self):
        self.assert_rejected_unchanged(404, section=self.section.pk + 99999)

    def test_missing_geometry_cemetery_and_archived_section_are_rejected(self):
        for changes, expected in (({'geometry': {}}, 400), ({'cemetery': None}, 400), ({'is_active': False}, 409)):
            with self.subTest(changes=changes):
                original = {'geometry': deepcopy(self.geometry), 'cemetery': self.cemetery, 'is_active': True}
                CemeterySection.objects.filter(pk=self.section.pk).update(**original)
                CemeterySection.objects.filter(pk=self.section.pk).update(**changes)
                self.assert_rejected_unchanged(expected)

    def test_invalid_saved_polygon_returns_400_without_writes(self):
        CemeterySection.objects.filter(pk=self.section.pk).update(
            geometry={'type': 'Polygon', 'coordinates': [[[0, 0], [1, 1]]]})
        self.assert_rejected_unchanged(400)

    def test_occupied_or_maintenance_plot_cannot_be_regenerated(self):
        plot = self.plot()
        for state in ('occupied', 'maintenance', 'reserved'):
            with self.subTest(state=state):
                BurialPlot.objects.filter(pk=plot.pk).update(status=state)
                self.assert_rejected_unchanged(409)

    def test_assigned_available_plot_cannot_be_regenerated(self):
        app = BurialApplication.objects.create(application_id='LAYOUT-DEMO-ASSIGNED',
            deceased_name='Fixture', deceased_date_of_death=timezone.localdate(), applicant_name='Fixture')
        self.plot(assigned_to=app)
        self.assert_rejected_unchanged(409)

    def test_burial_record_protects_plot_even_if_available_status_is_stale(self):
        plot = self.plot()
        BurialRecord.objects.create(plot=plot, is_legacy=True)
        self.assert_rejected_unchanged(409)

    def test_custom_niche_layout_blocks_regeneration(self):
        ColumbariumSlot.objects.create(id='LAYOUT-CUSTOM-DEMO', cemetery_map='old',
            section=self.section.name, floor=1, col=1, custom_layout=True, name='')
        self.assert_rejected_unchanged(409)

    def test_occupied_niche_blocks_regeneration(self):
        ColumbariumSlot.objects.create(id='LAYOUT-OCCUPIED-DEMO', cemetery_map='old',
            section=self.section.name, floor=1, col=1, status='occupied', name='Demo Occupant')
        self.assert_rejected_unchanged(409)

    def test_successful_replacement_only_changes_available_plots(self):
        self.plot()
        response = self.post()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['graves_created'], 4)
        self.assertEqual(self.section.ground_plots.count(), 4)
        self.assertTrue(all(point_in_polygon([plot.longitude, plot.latitude], self.geometry)
                            for plot in self.section.ground_plots.all()))

    def test_nonrectangular_layout_keeps_all_generated_points_inside_boundary(self):
        geometry = {'type': 'Polygon', 'coordinates': [[[0, 0], [10, 0], [5, 10], [0, 0]]]}
        CemeterySection.objects.filter(pk=self.section.pk).update(geometry=geometry)
        for orientation in ('horizontal', 'vertical'):
            with self.subTest(orientation=orientation):
                response = self.post(rows=3, columns=3, orientation=orientation)
                self.assertEqual(response.status_code, 201, response.data)
                self.assertGreater(response.data['graves_created'], 0)
                self.assertLess(response.data['graves_created'], 9)
                self.assertTrue(all(point_in_polygon([plot.longitude, plot.latitude], geometry)
                                    for plot in self.section.ground_plots.all()))

    def test_no_fitting_center_points_preserves_existing_inventory(self):
        self.plot()
        geometry = {'type': 'Polygon', 'coordinates': [
            [[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10], [0, 0]]]}
        CemeterySection.objects.filter(pk=self.section.pk).update(geometry=geometry)
        self.assert_rejected_unchanged(400, rows=1, columns=1)
