"""Aggregate the local realtime history into a publishable export (``dashboard/rt/``).

Inputs (read-only, from the realtime collector in ``INGOMOB_RT_HOME``):
  continuous-config.json            sources, storage and schedule archive per source
  <storage>/<source>/capture.duckdb polls (one row per poll attempt) and observations
                                    (regional trip updates and alerts per feed header)
  <schedule_archive>/<name>/        versioned VGI timetable cut: planned_journeys,
                                    stops, stop_times, archive.json

Output: aggregates only - per source and service day, line, operator, stop and hour.
Every time value in GTFS-Realtime is a prediction ("forecast"); the sources deliver
no confirmed actual times. A trip without a realtime message is "not observed", never
"cancelled"; only explicit CANCELED/DELETED/SKIPPED messages count as reported
cancellations. Shares are sample values: they depend on the number of snapshots.
"""
from __future__ import annotations

import csv
import json
import os
from datetime import datetime
from decimal import Decimal
from pathlib import Path

import duckdb

from ..config import PROJECT_ROOT

RT_FORMAT = "ingobility-rt"
RT_VERSION = "1.0.0"
SOURCES = {
    "gtfsde": {"label": "GTFS.de Realtime", "licence": "CC BY-SA 4.0", "url": "https://www.gtfs.de/de/realtime/",
               "publisher": "GTFS.de (Daten u. a. DELFI e.V.)"},
    "delfi-tu": {"label": "DELFI Trip Updates (Mobilithek)", "licence": "CC BY-SA", "url": "https://mobilithek.info/offers/858688352316981248",
                 "publisher": "DELFI e.V. über Mobilithek"},
}
MIN_DAYS_TREND = 2          # development over time needs at least two service days
MIN_DAYS_PATTERN = 3        # recurring patterns need at least three service days
PATTERN_DELAY_S = 180       # a line-hour counts as delayed when its median forecast delay is >= 3 min
JUMP_S = 600                # a forecast changing by >= 10 min between two snapshots is flagged (DQ-R04)


LICENCE = {
    "export": "CC BY-SA 4.0",
    "attribution": ["GTFS.de Realtime, CC BY-SA 4.0 (https://www.gtfs.de/de/realtime/)",
                    "GTFS.de Sollfahrplan, CC BY 4.0, Daten bereitgestellt von DELFI e.V.",
                    "DELFI Trip Updates über Mobilithek, CC BY-SA (Einzelnachweis)"],
    "changes": "Regional gefiltert (VGI), mit dem Sollfahrplan verknüpft und zu Anzahlen, Anteilen und Quantilen aggregiert. "
               "Keine Rohmeldungen, keine Fahrzeugpositionen.",
}


def rt_home() -> Path:
    return Path(os.environ.get("INGOMOB_RT_HOME") or (PROJECT_ROOT.parent / "Ingobility-2.3-Realtime-Audit"))


def _limits() -> dict:
    return {"memory_limit": os.environ.get("INGOMOB_DUCKDB_MEMORY", "3GB"),
            "threads": int(os.environ.get("INGOMOB_DUCKDB_THREADS", "2"))}


def _connect():
    con = duckdb.connect(":memory:", config=_limits())
    con.execute("SET enable_progress_bar = false")
    return con


def load_config(home: Path) -> dict | None:
    p = home / "continuous-config.json"
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def _rows(con, sql, params=None) -> list[dict]:
    cur = con.execute(sql, params or [])
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]


def _iso(v):
    return v.isoformat(timespec="seconds") if hasattr(v, "isoformat") else v


def _clean(o):
    """JSON-safe: dates and timestamps as ISO strings, floats rounded, NaN as None."""
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_clean(v) for v in o]
    if isinstance(o, Decimal):
        o = float(o)
    if isinstance(o, float):
        return None if o != o else round(o, 3)
    if hasattr(o, "isoformat"):
        return o.isoformat()
    return o


