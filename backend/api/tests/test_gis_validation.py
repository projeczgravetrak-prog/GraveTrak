"""Fictitious map coordinates exercise geometry rules and CPDO pathway APIs."""
from copy import deepcopy
import json
from pathlib import Path

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from api.offices.cpdo.gis_validation import GeometryValidationError, point_in_polygon, validate_pathway_line, validate_section_polygon
from api.models import Cemetery, CemeteryPathway, CemeterySection, RetiredCemeterySection, BurialPlot, ColumbariumSlot, UserProfile
from api.offices.cpdo.section_overlap import polygons_overlap, legacy_sections
from api.offices.cpdo.serializers import CemeterySectionSerializer
from api.offices.cpdo.views import CemeterySectionViewSet
from rest_framework.exceptions import ValidationError


BOUNDARY = {'type': 'LineString', 'coordinates': [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]}


def rectangle(x1, y1, x2, y2):
    return {'type': 'Polygon', 'coordinates': [[[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]]]}


class SectionOverlapGeometryTests(SimpleTestCase):
    def test_shared_geometry_scenarios_are_symmetric_and_preserve_input(self):
        cases = json.loads((Path(__file__).parent / 'fixtures' / 'section_overlap_cases.json').read_text())
        before = deepcopy(cases)
        for case in cases:
            with self.subTest(case=case['name']):
                self.assertEqual(polygons_overlap(case['first'], case['second']), case['expected'])
                self.assertEqual(polygons_overlap(case['second'], case['first']), case['expected'])
        self.assertEqual(cases, before)

    def test_missing_or_malformed_existing_geometry_does_not_crash_the_check(self):
        for invalid in (None, {}, {'type': 'Point', 'coordinates': [1, 1]},
                        {'type': 'Polygon', 'coordinates': [[[1, 1], [], [2, 2]]]}):
            self.assertFalse(polygons_overlap(rectangle(1, 1, 4, 4), invalid))


