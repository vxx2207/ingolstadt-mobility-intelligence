"""Implementations of the Data Quality Center rules.

Every rule is a function ``fn(ctx) -> (checked, findings)``:
``checked`` is the number of records the rule examined, ``findings`` a list of
dicts built with :func:`finding`. A rule raises :class:`NotExecutable` when the
data it needs is missing; it is then reported as not executable, never passed.

The raw GTFS files of the regional extract are read as all-varchar views
(``g_<file>``) so that malformed values are visible; the Ingobility warehouse is
attached read-only as ``wh``.
"""
from __future__ import annotations

import hashlib
import json
import re
import zipfile
from datetime import datetime
from pathlib import Path

import numpy as np

REQUIRED_COLUMNS = {
    "agency.txt": ["agency_name", "agency_url", "agency_timezone"],
    "stops.txt": ["stop_id"],
    "routes.txt": ["route_id", "route_type"],
    "trips.txt": ["route_id", "service_id", "trip_id"],
    "stop_times.txt": ["trip_id", "stop_id", "stop_sequence"],
    "calendar.txt": ["service_id", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
                     "start_date", "end_date"],
    "calendar_dates.txt": ["service_id", "date", "exception_type"],
    "feed_info.txt": ["feed_publisher_name", "feed_publisher_url", "feed_lang"],
}
# basic and extended GTFS route types (Google extended route types)
VALID_ROUTE_TYPES = ({0, 1, 2, 3, 4, 5, 6, 7, 11, 12} | set(range(100, 118)) | set(range(200, 210))
                     | set(range(400, 406)) | set(range(700, 717)) | {800} | set(range(900, 907)) | {1000}
                     | set(range(1100, 1115)) | {1200} | set(range(1300, 1308)) | {1400}
                     | set(range(1500, 1508)) | {1700, 1702})
DHID = re.compile(r"^de:\d{5}:\d+(:\d+){0,2}$")
DHID_G = re.compile(r"^(de:\d{5}:\d+(:\d+){0,2})_G$")     # suffix "_G" used in the DELFI feed (meaning not documented)


class NotExecutable(Exception):
    def __init__(self, de: str, en: str):
        super().__init__(de)
        self.de, self.en = de, en


def finding(entity: str, ekey, name=None, *, kreis=None, ags=None, route=None, line=None, agency=None,
            lat=None, lon=None, value=None, **v) -> dict:
    f = {"e": entity, "k": str(ekey)}
    for k, x in (("n", name), ("kr", kreis), ("g", ags), ("rt", route), ("ln", line), ("ag", agency), ("val", value)):
        if x is not None and x == x:          # drop None and NaN
            f[k] = x
    if lat is not None and lon is not None and lat == lat and lon == lon:
        f["la"], f["lo"] = round(float(lat), 6), round(float(lon), 6)
    if v:
        f["v"] = {k: x for k, x in v.items() if x is not None}
    return f


def _q(ctx, sql: str, params=None) -> list[tuple]:
    return ctx.con.execute(sql, params or []).fetchall()


def _one(ctx, sql: str, params=None):
    r = ctx.con.execute(sql, params or []).fetchone()
    return r[0] if r else None


def _stop(ctx, stop_id):
    """Metadata of a stop position for findings (name, coordinates, district, municipality)."""
    m = ctx.stop_meta.get(stop_id)
    return m or {}


def _stopf(ctx, entity, stop_id, **kw):
    m = _stop(ctx, stop_id)
    return finding(entity, stop_id, kw.pop("name", None) or m.get("name"), kreis=m.get("kreis"), ags=m.get("ags"),
                   lat=m.get("lat"), lon=m.get("lon"), **kw)


def _halt(ctx, halt_id):
    return ctx.halt_meta.get(halt_id) or {}


def _haltf(ctx, entity, halt_id, **kw):
    m = _halt(ctx, halt_id)
    return finding(entity, halt_id, kw.pop("name", None) or m.get("name"), kreis=m.get("kreis"), ags=m.get("ags"),
                   lat=m.get("lat"), lon=m.get("lon"), **kw)


def _route(ctx, route_id):
    return ctx.route_meta.get(route_id) or {}


# ====================================================================== master data
def s01_duplicates(ctx):
    checks = [("agency.txt", "agency_id", "g_agency"), ("stops.txt", "stop_id", "g_stops"),
              ("routes.txt", "route_id", "g_routes"), ("trips.txt", "trip_id", "g_trips"),
              ("calendar.txt", "service_id", "g_calendar"),
              ("calendar_dates.txt", "service_id || ' ' || date", "g_calendar_dates")]
    checked, out = 0, []
    for file, key, view in checks:
        checked += _one(ctx, f"SELECT count(*) FROM {view}")
        for k, n in _q(ctx, f"SELECT {key} AS k, count(*) FROM {view} GROUP BY 1 HAVING count(*) > 1 ORDER BY 2 DESC"):
            out.append(finding("record", f"{file}:{k}", file=file, key=k, n=int(n), value=int(n)))
    return checked, out


def s02_foreign_keys(ctx):
    refs = [
        ("trips.txt", "route_id", "g_trips", "route_id", "routes.txt", "SELECT route_id AS t FROM g_routes"),
        ("trips.txt", "service_id", "g_trips", "service_id", "calendar.txt/calendar_dates.txt",
         "SELECT service_id AS t FROM g_calendar UNION SELECT service_id FROM g_calendar_dates"),
        ("routes.txt", "agency_id", "g_routes", "agency_id", "agency.txt", "SELECT agency_id AS t FROM g_agency"),
        ("stop_times.txt", "trip_id", "g_stop_times", "trip_id", "trips.txt", "SELECT trip_id AS t FROM g_trips"),
        ("stops.txt", "parent_station", "g_stops", "parent_station", "stops.txt", "SELECT stop_id AS t FROM g_stops"),
    ]
    checked, out = 0, []
    for file, field, view, col, target, tsql in refs:
        checked += _one(ctx, f"SELECT count({col}) FROM {view}")
        rows = _q(ctx, f"""SELECT s.{col}, count(*) FROM {view} s WHERE s.{col} IS NOT NULL AND trim(s.{col}) <> ''
                          AND s.{col} NOT IN ({tsql}) GROUP BY 1 ORDER BY 2 DESC""")
        for value, n in rows:
            out.append(finding("reference", f"{file}.{field}={value}", file=file, field=field, value=value,
                               target=target, n=int(n)))
    return checked, out


def s03_outside_stops(ctx):
    checked = _one(ctx, "SELECT count(DISTINCT stop_id) FROM g_stop_times")
    rows = _q(ctx, """SELECT st.stop_id, count(*) FROM g_stop_times st
                      WHERE st.stop_id NOT IN (SELECT stop_id FROM g_stops) GROUP BY 1 ORDER BY 2 DESC""")
    return checked, [finding("stop", sid, key=sid, n=int(n), value=int(n)) for sid, n in rows]


