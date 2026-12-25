"""Ingobility 3.0: entry page, branding assets, design tokens and the guarded batch trigger.

The entry page (dashboard/start/) is generated from the committed exports; these tests make sure
the committed page matches the data, stays self-contained (no external requests, no Plotly) and
carries the licence and independence notes.
"""
from __future__ import annotations

import json
import os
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
        # 4.0 "Ein Tag im Netz": exactly one own script file, no inline script, nothing from foreign servers;
        # without JavaScript the page shows all six scenes as a normal page (fallback view)
        scripts = re.findall(r"<script\b([^>]*)>(.*?)</script>", html, flags=re.S | re.I)
        assert len(scripts) == 1 == len(re.findall(r"<script\b", html, flags=re.I)), "exactly one script element"
        assert scripts[0][0].strip() == 'src="netz.js"' and scripts[0][1] == "", "only the own script file, no inline script"
        assert not re.search(r"\son[a-z]+\s*=", html, flags=re.I), "no inline event handlers"
        for m in re.findall(r'\ssrc(?:set)?="([^"]+)"', html) + re.findall(r'<link\b[^>]*\shref="([^"]+)"', html):
            assert not re.search(r"(^|\s|,)(https?:)?//", m), f"resource from a foreign server: {m}"
        assert html.count('<section class="p"') == 6 and html.count("<noscript><img ") == 6, "six scenes with still images"
        assert "plotly" not in html.lower()
        credits = {
            "https://www.bkg.bund.de/",
            "https://www.govdata.de/dl-de/by-2-0",
            "https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip",
            "https://www.geodaten.bayern.de",
            "https://creativecommons.org/licenses/by/4.0/",
        }
        assert credits <= set(re.findall(r'<a href="([^"]+)"', html))
        anchors = re.sub(r'<a href="([^"]+)"', lambda m, credits=credits: "<a" if m[1] in credits else m[0], html)
        for m in re.findall(r'(?:src|href)="([^"#]+)"', anchors):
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
    versions = json.loads((ROOT / "tests/foundation/msv-versions.json").read_text(encoding="utf-8"))
    version = json.loads(_read("assets/modules.json"))["version"]
    assert version == "4.0.1"
    assert versions[version]["sources"] == 5
    assert versions["4.0.0-rc.2"]["sources"] == 6
    index = _read("index.html")
    assert "assets/img/favicon.svg" in index and "assets/css/ds.css" in index
    assert "vendor/plotly" not in index, "Plotly must load on demand, not in the shell"


def test_navigation_groups_follow_the_3_0_structure():
    mods = json.loads(_read("assets/modules.json"))
    assert [g["id"] for g in mods["groups"]] == ["overview", "network", "access", "planning", "operations", "project"]
    ids = [i["id"] for g in mods["groups"] for i in g["items"]]
    assert len(ids) == len(set(ids)) == 23     # 3.1: Reporting Center, 3.4: Quellenabgleich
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
    # 4.0: the dashboard has no title photo any more. Wherever an app view still renders the photo,
    # author and licence must be rendered with it (same guarantee as before, now for every view).
    for f in (DASH / "assets" / "js").rglob("*.js"):
        src = f.read_text(encoding="utf-8")
        if "exh-art" in src or "donau-neues-schloss" in src:
            assert "DALIBRI" in src and "creativecommons.org/licenses/by-sa/4.0" in src, f.name


def test_pages_workflow_checks_the_entry_page_before_upload():
    """Release audit P1: inconsistent entry pages must never be published.

    Since 4.0 the workflow publishes dashboard/ exactly as committed and tested: nothing is regenerated
    (no pipeline run, no export, no rebuild of the entry page), the entry page is checked against the
    committed exports, and the last step before the upload proves that dashboard/ is unchanged.
    """
    wf = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
    build = wf[wf.index("  build:"):wf.index("  deploy:")]
    # nothing that writes data or pages may run
    for forbidden in ("run-all", "ingomob", "pip install", "msv_export", "build_landing.mjs\n",
                      "git commit", "git push", "git add", "git checkout --", "git restore"):
        assert forbidden not in wf, f"pages.yml must not contain {forbidden!r}"
    assert len(re.findall(r"build_landing\.mjs", wf)) == 1, "the entry page may only be checked, never rebuilt"
    checkout = build.index("actions/checkout")
    node = build.index("actions/setup-node")
    check = build.index("node scripts/build_landing.mjs --check")
    files = build.index("test -f dashboard/start/index.html && test -f dashboard/start/en.html "
                        "&& test -f dashboard/start/facts.json")
    unchanged = build.index("git diff --exit-code HEAD -- dashboard")
    status = build.index("git status --porcelain=v1 --untracked-files=all --ignored=matching -- dashboard")
    upload = build.index("- uses: actions/upload-pages-artifact")
    assert checkout < node < check < files < unchanged < status < upload, \
        "order: checkout, Node, entry-page check, file check, unchanged check, upload"
    # the unchanged check fails on any modified, untracked or ignored file and is the last step before upload
    tail = build[unchanged:upload]
    assert 'if [ -n "$changes" ]' in tail and "exit 1" in tail
    assert tail.count("- name:") == 0 and tail.count("- uses:") == 0 and tail.count("- run:") == 0, \
        "no step may run between the unchanged check and the upload"
    assert re.search(r"upload-pages-artifact@v\d+\s+with:\s+path: dashboard\s*$", build), \
        "exactly dashboard/ is uploaded"

