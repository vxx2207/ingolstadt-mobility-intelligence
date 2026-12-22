"""Night map (dashboard/stadt/ and the view "nachtkarte").

The houses in dashboard/stadt/haeuser.json carry the day types on which at least one planned departure lies
within walking distance in the model (simulation engine, baseline state). Their inhabitants must give the
published shares exactly: 92.1 % Mo–Fr, 76.7 % Saturday and 59.4 % Sunday for the region, and for each of
the 68 municipalities the value of oepnv.json. The building tiles and landmark models are checked for
format and indices, and tests/e2e/nachtkarte.e2e.mjs runs the view in the browser when Playwright is
available (like test_premium_experience.py).
"""
from __future__ import annotations

import gzip
import json
import os
import re
import shutil
import struct
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DASH = ROOT / "dashboard"
STADT = DASH / "stadt"
DAYS = (("werktag", 1), ("samstag", 2), ("sonntag", 4))


def _json(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def oepnv():
    return _json(DASH / "oepnv.json")


@pytest.fixture(scope="module")
def haeuser():
    return _json(STADT / "haeuser.json")


@pytest.fixture(scope="module")
def wz():
    return _json(STADT / "wahrzeichen.json")


def _rows(h):
    a = h["h"]
    assert len(a) % 5 == 0
    return [a[i:i + 5] for i in range(0, len(a), 5)]


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_houses_are_rebuilt_from_the_simulation_engine():
    r = subprocess.run(["node", "scripts/build_stadt.mjs", "--check"], cwd=ROOT, capture_output=True, text=True, timeout=600)
    assert r.returncode == 0, r.stdout + r.stderr


def test_houses_give_the_published_shares_for_the_region(oepnv, haeuser):
    rows = _rows(haeuser)
    total = sum(r[2] for r in rows)
    assert total == oepnv["kpis"]["einwohner_zensus"] == 493986
    got = {d: round(100 * sum(r[2] for r in rows if r[4] & bit) / total, 1) for d, bit in DAYS}
    assert got == {"werktag": 92.1, "samstag": 76.7, "sonntag": 59.4}


def test_houses_give_the_value_of_oepnv_json_for_each_municipality(oepnv, haeuser):
    rows, ags = _rows(haeuser), haeuser["ags"]
    gem = {g["ags"]: g for g in oepnv["gemeinden"]}
    assert len(gem) == 68 and sorted(ags) == sorted(gem)
    for gi, a in enumerate(ags):
        mine = [r for r in rows if r[3] == gi]
        ew = sum(r[2] for r in mine)
        assert ew == gem[a]["einwohner_zensus"], a
        for d, bit in DAYS:
            pct = round(100 * sum(r[2] for r in mine if r[4] & bit) / ew, 1) if ew else 0.0
            assert pct == gem[a][f"anteil_bedient_pct_{d}"], (a, d, pct)


def test_every_municipality_has_a_landmark(oepnv, wz):
    have = {w["g"] for w in wz["wahrzeichen"]}
    missing = [g["ags"] for g in oepnv["gemeinden"] if g["ags"] not in have]
    assert not missing, missing


def test_landmark_models_are_valid(wz):
    for w in wz["wahrzeichen"]:
        assert w["n"] and len(w["p"]) == 2 and w["h"] > 0
        v, i = w["v"], w["i"]
        assert v and len(v) % 3 == 0 and all(-32768 <= x <= 32767 for x in v), w["n"]
        assert i and len(i) % 3 == 0 and 0 <= min(i) and max(i) < len(v) // 3, w["n"]


def test_every_tile_is_valid(wz):
    index = wz["kacheln"]
    files = {p.stem: p for p in STADT.glob("*.bin")}
    assert index and set(index) <= set(files)
    for k, p in files.items():
        raw = p.read_bytes()
        if k in index:
            assert index[k][2] == len(raw), k
        b = gzip.decompress(raw)
        nv, ni = struct.unpack_from("<II", b, 0)
        assert len(b) == 8 + nv * 8 + ni * 4, k
        assert ni % 3 == 0 and nv < 2 ** 32, k
        if k not in index:
            assert nv == 0 and ni == 0, f"{k} has buildings but is not in the index"
            continue
        assert nv > 0 and ni > 0, k
        idx = struct.unpack_from(f"<{ni}I", b, 8 + nv * 8)
        assert max(idx) < nv, k


def test_entry_page_shows_the_nine_lit_landmarks(wz):
    netz = _json(DASH / "start" / "netz.json")
    start = netz["wahrzeichen"]
    assert len(start) == 9
    names = [w["n"] for w in wz["wahrzeichen"]]
    for s in start:
        same = [w for w in wz["wahrzeichen"] if w["n"] == s["n"] and w["v"] == s["v"] and w["i"] == s["i"]]
        assert s["n"] in names and same, s["n"]


def test_no_instanced_drawing_in_the_sources():
    for p in [DASH / "assets" / "js" / "views" / "nachtkarte.js", DASH / "start" / "netz.js"]:
        src = p.read_text(encoding="utf-8")
        assert not re.search(r"\.(draw(Arrays|Elements)Instanced|vertexAttribDivisor)\s*\(", src), p


def test_tools_say_the_raw_data_is_not_in_the_repository():
    txt = (ROOT / "scripts" / "lod2" / "LIESMICH.md").read_text(encoding="utf-8")
    assert "nicht im Repository" in txt


def test_sources_are_named_on_the_map_and_the_entry_page():
    for lang in ("de", "en"):
        i18n = _json(DASH / "assets" / "i18n" / f"{lang}.json")
        assert "{l}" in i18n["nk.src.bau"] and "ODbL" in i18n["nk.src.osm"]

    def text(p):
        return re.sub(r"<[^>]+>", "", p.read_text(encoding="utf-8"))

    de = text(DASH / "start" / "index.html")
    assert "Bayerische Vermessungsverwaltung" in de and "CC BY 4.0, verändert" in de and "OpenStreetMap-Mitwirkende (ODbL)" in de
    assert "Gebäude: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, verändert" in de
    assert "Wahrzeichen: © OpenStreetMap-Mitwirkende (ODbL)" in de
    en = text(DASH / "start" / "en.html")
    assert "Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, modified" in en
    assert "OpenStreetMap contributors (ODbL)" in en
    assert "dashboard/stadt" in (ROOT / "DATA_SOURCES.md").read_text(encoding="utf-8")
    assert "dashboard/stadt" in (ROOT / "LICENSE-REVIEW.md").read_text(encoding="utf-8")


# ---------------------------------------------------------------- lines (dashboard/stadt/linien.json)
@pytest.fixture(scope="module")
def linien():
    return _json(STADT / "linien.json")


def test_lines_cover_every_trip_pattern_of_the_simulator_package(oepnv, linien):
    sim = _json(DASH / "sim" / "ingobility_sim.json")
    pats = [p for p in sim["patterns"] if len(p["halts"]) > 1 and any(p["starts"][d] for d in ("werktag", "samstag", "sonntag"))]
    mus = [m for li in linien["linien"] for m in li["mu"]]
    weg = linien["zusammengefasst"]       # trips of the timetable that the night map shows once (scripts/linien/doppelt.py)
    assert len(mus) + sum(w["muster"] for w in weg) == len(pats)
    # trips per day type: every planned trip of these patterns is in the file or listed as merged, nothing more
    for i, d in enumerate(("werktag", "samstag", "sonntag")):
        assert sum(li["fahrten"][i] for li in linien["linien"]) + sum(len(w["z"][i]) for w in weg) == sum(len(p["starts"][d]) for p in pats)
        assert all(li["fahrten"][i] == sum(len(m["z"][i]) for m in li["mu"]) for li in linien["linien"])
    # stops in the order of the trip pattern, as indices of oepnv.json; one section between two stops
    app = {h["halt_id"]: i for i, h in enumerate(oepnv["haltestellen"])}
    want = sorted(tuple(app[sim["halts"]["id"][i]] for i in p["halts"]) for p in pats)
    assert sorted([tuple(m["h"]) for m in mus] + [tuple(w["h"]) for w in weg if w["muster"]]) == want
    n = len(linien["abschnitte"])
    for m in mus:
        assert len(m["s"]) == len(m["h"]) - 1 and len(m["o"]) == len(m["h"])
        assert all(-n <= r < n for r in m["s"]) and m["o"] == sorted(m["o"])


def test_merged_trips_are_duplicates_of_the_timetable(oepnv, linien):
    """Only trips the timetable lists twice are merged: a pattern inside a line comes from a second delivery
    (another route of the same name with the same stops), a whole line runs only trips of the line it names."""
    sim = _json(DASH / "sim" / "ingobility_sim.json")
    app = {h["halt_id"]: i for i, h in enumerate(oepnv["haltestellen"])}
    routes = {}
    for p in sim["patterns"]:
        routes.setdefault(tuple(app[sim["halts"]["id"][i]] for i in p["halts"]), set()).add(p["route"])
    ids = {li["id"]: li for li in linien["linien"]}
    for w in linien["zusammengefasst"]:
        assert w["wie"] in ids, w["linie"]
        if w["wie"] == w["linie"]:
            # same stops in the same line: every removed start time is still run by a kept pattern with these stops
            assert len(routes[tuple(w["h"])]) >= 2, f"{w['linie']}: merged pattern without a second delivery"
            kept = [m for m in ids[w["wie"]]["mu"] if m["h"] == w["h"]]
            assert any(w["z"]) and all(set(w["z"][d]) <= {z for m in kept for z in m["z"][d]} for d in range(3)), w["linie"]
            continue
        # a whole line: each trip has a trip of the kept line through at least 80 % of the stops of the shorter
        # one in the same order, at the first common stop at the same minute (± 1)
        assert w["linie"] not in ids and set(w["ids"]).isdisjoint(ids[w["wie"]]["ids"])
        same = []
        for m in ids[w["wie"]]["mu"]:
            n, ij = _lcs(w["h"], m["h"])
            if ij and n >= 0.8 * min(len(w["h"]), len(m["h"])):
                same.append((m["o"][ij[1]] - w["o"][ij[0]], m["z"]))
        assert same, w["linie"]
        for d in range(3):
            for s in w["z"][d]:
                assert any(abs(s - (z + v)) <= 1 for v, zs in same for z in zs[d]), (w["linie"], d, s)


def _lcs(a, b):
    """Length of the longest common subsequence and its first index pair."""
    T = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) - 1, -1, -1):
        for j in range(len(b) - 1, -1, -1):
            T[i][j] = T[i + 1][j + 1] + 1 if a[i] == b[j] else max(T[i + 1][j], T[i][j + 1])
    i = j = 0
    while i < len(a) and j < len(b):
        if a[i] == b[j]:
            return T[0][0], (i, j)
        if T[i + 1][j] >= T[i][j + 1]:
            i += 1
        else:
            j += 1
    return 0, None


