# Ingobility: Wie gut fährt der Bus in der Region Ingolstadt?

[![CI](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml)

**[Live ansehen](https://vxx2207.github.io/ingolstadt-mobility-intelligence/)** · [Bericht](reports/oepnv_bericht.md) · [Erkenntnisse](docs/erkenntnisse.md) · [Quellen](docs/quellen.md)

[![Ingobility: Startseite mit den wichtigsten Kennzahlen](docs/img/ingobility_start.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/)

Ich wollte wissen, ob man in der Region Ingolstadt ohne Auto auskommt. Also habe ich 71 Millionen
Fahrplaneinträge durchsucht, statt einfach an der Haltestelle zu warten. Das Gebiet: Stadt
Ingolstadt und die Landkreise Eichstätt, Neuburg-Schrobenhausen und Pfaffenhofen (Verkehrsverbund
Großraum Ingolstadt, VGI). Die Zutaten: offene Fahrplandaten (DELFI-GTFS), der Zensus 2022 und die
Grenzwerte der bayerischen Leitlinie zur Nahverkehrsplanung. Kurze Antwort: werktags meistens ja,
sonntags auf dem Land lieber das Fahrrad aufpumpen.

## Was dieses Projekt zeigt

| | |
|---|---|
| **Fragestellung** | Wie viele Menschen haben eine ausreichend bediente Haltestelle in Gehweite, und wo nicht? |
| **Ergebnis** | 86,6 % der 493.986 Einwohner; sonntags bleiben im Umland 3–17 % des Werktagsangebots; in Ingolstadt fahren 6 von 52 Buslinien-Richtungen im 15-Minuten-Takt |
| **Daten** | 71 Mio. Haltereignisse (DELFI, 4,4 GB) auf das Gebiet zugeschnitten; Zensus-Gitter mit 22.649 bewohnten 100-m-Zellen; amtliche Grenzwerte mit Seitenangabe |
| **Methode** | Python, DuckDB/SQL, PyArrow-Streaming, Geodaten (Shapely, pyproj, KD-Baum), Plotly |
| **Qualität** | 97 automatische Tests, CI, Stichprobe gegen VGI-Fahrpläne, jede Zahl als Mess-, Plan- oder Prognosewert gekennzeichnet; eine Datenlücke im Feed gefunden und umgangen |
| **Oberfläche** | Story mit vier Erkenntnissen und Explorer mit Karte, Ebenen, Tag-Schalter, Filtern, Gemeinde-Steckbrief, Tagesprofil je Linie und CSV-Download; Deutsch und Englisch |
| **Grenzen** | Soll-Fahrplan statt Ist-Daten, Luftlinie statt Fußweg: [`docs/limitations.md`](docs/limitations.md) |

[![Explorer: Karte mit Ebenen und Gemeinde-Steckbrief](docs/img/ingobility_explorer.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/#explorer)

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

`pytest` (Python), `java/` (Java-Datenqualitätsprüfung, läuft in CI), `ruff check src tests`.
Konfiguration: [`docs/configuration.md`](docs/configuration.md). Änderungen gegenüber der
Demo-Fassung: [`docs/aenderungen.md`](docs/aenderungen.md).

Gebaut von Velat Isik, an vielen Freitag- und Samstagabenden. Wenn es dir gefällt, freue ich mich über einen ★. MIT-Lizenz für den Code. Daten Dritter unterliegen ihren eigenen Lizenzen (siehe `docs/quellen.md`).
