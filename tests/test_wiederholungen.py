"""Trips the timetable lists more than once (dashboard/stadt/wiederholungen.json).

The figures count every listing. The file says what they would be without the repeats; the app, the documents and the
start page quote it. Checked here: the file is reproducible, its published side is exactly what the app shows, and
every quoted number is the one in the file.
"""
import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DASH = ROOT / "dashboard"


def _json(p):
    return json.loads((DASH / p).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def w():
    return _json("stadt/wiederholungen.json")


@pytest.fixture(scope="module")
def o():
    return _json("oepnv.json")


def _de(x, nd=0):
    return f"{x:,.{nd}f}".replace(",", "#").replace(".", ",").replace("#", ".")


def test_file_is_reproducible(w):
    spec = importlib.util.spec_from_file_location("wiederholungen", ROOT / "scripts" / "linien" / "wiederholungen.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.rechne() == w


def test_published_side_is_what_the_app_shows(w, o):
    k = o["kpis"]
    assert [a for a, _ in w["abfahrten"]] == [k["dep_werktag"], k["dep_samstag"], k["dep_sonntag"]]
    assert w["quote"][0] == k["anteil_ausreichend_pct_nvp"] and w["nicht_versorgt"][0] == k["ohne_ausreichende_haltestelle_nvp"]
    assert w["fahrten"] == [s["n_trips"] for s in o["meta"]["stichtage"]]
    assert set(w["kreise"]) == {x["kreis"] for x in o["kreise"]}
    for x in o["kreise"]:
        r = w["kreise"][x["kreis"]]
        assert [a for a, _ in r["abfahrten"]] == [x["dep_werktag"], x["dep_samstag"], x["dep_sonntag"]]
        assert r["je1000"][0] == x["abfahrten_werktag_je_1000_ew"] and r["quote"][0] == x["bev_anteil_ausreichend_pct_nvp"]
    gem = {g["ags"]: g for g in o["gemeinden"]}
    for ags, r in w["gemeinden"].items():
        g = gem[ags]
        assert [a for a, _ in r] == [g["abfahrten_werktag"], g["abfahrten_samstag"], g["abfahrten_sonntag"]], ags


def test_repeats_only_remove_departures_and_never_on_sunday(w):
    linien = _json("stadt/linien.json")
    assert w["wiederholt"] == [sum(len(x["z"][d]) for x in linien["zusammengefasst"]) for d in range(3)]
    assert w["wiederholt"][2] == 0 and w["abfahrten"][2][0] == w["abfahrten"][2][1]
    for r in [w["abfahrten"], *(k["abfahrten"] for k in w["kreise"].values()), *w["gemeinden"].values()]:
        assert all(0 <= b <= a for a, b in r)
    # a repeated trip can remove at most one departure at each of its stops
    for d in range(3):
        most = sum(len(x["z"][d]) * len(x["h"]) for x in linien["zusammengefasst"])
        assert w["abfahrten"][d][0] - w["abfahrten"][d][1] <= most
        for side in (0, 1):    # the districts add up to the region
            assert sum(k["abfahrten"][d][side] for k in w["kreise"].values()) == w["abfahrten"][d][side]


def test_texts_quote_the_numbers_of_the_file(w):
    nd, nb = w["kreise"]["09185"], w["gemeinden"]["09185149"]
    de, en = _json("assets/i18n/de.json"), _json("assets/i18n/en.json")
    q, dep = w["quote"], nd["abfahrten"][0]
    assert f"{_de(q[1], 1)} statt {_de(q[0], 1)} %" in de["kpi.quote.tip"] and f"{q[1]} instead of {q[0]} %" in en["kpi.quote.tip"]
    for part in (f"{_de(q[1], 1)} statt {_de(q[0], 1)} %", f"{_de(dep[1])} statt {_de(dep[0])} Abfahrten"):
        assert part in de["rep.lim.repeat"]
    for part in (f"{q[1]} instead of {q[0]} %", f"{dep[1]:,} instead of {dep[0]:,} weekday departures"):
        assert part in en["rep.lim.repeat"]

    doc = (ROOT / "docs" / "limitations.md").read_text(encoding="utf-8")
    sun = [100 * nd["abfahrten"][2][i] / nd["abfahrten"][0][i] for i in (0, 1)]
    rows = [(*map(_de, w["abfahrten"][0]),), (*map(_de, w["abfahrten"][1]),), (*map(_de, dep),), (*map(_de, nb[0]),),
            (*map(_de, w["nicht_versorgt"]),), tuple(_de(x, 1) for x in nd["je1000"]),
            *(tuple(f"{_de(x, 1)} %" for x in pair) for pair in (q, nd["quote"], sun))]
    for a, b in rows:
        assert f"| {a} | {b} |" in doc, (a, b)
    assert f"{w['wiederholt'][0]} der {_de(w['fahrten'][0])}" in doc and f"{w['wiederholt'][1]} von {_de(w['fahrten'][1])}" in doc
    assert f"{w['andere_einstufung']} von 1.635 Haltestellen" in doc

    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert f"{_de(w['abfahrten'][0][1])} statt {_de(w['abfahrten'][0][0])} Abfahrten" in readme
    assert f"{_de(q[1], 1)} statt {_de(q[0], 1)} %" in readme
    find = (ROOT / "docs" / "erkenntnisse.md").read_text(encoding="utf-8")
    assert f"{_de(nd['je1000'][1], 1)} Abfahrten je 1.000 Einwohner" in find and f"({_de(w['kreise']['09176']['je1000'][1], 1)})" in find
    assert f"{_de(nd['quote'][1], 1)} % statt {_de(nd['quote'][0], 1)} %" in find


def test_no_text_claims_that_repeats_count_once():
    de, en = _json("assets/i18n/de.json"), _json("assets/i18n/en.json")
    assert "doppelt geführte Fahrten nur einmal" not in json.dumps(de, ensure_ascii=False)
    assert "duplicated trips count once" not in json.dumps(en)
