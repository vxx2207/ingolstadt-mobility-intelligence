"""Conservative one-to-one matching of DELFI stations and line candidates."""
import hashlib
import json
import math
import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from statistics import median

from pyproj import Transformer
from shapely import Point, STRtree
from shapely.geometry import shape

DISTRICTS = {"09161", "09176", "09185", "09186"}
DHID = re.compile(r"^(de:(\d{5}):\d+)(?::.*)?$", re.IGNORECASE)
PROJECT = Transformer.from_crs(4326, 25832, always_xy=True)


def norm(value):
    normalized = unicodedata.normalize("NFKC", value or "").casefold()
    return " ".join(re.findall(r"[^\W_]+", normalized))


def line_code(row):
    return norm(row["route_short_name"] or row["route_long_name"])


def agency_key(row):
    return norm(row["agency_name"]) or row["agency_id"]


def mode(code):
    # DELFI type 100 includes line 614 in both archives. Resolve a rail counterpart separately.
    if not code or int(code) == 100:
        return "unknown"
    code = int(code)
    if code == 2 or 101 <= code <= 117:
        return "rail"
    if code in {3, 11} or 200 <= code <= 209 or 700 <= code <= 799 or code == 800:
        return "bus"
    return "other"


@dataclass(frozen=True)
class Stop:
    key: str
    name: str
    district: str
    ags: str | None
    municipality: str | None
    x: float | None
    y: float | None
    raw_ids: tuple


def coordinate(row):
    x, y = row["lon"], row["lat"]
    if x is None or y is None or not (-180 <= x <= 180 and -90 <= y <= 90):
        return None
    return PROJECT.transform(x, y)


def stop_families(rows, boundary_path):
    features = json.loads(boundary_path.read_text(encoding="utf-8-sig"))["features"]
    polygons = [shape(f["geometry"]) for f in features]
    tree = STRtree(polygons)
    groups = defaultdict(list)
    for row in rows:
        raw = row["stop_id"]
        parent = row["parent_station"]
        dhid = DHID.fullmatch(parent or "") or DHID.fullmatch(raw)
        key = dhid[1].lower() if dhid else parent or raw
        groups[key].append(row)
    stops = {}
    for key, group in sorted(groups.items()):
        direct = next((r for r in group if r["stop_id"] == key and str(r["location_type"]) == "1"), None)
        reference = direct or group[0]
        district = reference["kreis"]
        if district not in DISTRICTS:
            raise ValueError(f"{key}: stop outside regional archive schema")
        center = coordinate(direct) if direct else None
        if center is None:
            coords = [c for r in group if (c := coordinate(r)) is not None]
            center = tuple(map(median, zip(*coords, strict=True))) if coords else None
        ags = municipality = None
        if center is not None:
            lon, lat = PROJECT.transform(*center, direction="INVERSE")
            indices = list(tree.query(Point(lon, lat), predicate="covered_by"))
            if len(indices) == 1:
                geo = features[indices[0]]["properties"]
                ags, municipality = geo["ags"], geo["gemeinde"]
                district = geo["kreis"]
        stops[key] = Stop(key, reference["stop_name"] or "", district, ags, municipality,
                          *(center or (None, None)), tuple(sorted(r["stop_id"] for r in group)))
    return stops


def stop_distance(a, b):
    return math.hypot(a.x - b.x, a.y - b.y) if a.x is not None and b.x is not None else None


def unique_matches(candidates):
    incoming = defaultdict(list)
    for a, choices in candidates.items():
        for b in choices:
            incoming[b].append(a)
    return {a: choices[0] for a, choices in candidates.items()
            if len(choices) == 1 and len(incoming[choices[0]]) == 1}


def unmatched(left, right, matches, review):
    reverse = defaultdict(list)
    for a, ids in review.items():
        for b in ids:
            reverse[b].append(a)
    for a in sorted(left.keys() - matches.keys()):
        ids = sorted(review.get(a, []))
        yield a, None, "ambiguous" if ids else "only_old", ids
    for b in sorted(right.keys() - set(matches.values())):
        ids = sorted(reverse[b])
        yield None, b, "ambiguous" if ids else "only_new", ids


def stable_key(prefix, base):
    return f"{prefix}-{hashlib.sha256(base.encode()).hexdigest()[:20]}"