def s04_orphans(ctx):
    out = []
    stops = _q(ctx, """SELECT stop_id, stop_name FROM g_stops WHERE coalesce(location_type, '0') IN ('0', '')
                       AND stop_id NOT IN (SELECT stop_id FROM g_stop_times)""")
    out += [_stopf(ctx, "stop", s, name=n, file="stops.txt", key=s) for s, n in stops]
    routes = _q(ctx, "SELECT route_id, route_short_name FROM g_routes WHERE route_id NOT IN (SELECT route_id FROM g_trips)")
    out += [finding("route", r, n, route=r, line=n, file="routes.txt", key=r) for r, n in routes]
    cal = _q(ctx, """SELECT DISTINCT service_id FROM (SELECT service_id FROM g_calendar UNION SELECT service_id FROM g_calendar_dates)
                     WHERE service_id NOT IN (SELECT service_id FROM g_trips)""")
    out += [finding("service", c, c, file="calendar.txt", key=c) for (c,) in cal]
    checked = sum(_one(ctx, q) for q in ("SELECT count(*) FROM g_stops WHERE coalesce(location_type, '0') IN ('0', '')",
                                         "SELECT count(*) FROM g_routes",
                                         "SELECT count(DISTINCT service_id) FROM (SELECT service_id FROM g_calendar UNION SELECT service_id FROM g_calendar_dates)"))
    return checked, out


def s05_stop_names(ctx):
    checked = _one(ctx, "SELECT count(*) FROM g_stops WHERE coalesce(location_type, '0') IN ('0', '1', '2', '')")
    rows = _q(ctx, """SELECT stop_id FROM g_stops WHERE coalesce(location_type, '0') IN ('0', '1', '2', '')
                      AND (stop_name IS NULL OR trim(stop_name) = '')""")
    return checked, [_stopf(ctx, "stop", s, key=s) for (s,) in rows]


def s06_coordinates(ctx):
    checked = _one(ctx, "SELECT count(*) FROM g_stops WHERE coalesce(location_type, '0') IN ('0', '1', '2', '')")
    rows = _q(ctx, """SELECT stop_id, stop_name, stop_lat, stop_lon FROM g_stops
                      WHERE coalesce(location_type, '0') IN ('0', '1', '2', '') AND (
                        try_cast(stop_lat AS DOUBLE) IS NULL OR try_cast(stop_lon AS DOUBLE) IS NULL
                        OR (try_cast(stop_lat AS DOUBLE) = 0 AND try_cast(stop_lon AS DOUBLE) = 0)
                        OR try_cast(stop_lat AS DOUBLE) NOT BETWEEN 47 AND 56 OR try_cast(stop_lon AS DOUBLE) NOT BETWEEN 5 AND 16)""")
    # raw values only: invalid coordinates are never placed on the map
    return checked, [finding("stop", s, n, key=s, rawlat=la or "–", rawlon=lo or "–") for s, n, la, lo in rows]


def s07_dhid(ctx):
    out = []
    rows = _q(ctx, "SELECT stop_id, parent_station, location_type FROM g_stops")
    n_g = 0
    for sid, parent, _lt in rows:
        sid = sid or ""
        if DHID_G.match(sid):
            n_g += 1                       # known feed convention: counted, not a finding
            continue
        if not DHID.match(sid):
            code = "double_suffix" if sid.endswith("_G_G") else "no_dhid" if not sid.startswith("de:") else "format"
            out.append(_stopf(ctx, "stop", sid, key=sid, issue_code=code))
        elif parent and DHID.match(parent) and ":".join(sid.split(":")[:3]) != ":".join(parent.split(":")[:3]):
            out.append(_stopf(ctx, "stop", sid, key=sid, issue_code="parent", parent=parent))
    # district code of the DHID against the district of the municipality containing the coordinate
    for hid, m in ctx.halt_meta.items():
        k = hid.split(":")[1] if hid.count(":") >= 2 else None
        if m.get("ags") and k and m["ags"][:5] != k:
            out.append(_haltf(ctx, "halt", hid, key=hid, issue_code="district", dk=k, gk=m["ags"][:5]))
    ctx.facts["dhid_suffix_g"] = n_g
    return len(rows) + len(ctx.halt_meta), out


def s08_duplicate_stops(ctx):
    from scipy.spatial import cKDTree
    rows = _q(ctx, "SELECT halt_id, halt_name, lat, lon FROM wh.t_halts WHERE lat IS NOT NULL")
    if len(rows) < 2:
        return len(rows), []
    lat0 = np.radians(np.mean([r[2] for r in rows]))
    xy = np.array([[r[3] * 111320 * np.cos(lat0), r[2] * 110540] for r in rows])
    norm = [re.sub(r"[^a-z0-9]", "", (r[1] or "").lower().replace("ß", "ss")) for r in rows]
    tree = cKDTree(xy)
    out = []
    for i, j in sorted(tree.query_pairs(150)):
        d = float(np.hypot(*(xy[i] - xy[j])))
        if d <= 25 or (norm[i] and norm[i] == norm[j]):
            a, b = rows[i], rows[j]
            f = _haltf(ctx, "halt_pair", f"{a[0]}|{b[0]}", name=a[1], key=a[0], key2=b[0], name2=b[1], dist=round(d))
            f["val"] = round(d)
            out.append(f)
    return len(rows), out


# ====================================================================== timetable
def _times(ctx):
    """Parsed stop times (once per run)."""
    if not getattr(ctx, "_times_ready", False):
        ctx.con.execute("""CREATE OR REPLACE TEMP TABLE q_st AS
            SELECT trip_id, stop_id, try_cast(stop_sequence AS INTEGER) AS seq, pickup_type,
                   arrival_time AS arr_raw, departure_time AS dep_raw, gsec(arrival_time) AS arr, gsec(departure_time) AS dep
            FROM g_stop_times""")
        ctx._times_ready = True


def f01_times(ctx):
    _times(ctx)
    checked = _one(ctx, "SELECT count(*) FROM q_st")
    rows = _q(ctx, """
        WITH o AS (SELECT *, lag(coalesce(dep, arr)) OVER (PARTITION BY trip_id ORDER BY seq) AS prev_dep FROM q_st),
        bad AS (
          SELECT trip_id, seq, CASE
              WHEN (arr_raw IS NOT NULL AND arr IS NULL) OR (dep_raw IS NOT NULL AND dep IS NULL) THEN 'unreadable'
              WHEN dep < arr THEN 'dep_before_arr'
              WHEN coalesce(arr, dep) < prev_dep THEN 'arr_before_prev_dep'
              WHEN greatest(coalesce(arr, 0), coalesce(dep, 0)) >= 48 * 3600 THEN 'beyond_48h' END AS issue
          FROM o)
        SELECT b.trip_id, min(b.seq), arg_min(b.issue, b.seq), count(*), t.route_id
        FROM bad b JOIN g_trips t USING (trip_id) WHERE issue IS NOT NULL GROUP BY b.trip_id, t.route_id ORDER BY 4 DESC""")
    out = []
    for trip, seq, issue, n, rid in rows:
        r = _route(ctx, rid)
        out.append(finding("trip", trip, r.get("line"), route=rid, line=r.get("line"), agency=r.get("agency"),
                           key=trip, seq=int(seq), issue_code=issue, n=int(n), value=int(n)))
    return checked, out


def f02_sequence(ctx):
    _times(ctx)
    out = []
    for trip, seq, n in _q(ctx, "SELECT trip_id, seq, count(*) FROM q_st GROUP BY 1, 2 HAVING count(*) > 1"):
        out.append(finding("trip", trip, key=trip, issue_code="dup_seq", seq=seq, n=int(n)))
    for trip, n in _q(ctx, """SELECT t.trip_id, count(s.trip_id) FROM g_trips t LEFT JOIN q_st s USING (trip_id)
                              GROUP BY 1 HAVING count(s.trip_id) < 2"""):
        out.append(finding("trip", trip, key=trip, issue_code="lt2", n=int(n)))
    for f in out:
        rid = ctx.trip_route.get(f["k"])
        r = _route(ctx, rid)
        f.update({k: v for k, v in (("rt", rid), ("ln", r.get("line")), ("ag", r.get("agency"))) if v})
    return _one(ctx, "SELECT count(*) FROM g_trips"), out


