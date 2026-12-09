# Ingobility · Mobility Intelligence & Decision Support

[![CI](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml)

**[Anwendung öffnen](https://vxx2207.github.io/ingolstadt-mobility-intelligence/)** · [Bericht](reports/oepnv_bericht.md) · [Erkenntnisse](docs/erkenntnisse.md) · [Quellen](docs/quellen.md) · [Grenzen](docs/limitations.md)

[![Ingobility: Executive Dashboard](docs/img/ingobility_executive.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/)

Ingobility ist ein Prototyp für Verkehrscontrolling und Angebotsplanung im öffentlichen
Personennahverkehr. Die Anwendung bewertet das geplante ÖPNV-Angebot im Gebiet des
Verkehrsverbunds Großraum Ingolstadt (VGI): Stadt Ingolstadt und die Landkreise Eichstätt,
Neuburg-Schrobenhausen und Pfaffenhofen a.d.Ilm. Grundlage sind die bundesweiten
Sollfahrplandaten (DELFI-GTFS), der Zensus 2022 und die Grenzwerte der Leitlinie zur
Nahverkehrsplanung in Bayern. Jede Kennzahl ist als Soll-, Mess- oder abgeleiteter Wert
gekennzeichnet; Simulationen sind getrennt und markiert.

> Unabhängiges Analyseprojekt von Velat Isik. Kein Produkt und keine Veröffentlichung des VGI.

## Funktionsumfang

| Bereich | Module | Status |
|---|---|---|
| Übersicht | Executive Dashboard mit KPI-Leiste, Karte, Angebot nach Verkehrstag, Gemeinderanking, Erkenntnissen und Prüfempfehlungen | umgesetzt |
| Verkehrsanalyse | Netzabdeckung, Liniencontrolling, Haltestellenanalyse, Gemeindevergleich, Verkehrsangebot | umgesetzt |
| Strategische Planung | Versorgungslücken | umgesetzt |
| Datenmanagement | Data Quality Center, Datenpipeline | umgesetzt |
| Projekt & System | Methodik, Datenquellen, Systemarchitektur | umgesetzt |
| Folgephasen | Szenario-Simulator (2), Echtzeit-Monitoring (3), Stammdatenmanagement (4), Fahrplanänderungsmonitor (5), Erreichbarkeitsanalyse (6), Wirtschaftlichkeit und Einnahmeaufteilung (7) | vorbereitet, als „Geplant“ gekennzeichnet |

Bedienung: globale Filter für Verkehrstag und Landkreis, Querverknüpfung von Karte und Tabellen,
sortier- und durchsuchbare Tabellen mit CSV-Export, Vollbild für Karten und Diagramme,
verlinkbare Ansichten (Zustand in der URL), Deutsch und Englisch, Desktop bis Smartphone.

## Zentrale Ergebnisse

| Kennzahl | Wert | Datenart |
|---|---|---|
| ÖPNV-Versorgungsquote (Einwohner mit ausreichend bedienter Haltestelle in Gehweite) | 86,6 % von 493.986 | Messwert + abgeleitet |
| Einwohner ohne ausreichende Versorgung | 66.426 (mit maximalen Radien der Leitlinie: 22.108) | Messwert + abgeleitet |
| Sonntagsangebot in % des Werktags | Ingolstadt 33 %, Landkreise 3–17 % | Soll |
| Buslinien-Richtungen in Ingolstadt im 15-Minuten-Takt | 6 von 52 | Soll |
| Gemeinden unter 80 % Erschließung | 10 von 68 | Messwert + abgeleitet |

Datenqualität: 110 automatisierte Tests (CI auf Linux, Windows, macOS), Datenprüfungen mit Regel
und Ergebnis im Data Quality Center, Stichprobe gegen VGI-Fahrpläne, eine Lücke im bundesweiten
Fahrplanexport erkannt und bei der Stichtagswahl umgangen.

## Architektur

Python (PyArrow, pandas, Shapely, pyproj) und DuckDB/SQL berechnen alle Kennzahlen reproduzierbar
und exportieren sie als JSON und CSV. Die Oberfläche ist eine statische Anwendung aus ES-Modulen
ohne Build-Schritt und ohne Backend (GitHub Pages): Application Shell, Modulregistry
(`dashboard/assets/modules.json`), Komponenten für Tabelle, Karte und Diagramme, eine Datei je
Ansicht, Texte in `dashboard/assets/i18n/`. Details in der Anwendung unter *Systemarchitektur*.

| | |
|---|---|
| ![Liniencontrolling](docs/img/ingobility_liniencontrolling.png) | ![Gemeindevergleich](docs/img/ingobility_gemeinden.png) |
| ![Versorgungslücken](docs/img/ingobility_versorgungsluecken.png) | ![Data Quality Center](docs/img/ingobility_datenqualitaet.png) |

## Schnellstart

```bash
git clone https://github.com/vxx2207/ingolstadt-mobility-intelligence
cd ingolstadt-mobility-intelligence
pip install -r requirements-dev.txt -c constraints.txt
pip install -e . -c constraints.txt

# DELFI-GTFS (Deutschland) von opendata-oepnv.de laden und nach data/external/ legen, dann:
python -m ingomob.cli gtfs-extract --zip data/external/<datei>_gtfs.zip   # -> data/external/gtfs_vgi
# optional, Einwohner in Gehweite: Zensus-2022-Gitter und Grenzen von Destatis nach data/external/
python -m ingomob.cli einwohner --zensus <Zensus2022_Bevoelkerungszahl.zip> --grenzen <Shapefile_Zensus2022.zip>
python -m ingomob.cli transit --gtfs data/external/gtfs_vgi               # Kennzahlen, Ansicht, Bericht
python -m ingomob.cli serve                                               # http://localhost:8000
```

`gtfs-extract` liest die 4,4 GB große `stop_times.txt` direkt aus der ZIP (rund 1 Minute).
`transit` braucht nur GTFS, keine Verkehrs-, Wetter- oder Ladedaten. Stichtage werden aus dem Feed
abgeleitet; mit `--werktag/--samstag/--sonntag JJJJ-MM-TT` lassen sie sich setzen.

## Was gerechnet wird

1. **Zuschnitt:** Haltestellen über den Kreisschlüssel in der DHID (`de:09161:…` = Ingolstadt).
   Fahrten, die das Gebiet verlassen, bleiben vollständig, damit der echte Endhalt bekannt ist.
2. **Verkehrstage:** `calendar.txt` und `calendar_dates.txt` (DELFI setzt alle Wochentage auf 0).
   Zeiten über 24:00 werden als Sekunden seit Betriebstagbeginn gerechnet.
3. **Stichtage:** nur Tage, an denen der Feed vollständig ist (mindestens 95 % der aktiven Linien),
   darin der häufigste Fahrplan. Ergebnis: Di 01.12.2026, Sa 28.11.2026, So 22.11.2026.
4. **Takt:** je Linie *und* Richtung an der meistbedienten Haltestelle, 06–21 Uhr.
5. **Unterversorgt:** Haltestelle verfehlt den mildesten anwendbaren Grenzwert der Leitlinie
   (Stadt: Kursintervall über 40 min; Umland: weniger als 3 Fahrtenpaare je Werktag).
6. **Einwohner in Gehweite:** Zensus-2022-Gitter (100 m) gegen ausreichend bediente Haltestellen,
   Radien wie im NVP 2017 (Stadt 300 m, Umland 500 m, Bahn 600/800 m) und als Untergrenze die
   mildesten Leitlinien-Radien; je Kreis und Gemeinde, inklusive 80-%-Regel der Leitlinie.

SQL: `sql/transit/`, Code: `src/ingomob/gtfs_region.py`, `transit_build.py`, `transit_quality.py`,
`transit_export.py`, `population.py`, Tests: `tests/test_transit.py`, `tests/test_population.py`.

## Simulation (getrennt und markiert)

Der ursprüngliche Projektteil (Verkehrsprognose auf Zählschleifen-Daten, Ladestandort-Heuristik)
läuft weiter auf **synthetischen** Daten, weil die Stadt keine offenen Zählschleifendaten
veröffentlicht. Er ist unter [`methodik.html`](dashboard/methodik.html) und im
[Methodenbericht](reports/strategy_report.md) als **SIMULIERT** gekennzeichnet und enthält keine
ÖPNV-Zahlen mehr. `python -m ingomob.cli run-all` baut ihn offline nach; ein Demo-Lauf schreibt
ÖPNV-Ergebnisse nur nach `oepnv_simuliert.json`, nie in die echte Ansicht.

## Entwicklung

`pytest` (Python, inkl. statischer Frontend-Prüfungen in `tests/test_frontend.py`), `java/` (Java-Datenqualitätsprüfung, läuft in CI), `ruff check src tests scripts`.
`python scripts/qa_snapshot.py` führt die Tests aus und schreibt das Testprotokoll `dashboard/qa.json` für das Data Quality Center.
Konfiguration: [`docs/configuration.md`](docs/configuration.md). Änderungen gegenüber der
Demo-Fassung: [`docs/aenderungen.md`](docs/aenderungen.md).

Autor: Velat Isik. MIT-Lizenz für den Code. Daten Dritter unterliegen ihren eigenen Lizenzen (siehe `docs/quellen.md`).