# ---------------------------------------------------------------- 4.0 entry page "Ein Tag im Netz"
# netz.json is written by scripts/build_landing.mjs (checked above by test_entry_page_matches_the_current_exports);
# these tests tie its figures to the committed exports and run tests/e2e/startseite.e2e.mjs when Playwright
# is available (like test_e2e_browser.py).
START = DASH / "start"


def _json(rel: str):
    return json.loads((DASH / rel).read_text(encoding="utf-8"))


def test_netz_json_follows_the_exports():
    netz, d, sim = _json("start/netz.json"), _json("oepnv.json"), _json("sim/ingobility_sim.json")
    by_day = {s["day_type"]: s["n_trips"] for s in d["meta"]["stichtage"]}
    assert netz["fahrten"] == [by_day["werktag"], by_day["samstag"], by_day["sonntag"]]
    assert len(netz["halte"]) == 5 * len(sim["halts"]["id"]) == 5 * d["kpis"]["n_halts"]
    # only trips with at least two stops in the region can be drawn, and the page says so
    assert all(len(m[1]) >= 2 and len(m[1]) == len(m[2]) for m in netz["muster"])
    drawn = [sum(len(m[3 + i]) for m in netz["muster"]) for i in range(3)]
    assert netz["gezeichnet"] == drawn and all(0 < a <= b for a, b in zip(drawn, netz["fahrten"], strict=True))
    # the additional Sunday trips are the case study measures as planned by the engine
    case = next(c for c in sim["cases"] if c["id"] == "nd_sonntag")
    facts = next(c for c in _json("start/facts.json")["cases"] if c["id"] == "nd_sonntag")
    assert sum(len(z[5]) for z in netz["zusatz"]) == facts["trips"] == sum(m["trips"] for m in case["measures"])
    assert all(not z[3] and not z[4] for z in netz["zusatz"]), "simulated trips are Sunday trips only"
    dark = [g for g in d["gemeinden"] if g["abfahrten_sonntag"] == 0]
    assert [a for a, _ in netz["dunkel"]] == [g["ags"] for g in sorted(dark, key=lambda g: -g["einwohner_zensus"])]
    for rel, lang in (("start/index.html", "de"), ("start/en.html", "en")):
        html = (DASH / rel).read_text(encoding="utf-8")
        n = len(dark)
        assert (f"{n} Gemeinden bleiben sonntags dunkel" if lang == "de" else f"{n} municipalities stay dark on Sundays") in html


def test_typeface_is_local_free_and_licensed():
    fonts = sorted((START / "schrift").glob("*.woff2"))
    assert [f.name for f in fonts] == ["barlow-300.woff2", "barlow-400.woff2", "barlow-600.woff2"]
    assert all(f.read_bytes()[:4] == b"wOF2" for f in fonts)
    assert sum(f.stat().st_size for f in fonts) < 80_000
    lic = (START / "schrift" / "OFL.txt").read_text(encoding="utf-8")
    assert "SIL Open Font License" in lic and "Barlow" in lic
    css = (START / "start.css").read_text(encoding="utf-8")
    assert "Bahnschrift" not in css and "url(schrift/barlow-400.woff2)" in css and "font-display:swap" in css
    for rel in ("index.html", "en.html"):
        html = (START / rel).read_text(encoding="utf-8")
        assert 'href="schrift/OFL.txt"' in html and "Bahnschrift" not in html


def test_still_images_for_the_fallback_view():
    for i in range(1, 7):
        for w in (960, 1600):
            f = START / "bild" / f"szene-{i}-{w}.jpg"
            assert f.read_bytes()[:3] == b"\xff\xd8\xff", f
            assert f.stat().st_size < 250_000, f


def _playwright_available() -> bool:
    node = shutil.which("node")
    if not node:
        return False
    mod = os.environ.get("PLAYWRIGHT_MODULE", "playwright")
    return subprocess.run([node, "-e", f"require.resolve({mod!r})"], capture_output=True, text=True).returncode == 0


@pytest.mark.skipif(not _playwright_available(), reason="Node.js with the playwright package not available")
def test_entry_page_in_the_browser(tmp_path):
    log = tmp_path / "startseite.log"
    with log.open("w", encoding="utf-8") as fh:
        proc = subprocess.Popen([shutil.which("node"), str(ROOT / "tests" / "e2e" / "startseite.e2e.mjs")], stdout=fh, stderr=subprocess.STDOUT)
        try:
            code = proc.wait(timeout=1200)
        except subprocess.TimeoutExpired:
            proc.kill()
            code = -1
    out = log.read_text(encoding="utf-8", errors="replace")
    print(out[-4000:])
    assert code == 0, out[-6000:]
