"""Positive-area section conflicts; a shared edge or corner is allowed.

Scan horizontal bands separated by vertices and edge intersections. Within a
band, polygon interiors are paired scan-line intervals whose ordering cannot
change. This also detects containment, identical rings and collinear overlaps
without a native GIS dependency. GeoJSON rings use longitude, latitude.
"""
import json
import math
from functools import lru_cache
from pathlib import Path

EPSILON = 1e-12


def _rings(geometry):
    if not isinstance(geometry, dict) or geometry.get('type') != 'Polygon':
        return []
    result = []
    for ring in geometry.get('coordinates') or []:
        if not isinstance(ring, list) or len(ring) < 3:
            return []
        if any(not isinstance(p, (list, tuple)) or len(p) < 2 or
               any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in p[:2]) for p in ring):
            return []
        points = [p[:2] for p in ring]
        result.append(points if points[0] == points[-1] else [*points, points[0]])
    return result


def _intervals(rings, y):
    crossings = []
    for ring in rings:
        for a, b in zip(ring, ring[1:]):
            if (a[1] > y) != (b[1] > y):
                crossings.append(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
    crossings.sort()
    return list(zip(crossings[::2], crossings[1::2]))


def polygons_overlap(first, second):
    left, right = _rings(first), _rings(second)
    if not left or not right:
        return False
    ys = {p[1] for ring in [*left, *right] for p in ring}
    left_edges = [(a, b) for ring in left for a, b in zip(ring, ring[1:])]
    right_edges = [(a, b) for ring in right for a, b in zip(ring, ring[1:])]
    for a, b in left_edges:
        rx, ry = b[0] - a[0], b[1] - a[1]
        for c, d in right_edges:
            sx, sy = d[0] - c[0], d[1] - c[1]
            denominator = rx * sy - ry * sx
            if denominator == 0:
                continue
            qx, qy = c[0] - a[0], c[1] - a[1]
            t = (qx * sy - qy * sx) / denominator
            u = (qx * ry - qy * rx) / denominator
            if 0 <= t <= 1 and 0 <= u <= 1:
                ys.add(a[1] + t * ry)
    levels = sorted(ys)
    for low, high in zip(levels, levels[1:]):
        if high - low <= EPSILON:
            continue
        y = (low + high) / 2
        for a, b in _intervals(left, y):
            for c, d in _intervals(right, y):
                if min(b, d) - max(a, c) > EPSILON:
                    return True
    return False


@lru_cache(maxsize=2)
def legacy_sections(cemetery_code):
    if cemetery_code not in ('old', 'new'):
        return ()
    path = Path(__file__).resolve().parents[2] / 'data' / f'{cemetery_code}_map_sections.json'
    return tuple(json.loads(path.read_text(encoding='utf-8')))


def find_section_overlap(geometry, cemetery, instance=None, name='', legacy_source_name=''):
    from api.models import CemeterySection, RetiredCemeterySection
    from api.shared.inventory_visibility import normalized_section

    saved = list(CemeterySection.objects.filter(cemetery=cemetery).order_by('pk'))
    managed = {normalized_section(value) for section in saved
               for value in (section.name, section.legacy_source_name) if value}
    managed.update(normalized_section(value) for value in RetiredCemeterySection.objects.filter(
        cemetery=cemetery).values_list('name', flat=True))
    for section in saved:
        if instance and section.pk == instance.pk:
            continue
        if polygons_overlap(geometry, section.geometry):
            return section.name, not section.is_active
    # Original mapped sections count even before they are upgraded to saved
    # zones. Saved/retired names are authoritative over the shipped catalogue.
    own_names = {normalized_section(value) for value in (name, legacy_source_name) if value}
    for feature in legacy_sections(cemetery.code):
        original_name = feature['properties']['name']
        key = normalized_section(original_name)
        if key in managed or key in own_names:
            continue
        if polygons_overlap(geometry, feature['geometry']):
            return original_name, False
    return None


def validate_section_overlap(geometry, cemetery, instance=None, name='', legacy_source_name=''):
    from api.offices.cpdo.gis_validation import GeometryValidationError
    conflict = find_section_overlap(geometry, cemetery, instance, name, legacy_source_name)
    if conflict:
        owner, archived = conflict
        state = ' (archived)' if archived else ''
        raise GeometryValidationError(
            f'This boundary overlaps "{owner}"{state} in the selected cemetery. '
            'Move or redraw it in an unused area. Sections may share an edge but cannot occupy the same area.'
        )
