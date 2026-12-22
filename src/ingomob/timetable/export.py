"""Run the standard timetable comparisons and write the dashboard export ``dashboard/tt/``.

Three comparisons on the archived regional DELFI editions (``<INGOMOB_RT_HOME>/.local/schedules``):

* ``cutover_latest``   - newest edition on both sides: week before vs. week from the timetable change
                         (planned change of service within one delivery, aligned weekdays).
* ``revision``         - previous vs. newest edition for the *same* service days around the change
                         (change of the data delivery, not of the service).
* ``cutover_previous`` - previous edition on both sides, same weeks as ``cutover_latest``.

Everything is scheduled data (``verification = scheduled_feed_only``): no statement on operated
service. Quality states of the pilot are kept: ``review_possible_data_gap`` (possible delivery gap)
and ``identity_unresolved`` (uncertain line/stop identity) never count as confirmed changes.
"""
from __future__ import annotations

import csv
import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path

from ..config import PROJECT_ROOT
from .compare import execute, paired_days
from .matching import PROJECT

TT_FORMAT = "ingobility-tt"
TT_VERSION = "1.0.0"
CHANGE_DATE = date(2026, 12, 13)          # timetable change December 2026
DEPTH = 12                                # pilot indicator: >= 12 departures at one stop family per day
REP_WEEKDAY = {"werktag": 0, "samstag": 5, "sonntag": 6}   # representative pair per day type (Mon, Sat, Sun)
LICENCE = {
    "export": "CC BY 4.0",
    "attribution": ["DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), CC BY",
                    "Zensus 2022, Statistische Ämter des Bundes und der Länder, dl-de/by-2-0",
                    "Verwaltungsgrenzen VG250 © BKG, dl-de/by-2-0"],
    "changes": "Regional auf das VGI-Gebiet gefiltert, Ausgaben und Betriebstage verglichen, aggregiert.",
}


def archives_dir() -> Path:
    home = Path(os.environ.get("INGOMOB_RT_HOME") or (PROJECT_ROOT.parent / "Ingobility-2.3-Realtime-Audit"))
    return Path(os.environ.get("INGOMOB_TT_ARCHIVES") or (home / ".local" / "schedules"))


def find_archives(root: Path) -> list[Path]:
    """Regional DELFI editions (``delfi-YYYYMMDD``), oldest first."""
    return sorted(p for p in root.glob("delfi-*") if (p / "archive.json").exists())


def plan_runs(editions: list[Path], change: date = CHANGE_DATE) -> list[dict]:
    before, after = change - timedelta(days=7), change
    runs = []
    if editions:
        runs.append(dict(id="cutover_latest", kind="planned_change", old=editions[-1], new=editions[-1],
                         pairs=paired_days(before, after, 7)))
    if len(editions) >= 2:
        runs.append(dict(id="revision", kind="delivery_revision", old=editions[-2], new=editions[-1],
                         pairs=paired_days(before, before, 14)))
        runs.append(dict(id="cutover_previous", kind="planned_change", old=editions[-2], new=editions[-2],
                         pairs=paired_days(before, after, 7)))
    return runs


# ------------------------------------------------------------------ classification
def klass(kind: str, quality: str | None) -> str:
    """Strict separation for the UI: planned change in the schedule, change of the delivery,
    possible delivery gap (review), uncertain identity. Operated service is never derivable."""
    if quality == "identity_unresolved":
        return "identity"
    if quality == "review_possible_data_gap":
        return "review"
    return "delivery" if kind == "delivery_revision" else "planned"


def _num(v):
    if isinstance(v, float):
        return None if v != v else round(v, 4)
    return v


def _table(rows: list[dict]) -> dict:
    """Column-oriented table for the browser: {"cols": [...], "rows": [[...], ...]} (smaller JSON)."""
    cols = list(rows[0]) if rows else []
    return {"cols": cols, "rows": [[r.get(c) for c in cols] for r in rows]}


def _lonlat(place):
    if place is None or place.x is None:
        return None, None
    lon, lat = PROJECT.transform(place.x, place.y, direction="INVERSE")
    return round(lat, 5), round(lon, 5)


def _rep_pairs(pairs, kind):
    """One representative date pair per day type. For edition revisions the days from the change on."""
    out = {}
    for dt, wd in REP_WEEKDAY.items():
        cands = [p for p in pairs if p[0].weekday() == wd]
        if kind == "delivery_revision":
            later = [p for p in cands if p[0] >= CHANGE_DATE]
            cands = later or cands
        if cands:
            out[dt] = cands[0]
    return out


