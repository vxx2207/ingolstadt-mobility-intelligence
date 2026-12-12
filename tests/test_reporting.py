"""Reporting Center (3.1): engine tests, an independent Python cross-check of the
report figures, and static contracts of the module (registry, texts, print CSS).

The browser-side engine (dashboard/assets/js/report/) is tested in Node
(tests/report/engine.test.mjs). This file runs those tests and recomputes the
central report figures from the exports with plain Python, so a wrong
aggregation in JavaScript cannot pass by testing itself.
"""
import json
import os
import re
import shutil
import subprocess

import pytest

from ingomob.config import PROJECT_ROOT

DASH = PROJECT_ROOT / "dashboard"
JS = DASH / "assets" / "js"
NODE = shutil.which("node")
DAYS = ("werktag", "samstag", "sonntag")


def _json(rel):
    return json.loads((DASH / rel).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    if not NODE:
        pytest.skip("Node.js not available")
    dump = tmp_path_factory.mktemp("report") / "reports.json"
    proc = subprocess.run([NODE, str(PROJECT_ROOT / "tests" / "report" / "engine.test.mjs")],
                          capture_output=True, text=True, timeout=600, env={**os.environ, "REPORT_DUMP": str(dump)})
    assert proc.returncode == 0, proc.stdout[-3000:] + proc.stderr[-2000:]
    return json.loads(dump.read_text(encoding="utf-8"))


def _kpi(rep, kid):
    return next(k for k in rep["kpis"] if k["id"] == kid)["value"]["v"]


def _table(rep, tid):
    return next(t for t in rep["tables"] if t["id"] == tid)


def test_js_engine_unit_and_integration_tests(built):
    assert set(built) >= {"management", "kreis09185", "gemeinde09186152"}


def test_district_table_matches_independent_python_computation(built):
    o = _json("oepnv.json")
    rows = {r["kreis"]: r for r in _table(built["management"], "districts")["rows"]}
    assert set(rows) == {k["kreis"] for k in o["kreise"]}
    for k in o["kreise"]:
        hs = [h for h in o["haltestellen"] if h["kreis"] == k["kreis"]]
        dep = {d: sum(h[f"dep_{d}"] for h in hs) for d in DAYS}
        r = rows[k["kreis"]]
        assert (r["depW"], r["depSa"], r["depSo"]) == (dep["werktag"], dep["samstag"], dep["sonntag"])
        assert r["halts"] == len(hs)
        assert r["defizit"] == sum(1 for h in hs if h["klasse_key"] in ("unter_grenzwert", "keine_abfahrt"))
        assert r["per1000W"] == pytest.approx(dep["werktag"] * 1000 / k["bev_einwohner_zensus"])
        assert r["sunRatio"] == pytest.approx(dep["sonntag"] * 100 / dep["werktag"])
        gs = [g for g in o["gemeinden"] if g["kreis"] == k["kreis"]]
        weighted = 100 - sum(g["ohne_ausreichende_haltestelle_nvp"] for g in gs) * 100 / sum(g["einwohner_zensus"] for g in gs)
        assert r["adequate"] == pytest.approx(weighted, abs=0.05)       # population-weighted, never a mean of rates
        assert r["popZensus"] == sum(g["einwohner_zensus"] for g in gs)  # each resident counted once


def test_district_report_ranking_and_gaps_match_python(built):
    o = _json("oepnv.json")
    rep = built["kreis09185"]
    gs = [g for g in o["gemeinden"] if g["kreis"] == "09185"]
    ranking = _table(rep, "ranking")["rows"]
    assert [r["ags"] for r in ranking] == [g["ags"] for g in sorted(gs, key=lambda g: (g["anteil_ausreichend_pct_nvp"], g["gemeinde"]))]
    avg = o["einwohner"]["anteil_ausreichend_pct_nvp"]
    for r in ranking:
        g = next(x for x in gs if x["ags"] == r["ags"])
        assert r["deltaRegion"] == pytest.approx(g["anteil_ausreichend_pct_nvp"] - avg)
        assert r["per1000"] == pytest.approx(g["abfahrten_werktag"] * 1000 / g["einwohner_zensus"])
    gaps = _table(rep, "gaps")["rows"]
    assert [r["without"] for r in gaps] == sorted((g["ohne_ausreichende_haltestelle_nvp"] for g in gs), reverse=True)[:len(gaps)]


def test_municipality_walking_figures_match_python(built):
    acc = _json("acc/acc.json")
    a = next(x for x in acc["areas"] if x["level"] == "municipality" and x["ags"] == "09186152" and x["day_type"] == "werktag")
    lo, hi = _kpi(built["gemeinde09186152"], "walk")
    assert lo == pytest.approx(a["ok_75_10"] * 100 / a["population"])
    assert hi == pytest.approx((a["ok_75_10"] + a["unk_75_10"]) * 100 / a["population"])
    assert lo <= hi


def test_day_type_does_not_turn_weekday_rates_into_weekend_rates(built):
    w, s = built["management"], built["managementSo"]
    assert _kpi(w, "adequate") == _kpi(s, "adequate")
    kp = _json("oepnv.json")["kpis"]
    assert (_kpi(w, "depDay"), _kpi(s, "depDay")) == (kp["dep_werktag"], kp["dep_sonntag"])


def test_registry_offers_only_implemented_report_types():
    mods = _json("assets/modules.json")
    item = next(i for g in mods["groups"] for i in g["items"] if i["id"] == "berichte")
    assert item["status"] == "live" and item["view"] == "berichte"
    cfg = (JS / "report" / "config.js").read_text(encoding="utf-8")
    live = re.findall(r"\{ id: '(\w+)', icon: '\w+', status: 'live'", cfg)
    planned = re.findall(r"\{ id: '(\w+)', icon: '\w+', status: 'planned'", cfg)
    assert live == ["management", "kreis", "gemeinde"]
    assert set(planned) == {"linien", "wochenende", "datenqualitaet", "szenario", "fahrplanwechsel"}
    view = (JS / "views" / "berichte.js").read_text(encoding="utf-8")
    assert "liveTypes()" in view and "REPORT_TYPES" not in view      # planned types are never rendered as options


def test_every_rule_kpi_and_table_has_texts_in_both_languages():
    de, en = _json("assets/i18n/de.json"), _json("assets/i18n/en.json")
    rules = re.findall(r"id: '(PR-\d+)'", (JS / "report" / "rules.js").read_text(encoding="utf-8"))
    assert rules == [f"PR-0{i}" for i in range(1, 8)]
    for r in rules:
        for part in ("t", "r", "n"):
            assert f"rep.rule.{r}.{part}" in de and f"rep.rule.{r}.{part}" in en
    build = (JS / "report" / "build.js").read_text(encoding="utf-8")
    for key in set(re.findall(r"'(rep\.[\w.]+)'", build)):
        assert key in de and key in en, key
    for kid in set(re.findall(r"kpi\('(\w+)'", build)):
        assert f"rep.kpi.{kid}" in de and f"rep.def.{kid}" in de, kid


def test_print_layout_is_a4_and_hides_controls():
    css = (DASH / "assets" / "css" / "report.css").read_text(encoding="utf-8")
    pr = css[css.index("@media print"):]
    assert "size: A4" in pr
    for sel in (".sidebar", ".topbar", ".rp-config", ".rp-csv"):
        assert sel in pr.split("{", 2)[1] or sel in pr, sel
    assert "break-inside: avoid" in pr and "table-header-group" in pr
    assert "report.css" in (DASH / "index.html").read_text(encoding="utf-8")


def test_reporting_reads_only_existing_exports_and_writes_nothing():
    src = {p.name: p.read_text(encoding="utf-8") for p in (JS / "report").glob("*.js")}
    net = [n for n, s in src.items() if re.search(r"\bfetch\(", s)]
    assert net == [], net                                   # all loading goes through core/data.js
    assert "loadAcc" in src["sources.js"] and "loadDq" in src["sources.js"]
    joined = "\n".join(src.values())
    assert not re.search(r"localStorage|indexedDB|method:\s*'(POST|PUT)'", joined)
