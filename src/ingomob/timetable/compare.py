"""Compare dates or editions of the archived DELFI timetable (only reads local data).

Taken over from the Codex pilot (Ingobility-2.5-Timetable-Pilot/timetable.py) without changes to the
calculation; the pilot CLI is replaced by ``ingomob tt-export`` (see export.py). Headway states use
ASCII keys (densification/thinning).
"""
import csv
import json
import os
from collections import Counter
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path
from statistics import mean
from tempfile import TemporaryDirectory

for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ[name] = "1"

import numpy as np  # noqa: E402 - BLAS threads are limited before numpy loads
import pandas as pd  # noqa: E402 - BLAS threads are limited before numpy loads
from scipy.spatial import cKDTree  # noqa: E402 - BLAS threads are limited before numpy loads

from .archive import Archive, sha256  # noqa: E402 - BLAS threads are limited before numpy loads
from .matching import (  # noqa: E402 - BLAS threads are limited before numpy loads
    route_crosswalk,
    stop_crosswalk,
    stop_families,
)

WORKDAY_TYPES = ("werktag", "samstag", "sonntag")
REGIONAL_SHIFT = (25, .20)
OPERATOR_SHIFT = (20, .50)
LARGE_OPERATOR_SHIFT = (500, .15)


def day_type(day):
    return WORKDAY_TYPES[max(0, day.weekday() - 4)]


def paired_days(before, after, n):
    if not 1 <= n <= 14:
        raise ValueError("Compare between 1 and 14 days per archive")
    if before.weekday() != after.weekday():
        raise ValueError("Compare the same weekday on both sides")
    return [(before + timedelta(days=i), after + timedelta(days=i)) for i in range(n)]


def identity_evidence(meta, kind):
    if meta["match_status"] == "ambiguous":
        return "identity_unresolved"
    if kind == "route" and meta.get("mode_from_counterpart"):
        return "aligned_mode_from_counterpart"
    return "usable"


def abrupt(a, b, minimum, loss):
    scale = max(a, b)
    return scale >= minimum and (scale - min(a, b)) / scale >= loss


def quality(old, new, archive_old, archive_new, pickup):
    a, b = old["facts"], new["facts"]
    reasons = []
    if abrupt(a["scheduled_trips"], b["scheduled_trips"], *REGIONAL_SHIFT):
        reasons.append("regional_schedule_discontinuity")
    for side, stats, archive in (("old", a, archive_old), ("new", b, archive_new)):
        if not stats["scheduled_trips"]:
            reasons.append(f"{side}_empty_day")
        # A rebuilt count can exceed the old archive if a calendar-active trip lacks regional times.
        if stats["scheduled_trips"] != stats["archive_scheduled_trips"]:
            reasons.append(f"{side}_calendar_archive_mismatch")
        if stats["regional_stop_events"] and stats["untimed_events"] / stats["regional_stop_events"] >= .02:
            reasons.append(f"{side}_untimed_regional_events")
        if stats["invalid_pickup_events"]:
            reasons.append(f"{side}_invalid_pickup_events")
        for issue in ("regional_stop_refs_missing", "frequency_templates", "trips_without_events"):
            if archive.integrity.get(issue):
                reasons.append(f"{side}_{issue}")
    earlier = {r["agency_name"]: r["trips"] for r in old["agencies"]}
    later = {r["agency_name"]: r["trips"] for r in new["agencies"]}
    agency_flags = []
    for name in sorted(earlier.keys() | later.keys()):
        prev, cur = earlier.get(name, 0), later.get(name, 0)
        if abrupt(prev, cur, *OPERATOR_SHIFT):
            issue = "operator_schedule_discontinuity"
        elif abs(prev-cur) >= 100 and abrupt(prev, cur, *LARGE_OPERATOR_SHIFT):
            issue = "large_operator_volume_shift"
        else:
            continue
        agency_flags.append(dict(agency=name, old_trips=prev, new_trips=cur, issue=issue))
    return dict(flags=reasons, agency_flags=agency_flags,
                scope_status="review_possible_data_gap" if reasons or agency_flags else "comparable_within_feed",
                boarding_policy=pickup, old_stats=a, new_stats=b)


