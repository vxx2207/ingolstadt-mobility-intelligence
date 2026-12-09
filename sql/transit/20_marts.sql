-- ============================================================
-- Transit marts for the representative service days in t_stichtage
-- (day_type in werktag/samstag/sonntag, chosen from the feed itself).
-- Time windows follow the Nahverkehrsplan Ingolstadt 2017, S. 113:
-- Normalverkehrszeit (NVZ) 06:00-21:00, Schwachverkehrszeit (SVZ) otherwise.
-- ============================================================

-- Halts inside the analysis region (t_region empty = no restriction).
CREATE OR REPLACE TABLE t_region_halts AS
SELECT h.*
FROM t_halts h
WHERE NOT EXISTS (SELECT 1 FROM t_region)
   OR h.kreis IN (SELECT kreis FROM t_region);

-- Every OePNV departure on each Stichtag inside the region, one per trip and
-- halt: a trip that loops through two platforms of the same halt (e.g. line 10
-- at Schrobenhausener Strasse, one minute apart) is one departure, not two.
CREATE OR REPLACE TABLE t_day_events AS
SELECT st.day_type, st.service_date, e.trip_id, t.route_id, t.direction_key,
       s.halt_id, MIN(e.dep_sec) AS dep_sec, r.is_rail, r.is_on_demand
FROM t_stichtage st
JOIN t_service_days sd   ON sd.service_date = st.service_date
JOIN t_trips t           ON t.service_id = sd.service_id
JOIN t_routes r          ON r.route_id = t.route_id AND r.scope = 'oepnv'
JOIN t_stop_events e     ON e.trip_id = t.trip_id
JOIN t_stops s           ON s.stop_id = e.stop_id
JOIN t_region_halts h    ON h.halt_id = s.halt_id
WHERE NOT e.is_last AND e.pickup_type <> 1 AND e.dep_sec IS NOT NULL
GROUP BY ALL;

-- De-duplicated departures: the same line, direction, halt and second counts
-- once (feeds occasionally carry the same run twice, e.g. per platform).
CREATE OR REPLACE TABLE t_day_departures AS
SELECT DISTINCT day_type, route_id, direction_key, halt_id, dep_sec, is_rail, is_on_demand
FROM t_day_events;

-- Headway per line AND direction, measured at one fixed reference halt (the
-- halt that direction serves most often that day). Mixing both directions or
-- different halts would halve or distort the gaps.
CREATE OR REPLACE TABLE mart_t_route_dir AS
WITH cnt AS (
    SELECT day_type, route_id, direction_key, halt_id, COUNT(*) AS n
    FROM t_day_departures GROUP BY ALL
),
ref AS (
    SELECT * FROM (
        SELECT cnt.*, row_number() OVER (PARTITION BY day_type, route_id, direction_key
                                         ORDER BY n DESC, halt_id) AS rn
        FROM cnt) WHERE rn = 1
),
deps AS (
    SELECT d.day_type, d.route_id, d.direction_key, d.dep_sec,
           LAG(d.dep_sec) OVER w AS prev_sec
    FROM t_day_departures d
    JOIN ref USING (day_type, route_id, direction_key, halt_id)
    WINDOW w AS (PARTITION BY d.day_type, d.route_id, d.direction_key ORDER BY d.dep_sec)
),
agg AS (
    SELECT day_type, route_id, direction_key,
           COUNT(*)                                                     AS n_dep_ref,
           MIN(dep_sec)                                                 AS first_dep_sec,
           MAX(dep_sec)                                                 AS last_dep_sec,
           COUNT(*) FILTER (WHERE dep_sec >= 21600 AND dep_sec < 75600)  AS n_dep_nvz,
           median(dep_sec - prev_sec) FILTER (WHERE prev_sec >= 21600 AND dep_sec <= 75600)
               / 60.0                                                   AS median_gap_nvz_min,
           max(dep_sec - prev_sec) FILTER (WHERE prev_sec >= 21600 AND dep_sec <= 75600)
               / 60.0                                                   AS max_gap_nvz_min
    FROM deps GROUP BY ALL
),
trips AS (
    SELECT day_type, route_id, direction_key, COUNT(DISTINCT trip_id) AS n_trips
    FROM t_day_events GROUP BY ALL
),
heads AS (
    SELECT t.route_id, t.direction_key, mode(t.trip_headsign) AS headsign
    FROM t_trips t GROUP BY ALL
)
SELECT a.day_type, a.route_id, r.line, r.agency_name, r.route_type, r.is_rail, r.is_on_demand,
       a.direction_key, heads.headsign,
       ref.halt_id AS ref_halt_id, h.halt_name AS ref_halt_name, h.kreis AS ref_kreis,
       trips.n_trips, a.n_dep_ref, a.n_dep_nvz,
       a.first_dep_sec, a.last_dep_sec,
       ROUND(a.median_gap_nvz_min, 1) AS median_gap_nvz_min,
       ROUND(a.max_gap_nvz_min, 1)    AS max_gap_nvz_min
FROM agg a
JOIN ref   USING (day_type, route_id, direction_key)
JOIN trips USING (day_type, route_id, direction_key)
JOIN t_routes r ON r.route_id = a.route_id
JOIN t_halts h  ON h.halt_id = ref.halt_id
LEFT JOIN heads ON heads.route_id = a.route_id AND heads.direction_key = a.direction_key;

