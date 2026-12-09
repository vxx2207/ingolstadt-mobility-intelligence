"""Cut a regional GTFS feed out of the nationwide DELFI dataset.

The DELFI feed (opendata-oepnv.de) covers all of Germany: ~540k stops and a
4.4 GB ``stop_times.txt``. This module keeps only what serves the VGI area
(Verkehrsverbund Grossraum Ingolstadt) without unpacking the archive:

* **Area filter by DHID.** DELFI stop IDs follow the national stop identifier
  (DHID) ``de:<Kreisschluessel>:<Nr>[:...]``; the five-digit district key says
  which Kreis/kreisfreie Stadt the stop belongs to. Platforms whose own ID is
  not a DHID inherit the key of their ``parent_station``. No boundary files are
  needed for this step.
* **Streaming.** ``stop_times.txt`` is read in Arrow record batches straight
  from the ZIP member and filtered on ``stop_id``; memory stays bounded.
* **Whole trips.** Every trip that serves at least one stop in the area is kept
  with *all* its stop events (second streaming pass), so the true last stop of
  a trip is known - otherwise the last stop inside the area of a train running
  on to Munich would wrongly count as a terminus without departures.
  ``stops.txt`` lists only stops inside the area, so stop events outside it
  reference stops that are not exported; the transit layer ignores them except
  for finding the last stop of each trip.

The output is a plain GTFS directory that the transit pipeline reads.
"""
from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as pacsv

from .errors import SourceError
from .logging_conf import get_logger

log = get_logger(__name__)

# Gebietskoerperschaften of the VGI area (amtliche Kreisschluessel).
VGI_KREISE: dict[str, str] = {
    "09161": "Ingolstadt (kreisfreie Stadt)",
    "09176": "Landkreis Eichstätt",
    "09185": "Landkreis Neuburg-Schrobenhausen",
    "09186": "Landkreis Pfaffenhofen a.d.Ilm",
}

_DHID = re.compile(r"^de:(\d{5}):")


def kreis_from_dhid(stop_id: str | None) -> str | None:
    """Return the five-digit Kreisschluessel encoded in a DHID, else None."""
    if not isinstance(stop_id, str):
        return None
    m = _DHID.match(stop_id)
    return m.group(1) if m else None


def assign_kreis(stops: pd.DataFrame) -> pd.Series:
    """Kreis of each stop: its own DHID, falling back to the parent station's."""
    own = stops["stop_id"].map(kreis_from_dhid)
    parent = (stops["parent_station"].map(kreis_from_dhid)
              if "parent_station" in stops.columns else pd.Series(None, index=stops.index))
    return own.fillna(parent)


def select_region_stops(stops: pd.DataFrame, kreise=VGI_KREISE) -> pd.DataFrame:
    out = stops.assign(kreis=assign_kreis(stops))
    return out[out["kreis"].isin(list(kreise))].copy()


def _read_member(z: zipfile.ZipFile, name: str) -> pd.DataFrame:
    with z.open(name) as fh:
        return pd.read_csv(fh, dtype=str, keep_default_na=False, na_values=[""])


def _stream_filter(z: zipfile.ZipFile, name: str, column: str, keep: set[str],
                   block_mb: int = 64) -> pa.Table:
    """Stream a (huge) member and keep rows whose ``column`` is in ``keep``."""
    with z.open(name) as fh:
        header = fh.readline().decode("utf-8-sig").strip()
    cols = [c.strip('"') for c in header.split(",")]
    value_set = pa.array(sorted(keep), type=pa.string())
    parts, seen = [], 0
    with z.open(name) as fh:
        reader = pacsv.open_csv(
            fh,
            read_options=pacsv.ReadOptions(block_size=block_mb << 20),
            convert_options=pacsv.ConvertOptions(
                column_types={c: pa.string() for c in cols},
                strings_can_be_null=True),
        )
        for batch in reader:
            seen += batch.num_rows
            mask = pc.is_in(batch.column(column), value_set=value_set)
            kept = batch.filter(mask)
            if kept.num_rows:
                parts.append(pa.Table.from_batches([kept]))
    log.info("%s: kept %s of %s rows", name, f"{sum(p.num_rows for p in parts):,}", f"{seen:,}")
    if not parts:
        return pa.table({c: pa.array([], pa.string()) for c in cols})
    return pa.concat_tables(parts)


