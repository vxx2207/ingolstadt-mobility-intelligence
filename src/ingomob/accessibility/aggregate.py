"""Aggregate the batch result (cells.parquet) into the publishable dashboard export ``dashboard/acc/``.

Runs on the GitHub runner after the batch; publishes aggregates only (no cell rows, no OSM geometry,
no node IDs): area totals, 1 km squares for the map, worst areas and barrier hotspots. Every table
keeps the status split and the model assumptions.

Status semantics (from the pilot, unchanged):
  routed          verified within the model, walk_m set, thresholds true/false
  unreachable     no directed path in the complete model, thresholds false
  not_computable  input/connector/access/catalogue uncertainty, thresholds unknown (null)
  edge_critical   result may depend on the tile boundary, thresholds unknown (null)
Unknown cells stay in the population base: lower bound = confirmed / all residents, upper bound =
(confirmed + unknown) / all residents.

Walking speeds: 75 m/min (4.5 km/h, model default), 60 m/min (3.6 km/h) and 50 m/min (3.0 km/h).
Slower speeds only shorten the threshold distances (<= 1,125 m), which the batch evaluates safely.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

import duckdb
from pyproj import Transformer

ACC_FORMAT = "ingobility-acc"
ACC_VERSION = "1.0.0"
SPEEDS = {"75": 75.0, "60": 60.0, "50": 50.0}
MINUTES = (5, 10, 15)
AIR_DIST = (375, 750, 1125)          # 5/10/15 min at 75 m/min, for the air line comparison
STATUSES = ("routed", "unreachable", "not_computable", "edge_critical")
ASSUMPTIONS = {
    "profile": "vgi-public-foot/1: öffentliches Fußprofil, Richtungs- und Zugangsregeln aus OSM, konstante Geschwindigkeit, keine Steigung, keine Wartezeit",
    "speeds_m_per_min": {"75": "4,5 km/h (Modellstandard)", "60": "3,6 km/h", "50": "3,0 km/h"},
    "origin": "Mittelpunkt der 100-m-Zensuszelle, Anschluss ans Netz höchstens 80 m Luftlinie",
    "targets": "Steige mit mindestens einer regulären, nicht endenden Abfahrt am Stichtag; Haltestellenmittelpunkt bzw. Steigkoordinate, keine Eingänge",
    "tiles": "8 x 8 km Kern, 2.000 m Halo; Status randkritisch, wenn der Weg vom Kachelrand abhängen könnte",
    "catalogue": "Haltestellenkatalog vollständig nur im VGI-Gebiet; Zellen, bei denen eine Haltestelle außerhalb näher sein könnte, sind nicht berechenbar",
    "evidence": "modellierte Netzwege aus OpenStreetMap, keine vor Ort bestätigten Gehzeiten",
}


def _thr(speed: float, minutes: int) -> float:
    return minutes * speed


def _rows(con, sql, params=None):
    cur = con.execute(sql, params or [])
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]


def _num(v):
    if isinstance(v, float):
        return None if v != v else round(v, 4)
    return v


def build(results: Path, inputs: Path) -> dict:
    """``results``: batch output folder (cells.parquet, summary.json, tile-diagnostics.json)."""
    summary = json.loads((results / "summary.json").read_text(encoding="utf-8"))
    diagnostics = json.loads((results / "tile-diagnostics.json").read_text(encoding="utf-8"))
    src = json.loads((inputs / "inputs.json").read_text(encoding="utf-8"))
    con = duckdb.connect(config={"threads": 1, "memory_limit": "512MB"})
    con.execute("SET enable_progress_bar = false")
    con.execute(f"CREATE VIEW c AS SELECT * FROM read_parquet('{(results / 'cells.parquet').as_posix()}')")
    con.execute(f"""CREATE TABLE xy AS SELECT gitter_id, x::DOUBLE AS x, y::DOUBLE AS y
                    FROM read_csv('{(inputs / 'cells.csv').as_posix()}', header = true, all_varchar = true)""")
    # area metrics per day, geography, speed and threshold
    reach = []
    for sp, v in SPEEDS.items():
        for m in MINUTES:
            d = _thr(v, m)
            reach.append(f"""coalesce(sum(population) FILTER (WHERE status = 'routed' AND walk_m <= {d} + 1e-7), 0) AS ok_{sp}_{m},
                coalesce(sum(population) FILTER (WHERE status IN ('not_computable', 'edge_critical')), 0) AS unk_{sp}_{m}""")
    air = [f"""coalesce(sum(population) FILTER (WHERE air_m <= {d}), 0) AS air_{d},
               coalesce(sum(population) FILTER (WHERE air_m <= {d} AND ((status = 'routed' AND walk_m > {d} + 1e-7) OR status = 'unreachable')), 0) AS airnotwalk_{d}"""
           for d in AIR_DIST]
    st = [f"coalesce(sum(population) FILTER (WHERE status = '{s}'), 0) AS pop_{s}, count(*) FILTER (WHERE status = '{s}') AS cells_{s}" for s in STATUSES]
    areas = _rows(con, f"""
        SELECT day_type, CASE WHEN grouping(district) = 1 THEN 'vgi' WHEN grouping(ags) = 1 THEN 'district' ELSE 'municipality' END AS level,
               district, ags, count(*) AS cells, sum(population) AS population, {', '.join(st + reach + air)},
               quantile_cont(walk_m / nullif(air_m, 0), 0.5) FILTER (WHERE status = 'routed' AND air_m > 50) AS detour_median
        FROM c GROUP BY GROUPING SETS ((day_type), (day_type, district), (day_type, district, ags))
        ORDER BY day_type, level, district, ags""")
    reasons = _rows(con, """SELECT day_type, status, reason, count(*) AS cells, sum(population) AS population
                            FROM c GROUP BY ALL ORDER BY day_type, population DESC""")
    # 1 km squares (map): population-weighted statistics only
    to_ll = Transformer.from_crs(25832, 4326, always_xy=True)
    squares = _rows(con, """
        SELECT c.day_type, floor(xy.x / 1000)::INT AS sx, floor(xy.y / 1000)::INT AS sy, count(*) AS cells,
               sum(c.population) AS population,
               coalesce(sum(c.population) FILTER (WHERE c.status = 'routed' AND c.walk_m <= 750 + 1e-7), 0) AS ok10,
               coalesce(sum(c.population) FILTER (WHERE c.status IN ('not_computable', 'edge_critical')), 0) AS unk,
               coalesce(sum(c.population) FILTER (WHERE (c.status = 'routed' AND c.walk_m > 750 + 1e-7) OR c.status = 'unreachable'), 0) AS no10,
               coalesce(sum(c.population) FILTER (WHERE c.air_m <= 750 AND ((c.status = 'routed' AND c.walk_m > 750 + 1e-7) OR c.status = 'unreachable')), 0) AS barrier,
               quantile_cont(c.walk_m / nullif(c.air_m, 0), 0.5) FILTER (WHERE c.status = 'routed' AND c.air_m > 50) AS detour,
               median(c.walk_m) FILTER (WHERE c.status = 'routed') AS walk_med,
               arg_max(c.ags, c.population) AS ags
        FROM c JOIN xy USING (gitter_id) GROUP BY ALL ORDER BY 1, 2, 3""")
    for s in squares:
        lon, lat = to_ll.transform(s["sx"] * 1000 + 500, s["sy"] * 1000 + 500)
        s["lat"], s["lon"] = round(lat, 5), round(lon, 5)
    con.close()
    names = {}
    for r in csv.DictReader((inputs / "cells.csv").open(encoding="utf-8")):
        names.setdefault(r["ags"], r["kreis"])
    days = sorted({a["day_type"] for a in areas})
    sq = {d: {"cols": ["sx", "sy", "lat", "lon", "population", "ok10", "unk", "no10", "barrier", "detour", "walk_med", "ags"],
              "rows": [[_num(s[k]) for k in ("sx", "sy", "lat", "lon", "population", "ok10", "unk", "no10", "barrier", "detour", "walk_med", "ags")]
                       for s in squares if s["day_type"] == d]} for d in days}
    worst = {d: sorted(([s["ags"], s["lat"], s["lon"], s["population"], s["no10"], s["unk"], _num(s["walk_med"])]
                        for s in squares if s["day_type"] == d and s["no10"] > 0), key=lambda r: -r[4])[:30] for d in days}
    hotspots = {d: sorted(([s["ags"], s["lat"], s["lon"], s["population"], s["barrier"], _num(s["detour"])]
                           for s in squares if s["day_type"] == d and s["barrier"] > 0), key=lambda r: -r[4])[:30] for d in days}
    full = summary.get("scope") == "vgi"
    return {"meta": {"format": ACC_FORMAT, "version": ACC_VERSION, "scope": summary.get("scope"),
                     "coverage_claim": "flächendeckend" if full else "Stichprobe",
                     "census_date": summary.get("census_date"), "osm_snapshot": summary.get("osm_snapshot"),
                     "delfi_version": summary.get("delfi_version"), "stichtage": src.get("stichtage"),
                     "cells": summary.get("cell_count"), "population": summary.get("population"),
                     "profile": summary.get("profile"), "assumptions": ASSUMPTIONS, "speeds": list(SPEEDS), "minutes": list(MINUTES),
                     "air_distances": list(AIR_DIST),
                     "attribution": ["© OpenStreetMap-Mitwirkende, ODbL 1.0 (https://www.openstreetmap.org/copyright)",
                                     *src.get("sources", {}).values()],
                     "run": summary.get("run"), "resources": summary.get("resources"),
                     "elapsed_s": summary.get("elapsed_s"), "staging_s": summary.get("staging_s"),
                     "tiles": len(diagnostics)},
            "areas": [{k: _num(v) for k, v in a.items()} for a in areas], "reasons": reasons,
            "squares": sq, "worst": worst, "hotspots": hotspots,
            "tiles": [{**{k: d.get(k) for k in ("tile_id", "cells", "elapsed_s", "catalogue_boundary_in_support", "segments",
                                                 "blocked_segments", "unresolved_access_segments")},
                       "entrances": {day: {"eligible": v.get("eligible_entrances"), "resolved": v.get("resolved_entrances"),
                                           "unresolved": len(v.get("unresolved_entrances") or [])}
                                     for day, v in (d.get("stops") or {}).items()}} for d in diagnostics]}


AREA_CSV_CONTEXT = ("model", "evidence", "scope")


AIR_REFERENCE_NOTE = ("air_375/air_750/air_1125: Luftlinie zum nächsten bedienten Steig innerhalb 375/750/1125 m "
                      "= 5/10/15 min bei 4,5 km/h; feste Referenz, nicht für 3,6 oder 3,0 km/h")
UPPER_BOUND_NOTE = ("upper_*: konservative, ungeschärfte Modell-Obergrenze; alle ungeklärten Einwohner (unk_*) "
                    "als erreichbar gezählt; keine prognostizierte Erreichbarkeitsquote")

def write(doc: dict, out: Path) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    (out / "acc.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    files = [out / "acc.json"]
    ctx = {"scope": doc["meta"]["coverage_claim"], "model": doc["meta"]["profile"], "evidence": doc["meta"]["assumptions"]["evidence"],
           "osm_snapshot": doc["meta"]["osm_snapshot"], "census_date": doc["meta"]["census_date"]}
    # Ingobility 2.7 review: name what the fixed columns mean, independent of any filter in the app
    notes = {"air_reference": AIR_REFERENCE_NOTE, "upper_bound_note": UPPER_BOUND_NOTE}
    rows = doc["areas"]
    if rows:
        path = out / "acc_gebiete.csv"
        with path.open("w", encoding="utf-8", newline="") as fh:
            keys = list(rows[0])
            w = csv.DictWriter(fh, fieldnames=[*keys, "lower_10_75", "upper_10_75", *notes, *ctx], lineterminator="\n")
            w.writeheader()
            for r in rows:
                lo = r["ok_75_10"] / r["population"] if r["population"] else None
                hi = (r["ok_75_10"] + r["unk_75_10"]) / r["population"] if r["population"] else None
                w.writerow({**r, "lower_10_75": None if lo is None else round(lo, 5), "upper_10_75": None if hi is None else round(hi, 5), **notes, **ctx})
        files.append(path)
    path = out / "acc_gruende.csv"
    with path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["day_type", "status", "reason", "cells", "population", *ctx], lineterminator="\n")
        w.writeheader()
        for r in doc["reasons"]:
            w.writerow({**r, **ctx})
    files.append(path)
    # VG250, reference 15 May 2022. Recheck the year when replacing the archive (docs/quellen.md).
    boundary_note = (
        "VG250 · 15.05.2022 · © GeoBasis-DE / BKG (2026) (Daten verändert) · "
        "https://www.bkg.bund.de/ · dl-de/by-2-0 · "
        "https://www.govdata.de/dl-de/by-2-0 · "
        "https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip"
    )
    (out / "ATTRIBUTION.txt").write_text(
        "Ingobility Haltestellenerreichbarkeit (dashboard/acc/)\n\n"
        + "".join(
            "- " + a.replace("VG250 © BKG, dl-de/by-2-0", boundary_note) + "\n"
            for a in doc["meta"]["attribution"]
        )
        + "\nDie Werte sind Aggregate aus modellierten Fußwegen im OpenStreetMap-Netz (Produced Work nach ODbL 1.0).\n"
        "Methode, Fußprofil, Eingaben (mit SHA-256) und OSM-Stand: docs/erreichbarkeit.md und data/accessibility/.\n"
        "Modellierte Netzwege, keine vor Ort bestätigten Gehzeiten.\n", encoding="utf-8")
    files.append(out / "ATTRIBUTION.txt")
    return files


def parse_time(path: Path) -> dict:
    """GNU time -v output: wall clock and peak RSS of the batch process."""
    res = {}
    if not path.exists():
        return res
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        k, _, v = line.strip().partition(": ")
        if k.startswith("Elapsed (wall clock) time"):
            parts = [float(p) for p in v.split(":")]
            res["wall_s"] = round(sum(p * 60 ** i for i, p in enumerate(reversed(parts))), 1)
        elif k == "Maximum resident set size (kbytes)":
            res["max_rss_mib"] = round(int(v) / 1024, 1)
        elif k == "User time (seconds)":
            res["user_s"] = float(v)
    return res


def main() -> int:
    import argparse
    import os
    ap = argparse.ArgumentParser(description="Publish aggregated accessibility results")
    ap.add_argument("--results", type=Path, required=True)
    ap.add_argument("--inputs", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--report", type=Path, required=True)
    ap.add_argument("--time", type=Path)
    a = ap.parse_args()
    summary = json.loads((a.results / "summary.json").read_text(encoding="utf-8"))
    summary["resources"] = {**(parse_time(a.time) if a.time else {}), "runner": os.environ.get("RUNNER_OS", ""),
                            "runner_arch": os.environ.get("RUNNER_ARCH", "")}
    summary["run"] = {k: os.environ.get(v) for k, v in (("id", "GITHUB_RUN_ID"), ("sha", "GITHUB_SHA"), ("ref", "GITHUB_REF_NAME"))}
    (a.results / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    doc = build(a.results, a.inputs)
    vgi = {r["day_type"]: r for r in doc["areas"] if r["level"] == "vgi"}
    checks = {d: {"cells": r["cells"], "population": r["population"],
                  "status_population": sum(r[f"pop_{s}"] for s in STATUSES)} for d, r in vgi.items()}
    ok = all(c["status_population"] == c["population"] == summary["population"] and c["cells"] == summary["cell_count"]
             for c in checks.values())
    report = {"scope": summary["scope"], "valid": ok, "checks": checks, "statuses": summary["statuses"],
              "resources": summary["resources"], "elapsed_s": summary.get("elapsed_s"), "staging_s": summary.get("staging_s"),
              "run": summary["run"], "osm_snapshot": summary.get("osm_snapshot"),
              "osm_source": json.loads((a.results / "inputs.json").read_text(encoding="utf-8")).get("osm_source"),
              "vgi": {d: {k: r[k] for k in ("population", "ok_75_10", "unk_75_10", "pop_routed", "pop_unreachable",
                                               "pop_not_computable", "pop_edge_critical")} for d, r in vgi.items()},
              # plausibility before an area-wide run: why cells stay unresolved, per day type and tile
              "reasons": doc["reasons"],
              "tiles": doc["tiles"]}
    a.report.parent.mkdir(parents=True, exist_ok=True)
    a.report.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    if not ok:
        print(json.dumps(report, ensure_ascii=False))
        return 1
    if summary["scope"] == "vgi":
        write(doc, a.out)
    print(json.dumps({"valid": ok, "scope": summary["scope"], "resources": summary["resources"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
