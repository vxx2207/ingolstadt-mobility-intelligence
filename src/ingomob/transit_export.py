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
    "Kartenhintergrund: OpenStreetMap-Mitwirkende (ODbL)",
]


def _hhmm(sec) -> str | None:
    if sec is None or pd.isna(sec):
        return None
    sec = int(sec)
    return f"{sec // 3600:02d}:{(sec % 3600) // 60:02d}"


def _records(df: pd.DataFrame) -> list[dict]:
    return json.loads(df.to_json(orient="records", force_ascii=False, date_format="iso"))


def build_payload(s: Settings) -> dict:
    if not table_exists("mart_t_halt"):
        raise NotBuiltError("Transit layer not built. Run 'ingomob transit' first.")
    tq = json.loads((s.processed_dir / "transit_quality.json").read_text(encoding="utf-8"))
    halts = pd.read_csv(s.processed_dir / "transit_halts.csv", dtype={"kreis": str})
    rd = query_df("SELECT * FROM mart_t_route_dir WHERE NOT is_on_demand "
                  "ORDER BY day_type, line, direction_key")
    for col in ("first_dep_sec", "last_dep_sec"):
        rd[col.replace("_sec", "")] = rd[col].map(_hhmm)
    wk = rd[rd["day_type"] == "werktag"].copy()
    few = wk["n_dep_nvz"] < MIN_DEP_FOR_TAKT
    wk.loc[few, ["median_gap_nvz_min", "max_gap_nvz_min"]] = None
    wk["takt_hinweis"] = few.map({True: "Einzelfahrten", False: ""})
    trips = (rd.pivot_table(index=["route_id", "direction_key"], columns="day_type",
                            values="n_trips", aggfunc="sum").reset_index()
             .rename(columns={"werktag": "fahrten_werktag", "samstag": "fahrten_samstag",
                              "sonntag": "fahrten_sonntag"}))
    for col in ("fahrten_werktag", "fahrten_samstag", "fahrten_sonntag"):
        if col not in trips:
            trips[col] = None   # day type without service in the feed
    wk = wk.merge(trips, on=["route_id", "direction_key"], how="left")
    wk["kreis_name"] = wk["ref_kreis"].map(VGI_KREISE)
    wk["verkehrsmittel"] = wk["is_rail"].map({True: "Bahn", False: "Bus"})
    lines = wk[["line", "agency_name", "verkehrsmittel", "direction_key", "headsign",
                "ref_halt_name", "ref_kreis", "kreis_name", "n_trips", "n_dep_nvz",
                "median_gap_nvz_min", "max_gap_nvz_min", "takt_hinweis", "first_dep", "last_dep",
                "fahrten_werktag", "fahrten_samstag", "fahrten_sonntag"]]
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
    gemeinden = []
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
    halts_out = halts[["halt_id", "halt_name", "lat", "lon", "kreis", "dep_werktag",
                       "dep_samstag", "dep_sonntag", "dep_bedarf_werktag", "routes_werktag",
                       "has_rail", "kursintervall_nvz_min", "klasse"]].copy()
    halts_out["kreis_name"] = halts_out["kreis"].map(VGI_KREISE)
    return {
        "meta": {
            "titel": "ÖPNV im VGI-Gebiet - Fahrplanangebot",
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
            "methode": tq["method_note"],
            "quellen": ATTRIBUTION,
        },
        "kpis": kpis,
        "kreise": kreise,
        "einwohner": {k: v for k, v in (bev or {}).items() if k != "kreise"} or None,
        "gemeinden": gemeinden,
        "linien": _records(lines),
        "haltestellen": _records(halts_out),
        "datenlage": _records(coverage),
    }


def write_report(payload: dict, path: Path) -> None:
    m, k = payload["meta"], payload["kpis"]
    st = {x["day_type"]: x for x in m["stichtage"]}

    def sd(day_type):
        return str(st[day_type]["service_date"])[:10] if day_type in st else "– (kein Verkehrstag im Feed)"
    kreise = pd.DataFrame(payload["kreise"])
    lines = pd.DataFrame(payload["linien"])
    city = lines[(lines["ref_kreis"] == CITY_KREIS) & (lines["verkehrsmittel"] == "Bus")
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

| Radien | Stadt Bus / Bahn | Umland Bus / Bahn | Einwohner mit ausreichend bedienter Haltestelle | ohne |
|---|---|---|---|---|
| wie NVP Ingolstadt 2017 (Hauptmaß) | {bev['radien']['nvp']['stadt_bus']} / {bev['radien']['nvp']['stadt_bahn']} m | {bev['radien']['nvp']['umland_bus']} / {bev['radien']['nvp']['umland_bahn']} m | {de(bev['anteil_ausreichend_pct_nvp'], 1)} % | {de(bev['ohne_ausreichende_haltestelle_nvp'])} |
| mildeste Leitlinien-Grenzwerte (Untergrenze) | {bev['radien']['mild']['stadt_bus']} / {bev['radien']['mild']['stadt_bahn']} m | {bev['radien']['mild']['umland_bus']} / {bev['radien']['mild']['umland_bahn']} m | {de(bev['anteil_ausreichend_pct_mild'], 1)} % | {de(bev['ohne_ausreichende_haltestelle_mild'])} |

Quellen der Radien: {bev['radien_quelle']['nvp']}; {bev['radien_quelle']['mild']}.

{tbl(bk, ["name", "bev_einwohner_zensus", "bev_anteil_erschlossen_pct_nvp", "bev_anteil_ausreichend_pct_nvp",
          "bev_ohne_ausreichende_haltestelle_nvp", "bev_anteil_ausreichend_pct_mild"],
     ["Gebiet", "Einwohner (Zensus 2022)", "erschlossen (NVP-Radien, %)", "ausreichend bedient (NVP-Radien, %)",
      "ohne ausreichend bediente Haltestelle", "ausreichend bedient (milde Radien, %)"])}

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
Erreichbarkeit.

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


def export(settings: Settings | None = None) -> dict:
    s = settings or load_settings()
    payload = build_payload(s)
    suffix = "_simuliert" if payload["meta"]["simuliert"] else ""
    s.dashboard_dir.mkdir(parents=True, exist_ok=True)
    s.reports_dir.mkdir(parents=True, exist_ok=True)
    out = s.dashboard_dir / f"oepnv{suffix}.json"
    out.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    report = s.reports_dir / f"oepnv_bericht{suffix}.md"
    write_report(payload, report)
    log.info("transit view: %s (%s bytes), %s", out.name, f"{out.stat().st_size:,}", report.name)
    return {"json": str(out), "report": str(report), "simulated": payload["meta"]["simuliert"]}
