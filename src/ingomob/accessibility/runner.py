"""Runner-side staging: OSM tiles + manifest from the committed inputs, then the batch.

Used only by ``.github/workflows/accessibility.yml`` on a GitHub-hosted Linux runner (never on the
developer laptop). Expects ``osmium`` (osmium-tool) on PATH and one OSM extract that covers the VGI
area with all tile halos (Geofabrik ``bayern-latest.osm.pbf``).

    python -m ingomob.accessibility.runner --inputs data/accessibility --osm bayern.osm.pbf \
        --osm-date 2026-12-10 --scope sample --work $RUNNER_TEMP/acc --out $RUNNER_TEMP/acc-results

Steps: (1) cut the VGI bounding box plus halo from the extract, (2) keep only ways and nodes the foot
profile evaluates (highway, rail, water, barriers, crossings, entrances; referenced nodes complete),
(3) one PBF per tile support with ``--strategy complete_ways``, (4) manifest with SHA-256 of every
file, (5) ``batch.run``. Scope ``sample`` uses a fixed city and rural tile set.
"""
from __future__ import annotations

import argparse
import csv
import json
import shutil
import subprocess
import time
from pathlib import Path

from pyproj import Transformer

from . import batch
from .inputs import DAY_TYPES, sha256

# fixed validation sample: Ingolstadt centre (dense) and Schweitenkirchen / Pfaffenhofen rural border
SAMPLE_CELLS = (("Ingolstadt Mitte", 678_255, 5_404_182), ("Schweitenkirchen", 692_394, 5_375_497))
KEEP = ["w/highway", "w/railway=rail,light_rail,narrow_gauge,subway", "w/waterway=river,canal", "w/natural=water",
        "w/barrier", "nw/motorroad=yes", "n/barrier", "n/railway=crossing,level_crossing", "n/entrance"]


def _osmium(*args: str) -> None:
    subprocess.run(["osmium", *args, "--overwrite", "--no-progress"], check=True)


def _bbox_ll(box: list[float]) -> str:
    t = Transformer.from_crs(25832, 4326, always_xy=True)
    xs, ys = [box[0], box[2], box[0], box[2]], [box[1], box[1], box[3], box[3]]
    lon, lat = t.transform(xs, ys)
    return f"{min(lon):.6f},{min(lat):.6f},{max(lon):.6f},{max(lat):.6f}"


def select_tiles(tiles: list[dict], scope: str) -> list[dict]:
    if scope == "full":
        return tiles
    pick = []
    for _, x, y in SAMPLE_CELLS:
        t = next(t for t in tiles if t["core"][0] <= x < t["core"][2] and t["core"][1] <= y < t["core"][3])
        if t not in pick:
            pick.append(t)
    return pick


def stage(inputs: Path, osm: Path, osm_date: str, scope: str, work: Path) -> Path:
    src = json.loads((inputs / "inputs.json").read_text(encoding="utf-8"))
    for name, digest in src["sha256"].items():
        if sha256(inputs / name) != digest:
            raise ValueError(f"input {name} differs from inputs.json")
    grid = json.loads((inputs / "tiles.json").read_text(encoding="utf-8"))
    tiles = select_tiles(grid["tiles"], scope)
    work.mkdir(parents=True, exist_ok=True)
    (work / "tiles").mkdir(exist_ok=True)
    # cells: all for the full run, only cells owned by the sample cores otherwise
    cells_out = work / "cells.csv"
    n = pop = 0
    with (inputs / "cells.csv").open(encoding="utf-8") as fh, cells_out.open("w", encoding="utf-8", newline="") as out:
        rd = csv.DictReader(fh)
        w = csv.DictWriter(out, fieldnames=rd.fieldnames)
        w.writeheader()
        for r in rd:
            x, y = float(r["x"]), float(r["y"])
            if any(t["core"][0] <= x < t["core"][2] and t["core"][1] <= y < t["core"][3] for t in tiles):
                w.writerow(r)
                n += 1
                pop += int(r["einwohner"])
    for name in [*(f"stops_{d}.csv" for d in DAY_TYPES), "catalogue.geojson"]:
        shutil.copyfile(inputs / name, work / name)
    # OSM: region cut, profile filter, one extract per tile support
    xs = [v for t in tiles for v in (t["support"][0], t["support"][2])]
    ys = [v for t in tiles for v in (t["support"][1], t["support"][3])]
    region = work / "region.osm.pbf"
    _osmium("extract", "-b", _bbox_ll([min(xs) - 500, min(ys) - 500, max(xs) + 500, max(ys) + 500]),
            "--strategy", "complete_ways", str(osm), "-o", str(region))
    filtered = work / "filtered.osm.pbf"
    _osmium("tags-filter", str(region), *KEEP, "-o", str(filtered))
    specs = []
    for t in tiles:
        pbf = work / "tiles" / f"{t['id']}.osm.pbf"
        _osmium("extract", "-b", _bbox_ll(t["support"]), "--strategy", "complete_ways", str(filtered), "-o", str(pbf))
        specs.append({"id": t["id"], "core": t["core"], "support": t["support"],
                      # VGI lies inside Bayern: the extract holds every way of the support completely.
                      # Stops are complete inside the catalogue area; outside it the batch checks per cell.
                      "osm_complete": True, "stops_complete": True,
                      "osm": {"file": f"tiles/{pbf.name}", "sha256": sha256(pbf)}})
    manifest = {"schema": "ingobility-accessibility-input/1", "scope": "vgi" if scope == "full" else "sample",
                "crs": 25832, "census_date": src["census_date"], "service_date": src["stichtage"]["werktag"],
                "stichtage": src["stichtage"], "delfi_version": src["delfi_version"], "osm_snapshot": osm_date,
                "osm_source": {"file": osm.name, "sha256": sha256(osm)},
                "expected_cells": n, "expected_population": pop,
                "cells": {"file": "cells.csv", "sha256": sha256(cells_out)},
                "stops": {"days": {d: {"file": f"stops_{d}.csv", "sha256": sha256(work / f"stops_{d}.csv")} for d in DAY_TYPES}},
                "catalogue": {"file": "catalogue.geojson", "sha256": sha256(work / "catalogue.geojson")},
                "tiles": specs}
    path = work / "manifest.json"
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    for tmp in (region, filtered):
        tmp.unlink(missing_ok=True)
    return path


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--inputs", type=Path, required=True)
    ap.add_argument("--osm", type=Path, required=True)
    ap.add_argument("--osm-date", required=True)
    ap.add_argument("--scope", choices=["sample", "full"], required=True)
    ap.add_argument("--work", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    t0 = time.perf_counter()
    manifest = stage(a.inputs, a.osm, a.osm_date, a.scope, a.work)
    staged = time.perf_counter() - t0
    report = batch.run(manifest.resolve(), a.out.resolve())
    report["staging_s"] = round(staged, 1)
    (a.out / "summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("scope", "cell_count", "population", "statuses", "elapsed_s", "staging_s")}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