def test_neuburg_city_bus_runs_as_lines_1_to_5(oepnv, linien):
    neuburg = next(g["ags"] for g in oepnv["gemeinden"] if g["gemeinde"] == "Neuburg a.d. Donau")
    here = [li for li in linien["linien"] if neuburg in li["gem"]]
    assert not [li["n"] for li in here if li["n"] in ("401", "402", "403", "404", "405")]
    assert {"1", "2", "3", "4", "5"} <= {li["n"] for li in here}
    merged = {w["linie"]: w["wie"] for w in linien["zusammengefasst"] if w["wie"] != w["linie"]}
    assert {k: merged.get(k, "").split()[0] for k in ("401", "402", "403", "404", "405")} == {"401": "1", "402": "2", "403": "3", "404": "4", "405": "5"}
    for li in here:
        if li["n"] in ("1", "2", "3", "4", "5"):
            for d in range(3):
                trips = [(tuple(m["h"]), z) for m in li["mu"] for z in m["z"][d]]
                assert len(trips) == len(set(trips)), (li["id"], d)


def _pts(f):
    lo, la, p = f[1], f[2], [(f[1], f[2])]
    for i in range(3, len(f), 2):
        lo += f[i]
        la += f[i + 1]
        p.append((lo, la))
    return p


def _m(a, b):
    return ((a[0] - b[0]) * 1e-5 * 111195 * 0.659) ** 2 + ((a[1] - b[1]) * 1e-5 * 111195) ** 2