class Population:
    def __init__(self, path):
        self.hash = sha256(path)
        grid = pd.read_csv(path, dtype={k: "string" for k in ("kreis", "ags", "gitter_id", "gemeinde")})
        if (grid.empty or grid.gitter_id.duplicated().any()
                or grid[["kreis", "ags", "gemeinde", "x", "y", "einwohner"]].isna().any().any()
                or (grid.einwohner < 0).any()):
            raise ValueError("Invalid population grid")
        self.points = grid[["x", "y"]].to_numpy(dtype=float)
        self.weights = grid.einwohner.to_numpy(dtype=np.int64)
        city = grid.kreis.eq("09161").to_numpy(dtype=bool)
        self.bus_radius = np.where(city, 300, 500)
        self.rail_radius = np.where(city, 600, 800)
        self.groups = {("vgi", None, None, None): np.arange(len(grid))}
        for district, subset in grid.groupby("kreis", sort=True):
            self.groups[("district", district, None, None)] = subset.index.to_numpy()
        for keys, subset in grid.groupby(["kreis", "ags", "gemeinde"], sort=True):
            self.groups[("municipality", *keys)] = subset.index.to_numpy()

    def within(self, points, radii):
        if not points:
            return np.zeros(len(self.points), dtype=bool)
        return cKDTree(points).query(self.points, workers=1)[0] <= radii

    def access(self, rows, places, minimum):
        available, rail = [], []
        for row in rows:
            p = places[row["stop_key"]]
            if p.x is None:
                continue
            if row["departures"] >= minimum:
                available.append((p.x, p.y))
            if row["rail_departures"] >= minimum:
                rail.append((p.x, p.y))
        return self.within(available, self.bus_radius) | self.within(rail, self.rail_radius)

    def change(self, before, after, before_places, after_places, minimum):
        old = self.access(before, before_places, minimum)
        new = self.access(after, after_places, minimum)
        for (level, district, ags, name), idx in self.groups.items():
            weights = self.weights[idx]
            total = int(weights.sum())
            n_old, n_new = int(weights[old[idx]].sum()), int(weights[new[idx]].sum())
            yield dict(geo_level=level, district=district, ags=ags, municipality=name,
                       min_departures=minimum, residents=total, old_covered=n_old, new_covered=n_new,
                       newly_covered=int(weights[~old[idx] & new[idx]].sum()),
                       no_longer_covered=int(weights[old[idx] & ~new[idx]].sum()),
                       delta_covered=n_new - n_old,
                       old_pct=round(100*n_old/total, 4) if total else None,
                       new_pct=round(100*n_new/total, 4) if total else None,
                       delta_pp=round(100*(n_new-n_old)/total, 4) if total else None)


def difference(a, b):
    return b - a if a is not None and b is not None else None


def supply_state(old, new, qualification):
    if qualification == "identity_unresolved":
        return "identity_unresolved"
    if qualification == "review_possible_data_gap":
        return "review_possible_data_gap"
    if old == 0 and new > 0:
        return "entered_service_in_feed"
    if new == 0 and old > 0:
        return "left_service_in_feed"
    if new != old:
        return "more_departures" if new > old else "fewer_departures"
    return "same_departure_count"


def availability_metrics(a, b, metrics):
    # Counts in an absent profile are zero. Operating-time endpoints stay unknown.
    result = {}
    for metric in metrics:
        old, new = a.get(metric, 0), b.get(metric, 0)
        result.update({f"old_{metric}": old, f"new_{metric}": new, f"delta_{metric}": new-old})
    for metric in ("first_sec", "last_sec"):
        old, new = a.get(metric), b.get(metric)
        result.update({f"old_{metric}": old, f"new_{metric}": new, f"delta_{metric}": difference(old, new)})
    prev, current = [difference(row.get("first_sec"), row.get("last_sec")) for row in (a, b)]
    result.update(old_span_s=prev, new_span_s=current, delta_span_s=difference(prev, current))
    return result


