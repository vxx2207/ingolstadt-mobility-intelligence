"""OePNV service-quality indicators from the transit layer (``ingomob transit``).

Every threshold is named, sourced and stored in the output, so a reader can
re-derive each number. Source: *Leitlinie zur Nahverkehrsplanung in Bayern*
(StMWVT, Juli 1998), Anhang C, Tabelle 3 (S. C4/C5); the Ingolstadt values are
also quoted in the Nahverkehrsplan Ingolstadt 2017 (Tabelle 11, Bericht S. 113).

"Unterversorgt" means: the halt misses **even the most lenient Grenzwert** that
could apply to it. The Leitlinie distinguishes zones (Kernbereich, hohe/niedrige
Nutzungsdichte, verdichteter/laendlicher Raum) that are not mapped to halts here,
so the lowest requirement is used - a halt below it is under-served whatever its
zone; a halt above it may still miss a stricter zone value.

* **Stadt Ingolstadt** (Oberzentrum mit Verdichtung): Kursintervall 06-21 Uhr
  > 40 min (Grenzwert NVZ, Gebiete niedriger Nutzungsdichte).
* **Umland**: fewer than 3 Fahrtenpaare = 6 regular departures per Werktag
  (Grenzwert laendlicher Raum, Orte bis 1.000 Einwohner: HVZ 2 + NVZ 1 + SVZ 0).
  Reported in addition: Kursintervall > 120 min (Grenzwert verdichteter Raum,
  nicht zentrales Gebiet bis 15.000 Einwohner).
* **Kursintervall** of a halt = 15 h / (regular departures 06-21 Uhr / 2), i.e.
  both directions are assumed to share the departures evenly.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

import pandas as pd

from .config import PROJECT_ROOT, Settings, load_settings
from .errors import NotBuiltError
from .gtfs_region import VGI_KREISE
from .logging_conf import get_logger
from .warehouse import query_df, table_exists

log = get_logger(__name__)

CITY_KREIS = "09161"
# stable keys for the UI (labels are translated there)
KLASSE_KEYS = {"erfüllt": "erfuellt", "unter Grenzwert": "unter_grenzwert",
               "nur Bedarfsverkehr": "nur_bedarf", "keine Abfahrt am Werktag": "keine_abfahrt"}
# A headway is only meaningful for a regular service: a direction needs at least
# this many departures 06-21 Uhr at its reference halt, otherwise "Einzelfahrten".
MIN_DEP_FOR_TAKT = 6
LEITLINIE = "Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, Juli 1998), Anhang C, Tabelle 3"
THRESHOLDS = {
    "stadt_grenzwert_min": 40.0,
    "stadt_grenzwert_quelle": (f"{LEITLINIE}, S. C4: Oberzentren mit Verdichtung, Bus, Gebiete "
                               "niedriger Nutzungsdichte, NVZ (auch Nahverkehrsplan Ingolstadt "
                               "2017, Tabelle 11, Bericht S. 113)"),
    "stadt_kern_grenzwert_min": 15.0,
    "umland_min_abfahrten_werktag": 6,
    "umland_quelle": (f"{LEITLINIE}, S. C5: ländlicher Raum bis 1.000 Einwohner, "
                      "mindestens 2+1+0 = 3 Fahrtenpaare je Werktag"),
    "umland_verdichtet_grenzwert_min": 120.0,
    "umland_verdichtet_quelle": (f"{LEITLINIE}, S. C4: verdichtete Räume bis 15.000 Einwohner, "
                                 "nicht zentrales Gebiet, NVZ"),
    "nvz": "06:00-21:00 (Annahme des Nahverkehrsplans Ingolstadt 2017, Bericht S. 113)",
}
POPULATION_CSV = PROJECT_ROOT / "data" / "reference" / "einwohner_kreise.csv"


def _hhmm(sec) -> str | None:
    if sec is None or pd.isna(sec):
        return None
    sec = int(sec)
    return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"


def classify_halts(halts: pd.DataFrame) -> pd.DataFrame:
    """Add the applicable threshold and a service class per halt (pure, unit-testable)."""
    h = halts.copy()
    is_city = h["kreis"].eq(CITY_KREIS)
    iv = h["kursintervall_nvz_min"]
    city_below = iv.isna() | (iv > THRESHOLDS["stadt_grenzwert_min"])
    umland_below = h["dep_werktag"] < THRESHOLDS["umland_min_abfahrten_werktag"]
    h["schwelle"] = is_city.map({
        True: f"Kursintervall <= {THRESHOLDS['stadt_grenzwert_min']:.0f} min (06-21 Uhr)",
        False: f">= {THRESHOLDS['umland_min_abfahrten_werktag']} Abfahrten je Werktag"})
    h["klasse"] = "erfüllt"
    h.loc[(is_city & city_below) | (~is_city & umland_below), "klasse"] = "unter Grenzwert"
    h.loc[h["dep_werktag"].eq(0) & h["dep_bedarf_werktag"].gt(0), "klasse"] = "nur Bedarfsverkehr"
    h.loc[h["dep_werktag"].eq(0) & h["dep_bedarf_werktag"].eq(0), "klasse"] = "keine Abfahrt am Werktag"
    h["umland_ueber_120min"] = ~is_city & (iv.isna() | (iv > THRESHOLDS["umland_verdichtet_grenzwert_min"]))
    h["klasse_key"] = h["klasse"].map(KLASSE_KEYS)
    return h


def _population() -> pd.DataFrame:
    if POPULATION_CSV.exists():
        return pd.read_csv(POPULATION_CSV, dtype={"kreis": str})
    return pd.DataFrame(columns=["kreis", "name", "einwohner", "stichtag", "quelle"])


def population_block(s: Settings, halts: pd.DataFrame):
    """Residents with a (well) served halt in walking distance, if the census grid exists.

    Needs ``ingomob einwohner`` to have cut the Zensus 2022 grid to the area
    (default ``data/external/einwohner_gitter_vgi.csv``). Never applied to the
    synthetic demo timetable: real residents next to invented stops mean nothing.
    """
    from .population import (
        GEMEINDEN_GEOJSON,
        RADII,
        RADII_SOURCE,
        assign_points,
        coverage,
        halts_to_utm,
        load_municipalities,
        summarise,
    )
    path = Path(os.environ.get("INGOMOB_POPULATION_GRID",
                               s.data_dir / "external" / "einwohner_gitter_vgi.csv"))
    if not path.exists():
        log.info("no population grid at %s - population coverage skipped", path)
        return None, None, None, None
    cells = pd.read_csv(path, dtype={"kreis": str, "ags": str})
    h = halts_to_utm(halts)
    tables = {}
    uncovered = None
    for key, radii in RADII.items():
        cov = coverage(cells, h, radii)
        if key == "nvp":
            uncovered = cov.loc[~cov["ausreichend"], ["lat", "lon", "einwohner", "ags", "kreis"]]
        tables[key] = {by: summarise(cov.assign(gesamt="VGI"), cols)
                       for by, cols in (("kreis", ["kreis"]), ("gemeinde", ["kreis", "ags", "gemeinde"]),
                                        ("gesamt", ["gesamt"]))}

    # Catchment per day type: residents with a halt that has at least one
    # departure on that reference day within the NVP radius. No guideline
    # threshold exists for weekends, so this is the only day-specific measure.
    day_tables = {}
    for day in ("werktag", "samstag", "sonntag"):
        cov_d = coverage(cells, h, RADII["nvp"], dep_col=f"dep_{day}")
        day_tables[day] = {by: summarise(cov_d.assign(gesamt="VGI"), cols)
                           .rename(columns={"anteil_erschlossen_pct": f"anteil_bedient_pct_{day}"})
                           [cols + [f"anteil_bedient_pct_{day}"]]
                           for by, cols in (("kreis", ["kreis"]), ("gemeinde", ["ags"]), ("gesamt", ["gesamt"]))}

    def pick(level, key, cols):
        return tables[key][level][cols].rename(columns={c: f"{c}_{key}" for c in cols
                                                        if c not in ("kreis", "ags", "gemeinde", "gesamt")})

    vals = ["anteil_erschlossen_pct", "anteil_ausreichend_pct", "ohne_ausreichende_haltestelle"]
    gem = tables["nvp"]["gemeinde"][["kreis", "ags", "gemeinde", "einwohner_zensus"]] \
        .merge(pick("gemeinde", "nvp", ["ags"] + vals), on="ags") \
        .merge(pick("gemeinde", "mild", ["ags"] + vals), on="ags")
    gem["erschliessung_80pct_nvp"] = gem["anteil_erschlossen_pct_nvp"] >= 80
    for day in day_tables:
        gem = gem.merge(day_tables[day]["gemeinde"], on="ags", how="left")
    # halts per municipality (point in polygon), for the Gemeinde profile
    halt_ags = pd.Series([None] * len(halts), index=halts.index, dtype=object)
    gj = path.parent / GEMEINDEN_GEOJSON
    if gj.exists():
        halt_ags = pd.Series(assign_points(halts["lat"], halts["lon"], load_municipalities(gj)),
                             index=halts.index, dtype=object)
        hs = halts.assign(ags=halt_ags).dropna(subset=["ags"])
        per = hs.groupby("ags").agg(
            haltestellen=("halt_id", "size"),
            haltestellen_bedient=("dep_werktag", lambda x: int((x > 0).sum())),
            haltestellen_unter_grenzwert=("klasse", lambda x: int((x == "unter Grenzwert").sum())),
            haltestellen_ohne_sonntag=("dep_sonntag", lambda x: int((x == 0).sum())),
            abfahrten_werktag=("dep_werktag", "sum"), abfahrten_samstag=("dep_samstag", "sum"),
            abfahrten_sonntag=("dep_sonntag", "sum")).reset_index()
        gem = gem.merge(per, on="ags", how="left")
        for c in per.columns.drop("ags"):
            gem[c] = gem[c].fillna(0).astype(int)
        gem["abfahrten_werktag_je_1000_ew"] = (gem["abfahrten_werktag"] * 1000
                                               / gem["einwohner_zensus"]).round(1)
    kreis = tables["nvp"]["kreis"][["kreis", "einwohner_zensus"]] \
        .merge(pick("kreis", "nvp", ["kreis"] + vals), on="kreis") \
        .merge(pick("kreis", "mild", ["kreis"] + vals), on="kreis")
    for day in day_tables:
        kreis = kreis.merge(day_tables[day]["kreis"], on="kreis", how="left")
    tot = {k: tables[k]["gesamt"].iloc[0] for k in RADII}
    manifest_path = path.with_suffix(".json")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    block = {
        "quelle": ("Zensus 2022, Bevölkerungszahlen in 100-m-Gitterzellen (Statistische Ämter des "
                   "Bundes und der Länder, dl-de/by-2-0); Gemeindegrenzen VG250 Stand 15.05.2022"),
        "stichtag": manifest.get("stichtag", "2022-05-15"),
        "wertart": "Messwert (Zensus; Zellen mit Geheimhaltung auf 0 gesetzt)",
        "radien": RADII, "radien_quelle": RADII_SOURCE,
        "einwohner_zensus": int(tot["nvp"]["einwohner_zensus"]),
        **{f"{c}_{k}": (float(tot[k][c]) if "pct" in c else int(tot[k][c]))
           for k in RADII for c in vals},
        **{f"anteil_bedient_pct_{d}": float(day_tables[d]["gesamt"].iloc[0][f"anteil_bedient_pct_{d}"])
           for d in day_tables},
        "gemeinden": int(len(gem)),
        "gemeinden_unter_80pct_erschlossen_nvp": int((~gem["erschliessung_80pct_nvp"]).sum()),
        "gemeinden_unter_80pct_erschlossen_mild": int((gem["anteil_erschlossen_pct_mild"] < 80).sum()),
        "kreise": json.loads(kreis.to_json(orient="records", force_ascii=False)),
    }
    return block, gem, halt_ags, uncovered


def summarize(settings: Settings | None = None) -> dict:
    s = settings or load_settings()
    if not table_exists("mart_t_halt"):
        raise NotBuiltError("Transit layer not built. Run 'ingomob transit' first.")
    build = json.loads((s.processed_dir / "transit_build.json").read_text(encoding="utf-8")) \
        if (s.processed_dir / "transit_build.json").exists() else {}
    halts = classify_halts(query_df("SELECT * FROM mart_t_halt ORDER BY halt_id"))
    rd = query_df("SELECT * FROM mart_t_route_dir ORDER BY day_type, line, direction_key")
    if halts.empty or rd.empty:
        raise NotBuiltError("Transit marts are empty - check the GTFS input and Stichtage.")
    kreis = query_df("SELECT * FROM mart_t_kreis ORDER BY kreis")
    pop = _population()
    kreis = kreis.merge(pop[["kreis", "einwohner", "stichtag"]], on="kreis", how="left")
    kreis["name"] = kreis["kreis"].map(VGI_KREISE).fillna(kreis["kreis"])
    kreis["abfahrten_werktag_je_1000_ew"] = (kreis["dep_werktag"] * 1000
                                            / kreis["einwohner"]).round(1)
    below = halts.groupby("kreis")["klasse"].value_counts().unstack(fill_value=0)
    kreis = kreis.merge(below, left_on="kreis", right_index=True, how="left").fillna(
        {c: 0 for c in below.columns})
    kreis["anteil_halte_unter_grenzwert_pct"] = (
        kreis.get("unter Grenzwert", 0) * 100 / kreis["n_halts_served_werktag"]).round(1)

    wk = rd[rd["day_type"] == "werktag"].copy()
    wk["first_dep"] = wk["first_dep_sec"].map(_hhmm)
    wk["last_dep"] = wk["last_dep_sec"].map(_hhmm)
    regular = wk[~wk["is_on_demand"]]
    # rail replacement buses carry train numbers (RE1, RB16 ...): not city bus lines
    sev = regular["line"].astype(str).str.match(r"^(RE|RB|S|IC|ICE)\d")
    city_lines = regular[(regular["ref_kreis"] == CITY_KREIS) & ~regular["is_rail"] & ~sev
                         & (regular["n_dep_nvz"] >= MIN_DEP_FOR_TAKT)]

    gtfs_dir = Path(build.get("gtfs_dir", s.gtfs_dir))
    simulated = s.source == "demo" and gtfs_dir.resolve() == s.gtfs_dir.resolve()
    bev, gemeinden, halt_ags, uncovered = ((None,) * 4 if simulated
                                           else population_block(s, halts))
    if halt_ags is not None:
        halts["ags"] = halt_ags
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
        "n_umland_halts_over_120min": int(halts["umland_ueber_120min"].sum()),
        "n_halts_without_sunday_service": int(((halts["dep_werktag"] > 0)
                                               & (halts["dep_sonntag"] == 0)).sum()),
        "city_lines_meeting_15min": int((city_lines["median_gap_nvz_min"] <= 15).sum()),
        "city_lines_meeting_30min": int((city_lines["median_gap_nvz_min"] <= 30).sum()),
        "city_line_directions": int(len(city_lines)),
        "min_dep_for_takt": MIN_DEP_FOR_TAKT,
        "kreise": json.loads(kreis.to_json(orient="records", force_ascii=False)),
        "bevoelkerung": bev,
        "method_note": (
            "Takt = Median der Abstände zwischen aufeinanderfolgenden Abfahrten einer Linie "
            "in EINER Richtung an ihrer meistbedienten Haltestelle, 06-21 Uhr, am "
            "Normalwerktag-Stichtag. Haltestelle unterversorgt = verfehlt selbst den mildesten "
            "Grenzwert der Leitlinie zur Nahverkehrsplanung in Bayern (1998), der für sie gelten "
            "kann: Stadt Ingolstadt Kursintervall 06-21 Uhr über 40 min; Umland weniger als 3 "
            "Fahrtenpaare (6 Abfahrten) je Werktag. Fernverkehr (DB Fernverkehr, ÖBB, Fernbusse) "
            "ausgeschlossen; Bedarfsverkehr (Rufbus) separat."),
    }
    out_dir = s.processed_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "transit_quality.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
    halts.to_csv(out_dir / "transit_halts.csv", index=False)
    wk.to_csv(out_dir / "transit_lines_werktag.csv", index=False)
    for name, df in (("transit_gemeinden.csv", gemeinden), ("transit_zellen_ohne.csv", uncovered)):
        if df is not None:
            df.to_csv(out_dir / name, index=False)
        elif (out_dir / name).exists():
            (out_dir / name).unlink()
    log.info("transit: %d halts, %d underserved, %d line-directions on the Werktag",
             summary["n_halts"], summary["n_underserved_halts"], len(regular))
    return summary