def summarize(run: dict, report: dict, tables: dict) -> dict:
    kind = run["kind"]
    rep = _rep_pairs(run["pairs"], kind)
    places_old, places_new = tables.get("_places") or ({}, {})
    used_stops: set = set()

    def on(rows, pair):
        o, n = pair[0].isoformat(), pair[1].isoformat()
        return [r for r in rows if r.get("old_date") == o and r.get("new_date") == n]

    by_dt = {}
    for dt, pair in rep.items():
        q = next((x for x in tables["quality"] if x["old_date"] == pair[0].isoformat() and x["new_date"] == pair[1].isoformat()), {})
        lines = [{"key": r["route_key"], "line": r["new_line"] or r["old_line"], "old_line": r["old_line"], "new_line": r["new_line"],
                  "agency": r["new_agency"] or r["old_agency"], "mode": r["comparable_mode"], "match": r["match_status"],
                  "status": r["status"], "class": klass(kind, r["quality"]),
                  **{f"{s}_{m}": _num(r[f"{s}_{m}"]) for m in ("trips", "departures", "first_sec", "last_sec", "span_s")
                     for s in ("old", "new")}}
                 for r in on(tables["routes"], pair)]
        stops = []
        for r in on(tables["stops"], pair):
            used_stops.add(r["stop_key"])
            stops.append([r["stop_key"], r["old_departures"], r["new_departures"], r["old_lines"], r["new_lines"],
                          r["status"], klass(kind, r["quality"])])
        heads = [{"key": r["route_key"], "line": r["line"], "agency": r["agency"], "anchor": r["anchor_stop"],
                  "old_gap_s": _num(r["old_median_gap_s"]), "new_gap_s": _num(r["new_median_gap_s"]), "delta_s": _num(r["delta_gap_s"]),
                  "old_n": r["old_times"], "new_n": r["new_times"], "status": r["status"],
                  "class": "review" if r["status"] == "review_possible_data_gap" else
                           "identity" if r["status"] == "identity_unresolved" else klass(kind, None)}
                 for r in on(tables["headways"], pair)]
        geo = [{"level": r["geo_level"], "district": r["district"], "ags": r["ags"], "name": r["municipality"],
                **{f"{s}_{m}": _num(r.get(f"{s}_{m}")) for m in ("trips", "departures", "lines", "stops")
                   for s in ("old", "new")}}
               for r in on(tables["geography"], pair)]
        cov = [{"level": r["geo_level"], "district": r["district"], "ags": r["ags"], "name": r["municipality"],
                "min": r["min_departures"], "residents": r["residents"], "old_pct": _num(r["old_pct"]), "new_pct": _num(r["new_pct"]),
                "newly": r["newly_covered"], "no_longer": r["no_longer_covered"]}
               for r in on(tables["coverage"], pair)]
        ag = [{"agency": r["agency_name"], "old": r["old_trips"], "new": r["new_trips"], "flag": bool(r["operator_flag"])}
              for r in on(tables["agency_counts"], pair)]
        by_dt[dt] = {"old_date": pair[0].isoformat(), "new_date": pair[1].isoformat(), "quality": q.get("scope_status"),
                     "flags": q.get("flags", []), "agency_flags": q.get("agency_flags", []),
                     "lines": _table(lines), "stops": stops, "headways": heads, "geo": _table(geo), "coverage": _table(cov),
                     "agencies": ag}

    windows = [{"type": r["entity_type"], "key": r["entity_key"], "old_label": r["old_label"], "new_label": r["new_label"],
                "match": r["match_status"], "old_days": r["old_service_days"], "new_days": r["new_service_days"],
                "change": r["observed_change"], "status": r["status"], "class": klass(kind, r["quality"])}
               for r in tables["window_changes"]]
    for w in windows:
        if w["type"] == "stop":
            used_stops.add(w["key"])
    # stop families as a list; stop rows and stop window changes refer to the list index (smaller JSON)
    places, index = [], {}
    for key in sorted(used_stops):
        p = places_new.get(key) or places_old.get(key)
        lat, lon = _lonlat(p)
        index[key] = len(places)
        places.append([p.name if p else None, lat, lon, p.ags if p else None, p.district if p else None])
    for d in by_dt.values():
        for row in d["stops"]:
            row[0] = index[row[0]]
    for w in windows:
        if w["type"] == "stop":
            w["place"] = index[w["key"]]
    unresolved = {t: [{k: v for k, v in r.items() if k not in ("old_raw_ids", "new_raw_ids")}
                      for r in tables[t] if r["match_status"] != "same_anchor" and r["match_status"] != "id_and_corridor"]
                  for t in ("route_crosswalk", "stop_crosswalk")}
    days = [{"old_date": r["old_date"], "new_date": r["new_date"], "day_type": r["day_type"], "quality": r["quality"],
             **{k: r[k] for k in ("old_trips", "new_trips", "old_departures", "new_departures", "old_lines", "new_lines",
                                   "old_stops", "new_stops", "old_scheduled_trips", "new_scheduled_trips")}}
            for r in tables["days"]]
    quality = [{"old_date": q["old_date"], "new_date": q["new_date"], "status": q["scope_status"], "flags": q["flags"],
                "agency_flags": q["agency_flags"],
                "old_archive_match": q["old_stats"]["scheduled_trips"] == q["old_stats"]["archive_scheduled_trips"],
                "new_archive_match": q["new_stats"]["scheduled_trips"] == q["new_stats"]["archive_scheduled_trips"]}
               for q in tables["quality"]]

    def edition(meta):
        fi = (meta.get("feed_info") or [{}])[0] if isinstance(meta.get("feed_info"), list) else {}
        return {"static_version": meta.get("static_version"), "feed_version": fi.get("feed_version"),
                "published_at": meta.get("published_at"), "downloaded_at": meta.get("downloaded_at"),
                "planned_window": meta.get("planned_window"), "archive_sha256": meta.get("archive_sha256"),
                "native_pickup": meta.get("native_pickup_available")}

    return {"id": run["id"], "kind": kind, "analysis_type": report["analysis_type"], "verification": report["verification"],
            "pickup_policy": report["pickup_policy"], "old": edition(report["old"]), "new": edition(report["new"]),
            "pairs": [[a.isoformat(), b.isoformat()] for a, b in run["pairs"]], "days": days,
            "by_day_type": report["by_day_type"], "quality": quality, "by_dt": by_dt, "windows": windows,
            "places": places, "crosswalk": {"counts": report["match_status"], "unresolved": unresolved},
            "change_status": report["change_status"], "definition": report["definition"], "census": report["census"]}


