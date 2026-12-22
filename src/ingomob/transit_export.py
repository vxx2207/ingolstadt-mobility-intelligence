"""Export the OePNV view (``dashboard/oepnv.json``) and the German report.

Real data and simulation never share a file: a transit layer built from the
synthetic demo GTFS is written to ``oepnv_simuliert.json`` and
``oepnv_bericht_simuliert.md``, so a demo run (CI, GitHub Pages) can never
overwrite the committed results computed from the DELFI feed.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

import pandas as pd

from .config import Settings, load_settings
from .errors import NotBuiltError
from .gtfs_region import VGI_KREISE
from .logging_conf import get_logger
from .transit_quality import CITY_KREIS, MIN_DEP_FOR_TAKT, THRESHOLDS
from .warehouse import query_df, table_exists

log = get_logger(__name__)

ATTRIBUTION = [
    "Fahrplandaten: DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), Export 05.12.2026, "
    "Lizenz CC BY - zugeschnitten auf das VGI-Gebiet",
    "Einwohner: Bayerisches Landesamt für Statistik, Statistischer Bericht A1210C 202500 "
    "(Stand 31.12.2025, Basis Zensus 2022)",
    "Grenzwerte: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, 1998), Anhang C",
    "Einwohner im Gitter: Zensus 2022, Statistische Ämter des Bundes und der Länder, "
    "dl-de/by-2-0; Gemeindegrenzen VG250 (Stand 15.05.2022), © BKG",
    "Kartenhintergrund: © OpenStreetMap-Mitwirkende (ODbL), Kacheln von tile.openstreetmap.org",
]


def _hhmm(sec) -> str | None:
    if sec is None or pd.isna(sec):
        return None
    sec = int(sec)
    return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"


def _records(df: pd.DataFrame) -> list[dict]:
    return json.loads(df.to_json(orient="records", force_ascii=False, date_format="iso"))


DAYS = ("werktag", "samstag", "sonntag")
HOURS = 30          # service-day hours 0..29 (after midnight counts beyond 23)


def _lines(rd: pd.DataFrame) -> pd.DataFrame:
    """One record per line and direction, with metrics for every Stichtag."""
    rd = rd.copy()
    for col in ("first_dep_sec", "last_dep_sec"):
        rd[col.replace("_sec", "")] = rd[col].map(_hhmm)
    few = rd["n_dep_nvz"] < MIN_DEP_FOR_TAKT
    rd.loc[few, ["median_gap_nvz_min", "max_gap_nvz_min"]] = None
    rd["takt_hinweis"] = few.map({True: "Einzelfahrten", False: ""})
    key = ["route_id", "direction_key"]
    # descriptive attributes: Werktag first, else the first day the line runs
    order = {d: i for i, d in enumerate(DAYS)}
    base = (rd.assign(_o=rd["day_type"].map(order)).sort_values("_o")
            .drop_duplicates(key)[key + ["line", "agency_name", "is_rail", "headsign",
                                         "ref_halt_name", "ref_kreis"]])
    base["id"] = base["route_id"] + "|" + base["direction_key"].astype(str)
    base["kreis_name"] = base["ref_kreis"].map(VGI_KREISE)
    base["verkehrsmittel"] = base["is_rail"].map({True: "Bahn", False: "Bus"})
    tage = {}
    for r in rd.itertuples():
        tage.setdefault((r.route_id, r.direction_key), {})[r.day_type] = {
            "fahrten": int(r.n_trips), "nvz": int(r.n_dep_nvz),
            "takt": None if pd.isna(r.median_gap_nvz_min) else float(r.median_gap_nvz_min),
            "luecke": None if pd.isna(r.max_gap_nvz_min) else float(r.max_gap_nvz_min),
            "erste": r.first_dep, "letzte": r.last_dep, "hinweis": r.takt_hinweis}
    base["tage"] = [tage.get((r.route_id, r.direction_key), {}) for r in base.itertuples()]
    # flat Werktag columns, used by the Markdown report
    wk = rd[rd["day_type"] == "werktag"][key + ["n_trips", "n_dep_nvz", "median_gap_nvz_min",
                                                "max_gap_nvz_min", "takt_hinweis",
                                                "first_dep", "last_dep"]]
    base = base.merge(wk, on=key, how="left")
    for d in DAYS:
        base[f"fahrten_{d}"] = [t.get(d, {}).get("fahrten") for t in base["tage"]]
    return base.drop(columns=["is_rail"]).sort_values("id").reset_index(drop=True)


def _profiles(lines: pd.DataFrame) -> dict:
    if not table_exists("mart_t_route_dir_hour"):
        return {}
    h = query_df("SELECT * FROM mart_t_route_dir_hour")
    out: dict = {}
    for (route, direction, day), g in h.groupby(["route_id", "direction_key", "day_type"]):
        arr = [0] * HOURS
        for r in g.itertuples():
            if 0 <= r.hour < HOURS:
                arr[r.hour] = int(r.n_dep)
        out.setdefault(f"{route}|{direction}", {})[day] = arr
    return out


def _hourly_by_kreis() -> dict:
    """Departures per hour (0..29) per Kreis and day type, all halts, no on-demand."""
    if not table_exists("mart_t_kreis_hour"):
        return {}
    h = query_df("SELECT * FROM mart_t_kreis_hour ORDER BY kreis, day_type, hour")
    out: dict = {}
    for (kreis, day), g in h.groupby(["kreis", "day_type"]):
        arr = [0] * HOURS
        for r in g.itertuples():
            if 0 <= r.hour < HOURS:
                arr[r.hour] = int(r.n_dep)
        out.setdefault(str(kreis), {})[day] = arr
    return out


def build_payload(s: Settings) -> dict:
    if not table_exists("mart_t_halt"):
        raise NotBuiltError("Transit layer not built. Run 'ingomob transit' first.")
    tq = json.loads((s.processed_dir / "transit_quality.json").read_text(encoding="utf-8"))
    halts = pd.read_csv(s.processed_dir / "transit_halts.csv", dtype={"kreis": str, "ags": str})
    rd = query_df("SELECT * FROM mart_t_route_dir WHERE NOT is_on_demand "
                  "ORDER BY day_type, line, direction_key")
    lines = _lines(rd)
    coverage = query_df("SELECT CAST(service_date AS VARCHAR) AS datum, dow, n_trips, n_routes "
                        "FROM t_feed_coverage ORDER BY service_date") \
        if table_exists("t_feed_coverage") else pd.DataFrame()
    manifest_path = Path(json.loads((s.processed_dir / "transit_build.json")
                                    .read_text(encoding="utf-8"))["gtfs_dir"]) / "region_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    city = halts[halts["kreis"] == CITY_KREIS]
    kpis = {
        "n_halts": tq["n_halts"],
        "n_lines_werktag": tq["n_lines_werktag"],
        "dep_werktag": int(halts["dep_werktag"].sum()),
        "dep_samstag": int(halts["dep_samstag"].sum()),
        "dep_sonntag": int(halts["dep_sonntag"].sum()),
        "n_underserved_halts": tq["n_underserved_halts"],
        "pct_underserved_halts": round(tq["n_underserved_halts"] * 100 / tq["n_halts"], 1),
        "n_halts_without_sunday_service": tq["n_halts_without_sunday_service"],
        "city_line_directions": tq["city_line_directions"],
        "city_lines_meeting_15min": tq["city_lines_meeting_15min"],
        "city_lines_meeting_30min": tq["city_lines_meeting_30min"],
        "city_underserved_halts": int((city["klasse"] != "erfüllt").sum()),
        "city_halts": int(len(city)),
    }
    bev = tq.get("bevoelkerung")
    kreise = tq["kreise"]
    gemeinden, zellen = [], []
    if bev:
        kpis.update({
            "einwohner_zensus": bev["einwohner_zensus"],
            "anteil_ausreichend_pct_nvp": bev["anteil_ausreichend_pct_nvp"],
            "ohne_ausreichende_haltestelle_nvp": bev["ohne_ausreichende_haltestelle_nvp"],
            "anteil_ausreichend_pct_mild": bev["anteil_ausreichend_pct_mild"],
            "ohne_ausreichende_haltestelle_mild": bev["ohne_ausreichende_haltestelle_mild"],
            "gemeinden": bev["gemeinden"],
            "gemeinden_unter_80pct_erschlossen_nvp": bev["gemeinden_unter_80pct_erschlossen_nvp"],
        })
        by_kreis = {r["kreis"]: r for r in bev["kreise"]}
        kreise = [{**k, **{f"bev_{c}": v for c, v in by_kreis.get(k["kreis"], {}).items()
                          if c != "kreis"}} for k in kreise]
        gpath = s.processed_dir / "transit_gemeinden.csv"
        if gpath.exists():
            g = pd.read_csv(gpath, dtype={"kreis": str, "ags": str})
            g["kreis_name"] = g["kreis"].map(VGI_KREISE)
            gemeinden = _records(g.sort_values("anteil_ausreichend_pct_nvp"))
        zpath = s.processed_dir / "transit_zellen_ohne.csv"
        if zpath.exists():
            z = pd.read_csv(zpath, dtype={"kreis": str, "ags": str})
            zellen = [[round(r.lat, 5), round(r.lon, 5), int(r.einwohner), r.ags]
                      for r in z.itertuples()]
    cols = ["halt_id", "halt_name", "lat", "lon", "kreis", "dep_werktag", "dep_samstag",
            "dep_sonntag", "dep_bedarf_werktag", "routes_werktag", "has_rail",
            "kursintervall_nvz_min", "klasse", "klasse_key"]
    halts_out = halts[cols + (["ags"] if "ags" in halts else [])].copy()
    halts_out["kreis_name"] = halts_out["kreis"].map(VGI_KREISE)
    # line directions serving each halt on any Stichtag (for the line filter on the map)
    served = query_df("SELECT halt_id, list(DISTINCT route_id || '|' || direction_key) AS l "
                      "FROM t_day_departures GROUP BY halt_id")
    by_halt = dict(zip(served["halt_id"], served["l"], strict=True))
    halts_out["linien"] = [sorted(by_halt.get(h, [])) for h in halts_out["halt_id"]]
    abgleich_csv = s.sql_dir.parent / "data" / "reference" / "abgleich_fahrplaene.csv"
    abgleich = _records(pd.read_csv(abgleich_csv)) if abgleich_csv.exists() else []
    return {
        "meta": {
            "titel": "Ingobility: ÖPNV im VGI-Gebiet",
            "simuliert": tq["simulated"],
            "datenbasis": tq["data_basis"],
            "wertart": tq["value_type"],
            "stichtage": tq["stichtage"],
            "feed_gueltigkeit": tq["feed_window"],
            "betriebszeitraum": tq["service_period"],
            "gebiet": {k: VGI_KREISE.get(k, k) for k in tq.get("region_kreise") or []},
            "extraktion": {k: manifest.get(k) for k in ("source_archive", "stops", "trips",
                                                         "routes", "stop_times")},
            "erzeugt": dt.datetime.now().isoformat(timespec="seconds"),
            "schwellen": THRESHOLDS,
            "min_abfahrten_takt": MIN_DEP_FOR_TAKT,
            "methode": tq["method_note"],
            "quellen": ATTRIBUTION,
        },
        "kpis": kpis,
        "kreise": kreise,
        "einwohner": {k: v for k, v in (bev or {}).items() if k != "kreise"} or None,
        "gemeinden": gemeinden,
        "zellen_ohne": zellen,
        "linien": _records(lines),
        "profile": _profiles(lines),
        "stunden": _hourly_by_kreis(),
        "haltestellen": _records(halts_out),
        "datenlage": _records(coverage),
        "abgleich": abgleich,
    }


def write_report(payload: dict, path: Path) -> None:
    m, k = payload["meta"], payload["kpis"]
    st = {x["day_type"]: x for x in m["stichtage"]}

    def sd(day_type):
        return str(st[day_type]["service_date"])[:10] if day_type in st else "– (kein Verkehrstag im Feed)"
    kreise = pd.DataFrame(payload["kreise"])
    lines = pd.DataFrame(payload["linien"])
    city = lines[(lines["ref_kreis"] == CITY_KREIS) & (lines["verkehrsmittel"] == "Bus")
                 & ~lines["line"].astype(str).str.match(r"^(RE|RB|S|IC|ICE)\d")
                 & lines["median_gap_nvz_min"].notna()]

    def de(v, nd=0):
        """German number format: 1.234 / 12,5."""
        if v is None or pd.isna(v):
            return ""
        txt = f"{float(v):,.{nd}f}"
        return txt.replace(",", "X").replace(".", ",").replace("X", ".")
    banner = ("> **SIMULIERT** - erzeugt aus dem synthetischen Demo-Fahrplan. Keine Aussage über "
              "den VGI.\n\n" if m["simuliert"] else "")

    def tbl(df, cols, heads):
        out = ["| " + " | ".join(heads) + " |", "|" + "---|" * len(heads)]
        for r in df[cols].itertuples(index=False):
            cells = [de(v, 0 if float(v).is_integer() else 1) if isinstance(v, (int, float))
                     and not isinstance(v, bool) and not pd.isna(v) else
                     ("" if v is None or (isinstance(v, float) and pd.isna(v)) else str(v))
                     for v in r]
            out.append("| " + " | ".join(cells) + " |")
        return "\n".join(out)

    bev, gem = payload.get("einwohner"), pd.DataFrame(payload.get("gemeinden") or [])
    if bev:
        bk = kreise.copy()
        bev_section = f"""## Einwohner in Gehweite einer ausreichend bedienten Haltestelle

