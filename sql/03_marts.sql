-- ============================================================
-- Analytical marts (consumed by dashboard, report, siting, ML)
-- ============================================================

CREATE OR REPLACE VIEW mart_hourly_profile AS
SELECT f.hour, f.road_type, dd.is_weekend,
       ROUND(AVG(f.vehicle_count), 1) AS avg_count
FROM fact_traffic f
JOIN dim_date dd ON dd.date_key = f.date_key
GROUP BY f.hour, f.road_type, dd.is_weekend;

CREATE OR REPLACE VIEW mart_daily_traffic AS
SELECT f.date, dd.dow, dd.is_weekend, dd.is_holiday, dd.holiday_name,
       SUM(f.vehicle_count) AS total_count
FROM fact_traffic f
JOIN dim_date dd ON dd.date_key = f.date_key
GROUP BY f.date, dd.dow, dd.is_weekend, dd.is_holiday, dd.holiday_name
ORDER BY f.date;

-- Transit marts moved to sql/transit/ (built by 'ingomob transit').

CREATE OR REPLACE VIEW mart_district_scorecard AS
WITH tr AS (
    SELECT district, AVG(daily) AS avg_daily_traffic FROM (
        SELECT det.district, f.date, SUM(f.vehicle_count) AS daily
        FROM fact_traffic f
        JOIN dim_detector det ON det.detector_key = f.detector_key
        GROUP BY det.district, f.date
    ) q GROUP BY district
),
ch AS (
    SELECT district, COUNT(*) AS n_stations, SUM(num_points) AS n_points,
           SUM(num_points * power_kw) AS total_kw
    FROM dim_charging_station GROUP BY district
),
det AS (SELECT district, COUNT(*) AS n_detectors FROM dim_detector GROUP BY district)
SELECT
    d.district, d.lat, d.lon,
    ROUND(COALESCE(tr.avg_daily_traffic, 0), 0) AS avg_daily_traffic,
    COALESCE(det.n_detectors, 0)        AS n_detectors,
    COALESCE(ch.n_stations, 0)          AS n_charging_stations,
    COALESCE(ch.n_points, 0)            AS n_charging_points,
    COALESCE(ch.total_kw, 0)            AS total_charging_kw,
    ROUND(COALESCE(ch.n_points, 0) * 100000.0
          / NULLIF(COALESCE(tr.avg_daily_traffic, 0), 0), 2) AS charging_per_100k_traffic
FROM dim_district d
LEFT JOIN tr  ON tr.district  = d.district
LEFT JOIN ch  ON ch.district  = d.district
LEFT JOIN det ON det.district = d.district;
