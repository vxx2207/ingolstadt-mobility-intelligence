"""Transit layer: one test per bug that was fixed (see docs/aenderungen.md).

A tiny hand-written GTFS feed in DELFI style is built in a temp directory:

* calendar.txt with all-zero weekday flags; service days only in calendar_dates
* a second, weekly service with a removal exception
* times past midnight and without leading zero ("7:05:00", "24:10:00")
* line L1 in two directions with different frequencies (15 vs 30 min)
* a trip looping through two platforms of the same halt
* a halt in Landkreis Eichstaett (DHID de:09176:...) and one outside the region
* a long-distance train (route_type 101) that must not count as OePNV
"""
from __future__ import annotations

import datetime as dt
import json

import pandas as pd
import pytest

from ingomob.holidays import bavarian_holidays, easter_sunday
from ingomob.transit_build import build_transit, pick_stichtage
from ingomob.warehouse import query_df

A1, A2 = "de:09161:100:1:1", "de:09161:100:1:2"   # halt A, two platforms (city)
B = "de:09161:200:0:1"                             # halt B (city)
C = "de:09176:300:0:1"                             # halt C, Landkreis Eichstaett
X = "de:09162:400:0:1"                             # Munich - outside the VGI region


def _t(minutes: int) -> str:
    """GTFS time without leading zero, may exceed 24h (DELFI style)."""
    return f"{minutes // 60}:{minutes % 60:02d}:00"


def _write(d, name, rows, cols):
    pd.DataFrame(rows, columns=cols).to_csv(d / name, index=False)


@pytest.fixture
def mini_gtfs(tmp_path, isolated_env, monkeypatch):
    d = tmp_path / "gtfs"
    d.mkdir()
    monkeypatch.delenv("INGOMOB_TRANSIT_REGION", raising=False)
    _write(d, "stops.txt", [
        [A1, "Rathaus", 48.7630, 11.4250, "0", ""], [A2, "Rathaus", 48.7631, 11.4252, "0", ""],
        [B, "Nordbahnhof", 48.7800, 11.4300, "0", ""], [C, "Gaimersheim", 48.8070, 11.3700, "0", ""],
        [X, "München", 48.1400, 11.5600, "0", ""]],
        ["stop_id", "stop_name", "stop_lat", "stop_lon", "location_type", "parent_station"])
    _write(d, "agency.txt", [["1", "Omnibus"], ["2", "DB Fernverkehr AG"]], ["agency_id", "agency_name"])
    _write(d, "routes.txt", [["L1", "1", "1", "", "3"], ["ICE", "2", "ICE 1", "", "101"]],
           ["route_id", "agency_id", "route_short_name", "route_long_name", "route_type"])
    # S1: DELFI style, flags all 0, days only via calendar_dates (Tue-Thu of two weeks)
    # S2: weekly Tue-Thu pattern, but removed on 2027-01-12
    _write(d, "calendar.txt", [
        ["S1", 0, 0, 0, 0, 0, 0, 0, "20270101", "20270131"],
        ["S2", 0, 1, 1, 1, 0, 0, 0, "20270101", "20270131"]],
        ["service_id", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
         "sunday", "start_date", "end_date"])
    s1_days = ["20270112", "20270113", "20270114", "20270119", "20270120", "20270121",
               "20270106"]   # 06.01. = Heilige Drei Koenige (holiday, must never be a Stichtag)
    _write(d, "calendar_dates.txt",
           [["S1", day, 1] for day in s1_days] + [["S2", "20270112", 2]],
           ["service_id", "date", "exception_type"])
    trips, st = [], []

    def trip(tid, route, service, direction, stops_times, headsign=""):
        trips.append([route, service, tid, direction, headsign])
        for seq, (stop, minute) in enumerate(stops_times):
            st.append([tid, stop, seq, _t(minute), _t(minute)])

    # L1 direction 0: A -> B -> C every 15 min, 06:00-09:00 (13 trips)
    for k, m in enumerate(range(360, 541, 15)):
        trip(f"d0_{k}", "L1", "S1", "0", [(A1, m), (B, m + 8), (C, m + 20)], "Gaimersheim")
    # L1 direction 1: C -> B -> A every 30 min, offset 5 min (7 trips)
    for k, m in enumerate(range(365, 546, 30)):
        trip(f"d1_{k}", "L1", "S1", "1", [(C, m), (B, m + 12), (A2, m + 20)], "Rathaus")
    # night trip past midnight: leaves A at 24:10 on the service day
    trip("night", "L1", "S1", "0", [(A1, 24 * 60 + 10), (B, 24 * 60 + 18), (C, 24 * 60 + 30)])
    # loop: one trip serves both platforms of halt A, one minute apart
    trip("loop", "L1", "S1", "0", [(B, 700), (A1, 710), (A2, 711), (C, 725)])
    # long-distance train via B to Munich (outside region)
    trip("ice", "ICE", "S1", "0", [(B, 600), (X, 660)])
    # S2 trip - its removal on 12.01. must be honoured
    trip("s2", "L1", "S2", "0", [(A1, 1000), (B, 1008)])
    _write(d, "trips.txt", trips,
           ["route_id", "service_id", "trip_id", "direction_id", "trip_headsign"])
    _write(d, "stop_times.txt", st,
           ["trip_id", "stop_id", "stop_sequence", "arrival_time", "departure_time"])
    return isolated_env, d


