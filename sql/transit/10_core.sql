-- ============================================================
-- Transit core layer: built from any GTFS feed (demo or DELFI).
-- Inputs: gtfs_* staging tables (all VARCHAR), loaded by transit_build.py.
-- No dependency on traffic, weather or charging data.
-- ============================================================

-- GTFS times are "H:MM:SS" relative to the start of the service day and may
-- exceed 24:00:00 (a trip leaving at 00:40 after midnight is "24:40:00").
-- DELFI also omits the leading zero ("7:23:00"). Parse to seconds instead of
-- casting to TIME, which rejects or wraps such values.
CREATE OR REPLACE MACRO gtfs_secs(t) AS
    CASE WHEN t IS NULL OR trim(t) = '' THEN NULL
         ELSE CAST(split_part(trim(t), ':', 1) AS INTEGER) * 3600
            + CAST(split_part(trim(t), ':', 2) AS INTEGER) * 60
            + CAST(split_part(trim(t), ':', 3) AS INTEGER) END;

CREATE OR REPLACE MACRO gtfs_date(s) AS strptime(trim(s), '%Y%m%d')::DATE;

-- Scope of a route. Long-distance rail (101-105) and coaches (200-209) are not
-- local public transport (OePNV) and are excluded from every service metric.
-- Rail = 2 and 101-117 except the generic 100, which DELFI also uses for buses.
CREATE OR REPLACE TABLE t_routes AS
SELECT
    r.route_id,
    COALESCE(NULLIF(r.route_short_name, ''), r.route_long_name, r.route_id) AS line,
    r.route_long_name,
    TRY_CAST(r.route_type AS INTEGER) AS route_type,
    r.agency_id,
    a.agency_name,
    CASE WHEN TRY_CAST(r.route_type AS INTEGER) IN (101, 102, 103, 105)
              OR TRY_CAST(r.route_type AS INTEGER) BETWEEN 200 AND 209 THEN 'fernverkehr'
         ELSE 'oepnv' END AS scope,
    (TRY_CAST(r.route_type AS INTEGER) = 2
     OR TRY_CAST(r.route_type AS INTEGER) BETWEEN 106 AND 117) AS is_rail,
    (TRY_CAST(r.route_type AS INTEGER) = 715) AS is_on_demand
FROM gtfs_routes r
LEFT JOIN gtfs_agency a ON a.agency_id = r.agency_id;

CREATE OR REPLACE TABLE t_trips AS
SELECT
    t.trip_id, t.route_id, t.service_id,
    -- direction_id is optional in GTFS; fall back to the headsign so the two
    -- directions of a line are never mixed into one headway series.
    COALESCE(NULLIF(t.direction_id, ''), 'h:' || COALESCE(t.trip_headsign, '?')) AS direction_key,
    t.trip_headsign
FROM gtfs_trips t;

-- Haltestelle (stop area) = DHID prefix "de:<Kreis>:<Nr>", else parent_station,
-- else the stop itself. Kreis = district key encoded in the DHID.
CREATE OR REPLACE TABLE t_stops AS
SELECT
    s.stop_id,
    COALESCE(NULLIF(regexp_extract(s.stop_id, '^(de:\d{5}:\d+)', 1), ''),
             NULLIF(s.parent_station, ''), s.stop_id)                 AS halt_id,
    s.stop_name,
    TRY_CAST(s.stop_lat AS DOUBLE)                                    AS lat,
    TRY_CAST(s.stop_lon AS DOUBLE)                                    AS lon,
    COALESCE(NULLIF(regexp_extract(s.stop_id, '^de:(\d{5}):', 1), ''),
             NULLIF(regexp_extract(s.parent_station, '^de:(\d{5}):', 1), ''),
             NULLIF(sa.kreis, ''))                                     AS kreis,
    NULLIF(sa.area, '')                                               AS area
FROM gtfs_stops s
LEFT JOIN gtfs_stop_areas sa ON sa.stop_id = s.stop_id
WHERE COALESCE(NULLIF(s.location_type, ''), '0') = '0';

CREATE OR REPLACE TABLE t_halts AS
SELECT halt_id,
       mode(stop_name)            AS halt_name,
       ROUND(AVG(lat), 6)         AS lat,
       ROUND(AVG(lon), 6)         AS lon,
       mode(kreis)                AS kreis,
       mode(area)                 AS area,
       COUNT(*)                   AS n_platforms
FROM t_stops GROUP BY halt_id;

-- One row per stop event, with seconds since the start of the service day.
-- A departure is an event that is not the last stop of its trip and where
-- boarding is allowed (pickup_type <> 1).
CREATE OR REPLACE TABLE t_stop_events AS
WITH st AS (
    SELECT trip_id, stop_id,
           CAST(stop_sequence AS INTEGER) AS seq,
           gtfs_secs(COALESCE(NULLIF(departure_time, ''), arrival_time)) AS dep_sec,
           COALESCE(TRY_CAST(pickup_type AS INTEGER), 0) AS pickup_type
    FROM gtfs_stop_times
)
SELECT st.*,
       (seq = MAX(seq) OVER (PARTITION BY trip_id)) AS is_last
FROM st;

-- Calendar: weekly patterns from calendar.txt, then calendar_dates.txt
-- additions (exception_type 1) and removals (exception_type 2). DELFI ships
-- all-zero weekday flags and encodes every service day as an addition, so
-- reading calendar.txt alone would find no service at all.
CREATE OR REPLACE TABLE t_service_days AS
WITH cal AS (
    SELECT service_id, gtfs_date(start_date) AS sd, gtfs_date(end_date) AS ed,
           [sunday, monday, tuesday, wednesday, thursday, friday, saturday] AS flags
    FROM gtfs_calendar
),
weekly AS (
    SELECT service_id, CAST(d AS DATE) AS service_date
    FROM cal, LATERAL (SELECT unnest(generate_series(sd::TIMESTAMP, ed::TIMESTAMP,
                                                     INTERVAL 1 DAY)) AS d)
    WHERE trim(list_extract(flags, dayofweek(CAST(d AS DATE)) + 1)) = '1'
),
adds AS (
    SELECT service_id, gtfs_date(date) AS service_date
    FROM gtfs_calendar_dates WHERE trim(exception_type) = '1'
),
removals AS (
    SELECT service_id, gtfs_date(date) AS service_date
    FROM gtfs_calendar_dates WHERE trim(exception_type) = '2'
)
SELECT DISTINCT u.service_id, u.service_date
FROM (SELECT * FROM weekly UNION SELECT * FROM adds) u
WHERE NOT EXISTS (SELECT 1 FROM removals r
                  WHERE r.service_id = u.service_id AND r.service_date = u.service_date);

-- OePNV trips and active lines per service day, used to pick representative
-- dates. n_routes reveals incomplete periods: in the Dec 2026 DELFI export
-- several suppliers deliver data only until the end of the timetable year.
CREATE OR REPLACE TABLE t_daily_trip_counts AS
SELECT sd.service_date, dayofweek(sd.service_date) AS dow, COUNT(*) AS n_trips,
       COUNT(DISTINCT t.route_id) AS n_routes
FROM t_service_days sd
JOIN t_trips t   ON t.service_id = sd.service_id
JOIN t_routes r  ON r.route_id = t.route_id AND r.scope = 'oepnv'
GROUP BY sd.service_date;
