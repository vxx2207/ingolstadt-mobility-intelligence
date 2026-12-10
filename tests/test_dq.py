"""Data Quality Center: rule catalogue and quality engine.

Synthetic GTFS feeds with deliberate errors check that every rule finds what it
should, that a clean feed passes, and that rules without their data are
reported as not executable (never passed). A second part checks the real
export, when present.
"""
import json
from datetime import datetime
from pathlib import Path

import pytest

from ingomob.config import PROJECT_ROOT
from ingomob.dq import catalog, rules
from ingomob.dq.engine import Context, run_rules

H = {
    "agency.txt": "agency_id,agency_name,agency_url,agency_timezone",
    "stops.txt": "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station",
    "routes.txt": "route_id,agency_id,route_short_name,route_long_name,route_type",
    "trips.txt": "route_id,service_id,trip_id,trip_headsign,direction_id",
    "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date",
    "calendar_dates.txt": "service_id,date,exception_type",
    "feed_info.txt": "feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version",
    "stop_times.txt": "trip_id,stop_id,stop_sequence,pickup_type,arrival_time,departure_time",
}
CLEAN = {
    "agency.txt": ["A1,Stadtbus,https://example.org,Europe/Berlin"],
    "stops.txt": ["de:09161:1:0:1,Hauptbahnhof,48.74,11.43,0,", "de:09161:2:0:1,Rathaus,48.76,11.42,0,",
                  "de:09161:3:0:1,Nordbahnhof,48.78,11.41,0,"],
    "routes.txt": ["R1,A1,10,,3"],
    "trips.txt": ["R1,S1,T1,Nordbahnhof,0", "R1,S1,T2,Nordbahnhof,0"],
    "calendar.txt": ["S1,1,1,1,1,1,0,0,20261201,20261231"],
    "calendar_dates.txt": ["S1,20261224,2"],
    "feed_info.txt": ["DELFI e.V.,https://www.delfi.de,de,20261201,20270331,2026-12-05T16:18:04"],
    "stop_times.txt": ["T1,de:09161:1:0:1,1,0,07:00:00,07:00:00", "T1,de:09161:2:0:1,2,0,07:05:00,07:05:00",
                       "T1,de:09161:3:0:1,3,0,07:10:00,07:10:00",
                       "T2,de:09161:1:0:1,1,0,08:00:00,08:00:00", "T2,de:09161:2:0:1,2,0,08:05:00,08:05:00",
                       "T2,de:09161:3:0:1,3,0,08:10:00,08:10:00"],
}
NOW = datetime(2026, 12, 10, 12, 0)


def write_feed(d: Path, extra: dict | None = None, replace: dict | None = None) -> Path:
    d.mkdir(parents=True, exist_ok=True)
    for f, header in H.items():
        rows = (replace or {}).get(f, CLEAN[f]) + (extra or {}).get(f, [])
        (d / f).write_text(header + "\n" + "\n".join(rows) + "\n", encoding="utf-8")
    (d / "region_manifest.json").write_text(json.dumps({"source_archive": "test.zip", "stops": 3}), encoding="utf-8")
    return d


def run_feed(tmp_path, extra=None, replace=None, previous=None, only=None):
    raw = write_feed(tmp_path / "gtfs", extra, replace)
    ctx = Context(raw, None, tmp_path / "dash", None, tmp_path / "grid.csv", previous, NOW)
    try:
        res, fnd = run_rules(ctx, only)
    finally:
        ctx.close()
    return {r["id"]: r for r in res}, fnd, ctx


def codes(findings, rule):
    return [f.get("v", {}).get("issue_code") for f in findings if f["r"] == rule]


# ---------------------------------------------------------------- catalogue
def test_catalogue_is_complete_and_bilingual():
    ids = [r["id"] for r in catalog.RULES]
    assert len(ids) == len(set(ids))
    fields = ("title", "description", "logic", "threshold", "action", "limits", "detail")
    for r in catalog.RULES:
        assert r["category"] in catalog.CATEGORIES and r["kind"] in catalog.KINDS and r["severity"] in catalog.SEVERITIES
        for lang in ("de", "en"):
            assert all(r[lang][f].strip() for f in fields), (r["id"], lang)
        assert r["executable"] == (r["id"] in rules.FUNCS), r["id"]       # every executable rule is implemented
    assert all(len(v) == 2 and all(v) for v in catalog.ISSUES.values())


