"""Accessibility Intelligence I: Ingobility extensions of the pilot batch and the dashboard export.

Synthetic inputs only (the pilot fixture with a 600 m footway). Covers day types, the per-cell stop
catalogue boundary, air line distances, aggregation with unknown cells kept in the base, walking
speeds, the fixed tile grid and the runner sample selection.
"""
from __future__ import annotations

import csv
import json
import math
import tempfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from shapely import box

from ingomob.accessibility import aggregate as AGG
from ingomob.accessibility import inputs as INP
from ingomob.accessibility.batch import CATALOGUE_REASON, catalogue_check, run, sha256
from ingomob.accessibility.runner import select_tiles
from test_accessibility_batch import GX, GY, fixture, write_rows


@pytest.fixture
def source():
    with tempfile.TemporaryDirectory(prefix="acc-ingo-") as tmp:
        root = Path(tmp)
        fixture(root / "input")
        yield root


def day_manifest(root: Path, catalogue_box=None, sunday_stops=False):
    """Pilot fixture with one stop file per day type; Sunday without a served stop by default."""
    src = root / "input"
    write_rows(src / "stops_werktag.csv", ("entrance_id", "stop_id", "x", "y", "network_node"),
               [("e1", "s1", GX + 290, GY, "")])
    write_rows(src / "stops_sonntag.csv", ("entrance_id", "stop_id", "x", "y", "network_node"),
               [("e1", "s1", GX + 290, GY, "")] if sunday_stops else [("far", "s9", GX + 5_000, GY + 5_000, "")])
    cfg = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
    cfg["stops"] = {"days": {d: {"file": f"stops_{d}.csv", "sha256": sha256(src / f"stops_{d}.csv")} for d in ("werktag", "sonntag")}}
    if catalogue_box:
        (src / "catalogue.geojson").write_text(json.dumps({"type": "Polygon", "coordinates": [list(box(*catalogue_box).exterior.coords)]}), encoding="utf-8")
        cfg["catalogue"] = {"file": "catalogue.geojson", "sha256": sha256(src / "catalogue.geojson")}
    (src / "manifest.json").write_text(json.dumps(cfg), encoding="utf-8")
    return src / "manifest.json"


def cells(out: Path):
    import duckdb
    with duckdb.connect() as con:
        return {(r[0], r[1]): r[2:] for r in con.execute(
            "SELECT gitter_id, day_type, status, reason, walk_m, air_m, reachable_10 FROM read_parquet(?)", [str(out / "cells.parquet")]).fetchall()}


def test_day_types_route_once_per_day_and_keep_the_population_base(source):
    report = run(day_manifest(source), source / "out")
    assert report["day_types"] == ["werktag", "sonntag"]
    c = cells(source / "out")
    assert c[("routed", "werktag")][0] == "routed"
    # Sunday: the only stop lies outside the tile support -> unknown, never "unreachable" or dropped
    assert c[("routed", "sonntag")][0] == "not_computable"
    assert len(c) == 8                                                      # 4 cells x 2 days, nobody dropped
    with (source / "out" / "coverage.csv").open(encoding="utf-8") as fh:
        rows = [r for r in csv.DictReader(fh) if r["scope"] == "sample"]
    assert sorted(r["day_type"] for r in rows) == ["sonntag", "werktag"] and all(int(r["population"]) == 200 for r in rows)


def test_air_distance_is_a_lower_bound_of_the_walk(source):
    run(day_manifest(source), source / "out")
    walk, air = cells(source / "out")[("routed", "werktag")][2:4]
    assert air == pytest.approx(280.0) and walk >= air


def test_catalogue_boundary_downgrades_routes_that_an_outside_stop_could_beat(source):
    # catalogue edge 150 m east of the routed cell (x = GX+10): the 280 m walk could be beaten outside
    run(day_manifest(source, catalogue_box=(GX - 2_000, GY - 2_000, GX + 160, GY + 2_000)), source / "out")
    status, reason, walk, _, r10 = cells(source / "out")[("routed", "werktag")]
    assert (status, reason, walk, r10) == ("not_computable", CATALOGUE_REASON, None, None)
    # unreachable claims need a complete catalogue: also downgraded
    assert cells(source / "out")[("unreachable", "werktag")][0] == "not_computable"


def test_catalogue_far_away_keeps_the_route(source):
    run(day_manifest(source, catalogue_box=(GX - 2_000, GY - 2_000, GX + 1_150, GY + 2_000)), source / "out")
    status, reason, walk, _, r10 = cells(source / "out")[("routed", "werktag")]
    assert status == "routed" and r10 is True and walk < 300