def f03_calendar(ctx):
    fs, fe = _q(ctx, "SELECT feed_start_date, feed_end_date FROM g_feed_info LIMIT 1")[0]
    out = []
    for sid, s, e in _q(ctx, "SELECT service_id, start_date, end_date FROM g_calendar"):
        ds, de_ = _d(s), _d(e)
        if ds is None or de_ is None:
            out.append(finding("service", sid, sid, key=sid, issue_code="bad_date"))
        elif ds > de_:
            out.append(finding("service", sid, sid, key=sid, issue_code="start_after_end"))
    for sid, et, n in _q(ctx, """SELECT service_id, exception_type, count(*) FROM g_calendar_dates
                                 WHERE coalesce(exception_type, '') NOT IN ('1', '2') GROUP BY 1, 2"""):
        out.append(finding("service", sid, sid, key=sid, issue_code="exception_type", value=et or "", n=int(n)))
    for sid, n in _q(ctx, """SELECT service_id, count(*) FROM g_calendar_dates
                             WHERE try_strptime(date, '%Y%m%d') IS NULL GROUP BY 1"""):
        out.append(finding("service", sid, sid, key=sid, issue_code="bad_date", n=int(n)))
    if _d(fs) and _d(fe):
        never = _q(ctx, f"""
            WITH days AS (SELECT CAST(d AS DATE) AS d FROM range(DATE '{_d(fs)}', DATE '{_d(fe)}' + INTERVAL 1 DAY, INTERVAL 1 DAY) t(d)),
            base AS (SELECT c.service_id, days.d FROM g_calendar c JOIN days
                       ON days.d BETWEEN try_strptime(c.start_date, '%Y%m%d') AND try_strptime(c.end_date, '%Y%m%d')
                      AND (CASE dayofweek(days.d) WHEN 0 THEN c.sunday WHEN 1 THEN c.monday WHEN 2 THEN c.tuesday
                           WHEN 3 THEN c.wednesday WHEN 4 THEN c.thursday WHEN 5 THEN c.friday ELSE c.saturday END) = '1'),
            adds AS (SELECT service_id, CAST(try_strptime(date, '%Y%m%d') AS DATE) AS d FROM g_calendar_dates WHERE exception_type = '1'),
            rems AS (SELECT service_id, CAST(try_strptime(date, '%Y%m%d') AS DATE) AS d FROM g_calendar_dates WHERE exception_type = '2'),
            act AS (SELECT * FROM (SELECT * FROM base UNION SELECT * FROM adds) EXCEPT SELECT * FROM rems)
            SELECT DISTINCT s.service_id FROM (SELECT service_id FROM g_calendar UNION SELECT service_id FROM g_calendar_dates) s
            WHERE s.service_id NOT IN (SELECT service_id FROM act WHERE d BETWEEN DATE '{_d(fs)}' AND DATE '{_d(fe)}')""")
        out += [finding("service", sid, sid, key=sid, issue_code="no_day") for (sid,) in never]
    checked = _one(ctx, "SELECT count(DISTINCT service_id) FROM (SELECT service_id FROM g_calendar UNION SELECT service_id FROM g_calendar_dates)")
    return checked, out


def _d(s):
    try:
        return datetime.strptime(str(s), "%Y%m%d").date()
    except (TypeError, ValueError):
        return None


def f04_required(ctx):
    checks = [
        ("agency.txt", "g_agency", "agency_id", ["agency_name", "agency_url", "agency_timezone"]),
        ("routes.txt", "g_routes", "route_id", ["route_type"]),
        ("trips.txt", "g_trips", "trip_id", ["route_id", "service_id", "trip_id"]),
        ("stop_times.txt", "g_stop_times", "trip_id", ["stop_sequence", "stop_id"]),
        ("feed_info.txt", "g_feed_info", "feed_publisher_name", ["feed_publisher_name", "feed_lang"]),
    ]
    out, checked = [], 0
    for file, view, key, fields in checks:
        for fld in fields:
            checked += _one(ctx, f"SELECT count(*) FROM {view}")
            for k, n in _q(ctx, f"SELECT coalesce({key}, '?'), count(*) FROM {view} WHERE {fld} IS NULL OR trim({fld}) = '' GROUP BY 1 LIMIT 200"):
                out.append(finding("record", f"{file}:{fld}:{k}", file=file, field=fld, key=k, n=int(n)))
    for rid in _q(ctx, """SELECT route_id FROM g_routes WHERE coalesce(trim(route_short_name), '') = ''
                          AND coalesce(trim(route_long_name), '') = ''"""):
        out.append(finding("route", rid[0], file="routes.txt", field="route_short_name|route_long_name", key=rid[0]))
    _times(ctx)
    for trip, which in _q(ctx, """
            WITH e AS (SELECT trip_id, seq, arr_raw, dep_raw, row_number() OVER (PARTITION BY trip_id ORDER BY seq) AS rn,
                              count(*) OVER (PARTITION BY trip_id) AS cnt FROM q_st)
            SELECT trip_id, CASE WHEN rn = 1 THEN 'first' ELSE 'last' END FROM e
            WHERE (rn = 1 OR rn = cnt) AND (coalesce(trim(arr_raw), '') = '' OR coalesce(trim(dep_raw), '') = '')"""):
        out.append(finding("record", f"stop_times.txt:time:{trip}:{which}", file="stop_times.txt",
                           field=f"arrival_time/departure_time ({which})", key=trip))
    return checked, out


def f05_gaps(ctx):
    rows = _q(ctx, """SELECT route_id, line, agency_name, direction_key, headsign, ref_halt_id, median_gap_nvz_min, max_gap_nvz_min
                      FROM wh.mart_t_route_dir WHERE day_type = 'werktag' AND NOT is_on_demand AND n_dep_nvz >= 6
                      AND median_gap_nvz_min IS NOT NULL""")
    out = []
    for rid, line, ag, dk, hs, ref, med, mx in rows:
        if mx is not None and mx > 60 and mx > 3 * med:
            f = _haltf(ctx, "route_dir", ref, name=None, route=rid, line=line, agency=ag, headsign=hs,
                       gap=round(mx), median=round(med, 1), value=round(mx))
            f["k"] = f"{rid}|{dk}"
            out.append(f)
    return len(rows), out


BUS = "(rt = 3 OR rt BETWEEN 700 AND 716)"
RAIL = "(rt = 2 OR rt BETWEEN 100 AND 117)"
TRAM = "(rt = 0 OR rt BETWEEN 900 AND 906)"


def f06_operating(ctx):
    _times(ctx)
    rows = _q(ctx, f"""
        WITH t AS (SELECT s.trip_id, min(coalesce(s.dep, s.arr)) AS t0, max(coalesce(s.arr, s.dep)) AS t1
                   FROM q_st s GROUP BY 1),
        j AS (SELECT t.*, tr.route_id, try_cast(r.route_type AS INTEGER) AS rt FROM t JOIN g_trips tr USING (trip_id)
              JOIN g_routes r USING (route_id))
        SELECT trip_id, route_id, t0, t1, CASE WHEN {BUS} AND t1 - t0 > 4 * 3600 THEN 'long' ELSE 'late' END
        FROM j WHERE ({BUS} OR {TRAM}) AND (t1 - t0 > 4 * 3600 OR t1 >= 30 * 3600) ORDER BY t1 - t0 DESC""")
    out = []
    for trip, rid, t0, t1, issue in rows:
        r = _route(ctx, rid)
        out.append(finding("trip", trip, r.get("line"), route=rid, line=r.get("line"), agency=r.get("agency"), key=trip,
                           issue_code=issue, hours=round((t1 - t0) / 3600, 1), end=_hms(t1), value=round((t1 - t0) / 60)))
    return _one(ctx, "SELECT count(*) FROM g_trips"), out