def align(rows1, rows2, *keys):
    def key(row):
        return tuple(row[k] for k in keys)
    old, new = ({key(x): x for x in rows} for rows in (rows1, rows2))
    for k in sorted(old.keys() | new.keys(), key=lambda values: tuple(x or "" for x in values)):
        yield dict(zip(keys, k, strict=True)), old.get(k, {}), new.get(k, {})


def compare_profiles(old, new, metadata, kind, day_quality):
    table, key = f"{kind}s", f"{kind}_key"
    selected = ("trips", "departures") if kind == "route" else ("departures", "lines")
    fields = ("old_line", "new_line", "old_agency", "new_agency", "comparable_mode") if kind == "route" else (
        "old_name", "new_name", "old_ags", "new_ags", "old_district", "new_district",
    )
    suspicious_agencies = {r["agency"] for r in day_quality["agency_flags"]}
    for keys, a, b in align(old[table], new[table], key):
        m = metadata[keys[key]]
        values = availability_metrics(a, b, selected)
        if all(values[f"delta_{f}"] in (0, None) for f in (*selected, "first_sec", "last_sec")):
            continue
        issue = identity_evidence(m, kind)
        affected = (bool(day_quality["flags"]) or
                    (kind == "route" and bool({m["old_agency"], m["new_agency"]} & suspicious_agencies)) or
                    (kind == "stop" and bool(suspicious_agencies)))
        if affected and issue != "identity_unresolved":
            issue = "review_possible_data_gap"
        yield {**keys, **{f: m[f] for f in fields}, "match_status": m["match_status"],
               "quality": issue, "status": supply_state(values["old_departures"],
                                                        values["new_departures"], issue),
               **values}


def compare_headways(old, new, metadata, day_quality):
    suspicious_agencies = {r["agency"] for r in day_quality["agency_flags"]}
    for keys, a, b in align(old["headways"], new["headways"], "route_key", "pattern_key", "anchor_stop"):
        if not a or not b:
            continue  # no comparable directional pattern and sample size
        prev, cur = a["median_gap_s"], b["median_gap_s"]
        if prev == cur:
            continue
        delta = cur - prev
        route = metadata[keys["route_key"]]
        unsafe = day_quality["flags"] or {route["old_agency"], route["new_agency"]} & suspicious_agencies
        material = abs(delta) >= 120 and abs(delta) / prev >= .15
        if route["match_status"] == "ambiguous":
            status = "identity_unresolved"
        elif unsafe:
            status = "review_possible_data_gap"
        elif material:
            status = "densification" if delta < 0 else "thinning"
        else:
            status = "minor_change"
        yield dict(**keys, line=route["new_line"] or route["old_line"], agency=route["new_agency"],
                   route_pattern=a["route_pattern"], old_times=a["n_times"], new_times=b["n_times"],
                   old_median_gap_s=prev, new_median_gap_s=cur, delta_gap_s=delta, status=status)


def serialize(v):
    if isinstance(v, date):
        return v.isoformat()
    raise TypeError(type(v).__name__)


def write_json(path, content):
    path.write_text(json.dumps(content, ensure_ascii=False, indent=2, allow_nan=False, default=serialize)+"\n",
                    encoding="utf-8")


def write_csv(path, rows, empty_fields):
    keys = list(rows[0]) if rows else empty_fields
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=keys)
        writer.writeheader()
        writer.writerows({k: json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v
                           for k, v in row.items()} for row in rows)


