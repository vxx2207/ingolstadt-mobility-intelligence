"""OePNV service-quality indicators from the transit layer (``ingomob transit``).

Every threshold is named, sourced and stored in the output, so a reader can
re-derive each number. Thresholds:

* **Bedienungshaeufigkeit, Stadt Ingolstadt** - Grenzwert of the Bavarian
  *Leitlinie zur Nahverkehrsplanung* for Oberzentren, as quoted in the
  Nahverkehrsplan Ingolstadt 2017 (Tabelle 11, Bericht S. 113): 15 min (Kernbereich),
  30 min (hohe Nutzungsdichte), 40 min (niedrige Nutzungsdichte) in the
  Normalverkehrszeit 06-21 Uhr. Halts are not mapped to these zones yet, so the
  most lenient value, 40 min, is applied to every city halt: a halt that misses
  it misses every zone's Grenzwert.
* **Umland** - the Leitlinie values for Mittel-/Unterzentren are not contained in
  the sources opened for this project; a 60-minute interval is used as an
  explicit *assumption* and labelled as such.
* **Kursintervall** of a halt = 15 h / (regular departures 06-21 Uhr / 2),
  i.e. both directions are assumed to share the departures evenly.
"""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

from .config import PROJECT_ROOT, Settings, load_settings
from .errors import NotBuiltError
from .gtfs_region import VGI_KREISE
from .logging_conf import get_logger
from .warehouse import query_df, table_exists

log = get_logger(__name__)

CITY_KREIS = "09161"
THRESHOLDS = {
    "stadt_grenzwert_min": 40.0,
    "stadt_grenzwert_quelle": ("Leitlinie zur Nahverkehrsplanung in Bayern, zitiert im "
                               "Nahverkehrsplan Ingolstadt 2017, Tabelle 11 (Bericht S. 113): "
                               "Grenzwert NVZ für Gebiete niedriger Nutzungsdichte"),
    "stadt_kern_grenzwert_min": 15.0,
    "umland_annahme_min": 60.0,
    "umland_quelle": "Annahme (Stundentakt) - Leitlinienwert für das Umland nicht in den Quellen",
    "nvz": "06:00-21:00 (Nahverkehrsplan Ingolstadt 2017, Bericht S. 113)",
}
POPULATION_CSV = PROJECT_ROOT / "data" / "reference" / "einwohner_kreise.csv"


def _hhmm(sec) -> str | None:
    if sec is None or pd.isna(sec):
        return None
    sec = int(sec)
    return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"


def classify_halts(halts: pd.DataFrame) -> pd.DataFrame:
    """Add the threshold and a service class per halt (pure, unit-testable)."""
    h = halts.copy()
    is_city = h["kreis"].eq(CITY_KREIS)
    h["schwelle_min"] = is_city.map({True: THRESHOLDS["stadt_grenzwert_min"],
                                     False: THRESHOLDS["umland_annahme_min"]})
    iv = h["kursintervall_nvz_min"]
    h["klasse"] = "erfüllt"
    h.loc[iv.isna() | (iv > h["schwelle_min"]), "klasse"] = "unter Schwelle"
    h.loc[h["dep_werktag"].eq(0) & h["dep_bedarf_werktag"].gt(0), "klasse"] = "nur Bedarfsverkehr"
    h.loc[h["dep_werktag"].eq(0) & h["dep_bedarf_werktag"].eq(0), "klasse"] = "keine Abfahrt am Werktag"
    return h


def _population() -> pd.DataFrame:
    if POPULATION_CSV.exists():
        return pd.read_csv(POPULATION_CSV, dtype={"kreis": str})
    return pd.DataFrame(columns=["kreis", "name", "einwohner", "stichtag", "quelle"])


