"""Build the versioned accessibility inputs (``data/accessibility/``) from the existing pipeline.

Runs locally in seconds and computes no routes. Writes:

* ``cells.csv``          - census cells (gitter_id, x, y, einwohner, ags, kreis; EPSG:25832)
* ``stops_<day>.csv``    - platforms with at least one regular, non-terminal departure on the
                           Ingobility Stichtag of the day type (pickup_type 0, no on-demand trips)
* ``catalogue.geojson``  - VGI area (union of the 68 municipalities, EPSG:25832): the regional DELFI
                           stop catalogue is complete only inside it
* ``tiles.json``         - fixed 8 x 8 km core grid with a 2,000 m support halo
* ``inputs.json``        - versions, Stichtage, counts and SHA-256 of every file

Census grid: Zensus 2022 (dl-de/by-2-0). Stops: DELFI GTFS (CC BY). Boundaries: VG250 (c) BKG.
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
from pathlib import Path

import duckdb
from pyproj import Transformer
from shapely.geometry import mapping, shape
from shapely.ops import transform, unary_union

DAY_TYPES = ("werktag", "samstag", "sonntag")
TILE_M = 8_000
HALO_M = 2_000
VGI_TOTALS = (22_649, 493_986)


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def write_cells(grid_csv: Path, out: Path) -> tuple[int, int, tuple]:
    n = pop = 0
    xs, ys = [], []
    with grid_csv.open(encoding="utf-8") as src, out.open("w", encoding="utf-8", newline="") as dst:
        w = csv.writer(dst, lineterminator="\n")
        w.writerow(["gitter_id", "x", "y", "einwohner", "ags", "kreis"])
        for r in csv.DictReader(src):
            x, y = float(r["x"]), float(r["y"])
            w.writerow([r["gitter_id"], f"{x:.2f}", f"{y:.2f}", int(r["einwohner"]), r["ags"], r["kreis"]])
            n += 1
            pop += int(r["einwohner"])
            xs.append(x)
            ys.append(y)
    return n, pop, (min(xs), min(ys), max(xs), max(ys))


def write_stops(db: Path, out_dir: Path) -> dict:
    to_utm = Transformer.from_crs(4326, 25832, always_xy=True)
    con = duckdb.connect(str(db), read_only=True)
    info = {}
    try:
        stichtage = {d: str(s) for d, s in con.execute("SELECT day_type, service_date FROM t_stichtage").fetchall()}
        for day in DAY_TYPES:
            rows = con.execute("""
                SELECT s.stop_id, s.halt_id, s.lat, s.lon, count(*) AS departures
                FROM (SELECT DISTINCT trip_id FROM t_day_events WHERE day_type = ? AND NOT is_on_demand) d
                JOIN t_stop_events e USING (trip_id) JOIN t_stops s USING (stop_id)
                WHERE NOT e.is_last AND coalesce(e.pickup_type, 0) = 0 AND e.dep_sec IS NOT NULL
                  AND s.lat IS NOT NULL AND s.lon IS NOT NULL
                GROUP BY ALL ORDER BY s.stop_id""", [day]).fetchall()
            path = out_dir / f"stops_{day}.csv"
            with path.open("w", encoding="utf-8", newline="") as fh:
                w = csv.writer(fh, lineterminator="\n")
                w.writerow(["entrance_id", "stop_id", "x", "y", "network_node", "departures"])
                for stop_id, halt_id, lat, lon, dep in rows:
                    x, y = to_utm.transform(lon, lat)
                    w.writerow([stop_id, halt_id or stop_id, f"{x:.2f}", f"{y:.2f}", "", dep])
            info[day] = {"service_date": stichtage.get(day), "entrances": len(rows),
                         "stops": len({r[1] or r[0] for r in rows})}
    finally:
        con.close()
    return info


def write_catalogue(boundaries: Path, out: Path):
    data = json.loads(boundaries.read_text(encoding="utf-8"))
    to_utm = Transformer.from_crs(4326, 25832, always_xy=True).transform
    union = unary_union([transform(to_utm, shape(f["geometry"])) for f in data["features"]]).buffer(0)
    out.write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": "VGI-Gebiet (68 Gemeinden)", "crs": "EPSG:25832"},
         "geometry": mapping(union.simplify(1.0))}]}), encoding="utf-8", newline="\n")
    return len(data["features"])


def tile_grid(extent: tuple) -> list[dict]:
    """Fixed core grid aligned to 1 km; cores half-open to the east and north."""
    x0 = math.floor(extent[0] / 1000) * 1000
    y0 = math.floor(extent[1] / 1000) * 1000
    nx = math.ceil((extent[2] + 1 - x0) / TILE_M)
    ny = math.ceil((extent[3] + 1 - y0) / TILE_M)
    tiles = []
    for j in range(ny):
        for i in range(nx):
            a, b = x0 + i * TILE_M, y0 + j * TILE_M
            tiles.append({"id": f"t{i:02d}{j:02d}", "core": [a, b, a + TILE_M, b + TILE_M],
                          "support": [a - HALO_M, b - HALO_M, a + TILE_M + HALO_M, b + TILE_M + HALO_M]})
    return tiles


def build(grid_csv: Path, db: Path, boundaries: Path, out_dir: Path, delfi_version: str) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    n, pop, extent = write_cells(grid_csv, out_dir / "cells.csv")
    if (n, pop) != VGI_TOTALS:
        raise ValueError(f"census totals {n}/{pop} differ from the VGI reference {VGI_TOTALS}")
    stops = write_stops(db, out_dir)
    municipalities = write_catalogue(boundaries, out_dir / "catalogue.geojson")
    # only tiles whose core owns at least one cell are kept
    cells = [(float(r["x"]), float(r["y"])) for r in csv.DictReader((out_dir / "cells.csv").open(encoding="utf-8"))]
    tiles = [t for t in tile_grid(extent)
             if any(t["core"][0] <= x < t["core"][2] and t["core"][1] <= y < t["core"][3] for x, y in cells)]
    (out_dir / "tiles.json").write_text(json.dumps({"tile_m": TILE_M, "halo_m": HALO_M, "tiles": tiles}, indent=1), encoding="utf-8", newline="\n")
    files = ["cells.csv", *[f"stops_{d}.csv" for d in DAY_TYPES], "catalogue.geojson", "tiles.json"]
    info = {"schema": "ingobility-accessibility-sources/1", "crs": 25832, "census_date": "2022-05-15",
            "delfi_version": delfi_version, "stichtage": {d: v["service_date"] for d, v in stops.items()},
            "cells": n, "population": pop, "municipalities": municipalities, "stops": stops, "tiles": len(tiles),
            "stop_rule": "Steig mit mindestens einer regulären, nicht endenden Abfahrt (pickup_type 0, ohne Rufbus) am Stichtag",
            "sources": {"census": "Zensus 2022, Statistische Ämter des Bundes und der Länder, dl-de/by-2-0",
                        "stops": "DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), CC BY",
                        "boundaries": "VG250 © BKG, dl-de/by-2-0"},
            "sha256": {f: sha256(out_dir / f) for f in files}}
    (out_dir / "inputs.json").write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    return info