@pytest.fixture
def built(mini_gtfs):
    s, d = mini_gtfs
    info = build_transit(s, d)
    return s, d, info


# --- Bug: SQL expected service_id weekday/saturday/sunday --------------------
def test_calendar_dates_only_feed_has_service_days(built):
    days = query_df("SELECT service_id, CAST(service_date AS VARCHAR) d FROM t_service_days "
                    "WHERE service_id = 'S1' ORDER BY d")
    assert "2027-01-12" in set(days.d), "DELFI-style calendar_dates additions were ignored"


def test_calendar_dates_removal_is_honoured(built):
    days = set(query_df("SELECT CAST(service_date AS VARCHAR) d FROM t_service_days "
                        "WHERE service_id = 'S2'").d)
    assert "2027-01-13" in days and "2027-01-12" not in days


# --- Bug: departure times after 24:00 -----------------------------------------
def test_times_past_midnight_are_kept_and_ordered(built):
    ev = query_df("SELECT dep_sec FROM t_stop_events WHERE trip_id = 'night' ORDER BY dep_sec")
    assert ev.dep_sec.tolist()[0] == 24 * 3600 + 10 * 60
    last = query_df("SELECT last_dep_sec FROM mart_t_route_dir WHERE day_type='werktag' "
                    "AND line='1' AND direction_key='0'").last_dep_sec[0]
    assert last >= 24 * 3600, "the 24:10 departure must be the last one of the service day"


def test_non_padded_hours_parse(built):
    ev = query_df("SELECT dep_sec FROM t_stop_events WHERE trip_id = 'd0_0' AND seq = 0")
    assert ev.dep_sec[0] == 6 * 3600


# --- Bug: headway mixed both directions ---------------------------------------
def test_headway_is_computed_per_direction(built):
    rd = query_df("SELECT direction_key, median_gap_nvz_min FROM mart_t_route_dir "
                  "WHERE day_type='werktag' AND line='1' ORDER BY direction_key")
    gaps = dict(zip(rd.direction_key, rd.median_gap_nvz_min, strict=True))
    assert gaps == {"0": 15.0, "1": 30.0}, f"directions mixed: {gaps}"


def test_loop_through_two_platforms_counts_once(built):
    n = query_df("SELECT COUNT(*) n FROM t_day_events WHERE trip_id='loop' "
                 "AND halt_id='de:09161:100' AND day_type='werktag'").n[0]
    assert n == 1


# --- Bug: fixed window 01-06/2025 -----------------------------------------------
def test_stichtage_come_from_the_feed_not_2025(built):
    _, _, info = built
    dates = {r["day_type"]: r["service_date"][:10] for r in info["stichtage"]}
    assert dates["werktag"].startswith("2027-01")
    assert dates["werktag"] != "2027-01-06", "a public holiday was chosen as Normalwerktag"
    # period = first/last service day found in calendar + calendar_dates (S2 runs Tue-Thu)
    assert info["service_period"] == ["2027-01-05", "2027-01-28"]


def test_stichtag_rule_prefers_the_dominant_timetable():
    days = pd.date_range("2027-01-05", "2027-02-25", freq="D")
    counts = pd.DataFrame({"service_date": days,
                           "n_trips": [2600 if d.month == 1 and d.day < 10 else 3680 for d in days]})
    st = pick_stichtage(counts)
    wk = st.set_index("day_type").loc["werktag"]
    assert wk.n_trips == 3680 and wk.service_date.weekday() in (1, 2, 3)


def test_stichtag_skips_periods_where_the_feed_lacks_lines():
    """DELFI Dec 2026: after 12.12. whole suppliers are missing - more days, fewer lines."""
    days = pd.date_range("2026-11-24", "2027-02-25", freq="D")
    early = days < pd.Timestamp("2026-12-12")
    counts = pd.DataFrame({"service_date": days,
                           "n_trips": [4500 if e else 3670 for e in early],
                           "n_routes": [194 if e else 154 for e in early]})
    wk = pick_stichtage(counts).set_index("day_type").loc["werktag"]
    assert wk.service_date < dt.date(2026, 12, 12) and wk.n_routes == 194
    assert "194 Linien" in wk.rule


def test_holidays_are_computed_for_any_year():
    assert easter_sunday(2027) == dt.date(2027, 3, 28)
    h = bavarian_holidays(2027)
    assert h[dt.date(2027, 3, 26)] == "Karfreitag" and h[dt.date(2027, 3, 29)] == "Ostermontag"
    assert dt.date(2027, 1, 6) in h