def test_line_sections_are_valid_and_flagged(linien):
    for f in linien["abschnitte"]:
        assert f[0] in (0, 1, 2) and len(f) >= 5 and len(f) % 2 == 1
        lo, la = f[1] / 1e5, f[2] / 1e5
        assert 10.5 < lo < 12.5 and 48 < la < 49.5
    st = linien["statistik"]
    assert st["abschnitte"] == len(linien["abschnitte"]) == st["osm"] + st["berechnet"] + st["gerade"]
    assert st["osm"] / st["abschnitte"] > 0.6, "most sections follow the route from OpenStreetMap"
    assert (st["osm"] + st["berechnet"]) / st["abschnitte"] > 0.9, "almost every section follows the streets"


def test_calculated_sections_start_at_the_stops_and_keep_the_length_rule(linien):
    """A calculated way (flag 2) runs from stop to stop over the street network: the first and last street point lie
    at most 150 m from the stop, and the way is at most max(2 x straight line, straight line + 1 km) long."""
    n = 0
    for f in linien["abschnitte"]:
        if f[0] != 2:
            continue
        p = _pts(f)
        n += 1
        assert len(p) >= 3
        assert _m(p[0], p[1]) ** 0.5 <= 151 and _m(p[-1], p[-2]) ** 0.5 <= 151
        luft = _m(p[0], p[-1]) ** 0.5
        lang = sum(_m(p[k - 1], p[k]) ** 0.5 for k in range(1, len(p)))
        assert lang <= max(2 * luft, luft + 1000) * 1.01 + 2, (luft, lang)
    assert n == linien["statistik"]["berechnet"] and n > 0


