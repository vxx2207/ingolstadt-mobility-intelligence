"""Versioned data package for the browser-side scenario simulator.

The simulator recomputes stop classification and population catchment in the
browser. To reproduce the published baseline exactly it needs the *inputs* of
those calculations, not only their results:

* populated census cells (UTM 32N metres, residents, municipality, district)
* halts with their weekday NVZ departures and served direction keys (the
  Kursintervall rule), departures per day type and the rail flag (radius)
* real trip patterns (Fahrwegvarianten): the ordered halts with a departure,
  the time offsets of a real template trip, the trip start times per day type
  and the straight-line length of the template trip
* reference departures per line direction and day (headway recomputation)

Everything is derived from the same DuckDB tables and grid file as
``transit_quality`` / ``population``; no number is entered by hand. Arrays are
columnar to keep the file small. Licences: DELFI GTFS (CC BY), Zensus 2022
grid (dl-de/by-2-0), VG250 (dl-de/by-2-0, (c) BKG) - attribution in ``meta``.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd

from .config import Settings
from .gtfs_region import VGI_KREISE
from .holidays import bavarian_holidays
from .logging_conf import get_logger
from .population import CITY_KREIS, RADII, RADII_SOURCE, halts_to_utm
from .transit_quality import MIN_DEP_FOR_TAKT, THRESHOLDS
from .warehouse import query_df, table_exists

log = get_logger(__name__)

SIM_MODEL_VERSION = "1.1.0"
SIM_FILE = "ingobility_sim.json"
DAYS = ("werktag", "samstag", "sonntag")
NVZ = (21600, 75600)            # 06:00 <= dep < 21:00, as in mart_t_halt_day


def _grid_path(s: Settings) -> Path:
    return Path(os.environ.get("INGOMOB_POPULATION_GRID",
                               s.data_dir / "external" / "einwohner_gitter_vgi.csv"))


def operating_days(year: int) -> dict:
    """Calendar days per day type (Bavarian public holidays counted like Sundays).

    A planning convention, not a timetable fact: real timetables may treat
    holidays, school holidays or bridge days differently.
    """
    hol = bavarian_holidays(year)
    d = dt.date(year, 1, 1)
    out = {"werktag": 0, "samstag": 0, "sonntag": 0}
    while d.year == year:
        if d in hol or d.weekday() == 6:
            out["sonntag"] += 1
        elif d.weekday() == 5:
            out["samstag"] += 1
        else:
            out["werktag"] += 1
        d += dt.timedelta(days=1)
    return {"jahr": year, **out, "feiertage": len(hol),
            "regel": "Mo-Fr ohne Feiertage = Werktag; Feiertage wie Sonntag (Bayern)"}


def _patterns() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Trip patterns of regular (non on-demand) services on the Stichtage."""
    trips = query_df("""
        WITH ev AS (
            SELECT e.day_type, e.trip_id, e.route_id, e.direction_key, e.halt_id, e.dep_sec, e.is_rail
            FROM t_day_events e WHERE NOT e.is_on_demand
        ),
        span AS (
            SELECT trip_id, MIN(dep_sec) AS start_sec, MAX(dep_sec) AS end_sec
            FROM t_stop_events GROUP BY trip_id
        )
        SELECT ev.day_type, ev.trip_id, ev.route_id, ev.direction_key, bool_or(ev.is_rail) AS is_rail,
               string_agg(ev.halt_id, '>' ORDER BY ev.dep_sec, ev.halt_id) AS seq,
               list(ev.dep_sec - span.start_sec ORDER BY ev.dep_sec, ev.halt_id) AS offs,
               any_value(span.start_sec) AS start_sec, any_value(span.end_sec) AS end_sec
        FROM ev JOIN span USING (trip_id)
        GROUP BY ev.day_type, ev.trip_id, ev.route_id, ev.direction_key
        ORDER BY ev.route_id, ev.direction_key, seq, ev.day_type, start_sec, ev.trip_id
    """)
    trips["pkey"] = trips["route_id"] + "|" + trips["direction_key"] + "|" + trips["seq"]
    return trips, query_df("""
        SELECT e.trip_id, e.seq, s.lat, s.lon
        FROM t_stop_events e LEFT JOIN t_stops s USING (stop_id)
        ORDER BY e.trip_id, e.seq
    """)


