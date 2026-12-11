# ruff: noqa: B905 - pairwise zips over a sequence and its tail are unequal by design (pilot code)
"""Run versioned, pre-staged accessibility tiles. This entry point has no network access code.

Ingobility extensions to the pilot batch (reviewed 11.12.2026):

* ``stops`` may list one file per day type (``{"days": {"werktag": {...}, ...}}``); the foot network of a
  tile is built once and routed per day type. Single-file manifests keep the pilot behaviour (``all``).
* ``catalogue`` (optional GeoJSON polygon in EPSG:25832): the stop catalogue is complete only inside
  this area (the regional DELFI cut ends at the VGI boundary). Per cell, the straight-line distance to
  the catalogue boundary is a lower bound for any stop outside it: a route is kept only if it is
  shorter, and "unreachable" needs a catalogue that covers the tile - otherwise the cell is
  ``not_computable`` with reason ``stop_catalogue_boundary_could_affect_result``.
* ``air_m``: straight-line distance to the nearest stop served that day (comparison air line vs. walk).
"""
import argparse
import csv
import hashlib
import json
import math
import os
import time
from collections import Counter
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory

for key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ[key] = "1"

import duckdb  # noqa: E402 - BLAS threads are limited before numpy loads
import osmium  # noqa: E402 - BLAS threads are limited before numpy loads
from pyproj import Transformer  # noqa: E402 - BLAS threads are limited before numpy loads
from scipy.spatial import cKDTree  # noqa: E402 - BLAS threads are limited before numpy loads
from shapely import Point, box  # noqa: E402 - BLAS threads are limited before numpy loads
from shapely.geometry import shape  # noqa: E402 - BLAS threads are limited before numpy loads
from shapely.ops import unary_union  # noqa: E402 - BLAS threads are limited before numpy loads

from .foot_profile import (  # noqa: E402 - BLAS threads are limited before numpy loads
    PROFILE,
    obstacle_kind,
)
from .network import (  # noqa: E402 - BLAS threads are limited before numpy loads
    EPS,  # noqa: E402 - BLAS threads are limited before numpy loads
    THRESHOLDS,
    AccessPoint,
    Way,
    build_network,
    route,
)

MIB = 2 ** 20
DAY_TYPES = ("werktag", "samstag", "sonntag")
CATALOGUE_REASON = "stop_catalogue_boundary_could_affect_result"
MAX_INPUT = 512 * MIB
MAX_TILE_BYTES = 48 * MIB
MAX_OSM_NODES = 400_000
MAX_WAY_REFS = 500_000
MAX_TARGETS = 15_000
MAX_TILES = 128
MIN_HALO = 1_500
VGI_TOTALS = (22_649, 493_986)
CRS = 25832


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(MIB), b""):
            digest.update(block)
    return digest.hexdigest()


def checked_file(root, item, limit):
    rel = Path(item["file"])
    path = (root / rel).resolve()
    if rel.is_absolute() or ".." in rel.parts or not path.is_relative_to(root) or not path.is_file():
        raise ValueError("An input file is outside the manifest directory or absent")
    if not 0 < path.stat().st_size <= limit:
        raise ValueError("An input file exceeds its size budget or is empty")
    if sha256(path) != item["sha256"]:
        raise ValueError("Input checksum differs from manifest")
    return path


def bounds(raw):
    result = tuple(map(float, raw))
    if len(result) != 4 or not all(map(math.isfinite, result)) or not (result[0] < result[2] and result[1] < result[3]):
        raise ValueError("Invalid extent")
    return result