def _hms(s):
    return None if s is None else f"{int(s) // 3600:02d}:{int(s) % 3600 // 60:02d}"


def f07_speed(ctx):
    _times(ctx)
    rows = _q(ctx, f"""
        WITH o AS (SELECT trip_id, stop_id, seq, coalesce(dep, arr) AS t_dep,
                          lead(stop_id) OVER w AS next_stop, lead(coalesce(arr, dep)) OVER w AS t_arr
                   FROM q_st WINDOW w AS (PARTITION BY trip_id ORDER BY seq)),
        seg AS (SELECT o.*, tr.route_id, try_cast(r.route_type AS INTEGER) AS rt,
                       hav(try_cast(a.stop_lat AS DOUBLE), try_cast(a.stop_lon AS DOUBLE),
                           try_cast(b.stop_lat AS DOUBLE), try_cast(b.stop_lon AS DOUBLE)) AS km
                FROM o JOIN g_trips tr USING (trip_id) JOIN g_routes r USING (route_id)
                JOIN g_stops a ON a.stop_id = o.stop_id JOIN g_stops b ON b.stop_id = o.next_stop
                WHERE o.next_stop IS NOT NULL AND o.t_arr IS NOT NULL AND o.t_dep IS NOT NULL),
        sp AS (SELECT *, km / (greatest(t_arr - t_dep, 60) / 3600.0) AS kmh,
                      CASE WHEN {RAIL} THEN 250 WHEN {TRAM} THEN 100 ELSE 120 END AS lim FROM seg)
        SELECT route_id, stop_id, next_stop, count(*), max(kmh), any_value(km), min(greatest(t_arr - t_dep, 60))
        FROM sp WHERE kmh > lim GROUP BY 1, 2, 3 ORDER BY 5 DESC""")
    checked = _one(ctx, "SELECT count(*) FROM q_st")
    out = []
    for rid, a, b, n, kmh, km, dt in rows:
        r = _route(ctx, rid)
        f = _stopf(ctx, "segment", a, route=rid, line=r.get("line"), agency=r.get("agency"),
                   name2=_stop(ctx, b).get("name", b), key2=b, n=int(n), speed=round(kmh), dist=round(km, 2),
                   min=round(dt / 60, 1), value=round(kmh))
        f["k"] = f"{rid}|{a}|{b}"
        out.append(f)
    return checked, out


def f08_direction(ctx):
    out = []
    rows = _q(ctx, """
        WITH s AS (SELECT trip_id, string_agg(stop_id, '>' ORDER BY try_cast(stop_sequence AS INTEGER)) AS seq
                   FROM g_stop_times GROUP BY 1)
        SELECT t.route_id, md5(s.seq), list(DISTINCT t.direction_id ORDER BY t.direction_id), count(*)
        FROM g_trips t JOIN s USING (trip_id) GROUP BY 1, 2 HAVING count(DISTINCT coalesce(t.direction_id, '')) > 1""")
    for rid, h, dirs, n in rows:
        r = _route(ctx, rid)
        out.append(finding("route", f"{rid}|{h[:8]}", r.get("line"), route=rid, line=r.get("line"), agency=r.get("agency"),
                           issue_code="dir_same_sequence", dirs="/".join(str(d) for d in dirs), n=int(n)))
    for ag, sn, types in _q(ctx, """SELECT agency_id, route_short_name, list(DISTINCT route_type ORDER BY route_type) FROM g_routes
                                    WHERE coalesce(route_short_name, '') <> '' GROUP BY 1, 2 HAVING count(DISTINCT route_type) > 1"""):
        out.append(finding("route", f"{ag}|{sn}", sn, line=sn, agency=ctx.agency_name.get(ag, ag),
                           issue_code="types_same_line", types="/".join(types)))
    return _one(ctx, "SELECT count(*) FROM g_trips"), out


def f09_route_type(ctx):
    rows = _q(ctx, """SELECT r.route_id, r.route_short_name, r.route_type, a.agency_name FROM g_routes r
                      LEFT JOIN g_agency a USING (agency_id)""")
    out = []
    for rid, sn, rt, ag in rows:
        try:
            v = int(rt)
        except (TypeError, ValueError):
            v = None
        if v not in VALID_ROUTE_TYPES:
            out.append(finding("route", rid, sn, route=rid, line=sn, agency=ag, value=rt, issue_code="invalid"))
        elif 100 <= v <= 117 and ag and re.search(r"bus", ag, re.I):
            out.append(finding("route", rid, sn, route=rid, line=sn, agency=ag, value=rt, issue_code="rail_at_bus_operator"))
    return len(rows), out


def f10_duplicate_trips(ctx):
    rows = _q(ctx, """
        WITH s AS (SELECT trip_id, md5(string_agg(stop_id || '@' || coalesce(arrival_time, '') || '/' || coalesce(departure_time, ''), ';'
                                       ORDER BY try_cast(stop_sequence AS INTEGER))) AS sig,
                          min(departure_time) AS start FROM g_stop_times GROUP BY 1)
        SELECT t.route_id, list(t.trip_id ORDER BY t.trip_id), min(s.start), count(*)
        FROM g_trips t JOIN s USING (trip_id) GROUP BY t.route_id, t.direction_id, t.service_id, s.sig HAVING count(*) > 1""")
    out = []
    for rid, trips, start, n in rows:
        r = _route(ctx, rid)
        f = finding("trip", trips[0], r.get("line"), route=rid, line=r.get("line"), agency=r.get("agency"),
                    key=", ".join(trips[:4]) + (" …" if len(trips) > 4 else ""), n=int(n), start=start, value=int(n))
        out.append(f)
    return _one(ctx, "SELECT count(*) FROM g_trips"), out