def group_report(rows):
    result = []
    for category in WORKDAY_TYPES:
        cohort = [r for r in rows if r["day_type"] == category]
        if cohort:
            result.append(dict(day_type=category, compared_days=len(cohort),
                               flagged_days=sum(r["quality"] != "comparable_within_feed" for r in cohort),
                               **{f"mean_{key}": round(mean(r[key] for r in cohort), 3) for key in
                                  ("old_trips", "new_trips", "delta_trips", "old_departures", "new_departures",
                                   "delta_departures", "old_lines", "new_lines", "old_stops", "new_stops")}))
    return result


def metadata(archive):
    fields = ("static_version", "source", "license", "archive_name", "archive_sha256", "published_at",
              "downloaded_at", "archived_at", "feed_info", "planned_window", "counts", "file_sha256")
    return {**{k: archive.meta.get(k) for k in fields},
            "native_pickup_available": "pickup_type" in archive.fields, "integrity": archive.integrity}


def window_changes(presence, tables, pairs, routes, stops):
    flags = {kind: {r[f"{kind}_key"] for r in tables[f"{kind}s"]
                    if r["quality"] == "review_possible_data_gap"} for kind in ("route", "stop")}
    for kind, records in (("route", routes), ("stop", stops)):
        label = "line" if kind == "route" else "name"
        old, new = presence[kind]
        for key in sorted(old.keys() | new.keys()):
            a, b = old[key], new[key]
            if bool(a) == bool(b):
                continue
            data = records[key]
            review = identity_evidence(data, kind)
            if key in flags[kind] and review != "identity_unresolved":
                review = "review_possible_data_gap"
            yield dict(entity_type=kind, entity_key=key, old_label=data[f"old_{label}"],
                       new_label=data[f"new_{label}"], match_status=data["match_status"],
                       old_window_start=pairs[0][0], new_window_start=pairs[0][1],
                       window_days=len(pairs), old_service_days=a, new_service_days=b,
                       observed_change="only_new_window" if b else "only_old_window",
                       quality=review, status=supply_state(a, b, review))