def source_stats(con, src: str, sched: Path | None) -> dict:
    """All aggregates of one attached source (schema ``s``) and its schedule archive."""
    out = {"id": src, **SOURCES.get(src, {"label": src})}
    # live polls only: replays of stored feeds are listed in the log but never count as recorded polls,
    # observations or the latest state
    out["polls"] = _rows(con, """
        SELECT count(*) FILTER (WHERE NOT is_replay) AS total,
               count(*) FILTER (WHERE NOT is_replay AND outcome = 'ok') AS ok,
               count(*) FILTER (WHERE NOT is_replay AND outcome = 'ok' AND freshness = 'fresh') AS ok_fresh,
               count(*) FILTER (WHERE is_replay) AS replay,
               count(DISTINCT feed_timestamp) FILTER (WHERE NOT is_replay AND outcome = 'ok') AS distinct_snapshots,
               min(started_at) FILTER (WHERE NOT is_replay) AS first_at, max(started_at) FILTER (WHERE NOT is_replay) AS last_at,
               median(feed_age_seconds) FILTER (WHERE NOT is_replay AND outcome = 'ok') AS median_age_s,
               max(feed_age_seconds) FILTER (WHERE NOT is_replay AND outcome = 'ok') AS max_age_s
        FROM s.polls""")[0]
    # age_s is the age of the feed at retrieval time, not today's age of the snapshot (the UI computes that)
    out["last_ok"] = (_rows(con, """SELECT started_at AS at, to_timestamp(feed_timestamp) AS feed_at, feed_age_seconds AS age_s,
                                          freshness, http_status FROM s.polls WHERE outcome = 'ok' AND NOT is_replay
                                   ORDER BY started_at DESC LIMIT 1""") or [None])[0]
    out["poll_log"] = _rows(con, """SELECT started_at AS at, outcome, http_status, freshness, feed_age_seconds AS age_s,
                                          new_rows, is_replay, interval_seconds,
                                          try_cast(detail ->> 'regional_exact' AS BIGINT) AS regional_exact,
                                          try_cast(detail ->> 'regional_candidates' AS BIGINT) AS regional_candidates,
                                          detail ->> 'static_version' AS static_version
                                   FROM s.polls ORDER BY started_at""")
    con.execute("""CREATE OR REPLACE TEMP VIEW jo AS
        SELECT o.*, strptime(o.service_date, '%Y%m%d')::DATE AS service_day, p.is_replay
        FROM s.observations o JOIN s.polls p USING (poll_id)
        WHERE o.kind = 'trip_update' AND p.outcome = 'ok' AND p.freshness = 'fresh' AND NOT p.is_replay""")
    con.execute("""CREATE OR REPLACE TEMP VIEW js AS
        SELECT static_version, service_day, trip_id, any_value(route_id) AS route_id, any_value(line) AS line,
               any_value(agency_id) AS agency_id, any_value(agency_name) AS agency_name, any_value(mode) AS mode,
               count(DISTINCT feed_timestamp) AS snapshots,
               bool_or(relationship = 'CANCELED') AS canceled, bool_or(relationship = 'DELETED') AS deleted
        FROM jo GROUP BY ALL""")
    # forecast events (departure preferred, else arrival); conflicting values for one stop event
    # and header are excluded and counted
    con.execute("""CREATE OR REPLACE TEMP VIEW ev_all AS
        SELECT o.static_version, o.service_day, o.trip_id, o.route_id, o.line, o.agency_id, o.agency_name, o.mode,
               o.feed_timestamp, u.u.stop_sequence AS seq, u.u.resolved_stop_id AS stop_id,
               coalesce(u.u.departure_delay, u.u.arrival_delay) AS delay_s
        FROM jo o, UNNEST(o.stop_updates) u(u)
        WHERE coalesce(o.relationship, 'SCHEDULED') = 'SCHEDULED' AND coalesce(u.u.relationship, 'SCHEDULED') = 'SCHEDULED'
          AND u.u.stop_sequence IS NOT NULL AND coalesce(u.u.departure_delay, u.u.arrival_delay) IS NOT NULL""")
    con.execute("""CREATE OR REPLACE TEMP TABLE ev AS
        SELECT * FROM ev_all QUALIFY count(DISTINCT delay_s) OVER (PARTITION BY static_version, service_day, trip_id, seq, feed_timestamp) = 1""")
    conflicts = con.execute("SELECT count(*) - (SELECT count(*) FROM ev) FROM ev_all").fetchone()[0]
    # forecast jumps: the same stop event changes by >= JUMP_S between two consecutive snapshots
    # (only between feed states of the same schedule version; trip_ids can be reused across versions)
    con.execute("""CREATE OR REPLACE TEMP TABLE evd AS
        WITH x AS (SELECT DISTINCT static_version, service_day, trip_id, line, mode, seq, feed_timestamp, delay_s FROM ev)
        SELECT *, delay_s - lag(delay_s) OVER (PARTITION BY static_version, service_day, trip_id, seq ORDER BY feed_timestamp) AS change_s
        FROM x""")
    out["jump_pairs"] = con.execute("SELECT count(change_s) FROM evd").fetchone()[0]
    out["jumps"] = _rows(con, f"""
        SELECT service_day, trip_id, line, mode, count(*) AS events, max(abs(change_s)) AS max_change_s
        FROM evd WHERE abs(change_s) >= {JUMP_S} GROUP BY ALL ORDER BY max_change_s DESC LIMIT 500""")
    con.execute("""CREATE OR REPLACE TEMP TABLE ev_last AS
        SELECT DISTINCT * EXCLUDE (feed_timestamp) FROM ev
        QUALIFY feed_timestamp = max(feed_timestamp) OVER (PARTITION BY static_version, service_day, trip_id, seq)""")
    con.execute("""CREATE OR REPLACE TEMP TABLE jd AS
        SELECT static_version, service_day, trip_id, any_value(route_id) AS route_id, any_value(line) AS line,
               any_value(agency_name) AS agency_name, any_value(mode) AS mode, median(delay_s) AS jdelay, count(*) AS n_values
        FROM ev_last GROUP BY ALL""")
    have_sched = bool(sched and (sched / "planned_journeys.parquet").exists())
    if have_sched:
        p = sched.as_posix()
        con.execute(f"CREATE OR REPLACE TEMP VIEW pj AS SELECT * FROM read_parquet('{p}/planned_journeys.parquet')")
        con.execute(f"CREATE OR REPLACE TEMP VIEW st AS SELECT * FROM read_parquet('{p}/stops.parquet')")
        con.execute(f"""CREATE OR REPLACE TEMP VIEW stt AS SELECT trip_id, try_cast(stop_sequence AS INTEGER) AS seq,
                        try_cast(split_part(coalesce(departure_time, arrival_time), ':', 1) AS INTEGER) AS h
                        FROM read_parquet('{p}/stop_times.parquet')""")
        out["schedule"] = json.loads((sched / "archive.json").read_text(encoding="utf-8")) if (sched / "archive.json").exists() else {}
        out["schedule"] = {k: out["schedule"].get(k) for k in ("namespace", "static_version", "source", "license", "published_at",
                                                                "planned_window", "archive_sha256")}
    # service days with fresh live snapshots
    days = _rows(con, """SELECT service_day, count(DISTINCT feed_timestamp) AS snapshots, min(to_timestamp(feed_timestamp)) AS first_at,
                                max(to_timestamp(feed_timestamp)) AS last_at, list(DISTINCT static_version ORDER BY static_version) AS static_versions
                         FROM jo GROUP BY 1 ORDER BY 1""")
    sv = (out.get("schedule") or {}).get("static_version")
    # archive joins (planned trips, stop times, stops) only for observations of the archived version
    con.execute("CREATE OR REPLACE TEMP TABLE ev_v AS SELECT * FROM ev_last WHERE static_version = ?", [sv])
    out["schedule_version_mismatch"] = con.execute(
        "SELECT count(DISTINCT (static_version, service_day, trip_id)) FROM jo WHERE static_version IS DISTINCT FROM ?", [sv]).fetchone()[0]
    for d in days:
        sd = d["service_day"]
        obs = _rows(con, """SELECT mode, count(*) AS observed, count(*) FILTER (WHERE canceled) AS canceled,
                                   count(*) FILTER (WHERE deleted) AS deleted FROM js WHERE service_day = ? GROUP BY 1""", [sd])
        fc = _rows(con, "SELECT mode, count(*) AS with_forecast, median(jdelay) AS p50, quantile_cont(jdelay, 0.9) AS p90 FROM jd WHERE service_day = ? GROUP BY 1", [sd])
        d["version_match"] = bool(sv) and have_sched and d["static_versions"] == [sv]
        # without a matching schedule version there is no reliable planned base (no planned count, no coverage)
        planned = (_rows(con, "SELECT mode, count(*) AS planned FROM pj WHERE service_day = ? AND static_version = ? GROUP BY 1", [sd, sv])
                   if d["version_match"] else [])
        skipped = con.execute("""SELECT count(*) FROM (SELECT DISTINCT trip_id, u.u.stop_sequence FROM jo o, UNNEST(o.stop_updates) u(u)
                                 WHERE o.service_day = ? AND u.u.relationship = 'SKIPPED')""", [sd]).fetchone()[0]
        modes = {}
        for r in planned + obs + fc:
            modes.setdefault(r["mode"] or "?", {}).update({k: v for k, v in r.items() if k != "mode"})
        d["modes"] = modes
        d["skipped_stops"] = skipped
    out["days"] = days
    out["conflicts"] = int(conflicts)
    # lines and operators per day (observed lines only; planned counts give the base)
    out["lines"] = _rows(con, f"""
        WITH o AS (SELECT service_day, static_version, route_id, any_value(line) AS line, any_value(agency_name) AS agency_name,
                          any_value(mode) AS mode, count(*) AS observed, count(*) FILTER (WHERE canceled OR deleted) AS reported_canceled
                   FROM js GROUP BY 1, 2, 3),
        f AS (SELECT service_day, static_version, route_id, count(*) AS with_forecast, median(jdelay) AS p50,
                     quantile_cont(jdelay, 0.9) AS p90, max(jdelay) AS max_journey_delay FROM jd GROUP BY 1, 2, 3)
        {", p AS (SELECT service_day, static_version, route_id, count(*) AS planned FROM pj GROUP BY 1, 2, 3)" if have_sched else ""}
        SELECT o.*, f.with_forecast, f.p50, f.p90, f.max_journey_delay {", p.planned" if have_sched else ", NULL AS planned"}
        FROM o LEFT JOIN f USING (service_day, static_version, route_id)
        {"LEFT JOIN p USING (service_day, static_version, route_id)" if have_sched else ""}
        ORDER BY o.service_day, o.mode, o.line""")
    out["agencies"] = _rows(con, """
        SELECT j.service_day, j.agency_name, j.mode, count(*) AS observed, count(*) FILTER (WHERE j.canceled OR j.deleted) AS reported_canceled,
               count(d.trip_id) AS with_forecast, median(d.jdelay) AS p50, quantile_cont(d.jdelay, 0.9) AS p90
        FROM js j LEFT JOIN jd d USING (static_version, service_day, trip_id) GROUP BY ALL ORDER BY 1, 3, 4 DESC""")
    out["cancellations"] = _rows(con, f"""
        SELECT j.service_day, j.trip_id, j.line, j.agency_name, j.mode, j.canceled, j.deleted, j.snapshots
               {", p.first_departure_seconds" if have_sched else ", NULL AS first_departure_seconds"}
        FROM js j {"LEFT JOIN pj p USING (static_version, service_day, trip_id)" if have_sched else ""}
        WHERE j.canceled OR j.deleted ORDER BY 1, 3""")
    out["skips_by_line"] = _rows(con, """
        SELECT service_day, line, mode, count(*) AS skipped_stops, count(DISTINCT trip_id) AS trips FROM (
            SELECT DISTINCT o.service_day, o.trip_id, o.line, o.mode, u.u.stop_sequence FROM jo o, UNNEST(o.stop_updates) u(u)
            WHERE u.u.relationship = 'SKIPPED') GROUP BY ALL ORDER BY 1, 4 DESC""")
    if have_sched:
        out["hours"] = _rows(con, """
            SELECT e.service_day, e.mode, (t.h % 24) AS hour, count(DISTINCT e.trip_id) AS journeys, count(*) AS stop_values,
                   median(e.delay_s) AS p50, quantile_cont(e.delay_s, 0.9) AS p90
            FROM ev_v e JOIN stt t ON t.trip_id = e.trip_id AND t.seq = e.seq WHERE t.h IS NOT NULL GROUP BY ALL ORDER BY 1, 2, 3""")
        out["stops"] = _rows(con, """
            SELECT e.stop_id, any_value(s.stop_name) AS name, any_value(s.stop_lat) AS lat, any_value(s.stop_lon) AS lon,
                   any_value(s.kreis) AS kreis, count(DISTINCT e.trip_id || e.service_day::VARCHAR) AS journeys,
                   median(e.delay_s) AS p50, quantile_cont(e.delay_s, 0.9) AS p90
            FROM ev_v e JOIN st s ON s.stop_id = e.stop_id WHERE s.stop_lat IS NOT NULL GROUP BY 1 ORDER BY journeys DESC""")
        # coverage of trips running at the snapshot time (regional window of the planned trip contains the
        # header time); trips of the previous service day after midnight are not counted
        out["snapshots"] = _rows(con, """
            WITH sn AS (SELECT DISTINCT service_day, feed_timestamp,
                               epoch(to_timestamp(feed_timestamp)) - epoch(timezone('Europe/Berlin', service_day::TIMESTAMP)) AS sec
                        FROM jo WHERE static_version = $sv),
            ob AS (SELECT DISTINCT service_day, feed_timestamp, trip_id FROM jo WHERE static_version = $sv)
            SELECT sn.service_day, to_timestamp(sn.feed_timestamp) AS feed_at, p.mode,
                   count(*) AS running, count(ob.trip_id) AS observed_running
            FROM sn JOIN pj p ON p.service_day = sn.service_day AND p.static_version = $sv
                 AND p.regional_first_seconds <= sn.sec AND p.regional_last_seconds >= sn.sec
            LEFT JOIN ob ON ob.service_day = sn.service_day AND ob.feed_timestamp = sn.feed_timestamp AND ob.trip_id = p.trip_id
            GROUP BY ALL ORDER BY 2, 3""", {"sv": sv})
        out["line_hours"] = _rows(con, """
            SELECT e.line, e.mode, (t.h % 24) AS hour, e.service_day, median(e.delay_s) AS p50, count(DISTINCT e.trip_id) AS journeys
            FROM ev_v e JOIN stt t ON t.trip_id = e.trip_id AND t.seq = e.seq WHERE t.h IS NOT NULL GROUP BY ALL""")
    else:
        out["hours"], out["stops"], out["line_hours"], out["snapshots"] = [], [], [], []
    return out