def _template(group: pd.DataFrame) -> pd.Series:
    """Real template trip of a pattern: median duration, ties by trip_id (deterministic)."""
    g = group.drop_duplicates("trip_id").assign(dur=lambda x: x.end_sec - x.start_sec) \
        .sort_values(["dur", "trip_id"])
    return g.iloc[(len(g) - 1) // 2]


def _length_km(stops: pd.DataFrame) -> tuple[float | None, bool]:
    """Straight-line length through consecutive stops (approximate lower bound of the route length).

    Fewer than two located stops: the length is unknown (None), never 0 km.
    """
    known = stops.dropna(subset=["lat", "lon"])
    complete = len(known) == len(stops)
    if len(known) < 2:
        return None, False
    xy = halts_to_utm(known)[["x", "y"]].to_numpy()
    return float(np.hypot(*np.diff(xy, axis=0).T).sum() / 1000.0), complete


def build_sim_package(s: Settings, payload: dict) -> dict:
    grid = _grid_path(s)
    if not grid.exists() or not table_exists("t_day_events"):
        raise FileNotFoundError("simulator package needs the census grid and the transit layer")
    halts = pd.read_csv(s.processed_dir / "transit_halts.csv", dtype={"kreis": str, "ags": str})
    halts = halts_to_utm(halts).sort_values("halt_id").reset_index(drop=True)
    hidx = {h: i for i, h in enumerate(halts["halt_id"])}

    # direction keys served 06-21 on the weekday (Kursintervall rule)
    dirs = query_df("""
        SELECT halt_id, list(DISTINCT direction_key ORDER BY direction_key) AS dk
        FROM t_day_departures
        WHERE day_type = 'werktag' AND NOT is_on_demand AND dep_sec >= 21600 AND dep_sec < 75600
        GROUP BY halt_id
    """)
    dkeys = sorted({k for ks in dirs["dk"] for k in ks}
                   | set(query_df("SELECT DISTINCT direction_key FROM t_trips")["direction_key"]))
    kidx = {k: i for i, k in enumerate(dkeys)}
    dmask = dict(zip(dirs["halt_id"], [sum(1 << kidx[k] for k in ks) for ks in dirs["dk"]], strict=True))

    gem = sorted({a for a in halts["ags"].dropna()} | set(pd.read_csv(grid, dtype={"ags": str})["ags"]))
    gidx = {a: i for i, a in enumerate(gem)}
    kreise = sorted(VGI_KREISE)
    kreis_idx = {k: i for i, k in enumerate(kreise)}

    cells = pd.read_csv(grid, dtype={"kreis": str, "ags": str})
    cells = cells[cells["einwohner"] > 0].sort_values("gitter_id").reset_index(drop=True)

    trips, stops = _patterns()
    by_trip = {t: g for t, g in stops.groupby("trip_id", sort=False)}
    routes = query_df("SELECT route_id, line, agency_name, route_type FROM t_routes")
    rinfo = routes.set_index("route_id").to_dict("index")
    heads = query_df("SELECT route_id, direction_key, mode(trip_headsign) AS headsign "
                     "FROM t_trips GROUP BY ALL")
    head = {(r.route_id, r.direction_key): r.headsign for r in heads.itertuples()}
    pats = []
    for _pkey, g in trips.groupby("pkey", sort=True):
        tpl = _template(g)
        km, complete = _length_km(by_trip[tpl.trip_id])
        halt_ids = tpl.seq.split(">")
        rid, dkey = tpl.route_id, tpl.direction_key
        starts = {d: sorted(int(x) for x in g.loc[g.day_type == d, "start_sec"]) for d in DAYS}
        # stable key across data exports (route, direction and stop sequence);
        # numeric ids are positions and may change with a new export
        pkey = hashlib.sha1(f"{rid}|{dkey}|{tpl.seq}".encode()).hexdigest()[:16]
        pats.append({
            "id": len(pats), "key": pkey, "route": rid, "line": str(rinfo.get(rid, {}).get("line", rid)),
            "agency": rinfo.get(rid, {}).get("agency_name"), "dir": kidx[dkey],
            "headsign": head.get((rid, dkey)), "rail": bool(g["is_rail"].any()),
            "halts": [hidx[h] for h in halt_ids], "offs": [int(o) for o in tpl.offs],
            "dur": int(tpl.end_sec - tpl.start_sec), "km": None if km is None else round(km, 3), "km_complete": complete,
            "tpl_trip": str(tpl.trip_id), "starts": starts,
        })

    # reference departures per line direction and day (headway recomputation)
    rd = query_df("""SELECT day_type, route_id, direction_key, ref_halt_id, n_trips, n_dep_nvz,
                            median_gap_nvz_min FROM mart_t_route_dir WHERE NOT is_on_demand""")
    refdeps = query_df("""
        SELECT r.day_type, r.route_id, r.direction_key, list(d.dep_sec ORDER BY d.dep_sec) AS secs
        FROM mart_t_route_dir r JOIN t_day_departures d
          ON d.day_type = r.day_type AND d.route_id = r.route_id
         AND d.direction_key = r.direction_key AND d.halt_id = r.ref_halt_id
        WHERE NOT r.is_on_demand GROUP BY ALL
    """)
    secs = {(r.day_type, r.route_id, r.direction_key): [int(x) for x in r.secs] for r in refdeps.itertuples()}
    route_dirs = [{"day": r.day_type, "route": r.route_id, "dir": kidx[r.direction_key],
                   "ref": hidx.get(r.ref_halt_id), "n_trips": int(r.n_trips),
                   "median_gap": None if pd.isna(r.median_gap_nvz_min) else float(r.median_gap_nvz_min),
                   "ref_secs": secs.get((r.day_type, r.route_id, r.direction_key), [])}
                  for r in rd.sort_values(["day_type", "route_id", "direction_key"]).itertuples()]

    e = payload.get("einwohner") or {}
    meta = {
        "model_version": SIM_MODEL_VERSION,
        "generated": payload["meta"]["erzeugt"],
        "feed": payload["meta"]["extraktion"], "feed_validity": payload["meta"]["feed_gueltigkeit"],
        "stichtage": {x["day_type"]: str(x["service_date"])[:10] for x in payload["meta"]["stichtage"]},
        "crs": "EPSG:25832 (UTM 32N, Meter)", "city_kreis": CITY_KREIS,
        "radii": RADII, "radii_source": RADII_SOURCE, "thresholds": THRESHOLDS,
        "nvz_sec": list(NVZ), "min_dep_takt": MIN_DEP_FOR_TAKT,
        "operating_days": operating_days(int(payload["meta"]["stichtage"][0]["service_date"][:4]) + 1),
        "licences": [
            "Fahrplandaten: DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), CC BY",
            "Einwohner: Zensus 2022, 100-m-Gitter, Statistische Ämter des Bundes und der Länder, dl-de/by-2-0",
            "Gemeindegrenzen: VG250, © BKG, dl-de/by-2-0",
        ],
        # published baseline values the browser engine must reproduce exactly
        "baseline": {"kpis": payload["kpis"], "einwohner": {k: v for k, v in e.items() if not isinstance(v, dict)},
                     "zellen_ohne": len(payload.get("zellen_ohne") or [])},
    }
    pkg = {
        "meta": meta,
        "dir_keys": dkeys, "kreise": kreise, "gemeinden": gem,
        "cells": {"x": [round(v, 2) for v in cells["x"]], "y": [round(v, 2) for v in cells["y"]],
                  "lat": [round(v, 5) for v in cells["lat"]], "lon": [round(v, 5) for v in cells["lon"]],
                  "ew": cells["einwohner"].astype(int).tolist(),
                  "g": [gidx[a] for a in cells["ags"]], "k": [kreis_idx[k] for k in cells["kreis"]]},
        "halts": {
            "id": halts["halt_id"].tolist(), "name": halts["halt_name"].tolist(),
            "lat": halts["lat"].tolist(), "lon": halts["lon"].tolist(),
            "x": [round(v, 3) for v in halts["x"]], "y": [round(v, 3) for v in halts["y"]],
            "k": [kreis_idx[k] for k in halts["kreis"]],
            "g": [gidx[a] if isinstance(a, str) else -1 for a in halts["ags"]],
            "rail": halts["has_rail"].astype(bool).tolist(),
            "dep_werktag": halts["dep_werktag"].astype(int).tolist(),
            "dep_samstag": halts["dep_samstag"].astype(int).tolist(),
            "dep_sonntag": halts["dep_sonntag"].astype(int).tolist(),
            "dep_nvz": halts["dep_nvz_werktag"].astype(int).tolist(),
            "dir_mask": [int(dmask.get(h, 0)) for h in halts["halt_id"]],
            "bedarf": halts["dep_bedarf_werktag"].astype(int).tolist(),
            "klasse": halts["klasse_key"].tolist(),
        },
        "patterns": pats, "route_dirs": route_dirs,
    }
    pkg["meta"]["data_hash"] = hashlib.sha256(
        json.dumps({k: pkg[k] for k in ("cells", "halts", "patterns")}, sort_keys=True).encode()).hexdigest()[:16]
    pkg["cases"] = case_studies(pkg, payload)
    return pkg


def case_studies(pkg: dict, payload: dict) -> list[dict]:
    """Two reproducible case studies, chosen from the data by documented rules.

    Only the *measure* is defined here; all effects are computed by the engine.
    """
    h = pkg["halts"]
    cases = []
    # 1) Sunday service in Neuburg-Schrobenhausen: the weekday bus pattern whose
    #    district halts without a Sunday departure would reach the most residents
    #    of the district that are not yet covered on Sundays. Every cell counts
    #    once, even where catchments of several halts overlap.
    nd = pkg["kreise"].index("09185")
    reach = _sunday_reach(pkg, nd)
    best = None
    for p in pkg["patterns"]:
        if p["rail"] or not p["starts"]["werktag"] or p["starts"]["sonntag"]:
            continue
        gain = reach(sorted({i for i in p["halts"] if h["k"][i] == nd and h["dep_sonntag"][i] == 0}))
        if gain and (best is None or gain > best[0]):
            best = (gain, p)
    if best:
        p = best[1]
        # opposite direction of the same line: the variant reaching the most not yet
        # covered residents of the district by the same rule (ties: more weekday trips)
        twin = [q for q in pkg["patterns"] if q["route"] == p["route"] and q["dir"] != p["dir"]
                and q["starts"]["werktag"] and not q["rail"] and not q["starts"]["sonntag"]]
        twin = max(twin, key=lambda q: (reach(sorted({i for i in q["halts"] if h["k"][i] == nd
                                                       and h["dep_sonntag"][i] == 0})),
                                        len(q["starts"]["werktag"]), -q["id"]), default=None)
        cases.append({"id": "nd_sonntag", "kreis": "09185", "day": "sonntag", "line": p["line"],
                      "measures": [{"type": "weekend", "day": "sonntag", "pattern": x["id"], "from": 8 * 3600,
                                    "to": 20 * 3600, "trips": 7} for x in [p] + ([twin] if twin else [])],
                      "selection_residents": int(best[0]),
                      "rule": "Werktags-Busvariante, deren Haltestellen ohne Sonntagsabfahrt im Lkr. "
                              "Neuburg-Schrobenhausen die meisten dort sonntags noch nicht erschlossenen Einwohner "
                              "erreichen (jede Zelle einmal gezählt); Gegenrichtung derselben Linie nach derselben Regel"})
    # 2) Municipality with the lowest weekday coverage: densify the weekday bus
    #    pattern that serves most of its halts below the threshold.
    gems = sorted(payload.get("gemeinden") or [], key=lambda g: g["anteil_ausreichend_pct_nvp"])
    if gems:
        g0 = gems[0]
        gi = pkg["gemeinden"].index(g0["ags"])
        under = {i for i in range(len(h["id"])) if h["g"][i] == gi and h["klasse"][i] == "unter_grenzwert"}
        cand = [p for p in pkg["patterns"] if not p["rail"] and p["starts"]["werktag"]]
        p = max(cand, key=lambda q: (len(under & set(q["halts"])), len(q["starts"]["werktag"])), default=None)
        if p and under & set(p["halts"]):
            cases.append({"id": "gem_takt", "ags": g0["ags"], "gemeinde": g0["gemeinde"], "day": "werktag",
                          "line": p["line"],
                          "measures": [{"type": "freq", "day": "werktag", "pattern": p["id"], "from": 6 * 3600,
                                        "to": 20 * 3600, "trips": 4}],
                          "rule": "Gemeinde mit der niedrigsten Werktags-Versorgungsquote; Busvariante, die die "
                                  "meisten ihrer Haltestellen unter Grenzwert bedient"})
    return cases


def _sunday_reach(pkg: dict, kreis: int):
    """Residents of a district not covered on Sundays that a set of halts would reach.

    Uses the project radii and the baseline Sunday coverage of the Python
    reference; the union of cells is counted, so overlapping catchments of
    several halts never add the same residents twice (case-study selection only).
    """
    from ingomob import scenario as ref

    c, h = pkg["cells"], pkg["halts"]
    radii = pkg["meta"]["radii"]["nvp"]
    ew = np.asarray(c["ew"], dtype=np.int64)
    in_k = np.asarray(c["k"]) == kreis
    covered = ref.coverage(pkg, np.asarray(h["dep_sonntag"]) > 0, radii)
    open_cells = in_k & ~covered

    def reach(halts: list[int]) -> int:
        if not halts:
            return 0
        mask = np.zeros(len(h["id"]), dtype=bool)
        mask[halts] = True
        return int(ew[ref.coverage(pkg, mask, radii) & open_cells].sum())
    return reach


def write_sim_package(s: Settings, payload: dict) -> Path | None:
    try:
        pkg = build_sim_package(s, payload)
    except FileNotFoundError as exc:
        log.info("simulator package skipped: %s", exc)
        return None
    out = s.dashboard_dir / "sim" / SIM_FILE
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(pkg, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log.info("simulator package: %s (%s bytes, %d cells, %d patterns)", out.name,
             f"{out.stat().st_size:,}", len(pkg["cells"]["ew"]), len(pkg["patterns"]))
    return out