Grundlage: {bev['quelle']}; Stichtag {bev['stichtag']} (**Messwert**). Jede bewohnte
100-m-Zelle zählt mit ihrem Mittelpunkt. „Ausreichend bedient" = Haltestelle erfüllt den
Grenzwert oben; „erschlossen" = irgendeine Haltestelle mit Werktagsverkehr. Luftlinie.
Die Anteile sind **Modellwerte** (Einwohner gezählt, Bewertung nach festen Regeln) und beziehen
sich auf den **Werktag**: Die Leitlinie nennt Grenzwerte nur für Werktage.

**Erschließung je Verkehrstag** (eigene Kennzahl: Haltestelle mit mindestens einer Abfahrt am
Stichtag im NVP-Radius; Untergrenze, keine Bewertung der Bedienqualität): Werktag
{de(bev.get('anteil_bedient_pct_werktag'), 1)} %, Samstag {de(bev.get('anteil_bedient_pct_samstag'), 1)} %,
Sonntag {de(bev.get('anteil_bedient_pct_sonntag'), 1)} %.

| Radien | Stadt Bus / Bahn | Umland Bus / Bahn | Einwohner mit ausreichend bedienter Haltestelle | ohne |
|---|---|---|---|---|
| wie NVP Ingolstadt 2017 (Hauptmaß) | {bev['radien']['nvp']['stadt_bus']} / {bev['radien']['nvp']['stadt_bahn']} m | {bev['radien']['nvp']['umland_bus']} / {bev['radien']['nvp']['umland_bahn']} m | {de(bev['anteil_ausreichend_pct_nvp'], 1)} % | {de(bev['ohne_ausreichende_haltestelle_nvp'])} |
| mildeste Leitlinien-Grenzwerte (Untergrenze) | {bev['radien']['mild']['stadt_bus']} / {bev['radien']['mild']['stadt_bahn']} m | {bev['radien']['mild']['umland_bus']} / {bev['radien']['mild']['umland_bahn']} m | {de(bev['anteil_ausreichend_pct_mild'], 1)} % | {de(bev['ohne_ausreichende_haltestelle_mild'])} |

