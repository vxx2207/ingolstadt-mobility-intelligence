"""Ingobility 3.0: entry page, branding assets, design tokens and the guarded batch trigger.

The entry page (dashboard/start/) is generated from the committed exports; these tests make sure
the committed page matches the data, stays self-contained (no external requests, no Plotly) and
carries the licence and independence notes.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DASH = ROOT / "dashboard"


def _read(rel: str) -> str:
    return (DASH / rel).read_text(encoding="utf-8")


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_entry_page_matches_the_current_exports():
    r = subprocess.run(["node", "scripts/build_landing.mjs", "--check"], cwd=ROOT, capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stdout + r.stderr


def test_entry_page_figures_come_from_the_exports():
    d = json.loads(_read("oepnv.json"))
    acc = json.loads(_read("acc/acc.json"))
    html = _read("start/index.html")
    de = lambda v: f"{v:,}".replace(",", ".")   # noqa: E731
    for v in (d["einwohner"]["einwohner_zensus"], d["kpis"]["n_halts"], d["kpis"]["n_lines_werktag"], d["kpis"]["dep_werktag"], acc["meta"]["cells"]):
        assert de(v) in html, v
    assert "Unabhängiges Analyseprojekt" in html and "VGI" in html


def test_entry_page_is_self_contained_and_bilingual():
    for rel, lang in (("start/index.html", "de"), ("start/en.html", "en")):
        html = _read(rel)
        assert f'<html lang="{lang}">' in html
        assert "<script" not in html, "entry page must work without JavaScript"
        assert "plotly" not in html.lower()
        for m in re.findall(r'(?:src|href)="([^"#]+)"', html):
            allowed = ("https://github.com/vxx2207/", "https://vxx2207.github.io/", "https://commons.wikimedia.org/wiki/File:", "https://creativecommons.org/licenses/by-sa/4.0/")
            assert not m.startswith("http") or m.startswith(allowed) or "openstreetmap.org" in m, m
        assert 'class="skip"' in html and 'id="main"' in html
        assert "OpenStreetMap" in html and "BKG" in html and "Zensus" in html or "Census" in html


def test_case_study_facts_for_the_demo():
    facts = json.loads(_read("start/facts.json"))
    ids = {c["id"] for c in facts["cases"]}
    assert ids == {"nd_sonntag", "gem_takt"}
    for c in facts["cases"]:
        assert 0 <= c["base"] < c["scen"] <= 100 and c["newly"] > 0 and c["trips"] > 0


def test_fonts_are_local_and_licensed():
    fonts = DASH / "assets" / "fonts"
    for f in ("inter-latin-var.woff2", "space-grotesk-latin-var.woff2", "ibm-plex-mono-latin-400.woff2", "ibm-plex-mono-latin-500.woff2"):
        assert (fonts / f).read_bytes()[:4] == b"wOF2", f
    for lic in ("OFL-Inter.txt", "OFL-SpaceGrotesk.txt", "OFL-IBMPlexMono.txt"):
        assert "SIL Open Font License" in (fonts / lic).read_text(encoding="utf-8")
    total = sum(p.stat().st_size for p in fonts.glob("*.woff2"))
    assert total < 150_000, total
    css = _read("assets/css/tokens.css")
    assert "fonts.googleapis" not in css and "font-display: swap" in css


def test_branding_assets_and_version():
    for f in ("logo.svg", "favicon.svg", "wordmark.svg"):
        svg = _read(f"assets/img/{f}")
        assert svg.startswith("<svg") and "#B44B07" in svg
    assert json.loads(_read("assets/modules.json"))["version"] == "3.1.0"
    index = _read("index.html")
    assert "assets/img/favicon.svg" in index and "assets/css/ds.css" in index
    assert "vendor/plotly" not in index, "Plotly must load on demand, not in the shell"


def test_navigation_groups_follow_the_3_0_structure():
    mods = json.loads(_read("assets/modules.json"))
    assert [g["id"] for g in mods["groups"]] == ["overview", "network", "access", "planning", "operations", "project"]
    ids = [i["id"] for g in mods["groups"] for i in g["items"]]
    assert len(ids) == len(set(ids)) == 22     # 3.1: Reporting Center
    planned = {i["id"] for g in mods["groups"] for i in g["items"] if i["status"] == "planned"}
    assert planned == {"wirtschaftlichkeit", "einnahmen", "stammdaten"}


def test_accessibility_batch_never_runs_on_pushes_to_main():
    wf = (ROOT / ".github" / "workflows" / "accessibility.yml").read_text(encoding="utf-8")
    on = wf[wf.index("\non:"):wf.index("\npermissions:")]
    assert "workflow_dispatch:" in on, "manual runs must stay possible"
    push = on[on.index("push:"):]
    assert "branches-ignore:" in push and "- main" in push
    assert "schedule" not in on


def test_title_photo_is_attributed_and_licensed():
    """CC BY-SA 4.0 photo: author, licence and source visible on both pages and in the image folder."""
    hero = DASH / "assets" / "img" / "hero"
    att = (hero / "ATTRIBUTION.txt").read_text(encoding="utf-8")
    for w in ("DALIBRI", "CC BY-SA 4.0", "commons.wikimedia.org", "Ausschnitt"):
        assert w in att, w
    for f in ("donau-neues-schloss-800.webp", "donau-neues-schloss-1280.webp", "donau-neues-schloss-1920.webp", "donau-neues-schloss-1280.jpg"):
        assert (hero / f).stat().st_size < 200_000, f
    for rel in ("start/index.html", "start/en.html"):
        html = _read(rel)
        assert "DALIBRI" in html and "creativecommons.org/licenses/by-sa/4.0" in html and 'class="photo-credit"' in html
    assert "DALIBRI" in _read("assets/js/views/executive.js")


def test_pages_workflow_checks_the_entry_page_before_upload():
    """Release audit P1: inconsistent entry pages must never be published."""
    wf = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
    run_all = wf.index("run-all")
    check = wf.index("node scripts/build_landing.mjs --check")
    upload = wf.index("upload-pages-artifact")
    assert run_all < check < upload, "the check must run after the build and before the upload"
    assert "actions/setup-node" in wf and wf.index("actions/setup-node") < check
    assert "git commit" not in wf and "git push" not in wf