def test_lines_have_unique_addresses_and_valid_municipalities(oepnv, linien):
    ids = [li["id"] for li in linien["linien"]]
    assert len(ids) == len(set(ids))
    ags = {g["ags"] for g in oepnv["gemeinden"]}
    assert all(set(li["gem"]) <= ags and li["art"] in ("bus", "bahn") for li in linien["linien"])
    known = {li["id"] for li in oepnv["linien"]}
    assert all(set(li["ids"]) <= known for li in linien["linien"])


def test_line_sources_and_licence():
    assert "ODbL" in _json(STADT / "linien.json")["hinweis"]
    lic = (STADT / "LIZENZ.txt").read_text(encoding="utf-8")
    assert "linien.json" in lic and "wahrzeichen.json" in lic and "Open Database License" in lic and "CC BY 4.0" in lic
    for lang in ("de", "en"):
        assert "ODbL" in _json(DASH / "assets" / "i18n" / f"{lang}.json")["nk.src.lin"]
    assert "linien.json" in (ROOT / "DATA_SOURCES.md").read_text(encoding="utf-8")
    assert "nicht im Repository" in (ROOT / "scripts" / "linien" / "LIESMICH.md").read_text(encoding="utf-8")
    # places and the calculated street courses: same licence, named on the map and in the sources
    assert "ODbL" in _json(STADT / "orte.json")["hinweis"] and "orte.json" in lic and "Kennung 2" in lic
    for lang, word in (("de", "Straßennetz"), ("en", "street network")):
        assert word in _json(DASH / "assets" / "i18n" / f"{lang}.json")["nk.src.lin"]
    src = (ROOT / "DATA_SOURCES.md").read_text(encoding="utf-8")
    assert "orte.json" in src and "scripts/linien/strassen.py" in src and "weitere-angebote.md" in src