def f11_coverage(ctx):
    """Suspected delivery gaps (not confirmed service outages).

    (a) all trips per date below 60 % of the median of the same weekday;
    (b) per operator: days below 60 % of the operator's 90 % quantile of the same
        weekday (only weekdays whose 90 % quantile is at least 20 trips), grouped into
        periods (a gap of at most one unremarkable day continues a period); a period
        is reported from 3 remarkable service days on. Flagged days and the calendar
        span of the period are reported separately.
    """
    rows = _q(ctx, """WITH c AS (SELECT service_date, dow, n_trips, median(n_trips) OVER (PARTITION BY dow) AS med FROM wh.t_feed_coverage)
                      SELECT service_date, dow, n_trips, med FROM c WHERE n_trips < 0.6 * med ORDER BY service_date""")
    n = _one(ctx, "SELECT count(*) FROM wh.t_feed_coverage")
    out = [finding("day", str(d)[:10], str(d)[:10], key=str(d)[:10], issue_code="day_low", n=int(t), median=round(m), value=int(t))
           for d, w, t, m in rows]
    ag = _q(ctx, """
        WITH days AS (SELECT DISTINCT service_date FROM wh.t_feed_coverage),
        per AS (SELECT r.agency_id, sd.service_date, count(*) AS n FROM wh.t_service_days sd
                JOIN g_trips t USING (service_id) JOIN g_routes r USING (route_id) GROUP BY 1, 2),
        grid AS (SELECT a.agency_id, d.service_date, dayofweek(d.service_date) AS dow, coalesce(p.n, 0) AS n
                 FROM (SELECT DISTINCT agency_id FROM per) a CROSS JOIN days d LEFT JOIN per p USING (agency_id, service_date)),
        m AS (SELECT *, quantile_cont(n, 0.9) OVER (PARTITION BY agency_id, dow) AS p90 FROM grid)
        SELECT agency_id, service_date, n, p90 FROM m WHERE p90 >= 20 AND n < 0.6 * p90 ORDER BY agency_id, service_date""")
    run = None
    for a, d, cnt, p90 in ag + [(None, None, None, None)]:
        d = d.date() if hasattr(d, "date") else d
        if run and a == run["a"] and d is not None and (d - run["end"]).days <= 2:
            run["end"], run["days"] = d, run["days"] + 1
            run["lo"], run["hi"] = min(run["lo"], cnt), max(run["hi"], cnt)
            run["p_lo"], run["p_hi"] = min(run["p_lo"], p90), max(run["p_hi"], p90)
            continue
        if run and run["days"] >= 3:
            name = ctx.agency_name.get(run["a"], run["a"])
            span = (run["end"] - run["start"]).days + 1
            out.append(finding("agency_range", f"{run['a']}|{run['start']}", name, agency=name, key=f"{run['start']} – {run['end']}",
                               start=str(run["start"]), end=str(run["end"]), days=run["days"], span=span,
                               low=int(run["lo"]), high=int(run["hi"]), ref_low=round(run["p_lo"]), ref_high=round(run["p_hi"]),
                               issue_code="agency_gap", value=run["days"]))
        run = ({"a": a, "start": d, "end": d, "days": 1, "lo": cnt, "hi": cnt, "p_lo": p90, "p_hi": p90}
               if a is not None else None)
    return n, out


def f12_no_boarding(ctx):
    _times(ctx)
    rows = _q(ctx, """
        WITH e AS (SELECT trip_id, seq, pickup_type, max(seq) OVER (PARTITION BY trip_id) AS last FROM q_st)
        SELECT e.trip_id, t.route_id FROM e JOIN g_trips t USING (trip_id) WHERE e.seq < e.last
        GROUP BY 1, 2 HAVING bool_and(coalesce(e.pickup_type, '0') = '1')""")
    out = []
    for trip, rid in rows:
        r = _route(ctx, rid)
        out.append(finding("trip", trip, r.get("line"), route=rid, line=r.get("line"), agency=r.get("agency"), key=trip))
    return _one(ctx, "SELECT count(*) FROM g_trips"), out


# ====================================================================== pipeline
def p01_timeliness(ctx):
    ver, fe = _q(ctx, "SELECT feed_version, feed_end_date FROM g_feed_info LIMIT 1")[0]
    out = []
    today = ctx.now.date()
    exp = None
    try:
        exp = datetime.fromisoformat(str(ver)[:19]).date()
    except ValueError:
        out.append(finding("feed", "feed_version", issue_code="no_export_date", value=ver))
    if exp:
        age = (today - exp).days
        ctx.facts["export_age_days"] = age
        ctx.facts["export_date"] = exp.isoformat()
        if age > 14:
            out.append(finding("feed", "export_age", issue_code="old_export", days=age, value=age))
    end = _d(fe)
    if end:
        rest = (end - today).days
        ctx.facts["validity_days_left"] = rest
        ctx.facts["feed_end"] = end.isoformat()
        if rest < 30:
            out.append(finding("feed", "validity", issue_code="ends_soon", days=rest, value=rest))
    return 2, out


def p02_completeness(ctx):
    out, checked = [], 0
    man = ctx.manifest or {}
    counts = {"stops": "g_stops", "stop_times": "g_stop_times", "trips": "g_trips", "routes": "g_routes", "agencies": "g_agency"}
    for k, view in counts.items():
        if k in man:
            checked += 1
            n = _one(ctx, f"SELECT count(*) FROM {view}")
            if int(man[k]) != n:
                out.append(finding("file", k, issue_code="manifest", file=k, expected=int(man[k]), actual=int(n)))
    if ctx.has_wh:
        pairs = [("stop_times", "SELECT count(*) FROM g_stop_times", "SELECT count(*) FROM wh.t_stop_events"),
                 ("trips", "SELECT count(*) FROM g_trips", "SELECT count(*) FROM wh.t_trips"),
                 ("routes", "SELECT count(*) FROM g_routes", "SELECT count(*) FROM wh.t_routes"),
                 ("stops (location_type 0)", "SELECT count(*) FROM g_stops WHERE coalesce(location_type, '0') IN ('0', '')",
                  "SELECT count(*) FROM wh.t_stops")]
        for name, a, b in pairs:
            checked += 1
            na, nb = _one(ctx, a), _one(ctx, b)
            if na != nb:
                out.append(finding("file", f"wh:{name}", issue_code="warehouse", file=name, expected=int(na), actual=int(nb)))
        nst = _one(ctx, "SELECT count(*) FROM g_stops WHERE location_type IN ('1', '2', '3', '4')")
        ctx.facts["stations_entrances"] = int(nst)
    if ctx.archive and ctx.archive.exists():
        with zipfile.ZipFile(ctx.archive) as z:
            names = {i.filename: i.file_size for i in z.infolist()}
        have = {p.name for p in ctx.raw_dir.glob("*.txt")}
        for name, size in sorted(names.items()):
            checked += 1
            if name.endswith(".txt") and name not in have and not name.startswith("exp_"):
                out.append(finding("file", f"archive:{name}", issue_code="not_extracted", file=name,
                                   mb=round(size / 1e6, 1)))
    else:
        ctx.facts["archive"] = "missing"
    return checked, out


def p03_schema(ctx):
    out, schema = [], {}
    for p in sorted(ctx.raw_dir.glob("*.txt")):
        with p.open(encoding="utf-8-sig") as fh:
            cols = [c.strip().strip('"') for c in fh.readline().strip().split(",")]
        schema[p.name] = cols
        for c in REQUIRED_COLUMNS.get(p.name, []):
            if c not in cols:
                out.append(finding("file", f"{p.name}:{c}", file=p.name, issue_code="missing_column", column=c))
    for name in REQUIRED_COLUMNS:
        if name not in schema:
            out.append(finding("file", f"{name}:file", file=name, issue_code="missing_file"))
    prev = (ctx.previous or {}).get("schema") or {}
    for name, cols in schema.items():
        if name in prev and prev[name] != cols:
            added = [c for c in cols if c not in prev[name]]
            removed = [c for c in prev[name] if c not in cols]
            out.append(finding("file", f"{name}:changed", file=name, issue_code="schema_changed",
                               added=", ".join(added) or "–", removed=", ".join(removed) or "–"))
    ctx.facts["schema"] = schema
    ctx.facts["schema_baseline"] = not prev
    return len(schema), out


