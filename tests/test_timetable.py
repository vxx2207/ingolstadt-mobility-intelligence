"""Timetable Change Intelligence: calculation tests taken over from the Codex pilot.

Synthetic GTFS fixtures only. No live feed, network, or project input writes.
"""
import json
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

import duckdb
import pandas as pd

from ingomob.timetable.archive import Archive, sha256
from ingomob.timetable.compare import Population, day_type, execute, paired_days, quality
from ingomob.timetable.matching import PROJECT, Stop, route_crosswalk, stop_crosswalk

SUN, MON, SAT = (date(2026, 12, day) for day in (13, 14, 19))
X, Y = PROJECT.transform(11.42, 48.76)


def station(key, name, offset=0):
    return Stop(key, name, "09161", "09161000", "SYNTHETIC", X+offset, Y, (key,))


def route(key, label="SYNTHETIC 7", code="100", stops=("s1", "s2", "s3")):
    return dict(route_id=key, agency_id="demo", agency_name="SYNTHETIC Agency",
                route_short_name=label, route_long_name="", route_type=code, stop_keys=stops)


class MatchingTests(unittest.TestCase):
    def test_calendar_pairing(self):
        self.assertEqual([day_type(d) for d in (SUN, MON, SAT)], ["sonntag", "werktag", "samstag"])
        self.assertEqual(paired_days(SUN, SUN, 2), [(SUN, SUN), (MON, MON)])
        with self.assertRaisesRegex(ValueError, "same weekday"):
            paired_days(SUN, MON, 1)

    def test_stop_id_changes_and_ambiguous_stops(self):
        a = {"a": station("a", "SYNTHETIC Stadt-Mitte")}
        b = {"b": station("b", "SYNTHETIC Stadt Mitte", 34)}
        (old, new), records = stop_crosswalk(a, b)
        self.assertEqual(old["a"], new["b"])
        self.assertEqual(records[0]["match_status"], "unique_name_distance")
        b["c"] = station("c", "SYNTHETIC Stadt Mitte", 7)
        _, records = stop_crosswalk(a, b)
        self.assertEqual({r["match_status"] for r in records}, {"ambiguous"})
        _, records = stop_crosswalk(a, {"a": station("a", "SYNTHETIC Stadt Mitte", 300)})
        self.assertEqual({r["match_status"] for r in records}, {"ambiguous"})

    def test_route_id_and_subtype_change(self):
        (old, new), records = route_crosswalk([route("100")], [route("106", code="106")])
        self.assertEqual(old["100"], new["106"])
        self.assertEqual(new["106"][1], "rail")
        self.assertTrue(records[0]["mode_from_counterpart"])
        self.assertEqual(records[0]["match_status"], "unique_label_and_corridor")
        _, records = route_crosswalk([route("x")], [route("y"), route("z")])
        self.assertEqual({r["match_status"] for r in records}, {"ambiguous"})
        _, records = route_crosswalk([route("x")], [route("x", stops=("s4", "s5"))])
        self.assertEqual({r["match_status"] for r in records}, {"ambiguous"})

    def test_vendor_drop_is_held_even_if_region_stable(self):
        facts = {"scheduled_trips": 500, "archive_scheduled_trips": 500,
                 "untimed_events": 0, "regional_stop_events": 600, "invalid_pickup_events": 0}
        a = dict(facts=facts, agencies=[dict(agency_name="SYNTHETIC Missing", trips=45),
                                      dict(agency_name="SYNTHETIC Other", trips=455)])
        b = dict(facts=facts, agencies=[dict(agency_name="SYNTHETIC Other", trips=500)])
        shell = SimpleNamespace(integrity={})
        finding = quality(a, b, shell, shell, "regular_pickup")
        self.assertEqual(finding["scope_status"], "review_possible_data_gap")
        self.assertEqual(finding["agency_flags"][0]["new_trips"], 0)
        self.assertEqual(finding["flags"], [])

    def test_large_vendor_shift_is_held_below_regional_cutoff(self):
        a = dict(facts=dict(scheduled_trips=1000, archive_scheduled_trips=1000,
                            untimed_events=0, regional_stop_events=1200, invalid_pickup_events=0),
                 agencies=[dict(agency_name="SYNTHETIC High volume", trips=1000)])
        b = dict(facts=dict(a["facts"], scheduled_trips=835, archive_scheduled_trips=835),
                 agencies=[dict(agency_name="SYNTHETIC High volume", trips=835)])
        shell = SimpleNamespace(integrity={})
        finding = quality(a, b, shell, shell, "regular_pickup")
        self.assertEqual(finding["agency_flags"][0]["issue"], "large_operator_volume_shift")
        self.assertEqual(finding["flags"], [])