def build(root: Path | None = None, census: Path | None = None, boundaries: Path | None = None) -> tuple[dict, dict]:
    root = Path(root or archives_dir())
    census = Path(census or PROJECT_ROOT / "data" / "external" / "einwohner_gitter_vgi.csv")
    boundaries = Path(boundaries or PROJECT_ROOT / "data" / "external" / "gemeinden_vgi.geojson")
    editions = find_archives(root) if root.exists() else []
    doc = {"meta": {"format": TT_FORMAT, "version": TT_VERSION, "generated": datetime.now().isoformat(timespec="seconds"),
                    "change_date": CHANGE_DATE.isoformat(), "depth": DEPTH, "licence": LICENCE,
                    "editions": [e.name for e in editions],
                    "inputs_found": bool(editions) and census.exists() and boundaries.exists()},
           "runs": []}
    full = {}
    if not doc["meta"]["inputs_found"]:
        return doc, full
    for run in plan_runs(editions):
        report, tables = execute(run["old"], run["new"], run["pairs"], census, boundaries, DEPTH)
        doc["runs"].append(summarize(run, report, tables))
        full[run["id"]] = tables
    return doc, full


CSV_TABLES = ("days", "routes", "headways", "window_changes", "geography", "coverage", "agency_counts", "quality")


def write(doc: dict, full: dict, out_dir: Path) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    files = [out_dir / "tt.json"]
    (out_dir / "tt.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    kinds = {r["id"]: r for r in doc.get("runs", [])}
    for run_id, tables in full.items():
        run = kinds.get(run_id, {})
        # every exported row keeps the comparison type and the evidence level; the per-row/day
        # "quality" column of the pilot tables carries review_possible_data_gap / identity_unresolved
        context = {"comparison": run_id, "comparison_kind": run.get("kind"), "analysis_type": run.get("analysis_type"),
                   "verification": run.get("verification")}
        for name in CSV_TABLES:
            rows = [{**context, **r} for r in (tables.get(name) or [])]
            path = out_dir / f"{run_id}_{name}.csv"
            keys = list(rows[0]) if rows else [*context, "old_date", "new_date"]
            with path.open("w", encoding="utf-8", newline="") as fh:
                w = csv.DictWriter(fh, fieldnames=keys, extrasaction="ignore")
                w.writeheader()
                for r in rows:
                    w.writerow({k: json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v for k, v in r.items()})
            files.append(path)
    # VG250, reference 15 May 2022. Recheck the year when replacing the archive (docs/quellen.md).
    boundary_note = (
        "VG250 · 15.05.2022 · © GeoBasis-DE / BKG (2026) (Daten verändert) · "
        "https://www.bkg.bund.de/ · dl-de/by-2-0 · "
        "https://www.govdata.de/dl-de/by-2-0 · "
        "https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip"
    )
    (out_dir / "LIZENZ.txt").write_text(
        "Ingobility Fahrplanänderungen (dashboard/tt/)\n\nLizenz der abgeleiteten Daten: CC BY 4.0\n\nQuellen:\n"
        + "".join(
            "- " + a.replace("VG250 © BKG, dl-de/by-2-0", boundary_note) + "\n"
            for a in LICENCE["attribution"]
        )
        + f"\nÄnderungen: {LICENCE['changes']}\nAlle Werte sind Sollfahrplandaten, keine gefahrene Leistung.\n", encoding="utf-8")
    files.append(out_dir / "LIZENZ.txt")
    return files