def compare(archives, pairs, census, boundaries, minimum):
    left, right = archives
    families = [stop_families(item.stop_metadata(), boundaries) for item in archives]
    stop_maps, stop_matches = stop_crosswalk(*families)
    stable_places = [{keys[p.key]: replace(p, key=keys[p.key]) for p in family.values()}
                     for keys, family in zip(stop_maps, families, strict=True)]
    raw_keys = [{raw: keys[p.key] for p in family.values() for raw in p.raw_ids}
                for keys, family in zip(stop_maps, families, strict=True)]
    route_maps, route_matches = route_crosswalk(*(a.route_metadata(z) for a, z in zip(archives, raw_keys, strict=True)))
    routes = {r["route_key"]: r for r in route_matches}
    stops = {m["stop_key"]: m for m in stop_matches}
    pickup = ("regular_pickup" if all("pickup_type" in item.fields for item in archives)
              else "nonterminal_departure_proxy")
    for i, archive in enumerate(archives):
        archive.prepare([p[i] for p in pairs], route_maps[i], stable_places[i], pickup)
    population = Population(census)
    tables = {"days": [], "routes": [], "stops": [], "headways": [], "geography": [], "coverage": [],
              "quality": [], "agency_quality": [], "agency_counts": [],
              "route_crosswalk": route_matches, "stop_crosswalk": stop_matches}
    presence = {kind: (Counter(), Counter()) for kind in ("route", "stop")}
    for earlier, later in pairs:
        a, b = left.day(earlier), right.day(later)
        context = dict(old_date=earlier.isoformat(), new_date=later.isoformat(), day_type=day_type(earlier))
        q = quality(a, b, left, right, pickup)
        for row in q["agency_flags"]:
            tables["agency_quality"].append({**context, **row})
        agency_flags = {r["agency"] for r in q["agency_flags"]}
        for keys, prev, cur in align(a["agencies"], b["agencies"], "agency_name"):
            old_count, new_count = prev.get("trips", 0), cur.get("trips", 0)
            tables["agency_counts"].append(dict(**context, **keys, old_trips=old_count, new_trips=new_count,
                                                delta_trips=new_count-old_count,
                                                operator_flag=keys["agency_name"] in agency_flags))
        tables["quality"].append({**context, **q})
        qstate = q["scope_status"]
        for level, prev, cur in align(a["geo"], b["geo"], "geo_level", "district", "ags", "municipality"):
            profile = availability_metrics(prev, cur, ("trips", "departures", "lines", "stops"))
            row = {**context, **level, "quality": qstate, **profile}
            tables["geography"].append(row)
            if level["geo_level"] == "vgi":
                tables["days"].append({**row, "old_scheduled_trips": a["facts"]["scheduled_trips"],
                                       "new_scheduled_trips": b["facts"]["scheduled_trips"]})
        for limit in sorted({1, minimum}):
            for record in population.change(a["stops"], b["stops"], *stable_places, limit):
                tables["coverage"].append({**context, "quality": qstate, **record})
        for kind in ("route", "stop"):
            reference = routes if kind == "route" else stops
            for counts, day in zip(presence[kind], (a, b), strict=True):
                counts.update(row[f"{kind}_key"] for row in day[f"{kind}s"])
            tables[f"{kind}s"].extend({**context, **row}
                                      for row in compare_profiles(a, b, reference, kind, q))
        tables["headways"].extend({**context, **row} for row in compare_headways(a, b, routes, q))
    tables["window_changes"] = list(window_changes(presence, tables, pairs, routes, stops))
    # stop families with coordinates (EPSG:25832) per side, used by the dashboard export for the map
    tables["_places"] = stable_places
    report = dict(schema_version="1.0.0", timezone="Europe/Berlin",
                  analysis_type="edition_revision_on_same_service_dates" if all(a == b for a, b in pairs)
                  else "planned_service_change_on_aligned_weekdays",
                  evidence="archived_gtfs_schedule", verification="scheduled_feed_only",
                  old=metadata(left), new=metadata(right), pickup_policy=pickup,
                  census={"sha256": population.hash, "reference_date": "2022-05-15",
                          "people": int(population.weights.sum()), "cells": len(population.points),
                          "boundaries_sha256": sha256(boundaries), "crs": "EPSG:25832"},
                  definition=dict(headway_seconds_threshold=120, headway_relative_threshold=.15,
                                  headway_window_s=[21600, 75600], min_headway_departures=3,
                                  regional_trip_flag=REGIONAL_SHIFT, operator_trip_flag=OPERATOR_SHIFT,
                                  large_operator_trip_flag=[*LARGE_OPERATOR_SHIFT, 100],
                                  bus_radii_m=[300,500], rail_radii_m=[600,800], service_depth=[1, minimum]),
                  days=tables["days"], by_day_type=group_report(tables["days"]),
                  vgi_coverage=[r for r in tables["coverage"] if r["geo_level"] == "vgi"],
                  quality=tables["quality"],
                  change_status={t: dict(Counter(r["status"] for r in tables[t]))
                                 for t in ("routes", "stops", "headways", "window_changes")},
                  match_status={t: dict(Counter(r["match_status"] for r in tables[t]))
                                for t in ("route_crosswalk", "stop_crosswalk")},
                  rows={t: len(rows) for t, rows in tables.items() if not t.startswith("_")},
                  files={t: f"{t}.csv" for t in tables if not t.startswith("_")},
                  json_files={t: f"{t}.json" for t in ("report", "route_changes", "headway_changes", "window_changes")})
    return report, tables


def execute(old, new, pairs, census, boundaries, minimum):
    """Compare two archives for the given (old_date, new_date) pairs; temporary DuckDB files in a temp dir."""
    with TemporaryDirectory(prefix="ingomob-tt-") as work:
        first = Archive(old, Path(work) / "old")
        try:
            second = Archive(new, Path(work) / "new")
            try:
                return compare((first, second), pairs, census, boundaries, minimum)
            finally:
                second.close()
        finally:
            first.close()