# --- Bug: Umland stops assigned to Ingolstadt districts -----------------------
def test_umland_halt_keeps_its_own_kreis(built):
    h = query_df("SELECT halt_id, kreis FROM mart_t_halt").set_index("halt_id").kreis
    assert h["de:09176:300"] == "09176"
    assert h["de:09161:100"] == "09161"


def test_halts_outside_region_and_long_distance_are_excluded(built):
    halts = set(query_df("SELECT halt_id FROM mart_t_halt").halt_id)
    assert "de:09162:400" not in halts
    lines = set(query_df("SELECT line FROM mart_t_route_dir").line)
    assert "ICE 1" not in lines


# --- Bug: live/transit analysis coupled to traffic CSV ------------------------
def test_transit_runs_without_any_traffic_data(mini_gtfs):
    s, d = mini_gtfs
    assert not (s.raw_dir / "traffic_counts.csv").exists()
    build_transit(s, d)
    from ingomob.transit_quality import summarize
    summ = summarize(s)
    assert summ["n_halts"] == 3 and not summ["simulated"]
    saved = json.loads((s.processed_dir / "transit_quality.json").read_text(encoding="utf-8"))
    assert saved["thresholds"]["stadt_grenzwert_min"] == 40.0
    assert "Leitlinie" in saved["thresholds"]["stadt_grenzwert_quelle"]
    assert "Annahme" not in saved["thresholds"]["umland_quelle"]


def test_transit_export_writes_view_and_report(mini_gtfs):
    from ingomob.transit_export import export
    from ingomob.transit_quality import summarize
    s, d = mini_gtfs
    build_transit(s, d)
    summarize(s)
    out = export(s)
    assert out["json"].endswith("oepnv.json") and not out["simulated"]
    payload = json.loads((s.dashboard_dir / "oepnv.json").read_text(encoding="utf-8"))
    assert {"meta", "kpis", "kreise", "linien", "haltestellen", "datenlage"} <= set(payload)
    assert payload["meta"]["wertart"].startswith("Planwert")
    report = (s.reports_dir / "oepnv_bericht.md").read_text(encoding="utf-8")
    assert "Planwerte" in report and "Leitlinie" in report


def test_demo_transit_never_overwrites_the_real_view(pipeline):
    from ingomob.transit_export import export
    from ingomob.transit_quality import summarize
    summarize(pipeline)
    out = export(pipeline)
    assert out["simulated"] and out["json"].endswith("oepnv_simuliert.json")


def test_html_reads_only_keys_the_export_writes():
    import re

    from ingomob.config import PROJECT_ROOT
    src = "".join(f.read_text(encoding="utf-8")
                  for f in (PROJECT_ROOT / "dashboard" / "assets" / "js").rglob("*.js"))
    used = set(re.findall(r"\bD\.(\w+)", src))
    assert used, "frontend does not read the export"
    assert used <= {"meta", "kpis", "kreise", "linien", "haltestellen", "datenlage",
                    "einwohner", "gemeinden", "zellen_ohne", "profile", "abgleich", "stunden"}, used


def test_export_carries_daily_line_metrics_and_profiles(mini_gtfs):
    from ingomob.transit_export import build_payload
    from ingomob.transit_quality import summarize
    s, d = mini_gtfs
    build_transit(s, d)
    summarize(s)
    p = build_payload(s)
    line = next(x for x in p["linien"] if x["line"] == "1" and str(x["direction_key"]) == "0")
    assert line["tage"]["werktag"]["takt"] == 15.0
    prof = p["profile"][line["id"]]["werktag"]
    assert len(prof) == 30 and prof[6] == 4          # 06:00, 06:15, 06:30, 06:45 at halt A
    # hourly departures per district add up to the departure KPI of each day type
    for day in ("werktag", "samstag", "sonntag"):
        total = sum(sum(v.get(day, [])) for v in p["stunden"].values())
        assert total == p["kpis"][f"dep_{day}"], day
    assert prof[24] >= 1, "the 24:10 departure belongs to hour 24 of the service day"
    halt = next(h for h in p["haltestellen"] if h["halt_id"] == "de:09161:100")
    assert line["id"] in halt["linien"] and halt["klasse_key"] in {"erfuellt", "unter_grenzwert"}


def test_underserved_definition_follows_the_leitlinie():
    from ingomob.transit_quality import THRESHOLDS, classify_halts
    halts = pd.DataFrame({
        "kreis": ["09161", "09161", "09176", "09176", "09176"],
        "kursintervall_nvz_min": [30.0, 45.0, 300.0, 600.0, None],
        "dep_werktag": [60, 40, 8, 4, 0], "dep_bedarf_werktag": [0, 0, 0, 0, 4]})
    k = classify_halts(halts)["klasse"].tolist()
    # city: > 40 min fails; Umland: < 6 departures (3 Fahrtenpaare) fails
    assert k == ["erfüllt", "unter Grenzwert", "erfüllt", "unter Grenzwert", "nur Bedarfsverkehr"]
    assert "Leitlinie" in THRESHOLDS["umland_quelle"] and "C5" in THRESHOLDS["umland_quelle"]
