"""Load raw files into DuckDB staging tables, validating contracts first."""
from __future__ import annotations

import pandas as pd

from . import config as C
from .config import Settings
from .errors import SourceError
from .holidays import holidays_for_years
from .logging_conf import get_logger
from .schemas import (
    CHARGING_STATIONS,
    TRAFFIC_COUNTS,
    TRAFFIC_DETECTORS,
    WEATHER,
)

log = get_logger(__name__)


def _sources(s: Settings):
    return {
        "stg_charging": (s.raw_dir / "charging_stations.csv", CHARGING_STATIONS),
        "stg_detectors": (s.raw_dir / "traffic_detectors.csv", TRAFFIC_DETECTORS),
        "stg_weather": (s.raw_dir / "weather.csv", WEATHER),
        "stg_traffic": (s.raw_dir / "traffic_counts.csv", TRAFFIC_COUNTS),
    }


def load_staging(con, settings: Settings) -> dict[str, int]:
    counts: dict[str, int] = {}
    for table, (path, schema) in _sources(settings).items():
        if not path.exists():
            raise SourceError(
                f"Missing raw input for {table}: {path}. Run 'ingomob generate' first.")
        try:
            df = pd.read_csv(path)
        except pd.errors.EmptyDataError as exc:
            raise SourceError(f"{path} is empty - cannot build {table}.") from exc
        except pd.errors.ParserError as exc:
            raise SourceError(f"{path} is not valid CSV: {exc}") from exc
        if schema is not None:
            schema.validate(df, str(path))
        con.register(f"_df_{table}", df)
        con.execute(f"CREATE OR REPLACE TABLE {table} AS SELECT * FROM _df_{table}")
        con.unregister(f"_df_{table}")
        counts[table] = len(df)
    counts.update(_load_calendar_tables(con))
    log.info("staged %d tables (%s rows total)", len(counts), f"{sum(counts.values()):,}")
    return counts


def _load_calendar_tables(con) -> dict[str, int]:
    """Holidays for exactly the years present in the data (no fixed 2025 window)."""
    years = [int(r[0]) for r in con.execute(
        "SELECT DISTINCT year(CAST(date AS DATE)) FROM stg_traffic "
        "UNION SELECT DISTINCT year(CAST(date AS DATE)) FROM stg_weather").fetchall()]
    hol = pd.DataFrame([{"date": d.isoformat(), "holiday_name": n}
                        for d, n in sorted(holidays_for_years(years).items())],
                       columns=["date", "holiday_name"])
    school = pd.DataFrame([{"start_date": a.isoformat(), "end_date": b.isoformat(),
                            "covered_year": a.year}
                           for a, b in C.SCHOOL_HOLIDAYS],
                          columns=["start_date", "end_date", "covered_year"])
    for name, df in (("stg_holidays", hol), ("stg_school_holidays", school)):
        con.register(f"_df_{name}", df)
        con.execute(f"CREATE OR REPLACE TABLE {name} AS SELECT * FROM _df_{name}")
        con.unregister(f"_df_{name}")
    return {"stg_holidays": len(hol), "stg_school_holidays": len(school)}
