-- ============================================================
-- Dimension layer (star schema) - conformed dimensions
-- ============================================================

-- The calendar spans exactly the dates present in the data (traffic and
-- weather), instead of a hard-coded January-June 2025 window. Public holidays
-- are computed per year in Python (ingomob.holidays) and staged as
-- stg_holidays; school holidays come from stg_school_holidays and are NULL
-- (unknown) outside the years that table covers.
CREATE OR REPLACE TABLE dim_date AS
WITH bounds AS (
    SELECT MIN(d) AS lo, MAX(d) AS hi FROM (
        SELECT CAST(date AS DATE) AS d FROM stg_traffic
        UNION ALL SELECT CAST(date AS DATE) FROM stg_weather) x
),
days AS (
    SELECT CAST(unnest(generate_series(lo::TIMESTAMP, hi::TIMESTAMP, INTERVAL 1 DAY)) AS DATE) AS date
    FROM bounds
),
school_years AS (SELECT DISTINCT CAST(covered_year AS INTEGER) AS y FROM stg_school_holidays)
SELECT
    ROW_NUMBER() OVER (ORDER BY d.date) AS date_key,
    d.date,
    EXTRACT(year  FROM d.date) AS year,
    EXTRACT(month FROM d.date) AS month,
    EXTRACT(day   FROM d.date) AS day,
    EXTRACT(dow   FROM d.date) AS dow,           -- 0 = Sunday
    DAYNAME(d.date)            AS day_name,
    (EXTRACT(dow FROM d.date) IN (0, 6))              AS is_weekend,
    (h.date IS NOT NULL)                              AS is_holiday,
    CASE WHEN EXTRACT(year FROM d.date) IN (SELECT y FROM school_years)
         THEN EXISTS (SELECT 1 FROM stg_school_holidays sc
                      WHERE d.date BETWEEN CAST(sc.start_date AS DATE) AND CAST(sc.end_date AS DATE))
    END                                               AS is_school_holiday,
    h.holiday_name,
    CASE WHEN EXTRACT(month FROM d.date) IN (12,1,2) THEN 'Winter'
         WHEN EXTRACT(month FROM d.date) IN (3,4,5)  THEN 'Spring'
         WHEN EXTRACT(month FROM d.date) IN (6,7,8)  THEN 'Summer'
         ELSE 'Autumn' END AS season
FROM days d
LEFT JOIN stg_holidays h ON CAST(h.date AS DATE) = d.date;

CREATE OR REPLACE TABLE dim_time AS
SELECT
    h AS hour,
    CASE WHEN h < 6  THEN 'Night'
         WHEN h < 10 THEN 'Morning'
         WHEN h < 14 THEN 'Midday'
         WHEN h < 18 THEN 'Afternoon'
         WHEN h < 22 THEN 'Evening'
         ELSE 'Night' END AS daypart,
    (h IN (7,8,16,17)) AS is_peak
FROM range(0, 24) t(h);

-- Districts of the traffic/charging domain. Transit stops are no longer
-- mapped here: the transit layer (sql/transit) assigns stops to their real
-- Kreis via the DHID instead of the nearest synthetic district centroid.
CREATE OR REPLACE TABLE dim_district AS
WITH pts AS (
    SELECT district, lat, lon FROM stg_charging
    UNION ALL SELECT district, lat, lon FROM stg_detectors
)
SELECT ROW_NUMBER() OVER (ORDER BY district) AS district_key,
       district,
       ROUND(AVG(lat), 6) AS lat,
       ROUND(AVG(lon), 6) AS lon
FROM pts GROUP BY district;

CREATE OR REPLACE TABLE dim_detector AS
SELECT ROW_NUMBER() OVER (ORDER BY detector_id) AS detector_key,
       detector_id, name AS detector_name, lat, lon, road_type, district, peak_base
FROM stg_detectors;

CREATE OR REPLACE TABLE dim_charging_station AS
SELECT ROW_NUMBER() OVER (ORDER BY station_id) AS station_key,
       station_id, name AS station_name, operator, lat, lon,
       num_points, power_kw, install_year, district
FROM stg_charging;