def regional_stop(key, name, lon):
    return dict(stop_id=f"de:09161:{key}:0:1", stop_name="SYNTHETIC " + name, stop_lon=lon,
                stop_lat=48.76, location_type="0", parent_station="", kreis="09161")


def fixture(directory, revised=False, include_pickup=True):
    directory.mkdir()
    stations = [regional_stop(n, name, lon) for n, name, lon in
                ((1, "Start", 11.42), (2, "Secondary", 11.426), (3, "Old", 11.44),
                 (4, "New", 11.46))]
    line_ids = ["common-B" if revised else "common-A", "added" if revised else "removed"]
    trip_data, events = [], []
    schedules = ("06:00:00", "06:15:00", "06:30:00", "06:45:00") if revised else (
                 "06:00:00", "06:30:00", "07:00:00", "25:10:00")
    patterns = [(line_ids[0], "regular", [0, 1], t) for t in schedules]
    patterns += [(line_ids[1], "extra", [3] if revised else [2], "10:00:00")]
    for i, (line, service, stops, stamp) in enumerate(patterns):
        trip_data.append(dict(trip_id=f"t{i}", route_id=line, service_id=service))
        ids = [stations[s]["stop_id"] for s in stops] + ["de:09162:123:0:1"]
        for j, stop_id in enumerate(ids):
            row = dict(trip_id=f"t{i}", stop_sequence=str(j+1), stop_id=stop_id, departure_time=stamp)
            if include_pickup:
                row["pickup_type"] = str(i % 2 + 2) if j == 1 and j < len(ids)-1 else "0"
            events.append(row)
    calendar = dict(service_id="regular", start_date="20261213", end_date="20261219",
                    monday="1", tuesday="0", wednesday="0", thursday="0", friday="0",
                    saturday="1", sunday="0")
    active = [(SUN, "extra"), (MON, "regular"), (MON, "extra")]
    files = {
        "agency": [dict(agency_id="demo", agency_name="SYNTHETIC Agency")],
        "stops": stations, "stop_times": events, "trips": trip_data,
        "routes": [{k: v for k, v in route(r, label, "3").items() if k != "stop_keys"}
                   for r, label in zip(line_ids, ("SYNTHETIC common", line_ids[1]), strict=True)],
        "calendar": [calendar],
        "calendar_dates": [dict(service_id="extra", date="20261213", exception_type="1"),
                           dict(service_id="extra", date="20261214", exception_type="1"),
                           dict(service_id="regular", date="20261219", exception_type="2")],
        "planned_journeys": [dict(service_day=d, trip_id=t["trip_id"]) for d, s in active
                             for t in trip_data if t["service_id"] == s],
    }
    contents = {}
    with duckdb.connect(config={"threads": 1}) as con:
        for name, records in files.items():
            path = directory / f"{name}.parquet"
            con.from_df(pd.DataFrame(records)).write_parquet(str(path))
            contents[path.name] = sha256(path)
    manifest = dict(format="ingobility-vgi-schedule/1", namespace="delfi", counts={},
                    file_sha256=contents, planned_window=["2026-12-13", "2026-12-19"])
    (directory / "archive.json").write_text(json.dumps(manifest), encoding="utf-8")
    return directory


class PipelineTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name)
        self.boundaries = self.directory / "boundaries.geojson"
        boundary = {"type": "Feature", "properties": dict(ags="09161000", gemeinde="SYNTHETIC", kreis="09161"),
                    "geometry": {"type": "Polygon", "coordinates": [[[11.4,48.7],[11.5,48.7],[11.5,48.8],
                                                                     [11.4,48.8],[11.4,48.7]]]}}
        self.boundaries.write_text(json.dumps({"type": "FeatureCollection", "features": [boundary]}),
                                   encoding="utf-8")
        self.census = self.directory / "census.csv"
        cells = []
        for i, (lon, people) in enumerate([(11.42, 100), (11.426, 20), (11.44, 30), (11.46, 50)]):
            x, y = PROJECT.transform(lon, 48.76)
            cells.append(dict(gitter_id=f"g{i}", x=x, y=y, einwohner=people, ags="09161000",
                              kreis="09161", gemeinde="SYNTHETIC"))
        pd.DataFrame(cells).to_csv(self.census, index=False)

    def compare(self, old, new, *days):
        return execute(old, new, [(d, d) for d in days], self.census, self.boundaries, 4)

    def test_calendar_supply_headways_service_span_and_coverage(self):
        old = fixture(self.directory / "old")
        new = fixture(self.directory / "new", revised=True)
        report, tables = self.compare(old, new, SUN, MON, SAT)
        self.assertEqual([r["old_scheduled_trips"] for r in tables["days"]], [1, 5, 0])
        self.assertEqual([r["old_departures"] for r in tables["days"]], [1, 5, 0])
        self.assertEqual(tables["quality"][1]["old_stats"]["request_events"], 4)
        self.assertEqual(report["pickup_policy"], "regular_pickup")
        self.assertIn("old_empty_day", tables["quality"][2]["flags"])
        self.assertEqual(tables["headways"][0]["status"], "densification")
        self.assertEqual(tables["headways"][0]["delta_gap_s"], -900)
        common = next(r for r in tables["routes"] if r["old_line"] == "SYNTHETIC common")
        self.assertEqual(common["old_last_sec"], 90600)
        self.assertEqual(common["delta_trips"], 0)
        self.assertEqual(common["delta_span_s"], -66300)
        self.assertEqual({r["status"] for r in tables["window_changes"]},
                         {"entered_service_in_feed", "left_service_in_feed"})
        coverage = next(r for r in tables["coverage"] if r["geo_level"] == "municipality"
                        and r["old_date"] == str(MON) and r["min_departures"] == 1)
        self.assertEqual((coverage["old_covered"], coverage["new_covered"]), (130, 150))
        self.assertEqual((coverage["newly_covered"], coverage["no_longer_covered"]), (50, 30))

    def test_mixed_fields_use_same_proxy(self):
        old = fixture(self.directory / "old", include_pickup=False)
        new = fixture(self.directory / "new", revised=True)
        report, tables = self.compare(old, new, MON)
        self.assertEqual(report["pickup_policy"], "nonterminal_departure_proxy")
        self.assertEqual((tables["days"][0]["old_departures"], tables["days"][0]["new_departures"]), (9, 9))
        self.assertIsNone(tables["quality"][0]["old_stats"]["no_pickup_events"])

    def test_input_hash_and_window(self):
        archive = fixture(self.directory / "old")
        with self.assertRaisesRegex(ValueError, "comparison dates must lie within"):
            self.compare(archive, archive, date(2026, 12, 12))
        with (archive / "stops.parquet").open("ab") as stream:
            stream.write(b"tampered")
        with self.assertRaisesRegex(ValueError, "invalid file digest"):
            Archive(archive)

    def test_population_threshold_uses_distinct_people(self):
        population = Population(self.census)
        places = {"s1": station("s1", "one"), "s2": station("s2", "two")}
        old = [dict(stop_key="s1", departures=4, rail_departures=0),
               dict(stop_key="s2", departures=4, rail_departures=4)]
        new = [dict(stop_key="s1", departures=3, rail_departures=0),
               dict(stop_key="s2", departures=3, rail_departures=0)]
        overall = next(population.change(old, new, places, places, 4))
        self.assertEqual((overall["old_covered"], overall["new_covered"], overall["residents"]),
                         (120, 0, 200))


if __name__ == "__main__":
    unittest.main()


# ---------------------------------------------------------------- Ingobility integration (export, quality rules)
import pytest  # noqa: E402

from ingomob.dq import catalog  # noqa: E402
from ingomob.dq import rules as DQR  # noqa: E402
from ingomob.timetable import export as TTX  # noqa: E402


