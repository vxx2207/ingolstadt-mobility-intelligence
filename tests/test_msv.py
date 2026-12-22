"""Multi-Source Validation Center (3.4): data contract, independent recomputation and integration.

The pilot folder (Desktop\\Ingomobility\\Ingobility-Multi-Source-Validation-Pilot) is not part of the
repository. Tests that need it are skipped when it is missing (e.g. in CI); everything else runs on the
committed export dashboard/msv/msv.json.
"""
import importlib.util
import json
import os
import shutil
import subprocess
from collections import Counter
from pathlib import Path

import pytest

from ingomob.config import PROJECT_ROOT

DASH = PROJECT_ROOT / "dashboard"
MSV = DASH / "msv" / "msv.json"
PILOT = Path(os.environ.get("MSV_PILOT", PROJECT_ROOT.parent / "Ingobility-Multi-Source-Validation-Pilot"))


@pytest.fixture(scope="module")
def M():
    return json.loads(MSV.read_text(encoding="utf-8"))


def _full(M):
    """True for the published variant with all sources (48 pairs, 1,140 findings); False for the local
    fallback without the VGI direct feed (--exclude-source vgi)."""
    return not M["meta"].get("excluded_sources")


def _export_module():
    spec = importlib.util.spec_from_file_location("msv_export", PROJECT_ROOT / "scripts" / "msv_export.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_export_contract_and_size(M):
    assert M["format"] == "ingobility-msv/1"
    for key in ("sources", "source_day", "comparisons", "migration", "case_lines", "rules", "findings", "unresolved_groups"):
        assert isinstance(M[key], list) and M[key], key
    assert MSV.stat().st_size < 200_000, "the module loads one compact file"
    assert M["meta"]["evidence"] == "planned_timetable"
    assert len(M["meta"]["analysis_dates"]) == 6


def test_handover_figures_48_pairs_and_20_tests(M):
    assert len(M["comparisons"]) == M["meta"]["comparisons"] == (48 if _full(M) else 39)
    assert M["meta"]["pilot_totals"] == {"comparisons": 48, "findings": 1140}
    assert M["meta"]["tests"] == {"ran": 20, "ok": True, "failed": 0}
    assert len(M["sources"]) == (6 if _full(M) else 5)
    assert len(M["source_day"]) == (36 if _full(M) else 30)


def test_every_finding_is_represented_once_and_per_rule_counts_match_the_run(M):
    per_rule = Counter(f["rule"] for f in M["findings"])
    for g in M["unresolved_groups"]:
        per_rule[g["rule"]] += g["count"]
    assert sum(per_rule.values()) == M["meta"]["findings_total"] == (1140 if _full(M) else 818)
    assert dict(per_rule) == M["meta"]["findings_per_rule"]
    assert {r["id"]: r["findings"] for r in M["rules"] if r["findings"]} == M["meta"]["findings_per_rule"]
    # the two rules without a qualifying hit were executed and stay visible with 0
    zero = {r["id"] for r in M["rules"] if r["findings"] == 0}
    assert zero == {"SOURCE_DEPARTURE_TIME_DEVIATION", "CALENDAR_OVERLAP"}
    assert all(r["executed"] for r in M["rules"]) and len(M["rules"]) == 10


def test_agency_case_recomputed_independently(M):
    cut = [r for r in M["migration"] if r["comparison"] == "cutover" and r["left_date"] == "2026-12-07" and r["right_date"] == "2026-12-14"]
    assert {r["left_source"] for r in cut} == {"delfi_nov", "delfi_dec"}
    for r in cut:
        assert (r["left_cohort"], r["exact_omnibus2"], r["no_unique_match"]) == (155, 121, 34)
        assert round(100 * r["exact_omnibus2"] / r["left_cohort"], 1) == 78.1
        assert r["target_agencies"][0]["agency"] == "Omnibus2"
    agency = [f for f in M["findings"] if f["rule"] == "AGENCY_ID_MIGRATION_SUSPECTED"]
    assert [(f["count"], f["denominator"]) for f in agency] == [(121, 155), (121, 155)]


def test_line_664_recomputed_independently(M):
    rows = {(r["source"], r["date"]): r for r in M["case_lines"] if r["line"] == "664"}
    for src in ("delfi_dec", "mvv"):
        assert rows[(src, "2026-12-07")]["trips"] == 3 and rows[(src, "2026-12-14")]["trips"] == 71
        assert rows[(src, "2026-12-07")]["regular_departures"] == 10 and rows[(src, "2026-12-14")]["regular_departures"] == 504
    assert rows[("mvv", "2026-12-07")]["route_id"] != rows[("mvv", "2026-12-14")]["route_id"]
    assert rows[("delfi_dec", "2026-12-07")]["route_id"] == rows[("delfi_dec", "2026-12-14")]["route_id"]
    # unknown stays unknown: sources without pickup data have no regular departures
    assert rows[("gtfsde", "2026-12-07")]["regular_departures"] is None
    assert rows[("delfi_nov", "2026-12-07")]["regular_departures"] is None


def test_unknown_values_stay_null_not_zero(M):
    outside = [d for d in M["source_day"] if d["status"] == "outside_source_window"]
    assert outside, "the pilot has days outside a source's validity"
    assert all(d["trips"] is None for d in outside)
    uncovered = [c for c in M["comparisons"] if c["availability"] != "both_within_window"]
    assert len(uncovered) == (15 if _full(M) else 9)
    assert any(c["matched_trips"] is None for c in uncovered)


def test_export_classes_cover_all_rules_and_no_score():
    mod = _export_module()
    assert set(mod.CHANGE_CLASS) == set(mod.RULES)
    assert set(mod.CHANGE_CLASS.values()) <= {"operator", "timing", "gap", "unresolved", "provenance"}
    text = MSV.read_text(encoding="utf-8").lower()
    for word in ('"score"', '"quality_score"', '"error_rate"'):
        assert word not in text


@pytest.mark.skipif(not PILOT.is_dir(), reason="pilot folder not available (e.g. CI)")
def test_export_is_reproducible_from_the_unchanged_pilot(tmp_path):
    out = tmp_path / "msv.json"
    committed = json.loads(MSV.read_text(encoding="utf-8"))
    extra = [arg for src in committed["meta"].get("excluded_sources", []) for arg in ("--exclude-source", src)]
    _export_module().main(["--pilot", str(PILOT), "--output", str(out), *extra])
    # line endings may differ by checkout settings (core.autocrlf); the content must be identical
    assert out.read_bytes().replace(b"\r\n", b"\n") == MSV.read_bytes().replace(b"\r\n", b"\n"), "committed export differs from a fresh export of the pilot"


@pytest.mark.skipif(not PILOT.is_dir(), reason="pilot folder not available (e.g. CI)")
def test_export_refuses_input_that_differs_from_the_pilot_manifest(tmp_path):
    copy = tmp_path / "pilot"
    copy.mkdir()
    (copy / "results").mkdir()
    shutil.copy(PILOT / "SHA256SUMS.txt", copy)
    for name in _export_module().USED:
        shutil.copy(PILOT / name, copy / name)
    run = copy / "results" / "run.json"
    run.write_text(run.read_text(encoding="utf-8").replace('"comparisons": 48', '"comparisons": 49'), encoding="utf-8")
    with pytest.raises(SystemExit):
        _export_module().build(copy)


def test_module_is_registered_live_without_global_filters():
    mods = json.loads((DASH / "assets" / "modules.json").read_text(encoding="utf-8"))
    items = {i["id"]: (g["id"], i) for g in mods["groups"] for i in g["items"]}
    group, item = items["quellenabgleich"]
    assert group == "operations" and item["status"] == "live" and item["view"] == "quellenabgleich"
    assert item["filters"] == [], "the six analysis days are not the app's day types; global filters do not apply"
    main = (DASH / "assets" / "js" / "main.js").read_text(encoding="utf-8")
    assert "'quellenabgleich'" in main.split("TEXT_VIEWS")[1].split(";")[0], "the module loads no Plotly"
    assert 'href="assets/css/msv.css"' in (DASH / "index.html").read_text(encoding="utf-8")


def test_view_uses_the_state_contract_and_no_external_libraries():
    view = (DASH / "assets" / "js" / "views" / "quellenabgleich.js").read_text(encoding="utf-8")
    imports = [line for line in view.splitlines() if line.startswith("import ")]
    assert all("from '../" in line for line in imports), imports
    assert "location.hash" not in view and "history." not in view, "URL only through setLocal()"
    assert "isCurrent(navAt)" in view, "outdated navigations must not render"
    assert "fetch('msv/msv.json'" in view and view.count("fetch(") == 1
    assert "innerHTML" in view and "esc(" in view


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not available")
def test_js_model_unit_and_integration_tests():
    proc = subprocess.run(["node", str(PROJECT_ROOT / "tests" / "msv" / "model.test.mjs")], capture_output=True, text=True, timeout=120)
    assert proc.returncode == 0, proc.stdout[-3000:] + proc.stderr[-2000:]
    assert "0 failed" in proc.stdout


def test_public_version_carries_licence_attribution_and_no_raw_vgi_identifiers(M):
    assert M["meta"]["variant"] == "public"
    lic = M["meta"]["licence"]
    if _full(M):
        assert lic["dataset"] == "CC BY-SA 3.0 DE" and lic["non_commercial"] is True
        assert "nicht kommerziellen" in lic["uncertainty"] and "--exclude-source vgi" in lic["uncertainty"]
    else:
        assert lic["dataset"] == "CC BY 4.0" and lic["uncertainty"] is None
    assert "keine Werbung" in lic["not_monetised"] and "keine Einnahmen" in lic["not_monetised"]
    assert {a["source"] for a in lic["attributions"]} == {s["id"] for s in M["sources"]}
    assert "Billigung" in lic["no_endorsement"]
    vgi = lambda r: "vgi" in (r.get("source"), r.get("left_source"), r.get("right_source"))  # noqa: E731
    for f in filter(vgi, M["findings"]):
        assert not {"sample_ids", "left_id", "right_id", "left_trip", "right_trip", "counterpart"} & set(f), f
    assert all(g["examples"] == [] for g in M["unresolved_groups"] if vgi(g))
    assert all(c["stop_examples"] == [] and c["route_id"] is None for c in M["case_lines"] if c["source"] == "vgi")
    assert "BusXXX" not in MSV.read_text(encoding="utf-8"), "raw VGI trip ids must not be published"


@pytest.mark.skipif(not PILOT.is_dir(), reason="pilot folder not available (e.g. CI)")
def test_variant_without_vgi_keeps_the_invariants(tmp_path):
    out = tmp_path / "msv.json"
    _export_module().main(["--pilot", str(PILOT), "--output", str(out), "--exclude-source", "vgi"])
    d = json.loads(out.read_text(encoding="utf-8"))
    assert d["meta"]["excluded_sources"] == ["vgi"] and d["meta"]["licence"]["dataset"] == "CC BY 4.0"
    assert all(s["id"] != "vgi" for s in d["sources"])
    assert len(d["comparisons"]) == d["meta"]["comparisons"] == 39
    total = len(d["findings"]) + sum(g["count"] for g in d["unresolved_groups"])
    assert total == d["meta"]["findings_total"] == 818
    assert d["meta"]["pilot_totals"] == {"comparisons": 48, "findings": 1140}
    # the case studies do not depend on the VGI feed
    cut = [r for r in d["migration"] if r["comparison"] == "cutover" and r["left_cohort"] == 155]
    assert {(r["exact_omnibus2"], r["no_unique_match"]) for r in cut} == {(121, 34)}


@pytest.mark.skipif(not PILOT.is_dir(), reason="pilot folder not available (e.g. CI)")
def test_internal_version_is_marked_and_not_the_committed_file(tmp_path):
    out = tmp_path / "msv.json"
    _export_module().main(["--pilot", str(PILOT), "--output", str(out), "--internal"])
    d = json.loads(out.read_text(encoding="utf-8"))
    assert d["meta"]["variant"] == "internal" and "licence" not in d["meta"]
    assert out.read_bytes().replace(b"\r\n", b"\n") != MSV.read_bytes().replace(b"\r\n", b"\n")