def read_manifest(path):
    if not 0 < path.stat().st_size < MIB:
        raise ValueError("Invalid manifest size")
    meta = json.loads(path.read_text(encoding="utf-8-sig"))
    if (meta["schema"] != "ingobility-accessibility-input/1" or meta["crs"] != CRS
            or meta["scope"] not in {"sample", "vgi"} or meta["census_date"] != "2022-05-15"):
        raise ValueError("Unsupported input schema, CRS, scope or census date")
    date.fromisoformat(meta["service_date"])
    date.fromisoformat(meta["osm_snapshot"])
    if not meta["delfi_version"].strip() or not 1 <= len(meta["tiles"]) <= MAX_TILES:
        raise ValueError("Missing DELFI version or invalid number of tiles")
    root = path.parent.resolve()
    cells = checked_file(root, meta["cells"], 10 * MIB)
    if "days" in meta["stops"]:
        days = meta["stops"]["days"]
        if not days or any(d not in DAY_TYPES for d in days):
            raise ValueError("Unsupported day type in stops")
        stops = {d: checked_file(root, days[d], 10 * MIB) for d in DAY_TYPES if d in days}
    else:
        stops = {"all": checked_file(root, meta["stops"], 10 * MIB)}
    size = cells.stat().st_size + sum(p.stat().st_size for p in stops.values())
    catalogue = None
    if meta.get("catalogue"):
        cat = checked_file(root, meta["catalogue"], 10 * MIB)
        size += cat.stat().st_size
        data = json.loads(cat.read_text(encoding="utf-8"))
        geoms = [shape(f["geometry"]) for f in data.get("features", [])] or [shape(data)]
        catalogue = unary_union(geoms)
        if catalogue.is_empty or not catalogue.is_valid:
            raise ValueError("Invalid stop catalogue area")
    tiles, seen = [], set()
    for spec in meta["tiles"]:
        core, support = bounds(spec["core"]), bounds(spec["support"])
        halo = min(core[0]-support[0], core[1]-support[1], support[2]-core[2], support[3]-core[3])
        if halo < (MIN_HALO if meta["scope"] == "vgi" else 0):
            raise ValueError("Tile has insufficient halo")
        if spec["id"] in seen or any(type(spec[k]) is not bool for k in ("osm_complete", "stops_complete")):
            raise ValueError("Duplicate tile ID or missing completeness declaration")
        seen.add(spec["id"])
        osm = checked_file(root, spec["osm"], MAX_TILE_BYTES)
        if meta["scope"] == "vgi" and not osm.name.endswith(".osm.pbf"):
            raise ValueError("VGI tiles require a staged PBF extract")
        size += osm.stat().st_size
        if size > MAX_INPUT:
            raise ValueError("Input bundle exceeds size budget")
        tiles.append((spec, core, support, osm))
    return meta, cells, stops, tiles, catalogue


def load_tile(osm):
    nodes, tags, ways = {}, {}, {}
    refs_total = 0
    for obj in osmium.FileProcessor(str(osm), osmium.osm.NODE | osmium.osm.WAY):
        if not obj.visible:
            raise ValueError("OSM extract must be a snapshot without deleted objects")
        if obj.is_node():
            if obj.id in nodes:
                raise ValueError("Duplicate OSM node in extract")
            if obj.location.valid():
                nodes[obj.id] = (obj.lon, obj.lat)
                if obj.tags:
                    tags[obj.id] = dict(obj.tags)
            if len(nodes) > MAX_OSM_NODES:
                raise ValueError("Tile exceeds the OSM node budget")
        else:
            values = dict(obj.tags)
            if "highway" in values or obstacle_kind(values):
                if obj.id in ways:
                    raise ValueError("Duplicate OSM way in extract")
                refs = tuple(node.ref for node in obj.nodes)
                refs_total += len(refs)
                if refs_total > MAX_WAY_REFS:
                    raise ValueError("Tile exceeds the OSM way-reference budget")
                ways[obj.id] = Way(refs, values)
    if nodes:
        lon, lat = zip(*nodes.values())
        transform = Transformer.from_crs(4326, CRS, always_xy=True)
        x, y = transform.transform(lon, lat, errcheck=True)
        nodes = dict(zip(nodes, zip(x, y)))
    return nodes, tags, [ways[key] for key in sorted(ways)]


def inside(point, extent, *, closed):
    x, y = point.x, point.y
    a, b, c, d = extent
    return a <= x <= c and b <= y <= d if closed else a <= x < c and b <= y < d


def inputs(path, *, cells):
    result, keys = [], set()
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            key = row["gitter_id" if cells else "entrance_id"].strip()
            if not key or key in keys:
                raise ValueError("Missing or duplicate input ID")
            keys.add(key)
            x, y = [float(row[coord]) if row[coord] else math.nan for coord in ("x", "y")]
            if cells:
                pop, ags, district = int(row["einwohner"]), row["ags"], row["kreis"]
                if not (math.isfinite(x) and math.isfinite(y) and pop > 0 and len(ags) == 8
                        and len(district) == 5 and ags.isascii() and ags.isdigit() and ags.startswith(district)):
                    raise ValueError("Invalid census coordinates, weight or AGS")
                result.append((AccessPoint(key, x, y), pop, ags, district))
            else:
                ref = row.get("network_node", "").strip()
                if not row["stop_id"].strip():
                    raise ValueError("Missing stop ID on an access point")
                result.append(AccessPoint(key, x, y, row["stop_id"], int(ref) if ref else None))
            if len(result) > (VGI_TOTALS[0] if cells else MAX_TARGETS):
                raise ValueError("Input exceeds cell or access point budget")
    if not result:
        raise ValueError("Input has no rows")
    return result