Quellen der Radien: {bev['radien_quelle']['nvp']}; {bev['radien_quelle']['mild']}.

{tbl(bk, ["name", "bev_einwohner_zensus", "bev_anteil_erschlossen_pct_nvp", "bev_anteil_ausreichend_pct_nvp",
          "bev_ohne_ausreichende_haltestelle_nvp", "bev_anteil_ausreichend_pct_mild",
          "bev_anteil_bedient_pct_samstag", "bev_anteil_bedient_pct_sonntag"],
     ["Gebiet", "Einwohner (Zensus 2022)", "erschlossen (NVP-Radien, %)", "ausreichend bedient (NVP-Radien, %)",
      "ohne ausreichend bediente Haltestelle", "ausreichend bedient (milde Radien, %)",
      "erschlossen Samstag (%)", "erschlossen Sonntag (%)"])}

**Räumliche Erschließung je Gemeinde** (Leitlinie, Anhang C, Tab. 1: mindestens 80 % der
Einwohner im Einzugsbereich): {bev['gemeinden_unter_80pct_erschlossen_nvp']} von {bev['gemeinden']}
Gemeinden liegen mit den NVP-Radien darunter, {bev['gemeinden_unter_80pct_erschlossen_mild']} mit den
mildesten Radien. Die 15 Gemeinden mit dem geringsten Anteil ausreichend bedienter Einwohner:

{tbl(gem.head(15), ["gemeinde", "kreis_name", "einwohner_zensus", "anteil_erschlossen_pct_nvp",
                     "anteil_ausreichend_pct_nvp", "anteil_ausreichend_pct_mild"],
     ["Gemeinde", "Kreis", "Einwohner", "erschlossen (NVP, %)", "ausreichend (NVP, %)",
      "ausreichend (mild, %)"])}

Alle {bev['gemeinden']} Gemeinden: `dashboard/oepnv.json` (Schlüssel `gemeinden`).
"""
        bev_limit = ("Einwohner aus dem Zensus 2022 (15.05.2022), Fahrplan Dezember 2026: dreieinhalb "
                     "Jahre Abstand. Haltestellen außerhalb des VGI-Gebiets (z. B. MVV) zählen nicht "
                     "mit, Randgemeinden können dadurch schlechter erscheinen. Luftlinie statt Fußweg.")
    else:
        bev_section = ""
        bev_limit = ("Der Einwohnerbezug ist auf Kreisebene. Für Einwohner in Gehweite einer "
                     "Haltestelle: `ingomob einwohner` mit dem Zensus-2022-Gitter ausführen.")
    fw = m.get("feed_gueltigkeit") or m.get("betriebszeitraum")
    gueltig = f"{fw[0]} bis {fw[1]}" if fw else "unbekannt (keine feed_info.txt)"
    kreise["anteil"] = kreise["anteil_halte_unter_grenzwert_pct"].map(lambda v: f"{de(v, 1)} %")
    md = f"""# ÖPNV im VGI-Gebiet: Fahrplanangebot an drei Stichtagen

