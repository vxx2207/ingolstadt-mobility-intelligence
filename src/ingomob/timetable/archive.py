"""Read a checksum-bound regional DELFI archive and calculate date-specific supply.

Taken over from the Codex pilot (Ingobility-2.5-Timetable-Pilot/archive.py); changes: SHA-256 in
chunks (Python 3.10, used in CI) and DuckDB limits from the project settings.
"""
import hashlib
import json
import os
from datetime import date
from pathlib import Path

import duckdb

WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
REQUIRED = ("stops", "stop_times", "routes", "agency", "trips", "planned_journeys")


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


class Archive:
    def __init__(self, path, scratch=None):
        self.path = Path(path)
        self.meta = json.loads((self.path / "archive.json").read_text(encoding="utf-8-sig"))
        if self.meta["format"] != "ingobility-vgi-schedule/1" or self.meta["namespace"] != "delfi":
            raise ValueError(f"{path}: expected a DELFI regional archive v1")
        for name in REQUIRED:
            if name + ".parquet" not in self.meta["file_sha256"]:
                raise ValueError(f"{path}: missing checksum in manifest for {name}")
        for name, digest in self.meta["file_sha256"].items():
            if Path(name).name != name or sha256(self.path / name) != digest:
                raise ValueError(f"{path}: invalid file digest for {name}")
        self.con = duckdb.connect(config={"threads": 1, "memory_limit": os.environ.get("INGOMOB_TT_MEMORY", "384MB"),
                                          "preserve_insertion_order": False,
                                          "temp_directory": str(scratch) if scratch else "",
                                          "max_temp_directory_size": "512MB"})
        try:
            for name in (*REQUIRED, "calendar", "calendar_dates", "frequencies"):
                filename = self.path / f"{name}.parquet"
                if filename.exists():
                    if filename.name not in self.meta["file_sha256"]:
                        raise ValueError(f"{path}: unexpected unversioned file {filename.name}")
                    self.con.read_parquet(str(filename)).create_view(name)
            self.fields = set(self.con.table("stop_times").columns)
            self.integrity = self.check_integrity()
        except Exception:
            self.con.close()
            raise

    def close(self):
        self.con.close()

    def has(self, name):
        return name + ".parquet" in self.meta["file_sha256"]

    def rows(self, sql, params=None):
        result = self.con.execute(sql, params or [])
        keys = [field[0] for field in result.description]
        return [dict(zip(keys, row, strict=True)) for row in result.fetchall()]

    def check_integrity(self):
        checks = {}
        for table, keys in (
            ("routes", "route_id"), ("stops", "stop_id"), ("trips", "trip_id"),
            ("agency", "agency_id"), ("stop_times", "trip_id, stop_sequence"),
            ("calendar", "service_id"), ("calendar_dates", "service_id, date"),
        ):
            if self.has(table):
                checks[f"duplicate_{table}"] = self.con.execute(f"""
                    SELECT count(*) FROM (SELECT {keys} FROM {table}
                    GROUP BY {keys} HAVING count(*) > 1)
                """).fetchone()[0]
        checks["trips_without_route"] = self.con.execute("""
            SELECT count(*) FROM trips ANTI JOIN routes USING (route_id)
        """).fetchone()[0]
        checks["routes_without_agency"] = self.con.execute("""
            SELECT count(*) FROM routes ANTI JOIN agency USING (agency_id)
        """).fetchone()[0]
        checks["events_without_trip"] = self.con.execute("""
            SELECT count(*) FROM stop_times ANTI JOIN trips USING (trip_id)
        """).fetchone()[0]
        checks["trips_without_events"] = self.con.execute("""
            SELECT count(*) FROM trips ANTI JOIN (SELECT DISTINCT trip_id FROM stop_times) USING (trip_id)
        """).fetchone()[0]
        checks["regional_stop_refs_missing"] = self.con.execute("""
            SELECT count(*) FROM stop_times s ANTI JOIN stops p USING (stop_id)
            WHERE regexp_matches(s.stop_id, '^de:(09161|09176|09185|09186):')
        """).fetchone()[0]
        checks["frequency_templates"] = (self.con.execute(
            "SELECT count(DISTINCT trip_id) FROM frequencies"
        ).fetchone()[0] if self.has("frequencies") else int(self.meta["counts"].get("frequencies_excluded", 0)))
        if not (self.has("calendar") or self.has("calendar_dates")):
            raise ValueError(f"{self.path}: calendar missing")
        if self.has("calendar_dates"):
            checks["invalid_exceptions"] = self.con.execute("""
                SELECT count(*) FROM calendar_dates
                WHERE try_cast(exception_type AS INTEGER) IS NULL
                   OR try_cast(exception_type AS INTEGER) NOT IN (1, 2)
                   OR try_strptime(date::VARCHAR, ['%Y%m%d','%Y-%m-%d']) IS NULL
            """).fetchone()[0]
        if self.has("calendar"):
            checks["invalid_calendars"] = self.con.execute("""
                SELECT count(*) FROM calendar
                WHERE try_strptime(start_date::VARCHAR, ['%Y%m%d','%Y-%m-%d']) IS NULL
                   OR try_strptime(end_date::VARCHAR, ['%Y%m%d','%Y-%m-%d']) IS NULL
                   OR try_strptime(start_date::VARCHAR, ['%Y%m%d','%Y-%m-%d'])
                        > try_strptime(end_date::VARCHAR, ['%Y%m%d','%Y-%m-%d'])
            """).fetchone()[0]
        service_sql = " UNION ".join(f"SELECT service_id FROM {name}"
                                     for name in ("calendar", "calendar_dates") if self.has(name))
        checks["trips_without_service"] = self.con.execute(f"""
            SELECT count(*) FROM trips ANTI JOIN ({service_sql}) c USING (service_id)
        """).fetchone()[0]
        fatal = {k: v for k, v in checks.items()
                 if v and k not in {"regional_stop_refs_missing", "frequency_templates", "trips_without_events"}}
        if fatal:
            raise ValueError(f"{self.path}: integrity checks failed {fatal}")
        return checks

    def must_cover(self, days):
        first, last = map(date.fromisoformat, self.meta["planned_window"])
        if any(day < first or day > last for day in days):
            raise ValueError(f"{self.path}: comparison dates must lie within {first} to {last}")

    def stop_metadata(self):
        return self.rows("""
            SELECT stop_id, stop_name, try_cast(stop_lon AS DOUBLE) lon,
                   try_cast(stop_lat AS DOUBLE) lat, location_type, parent_station, kreis
            FROM stops ORDER BY stop_id
        """)

    def route_metadata(self, stop_map):
        self.con.execute("CREATE TABLE stop_lookup (stop_id VARCHAR, stop_key VARCHAR)")
        self.con.executemany("INSERT INTO stop_lookup VALUES (?, ?)", sorted(stop_map.items()))
        return self.rows("""
            WITH corridors AS (
                SELECT t.route_id, list(DISTINCT k.stop_key ORDER BY k.stop_key) AS stop_keys
                FROM stop_times s JOIN stop_lookup k USING (stop_id) JOIN trips t USING (trip_id)
                GROUP BY t.route_id
            )
            SELECT r.route_id, r.agency_id, a.agency_name, r.route_short_name,
                   r.route_long_name, r.route_type, c.stop_keys
            FROM routes r JOIN agency a USING (agency_id)
            LEFT JOIN corridors c USING (route_id) ORDER BY r.route_id
        """)

    def prepare(self, days, route_map, places, pickup_policy):
        self.must_cover(days)
        self.con.execute("CREATE TABLE work_days (day DATE)")
        self.con.executemany("INSERT INTO work_days VALUES (?)", [(day,) for day in sorted(set(days))])
        base = "SELECT NULL::VARCHAR service_id, NULL::DATE day WHERE FALSE"
        if self.has("calendar"):
            weekdays = " ".join(f"WHEN {i} THEN c.{name}" for i, name in enumerate(WEEKDAYS, 1))
            base = f"""
                SELECT c.service_id, d.day
                FROM calendar c CROSS JOIN work_days d
                WHERE d.day BETWEEN strptime(c.start_date::VARCHAR, ['%Y%m%d','%Y-%m-%d'])::DATE
                                AND strptime(c.end_date::VARCHAR, ['%Y%m%d','%Y-%m-%d'])::DATE
                  AND (CASE isodow(d.day) {weekdays} END)::INTEGER = 1
            """
        override = "SELECT NULL::VARCHAR service_id, NULL::DATE day, NULL::INT typ WHERE FALSE"
        if self.has("calendar_dates"):
            override = """
                SELECT e.service_id, d.day, e.exception_type::INTEGER typ
                FROM calendar_dates e
                JOIN work_days d ON strptime(e.date::VARCHAR, ['%Y%m%d','%Y-%m-%d'])::DATE=d.day
            """
        self.con.execute(f"""
            CREATE TABLE dates_active AS
            WITH base AS ({base}), overrides AS ({override})
            SELECT service_id, day
            FROM base ANTI JOIN (SELECT service_id, day FROM overrides WHERE typ=2) USING (service_id, day)
            UNION
            SELECT service_id, day FROM overrides WHERE typ=1
        """)
        self.con.execute("CREATE TABLE route_lookup (route_id VARCHAR, route_key VARCHAR, mode VARCHAR)")
        self.con.executemany("INSERT INTO route_lookup VALUES (?, ?, ?)",
                             [(rid, key, mode) for rid, (key, mode) in sorted(route_map.items())])
        self.con.execute("""
            CREATE TABLE places (stop_key VARCHAR, district VARCHAR, ags VARCHAR, municipality VARCHAR)
        """)
        self.con.executemany("INSERT INTO places VALUES (?, ?, ?, ?)",
                             [(p.key, p.district, p.ags, p.municipality) for p in places.values()])
        excludes = ("AND NOT EXISTS (SELECT 1 FROM frequencies f WHERE f.trip_id=t.trip_id)"
                    if self.has("frequencies") else "")
        self.con.execute(f"""
            CREATE TABLE active_trips AS
            SELECT d.day, t.trip_id, t.route_id, l.route_key, l.mode, r.agency_id
            FROM dates_active d JOIN trips t USING (service_id) JOIN routes r USING (route_id)
            JOIN route_lookup l USING (route_id) WHERE TRUE {excludes}
        """)
        pickup = ("CASE WHEN coalesce(trim(s.pickup_type::VARCHAR),'')='' THEN 0 "
                  "WHEN trim(s.pickup_type::VARCHAR) IN ('0','1','2','3') THEN s.pickup_type::INT END"
                  if "pickup_type" in self.fields else "NULL::INTEGER")
        self.con.execute(f"""
            CREATE TABLE regional_events AS
            WITH relevant AS (SELECT DISTINCT trip_id FROM active_trips), full_trip AS (
                SELECT trip_id, max(stop_sequence::INTEGER) end_seq
                FROM stop_times SEMI JOIN relevant USING (trip_id) GROUP BY trip_id
            )
            SELECT s.trip_id, s.stop_sequence::INTEGER AS seq, k.stop_key, s.stop_id,
                   CASE WHEN s.departure_time::VARCHAR ~ '^[0-9]{{1,3}}:[0-5][0-9]:[0-5][0-9]$'
                        THEN split_part(s.departure_time::VARCHAR,':',1)::INT*3600
                           + split_part(s.departure_time::VARCHAR,':',2)::INT*60
                           + split_part(s.departure_time::VARCHAR,':',3)::INT END AS sec,
                   s.stop_sequence::INTEGER=b.end_seq AS terminal, {pickup} AS pickup
            FROM stop_times s JOIN stop_lookup k USING (stop_id) JOIN full_trip b USING (trip_id)
        """)
        restriction = "AND e.pickup=0" if pickup_policy == "regular_pickup" else ""
        self.con.execute(f"""
            CREATE TABLE boardable AS
            SELECT DISTINCT e.trip_id, e.stop_key, e.sec
            FROM regional_events e WHERE NOT e.terminal AND e.sec IS NOT NULL {restriction}
        """)
        # Patterns preserve regional stop order and don't depend on GTFS direction_id.
        self.con.execute("""
            CREATE TABLE patterns AS
            WITH ordered AS (
                SELECT trip_id, stop_key, seq,
                       lag(stop_key) OVER (PARTITION BY trip_id ORDER BY seq) previous_stop
                FROM regional_events
            ), pattern AS (
                SELECT trip_id, string_agg(stop_key, '>' ORDER BY seq) route_pattern, count(*) n_stops
                FROM ordered WHERE stop_key IS DISTINCT FROM previous_stop GROUP BY trip_id
            ), origins AS (
                SELECT e.trip_id, e.stop_key, e.sec, row_number() OVER
                    (PARTITION BY e.trip_id ORDER BY e.seq, e.sec) AS idx
                FROM regional_events e JOIN boardable b USING (trip_id, stop_key, sec)
            )
            SELECT p.trip_id, md5(p.route_pattern) pattern_key, p.route_pattern,
                   o.stop_key AS anchor_stop, o.sec
            FROM pattern p JOIN origins o USING (trip_id)
            WHERE p.n_stops>=2 AND o.idx=1
        """)

    def day(self, day):
        self.con.execute("""
            CREATE OR REPLACE TEMP TABLE daily_departures AS
            SELECT a.*, b.stop_key, b.sec, p.district, p.ags, p.municipality
            FROM active_trips a JOIN boardable b USING (trip_id) JOIN places p USING (stop_key)
            WHERE a.day=?
        """, [day])
        profiles = self.rows("""
            SELECT route_key, mode, count(DISTINCT trip_id) trips, count(*) departures,
                   min(sec) first_sec, max(sec) last_sec
            FROM daily_departures GROUP BY ALL ORDER BY route_key
        """)
        stops = self.rows("""
            SELECT stop_key, district, ags, municipality, count(*) departures,
                   count(*) FILTER (WHERE mode='rail') rail_departures,
                   count(DISTINCT route_key) lines, min(sec) first_sec, max(sec) last_sec
            FROM daily_departures GROUP BY ALL ORDER BY stop_key
        """)
        geo = self.rows("""
            SELECT CASE WHEN grouping(district)=1 THEN 'vgi'
                        WHEN grouping(ags)=1 THEN 'district' ELSE 'municipality' END geo_level,
                   district, ags, municipality, count(*) departures, count(DISTINCT trip_id) trips,
                   count(DISTINCT route_key) lines, count(DISTINCT stop_key) stops,
                   min(sec) first_sec, max(sec) last_sec
            FROM daily_departures GROUP BY GROUPING SETS ((), (district), (district,ags,municipality))
            ORDER BY geo_level, district, ags
        """)
        headways = self.rows("""
            WITH times AS (
                SELECT DISTINCT a.route_key, p.pattern_key, p.route_pattern, p.anchor_stop, p.sec
                FROM active_trips a JOIN patterns p USING (trip_id)
                WHERE a.day=? AND p.sec BETWEEN 21600 AND 75600
            ), gaps AS (
                SELECT *, sec-lag(sec) OVER (PARTITION BY route_key, pattern_key, anchor_stop ORDER BY sec) gap
                FROM times
            )
            SELECT route_key, pattern_key, route_pattern, anchor_stop, count(*) n_times,
                   median(gap) median_gap_s
            FROM gaps GROUP BY ALL HAVING count(*)>=3 ORDER BY route_key, pattern_key, anchor_stop
        """, [day])
        daily = self.rows("""
            SELECT count(*) scheduled_trips, count(*) FILTER (
                WHERE NOT EXISTS (SELECT 1 FROM boardable b WHERE b.trip_id=a.trip_id)
            ) trips_without_eligible_departure
            FROM active_trips a WHERE a.day=?
        """, [day])[0]
        daily["archive_scheduled_trips"] = self.con.execute("""
            SELECT count(*) FROM planned_journeys WHERE service_day=?
        """, [day]).fetchone()[0]
        daily.update(self.rows("""
            SELECT count(*) regional_stop_events, count(*) FILTER (WHERE e.sec IS NULL) untimed_events,
                   count(*) FILTER (WHERE e.pickup IS NULL) invalid_pickup_events,
                   count(*) FILTER (WHERE NOT e.terminal AND e.pickup IN (2,3) AND e.sec IS NOT NULL) request_events,
                   count(*) FILTER (WHERE NOT e.terminal AND e.pickup=1 AND e.sec IS NOT NULL) no_pickup_events
            FROM active_trips a JOIN regional_events e USING (trip_id) WHERE a.day=?
        """, [day])[0])
        if "pickup_type" not in self.fields:
            for key in ("invalid_pickup_events", "request_events", "no_pickup_events"):
                daily[key] = None
        by_agency = self.rows("""
            SELECT a.agency_name, count(*) trips FROM active_trips t JOIN agency a USING (agency_id)
            WHERE t.day=? GROUP BY ALL ORDER BY a.agency_name
        """, [day])
        return dict(routes=profiles, stops=stops, geo=geo, headways=headways, facts=daily, agencies=by_agency)
