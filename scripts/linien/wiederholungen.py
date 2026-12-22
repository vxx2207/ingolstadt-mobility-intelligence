"""Wie stark die mehrfach gelisteten Fahrten des Fahrplans in den Kennzahlen stecken.

Der Fahrplan (DELFI-GTFS) führt manche Fahrten unter mehreren Linien-IDs, zum Beispiel den Stadtbus Neuburg als 1 bis 5
und als 401 bis 405. Die Nachtkarte zeigt sie einmal (doppelt.py). Die Kennzahlen der Fachseiten zählen je Linien-ID und
damit jede Auflistung. Dieses Skript ändert keine Kennzahl. Es rechnet aus, wie viel die Wiederholungen ausmachen, und
schreibt die Werte für den Hinweis in der App.

Eingaben (nur gelesen): dashboard/stadt/linien.json, dashboard/sim/ingobility_sim.json, dashboard/oepnv.json
Ausgabe:                dashboard/stadt/wiederholungen.json

Regel: Jede Fahrt unter "zusammengefasst" in linien.json gilt als Wiederholung. An jeder ihrer Haltestellen zählt sie nur
dann ab, wenn dort zur selben Minute (± 1) noch eine andere Abfahrt übrig bleibt. Die Werte ohne Wiederholungen sind die
veröffentlichten Werte abzüglich dieser Abfahrten. Einstufung und Versorgungsquote folgen den Regeln des Simulators
(src/ingomob/scenario.py).

    python scripts/linien/wiederholungen.py          schreibt die Datei
    python scripts/linien/wiederholungen.py --check  prüft, ob sie aktuell ist
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
from ingomob import scenario as sim  # noqa: E402

DASH = ROOT / "dashboard"
ZIEL = DASH / "stadt" / "wiederholungen.json"
TAGE = ("werktag", "samstag", "sonntag")
TOL = 1.01    # Minuten, wie in doppelt.py, mit Luft für die Sekunden im Simulator-Paket


def _json(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def abzug(pkg, linien, oepnv):
    """Wiederholte Abfahrten je Haltestelle (Reihenfolge des Simulator-Pakets): je Verkehrstag und werktags 6–21 Uhr."""
    H = pkg["halts"]
    pos = {hid: i for i, hid in enumerate(H["id"])}
    platz = [pos.get(h["halt_id"]) for h in oepnv["haltestellen"]]
    n0, n1 = (x / 60 for x in pkg["meta"]["nvz_sec"])
    zeiten = {d: defaultdict(set) for d in TAGE}
    for p in pkg["patterns"]:
        for d in TAGE:
            for s in p["starts"][d]:
                for h, off in zip(p["halts"], p["offs"]):
                    zeiten[d][h].add((s + off, p["route"], p["dir"]))
    weg = {d: np.zeros(len(H["id"]), int) for d in TAGE}
    weg_nvz = np.zeros(len(H["id"]), int)
    for i, d in enumerate(TAGE):
        rest = {h: sorted(x[0] / 60 for x in z) for h, z in zeiten[d].items()}
        for w in linien["zusammengefasst"]:
            for z in w["z"][i]:
                for h, off in zip(w["h"], w["o"]):
                    k = platz[h] if h >= 0 else None
                    if k is None:
                        continue
                    da = [t for t in rest.get(k, ()) if abs(t - (z + off)) <= TOL]
                    if len(da) < 2:    # keine zweite Abfahrt übrig, zum Beispiel an der Endhaltestelle
                        continue
                    rest[k].remove(da[-1])
                    weg[d][k] += 1
                    if d == "werktag" and n0 <= da[-1] < n1:
                        weg_nvz[k] += 1
    return weg, weg_nvz


def rechne():
    pkg, linien, o = sim.load(DASH / "sim" / "ingobility_sim.json"), _json(DASH / "stadt" / "linien.json"), _json(DASH / "oepnv.json")
    H, C = pkg["halts"], pkg["cells"]
    weg, weg_nvz = abzug(pkg, linien, o)
    alt = sim.baseline(pkg)
    neu = {**alt, "dep": {d: np.asarray(alt["dep"][d]) - weg[d] for d in TAGE}, "nvz": np.asarray(alt["nvz"]) - weg_nvz}
    ew, ck, hk, hg = (np.asarray(x) for x in (C["ew"], C["k"], H["k"], H["g"]))
    k_alt, k_neu = sim.classify(pkg, alt), sim.classify(pkg, neu)
    radien = pkg["meta"]["radii"]["nvp"]
    q_alt, q_neu = (sim.coverage(pkg, k == 0, radien) for k in (k_alt, k_neu))

    def anteil(q, m=slice(None)):
        return round(float(100 * ew[m][q[m]].sum() / ew[m].sum()), 1)

    def dep(m):
        return [[int(np.asarray(s["dep"][d])[m].sum()) for s in (alt, neu)] for d in TAGE]

    amtlich = {k["kreis"]: k["einwohner"] for k in o["kreise"]}
    kreise = {}
    for i, key in enumerate(pkg["kreise"]):
        a = dep(hk == i)
        kreise[key] = {"abfahrten": a, "je1000": [round(1000 * x / amtlich[key], 1) for x in a[0]],
                       "quote": [anteil(q_alt, ck == i), anteil(q_neu, ck == i)]}
    gemeinden = {}
    for i, ags in enumerate(pkg["gemeinden"]):
        a = dep(hg == i)
        if any(x != y for x, y in a):
            gemeinden[ags] = a
    ganz = sorted({w["n"] for w in linien["zusammengefasst"] if w["wie"] != w["linie"]})
    return {
        "hinweis": "Erzeugt von scripts/linien/wiederholungen.py. Paare: [veröffentlicht, ohne Wiederholungen]; "
                   "Listen über Verkehrstage: Werktag, Samstag, Sonntag. Keine Kennzahl der App wird damit geändert.",
        "fahrten": [s["n_trips"] for s in o["meta"]["stichtage"]],
        "wiederholt": [sum(len(w["z"][i]) for w in linien["zusammengefasst"]) for i in range(3)],
        "ganze_linien": ganz,
        "abfahrten": dep(slice(None)),
        "quote": [anteil(q_alt), anteil(q_neu)],
        "nicht_versorgt": [int(ew[~q].sum()) for q in (q_alt, q_neu)],
        "andere_einstufung": int((k_alt != k_neu).sum()),
        "kreise": kreise,
        "gemeinden": gemeinden,
    }


def text(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    x = rechne()
    if "--check" in sys.argv:
        ok = ZIEL.exists() and ZIEL.read_text(encoding="utf-8") == text(x)
        print("wiederholungen.json ist aktuell" if ok else "wiederholungen.json ist veraltet: python scripts/linien/wiederholungen.py")
        sys.exit(0 if ok else 1)
    ZIEL.write_text(text(x), encoding="utf-8", newline="\n")
    print({k: v for k, v in x.items() if k not in ("hinweis", "gemeinden")}, len(x["gemeinden"]), "Gemeinden betroffen")