def test_catalogue_check_leaves_unknown_states_alone():
    row = {"status": "edge_critical", "reason": "x", "walk_m": None, "provisional_m": 10, "provisional_stop_id": "s",
           "stop_id": None, "entrance_id": None, "reachable_5": None, "reachable_10": None, "reachable_15": None}
    assert catalogue_check(dict(row), SimpleNamespace(x=0, y=0), box(-5, -5, 5, 5).boundary)["status"] == "edge_critical"


def test_aggregate_bounds_speeds_and_air_comparison(source):
    run(day_manifest(source, sunday_stops=True), source / "out")
    summary = json.loads((source / "out" / "summary.json").read_text(encoding="utf-8"))
    (source / "out" / "summary.json").write_text(json.dumps(summary), encoding="utf-8")
    inputs_dir = source / "input"
    (inputs_dir / "inputs.json").write_text(json.dumps({"stichtage": {"werktag": "2026-12-01"}, "sources": {}}), encoding="utf-8")
    doc = AGG.build(source / "out", inputs_dir)
    vgi = {r["day_type"]: r for r in doc["areas"] if r["level"] == "vgi"}
    w = vgi["werktag"]
    assert w["population"] == 200 and sum(w[f"pop_{s}"] for s in AGG.STATUSES) == 200
    # routed cell (100 residents) walks ~280 m: within 10 min at every speed, not within 5 min at 50 m/min (250 m)
    assert w["ok_75_10"] == w["ok_60_10"] == w["ok_50_10"] == 100
    assert w["ok_75_5"] == 100 and w["ok_50_5"] == 0
    # unknown residents are reported separately (lower and upper bound), never as unreachable
    assert w["unk_75_10"] == w["pop_not_computable"] + w["pop_edge_critical"] == 80
    assert w["air_375"] >= w["ok_75_5"]
    assert doc["meta"]["coverage_claim"] == "Stichprobe"
    files = AGG.write(doc, source / "dash")
    text = (source / "dash" / "acc_gebiete.csv").read_text(encoding="utf-8")
    assert "lower_10_75" in text and "modellierte Netzwege" in text and "Stichprobe" in text
    assert "OpenStreetMap" in (source / "dash" / "ATTRIBUTION.txt").read_text(encoding="utf-8")
    assert all(p.exists() for p in files)


def test_static_csv_names_the_fixed_air_reference_and_the_conservative_upper_bound(source):
    """Review 2.7: air_* is a fixed 4.5 km/h reference, upper_* a conservative bound, not a forecast."""
    run(day_manifest(source, sunday_stops=True), source / "out")
    inputs_dir = source / "input"
    (inputs_dir / "inputs.json").write_text(json.dumps({"stichtage": {"werktag": "2026-12-01"}, "sources": {}}), encoding="utf-8")
    AGG.write(AGG.build(source / "out", inputs_dir), source / "dash")
    with (source / "dash" / "acc_gebiete.csv").open(encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))
    assert rows and {"air_reference", "upper_bound_note"} <= set(rows[0])
    for r in rows:
        assert "4,5 km/h" in r["air_reference"] and "nicht für 3,6 oder 3,0 km/h" in r["air_reference"]
        assert "konservative" in r["upper_bound_note"] and "keine prognostizierte" in r["upper_bound_note"]
        # the upper bound counts every unresolved resident as reachable, so it can never be below the lower bound
        assert float(r["upper_10_75"]) >= float(r["lower_10_75"])


def test_parse_time_reads_gnu_time_output(tmp_path):
    p = tmp_path / "t.txt"
    p.write_text("\tElapsed (wall clock) time (h:mm:ss or m:ss): 1:02.50\n\tMaximum resident set size (kbytes): 524288\n", encoding="utf-8")
    assert AGG.parse_time(p) == {"wall_s": 62.5, "max_rss_mib": 512.0}


def test_tile_grid_gives_every_cell_exactly_one_core():
    pts = [(670_001.5, 5_380_000.0), (677_999.9, 5_387_999.9), (678_000.0, 5_388_000.0), (701_234.0, 5_411_111.0)]
    tiles = INP.tile_grid((min(x for x, _ in pts), min(y for _, y in pts), max(x for x, _ in pts), max(y for _, y in pts)))
    for x, y in pts:
        owners = [t for t in tiles if t["core"][0] <= x < t["core"][2] and t["core"][1] <= y < t["core"][3]]
        assert len(owners) == 1
    assert all(min(t["core"][0] - t["support"][0], t["support"][2] - t["core"][2]) == INP.HALO_M >= 1_500 for t in tiles)


