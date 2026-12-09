# Data Dictionary

## Dimensions

### `dim_date`
| Column | Type | Notes |
|---|---|---|
| date_key | INT | surrogate key |
| date | DATE | |
| year, month, day | INT | |
| dow | INT | 0 = Sunday |
| day_name | VARCHAR | |
| is_weekend | BOOL | |
| is_holiday | BOOL | Bavarian public holidays |
| holiday_name | VARCHAR | nullable |
| season | VARCHAR | Winter/Spring/Summer |

### `dim_detector`
| Column | Type | Notes |
|---|---|---|
| detector_key | INT | surrogate key |
| detector_id | VARCHAR | natural key (e.g. `D001`) |
| detector_name | VARCHAR | |
| lat, lon | DOUBLE | WGS84 |
| road_type | VARCHAR | arterial/ring/collector/local |
| district | VARCHAR | |
| peak_base | INT | modelled peak vehicles/h |

### `dim_charging_station`
| Column | Type | Notes |
|---|---|---|
| station_key | INT | surrogate key |
| station_id | VARCHAR | natural key (`CS001`) |
| operator | VARCHAR | |
| lat, lon | DOUBLE | |
| num_points | INT | connectors |
| power_kw | INT | rated power |
| install_year | INT | |
| district | VARCHAR | |

Other dimensions: `dim_time` (hour, daypart, is_peak), `dim_district`
(district, centroid lat/lon), `dim_stop` (GTFS stop + district),
`dim_route` (GTFS route).

## Facts

### `fact_traffic` — grain: detector × date × hour
| Column | Type | Notes |
|---|---|---|
| date_key, detector_key, district_key | INT | foreign keys |
| date | VARCHAR | |
| hour | INT | 0–23 |
| road_type, district | VARCHAR | denormalised for speed |
| vehicle_count | INT | target variable |
| temp_c, precip_mm | DOUBLE | weather |
| is_holiday | BOOL | |

### `fact_charging` — grain: station
| Column | Type | Notes |
|---|---|---|
| station_key, district_key | INT | foreign keys |
| num_points, power_kw | INT | |
| total_kw | INT | num_points × power_kw |
| install_year | INT | |

## ML feature frame (`fact_traffic` → `features.py`)
Calendar (`hour, dow, month, is_weekend, is_holiday`), weather
(`temp_c, precip_mm`), detector level (`peak_base`, `road_type`, `detector_id`),
and autoregressive lags (`lag_24`, `lag_168`, `roll_mean_24`).

## Transit layer (`sql/transit/`, built by `ingomob transit`)

Independent of the traffic warehouse; input is any GTFS directory. All `gtfs_*` staging tables
are VARCHAR. Times are seconds since the start of the service day (may exceed 86 400).

| Table | Grain | Key columns |
|---|---|---|
| `t_routes` | route | `line`, `route_type`, `scope` (oepnv/fernverkehr), `is_rail`, `is_on_demand` |
| `t_trips` | trip | `service_id`, `direction_key` (direction_id, else headsign) |
| `t_stops` / `t_halts` | platform / halt | `halt_id` (DHID prefix `de:<Kreis>:<Nr>`), `kreis` |
| `t_stop_events` | trip × stop | `dep_sec`, `pickup_type`, `is_last` |
| `t_service_days` | service × date | from calendar + calendar_dates (additions, removals) |
| `t_daily_trip_counts` / `t_feed_coverage` | date | `n_trips`, `n_routes` (feed completeness) |
| `t_stichtage` | day type | `werktag`/`samstag`/`sonntag`, chosen date, rule text |
| `t_day_events` | day type × trip × halt | one departure per trip and halt |
| `mart_t_route_dir` | day type × line × direction | `median_gap_nvz_min`, `max_gap_nvz_min`, reference halt |
| `mart_t_halt` | halt | departures Werktag/Sa/So, `kursintervall_nvz_min` |
| `mart_t_kreis` | Kreis | departures, halts without Sunday service |