def test_rules_keep_errors_anomalies_hints_and_deficits_apart():
    kinds = {r["id"]: r["kind"] for r in catalog.RULES}
    assert kinds["DQ-V02"] == "deficit" and catalog.RULE_INDEX["DQ-V02"]["category"] == "supply"
    assert kinds["DQ-S03"] == "review"          # stops outside the extract are not a supplier error
    assert kinds["DQ-F11"] == "anomaly" and kinds["DQ-S01"] == "error"


# ---------------------------------------------------------------- engine behaviour
def test_clean_feed_passes_and_missing_data_is_not_executable(tmp_path):
    res, fnd, _ = run_feed(tmp_path)
    raw_only = [r["id"] for r in catalog.RULES if r["executable"] and set(r["needs"]) <= {"raw"}]
    failed = {i: (res[i]["status"], codes(fnd, i)) for i in raw_only if res[i]["status"] != "passed"}
    # the toy feed has no archive / manifest counts beyond stops; P04 lacks the pipeline artefacts
    assert set(failed) <= {"DQ-P02", "DQ-P04"}, failed
    for rid in ("DQ-S08", "DQ-F05", "DQ-F11", "DQ-P06", "DQ-V01", "DQ-V02"):
        assert res[rid]["status"] == "not_executable", rid         # needs warehouse or export
    for r in catalog.RULES:
        if r["category"] == "realtime":
            assert res[r["id"]]["status"] == "not_executable" and res[r["id"]]["status"] != "passed"


def test_master_data_errors_are_found(tmp_path):
    res, fnd, _ = run_feed(tmp_path, extra={
        "stops.txt": ["de:09161:1:0:1,Doppelt,48.74,11.43,0,",       # duplicate id
                      "de:09161:9:0:1,,48.75,11.44,0,",               # missing name, unused
                      "de:09161:8:0:1,Null,0,0,0,",                   # (0,0)
                      "12345,Ohne DHID,48.70,11.40,0,",               # no DHID
                      "de:09161:7:0:1_G_G,Doppelzusatz,48.71,11.41,0,",
                      "de:09161:6:0:1_G,Konvention,48.72,11.42,0,"],
        "trips.txt": ["R9,S1,T9,X,0"],                                # route does not exist
        "stop_times.txt": ["T9,de:09564:1,1,0,09:00:00,09:00:00", "T9,de:09161:1:0:1,2,0,09:10:00,09:10:00"],
    })
    assert res["DQ-S01"]["status"] == "findings" and any("stops.txt" in f["k"] for f in fnd if f["r"] == "DQ-S01")
    assert any(f["v"]["field"] == "route_id" for f in fnd if f["r"] == "DQ-S02")
    assert [f["k"] for f in fnd if f["r"] == "DQ-S03"] == ["de:09564:1"]          # outside the extract: review
    assert "de:09161:9:0:1" in [f["k"] for f in fnd if f["r"] == "DQ-S05"]
    assert "de:09161:8:0:1" in [f["k"] for f in fnd if f["r"] == "DQ-S06"]
    assert not any("la" in f for f in fnd if f["r"] == "DQ-S06")                  # never placed on the map
    s07 = codes(fnd, "DQ-S07")
    assert "no_dhid" in s07 and "double_suffix" in s07 and len(s07) == 2           # "_G" alone is not reported
    assert "de:09161:9:0:1" in [f["k"] for f in fnd if f["r"] == "DQ-S04"]