def test_runner_sample_is_a_fixed_city_and_rural_pair():
    tiles = INP.tile_grid((660_000, 5_360_000, 720_000, 5_420_000))
    sample = select_tiles(tiles, "sample")
    assert len(sample) == 2 and select_tiles(tiles, "full") == tiles


INPUTS = Path(__file__).resolve().parents[1] / "data" / "accessibility"


@pytest.mark.skipif(not (INPUTS / "inputs.json").exists(), reason="accessibility inputs not built")
def test_committed_inputs_match_census_and_checksums():
    info = json.loads((INPUTS / "inputs.json").read_text(encoding="utf-8"))
    assert (info["cells"], info["population"]) == INP.VGI_TOTALS
    for name, digest in info["sha256"].items():
        assert sha256(INPUTS / name) == digest, name
    tiles = json.loads((INPUTS / "tiles.json").read_text(encoding="utf-8"))["tiles"]
    owners = 0
    with (INPUTS / "cells.csv").open(encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            x, y = float(r["x"]), float(r["y"])
            k = sum(t["core"][0] <= x < t["core"][2] and t["core"][1] <= y < t["core"][3] for t in tiles)
            assert k == 1
            owners += 1
    assert owners == INP.VGI_TOTALS[0] and not math.isnan(owners)


# ---------------------------------------------------------------- Data Quality Center rules DQ-A01..A04
from ingomob.dq import catalog as DQC  # noqa: E402
from ingomob.dq import rules as DQR  # noqa: E402


def _acc_doc(base_ok=True):
    vgi = {"level": "vgi", "day_type": "werktag", "cells": 22_649, "population": 493_986, "pop_routed": 400_000,
           "pop_unreachable": 3_986, "pop_not_computable": 80_000, "pop_edge_critical": 10_000 if base_ok else 9_000}
    gem = [{"level": "municipality", "day_type": "werktag", "ags": "09186132", "district": "09186", "population": 1000,
            "pop_not_computable": 250, "pop_edge_critical": 0},
           {"level": "municipality", "day_type": "werktag", "ags": "09161000", "district": "09161", "population": 1000,
            "pop_not_computable": 50, "pop_edge_critical": 50}]
    sq = {"cols": ["sx", "sy", "lat", "lon", "population", "ok10", "unk", "no10", "barrier", "detour", "walk_med", "ags"],
          "rows": [[680, 5404, 48.7, 11.4, 900, 500, 100, 300, 240, 2.4, 820, "09161000"],
                   [681, 5404, 48.7, 11.41, 300, 280, 0, 20, 20, 1.2, 300, "09161000"]]}
    return {"meta": {"scope": "vgi"}, "areas": [vgi, *gem], "squares": {"werktag": sq},
            "tiles": [{"tile_id": "t0405", "entrances": {"werktag": {"eligible": 498, "resolved": 479, "unresolved": 19}}}]}


def test_accessibility_rules_on_a_synthetic_export():
    ctx = SimpleNamespace(acc=_acc_doc(), facts={})
    assert DQR.a01_base(ctx) == (1, [])
    n, out = DQR.a02_unknown(ctx)
    assert n == 2 and [f["g"] for f in out] == ["09186132"]                 # 25 % > 20 %, 10 % not
    n, out = DQR.a03_unconnected(ctx)
    assert n == 1 and out[0]["v"]["n"] == 19
    n, out = DQR.a04_barriers(ctx)
    assert n == 2 and [f["v"]["barrier"] for f in out] == [240]              # threshold 100 residents


def test_accessibility_base_mismatch_is_an_error_and_missing_run_not_executable():
    n, out = DQR.a01_base(SimpleNamespace(acc=_acc_doc(base_ok=False), facts={}))
    assert len(out) == 1 and out[0]["v"]["issue_code"] == "acc_base"
    with pytest.raises(DQR.NotExecutable):
        DQR.a01_base(SimpleNamespace(acc=None, facts={}))
    with pytest.raises(DQR.NotExecutable):
        DQR.a04_barriers(SimpleNamespace(acc={"squares": {}}, facts={}))
    rules = [r for r in DQC.RULES if r["category"] == "access"]
    assert [r["id"] for r in rules] == ["DQ-A01", "DQ-A02", "DQ-A03", "DQ-A04"] and all(r["id"] in DQR.FUNCS for r in rules)