class SectionOverlapAPITests(APITestCase):
    def setUp(self):
        planner = get_user_model().objects.create_user('overlap-fixture-planner')
        UserProfile.objects.create(user=planner, role='planning')
        self.client.force_authenticate(planner)
        self.cemetery = Cemetery.objects.create(code='overlap-fixture', name='Overlap Fixture Cemetery', boundary_geometry=BOUNDARY)
        self.owner = CemeterySection.objects.create(cemetery=self.cemetery, name='Existing area', zone_code='EXISTING', geometry=rectangle(1, 1, 5, 5))
        self.inventory_counts = (BurialPlot.objects.count(), ColumbariumSlot.objects.count())
        self.url = '/api/cemetery-sections/'

    def payload(self, geometry, **extra):
        return {'cemetery': self.cemetery.pk, 'name': 'Proposed area', 'zone_code': 'PROPOSED', 'geometry': geometry, **extra}

    def test_overlaps_are_rejected_without_creating_any_section_or_inventory(self):
        for geometry in (rectangle(3, 3, 7, 7), rectangle(2, 2, 3, 3), rectangle(0, 0, 6, 6), self.owner.geometry):
            with self.subTest(geometry=geometry):
                response = self.client.post(self.url, self.payload(geometry), format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn('Existing area', str(response.data['geometry']))
        self.assertEqual(CemeterySection.objects.filter(cemetery=self.cemetery).count(), 1)
        self.assertEqual((BurialPlot.objects.count(), ColumbariumSlot.objects.count()), self.inventory_counts)

    def test_shared_edge_and_corner_are_allowed(self):
        for index, geometry in enumerate((rectangle(5, 1, 8, 5), rectangle(1, 5, 5, 8))):
            response = self.client.post(self.url, self.payload(geometry, name=f'Adjacent {index}', zone_code=f'ADJ-{index}'), format='json')
            self.assertEqual(response.status_code, 201, response.data)

    def test_archived_sections_still_reserve_their_footprint(self):
        self.owner.is_active = False
        self.owner.save()
        response = self.client.post(self.url, self.payload(rectangle(2, 2, 3, 3), is_active=False), format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('archived', str(response.data['geometry']))

    def test_different_cemeteries_do_not_conflict(self):
        other = Cemetery.objects.create(code='overlap-other', name='Other Fixture', boundary_geometry=BOUNDARY)
        response = self.client.post(self.url, self.payload(self.owner.geometry, cemetery=other.pk), format='json')
        self.assertEqual(response.status_code, 201, response.data)

    def test_redrawing_into_another_section_fails_and_keeps_saved_geometry(self):
        zone = CemeterySection.objects.create(cemetery=self.cemetery, name='Editable area', geometry=rectangle(6, 6, 8, 8))
        response = self.client.patch(f'{self.url}{zone.pk}/', {'geometry': rectangle(4, 4, 7, 7)}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        zone.refresh_from_db()
        self.assertEqual(zone.geometry, rectangle(6, 6, 8, 8))
        changed = self.client.patch(f'{self.url}{zone.pk}/', {'geometry': rectangle(7, 7, 9, 9)}, format='json')
        self.assertEqual(changed.status_code, 200, changed.data)

    def test_metadata_edits_and_archiving_remain_possible_for_historical_overlap(self):
        zone = CemeterySection.objects.create(cemetery=self.cemetery, name='Historical overlap', geometry=rectangle(2, 2, 4, 4))
        for attrs in ({'description': 'Fixture note'}, {'is_active': False}):
            response = self.client.patch(f'{self.url}{zone.pk}/', attrs, format='json')
            self.assertEqual(response.status_code, 200, response.data)
        restored = self.client.patch(f'{self.url}{zone.pk}/', {'is_active': True}, format='json')
        self.assertEqual(restored.status_code, 400, restored.data)
        zone.refresh_from_db()
        self.assertFalse(zone.is_active)

    def test_switching_cemetery_rechecks_the_destination(self):
        other = Cemetery.objects.create(code='overlap-destination', name='Destination Fixture', boundary_geometry=BOUNDARY)
        zone = CemeterySection.objects.create(cemetery=other, name='Movable area', geometry=rectangle(2, 2, 4, 4))
        response = self.client.patch(f'{self.url}{zone.pk}/', {'cemetery': self.cemetery.pk}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        zone.refresh_from_db()
        self.assertEqual(zone.cemetery_id, other.pk)

    def test_original_old_and_new_map_sections_block_creation_before_import(self):
        for code in ('old', 'new'):
            with self.subTest(cemetery=code):
                original = legacy_sections(code)[0]
                cemetery, _ = Cemetery.objects.update_or_create(code=code, defaults={'name': 'Original Fixture', 'boundary_geometry': {'type': 'LineString', 'coordinates': [[120, 12], [123, 12], [123, 16], [120, 16], [120, 12]]}})
                response = self.client.post(self.url, self.payload(original['geometry'], cemetery=cemetery.pk), format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn(original['properties']['name'], str(response.data['geometry']))

    def test_legacy_upgrade_excludes_only_its_own_original_and_cannot_bypass_saved_owner(self):
        original = legacy_sections('new')[0]
        cemetery, _ = Cemetery.objects.update_or_create(code='new', defaults={'name': 'Upgrade Fixture', 'boundary_geometry': {'type': 'LineString', 'coordinates': [[120, 12], [123, 12], [123, 16], [120, 16], [120, 12]]}})
        payload = self.payload(original['geometry'], cemetery=cemetery.pk, legacy_source_name=original['properties']['name'])
        created = self.client.post(self.url, payload, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        blocked = self.client.post(self.url, {**payload, 'name': 'Another area', 'zone_code': 'ANOTHER'}, format='json')
        self.assertEqual(blocked.status_code, 400, blocked.data)
        self.assertIn('Proposed area', str(blocked.data['geometry']))

    def test_permanently_retired_original_footprint_can_be_reused(self):
        original = legacy_sections('old')[0]
        cemetery, _ = Cemetery.objects.update_or_create(code='old', defaults={'name': 'Retired Fixture', 'boundary_geometry': {'type': 'LineString', 'coordinates': [[120, 12], [123, 12], [123, 16], [120, 16], [120, 12]]}})
        RetiredCemeterySection.objects.create(cemetery=cemetery, name=original['properties']['name'])
        response = self.client.post(self.url, self.payload(original['geometry'], cemetery=cemetery.pk), format='json')
        self.assertEqual(response.status_code, 201, response.data)

    def test_save_rechecks_after_validation_to_catch_a_newly_created_conflict(self):
        serializer = CemeterySectionSerializer(data=self.payload(rectangle(6, 6, 8, 8)))
        self.assertTrue(serializer.is_valid(), serializer.errors)
        CemeterySection.objects.create(cemetery=self.cemetery, name='Just saved area', geometry=rectangle(7, 7, 9, 9))
        with self.assertRaises(ValidationError):
            CemeterySectionViewSet().perform_create(serializer)
        self.assertFalse(CemeterySection.objects.filter(name='Proposed area').exists())


class GeometryScenarioTests(SimpleTestCase):
    def test_invalid_polygon_input_does_not_contain_a_point(self):
        for geometry in (None, {'type': 'LineString'}, {'type': 'Polygon', 'coordinates': []},
                         {'type': 'Polygon', 'coordinates': [[[0, 0], [1, 0], [0, 0]]]}):
            with self.subTest(geometry=geometry):
                self.assertFalse(point_in_polygon([1, 1], geometry))

    def test_polygon_edges_and_holes_are_handled_without_mutating_geometry(self):
        geometry = {'type': 'Polygon', 'coordinates': [
            [[0, 0], [10, 0], [10, 10], [0, 10]],
            [[4, 4], [6, 4], [6, 6], [4, 6]], []]}
        before = deepcopy(geometry)
        for point, expected in (([1, 1], True), ([0, 5], True), ([-1, 5], False), ([5, 5], False)):
            with self.subTest(point=point):
                self.assertEqual(point_in_polygon(point, geometry), expected)
        self.assertEqual(geometry, before)

    def test_valid_section_inside_open_boundary_preserves_coordinates(self):
        geometry = {'type': 'Polygon', 'coordinates': [[[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]]}
        boundary = deepcopy(BOUNDARY)
        boundary['coordinates'].pop()
        before = deepcopy(boundary)
        self.assertEqual(validate_section_polygon(geometry, boundary), geometry)
        self.assertEqual(boundary, before)

    def test_invalid_section_geometry_is_rejected(self):
        cases = [
            ('wrong type', {'type': 'LineString', 'coordinates': [[1, 1], [2, 2]]}),
            ('missing coordinates', {'type': 'Polygon'}),
            ('too few points', {'type': 'Polygon', 'coordinates': [[[1, 1], [2, 1], [1, 1]]]}),
            ('malformed point', {'type': 'Polygon', 'coordinates': [[[1, 1], [], [2, 2], [1, 1]]]}),
            ('nonfinite point', {'type': 'Polygon', 'coordinates': [[[1, 1], [float('nan'), 1], [2, 2], [1, 1]]]}),
            ('boolean point', {'type': 'Polygon', 'coordinates': [[[1, 1], [True, 1], [2, 2], [1, 1]]]}),
            ('unclosed ring', {'type': 'Polygon', 'coordinates': [[[1, 1], [3, 1], [3, 3], [1, 3]]]}),
            ('two unique points', {'type': 'Polygon', 'coordinates': [[[1, 1], [2, 2], [1, 1], [1, 1]]]}),
            ('self intersection', {'type': 'Polygon', 'coordinates': [[[1, 1], [4, 4], [1, 4], [4, 1], [1, 1]]]}),
            ('outside boundary', {'type': 'Polygon', 'coordinates': [[[9, 9], [11, 9], [11, 11], [9, 9]]]}),
        ]
        for name, geometry in cases:
            with self.subTest(case=name), self.assertRaises(GeometryValidationError):
                validate_section_polygon(geometry, BOUNDARY)
        with self.assertRaises(GeometryValidationError):
            validate_section_polygon({'type': 'Polygon', 'coordinates': [[[1, 1], [3, 1], [3, 3], [1, 1]]]}, {})

    def test_valid_pathway_accepts_open_boundary_without_mutating_it(self):
        geometry = {'type': 'LineString', 'coordinates': [[1, 1], [5, 5], [9, 9]]}
        boundary = deepcopy(BOUNDARY)
        boundary['coordinates'].pop()
        before = deepcopy(boundary)
        self.assertEqual(validate_pathway_line(geometry, boundary), geometry)
        self.assertEqual(boundary, before)

    def test_invalid_pathway_geometry_is_rejected(self):
        cases = [
            None, {'type': 'Polygon'}, {'type': 'LineString'},
            {'type': 'LineString', 'coordinates': [[1, 1]]},
            {'type': 'LineString', 'coordinates': [[1, 1], []]},
            {'type': 'LineString', 'coordinates': [[1, 1], ['x', 2]]},
            {'type': 'LineString', 'coordinates': [[1, 1], [float('inf'), 2]]},
            {'type': 'LineString', 'coordinates': [[1, 1], [True, 2]]},
            {'type': 'LineString', 'coordinates': [[1, 1], [1, 1]]},
            {'type': 'LineString', 'coordinates': [[1, 1], [11, 2]]},
        ]
        for geometry in cases:
            with self.subTest(geometry=geometry), self.assertRaises(GeometryValidationError):
                validate_pathway_line(geometry, BOUNDARY)
        with self.assertRaises(GeometryValidationError):
            validate_pathway_line({'type': 'LineString', 'coordinates': [[1, 1], [2, 2]]}, {})

    def test_pathway_cannot_cut_across_outside_of_concave_boundary(self):
        boundary = {'type': 'LineString', 'coordinates': [
            [0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10], [0, 0]]}
        with self.assertRaises(GeometryValidationError):
            validate_pathway_line({'type': 'LineString', 'coordinates': [[2, 8], [8, 2]]}, boundary)


class PathwayAPIScenarioTests(APITestCase):
    def setUp(self):
        self.planner = get_user_model().objects.create_user('gis-demo-planner')
        self.citizen = get_user_model().objects.create_user('gis-demo-citizen')
        UserProfile.objects.create(user=self.planner, role='planning')
        UserProfile.objects.create(user=self.citizen, role='user')
        self.cemetery = Cemetery.objects.create(code='gis-demo', name='Fictitious Test Cemetery',
                                                boundary_geometry=deepcopy(BOUNDARY))
        self.geometry = {'type': 'LineString', 'coordinates': [[1, 1], [2, 2], [3, 2]]}
        self.payload = {'cemetery': self.cemetery.pk, 'name': 'Demo Walkway',
                        'pathway_type': 'walkway', 'width_meters': '2.00', 'geometry': self.geometry}
        self.client.force_authenticate(self.planner)
        self.url = '/api/cemetery-pathways/'

    def test_planner_can_save_pathway_and_public_map_reads_persisted_geometry(self):
        response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        record = CemeteryPathway.objects.get(pk=response.data['id'])
        self.assertEqual(record.geometry, self.geometry)
        self.client.force_authenticate(None)
        result = self.client.get(self.url, {'cemetery': self.cemetery.code, 'active': 'true'})
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['type'], 'FeatureCollection')
        self.assertEqual(len(result.data['features']), 1)
        self.assertEqual(result.data['features'][0]['geometry'], self.geometry)
        self.assertEqual(CemeteryPathway.objects.count(), 1)

    def test_invalid_pathway_returns_validation_error_without_saving(self):
        for points in ([[1, 1], [11, 2]], [[1, 1], [1, 1]]):
            with self.subTest(points=points):
                response = self.client.post(self.url,
                    {**self.payload, 'geometry': {'type': 'LineString', 'coordinates': points}}, format='json')
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn('geometry', response.data)
        self.assertFalse(CemeteryPathway.objects.exists())

    def test_citizen_and_anonymous_cannot_create_pathways(self):
        for actor, expected in ((self.citizen, 403), (None, 401)):
            with self.subTest(actor=actor):
                self.client.force_authenticate(actor)
                response = self.client.post(self.url, self.payload, format='json')
                self.assertEqual(response.status_code, expected, response.data)
        self.assertFalse(CemeteryPathway.objects.exists())

    def test_partial_update_keeps_geometry_and_failed_edit_preserves_record(self):
        response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        record = CemeteryPathway.objects.get(pk=response.data['id'])
        url = f'{self.url}{record.pk}/'
        changed = self.client.patch(url, {'description': 'Fixture update'}, format='json')
        self.assertEqual(changed.status_code, 200, changed.data)
        rejected = self.client.patch(url, {'geometry': {'type': 'LineString', 'coordinates': [[1, 1], [11, 2]]}}, format='json')
        self.assertEqual(rejected.status_code, 400, rejected.data)
        record.refresh_from_db()
        self.assertEqual(record.geometry, self.geometry)
        self.assertEqual(record.description, 'Fixture update')

    def test_map_filters_select_cemetery_and_active_status_without_writes(self):
        for name, active in (('Demo Active', True), ('Demo Archived', False)):
            CemeteryPathway.objects.create(cemetery=self.cemetery, name=name, is_active=active, geometry=self.geometry)
        other = Cemetery.objects.create(code='gis-demo-other', name='Other Fictitious Cemetery', boundary_geometry=BOUNDARY)
        CemeteryPathway.objects.create(cemetery=other, name='Other Walkway', geometry=self.geometry)
        for active, expected in (('true', 'Demo Active'), ('false', 'Demo Archived')):
            with self.subTest(active=active):
                response = self.client.get(self.url, {'cemetery': self.cemetery.pk, 'active': active})
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual([feature['properties']['name'] for feature in response.data['features']], [expected])
        self.assertEqual(CemeteryPathway.objects.count(), 3)

    def test_cemetery_without_boundary_cannot_receive_pathway(self):
        self.cemetery.boundary_geometry = {}
        self.cemetery.save(update_fields=['boundary_geometry'])
        response = self.client.post(self.url, self.payload, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(CemeteryPathway.objects.exists())