def patterns(line_hours: list[dict], n_days: int) -> dict:
    """Recurring delays: line and hour with a median forecast delay >= 3 min on several service days."""
    if n_days < MIN_DAYS_PATTERN:
        return {"status": "insufficient", "days": n_days, "min_days": MIN_DAYS_PATTERN, "items": []}
    agg: dict = {}
    for r in line_hours:
        k = (r["line"], r["mode"], r["hour"])
        a = agg.setdefault(k, {"line": r["line"], "mode": r["mode"], "hour": r["hour"], "days": 0, "delayed_days": 0, "journeys": 0, "p50s": []})
        a["days"] += 1
        a["journeys"] += r["journeys"]
        a["p50s"].append(r["p50"])
        if r["p50"] is not None and r["p50"] >= PATTERN_DELAY_S:
            a["delayed_days"] += 1
    items = []
    for a in agg.values():
        if a["days"] >= MIN_DAYS_PATTERN and a["delayed_days"] >= MIN_DAYS_PATTERN:
            s = sorted(x for x in a.pop("p50s") if x is not None)
            a["median_of_daily_p50"] = s[len(s) // 2] if s else None
            items.append(a)
    items.sort(key=lambda a: (-a["delayed_days"], -(a["median_of_daily_p50"] or 0)))
    return {"status": "ok", "days": n_days, "min_days": MIN_DAYS_PATTERN, "threshold_s": PATTERN_DELAY_S, "items": items[:200]}


def proof(home: Path, cfg: dict) -> dict | None:
    """Aggregates of the documented single authenticated DELFI poll (Mobilithek proof).

    Not part of the history: one snapshot, used only for the source comparison."""
    p = home / ".local" / "mobilithek-proof" / "result.json"
    if not p.exists():
        return None
    r = json.loads(p.read_text(encoding="utf-8"))
    sched = home / cfg.get("schedule_archive", ".local/schedules") / (cfg.get("sources", {}).get("delfi-tu", {}).get("schedule") or "")
    planned = {}
    feed_day = (r.get("feed_time_utc") or "")[:10]
    if (sched / "planned_journeys.parquet").exists() and feed_day:
        con = _connect()
        try:
            planned = dict(con.execute(f"""SELECT mode, count(*) FROM read_parquet('{(sched / "planned_journeys.parquet").as_posix()}')
                                          WHERE service_day = ?::DATE AND static_version = ? GROUP BY 1""",
                                       [feed_day, r.get("static_version")]).fetchall())
        finally:
            con.close()
    lines = r.get("lines") or {}
    st = r.get("statuses_by_mode") or {}
    trips = r.get("trips_by_mode") or {}
    ids = (r.get("national_or_regional_id_matches") or {}).get("trip_id") or {}
    return {"kind": "single_authenticated_poll", "source": "delfi-tu", "feed_at": r.get("feed_time_utc"),
            "retrieved_at": r.get("retrieved_at"), "http_status": r.get("http_status"), "age_s": r.get("header_age_seconds"),
            "incrementality": r.get("incrementality"), "static_feed_version": r.get("static_feed_version"),
            "trip_ids_total": ids.get("distinct"), "trip_ids_national_exact": ids.get("national_exact"),
            "modes": {m: {"observed": trips.get(m), "planned": planned.get(m), "lines": len(lines.get(m) or []),
                          "canceled": (st.get(m) or {}).get("CANCELED", 0)} for m in ("bus", "rail")}}


def build(home: Path | None = None, now: datetime | None = None) -> dict:
    home = Path(home or rt_home())
    cfg = load_config(home)
    now = now or datetime.now()
    doc = {"meta": {"format": RT_FORMAT, "version": RT_VERSION, "generated": now.isoformat(timespec="seconds"),
                    "collector": "on-demand", "home_found": bool(cfg), "duckdb": _limits(),
                    "data_kinds": {"planned": "GTFS-Sollfahrplan", "forecast": "Echtzeitprognose (keine bestätigte Ist-Zeit)",
                                   "reported_status": "explizite Statusmeldung (CANCELED, DELETED, SKIPPED)"},
                    "pattern_rule": {"min_days": MIN_DAYS_PATTERN, "threshold_s": PATTERN_DELAY_S},
                    "jump_rule_s": JUMP_S,
                    "licence": LICENCE},
           "sources": []}
    if not cfg:
        return doc
    storage = home / cfg.get("storage", ".local/continuous")
    archive = home / cfg.get("schedule_archive", ".local/schedules")
    doc["meta"]["max_age_seconds"] = cfg.get("max_age_seconds")
    con = _connect()
    try:
        for src, sc in (cfg.get("sources") or {}).items():
            db = storage / src / "capture.duckdb"
            entry = {"id": src, **SOURCES.get(src, {"label": src}), "configured_interval_s": sc.get("interval_seconds"),
                     "schedule_name": sc.get("schedule")}
            if not db.exists():
                entry["status"] = "no_data"
                doc["sources"].append(entry)
                continue
            con.execute(f"ATTACH '{db.as_posix()}' AS s (READ_ONLY)")
            try:
                sched = archive / sc["schedule"] if sc.get("schedule") else None
                entry.update(source_stats(con, src, sched if sched and sched.exists() else None))
                entry["status"] = "ok" if entry["polls"]["ok"] else "no_successful_poll"
            finally:
                con.execute("DETACH s")
            entry["patterns"] = patterns(entry.pop("line_hours", []), len(entry.get("days", [])))
            doc["sources"].append(entry)
    finally:
        con.close()
    doc["delfi_proof"] = proof(home, cfg)
    return _clean(doc)


def write(doc: dict, out_dir: Path) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "rt.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    files = {"rt.json": out_dir / "rt.json"}
    with (out_dir / "rt_linien.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(["quelle", "betriebstag", "linie", "unternehmen", "verkehrsmittel", "sollfahrten", "fahrten_mit_meldung",
                    "fahrten_mit_prognose", "prognose_p50_s", "prognose_p90_s", "gemeldete_ausfaelle"])
        for s in doc["sources"]:
            for r in s.get("lines", []):
                w.writerow([s["id"], r["service_day"], r["line"], r["agency_name"], r["mode"], r.get("planned"), r["observed"],
                            r.get("with_forecast"), r.get("p50"), r.get("p90"), r["reported_canceled"]])
    files["rt_linien.csv"] = out_dir / "rt_linien.csv"
    with (out_dir / "rt_ausfaelle.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(["quelle", "betriebstag", "fahrt", "linie", "unternehmen", "verkehrsmittel", "canceled", "deleted", "erste_sollabfahrt_s"])
        for s in doc["sources"]:
            for r in s.get("cancellations", []):
                w.writerow([s["id"], r["service_day"], r["trip_id"], r["line"], r["agency_name"], r["mode"], r["canceled"], r["deleted"],
                            r.get("first_departure_seconds")])
    files["rt_ausfaelle.csv"] = out_dir / "rt_ausfaelle.csv"
    return files