class ExportTests(unittest.TestCase):
    setUp = PipelineTests.setUp

    def run_summary(self, kind, old, new, days, pairs=None):
        pairs = pairs or [(d, d) for d in days]
        report, tables = execute(old, new, pairs, self.census, self.boundaries, 4)
        run = dict(id="test", kind=kind, old=old, new=new, pairs=pairs)
        return TTX.summarize(run, report, tables)

    def test_summary_is_compact_serializable_and_classified(self):
        old = fixture(self.directory / "old")
        new = fixture(self.directory / "new", revised=True)
        s = self.run_summary("delivery_revision", old, new, [SUN, MON, SAT])
        json.dumps(s, allow_nan=False)
        self.assertEqual(s["analysis_type"], "edition_revision_on_same_service_dates")
        self.assertEqual(s["verification"], "scheduled_feed_only")
        lines = s["by_dt"]["werktag"]["lines"]
        rows = [dict(zip(lines["cols"], r, strict=True)) for r in lines["rows"]]
        # a delivery revision never yields a "planned change"
        self.assertTrue(rows and all(r["class"] in ("delivery", "review", "identity") for r in rows))
        # stop references point into the place list with coordinates
        for row in s["by_dt"]["werktag"]["stops"]:
            name, lat, lon, *_ = s["places"][row[0]]
            self.assertTrue(48 < lat < 49 and 11 < lon < 12)

    def test_flagged_day_is_never_a_planned_change(self):
        old = fixture(self.directory / "old")
        new = fixture(self.directory / "new", revised=True)
        # Monday (5 trips) against an empty day (Saturday service cancelled by calendar_dates): regional flag
        s = self.run_summary("planned_change", old, new, None, pairs=[(MON, SAT)])
        d = s["by_dt"]["werktag"]
        self.assertEqual(d["quality"], "review_possible_data_gap")
        rows = [dict(zip(d["lines"]["cols"], r, strict=True)) for r in d["lines"]["rows"]]
        self.assertTrue(rows and all(r["class"] == "review" for r in rows))


def test_klass_separates_planned_delivery_review_identity():
    assert TTX.klass("planned_change", "usable") == "planned"
    assert TTX.klass("delivery_revision", "usable") == "delivery"
    assert TTX.klass("planned_change", "review_possible_data_gap") == "review"
    assert TTX.klass("delivery_revision", "identity_unresolved") == "identity"


def test_plan_runs_separates_same_day_revisions_from_cutover(tmp_path):
    a, b = tmp_path / "delfi-20261123", tmp_path / "delfi-20261205"
    runs = TTX.plan_runs([a, b])
    by = {r["id"]: r for r in runs}
    assert by["revision"]["kind"] == "delivery_revision" and all(x == y for x, y in by["revision"]["pairs"])
    assert by["cutover_latest"]["old"] == by["cutover_latest"]["new"] == b
    assert all(y - x == timedelta(days=7) for x, y in by["cutover_latest"]["pairs"])
    assert [r["id"] for r in TTX.plan_runs([b])] == ["cutover_latest"]     # one edition: no revision


def test_missing_inputs_give_an_empty_export(tmp_path):
    doc, full = TTX.build(tmp_path / "none", tmp_path / "c.csv", tmp_path / "b.geojson")
    assert doc["runs"] == [] and doc["meta"]["inputs_found"] is False and full == {}


def _tt_doc():
    q = lambda o, n, ag=(), ok=True: {"old_date": o, "new_date": n, "status": "review_possible_data_gap" if ag else "comparable_within_feed",  # noqa: E731
                                      "flags": [], "agency_flags": list(ag), "old_archive_match": ok, "new_archive_match": True}
    gap = {"agency": "Testbus", "old_trips": 155, "new_trips": 0, "issue": "operator_schedule_discontinuity"}
    return {"runs": [
        {"id": "cutover_latest", "kind": "planned_change", "old": {}, "new": {},
         "quality": [q("2026-12-07", "2026-12-14", [gap]), q("2026-12-08", "2026-12-15", [gap]), q("2026-12-06", "2026-12-13")],
         "days": [], "crosswalk": {"counts": {"route_crosswalk": {"id_and_corridor": 10}, "stop_crosswalk": {"same_anchor": 20}},
                                   "unresolved": {"route_crosswalk": [], "stop_crosswalk": []}}},
        {"id": "revision", "kind": "delivery_revision", "old": {"feed_version": "2026-11-21T15:56:04"}, "new": {"feed_version": "2026-12-05T16:18:04"},
         "quality": [q("2026-12-14", "2026-12-14", ok=False)],
         "days": [{"old_date": "2026-12-14", "new_date": "2026-12-14", "old_scheduled_trips": 3571, "new_scheduled_trips": 3718},
                  {"old_date": "2026-12-06", "new_date": "2026-12-06", "old_scheduled_trips": 1010, "new_scheduled_trips": 1010}],
         "crosswalk": {"counts": {"route_crosswalk": {"id_and_corridor": 9, "ambiguous": 1}, "stop_crosswalk": {"same_anchor": 5}},
                       "unresolved": {"route_crosswalk": [{"route_key": "route-x", "match_status": "ambiguous", "old_line": "664", "candidates": ["a"]},
                                                          {"route_key": "route-y", "match_status": "unique_label_and_corridor", "old_line": "RB13", "candidates": []}],
                                      "stop_crosswalk": []}}},
    ]}