def extract_region(zip_path: Path, out_dir: Path, kreise=VGI_KREISE) -> dict:
    """Write a regional GTFS directory cut from a nationwide feed."""
    zip_path, out_dir = Path(zip_path), Path(out_dir)
    if not zip_path.exists():
        raise SourceError(f"GTFS archive not found: {zip_path}")
    out_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as z:
        names = set(z.namelist())
        for required in ("stops.txt", "stop_times.txt", "trips.txt", "routes.txt"):
            if required not in names:
                raise SourceError(f"{zip_path.name} is missing {required}")

        stops_all = _read_member(z, "stops.txt")
        region = select_region_stops(stops_all, kreise)
        if region.empty:
            raise SourceError(f"No stops with Kreisschluessel {sorted(kreise)} in {zip_path.name}")
        # keep parent stations of selected platforms, so the hierarchy stays intact
        parents = set(region["parent_station"].dropna()) - set(region["stop_id"])
        if parents:
            extra = stops_all[stops_all["stop_id"].isin(parents)]
            region = pd.concat([region, extra.assign(kreis=assign_kreis(extra))])
        stop_ids = set(region["stop_id"])
        log.info("region: %d stops in %s", len(region), ", ".join(sorted(kreise)))

        touching = _stream_filter(z, "stop_times.txt", "stop_id", stop_ids)
        trip_ids = set(pc.unique(touching.column("trip_id")).to_pylist())
        del touching
        st = _stream_filter(z, "stop_times.txt", "trip_id", trip_ids)
        # stop events outside the area stay in stop_times (they mark the true
        # end of a trip) but their stops are not exported: stops.txt describes
        # the analysis area only, so every exported stop passes the area checks.
        n_outside_events = int(st.num_rows - pc.sum(pc.is_in(
            st.column("stop_id"), value_set=pa.array(sorted(stop_ids)))).as_py())
        trips = _stream_filter(z, "trips.txt", "trip_id", trip_ids).to_pandas()
        routes = _read_member(z, "routes.txt")
        routes = routes[routes["route_id"].isin(set(trips["route_id"]))]
        service_ids = set(trips["service_id"])
        tables = {"stops.txt": region, "trips.txt": trips, "routes.txt": routes}
        if "agency.txt" in names:
            ag = _read_member(z, "agency.txt")
            tables["agency.txt"] = ag[ag["agency_id"].isin(set(routes["agency_id"]))]
        for name in ("calendar.txt", "calendar_dates.txt"):
            if name in names:
                df = _read_member(z, name)
                tables[name] = df[df["service_id"].isin(service_ids)]
        if "feed_info.txt" in names:
            tables["feed_info.txt"] = _read_member(z, "feed_info.txt")

    for name, df in tables.items():
        df.to_csv(out_dir / name, index=False, encoding="utf-8")
    pacsv.write_csv(st, out_dir / "stop_times.txt")

    manifest = {
        "source_archive": zip_path.name,
        "kreise": kreise,
        "stops": int(len(region)),
        "stop_times": int(st.num_rows),
        "stop_times_outside_area": n_outside_events,
        "trips": int(len(trips)),
        "routes": int(len(routes)),
        "agencies": int(len(tables.get("agency.txt", []))),
        "services": int(len(service_ids)),
        "stops_per_kreis": {k: int(v) for k, v in region["kreis"].value_counts().items()},
    }
    (out_dir / "region_manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    log.info("regional GTFS written to %s: %s", out_dir, manifest)
    return manifest