def p04_steps(ctx):
    out, steps = [], []

    def step(sid, ok, when=None, detail=None):
        steps.append({"step": sid, "ok": bool(ok), "at": when, "detail": detail})
        if not ok:
            out.append(finding("step", sid, step=sid, issue_code="missing"))

    mf = ctx.raw_dir / "region_manifest.json"
    step("extract", mf.exists() and (ctx.manifest or {}).get("stops", 0) > 0, _mtime(mf),
         (ctx.manifest or {}).get("source_archive"))
    if ctx.has_wh:
        n = _one(ctx, "SELECT count(*) FROM wh.t_stop_events")
        step("warehouse", n and n > 0, _mtime(ctx.db_path), f"{n} stop events")
    else:
        step("warehouse", False)
    step("population", bool(ctx.payload and ctx.payload.get("einwohner")) and ctx.grid_path.exists(), _mtime(ctx.grid_path))
    exp = ctx.dashboard_dir / "oepnv.json"
    step("export", exp.exists() and bool(ctx.payload), (ctx.payload or {}).get("meta", {}).get("erzeugt"))
    sim = ctx.dashboard_dir / "sim" / "ingobility_sim.json"
    step("simulator", sim.exists(), _mtime(sim))
    qa = ctx.dashboard_dir / "qa.json"
    step("tests", qa.exists(), _mtime(qa))
    ctx.facts["steps"] = steps
    return len(steps), out


def _mtime(p: Path):
    try:
        return datetime.fromtimestamp(Path(p).stat().st_mtime).isoformat(timespec="seconds")
    except OSError:
        return None


def p05_lineage(ctx):
    out = []
    man = ctx.manifest or {}
    if not man.get("source_archive"):
        out.append(finding("meta", "manifest.source_archive", issue_code="missing", field="source_archive"))
    pub, ver = (_q(ctx, "SELECT feed_publisher_name, feed_version FROM g_feed_info LIMIT 1") or [(None, None)])[0]
    for fld, v in (("feed_publisher_name", pub), ("feed_version", ver)):
        if not v:
            out.append(finding("meta", f"feed_info.{fld}", issue_code="missing", field=fld))
    q = json.dumps((ctx.payload or {}).get("meta", {}).get("quellen", ""), ensure_ascii=False)
    for lic in ("CC BY", "dl-de/by"):
        if lic not in q:
            out.append(finding("meta", f"licence:{lic}", issue_code="licence", field=lic))
    ctx.facts["lineage"] = {"source_archive": man.get("source_archive"), "publisher": pub, "feed_version": ver}
    return 5, out


def p06_reproducibility(ctx):
    p = ctx.payload or {}
    k = p.get("kpis", {})
    out, checked = [], 0

    def cmp(name, recomputed, published):
        nonlocal checked
        checked += 1
        if isinstance(recomputed, (int, float)) and isinstance(published, (int, float)):
            same = round(float(recomputed), 6) == round(float(published), 6)
        else:
            same = recomputed is not None and recomputed == published
        if not same:
            out.append(finding("kpi", name, issue_code="mismatch", kpi=name, recomputed=recomputed, published=published))

    for d in ("werktag", "samstag", "sonntag"):
        cmp(f"dep_{d}", _one(ctx, f"SELECT sum(dep_{d}) FROM wh.mart_t_kreis"), k.get(f"dep_{d}"))
    cmp("n_halts", _one(ctx, "SELECT count(*) FROM wh.mart_t_halt"), k.get("n_halts"))
    gem = p.get("gemeinden") or []
    if gem and p.get("einwohner"):
        cmp("einwohner", sum(g.get("einwohner_zensus", 0) for g in gem), p["einwohner"].get("einwohner_zensus"))
    sim = ctx.dashboard_dir / "sim" / "ingobility_sim.json"
    if sim.exists():
        pkg = json.loads(sim.read_text(encoding="utf-8"))
        h = hashlib.sha256(json.dumps({x: pkg[x] for x in ("cells", "halts", "patterns")}, sort_keys=True).encode()).hexdigest()[:16]
        cmp("sim.data_hash", h, pkg["meta"].get("data_hash"))
    return checked, out