def summarize(settings: Settings | None = None) -> dict:
    s = settings or load_settings()
    if not table_exists("mart_t_halt"):
        raise NotBuiltError("Transit layer not built. Run 'ingomob transit' first.")
    build = json.loads((s.processed_dir / "transit_build.json").read_text(encoding="utf-8")) \
        if (s.processed_dir / "transit_build.json").exists() else {}
    halts = classify_halts(query_df("SELECT * FROM mart_t_halt"))
    rd = query_df("SELECT * FROM mart_t_route_dir ORDER BY day_type, line, direction_key")
    if halts.empty or rd.empty:
        raise NotBuiltError("Transit marts are empty - check the GTFS input and Stichtage.")
    kreis = query_df("SELECT * FROM mart_t_kreis")
    pop = _population()
    kreis = kreis.merge(pop[["kreis", "einwohner", "stichtag"]], on="kreis", how="left")
    kreis["name"] = kreis["kreis"].map(VGI_KREISE).fillna(kreis["kreis"])
    kreis["abfahrten_werktag_je_1000_ew"] = (kreis["dep_werktag"] * 1000
                                            / kreis["einwohner"]).round(1)
    below = halts.groupby("kreis")["klasse"].value_counts().unstack(fill_value=0)
    kreis = kreis.merge(below, left_on="kreis", right_index=True, how="left").fillna(
        {c: 0 for c in below.columns})
    kreis["anteil_halte_unter_schwelle_pct"] = (
        kreis.get("unter Schwelle", 0) * 100 / kreis["n_halts_served_werktag"]).round(1)

    wk = rd[rd["day_type"] == "werktag"].copy()
    wk["first_dep"] = wk["first_dep_sec"].map(_hhmm)
    wk["last_dep"] = wk["last_dep_sec"].map(_hhmm)
    regular = wk[~wk["is_on_demand"]]
    city_lines = regular[regular["ref_kreis"] == CITY_KREIS]

    gtfs_dir = Path(build.get("gtfs_dir", s.gtfs_dir))
    simulated = s.source == "demo" and gtfs_dir.resolve() == s.gtfs_dir.resolve()
    summary = {
        "simulated": bool(simulated),
        "data_basis": ("Synthetischer Demo-Fahrplan" if simulated else
                       "DELFI-GTFS (Fahrplan-Solldaten), auf VGI-Gebiet zugeschnitten"),
        "value_type": "Planwert (Soll-Fahrplan, keine gemessene Fahrt)",
        "stichtage": build.get("stichtage", []),
        "service_period": build.get("service_period"),
        "feed_window": build.get("feed_window"),
        "region_kreise": build.get("region_kreise"),
        "thresholds": THRESHOLDS,
        "n_halts": int(len(halts)),
        "n_halts_served_werktag": int((halts["dep_werktag"] > 0).sum()),
        "n_route_directions_werktag": int(len(regular)),
        "n_lines_werktag": int(regular["route_id"].nunique()),
        "halts_by_class": halts["klasse"].value_counts().to_dict(),
        "n_underserved_halts": int((halts["klasse"] != "erfüllt").sum()),
        "n_halts_without_sunday_service": int(((halts["dep_werktag"] > 0)
                                               & (halts["dep_sonntag"] == 0)).sum()),
        "city_lines_meeting_15min": int((city_lines["median_gap_nvz_min"] <= 15).sum()),
        "city_line_directions": int(len(city_lines)),
        "kreise": json.loads(kreis.to_json(orient="records", force_ascii=False)),
        "method_note": (
            "Takt = Median der Abstände zwischen aufeinanderfolgenden Abfahrten einer Linie "
            "in EINER Richtung an ihrer meistbedienten Haltestelle, 06-21 Uhr, am "
            "Normalwerktag-Stichtag. Haltestelle unterversorgt = Kursintervall 06-21 Uhr über "
            "der Schwelle (Stadt: 40 min Leitlinien-Grenzwert; Umland: 60 min Annahme) oder "
            "keine regulären Abfahrten. Fernverkehr (DB Fernverkehr, Fernbusse) ausgeschlossen; "
            "Bedarfsverkehr separat."),
    }
    out_dir = s.processed_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "transit_quality.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
    halts.to_csv(out_dir / "transit_halts.csv", index=False)
    wk.to_csv(out_dir / "transit_lines_werktag.csv", index=False)
    log.info("transit: %d halts, %d underserved, %d line-directions on the Werktag",
             summary["n_halts"], summary["n_underserved_halts"], len(regular))
    return summary
