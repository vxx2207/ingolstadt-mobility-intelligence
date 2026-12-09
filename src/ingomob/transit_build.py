"""Build the transit (OePNV) layer from a GTFS directory.

Deliberately independent of the traffic/weather/charging warehouse: it needs
nothing but a GTFS feed, so ``ingomob transit`` works in live mode even though
no open loop-detector feed exists for Ingolstadt.

Steps
-----
1. Load every GTFS file as all-VARCHAR staging tables (``gtfs_*``).
2. ``sql/transit/10_core.sql``: parse times (> 24:00 allowed), expand the
   service calendar from calendar.txt + calendar_dates.txt, group platforms
   into halts, derive the Kreis from the DHID.
3. Pick representative service days (Stichtage) from the feed itself.
4. ``sql/transit/20_marts.sql``: headways per line and direction, departures
   per halt and per Kreis on those days.
"""
from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path

import pandas as pd

from .config import Settings, load_settings
from .errors import SchemaError, SourceError
from .gtfs_region import VGI_KREISE
from .holidays import holidays_between
from .logging_conf import get_logger
from .warehouse import connect, run_script

log = get_logger(__name__)

# file -> (required?, columns that must exist, optional columns added as NULL)
GTFS_FILES: dict[str, tuple[bool, tuple[str, ...], tuple[str, ...]]] = {
    "stops": (True, ("stop_id", "stop_name", "stop_lat", "stop_lon"),
              ("location_type", "parent_station")),
    "routes": (True, ("route_id", "route_type"),
               ("agency_id", "route_short_name", "route_long_name")),
    "trips": (True, ("route_id", "service_id", "trip_id"), ("direction_id", "trip_headsign")),
    "stop_times": (True, ("trip_id", "stop_id", "stop_sequence"),
                   ("arrival_time", "departure_time", "pickup_type")),
    "agency": (False, ("agency_id", "agency_name"), ()),
    "calendar": (False, ("service_id", "monday", "tuesday", "wednesday", "thursday",
                         "friday", "saturday", "sunday", "start_date", "end_date"), ()),
    "calendar_dates": (False, ("service_id", "date", "exception_type"), ()),
    "feed_info": (False, ("feed_start_date", "feed_end_date"), ("feed_publisher_name", "feed_version")),
}
STOP_AREAS = ("stop_id", "kreis", "area")
TRANSIT_SQL = ("10_core.sql", "20_marts.sql")
DAY_TYPES = {"werktag": (1, 2, 3), "samstag": (5,), "sonntag": (6,)}  # Python weekday()
DAY_TYPE_LABEL = {"werktag": "Normalwerktag (Di-Do)", "samstag": "Samstag", "sonntag": "Sonntag"}


def _sql_path(p: Path) -> str:
    return str(p).replace("\\", "/").replace("'", "''")


def _load_table(con, table: str, path: Path | None, required_cols, optional_cols) -> int:
    if path is not None and path.exists() and path.stat().st_size > 0:
        con.execute(f"CREATE OR REPLACE TABLE {table} AS SELECT * FROM read_csv("
                    f"'{_sql_path(path)}', all_varchar=true, header=true, quote='\"', "
                    f"escape='\"', sample_size=-1)")
        cols = {r[0] for r in con.execute(f"DESCRIBE {table}").fetchall()}
        missing = [c for c in required_cols if c not in cols]
        if missing:
            raise SchemaError(f"{path.name}: missing required column(s) {missing}; found {sorted(cols)}")
    else:
        cols_sql = ", ".join(f"{c} VARCHAR" for c in required_cols)
        con.execute(f"CREATE OR REPLACE TABLE {table} ({cols_sql})")
    for c in optional_cols:
        con.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {c} VARCHAR")
    return con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