def test_timetable_quality_rules():
    ctx = SimpleNamespace(tt=_tt_doc(), facts={})
    n, out = DQR.c01_delivery_gaps(ctx)
    assert n == 4 and len(out) == 1 and out[0]["v"]["days"] == 2 and out[0]["v"]["ref_high"] == 155
    n, out = DQR.c02_revisions(ctx)
    assert n == 2 and [f["v"]["delta"] for f in out] == ["+147"]          # identical day without difference: no finding
    n, out = DQR.c03_identity(ctx)
    assert n == 45 and [f["v"]["label"] for f in out] == ["664"]           # unique new-ID match is not uncertain
    n, out = DQR.c04_calendar(ctx)
    assert n == 8 and len(out) == 1 and out[0]["v"]["side"] == "old"


def test_calendar_check_without_archive_match_is_not_passed():
    doc = _tt_doc()
    for run in doc["runs"]:
        for q in run["quality"]:
            q.pop("old_archive_match"), q.pop("new_archive_match")          # no comparison value at all
    with pytest.raises(DQR.NotExecutable):
        DQR.c04_calendar(SimpleNamespace(tt=doc, facts={}))
    # partly missing: only the present values are checked, the rest is counted as unchecked
    doc["runs"][1]["quality"][0].update(old_archive_match=False, new_archive_match=None)
    ctx = SimpleNamespace(tt=doc, facts={})
    n, out = DQR.c04_calendar(ctx)
    assert n == 1 and len(out) == 1 and ctx.facts["tt_calendar_unchecked"] == 7


def test_timetable_rules_without_basis_are_not_executable():
    one = {"runs": [r for r in _tt_doc()["runs"] if r["kind"] == "planned_change"]}
    with pytest.raises(DQR.NotExecutable):
        DQR.c02_revisions(SimpleNamespace(tt=one, facts={}))               # one edition: no revision comparison
    with pytest.raises(DQR.NotExecutable):
        DQR.c01_delivery_gaps(SimpleNamespace(tt={"runs": [{**one["runs"][0], "quality": []}]}, facts={}))
    rules = [r for r in catalog.RULES if r["category"] == "change"]
    assert [r["id"] for r in rules] == ["DQ-C01", "DQ-C02", "DQ-C03", "DQ-C04"]
    assert all(r["needs"] == ["timetable_changes"] and r["id"] in DQR.FUNCS for r in rules)


TT = Path(__file__).resolve().parents[1] / "dashboard" / "tt" / "tt.json"


@pytest.mark.skipif(not TT.exists(), reason="tt.json not generated")
def test_real_export_keeps_quality_states():
    doc = json.loads(TT.read_text(encoding="utf-8"))
    assert doc["meta"]["format"] == "ingobility-tt"
    for run in doc["runs"]:
        assert run["verification"] == "scheduled_feed_only"
        same_day = all(a == b for a, b in run["pairs"])
        assert (run["kind"] == "delivery_revision") == same_day               # same-day revisions vs. different days
        for d in run["by_dt"].values():
            rows = [dict(zip(d["lines"]["cols"], r, strict=True)) for r in d["lines"]["rows"]]
            if run["kind"] == "delivery_revision":
                assert all(r["class"] != "planned" for r in rows)
            if d["flags"]:                                                    # regional warning: nothing counts as planned
                assert all(r["class"] in ("review", "identity") for r in rows)
            for r in rows:
                if r["status"] == "review_possible_data_gap":
                    assert r["class"] == "review"
