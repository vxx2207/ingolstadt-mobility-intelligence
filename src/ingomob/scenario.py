"""Independent Python reference for the browser simulation engine.

Used only for verification: it re-implements stop classification and the
catchment calculation with a different algorithm (KD-tree per mode, as in
``population.coverage``) and applies a given list of added trips. Tests compare
its results with the JavaScript engine on the real package and on case studies.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

DAYS = ("werktag", "samstag", "sonntag")
KLASSE = ("erfuellt", "unter_grenzwert", "nur_bedarf", "keine_abfahrt")


def load(path: Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def baseline(pkg: dict) -> dict:
    h = pkg["halts"]
    return {"dep": {d: np.asarray(h[f"dep_{d}"], dtype=np.int64) for d in DAYS},
            "nvz": np.asarray(h["dep_nvz"], dtype=np.int64),
            "dmask": np.asarray(h["dir_mask"], dtype=np.int64),
            "bedarf": np.asarray(h["bedarf"], dtype=np.int64)}


def _round1(x: np.ndarray) -> np.ndarray:
    return np.sign(x) * np.floor(np.abs(x) * 10 + 0.5) / 10      # half away from zero


def classify(pkg: dict, st: dict) -> np.ndarray:
    t = pkg["meta"]["thresholds"]
    city = np.asarray(pkg["halts"]["k"]) == pkg["kreise"].index(pkg["meta"]["city_kreis"])
    ndir = np.minimum(2, np.array([bin(int(m)).count("1") for m in st["dmask"]]))
    depw, nvz = st["dep"]["werktag"], st["nvz"]
    with np.errstate(divide="ignore", invalid="ignore"):
        iv = np.where(nvz > 0, _round1(900.0 * ndir / np.maximum(nvz, 1)), np.inf)
    below = np.where(city, iv > t["stadt_grenzwert_min"], depw < t["umland_min_abfahrten_werktag"])
    cls = np.where(below, 1, 0)
    cls = np.where(depw == 0, np.where(st["bedarf"] > 0, 2, 3), cls)
    return cls


def coverage(pkg: dict, qualifies: np.ndarray, radii: dict) -> np.ndarray:
    from scipy.spatial import cKDTree
    c, h = pkg["cells"], pkg["halts"]
    pts = np.column_stack([c["x"], c["y"]])
    city = np.asarray(c["k"]) == pkg["kreise"].index(pkg["meta"]["city_kreis"])
    hxy = np.column_stack([h["x"], h["y"]])
    rail = np.asarray(h["rail"], dtype=bool)
    hit = np.zeros(len(pts), dtype=bool)
    for mode, mask in (("bus", qualifies), ("bahn", qualifies & rail)):
        if not mask.any():
            continue
        dist, _ = cKDTree(hxy[mask]).query(pts, k=1)
        hit |= dist <= np.where(city, radii[f"stadt_{mode}"], radii[f"umland_{mode}"])
    return hit


def apply_trips(pkg: dict, st: dict, trips: list[dict]) -> dict:
    """Add departures for trips {pattern, day, start} (each halt once per trip)."""
    out = {"dep": {d: v.copy() for d, v in st["dep"].items()}, "nvz": st["nvz"].copy(),
           "dmask": st["dmask"].copy(), "bedarf": st["bedarf"].copy()}
    pats = {p["id"]: p for p in pkg["patterns"]}
    n0, n1 = pkg["meta"]["nvz_sec"]
    seen = set()
    for tr in trips:
        p = pats[tr["pattern"]]
        for hi, off in zip(p["halts"], p["offs"], strict=True):
            t = tr["start"] + off
            key = (tr["day"], p["route"], p["dir"], hi, t)
            if key in seen:
                continue
            seen.add(key)
            out["dep"][tr["day"]][hi] += 1
            if tr["day"] == "werktag" and n0 <= t < n1:
                out["nvz"][hi] += 1
                out["dmask"][hi] |= 1 << p["dir"]
    return out


def evaluate(pkg: dict, trips: list[dict], radii_key: str = "nvp") -> dict:
    radii = pkg["meta"]["radii"][radii_key]
    ew = np.asarray(pkg["cells"]["ew"], dtype=np.int64)
    res = {}
    for name, st in (("base", baseline(pkg)), ("scen", apply_trips(pkg, baseline(pkg), trips))):
        cls = classify(pkg, st)
        r = {"adequate": int(ew[coverage(pkg, cls == 0, radii)].sum()), "classes": cls}
        for d in DAYS:
            r[d] = int(ew[coverage(pkg, st["dep"][d] > 0, radii)].sum())
        res[name] = r
    return res