{banner}*Automatisch erzeugt von `ingomob transit` am {m['erzeugt'][:10]}. Alle Zahlen in diesem
Bericht sind **Planwerte** (Soll-Fahrplan aus GTFS), keine Messwerte: Sie sagen nichts über
Fahrgastzahlen, Auslastung oder Pünktlichkeit.*

- **Datenbasis:** {m['datenbasis']}; Feed gültig {gueltig}.
- **Gebiet:** {", ".join(m['gebiet'].values())}.
- **Stichtage:** Normalwerktag {sd('werktag')}, Samstag {sd('samstag')}, Sonntag {sd('sonntag')}
  (aus dem Feed abgeleitet, Regel unten).

## Kennzahlen

| Kennzahl | Wert |
|---|---|
| Haltestellen im Gebiet | {de(k['n_halts'])} |
| Linien mit Fahrten am Werktag | {de(k['n_lines_werktag'])} |
| Abfahrten am Werktag (alle Haltestellen) | {de(k['dep_werktag'])} |
| Haltestellen unter dem Leitlinien-Grenzwert | {de(k['n_underserved_halts'])} ({de(k['pct_underserved_halts'], 1)} %) |
| davon in Ingolstadt | {de(k['city_underserved_halts'])} von {de(k['city_halts'])} |
| Haltestellen mit Werktags-, aber ohne Sonntagsangebot | {de(k['n_halts_without_sunday_service'])} |
| Buslinien-Richtungen in Ingolstadt mit 15-Minuten-Takt¹ | {k['city_lines_meeting_15min']} von {k['city_line_directions']} |
| Buslinien-Richtungen in Ingolstadt mit höchstens 30-Minuten-Takt¹ | {k['city_lines_meeting_30min']} von {k['city_line_directions']} |