# ---------------------------------------------------------------- places (dashboard/stadt/orte.json)
@pytest.fixture(scope="module")
def orte():
    return _json(STADT / "orte.json")


def test_places_add_up_to_the_houses_of_each_municipality(haeuser, orte):
    """Every inhabited cell belongs to one place of its municipality or counts as scattered; inhabitants and light
    per day type are the values of haeuser.json, so the places never contradict the lights of the map."""
    rows, ags = _rows(haeuser), haeuser["ags"]
    assert sorted(orte["gemeinden"]) == sorted(ags)
    for gi, a in enumerate(ags):
        mine = [r for r in rows if r[3] == gi]
        g = orte["gemeinden"][a]
        want = [sum(r[2] for r in mine)] + [sum(r[2] for r in mine if r[4] & bit) for _, bit in DAYS]
        assert [sum(o[4 + k] for o in g["orte"]) + g["verstreut"][k] for k in range(4)] == want, a
        assert len({o[0] for o in g["orte"]}) == len(g["orte"]), a
        for o in g["orte"]:
            assert o[0].strip() and o[1] in ("city", "town", "suburb", "quarter", "village", "hamlet") and o[4] > 0
            assert all(0 <= o[5 + k] <= o[4] for k in range(3)), (a, o[0])
            assert 1050000 < o[2] < 1250000 and 4800000 < o[3] < 4950000, (a, o[0])
    assert sum(g["verstreut"][0] for g in orte["gemeinden"].values()) < 0.01 * sum(r[2] for r in rows)


def test_further_services_name_a_source_and_valid_municipalities(oepnv, orte):
    ags = {g["ags"] for g in oepnv["gemeinden"]}
    raw = _json(ROOT / "scripts" / "linien" / "weitere_angebote.json")["angebote"]
    assert orte["weitere"] and [w["n"] for w in orte["weitere"]] == [w["n"] for w in raw]
    doc = (ROOT / "docs" / "nachtkarte" / "weitere-angebote.md").read_text(encoding="utf-8")
    words = {L: _json(DASH / "assets" / "i18n" / f"{L}.json") for L in ("de", "en")}
    for w in orte["weitere"]:
        assert w["n"] and w["q"].startswith("https://") and w["q"] in doc, w["n"]
        assert w["gem"] and set(w["gem"]) <= ags, w["n"]
        assert all(f"nk.mehr.{w['art']}" in words[L] for L in words), w["art"]
        assert not w["ab"] or re.fullmatch(r"\d{4}-\d\d-\d\d", w["ab"])
        assert all(k in ("mofr", "sa", "so") and re.fullmatch(r"\d\d:\d\d", x) and re.fullmatch(r"\d\d:\d\d", y) for k, x, y in w["zeiten"]), w["n"]


def _playwright_available() -> bool:
    node = shutil.which("node")
    if not node:
        return False
    mod = os.environ.get("PLAYWRIGHT_MODULE", "playwright")
    return subprocess.run([node, "-e", f"require.resolve({mod!r})"], capture_output=True, text=True).returncode == 0


@pytest.mark.skipif(not _playwright_available(), reason="Node.js with the playwright package not available")
def test_night_map_in_the_browser(tmp_path):
    log = tmp_path / "nachtkarte.log"
    with log.open("w", encoding="utf-8") as fh:
        proc = subprocess.Popen([shutil.which("node"), str(ROOT / "tests" / "e2e" / "nachtkarte.e2e.mjs")], stdout=fh, stderr=subprocess.STDOUT)
        try:
            code = proc.wait(timeout=1500)
        except subprocess.TimeoutExpired:
            proc.kill()
            code = -1
    out = log.read_text(encoding="utf-8", errors="replace")
    print(out[-4000:])
    assert code == 0, out[-6000:]