def test_timetable_errors_are_found(tmp_path):
    res, fnd, _ = run_feed(tmp_path, extra={
        "stops.txt": ["de:09161:4:0:1,Fern,49.20,11.43,0,"],          # about 50 km north
        "routes.txt": ["R2,A1,20,,99", "R3,A1,30,,3"],
        "trips.txt": ["R1,S1,T3,Nordbahnhof,0", "R1,S1,T4,Nordbahnhof,0", "R3,S1,T5,Fern,0", "R1,S1,T6,X,0",
                      "R1,S1,T7,X,0", "R1,S2,T8,X,0"],
        "stop_times.txt": [
            "T3,de:09161:1:0:1,1,0,09:00:00,08:59:00", "T3,de:09161:2:0:1,2,0,08:50:00,08:50:00",   # dep<arr, backwards
            "T4,de:09161:1:0:1,1,0,10:00:00,10:00:00", "T4,de:09161:2:0:1,1,0,10:05:00,10:05:00",   # duplicate sequence
            "T5,de:09161:1:0:1,1,0,11:00:00,11:00:00", "T5,de:09161:4:0:1,2,0,11:01:00,11:01:00",   # 50 km in 1 min
            "T6,de:09161:1:0:1,1,1,12:00:00,12:00:00", "T6,de:09161:2:0:1,2,1,12:05:00,12:05:00",
            "T6,de:09161:3:0:1,3,0,12:10:00,12:10:00",                                               # no boarding
            "T7,de:09161:1:0:1,1,0,07:00:00,07:00:00", "T7,de:09161:2:0:1,2,0,07:05:00,07:05:00",
            "T7,de:09161:3:0:1,3,0,07:10:00,07:10:00",                                               # duplicate of T1
            "T8,de:09161:1:0:1,1,0,13:00:00,13:00:00"],                                              # one stop only
        "calendar.txt": ["S2,1,1,1,1,1,0,0,20261231,20261201"],      # start after end
        "calendar_dates.txt": ["S1,20261225,3"],                      # invalid exception type
    })
    f01 = codes(fnd, "DQ-F01")
    assert "dep_before_arr" in f01 or "arr_before_prev_dep" in f01
    assert set(codes(fnd, "DQ-F02")) >= {"dup_seq", "lt2"}
    assert set(codes(fnd, "DQ-F03")) >= {"start_after_end", "exception_type"}
    assert any(f["k"].startswith("R3|") for f in fnd if f["r"] == "DQ-F07")
    assert "invalid" in codes(fnd, "DQ-F09")
    assert any(f["v"]["n"] == 2 for f in fnd if f["r"] == "DQ-F10")
    assert "T6" in [f["k"] for f in fnd if f["r"] == "DQ-F12"]


def test_timeliness_schema_and_checksum_changes(tmp_path):
    res, fnd, ctx = run_feed(tmp_path, replace={"feed_info.txt": ["DELFI e.V.,https://www.delfi.de,de,20261101,20261220,2026-11-01T10:00:00"]})
    assert set(codes(fnd, "DQ-P01")) == {"old_export", "ends_soon"}
    prev = {"schema": dict(ctx.facts["schema"], **{"routes.txt": ["route_id", "route_type"]}),
            "checksums": {k: "0" * 64 for k in ctx.facts["checksums"]}}
    res2, fnd2, _ = run_feed(tmp_path / "b", previous=prev)
    assert "schema_changed" in codes(fnd2, "DQ-P03")
    assert len(codes(fnd2, "DQ-P07")) == len(ctx.facts["checksums"])


def test_missing_required_column_is_reported(tmp_path):
    raw = write_feed(tmp_path / "gtfs")
    (raw / "agency.txt").write_text("agency_id,agency_name\nA1,Stadtbus\n", encoding="utf-8")
    ctx = Context(raw, None, tmp_path, None, tmp_path / "g.csv", None, NOW)
    try:
        res, fnd = run_rules(ctx, ["DQ-P03"])
    finally:
        ctx.close()
    assert {f["v"]["column"] for f in fnd} == {"agency_url", "agency_timezone"}


def test_finding_ids_are_stable(tmp_path):
    _, a, _ = run_feed(tmp_path / "a", extra={"stops.txt": ["de:09161:9:0:1,,48.75,11.44,0,"]})
    _, b, _ = run_feed(tmp_path / "b", extra={"stops.txt": ["de:09161:9:0:1,,48.75,11.44,0,"]})
    assert sorted(f["id"] for f in a) == sorted(f["id"] for f in b)


def test_duckdb_is_resource_limited(tmp_path):
    _, _, ctx = run_feed(tmp_path, only=["DQ-S01"])
    raw = write_feed(tmp_path / "x")
    c = Context(raw, None, tmp_path, None, tmp_path / "g.csv", None, NOW)
    try:
        threads = c.con.execute("SELECT current_setting('threads')").fetchone()[0]
        mem = c.con.execute("SELECT current_setting('memory_limit')").fetchone()[0]
    finally:
        c.close()
    assert int(threads) <= 2 and ("GiB" in mem or "GB" in mem)


