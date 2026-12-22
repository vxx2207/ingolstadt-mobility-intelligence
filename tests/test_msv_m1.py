"""M1: use the frozen eight scenarios and per-edition reference independently of the exporter."""
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
try:
    import msv_m1 as model
finally:
    sys.path.pop(0)


def fixture(file):
    return json.loads((ROOT / "tests/msv" / file).read_text(encoding="utf-8-sig"))


def profiles(specs):
    result = {}
    for i, (agency, key) in enumerate(specs):
        stops = [11] if key == "ONE" else [11, 22]
        if key == "REV":
            stops.reverse()
        records = [(f"de:09185:{stop}:0:{key}", "", f"25:0{j}:0{int(key=='LATE')}", "25:00:00")
                   for j, stop in enumerate(stops)]
        result[str(i)] = model.profile(agency, "0999", records)
    return result


@pytest.mark.parametrize("case", fixture("m1-cases.json"), ids=lambda c: c["name"])
def test_profile(case):
    rows = list(model.classify(profiles(case["old"]), profiles(case["new"])))
    assert rows and {r["status"] for r in rows} == {case["expect"]}
    if "raw_equal" in case:
        assert rows[0]["raw_equal"] == case["raw_equal"]


def test_additional_guards():
    assert model.seconds("25:00:00") == 90000
    assert model.profile("a", "1", [("x", "", "", ""), ("y", "", "01:00:00", "")])[1] is None
    assert model.family("x", "de:09185:33:1:x") == "de:09185:33"
    prior = profiles([("13086", "A"), ("99999", "B")])
    item, = model.classify(prior, profiles([("99999", "B")]))
    assert item["status"] == "other_target"
    item, = model.classify(prior, profiles([("14577", "B")]))
    assert item["status"] == "first_observed"
    assert model.summarize([])["rate_percent"] is None


def test_each_edition():
    ref = fixture("m1-reference.json")
    data = json.loads((ROOT / "dashboard/msv/msv.json").read_text(encoding="utf-8"))
    for name, expected in ref["editions"].items():
        row, = [r for r in data["migration"] if r["comparison"] == "cutover"
                and r["left_source"] == r["right_source"] == name
                and [r["left_date"], r["right_date"]] == ref["window"]]
        names = {"cohort": "left_cohort", "found": "exact_omnibus2", "open": "no_unique_match"}
        assert {k: row[names.get(k,k)] for k in expected} == expected
        assert (row["district_before"],row["district_after"]) == (1273,708)
        finding, = [r for r in data["findings"] if r["rule"] == model.RULE and r["left_source"] == name]
        assert all(finding[k] == row[k] for k in model.FIELDS)
        assert len(row["examples"]) and all(e["prior_listing"] == "parallel" for e in row["examples"])