def catalogue_check(row, point, boundary):
    """Stops outside the catalogue are at least the straight-line distance to its boundary away."""
    if boundary is None or row["status"] not in ("routed", "unreachable"):
        return row
    if row["status"] == "routed" and row["walk_m"] + EPS < boundary.distance(Point(point.x, point.y)):
        return row
    found = row["status"] == "routed"
    row.update(status="not_computable", reason=CATALOGUE_REASON,
               provisional_m=row["walk_m"] if found else row["provisional_m"],
               provisional_stop_id=row["stop_id"] if found else row["provisional_stop_id"],
               walk_m=None, stop_id=None, entrance_id=None, **{f"reachable_{m}": None for m in THRESHOLDS})
    return row


def air_distances(points, trees):
    """Straight-line distance from every cell to the nearest stop served that day."""
    xy = [(p.x, p.y) for p in points]
    return {day: (tree.query(xy, workers=1)[0] if tree is not None else [math.inf] * len(xy)) for day, tree in trees.items()}


def tile_rows(osm, spec, support, selected, stops_by_day, catalogue=None, trees=None):
    start = time.perf_counter()
    network = build_network(*load_tile(osm), support, complete=spec["osm_complete"])
    boundary = catalogue.boundary if catalogue is not None and not catalogue.covers(box(*support)) else None
    origins = [p for p, *_ in selected]
    air = air_distances(origins, trees) if trees else {}
    output, per_day = [], {}
    for day, all_stops in stops_by_day.items():
        targets = [p for p in all_stops if not (math.isfinite(p.x) and math.isfinite(p.y))
                   or inside(p, support, closed=True)]
        rows, stops = route(network, origins, targets, target_complete=spec["stops_complete"])
        distances = air.get(day)
        for i, ((point, pop, ags, district), row) in enumerate(zip(selected, rows)):
            row = catalogue_check(row, point, boundary)
            a = float(distances[i]) if distances is not None and math.isfinite(distances[i]) else None
            output.append((spec["id"], day, pop, ags, district, *row.values(), a))
        per_day[day] = stops
    diagnostic = dict(tile_id=spec["id"], cells=len(selected), elapsed_s=round(time.perf_counter()-start, 3),
                      catalogue_boundary_in_support=boundary is not None, **network.diagnostics,
                      **(per_day["all"] if list(per_day) == ["all"] else {"stops": per_day}))
    return output, diagnostic


def export_results(con, folder, scope):
    con.execute("""
        COPY (SELECT * FROM cells ORDER BY gitter_id) TO ? (FORMAT PARQUET, COMPRESSION ZSTD)
    """, [str(folder / "cells.parquet")])
    metrics = [f"""coalesce(sum(population) FILTER (WHERE reachable_{m}),0) AS confirmed_{m},
        coalesce(sum(population) FILTER (WHERE reachable_{m} IS NULL),0) AS unknown_{m}""" for m in THRESHOLDS]
    status_metrics = [f"coalesce(sum(population) FILTER (WHERE status='{s}'),0) AS people_{s}"
                      for s in ("routed", "unreachable", "not_computable", "edge_critical")]
    total_scope = "vgi" if scope == "vgi" else "sample"
    sql = f"""SELECT day_type, CASE WHEN grouping(district)=1 THEN '{total_scope}'
                         WHEN grouping(ags)=1 THEN 'district' ELSE 'municipality' END AS scope,
        district, ags, count(*) AS cells, sum(population) AS population,
        {', '.join(metrics + status_metrics)}
        FROM cells GROUP BY GROUPING SETS ((day_type), (day_type, district), (day_type, district, ags))
        ORDER BY day_type, scope, district, ags"""
    con.execute(f"COPY ({sql}) TO ? (FORMAT CSV, HEADER)", [str(folder / "coverage.csv")])