def load_gtfs(con, gtfs_dir: Path, stop_areas: Path | None = None) -> dict[str, int]:
    gtfs_dir = Path(gtfs_dir)
    if not (gtfs_dir / "stops.txt").exists():
        raise SourceError(f"No GTFS feed in {gtfs_dir} (stops.txt missing). Run 'ingomob generate' "
                          "or 'ingomob gtfs-extract' first.")
    counts = {}
    for name, (required, cols, optional) in GTFS_FILES.items():
        path = gtfs_dir / f"{name}.txt"
        if required and not path.exists():
            raise SourceError(f"GTFS feed in {gtfs_dir} is missing {name}.txt")
        counts[f"gtfs_{name}"] = _load_table(con, f"gtfs_{name}", path, cols, optional)
    if counts["gtfs_calendar"] == 0 and counts["gtfs_calendar_dates"] == 0:
        raise SchemaError("GTFS feed has neither calendar.txt nor calendar_dates.txt - "
                          "service days cannot be determined.")
    counts["gtfs_stop_areas"] = _load_table(con, "gtfs_stop_areas", stop_areas, STOP_AREAS, ())
    return counts


def _set_region(con, kreise) -> None:
    con.execute("CREATE OR REPLACE TABLE t_region (kreis VARCHAR)")
    if kreise:
        con.executemany("INSERT INTO t_region VALUES (?)", [[k] for k in kreise])


def region_from_env() -> list[str]:
    raw = os.environ.get("INGOMOB_TRANSIT_REGION", "").strip()
    if raw.lower() == "all":
        return []
    if raw:
        return [k.strip() for k in raw.split(",") if k.strip()]
    return list(VGI_KREISE)


def _regimes(values: list[int], tol: float) -> dict[int, int]:
    """Map each count to a regime id; consecutive sorted counts within tol share one."""
    out, rid, start = {}, -1, None
    for v in sorted(set(values)):
        if start is None or v > start * (1 + tol):
            rid, start = rid + 1, v
        out[v] = rid
    return out


def pick_stichtage(counts: pd.DataFrame, overrides: dict[str, dt.date] | None = None,
                   window: tuple[dt.date, dt.date] | None = None,
                   tol: float = 0.01, coverage: float = 0.95) -> pd.DataFrame:
    """Choose one representative service day per day type from the feed.

    Rule: among the candidate dates of a day type (Werktag = Tue-Thu, public
    holidays excluded, inside the feed validity window), keep only dates on
    which the feed is complete: at least ``coverage`` (95 %) of the maximum
    number of active lines for that day type. (DELFI Dec 2026: several suppliers
    stop after 12.12., so later dates lack whole lines.) Then group trip counts
    that lie within ``tol`` (1 %) of each other - one timetable regime. Take the
    regime with the most days (ties: the higher count, because school-day
    timetables carry extra trips), then its most frequent exact count and the
    earliest date with it. School holidays and the timetable change need no
    list: they show up as separate, smaller regimes.
    """
    overrides = overrides or {}
    counts = counts.copy()
    counts["service_date"] = pd.to_datetime(counts["service_date"]).dt.date
    if "n_routes" not in counts:
        counts["n_routes"] = 1
    if window:
        counts = counts[(counts.service_date >= window[0]) & (counts.service_date <= window[1])]
    if counts.empty:
        raise SourceError("The GTFS calendar yields no service day inside the feed window.")
    hol = holidays_between(min(counts.service_date), max(counts.service_date))
    rows = []
    for day_type, weekdays in DAY_TYPES.items():
        cand = counts[counts.service_date.map(lambda d, w=weekdays: d.weekday() in w)
                      & ~counts.service_date.isin(hol)]
        if day_type in overrides:
            d = overrides[day_type]
            hit = counts[counts.service_date == d]
            rows.append({"day_type": day_type, "service_date": d,
                         "n_trips": int(hit.n_trips.iloc[0]) if len(hit) else 0,
                         "n_routes": int(hit.n_routes.iloc[0]) if len(hit) else 0,
                         "rule": "manuell gesetzt", "n_candidates": int(len(cand)),
                         "min_trips": None, "max_trips": None})
            continue
        if cand.empty:
            log.warning("no candidate service day for %s", day_type)
            continue
        max_routes = int(cand.n_routes.max())
        n_all = len(cand)
        cand = cand[cand.n_routes >= coverage * max_routes]
        regimes = _regimes(cand.n_trips.tolist(), tol)
        cand = cand.assign(regime=cand.n_trips.map(regimes))
        size = cand.groupby("regime").agg(days=("n_trips", "size"), top=("n_trips", "max"))
        reg = size.sort_values(["days", "top"], ascending=[False, False]).index[0]
        in_reg = cand[cand.regime == reg]
        freq = in_reg.groupby("n_trips").size().reset_index(name="days")
        best = freq.sort_values(["days", "n_trips"], ascending=[False, False]).iloc[0]
        chosen = in_reg[in_reg.n_trips == best.n_trips].sort_values("service_date").iloc[0]
        rows.append({"day_type": day_type, "service_date": chosen.service_date,
                     "n_trips": int(chosen.n_trips),
                     "n_routes": int(chosen.n_routes),
                     "rule": (f"vollständige Tage (>= {coverage:.0%} von max. {max_routes} Linien): "
                              f"{len(cand)} von {n_all}; "
                              f"häufigster Fahrplan: {len(in_reg)} von {len(cand)} Tagen "
                              f"mit {int(in_reg.n_trips.min())}-{int(in_reg.n_trips.max())} Fahrten "
                              f"(±{tol:.0%}); darin häufigster Wert {int(best.n_trips)}, "
                              "frühestes Datum"),
                     "n_candidates": int(len(cand)),
                     "min_trips": int(cand.n_trips.min()), "max_trips": int(cand.n_trips.max())})
    return pd.DataFrame(rows)


