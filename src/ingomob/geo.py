"""Minimal, dependency-free area assignment.

Replaces the earlier "nearest district centroid" rule, which put every point -
including stops and charging stations in Gaimersheim, Manching or Eichstaett -
into some Ingolstadt district. Now a point gets an area only if it lies *inside*
that area's polygon; everything else is explicitly unassigned.

Polygons come from a GeoJSON FeatureCollection (WGS84 lon/lat), e.g. official
district boundaries supplied via ``INGOMOB_DISTRICTS_GEOJSON``. No file, no
assignment - the code never invents boundaries.
"""
from __future__ import annotations

import json
from pathlib import Path

UNASSIGNED = "nicht zugeordnet"


def _ring_contains(ring, lon: float, lat: float) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat):
            x_cross = (xj - xi) * (lat - yi) / (yj - yi) + xi
            if lon < x_cross:
                inside = not inside
        j = i
    return inside


def polygon_contains(geometry: dict, lon: float, lat: float) -> bool:
    """Point-in-polygon for GeoJSON Polygon / MultiPolygon (holes respected)."""
    gtype = geometry.get("type")
    polys = ([geometry["coordinates"]] if gtype == "Polygon"
             else geometry.get("coordinates", []) if gtype == "MultiPolygon" else [])
    for poly in polys:
        if poly and _ring_contains(poly[0], lon, lat) and \
                not any(_ring_contains(h, lon, lat) for h in poly[1:]):
            return True
    return False


def load_areas(path: str | Path, name_property: str = "name") -> list[tuple[str, dict]]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    out = []
    for f in data.get("features", []):
        name = (f.get("properties") or {}).get(name_property)
        if name and f.get("geometry"):
            out.append((str(name), f["geometry"]))
    return out


def assign_area(lat: float, lon: float, areas: list[tuple[str, dict]],
                default: str = UNASSIGNED) -> str:
    for name, geom in areas:
        if polygon_contains(geom, lon, lat):
            return name
    return default