def p07_checksums(ctx):
    sums = {}
    for p in sorted(ctx.raw_dir.glob("*.txt")):
        hsh = hashlib.sha256()
        with p.open("rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                hsh.update(chunk)
        sums[p.name] = hsh.hexdigest()
    prev = (ctx.previous or {}).get("checksums") or {}
    out = []
    for name, s in sums.items():
        if name in prev and prev[name] != s:
            out.append(finding("file", f"{name}:sha", file=name, issue_code="sha_changed", old=prev[name][:12], new=s[:12]))
    ctx.facts["checksums"] = sums
    ctx.facts["data_version"] = hashlib.sha256("".join(f"{k}:{v}" for k, v in sums.items()).encode()).hexdigest()[:16]
    return len(sums), out


# ====================================================================== supply (not data errors)
def v01_no_departure(ctx):
    hs = (ctx.payload or {}).get("haltestellen") or []
    out = [_haltf(ctx, "halt", h["halt_id"], issue_code=h["klasse_key"], on_demand=int(h.get("dep_bedarf_werktag") or 0),
                  sa=int(h.get("dep_samstag") or 0), so=int(h.get("dep_sonntag") or 0))
           for h in hs if h.get("klasse_key") in ("keine_abfahrt", "nur_bedarf")]
    return len(hs), out


def v02_below_threshold(ctx):
    hs = (ctx.payload or {}).get("haltestellen") or []
    out = [_haltf(ctx, "halt", h["halt_id"], issue_code="below_city" if h.get("kreis") == "09161" else "below_rural",
                  dep=int(h.get("dep_werktag") or 0), iv=h.get("kursintervall_nvz_min"), value=int(h.get("dep_werktag") or 0))
           for h in hs if h.get("klasse_key") == "unter_grenzwert"]
    return len(hs), out


# ------------------------------------------------------------------ realtime (aggregates in dashboard/rt/rt.json)
def _rt_sources(ctx):
    return [x for x in (ctx.rt or {}).get("sources", []) if (x.get("polls") or {}).get("total")]


def _rt_live(src):
    """Live polls only: replays of stored feeds are never checked as recorded polls."""
    return [p for p in src.get("poll_log", []) if not p.get("is_replay")]


def _rt_none(de, en):
    """No basis for the check: the rule is not executable and must not count as passed."""
    raise NotExecutable(de, en)


def _ts(v):
    try:
        return datetime.fromisoformat(str(v))
    except ValueError:
        return None


def r01_timeliness(ctx):
    limit = (ctx.rt.get("meta") or {}).get("max_age_seconds") or 90
    n, out = 0, []
    for src in _rt_sources(ctx):
        for p in _rt_live(src):
            if p.get("outcome") != "ok":
                continue
            n += 1
            if p.get("age_s") is not None and p["age_s"] > limit:
                out.append(finding("poll", f"{src['id']}|{p['at']}", src.get("label"), source=src["id"], age=round(p["age_s"]),
                                   limit=limit, issue_code="rt_header_age", value=round(p["age_s"])))
        last = _ts((src.get("last_ok") or {}).get("at"))
        if last:
            now = ctx.now if ctx.now.tzinfo else ctx.now.astimezone()
            hours = (now - last).total_seconds() / 3600
            ctx.facts.setdefault("rt_last_poll", {})[src["id"]] = last.isoformat()
            if hours > 24:
                out.append(finding("source", src["id"], src.get("label"), source=src["id"], hours=round(hours, 1),
                                   at=last.isoformat(timespec="minutes"), issue_code="rt_last_poll", value=round(hours, 1)))
    if not n:
        _rt_none("Kein erfolgreicher Live-Abruf vorhanden.", "No successful live poll available.")
    return n, out


def r02_matching(ctx):
    n, out = 0, []
    for src in _rt_sources(ctx):
        for p in _rt_live(src):
            cand, exact = p.get("regional_candidates"), p.get("regional_exact")
            if p.get("outcome") != "ok" or not cand:
                continue
            n += 1
            share = exact / cand
            if share < 0.95:
                out.append(finding("poll", f"{src['id']}|{p['at']}", src.get("label"), source=src["id"], exact=exact,
                                   candidates=cand, share=round(100 * share, 1), issue_code="rt_match", value=round(100 * share, 1)))
    if not n:
        _rt_none("Kein Live-Abruf mit Meldungen mit VGI-Bezug vorhanden.", "No live poll with messages referring to the VGI area.")
    return n, out


def r03_coverage(ctx):
    n, out = 0, []
    for src in _rt_sources(ctx):
        for sn in src.get("snapshots", []):
            if not sn.get("running"):
                continue
            n += 1
            share = sn["observed_running"] / sn["running"]
            if share < 0.8:
                out.append(finding("snapshot", f"{src['id']}|{sn['feed_at']}|{sn['mode']}", src.get("label"), source=src["id"],
                                   mode=sn["mode"], observed=sn["observed_running"], running=sn["running"],
                                   share=round(100 * share, 1), issue_code="rt_coverage", value=round(100 * share, 1)))
    if not n:
        _rt_none("Kein Live-Abruf mit passender Fahrplanversion des Sollstands vorhanden; ohne passenden Sollstand keine Abdeckungsquote.",
                 "No live poll matching the schedule version; without a matching schedule there is no coverage rate.")
    return n, out


def r04_predictions(ctx):
    # checked = comparable pairs of feed states for the same stop event (same schedule version);
    # contradictions within one feed state are reported whenever they occur
    n, out = 0, []
    for src in _rt_sources(ctx):
        n += src.get("jump_pairs") or 0
        if src.get("conflicts"):
            out.append(finding("source", f"{src['id']}|conflicts", src.get("label"), source=src["id"], n=src["conflicts"],
                               issue_code="rt_conflict", value=src["conflicts"]))
        for j in src.get("jumps", []):
            out.append(finding("trip", f"{src['id']}|{j['service_day']}|{j['trip_id']}", j.get("line"), line=j.get("line"),
                               source=src["id"], minutes=round(j["max_change_s"] / 60), events=j["events"],
                               issue_code="rt_jump", value=round(j["max_change_s"] / 60)))
    if not n and not out:
        _rt_none("Prognosesprünge brauchen mindestens zwei vergleichbare Feed-Stände derselben Fahrt; keine vorhanden. "
                 "Widersprüche innerhalb eines Feed-Stands: keine.",
                 "Prediction jumps need at least two comparable feed states of the same trip; none available. "
                 "Contradictions within one feed state: none.")
    return n, out


def r05_cancellations(ctx):
    n, out = 0, []
    for src in _rt_sources(ctx):
        n += sum(m.get("observed", 0) for d in src.get("days", []) for m in (d.get("modes") or {}).values())
        for c in src.get("cancellations", []):
            status = "CANCELED" if c.get("canceled") else "DELETED"
            out.append(finding("trip", f"{src['id']}|{c['service_day']}|{c['trip_id']}", c.get("line"), line=c.get("line"),
                               agency=c.get("agency_name"), source=src["id"], status=status, day=c["service_day"],
                               issue_code="rt_canceled", value=1))
    if not n:
        _rt_none("Keine Fahrt mit Echtzeitmeldung in Live-Abrufen.", "No trip with a realtime message in live polls.")
    return n, out


def r06_outages(ctx):
    n, out = 0, []
    for src in _rt_sources(ctx):
        for p in _rt_live(src):
            n += 1
            if p.get("outcome") != "ok" or p.get("http_status") != 200 or p.get("freshness") != "fresh":
                out.append(finding("poll", f"{src['id']}|{p['at']}", src.get("label"), source=src["id"], at=str(p["at"])[:16],
                                   outcome=p.get("outcome"), http=p.get("http_status"), freshness=p.get("freshness"),
                                   issue_code="rt_outage", value=1))
    if not n:
        _rt_none("Kein Live-Abruf protokolliert.", "No live poll logged.")
    return n, out


def r07_interruptions(ctx):
    if (ctx.rt.get("meta") or {}).get("collector") != "scheduled":
        raise NotExecutable("Erfassung auf Anforderung: ohne planmäßigen Takt sind Abrufunterbrechungen nicht definiert.",
                            "Collection on demand: without a scheduled interval, fetch interruptions are not defined.")
    n, out = 0, []
    for src in _rt_sources(ctx):
        live = _rt_live(src)
        for a, b in zip(live, live[1:], strict=False):
            n += 1
            ta, tb, iv = _ts(a["at"]), _ts(b["at"]), b.get("interval_seconds") or src.get("configured_interval_s")
            if ta and tb and iv and (tb - ta).total_seconds() > 2 * iv:
                out.append(finding("poll", f"{src['id']}|{b['at']}", src.get("label"), source=src["id"],
                                   minutes=round((tb - ta).total_seconds() / 60), at=str(b["at"])[:16], interval=round(iv / 60),
                                   issue_code="rt_gap", value=round((tb - ta).total_seconds() / 60)))
    if not n:
        _rt_none("Weniger als zwei Live-Abrufe: kein Abstand prüfbar.", "Fewer than two live polls: no interval to check.")
    return n, out


# ------------------------------------------------------------------ timetable changes (dashboard/tt/tt.json)
TT_RUN = {"cutover_latest": ("Wechsel (neueste Ausgabe)", "change (latest edition)"),
          "revision": ("Lieferstand", "delivery revision"),
          "cutover_previous": ("Wechsel (Vorausgabe)", "change (previous edition)")}
TT_KIND = {"operator_schedule_discontinuity": ("Abbruch", "drop-out"), "large_operator_volume_shift": ("großer Sprung", "large shift")}


def _run(rid):
    de, en = TT_RUN.get(rid, (rid, rid))
    return {"run": de, "run_en": en}


def _tt_runs(ctx):
    return (ctx.tt or {}).get("runs", [])


def c01_delivery_gaps(ctx):
    n, groups = 0, {}
    for run in _tt_runs(ctx):
        for q in run.get("quality", []):
            n += 1
            for f in q.get("agency_flags", []):
                g = groups.setdefault((run["id"], f["agency"], f["issue"]), {"days": 0, "lo": [], "ref": [], "dates": []})
                g["days"] += 1
                g["lo"].append(min(f["old_trips"], f["new_trips"]))
                g["ref"].append(max(f["old_trips"], f["new_trips"]))
                g["dates"].append(q["new_date"])
    out = [finding("agency", f"{rid}|{agency}|{issue}", agency, agency=agency, **_run(rid), days=g["days"],
                   low=min(g["lo"]), high=max(g["lo"]), ref_low=min(g["ref"]), ref_high=max(g["ref"]),
                   issue_kind=TT_KIND.get(issue, (issue, issue))[0], issue_kind_en=TT_KIND.get(issue, (issue, issue))[1],
                   first=min(g["dates"]), last=max(g["dates"]), issue_code="tt_agency_gap", value=g["days"])
           for (rid, agency, issue), g in sorted(groups.items())]
    if not n:
        raise NotExecutable("Kein Tagespaar verglichen.", "No day pair compared.")
    return n, out


def c02_revisions(ctx):
    rev = [r for r in _tt_runs(ctx) if r.get("kind") == "delivery_revision"]
    if not rev:
        raise NotExecutable("Nur eine Fahrplanausgabe archiviert; Revisionen derselben Betriebstage sind nicht vergleichbar.",
                            "Only one timetable edition archived; revisions of the same service days cannot be compared.")
    n, out = 0, []
    for run in rev:
        old_ed = (run["old"].get("feed_version") or "")[:10]
        new_ed = (run["new"].get("feed_version") or "")[:10]
        for d in run.get("days", []):
            n += 1
            a, b = d["old_scheduled_trips"], d["new_scheduled_trips"]
            if a != b:
                out.append(finding("day", f"{run['id']}|{d['new_date']}", d["new_date"], day=d["new_date"], old=a, new=b,
                                   old_ed=old_ed, new_ed=new_ed, delta=f"{b - a:+d}", issue_code="tt_revision", value=abs(b - a)))
    return n, out


def c03_identity(ctx):
    n, out = 0, []
    for run in _tt_runs(ctx):
        cw = run.get("crosswalk") or {}
        n += sum(sum((cw.get("counts") or {}).get(t, {}).values()) for t in ("route_crosswalk", "stop_crosswalk"))
        for t, kind in (("route_crosswalk", "Linie"), ("stop_crosswalk", "Haltestelle")):
            for r in (cw.get("unresolved") or {}).get(t, []):
                if r.get("match_status") != "ambiguous":
                    continue
                label = r.get("old_line") or r.get("new_line") or r.get("old_name") or r.get("new_name") or ""
                key = r.get("route_key") or r.get("stop_key")
                out.append(finding("route" if kind == "Linie" else "stop", f"{run['id']}|{key}", label,
                                   line=label if kind == "Linie" else None, **_run(run["id"]), kind=kind,
                                   kind_en="line" if kind == "Linie" else "stop", label=label, n=len(r.get("candidates") or []), issue_code="tt_identity", value=1))
    return n, out


def c04_calendar(ctx):
    # a missing archive_match field is "not checkable", never a successful calendar check
    n, unchecked, out = 0, 0, []
    for run in _tt_runs(ctx):
        days = {(d["old_date"], d["new_date"]): d for d in run.get("days", [])}
        for q in run.get("quality", []):
            for side in ("old", "new"):
                match = q.get(f"{side}_archive_match")
                if not isinstance(match, bool):
                    unchecked += 1
                    continue
                n += 1
                if not match:
                    d = days.get((q["old_date"], q["new_date"]), {})
                    out.append(finding("day", f"{run['id']}|{q[side + '_date']}|{side}", q[side + "_date"],
                                       **_run(run["id"]), day=q[side + "_date"], side=side,
                                       rebuilt=d.get(f"{side}_scheduled_trips"),
                                       issue_code="tt_calendar", value=1))
    ctx.facts["tt_calendar_unchecked"] = unchecked
    if not n:
        raise NotExecutable("Keine Kalenderprüfung möglich: Abgleich mit der Archivkontrolle fehlt.",
                            "Calendar check not possible: comparison with the archive control is missing.")
    return n, out


# ------------------------------------------------------------------ accessibility (dashboard/acc/acc.json)
ACC_TOTALS = (22_649, 493_986)


def _acc_areas(ctx, level):
    return [r for r in (ctx.acc or {}).get("areas", []) if r.get("level") == level]


def a01_base(ctx):
    n, out = 0, []
    for r in _acc_areas(ctx, "vgi"):
        n += 1
        sp = sum(r.get(f"pop_{s}", 0) for s in ("routed", "unreachable", "not_computable", "edge_critical"))
        if (r["cells"], r["population"]) != ACC_TOTALS or sp != r["population"]:
            out.append(finding("day", r["day_type"], r["day_type"], day=r["day_type"], cells=r["cells"], population=r["population"],
                               status_population=sp, issue_code="acc_base", value=1))
    if not n:
        raise NotExecutable("Kein flächendeckender Erreichbarkeitslauf vorhanden.", "No area-wide accessibility run available.")
    return n, out


def a02_unknown(ctx):
    n, out = 0, []
    for r in _acc_areas(ctx, "municipality"):
        n += 1
        unk = r.get("pop_not_computable", 0) + r.get("pop_edge_critical", 0)
        share = unk / r["population"] if r["population"] else 0
        if share > 0.20:
            out.append(finding("municipality", f"{r['day_type']}|{r['ags']}", r["ags"], ags=r["ags"], kreis=r["district"], day=r["day_type"],
                               unknown=unk, population=r["population"], share=round(100 * share, 1), issue_code="acc_unknown",
                               value=round(100 * share, 1)))
    return n, out


def a03_unconnected(ctx):
    n, out = 0, []
    for t in (ctx.acc or {}).get("tiles", []):
        for day, e in (t.get("entrances") or {}).items():
            n += 1
            if e.get("unresolved"):
                out.append(finding("tile", f"{t['tile_id']}|{day}", t["tile_id"], tile=t["tile_id"], day=day, n=e["unresolved"],
                                   eligible=e.get("eligible"), issue_code="acc_unconnected", value=e["unresolved"]))
    return n, out


def a04_barriers(ctx):
    sq = ((ctx.acc or {}).get("squares") or {}).get("werktag")
    if not sq:
        raise NotExecutable("Keine Werktagsquadrate im Export.", "No weekday squares in the export.")
    cols = sq["cols"]
    n, out = 0, []
    for row in sq["rows"]:
        r = dict(zip(cols, row, strict=True))
        n += 1
        if r["barrier"] >= 100:
            out.append(finding("square", f"{r['sx']}|{r['sy']}", r["ags"], ags=r["ags"], lat=r["lat"], lon=r["lon"], barrier=r["barrier"],
                               detour=r["detour"], issue_code="acc_barrier", value=r["barrier"]))
    return n, out


FUNCS = {
    "DQ-S01": s01_duplicates, "DQ-S02": s02_foreign_keys, "DQ-S03": s03_outside_stops, "DQ-S04": s04_orphans,
    "DQ-S05": s05_stop_names, "DQ-S06": s06_coordinates, "DQ-S07": s07_dhid, "DQ-S08": s08_duplicate_stops,
    "DQ-F01": f01_times, "DQ-F02": f02_sequence, "DQ-F03": f03_calendar, "DQ-F04": f04_required, "DQ-F05": f05_gaps,
    "DQ-F06": f06_operating, "DQ-F07": f07_speed, "DQ-F08": f08_direction, "DQ-F09": f09_route_type,
    "DQ-F10": f10_duplicate_trips, "DQ-F11": f11_coverage, "DQ-F12": f12_no_boarding,
    "DQ-P01": p01_timeliness, "DQ-P02": p02_completeness, "DQ-P03": p03_schema, "DQ-P04": p04_steps,
    "DQ-P05": p05_lineage, "DQ-P06": p06_reproducibility, "DQ-P07": p07_checksums,
    "DQ-V01": v01_no_departure, "DQ-V02": v02_below_threshold,
    "DQ-R01": r01_timeliness, "DQ-R02": r02_matching, "DQ-R03": r03_coverage, "DQ-R04": r04_predictions,
    "DQ-R05": r05_cancellations, "DQ-R06": r06_outages, "DQ-R07": r07_interruptions,
    "DQ-C01": c01_delivery_gaps, "DQ-C02": c02_revisions, "DQ-C03": c03_identity, "DQ-C04": c04_calendar,
    "DQ-A01": a01_base, "DQ-A02": a02_unknown, "DQ-A03": a03_unconnected, "DQ-A04": a04_barriers,
}