def _feed_window(con) -> tuple[dt.date, dt.date] | None:
    row = con.execute("SELECT MIN(feed_start_date), MAX(feed_end_date) FROM gtfs_feed_info").fetchone()
    if row and row[0] and row[1]:
        return (dt.datetime.strptime(row[0].strip(), "%Y%m%d").date(),
                dt.datetime.strptime(row[1].strip(), "%Y%m%d").date())
    return None


def build_transit(settings: Settings | None = None, gtfs_dir: Path | None = None,
                  overrides: dict[str, dt.date] | None = None,
                  region: list[str] | None = None) -> dict:
    s = settings or load_settings()
    gtfs_dir = Path(gtfs_dir or os.environ.get("INGOMOB_GTFS_DIR") or s.gtfs_dir)
    stop_areas = gtfs_dir / "stop_areas.csv"
    if not stop_areas.exists():
        stop_areas = s.raw_dir / "stop_areas.csv"
    region = region_from_env() if region is None else region
    sql_dir = s.sql_dir / "transit"
    with connect() as con:
        counts = load_gtfs(con, gtfs_dir, stop_areas if stop_areas.exists() else None)
        _set_region(con, region)
        run_script(con, (sql_dir / TRANSIT_SQL[0]).read_text(encoding="utf-8"), label=TRANSIT_SQL[0])
        daily = con.execute("SELECT service_date, n_trips, n_routes FROM t_daily_trip_counts").df()
        window = _feed_window(con)
        stichtage = pick_stichtage(daily, overrides, window)
        if stichtage.empty:
            raise SourceError("No representative service day could be chosen from the feed.")
        con.register("_st", stichtage)
        con.execute("CREATE OR REPLACE TABLE t_stichtage AS SELECT day_type, "
                    "CAST(service_date AS DATE) AS service_date, n_trips, rule, n_candidates, "
                    "min_trips, max_trips FROM _st")
        con.execute("CREATE OR REPLACE TABLE t_feed_coverage AS SELECT * FROM t_daily_trip_counts")
        con.unregister("_st")
        run_script(con, (sql_dir / TRANSIT_SQL[1]).read_text(encoding="utf-8"), label=TRANSIT_SQL[1])
        period = con.execute("SELECT MIN(service_date), MAX(service_date) FROM t_service_days").fetchone()
        n_halts = con.execute("SELECT COUNT(*) FROM t_region_halts").fetchone()[0]
    info = {
        "gtfs_dir": str(gtfs_dir),
        "region_kreise": region,
        "staged_rows": counts,
        "feed_window": [str(d) for d in window] if window else None,
        "service_period": [str(period[0]), str(period[1])],
        "stichtage": json.loads(stichtage.to_json(orient="records", date_format="iso")),
        "n_region_halts": int(n_halts),
    }
    s.processed_dir.mkdir(parents=True, exist_ok=True)
    (s.processed_dir / "transit_build.json").write_text(
        json.dumps(info, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
    log.info("transit layer built: %d halts, Stichtage %s", n_halts,
             ", ".join(f"{r.day_type}={r.service_date}" for r in stichtage.itertuples()))
    return info