# ---------------------------------------------------------------- DQ-F11 on a synthetic warehouse
def _coverage_case(tmp_path, a2_days):
    """Two operators over 28 days: A1 runs 30 trips every day, A2 runs 25 trips on the days in a2_days."""
    import datetime as dt

    import duckdb
    trips = [f"R1,S1,T1_{i},X,0" for i in range(30)] + [f"R2,S2,T2_{i},Y,0" for i in range(25)]
    raw = write_feed(tmp_path / "gtfs", extra={"agency.txt": ["A2,Regionalbus Test,https://example.org,Europe/Berlin"],
                                                 "routes.txt": ["R2,A2,20,,3"], "trips.txt": trips[2:]})   # T1_0/T1_1: T1/T2 of the base feed
    start = dt.date(2027, 1, 4)                                   # a Monday
    days = [start + dt.timedelta(days=i) for i in range(28)]
    db = tmp_path / "wh.duckdb"
    con = duckdb.connect(str(db))
    con.execute("CREATE TABLE t_stop_events (trip_id VARCHAR, stop_id VARCHAR, seq INTEGER, dep_sec INTEGER, pickup_type VARCHAR, is_last BOOLEAN)")
    con.execute("INSERT INTO t_stop_events VALUES ('T1_0', 'de:09161:1:0:1', 1, 0, '0', false)")
    con.execute("CREATE TABLE t_stops (stop_id VARCHAR, halt_id VARCHAR)")
    con.execute("CREATE TABLE t_service_days (service_id VARCHAR, service_date DATE)")
    con.execute("CREATE TABLE t_feed_coverage (service_date DATE, dow INTEGER, n_trips INTEGER, n_routes INTEGER)")
    for i, d in enumerate(days):
        con.execute("INSERT INTO t_service_days VALUES ('S1', ?)", [d])
        on = i in a2_days
        if on:
            con.execute("INSERT INTO t_service_days VALUES ('S2', ?)", [d])
        con.execute("INSERT INTO t_feed_coverage VALUES (?, ?, ?, ?)", [d, (d.isoweekday() % 7), 30 + (25 if on else 0), 2])
    con.close()
    ctx = Context(raw, db, tmp_path / "dash", None, tmp_path / "g.csv", None, NOW)
    try:
        res, fnd = run_rules(ctx, ["DQ-F11"])
    finally:
        ctx.close()
    return res[0], [f for f in fnd if f["e"] == "agency_range"], [f for f in fnd if f["e"] == "day"]


def test_f11_reports_a_suspected_operator_gap_with_days_and_span(tmp_path):
    # A2 delivers for 14 days and then nothing; one single delivered day inside the gap (day 20)
    res, ranges, day_hits = _coverage_case(tmp_path, set(range(14)) | {20})
    assert res["status"] == "findings"
    assert len(ranges) == 1, ranges
    v = ranges[0]["v"]
    assert ranges[0]["n"] == "Regionalbus Test" and v["issue_code"] == "agency_gap"
    assert v["start"] == "2027-01-18" and v["end"] == "2027-01-31"
    assert v["span"] == 14 and v["days"] == 13          # remarkable days and calendar span are kept apart
    assert v["low"] == 0 and v["high"] == 0 and v["ref_low"] >= 20
    assert all(f["v"]["issue_code"] == "day_low" for f in day_hits)   # single days stay day hints, never a period


def test_f11_ignores_short_dips_and_complete_deliveries(tmp_path):
    res, ranges, _ = _coverage_case(tmp_path, set(range(28)) - {9, 10})      # two missing days: holiday-like
    assert not ranges and res["status"] in ("passed", "findings")
    res2, ranges2, _ = _coverage_case(tmp_path / "b", set(range(28)))
    assert not ranges2 and res2["status"] == "passed"


# ---------------------------------------------------------------- real export (when generated)
DQ = PROJECT_ROOT / "dashboard" / "dq" / "dq.json"


@pytest.mark.skipif(not DQ.exists(), reason="dq.json not generated")
def test_real_export_is_consistent():
    d = json.loads(DQ.read_text(encoding="utf-8"))
    assert d["meta"]["format"] == "ingobility-dq" and d["meta"]["catalog_version"] == catalog.CATALOG_VERSION
    res = {r["id"]: r for r in d["results"]}
    assert set(res) == set(catalog.RULE_INDEX)
    for r in d["results"]:
        assert r["status"] in ("passed", "findings", "not_executable", "error")
        if r["status"] == "passed":
            assert r["findings"] == 0
    assert not [r["id"] for r in d["results"] if r["status"] == "error"]
    ids = [f["id"] for f in d["findings"]]
    assert len(ids) == len(set(ids))
    for f in d["findings"]:
        assert f["r"] in res and (("la" in f) == ("lo" in f))
        code = f.get("v", {}).get("issue_code")
        assert code is None or code in d["issues"], code