-- Service per halt and Stichtag. Bedarfsverkehr (on-demand, route_type 715)
-- is counted separately: a timetable slot there is not a guaranteed departure.
-- Kursintervall NVZ = 15 h / (regular departures in NVZ / served directions),
-- served directions = distinct direction keys at the halt, capped at 2. An
-- evenly served through-halt with 60 departures in 15 h has a 30-minute
-- interval per direction; a terminus with 30 departures (one direction) too.
CREATE OR REPLACE TABLE mart_t_halt_day AS
SELECT d.day_type, d.halt_id,
       COUNT(*) FILTER (WHERE NOT d.is_on_demand)                                    AS n_dep,
       COUNT(*) FILTER (WHERE NOT d.is_on_demand AND d.dep_sec >= 21600
                              AND d.dep_sec < 75600)                                   AS n_dep_nvz,
       LEAST(2, COUNT(DISTINCT d.direction_key) FILTER (
           WHERE NOT d.is_on_demand AND d.dep_sec >= 21600 AND d.dep_sec < 75600))   AS n_dir_nvz,
       COUNT(*) FILTER (WHERE d.is_on_demand)                                        AS n_dep_on_demand,
       COUNT(DISTINCT d.route_id) FILTER (WHERE NOT d.is_on_demand)                  AS n_routes,
       bool_or(d.is_rail)                                                            AS has_rail,
       MIN(d.dep_sec) FILTER (WHERE NOT d.is_on_demand)                              AS first_dep_sec,
       MAX(d.dep_sec) FILTER (WHERE NOT d.is_on_demand)                              AS last_dep_sec
FROM t_day_departures d
GROUP BY ALL;

CREATE OR REPLACE TABLE mart_t_halt AS
SELECT h.halt_id, h.halt_name, h.lat, h.lon, h.kreis, h.area,
       COALESCE(w.n_dep, 0)            AS dep_werktag,
       COALESCE(w.n_dep_nvz, 0)        AS dep_nvz_werktag,
       COALESCE(sa.n_dep, 0)           AS dep_samstag,
       COALESCE(so.n_dep, 0)           AS dep_sonntag,
       COALESCE(w.n_dep_on_demand, 0)  AS dep_bedarf_werktag,
       COALESCE(w.n_routes, 0)         AS routes_werktag,
       COALESCE(w.has_rail, FALSE)     AS has_rail,
       CASE WHEN COALESCE(w.n_dep_nvz, 0) > 0
            THEN ROUND(900.0 * w.n_dir_nvz / w.n_dep_nvz, 1) END AS kursintervall_nvz_min,
       w.first_dep_sec AS first_dep_sec_werktag,
       w.last_dep_sec  AS last_dep_sec_werktag
FROM t_region_halts h
LEFT JOIN mart_t_halt_day w  ON w.halt_id = h.halt_id  AND w.day_type = 'werktag'
LEFT JOIN mart_t_halt_day sa ON sa.halt_id = h.halt_id AND sa.day_type = 'samstag'
LEFT JOIN mart_t_halt_day so ON so.halt_id = h.halt_id AND so.day_type = 'sonntag';

CREATE OR REPLACE TABLE mart_t_kreis AS
SELECT kreis,
       COUNT(*)                                       AS n_halts,
       COUNT(*) FILTER (WHERE dep_werktag > 0)        AS n_halts_served_werktag,
       COUNT(*) FILTER (WHERE dep_werktag = 0 AND dep_bedarf_werktag > 0) AS n_halts_only_on_demand,
       COUNT(*) FILTER (WHERE dep_werktag > 0 AND dep_sonntag = 0) AS n_halts_without_sunday,
       SUM(dep_werktag)                               AS dep_werktag,
       SUM(dep_samstag)                               AS dep_samstag,
       SUM(dep_sonntag)                               AS dep_sonntag
FROM mart_t_halt GROUP BY kreis;

-- Departures per hour of the service day (0..29, after midnight > 23) for each
-- line and direction at its reference halt: the "Tagesprofil" of a line.
CREATE OR REPLACE TABLE mart_t_route_dir_hour AS
SELECT d.day_type, d.route_id, d.direction_key,
       CAST(d.dep_sec // 3600 AS INTEGER) AS hour,
       COUNT(*) AS n_dep
FROM t_day_departures d
JOIN mart_t_route_dir r
  ON r.day_type = d.day_type AND r.route_id = d.route_id
 AND r.direction_key = d.direction_key AND r.ref_halt_id = d.halt_id
GROUP BY ALL;

-- Departures per hour of the service day (0..29) per Kreis and day type, over
-- all halts (scheduled OePNV, on-demand excluded): the temporal distribution
-- of the timetable supply ("Verkehrsangebot nach Tageszeit").
CREATE OR REPLACE TABLE mart_t_kreis_hour AS
SELECT d.day_type, h.kreis,
       CAST(d.dep_sec // 3600 AS INTEGER) AS hour,
       COUNT(*) AS n_dep
FROM t_day_departures d
JOIN t_region_halts h ON h.halt_id = d.halt_id
WHERE NOT d.is_on_demand
GROUP BY ALL;
