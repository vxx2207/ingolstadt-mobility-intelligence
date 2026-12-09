# IngoMobility: ÖPNV-Angebot im VGI-Gebiet aus offenen Fahrplandaten

[![CI](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml)

**Wie gut ist die Stadt Ingolstadt und ihr Umland (Landkreise Eichstätt, Neuburg-Schrobenhausen,
Pfaffenhofen) mit Bus und Bahn versorgt, gemessen an den bayerischen Grenzwerten?** Das Projekt
schneidet die deutschlandweiten DELFI-Sollfahrplandaten auf das Gebiet des Verkehrsverbunds
Großraum Ingolstadt (VGI) zu und berechnet Takt, Abfahrten und Versorgungsklassen je Haltestelle.

| | |
|---|---|
| **Ergebnis** | [ÖPNV-Ansicht](dashboard/oepnv.html) · [Bericht](reports/oepnv_bericht.md) · [3 Erkenntnisse](docs/erkenntnisse.md) |
| **Daten** | DELFI-GTFS (Export 05.12.2026, CC BY), Zensus 2022 (100-m-Gitter, dl-de/by-2-0), Einwohner Bayerisches Landesamt für Statistik, Grenzwerte der Leitlinie zur Nahverkehrsplanung in Bayern. Alle Quellen mit Seitenangabe: [`docs/quellen.md`](docs/quellen.md) |
| **Art der Zahlen** | Planwerte (Soll-Fahrplan). Keine Fahrgastzahlen, keine Pünktlichkeit. |
| **Prüfung** | Stichprobe gegen VGI-Linienfahrpläne: [`docs/abgleich_fahrplaene.md`](docs/abgleich_fahrplaene.md) |
| **Grenzen** | [`docs/limitations.md`](docs/limitations.md) vor jedem Zitat lesen |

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
python -m ingomob.cli serve                                               # http://localhost:8000/oepnv.html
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
veröffentlicht. Er ist im [Dashboard](dashboard/index.html) und im
[Methodenbericht](reports/strategy_report.md) als **SIMULIERT** gekennzeichnet und enthält keine
ÖPNV-Zahlen mehr. `python -m ingomob.cli run-all` baut ihn offline nach; ein Demo-Lauf schreibt
ÖPNV-Ergebnisse nur nach `oepnv_simuliert.json`, nie in die echte Ansicht.

## Entwicklung

`pytest` (Python), `java/` (Java-Datenqualitätsprüfung, läuft in CI), `ruff check src tests`.
Konfiguration: [`docs/configuration.md`](docs/configuration.md). Änderungen gegenüber der
Demo-Fassung: [`docs/aenderungen.md`](docs/aenderungen.md).

MIT-Lizenz für den Code. Daten Dritter unterliegen ihren eigenen Lizenzen (siehe `docs/quellen.md`).