def run(manifest, output):
    start = time.perf_counter()
    meta, cell_file, stop_files, tiles, catalogue = read_manifest(manifest)
    if output.exists():
        raise FileExistsError("Use a new output directory")
    cells = inputs(cell_file, cells=True)
    stops = {day: inputs(f, cells=False) for day, f in stop_files.items()}
    trees = {}
    for day, rows in stops.items():
        xy = [(p.x, p.y) for p in rows if math.isfinite(p.x) and math.isfinite(p.y)]
        trees[day] = cKDTree(xy) if xy else None
    totals = (len(cells), sum(row[1] for row in cells))
    if totals != (meta["expected_cells"], meta["expected_population"]) or (meta["scope"] == "vgi" and totals != VGI_TOTALS):
        raise ValueError("Census totals differ from the manifest or VGI reference")
    assignments = [[row for row in cells if inside(row[0], core, closed=False)] for _, core, _, _ in tiles]
    owners = Counter(row[0].key for tile in assignments for row in tile)
    if len(owners) != len(cells) or any(count != 1 for count in owners.values()):
        raise ValueError("Every census cell must belong to exactly one core tile")
    output.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(prefix="accessibility-", dir=output.parent) as temp:
        stage = Path(temp) / "results"
        stage.mkdir()
        diagnostics, statuses = [], Counter()
        with duckdb.connect(config={"threads": 1, "memory_limit": "256MB", "temp_directory": ""}) as con:
            con.execute("""CREATE TABLE cells (
                tile_id VARCHAR, day_type VARCHAR, population INTEGER, ags VARCHAR, district VARCHAR, gitter_id VARCHAR,
                status VARCHAR, reason VARCHAR, boundary_risk BOOLEAN, walk_m DOUBLE, stop_id VARCHAR,
                entrance_id VARCHAR, provisional_m DOUBLE, provisional_stop_id VARCHAR,
                reachable_5 BOOLEAN, reachable_10 BOOLEAN, reachable_15 BOOLEAN, air_m DOUBLE,
                PRIMARY KEY (gitter_id, day_type))""")
            for (spec, _, support, osm), assigned in zip(tiles, assignments):
                if not assigned:
                    continue
                records, diagnostic = tile_rows(osm, spec, support, assigned, stops, catalogue, trees)
                con.execute("BEGIN")
                con.executemany("INSERT INTO cells VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", records)
                con.execute("COMMIT")
                diagnostics.append(diagnostic)
            # every day type keeps the full population base, unresolved cells included
            per_day = con.execute("SELECT day_type, count(*), sum(population) FROM cells GROUP BY 1").fetchall()
            if sorted(d for d, *_ in per_day) != sorted(stops) or any((n, p) != totals for _, n, p in per_day):
                raise ValueError("Export totals differ from the input census totals")
            statuses.update(dict(con.execute("SELECT status,count(*) FROM cells GROUP BY status").fetchall()))
            export_results(con, stage, meta["scope"])
        report = dict(schema="ingobility-accessibility-results/1", profile=PROFILE, crs=CRS, scope=meta["scope"],
                      day_types=list(stops), catalogue=bool(catalogue),
                      service_date=meta["service_date"], delfi_version=meta["delfi_version"],
                      osm_snapshot=meta["osm_snapshot"], census_date=meta["census_date"], cell_count=totals[0],
                      population=totals[1], statuses=dict(statuses), elapsed_s=round(time.perf_counter()-start, 3),
                      input_manifest_sha256=sha256(manifest),
                      attribution="© OpenStreetMap contributors (ODbL 1.0), https://www.openstreetmap.org/copyright",
                      osm_license_url="https://opendatacommons.org/licenses/odbl/1-0/")
        for name, data in (("summary.json", report), ("tile-diagnostics.json", diagnostics), ("inputs.json", meta)):
            (stage / name).write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+"\n", encoding="utf-8")
        (stage / "ATTRIBUTION.txt").write_text(
            f"{report['attribution']}\nLizenz: {report['osm_license_url']}\n"
            f"OSM-Stichtag: {meta['osm_snapshot']}\nZensus: {meta['census_date']}\n"
            f"DELFI-Sollstand: {meta['delfi_version']} · Betriebstag {meta['service_date']}\n",
            encoding="utf-8",
        )
        _rename_with_retry(stage, output)
    return report



def _rename_with_retry(src: Path, dst: Path, attempts: int = 10) -> None:
    """Rename the staged result directory.

    Ingobility (2.7): on Windows a virus scanner or indexer may hold a fresh file for a
    moment, so the rename is retried briefly. On Linux the first attempt succeeds."""
    for i in range(attempts):
        try:
            src.rename(dst)
            return
        except PermissionError:
            if i == attempts - 1:
                raise
            time.sleep(0.2 * (i + 1))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    report = run(args.manifest.resolve(), args.out.resolve())
    print(json.dumps({key: report[key] for key in ("cell_count", "population", "statuses", "elapsed_s")}))