def stop_crosswalk(left, right):
    direct, review, candidates = {}, defaultdict(list), defaultdict(list)
    for key in left.keys() & right.keys():
        a, b = left[key], right[key]
        dist = stop_distance(a, b)
        if (dist is not None and dist <= 250) or (dist is None and norm(a.name) == norm(b.name)
                                                  and a.district == b.district):
            direct[key] = key
        else:
            review[key].append(key)
    names = defaultdict(list)
    for b, stop in right.items():
        if b not in direct and norm(stop.name):
            names[(stop.district, norm(stop.name))].append(b)
    for a, stop in left.items():
        if a in direct:
            continue
        for b in names[(stop.district, norm(stop.name))]:
            dist = stop_distance(stop, right[b])
            if dist is not None and dist <= 75:
                candidates[a].append(b)
            if dist is not None and dist <= 150 and b not in review[a]:
                review[a].append(b)
    # A close but differently named anchor is evidence for review, not automatic equivalence.
    near = [b for b in right.keys() - direct.keys() if right[b].x is not None]
    tree = STRtree([Point(right[b].x, right[b].y) for b in near])
    for a in left.keys() - direct.keys():
        p = left[a]
        if p.x is None:
            continue
        for idx in tree.query(Point(p.x, p.y), predicate="dwithin", distance=30):
            b = near[idx]
            if right[b].district == p.district and b not in review[a]:
                review[a].append(b)
    fallback = unique_matches(candidates)
    pairs = direct | fallback
    records = [(a, b, "same_anchor" if a in direct else "unique_name_distance", [])
               for a, b in sorted(pairs.items())]
    records.extend(unmatched(left, right, pairs, review))
    maps = [{}, {}]
    rows = []
    for a, b, status, options in records:
        key = stable_key("stop", a if a is not None else f"new:{b}")
        old, new = left.get(a), right.get(b)
        for side, stop in enumerate((old, new)):
            if stop:
                maps[side][stop.key] = key
        dist = stop_distance(old, new) if old and new else None
        rows.append(dict(stop_key=key, old_anchor=a, new_anchor=b, match_status=status,
                         old_name=old.name if old else None, new_name=new.name if new else None,
                         old_district=old.district if old else None, new_district=new.district if new else None,
                         old_ags=old.ags if old else None, new_ags=new.ags if new else None,
                         old_raw_ids=list(old.raw_ids) if old else [], new_raw_ids=list(new.raw_ids) if new else [],
                         distance_m=round(dist, 2) if dist is not None else None, candidates=options))
    return maps, rows


def route_overlap(a, b):
    old, new = set(a["stop_keys"] or []), set(b["stop_keys"] or [])
    return (len(old & new) / len(old | new), len(old & new)) if old | new else (0.0, 0)


def route_crosswalk(left_rows, right_rows):
    left = {r["route_id"]: r for r in left_rows}
    right = {r["route_id"]: r for r in right_rows}
    direct = {}
    for a in left.keys() & right.keys():
        old, new = left[a], right[a]
        sim, common = route_overlap(old, new)
        same_label = bool(line_code(old)) and line_code(old) == line_code(new)
        if agency_key(old) == agency_key(new) and (
            (same_label and sim >= 0.35 and common >= 1) or (sim >= 0.8 and common >= 3)
        ):
            direct[a] = a
    candidates, review = defaultdict(list), defaultdict(list)
    for a in sorted(left.keys() - direct.keys()):
        for b in sorted(right.keys() - direct.keys()):
            old, new = left[a], right[b]
            sim, common = route_overlap(old, new)
            same_agency = agency_key(old) == agency_key(new)
            same_label = bool(line_code(old)) and line_code(old) == line_code(new)
            # Raw ID reuse, same public label with some corridor evidence, or very similar
            # corridor with changed label/operator must not become an unqualified removal.
            if a == b or (same_label and same_agency) or (sim >= 0.8 and common >= 3):
                review[a].append(b)
            if same_agency and same_label and sim >= 0.55 and (common >= 2 or sim == 1.0):
                candidates[a].append(b)
    fallback = unique_matches(candidates)
    pairs = direct | fallback
    records = [(a, b, "id_and_corridor" if a in direct else "unique_label_and_corridor", [])
               for a, b in sorted(pairs.items())]
    records.extend(unmatched(left, right, pairs, review))
    maps = [{}, {}]
    rows = []
    for a, b, status, options in records:
        key = stable_key("route", a if a is not None else f"new:{b}")
        old, new = left.get(a), right.get(b)
        modes = {mode(r["route_type"]) for r in (old, new) if r} - {"unknown"}
        common_mode = next(iter(modes)) if len(modes) == 1 else "unknown"
        def display(row):
            return (row["route_short_name"] or row["route_long_name"] or row["route_id"]) if row else None
        for side, route in enumerate((old, new)):
            if route:
                maps[side][route["route_id"]] = (key, common_mode)
        rows.append(dict(route_key=key, old_route_id=a, new_route_id=b, match_status=status,
                         old_line=display(old), new_line=display(new),
                         old_agency=old["agency_name"] if old else None, new_agency=new["agency_name"] if new else None,
                         old_type=old["route_type"] if old else None, new_type=new["route_type"] if new else None,
                         comparable_mode=common_mode,
                         mode_from_counterpart=bool(old and new and len(modes) == 1
                                                    and "unknown" in {mode(old["route_type"]), mode(new["route_type"])}),
                         corridor_overlap=round(route_overlap(old, new)[0], 4) if old and new else None,
                         candidates=options))
    return maps, rows