¹ Median der Abstände 06-21 Uhr an der meistbedienten Haltestelle der Richtung; nur Richtungen
mit mindestens {MIN_DEP_FOR_TAKT} Abfahrten in diesem Zeitraum (sonst „Einzelfahrten", kein Takt).

## Angebot je Kreis, mit Einwohnerbezug

{tbl(kreise, ["name", "einwohner", "dep_werktag", "abfahrten_werktag_je_1000_ew", "dep_samstag",
              "dep_sonntag", "n_halts_served_werktag", "anteil"],
     ["Gebiet", "Einwohner 31.12.2025", "Abfahrten Werktag", "je 1.000 EW", "Abfahrten Sa",
      "Abfahrten So", "bediente Haltestellen", "unter Grenzwert"])}

Einwohner: Messwert (amtliche Fortschreibung). Abfahrten: Planwert. Eine Fahrt zählt an jeder
Haltestelle, an der sie abfährt; Abfahrten je 1.000 Einwohner messen also Angebotsdichte, nicht
Erreichbarkeit. Listet der Fahrplan eine Fahrt unter mehreren Linien-IDs, zählt jede Auflistung
(siehe `docs/limitations.md`, Punkt 9).

## Takt der Buslinien mit Referenzhaltestelle in Ingolstadt (Normalwerktag, 06-21 Uhr, je Richtung)

{tbl(city.sort_values(["median_gap_nvz_min", "line"]),
     ["line", "headsign", "ref_halt_name", "n_trips", "median_gap_nvz_min", "max_gap_nvz_min",
      "first_dep", "last_dep"],
     ["Linie", "Richtung", "gemessen an", "Fahrten", "Takt (Median, min)", "größte Lücke (min)",
      "erste", "letzte"])}

{bev_section}
## Definition „unterversorgt"

{m['methode']}

Schwellen und Quellen:

- Stadt: {m['schwellen']['stadt_grenzwert_quelle']}.
- Umland: {m['schwellen']['umland_quelle']}.
- Zusatzinfo Umland: {m['schwellen']['umland_verdichtet_quelle']}.
- Normalverkehrszeit: {m['schwellen']['nvz']}.

## Wie die Stichtage gewählt wurden

{chr(10).join(f"- **{x['day_type']}** {str(x['service_date'])[:10]}: {x['rule']}" for x in m['stichtage'])}

## Grenzen

- Soll-Fahrplan, keine Ist-Daten: Ausfälle, Verspätungen und Fahrgastzahlen fehlen.
- Der DELFI-Export vom 05.12.2026 enthält ab 13.12.2026 für mehrere Lieferanten keine Fahrten
  mehr (z. B. Landkreis Neuburg-Schrobenhausen: 0 Fahrten im Januar). Deshalb liegen alle
  Stichtage vor dem 12.12.2026.
- Haltestellen sind nicht den Raumkategorien der Leitlinie (Kernbereich, Nutzungsdichte,
  verdichteter/ländlicher Raum) zugeordnet; verwendet wird jeweils der mildeste Grenzwert.
- {bev_limit}
- Rufbusse/Flexi-Verkehre sind nur teilweise im Feed und werden getrennt gezählt.

Quellen: {"; ".join(m['quellen'])}. Vollständige Liste: [`docs/quellen.md`](../docs/quellen.md).
"""
    path.write_text(md, encoding="utf-8")


def _write_downloads(payload: dict, folder: Path) -> list[str]:
    """CSV downloads for the page (real data only)."""
    folder.mkdir(parents=True, exist_ok=True)
    files = {
        "haltestellen.csv": pd.DataFrame(payload["haltestellen"]).drop(
            columns=["klasse_key", "linien"], errors="ignore"),
        "linien.csv": pd.DataFrame(payload["linien"]).drop(columns=["tage"], errors="ignore"),
        "kreise.csv": pd.DataFrame(payload["kreise"]),
    }
    if payload["gemeinden"]:
        files["gemeinden.csv"] = pd.DataFrame(payload["gemeinden"])
    for name, df in files.items():
        df.to_csv(folder / name, index=False, encoding="utf-8-sig", sep=";", decimal=",")
    return sorted(files)


def export(settings: Settings | None = None) -> dict:
    s = settings or load_settings()
    payload = build_payload(s)
    simulated = payload["meta"]["simuliert"]
    suffix = "_simuliert" if simulated else ""
    s.dashboard_dir.mkdir(parents=True, exist_ok=True)
    s.reports_dir.mkdir(parents=True, exist_ok=True)
    if not simulated:
        payload["meta"]["downloads"] = _write_downloads(payload, s.dashboard_dir / "daten")
        gj = s.data_dir / "external" / "gemeinden_vgi.geojson"
        if payload["gemeinden"] and gj.exists():
            (s.dashboard_dir / "gemeinden.geojson").write_bytes(gj.read_bytes())
            payload["meta"]["gemeindegrenzen"] = "gemeinden.geojson"
    if not simulated:
        from .sim_export import write_sim_package
        sim = write_sim_package(s, payload)
        if sim is not None:
            payload["meta"]["simulator"] = f"sim/{sim.name}"
    out = s.dashboard_dir / f"oepnv{suffix}.json"
    out.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    report = s.reports_dir / f"oepnv_bericht{suffix}.md"
    write_report(payload, report)
    log.info("transit view: %s (%s bytes), %s", out.name, f"{out.stat().st_size:,}", report.name)
    return {"json": str(out), "report": str(report), "simulated": simulated}
