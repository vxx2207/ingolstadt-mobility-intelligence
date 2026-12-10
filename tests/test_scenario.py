"""Scenario simulator: data package, Python reference and JS engine cross-check."""
import json
import shutil
import subprocess

import numpy as np
import pytest

from ingomob import scenario as ref
from ingomob.config import PROJECT_ROOT
from ingomob.sim_export import SIM_MODEL_VERSION, operating_days

PKG = PROJECT_ROOT / "dashboard" / "sim" / "ingobility_sim.json"
PAYLOAD = PROJECT_ROOT / "dashboard" / "oepnv.json"
NODE = shutil.which("node")


def test_operating_days_cover_the_whole_year():
    d = operating_days(2027)
    assert d["werktag"] + d["samstag"] + d["sonntag"] == 365
    assert d["feiertage"] == 13          # Bavarian public holidays, incl. Assumption (Mariä Himmelfahrt)


@pytest.fixture(scope="module")
def pkg():
    if not PKG.exists():
        pytest.skip("simulator package not built")
    return ref.load(PKG)


def test_package_is_versioned_and_licensed(pkg):
    m = pkg["meta"]
    assert m["model_version"] == SIM_MODEL_VERSION and len(m["data_hash"]) == 16
    assert any("CC BY" in x for x in m["licences"]) and any("dl-de/by-2-0" in x for x in m["licences"])
    assert len(pkg["cells"]["ew"]) == len(pkg["cells"]["x"]) == len(pkg["cells"]["g"])
    assert all(len(p["halts"]) == len(p["offs"]) for p in pkg["patterns"])
    # straight-line length: positive, or None (unknown) - never a silent 0 km
    assert all(p["km"] is None or p["km"] > 0 for p in pkg["patterns"])


def test_pattern_keys_are_stable_and_unique(pkg):
    """Saved scenarios reference variants by key (route, direction, stop sequence), not by position."""
    import hashlib
    keys = [p["key"] for p in pkg["patterns"]]
    assert len(set(keys)) == len(keys)
    h = pkg["halts"]["id"]
    for p in pkg["patterns"][:200]:
        seq = ">".join(h[i] for i in p["halts"])
        assert p["key"] == hashlib.sha1(f"{p['route']}|{pkg['dir_keys'][p['dir']]}|{seq}".encode()).hexdigest()[:16]


def test_case_study_selection_counts_residents_once(pkg):
    """The Sunday case is chosen by residents counted once (union of catchments), not a per-stop sum."""
    case = next(c for c in pkg["cases"] if c["id"] == "nd_sonntag")
    nd = pkg["kreise"].index("09185")
    radii = pkg["meta"]["radii"]["nvp"]
    h = pkg["halts"]
    ew = np.asarray(pkg["cells"]["ew"])
    open_cells = (np.asarray(pkg["cells"]["k"]) == nd) & ~ref.coverage(pkg, np.asarray(h["dep_sonntag"]) > 0, radii)
    p = pkg["patterns"][case["measures"][0]["pattern"]]
    mask = np.zeros(len(h["id"]), dtype=bool)
    mask[[i for i in p["halts"] if h["k"][i] == nd and h["dep_sonntag"][i] == 0]] = True
    assert case["selection_residents"] == int(ew[ref.coverage(pkg, mask, radii) & open_cells].sum())


def test_python_reference_reproduces_the_published_baseline(pkg):
    pay = json.loads(PAYLOAD.read_text(encoding="utf-8"))
    r = ref.evaluate(pkg, [])["base"]
    assert [ref.KLASSE[c] for c in r["classes"]] == pkg["halts"]["klasse"]
    e = pay["einwohner"]
    assert r["adequate"] == e["einwohner_zensus"] - e["ohne_ausreichende_haltestelle_nvp"]
    total = sum(pkg["cells"]["ew"])
    for d in ref.DAYS:
        assert round(r[d] * 100 / total, 1) == e[f"anteil_bedient_pct_{d}"]


def test_python_reference_adds_departures_once_per_trip_and_halt(pkg):
    p = pkg["patterns"][0]
    st = ref.apply_trips(pkg, ref.baseline(pkg), [{"pattern": p["id"], "day": "sonntag", "start": 36000},
                                                  {"pattern": p["id"], "day": "sonntag", "start": 36000}])
    added = st["dep"]["sonntag"] - np.asarray(pkg["halts"]["dep_sonntag"])
    assert added.sum() == len(p["halts"])        # the duplicate trip adds nothing


@pytest.mark.skipif(not NODE, reason="Node.js not available")
def test_js_engine_unit_and_integration_tests():
    proc = subprocess.run([NODE, str(PROJECT_ROOT / "tests" / "sim" / "engine.test.mjs")],
                          capture_output=True, text=True, timeout=600)
    assert proc.returncode == 0, proc.stdout[-3000:] + proc.stderr[-2000:]


@pytest.mark.skipif(not NODE, reason="Node.js not available")
def test_js_engine_matches_python_reference_on_case_studies(pkg, tmp_path):
    dump = tmp_path / "cases.json"
    proc = subprocess.run([NODE, str(PROJECT_ROOT / "tests" / "sim" / "engine.test.mjs")],
                          capture_output=True, text=True, timeout=600, env={**_env(), "SIM_DUMP": str(dump)})
    assert proc.returncode == 0, proc.stdout[-2000:]
    cases = json.loads(dump.read_text(encoding="utf-8"))
    assert cases, "no case studies in the package"
    for c in cases:
        r = ref.evaluate(pkg, c["trips"])["scen"]
        for key in ("adequate", "werktag", "samstag", "sonntag"):
            assert r[key] == c[key], (c["id"], key, r[key], c[key])


def _env():
    import os
    return dict(os.environ)
