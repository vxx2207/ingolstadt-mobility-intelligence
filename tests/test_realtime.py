"""Realtime monitoring (2.3): aggregation of the local capture history and the realtime
quality rules, on small synthetic capture databases with known answers."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import duckdb
import pytest

from ingomob.dq import catalog
from ingomob.dq import rules as R
from ingomob.realtime import aggregate as A

DAY = "2026-12-10"
BERLIN = timezone(timedelta(hours=1))
T0 = datetime(2026, 12, 10, 14, 0, tzinfo=BERLIN)            # first snapshot, 14:00 local


def su(seq, delay, rel="SCHEDULED", stop=None):
    return {"stop_id": stop or f"S{seq}", "stop_sequence": seq, "relationship": rel, "resolved_stop_id": stop or f"S{seq}",
            "assigned_stop_id": None, "district": "09161", "arrival_delay": None, "arrival_time": None,
            "arrival_uncertainty": None, "arrival_scheduled_time": None, "departure_delay": delay, "departure_time": None,
            "departure_uncertainty": None, "departure_scheduled_time": None}


def make_home(tmp_path, polls, obs, with_schedule=True):
    """polls: [(poll_id, started_at, outcome, http, freshness, age_s, is_replay, exact, cand)]
    obs: [(poll_id, trip_id, relationship, [stop updates][, static_version])]"""
    home = tmp_path / "rt"
    store = home / ".local" / "continuous" / "gtfsde"
    store.mkdir(parents=True)
    (home / "continuous-config.json").write_text(json.dumps({
        "storage": ".local/continuous", "schedule_archive": ".local/schedules", "max_age_seconds": 90,
        "sources": {"gtfsde": {"interval_seconds": 300, "schedule": "gtfsde-test"},
                    "delfi-tu": {"interval_seconds": 300, "schedule": "delfi-test"}}}), encoding="utf-8")
    con = duckdb.connect(str(store / "capture.duckdb"))
    con.execute("""CREATE TABLE polls (poll_id VARCHAR, source VARCHAR, static_version VARCHAR, started_at TIMESTAMPTZ,
        retrieved_at TIMESTAMPTZ, feed_timestamp BIGINT, feed_age_seconds DOUBLE, freshness VARCHAR, outcome VARCHAR,
        http_status INTEGER, interval_seconds INTEGER, retry_not_before TIMESTAMPTZ, new_rows BIGINT, is_replay BOOLEAN, detail JSON)""")
    su_t = ("STRUCT(stop_id VARCHAR, stop_sequence INTEGER, relationship VARCHAR, resolved_stop_id VARCHAR, assigned_stop_id VARCHAR, "
            "district VARCHAR, arrival_delay BIGINT, arrival_time BIGINT, arrival_uncertainty BIGINT, arrival_scheduled_time BIGINT, "
            "departure_delay BIGINT, departure_time BIGINT, departure_uncertainty BIGINT, departure_scheduled_time BIGINT)[]")
    con.execute(f"""CREATE TABLE observations (observation_id VARCHAR, source VARCHAR, source_ref VARCHAR, license VARCHAR,
        static_version VARCHAR, feed_sha256 VARCHAR, retrieved_at TIMESTAMPTZ, feed_timestamp BIGINT, capture_day DATE, kind VARCHAR,
        entity_id VARCHAR, mode VARCHAR, trip_id VARCHAR, service_date VARCHAR, route_id VARCHAR, line VARCHAR, agency_id VARCHAR,
        agency_name VARCHAR, relationship VARCHAR, update_timestamp BIGINT, trip_delay INTEGER, stop_updates {su_t},
        alert_json VARCHAR, poll_id VARCHAR)""")
    feed_ts = {}
    for pid, at, outcome, http, fresh, age, replay, exact, cand in polls:
        ts = int((at - timedelta(seconds=age or 0)).timestamp())
        feed_ts[pid] = ts
        con.execute("INSERT INTO polls VALUES (?, 'gtfsde', 'V1', ?, ?, ?, ?, ?, ?, ?, 300, NULL, 0, ?, ?)",
                    [pid, at, at, ts, age, fresh, outcome, http, replay,
                     json.dumps({"regional_exact": exact, "regional_candidates": cand, "static_version": "V1"})])
    for i, (pid, trip, rel, ups, *ver) in enumerate(obs):
        con.execute("INSERT INTO observations VALUES (?, 'gtfsde', 'x', 'CC BY-SA 4.0', ?, 'h', now(), ?, ?, 'trip_update', ?, 'bus', ?, "
                    "'20261210', 'R1', '10', 'A1', 'Testbus', ?, NULL, NULL, ?, NULL, ?)",
                    [f"o{i}", ver[0] if ver else "V1", feed_ts[pid], DAY, f"e{i}", trip, rel, ups, pid])
    con.close()
    if with_schedule:
        sched = home / ".local" / "schedules" / "gtfsde-test"
        sched.mkdir(parents=True)
        c = duckdb.connect()
        # four trips of line 10; T1..T3 run in the region 13:00-15:00, T4 runs 18:00-19:00
        c.execute(f"""COPY (SELECT 'V1' AS static_version, DATE '{DAY}' AS service_day, t AS trip_id, 'R1' AS route_id, 'A1' AS agency_id,
                   'Testbus' AS agency_name, '10' AS line, 'bus' AS mode, 'S' AS service_id, f AS first_departure_seconds, l AS last_event_seconds,
                   f AS regional_first_seconds, l AS regional_last_seconds
                   FROM (VALUES ('T1', 46800, 54000), ('T2', 46800, 54000), ('T3', 46800, 54000), ('T4', 64800, 68400)) v(t, f, l))
                   TO '{(sched / "planned_journeys.parquet").as_posix()}' (FORMAT PARQUET)""")
        c.execute(f"""COPY (SELECT 'S' || i AS stop_id, 'Halt ' || i AS stop_name, NULL AS parent_station, 48.7 + i / 100 AS stop_lat,
                   11.4 AS stop_lon, 0 AS location_type, NULL AS platform_code, '09161' AS kreis FROM range(1, 4) r(i))
                   TO '{(sched / "stops.parquet").as_posix()}' (FORMAT PARQUET)""")
        c.execute(f"""COPY (SELECT t AS trip_id, CAST(s AS VARCHAR) AS stop_sequence, 'S' || s AS stop_id, '14:0' || s || ':00' AS arrival_time,
                   '14:0' || s || ':00' AS departure_time FROM (VALUES ('T1'), ('T2'), ('T3'), ('T4')) v(t), range(1, 4) r(s))
                   TO '{(sched / "stop_times.parquet").as_posix()}' (FORMAT PARQUET)""")
        (sched / "archive.json").write_text(json.dumps({"namespace": "gtfsde", "static_version": "V1"}), encoding="utf-8")
        c.close()
    return home


@pytest.fixture(params=["Europe/Berlin", "UTC", "America/New_York"])
def session_tz(request, monkeypatch):
    """Run the aggregation with different DuckDB session time zones (CI runs in UTC). Exported times
    are ISO strings with offset and must be compared as instants, never as local strings."""
    orig = A._connect

    def connect():
        con = orig()
        con.execute(f"SET TimeZone = '{request.param}'")
        return con
    monkeypatch.setattr(A, "_connect", connect)
    return request.param


def at(iso):
    return datetime.fromisoformat(iso)


def ok_poll(pid, at, age=30, replay=False, exact=3, cand=3):
    return (pid, at, "ok", 200, "fresh", age, replay, exact, cand)


@pytest.fixture
def base(tmp_path):
    """Two snapshots: T1 on time then +12 min (jump), T2 contradicting values in one header,
    T3 explicitly CANCELED, T4 (running later) without any message."""
    polls = [ok_poll("p1", T0), ok_poll("p2", T0 + timedelta(minutes=5)),
             ("p3", T0 + timedelta(minutes=10), "http_error", 503, None, None, False, None, None),
             ok_poll("p4", T0 + timedelta(minutes=15), age=200),                      # stale header (> 90 s)
             ok_poll("pr", T0 - timedelta(hours=1), replay=True)]                    # replay: not a live poll
    obs = [("p1", "T1", "SCHEDULED", [su(1, 0), su(2, 60)]),
           ("p2", "T1", "SCHEDULED", [su(1, 720), su(2, 780)]),
           ("p1", "T2", "SCHEDULED", [su(1, 120), su(1, 300), su(2, 120)]),          # seq 1: two different values
           ("p1", "T3", "CANCELED", []),
           ("p2", "T3", "CANCELED", [])]
    return make_home(tmp_path, polls, obs)


def source(doc, sid="gtfsde"):
    return next(s for s in doc["sources"] if s["id"] == sid)


def test_missing_home_gives_empty_export(tmp_path):
    doc = A.build(tmp_path / "nothing")
    assert doc["sources"] == [] and doc["meta"]["home_found"] is False


def test_cancellations_only_from_explicit_messages(base):
    s = source(A.build(base))
    assert [c["trip_id"] for c in s["cancellations"]] == ["T3"]                # T4 has no message: not a cancellation
    m = s["days"][0]["modes"]["bus"]
    assert (m["planned"], m["observed"], m["canceled"]) == (4, 3, 1)


def test_running_coverage_counts_trips_in_their_regional_window(base, session_tz):
    s = source(A.build(base))
    # at 14:00 and 14:05 T1-T3 are running (13:00-15:00); T4 (18:00) is not
    first = [x for x in s["snapshots"] if x["mode"] == "bus"][0]
    assert first["running"] == 3 and first["observed_running"] == 3


def test_conflicts_and_jumps_are_detected_and_excluded(base):
    s = source(A.build(base))
    assert s["conflicts"] == 2                                                  # both values of T2/seq 1 dropped
    assert [(j["trip_id"], j["max_change_s"]) for j in s["jumps"]] == [("T1", 720)]
    line = next(x for x in s["lines"] if x["line"] == "10")
    # latest prediction per stop: T1 -> median(720, 780) = 750; T2 -> only seq 2 = 120
    assert line["with_forecast"] == 2 and line["p50"] == pytest.approx((750 + 120) / 2)


def test_export_contains_no_raw_messages_or_credentials(base, tmp_path):
    doc = A.build(base)
    files = A.write(doc, tmp_path / "out")
    text = "".join(p.read_text(encoding="utf-8") for p in files.values())
    for forbidden in ("stop_updates", "alert_json", "feed_sha256", "MOBILITHEK", "password", ".p12", "dpapi"):
        assert forbidden not in text, forbidden
    assert doc["meta"]["licence"]["export"] == "CC BY-SA 4.0" and doc["meta"]["licence"]["attribution"]


def test_patterns_and_history_need_enough_service_days(base):
    s = source(A.build(base))
    assert s["patterns"]["status"] == "insufficient" and s["patterns"]["items"] == []
    rows = [{"line": "1", "mode": "bus", "hour": 7, "service_day": f"2026-12-0{d}", "p50": 240, "journeys": 4} for d in (1, 2, 3)]
    rows.append({"line": "2", "mode": "bus", "hour": 7, "service_day": "2026-12-01", "p50": 600, "journeys": 4})
    p = A.patterns(rows, 3)
    assert [(i["line"], i["delayed_days"]) for i in p["items"]] == [("1", 3)]  # line 2 only on one day


def test_source_without_history_is_reported_as_no_data(base):
    assert source(A.build(base), "delfi-tu")["status"] == "no_data"


def ctx_for(doc, now=None):
    return SimpleNamespace(rt=doc, now=now or (T0 + timedelta(hours=1)), facts={})


def test_realtime_rules_on_synthetic_history(base):
    doc = json.loads(json.dumps(A.build(base)))           # as read back from rt.json
    ctx = ctx_for(doc)
    n, out = R.r01_timeliness(ctx)
    assert n == 3 and [f["v"]["issue_code"] for f in out] == ["rt_header_age"]          # p4: 200 s > 90 s; replay ignored
    n, out = R.r06_outages(ctx)
    assert n == 4 and [f["v"]["http"] for f in out] == [503]
    n, out = R.r05_cancellations(ctx)
    assert [f["ln"] for f in out] == ["10"] and out[0]["v"]["status"] == "CANCELED"
    n, out = R.r04_predictions(ctx)
    assert {f["v"]["issue_code"] for f in out} == {"rt_conflict", "rt_jump"}
    n, out = R.r03_coverage(ctx)
    # first snapshot: 3 of 3 running trips reported; second: T2 missing -> 2 of 3 < 80 %
    assert n == 2 and [(f["v"]["observed"], f["v"]["running"]) for f in out] == [(2, 3)]
    n, out = R.r02_matching(ctx)
    assert n == 3 and out == []                            # live polls with VGI messages only (no replay, no error)
    with pytest.raises(R.NotExecutable):
        R.r07_interruptions(ctx)                           # on-demand collection has no interval


def test_old_last_poll_and_low_matching_are_findings(tmp_path):
    home = make_home(tmp_path, [ok_poll("p1", T0, exact=80, cand=100)], [("p1", "T1", "SCHEDULED", [su(1, 0)])])
    doc = json.loads(json.dumps(A.build(home)))
    ctx = ctx_for(doc, now=T0 + timedelta(days=2))
    assert [f["v"]["issue_code"] for f in R.r01_timeliness(ctx)[1]] == ["rt_last_poll"]
    assert R.r02_matching(ctx)[1][0]["v"]["share"] == 80.0
    # only T1 of three running trips reported -> 33 % < 80 %
    assert R.r03_coverage(ctx)[1][0]["v"]["share"] == pytest.approx(33.3)


def test_scheduled_collection_reports_gaps(base):
    doc = json.loads(json.dumps(A.build(base)))
    doc["meta"]["collector"] = "scheduled"
    n, out = R.r07_interruptions(ctx_for(doc))
    assert n == 3 and out == []                            # gaps of 5 min at a 5 min interval
    doc["sources"][0]["poll_log"].append({**doc["sources"][0]["poll_log"][-1], "at": (T0 + timedelta(hours=2)).isoformat()})
    assert len(R.r07_interruptions(ctx_for(doc))[1]) == 1


def test_realtime_rules_are_catalogued_and_executable():
    rt = [r for r in catalog.RULES if r["category"] == "realtime"]
    assert [r["id"] for r in rt] == [f"DQ-R0{i}" for i in range(1, 8)]
    assert all(r["executable"] and r["needs"] == ["realtime"] for r in rt)
    assert all(r["id"] in R.FUNCS for r in rt)
    for code in ("rt_header_age", "rt_last_poll", "rt_match", "rt_coverage", "rt_conflict", "rt_jump", "rt_canceled", "rt_outage", "rt_gap"):
        assert code in catalog.ISSUES


# ---------------------------------------------------------------- review of PR #14: regression tests

def test_other_schedule_version_is_not_joined_with_the_archive(tmp_path, session_tz):
    """trip_ids are reused across schedule versions: observations of V2 must not be matched with the
    archived V1 (planned trips, stop times, stops), and give no coverage rate."""
    polls = [ok_poll("p1", T0), ok_poll("p2", T0 + timedelta(minutes=5))]
    obs = [("p1", "T1", "SCHEDULED", [su(1, 0)], "V2"), ("p2", "T1", "SCHEDULED", [su(1, 900)], "V2"),
           ("p1", "T2", "SCHEDULED", [su(1, 60)], "V1"), ("p2", "T2", "SCHEDULED", [su(1, 60)], "V1")]
    s = source(A.build(make_home(tmp_path, polls, obs)))
    day = s["days"][0]
    assert day["static_versions"] == ["V1", "V2"] and day["version_match"] is False
    assert "planned" not in day["modes"]["bus"]                       # no planned base for a mixed day
    assert s["schedule_version_mismatch"] == 1
    # coverage and stop/hour joins only from V1 observations
    assert all(x["observed_running"] <= 1 for x in s["snapshots"])
    assert {st["journeys"] for st in s["stops"]} == {1}
    v2 = next(x for x in s["lines"] if x["static_version"] == "V2")
    assert v2["planned"] is None                                      # V2 route not counted against V1 plan
    # the jump of T1 (V2) is detected within V2 only
    assert [(j["trip_id"], j["max_change_s"]) for j in s["jumps"]] == [("T1", 900)]


def test_only_foreign_version_gives_no_coverage_rate(tmp_path):
    home = make_home(tmp_path, [ok_poll("p1", T0)], [("p1", "T1", "SCHEDULED", [su(1, 0)], "V9")])
    doc = json.loads(json.dumps(A.build(home)))
    s = source(doc)
    assert s["snapshots"] == [] and s["stops"] == [] and s["hours"] == []
    with pytest.raises(R.NotExecutable):
        R.r03_coverage(ctx_for(doc))


def test_replays_create_no_observations_and_no_latest_state(tmp_path, session_tz):
    """A replay of a stored feed (later than the live poll) must not count as a poll, observation or latest state."""
    polls = [ok_poll("p1", T0), ok_poll("pr", T0 + timedelta(hours=3), replay=True)]
    obs = [("p1", "T1", "SCHEDULED", [su(1, 0)]),
           ("pr", "T2", "SCHEDULED", [su(1, 0)]), ("pr", "T3", "CANCELED", [])]
    s = source(A.build(make_home(tmp_path, polls, obs)))
    assert (s["polls"]["total"], s["polls"]["ok"], s["polls"]["replay"]) == (1, 1, 1)
    assert at(s["last_ok"]["at"]) == T0                                # the live poll, not the later replay
    assert at(s["polls"]["last_at"]) == T0
    assert s["days"][0]["modes"]["bus"]["observed"] == 1               # T2/T3 from the replay are ignored
    assert s["cancellations"] == [] and s["days"][0]["snapshots"] == 1


def test_replay_only_source_is_treated_as_without_data(tmp_path):
    home = make_home(tmp_path, [ok_poll("pr", T0, replay=True)], [("pr", "T1", "SCHEDULED", [su(1, 0)])])
    doc = json.loads(json.dumps(A.build(home)))
    assert source(doc)["polls"]["total"] == 0 and R._rt_sources(ctx_for(doc)) == []


def test_jumps_without_two_comparable_feed_states_are_not_executable(tmp_path):
    home = make_home(tmp_path, [ok_poll("p1", T0)], [("p1", "T1", "SCHEDULED", [su(1, 0), su(2, 60)])])
    doc = json.loads(json.dumps(A.build(home)))
    assert source(doc)["jump_pairs"] == 0
    with pytest.raises(R.NotExecutable):
        R.r04_predictions(ctx_for(doc))                                # one feed state: never "passed"


def test_rules_without_basis_are_not_executable(tmp_path):
    # a failed live poll only: nothing to check for timeliness, matching, coverage, cancellations
    home = make_home(tmp_path, [("p1", T0, "http_error", 503, None, None, False, None, None)], [])
    doc = json.loads(json.dumps(A.build(home)))
    ctx = ctx_for(doc)
    for fn in (R.r01_timeliness, R.r02_matching, R.r03_coverage, R.r04_predictions, R.r05_cancellations):
        with pytest.raises(R.NotExecutable):
            fn(ctx)
    n, out = R.r06_outages(ctx)                                        # the failed poll itself is checkable
    assert n == 1 and len(out) == 1
    doc["meta"]["collector"] = "scheduled"
    with pytest.raises(R.NotExecutable):
        R.r07_interruptions(ctx_for(doc))                              # one poll: no interval


def test_engine_never_marks_a_realtime_rule_without_checks_as_passed(monkeypatch):
    from ingomob.dq import engine
    monkeypatch.setitem(R.FUNCS, "DQ-R02", lambda ctx: (0, []))
    ctx = SimpleNamespace(available=lambda: {"realtime"}, rt={}, now=T0, facts={})
    res, _ = engine.run_rules(ctx, only=["DQ-R02"])
    assert res[0]["status"] == "not_executable"


def test_age_at_retrieval_is_kept_apart_from_the_snapshot_time(base, session_tz):
    s = source(A.build(base))
    last = s["last_ok"]
    # age_s is the feed age at retrieval; the snapshot time is exported so the UI can show today's age
    assert last["age_s"] == 200
    assert at(last["at"]) == T0 + timedelta(minutes=15)
    assert at(last["feed_at"]) == T0 + timedelta(minutes=15) - timedelta(seconds=200)
