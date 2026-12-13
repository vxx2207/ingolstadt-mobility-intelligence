# Ingobility · Mobility Intelligence & Decision Support

[![CI](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/workflows/ci.yml)

**[Einstiegsseite](https://vxx2207.github.io/ingolstadt-mobility-intelligence/)** · [Analyseplattform](https://vxx2207.github.io/ingolstadt-mobility-intelligence/index.html#/uebersicht) · [Geführte Demo](https://vxx2207.github.io/ingolstadt-mobility-intelligence/index.html#/uebersicht?demo=1) · [Szenario-Simulator](https://vxx2207.github.io/ingolstadt-mobility-intelligence/#/szenario) · [Simulation Engine](docs/simulation_engine.md) · [Bericht](reports/oepnv_bericht.md) · [Erkenntnisse](docs/erkenntnisse.md) · [Quellen](docs/quellen.md) · [Grenzen](docs/limitations.md)

[![Ingobility: Executive Dashboard](docs/img/ingobility_executive.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/)

Ingobility ist ein Prototyp für Verkehrscontrolling und Angebotsplanung im öffentlichen
Personennahverkehr. Die Anwendung bewertet das geplante ÖPNV-Angebot im Gebiet des
Verkehrsverbunds Großraum Ingolstadt (VGI): Stadt Ingolstadt und die Landkreise Eichstätt,
Neuburg-Schrobenhausen und Pfaffenhofen a.d.Ilm. Grundlage sind die bundesweiten
Sollfahrplandaten (DELFI-GTFS), der Zensus 2022 und die Grenzwerte der Leitlinie zur
Nahverkehrsplanung in Bayern. Jede Kennzahl ist als Soll-, Mess- oder abgeleiteter Wert
gekennzeichnet; Simulationen sind getrennt und markiert. Seit Version 2.2 berechnet ein
Szenario-Simulator, was konkrete Angebotsmaßnahmen an der Erschließung ändern würden und welche
Ressourcen sie mindestens binden.

> Unabhängiges Analyseprojekt von Velat Isik. Kein Produkt und keine Veröffentlichung des VGI.

## Ingobility 3.1: Reporting Center (in Entwicklung)

[![Reporting Center: Landkreisbericht](docs/reporting/img/report_kreis_1920.png)](docs/reporting/REPORTING-ARCHITECTURE.md)

- **Drei Berichtstypen:** Managementbericht (VGI-Gebiet), Landkreisbericht, Gemeindesteckbrief.
- **Inhalt je Bericht:** Executive Summary, Kennzahlen mit Datentyp, Diagramme, Tabellen,
  regelbasierte Prüfempfehlungen (Beobachtung und Empfehlung getrennt), Methodik, Quellen, getrennte Datenstände.
- **Ausgabe:** A4-Druck und PDF über den Browser, CSV je Tabelle mit Kontextspalten, Bericht als JSON,
  Tabellen-Schnittstelle für ein Excel/BI-Toolkit.
- **Reporting Engine** (`dashboard/assets/js/report/`): reine, in Node getestete Funktionen; die Ansicht rechnet keine Zahl selbst.
- Dokumentation: [Architektur](docs/reporting/REPORTING-ARCHITECTURE.md), [Kennzahlen](docs/reporting/REPORTING-METRICS.md),
  [Validierung](docs/reporting/REPORTING-VALIDATION.md), [Roadmap](docs/reporting/REPORTING-ROADMAP.md).
- **Beispielberichte** (PDF, CSV, JSON) für das VGI-Gebiet, Ingolstadt, Neuburg-Schrobenhausen und Schweitenkirchen: [docs/reporting/beispiele](docs/reporting/beispiele/); [Projektsteckbrief](docs/reporting/REPORTING-PROJEKTSTECKBRIEF.md).

## Ingobility 3.0: Produktauftritt und Designsystem

[![Ingobility: Einstiegsseite](docs/img/ingobility_einstieg.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/)

- **Einstiegsseite** (`dashboard/start/`, Deutsch und Englisch):
  - Kennzahlen mit Datenstand und Definition, Regionalkarte, drei Erkenntnisse, zwei Fallstudien, Datenbasis und Architektur.
  - Erzeugt mit `node scripts/build_landing.mjs` aus den echten Exporten; ein Test prüft, dass sie dem aktuellen Datenstand entspricht.
  - Funktioniert ohne JavaScript und lädt weder Plotly noch Fahrplandaten (350 KB am Desktop, 190 KB auf dem Smartphone).
- **Executive Dashboard:**
  - kompakter Hero mit Titelfoto und vier priorisierten Kennzahlen;
  - die Karte als Zentrum, mit Ring „Einwohner nach Versorgung“;
  - Erkenntnisse als Schlüsselzahlen; Luftlinie gegen Fußweg.
- **Navigation:** sechs fachliche Gruppen. Alle bisherigen URLs und Deep Links bleiben gültig.
- **Designsystem** (`assets/css/tokens.css`, `assets/css/ds.css`):
  - Donau-Petrol, Navy und Terracotta;
  - Space Grotesk, Inter und IBM Plex Mono lokal (SIL OFL);
  - einheitliche Modulköpfe, Kontextleisten, KPI-Karten, Tabellen, Tabs und Karten in allen Modulen.
- **Geführte Demo:** sechs Schritte über echte Ergebnisse, jederzeit überspringbar.
- **Barrierefreiheit:**
  - Skip-Link ohne Routenwechsel, mobile Navigation mit `inert` und Escape;
  - Tabs mit Pfeiltasten, angesagter Ladezustand, AA-Kontrast der Navigation.
  - Keine Konformitätsbehauptung; geprüft mit automatisierten Stichproben.
- **Titelfoto:** „Donau mit Neuem Schloss“ von DALIBRI, CC BY-SA 4.0, Wikimedia Commons, Ausschnitt; Namensnennung am Bild.
- **Prüfung:**
  - Regressionsprüfungen aus dem UX-Audit 17 von 17 (vorher 12);
  - Browser-Tests in Chromium und Edge;
  - Abnahme-Screenshots in `docs/review/3.0/`.

## Funktionsumfang

| Bereich | Module | Status |
|---|---|---|
| Übersicht | Executive Dashboard mit KPI-Leiste, Karte, Angebot nach Verkehrstag, Gemeinderanking, Erkenntnissen und Prüfempfehlungen | umgesetzt |
| Verkehrsanalyse | Netzabdeckung, Liniencontrolling, Haltestellenanalyse, Gemeindevergleich, Verkehrsangebot | umgesetzt |
| Strategische Planung | Szenario-Simulator (Taktverdichtung, Wochenendverkehr, Betriebszeiten, neue Haltestellen, Kostenmodell, Szenarienvergleich, Sensitivität, Budgetheuristik, zwei Fallstudien), Versorgungslücken | umgesetzt |
| Verkehrsanalyse | Echtzeit-Monitoring (GTFS-Realtime auf Anforderung: Prognosen, Ausfallmeldungen, Abdeckung, Quellenvergleich, Karte, Prüfregeln) | umgesetzt |
| Datenmanagement | Data Quality Center (44 Prüfregeln, Fehler-Explorer, Karte, Entwicklung, lokales Maßnahmenmanagement), Fahrplanänderungen (Vergleich von Fahrplanausgaben und Betriebstagen), Datenpipeline | umgesetzt |
| Projekt & System | Methodik, Datenquellen, Systemarchitektur | umgesetzt |
| Verkehrsanalyse | Erreichbarkeit (Fußwege zu Haltestellen über das OSM-Netz, alle 68 Gemeinden, Werktag/Samstag/Sonntag) | umgesetzt |
| Folgephasen | Stammdatenmanagement (4), multimodale Erreichbarkeit (Accessibility II), Wirtschaftlichkeit und Einnahmeaufteilung (7) | in der Architektur vorbereitet, nicht implementiert; nur auf der Seite *Roadmap*, nicht in der Hauptnavigation |

Bedienung: globale Filter für Verkehrstag und Landkreis, Querverknüpfung von Karte und Tabellen,
sortier- und durchsuchbare Tabellen mit CSV-Export, Vollbild für Karten und Diagramme,
verlinkbare Ansichten (Zustand in der URL), Deutsch und Englisch, Desktop bis Smartphone.

## Zentrale Ergebnisse

| Kennzahl | Wert | Datenart |
|---|---|---|
| Versorgungsquote, Werktag (Einwohner mit ausreichend bedienter Haltestelle in Gehweite) | 86,6 % von 493.986 | Modellwert |
| Einwohner ohne ausreichende Versorgung, Werktag | 66.426 (mit maximalen Radien der Leitlinie: 22.108) | Modellwert |
| Erschließung je Verkehrstag (Haltestelle mit mindestens einer Abfahrt am Stichtag in Gehweite) | Werktag 92,1 %, Samstag 76,7 %, Sonntag 59,4 % | Modellwert (eigene Kennzahl) |
| Sonntagsangebot in % des Werktags | Ingolstadt 33 %, Landkreise 3–17 % | Soll |
| Buslinien-Richtungen in Ingolstadt im 15-Minuten-Takt | 6 von 52 | Soll |
| Gemeinden unter 80 % Erschließung | 10 von 68 | Modellwert |

**Werktagsbezug:** Die Versorgungsquote ist nur für Werktage definiert, weil die Leitlinie nur
Werktags-Grenzwerte nennt. Für Samstag und Sonntag zeigt Ingobility deshalb keine
„Wochenend-Versorgungsquote“, sondern die einfachere Erschließung je Verkehrstag.

Datenqualität: automatisierte Python-Tests (CI auf Linux, Windows, macOS), Browser-Tests der Oberfläche, Datenprüfungen mit Regel
und Ergebnis im Data Quality Center, Stichprobe gegen VGI-Fahrpläne, eine Lücke im bundesweiten
Fahrplanexport erkannt und bei der Stichtagswahl umgangen.

## Data Quality Center (2.4)

[![Data Quality Center](docs/img/ingobility_dq_uebersicht.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/#/datenqualitaet)

Eine Quality Engine in Python und DuckDB (`python -m ingomob.cli dq`, etwa 10 s, DuckDB auf 3 GB und
2 Threads begrenzt) prüft den GTFS-Auszug, das Warehouse und die Pipeline-Artefakte nach einem
versionierten Regelkatalog. Die Regeln orientieren sich an der GTFS-Spezifikation und den Hinweisen
des MobilityData-Validators. Jede Regel hat ID, Kategorie, Art, Schwere, Berechnung, Schwellenwert,
Datenquelle, Empfehlung und Einschränkungen; die vollständige Liste mit dem letzten Ergebnis steht in
[docs/pruefregeln.md](docs/pruefregeln.md).

- **Strikt getrennt:** Datenfehler, statistische Auffälligkeiten, fachliche Prüfhinweise und
  Versorgungsdefizite. Kein aggregierter Qualitätsscore.
- **Nicht ausführbar ist nicht bestanden:** Regeln ohne Daten oder ohne definierte Prüfung erscheinen
  als „nicht ausführbar“, etwa die Abrufunterbrechungen (DQ-R07) bei Erfassung auf Anforderung.
- **Ergebnisse des letzten Laufs:** 42 von 44 Regeln ausgeführt, davon 24 ohne Befund und 18 mit Befund; 2 nicht ausführbar (DQ-R04 Prognosesprünge brauchen mindestens zwei Feed-Stände, DQ-R07 Abrufunterbrechungen nur bei dauerhafter Aufzeichnung). Unter anderem erkannt:
  - Verdacht auf Lieferlücke: Beim Unternehmen „Landkreis Neuburg-Schrobenhausen“ liegen 93 auffällige
    Verkehrstage innerhalb von 108 Kalendertagen (14.12.2026 bis 31.03.2027) mit 0 Fahrten je Tag,
    bei sonst 24 bis 155 (90-%-Quantil gleicher Wochentage); ähnlich DB Fernverkehr ab 19.03.2027.
    Ein Verdachtsfall, kein bestätigter Ausfall; Feiertage und Ferien sind als Erklärung mitzuprüfen.
  - 177 Abschnitte mit unplausiblen Geschwindigkeiten, z. B. Linie 420 Brunnen → Grasheim,
    6,4 km in 1 Minute.
  - 15 Linien mit gleicher Haltestellenfolge in beiden Richtungsangaben, 13 doppelte DHID-Zusätze
    „_G_G“, 8 Haltestellen ohne DHID, 12 mögliche Doppelhalte.
  - Der regionale Auszug übernimmt `shapes.txt`, `transfers.txt` und `pathways.txt` aus dem
    Originalarchiv nicht.
- **Oberfläche:** Qualitätsübersicht, Fehler-Explorer mit Filtern und CSV-Export, Karte nur mit
  eindeutig verorteten Befunden, Regelkatalog, Entwicklung über Prüfläufe (bei nur einer Datenversion
  ein Leerzustand statt erfundener Trends) und lokales Maßnahmenmanagement mit JSON-Export. Das
  Maßnahmenmanagement speichert nur im Browser und ist kein Mehrbenutzersystem.

## Erreichbarkeit (2.7)

[![Erreichbarkeit](docs/img/ingobility_erreichbarkeit.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/#/erreichbarkeit)

Fußwege von jeder bewohnten 100-m-Zelle zum nächsten bedienten Steig, über das modellierte
Fußwegenetz aus OpenStreetMap. Die Vollberechnung läuft manuell ausgelöst auf einem kostenfreien
GitHub-Runner (`.github/workflows/accessibility.yml`), nicht lokal.

- **Flächendeckend und validiert:** 22.649 Zellen, 493.986 Einwohner, 68 Gemeinden, je Verkehrstag
  jede Zelle mit genau einem Status (berechnet, nicht erreichbar, nicht berechenbar, randkritisch).
- **Werktag:** 80,9 % der Einwohner erreichen einen Steig bestätigt in höchstens 10 Minuten zu Fuß
  (4,5 km/h); die konservative Modell-Obergrenze, die alle ungeklärten Zellen als erreichbar zählt,
  liegt bei 97,9 % (keine Prognose). In Luftlinie liegen
  97,7 % innerhalb 750 m; der Fußweg ist im Median 1,34-mal so lang wie die Luftlinie.
- **Wochenende:** weniger bediente Steige, längere Wege, mehr ungeklärte Zellen (Sonntag 47,5 % bis 96,6 %).
- **Modellwerte:** modellierte Netzwege, keine vor Ort bestätigten Gehzeiten. OSM-Daten
  © OpenStreetMap-Mitwirkende, ODbL 1.0; veröffentlicht werden nur Aggregate.

Details: [docs/erreichbarkeit.md](docs/erreichbarkeit.md).

## Fahrplanänderungen (2.6)

[![Fahrplanänderungen](docs/img/ingobility_fahrplan.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/#/fahrplanaenderungen)

Das Modul vergleicht archivierte DELFI-Sollfahrpläne rund um den Fahrplanwechsel am 13.12.2026
(`python -m ingomob.cli tt-export`, etwa 20 s, ohne Download und ohne Server). Die Berechnung stammt aus
dem Codex-Piloten und reproduziert dessen Ergebnisse zeilengenau.

- **Zwei Vergleichsarten, strikt getrennt:** verschiedene Betriebstage in einer Ausgabe (geplante
  Angebotsänderung im Soll) und derselbe Betriebstag in zwei Ausgaben (Änderung der Datenlieferung).
- **Vier Einordnungen:** geplante Änderung, Lieferänderung, „Prüfen: mögliche Lieferlücke“ und
  „Zuordnung unsicher“. Betrieblich bestätigt ist nichts davon; dafür fehlen Ist-Daten.
- **Ergebnis:** Werktags fallen von 4.544 auf 3.718 Fahrten, das Tagespaar steht aber unter
  Lieferlückenverdacht (Landkreis Neuburg-Schrobenhausen 155 → 0) und wird nicht als Kürzung gewertet.
  Am Sonntag (ohne Warnung) sinkt das Soll von 1.010 auf 945 Fahrten; die Erschließung ändert sich
  von 59,36 % auf 59,22 %, vor allem in Kipfenberg. Die neuere Ausgabe enthält für die Woche ab dem
  Wechsel je Werktag 144 bis 149 Fahrten mehr als die ältere.
- **Data Quality Center:** DQ-C01 bis C04 (Lieferlücken, Revisionen derselben Betriebstage, unsichere
  Zuordnungen, Kalender gegen Archivkontrolle).

Details: [docs/fahrplanaenderungen.md](docs/fahrplanaenderungen.md).

## Echtzeit-Monitoring (2.3)

[![Echtzeit-Monitoring](docs/img/ingobility_echtzeit.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/#/echtzeit)

Das Modul liest aufgezeichnete GTFS-Realtime-Abrufe und verknüpft sie mit dem Soll-Fahrplan.
Erfasst wird nur auf Anforderung (`python -m ingomob.cli rt-collect`, dann `rt-export`); es läuft
kein Server und keine Hintergrunderfassung. Zugangsdaten und Rohfeeds bleiben im separaten Collector,
veröffentlicht werden nur Aggregate unter CC BY-SA 4.0.

- **Prognosen, keine Ist-Zeiten:** Verspätungen sind Prognosen der Quelle. Fehlende Echtzeitmeldungen
  gelten nicht als Ausfall; gezählt werden nur ausdrückliche `CANCELED`/`DELETED`-Meldungen.
- **Aktueller Bestand:** ein GTFS.de-Abruf vom 10.12.2026, 15:32 Uhr: 583 Fahrten mit Meldung,
  77 von 108 laufenden Busfahrten und 6 von 6 Bahnfahrten gemeldet, prognostizierte Busverspätung
  Median 0 min, P90 5,3 min, keine Ausfallmeldung. Dazu ein authentifizierter DELFI-Einzelabruf
  (311 Bus- und 15 Bahnfahrten, 2 Ausfallmeldungen) für den Quellenvergleich.
- **Leerzustände statt Trends:** Verlauf ab 2, wiederkehrende Muster ab 3 aufgezeichneten Betriebstagen.
- **Prüfregeln DQ-R01 bis R07** laufen im Data Quality Center auf den Aggregaten; R03 meldet die
  Busabdeckung von 71,3 % (Schwelle 80 %). Ohne Prüfgrundlage gilt eine Regel als nicht ausführbar,
  nie als bestanden: R04 (Prognosesprünge) braucht zwei vergleichbare Feed-Stände, R07 einen Abruftakt.
- **Versionen, Wiedergaben, Aktualität:** Soll-Verknüpfungen nur bei passender Fahrplanversion;
  Wiedergaben gespeicherter Feeds zählen nicht als Abruf; ältere Momentaufnahmen sind als historisch
  gekennzeichnet.

Details: [docs/echtzeit.md](docs/echtzeit.md).

## Szenario-Simulator (2.2)

[![Szenario-Simulator mit Fallstudie 1](docs/img/ingobility_simulator.png)](https://vxx2207.github.io/ingolstadt-mobility-intelligence/#/szenario)

Der Simulator rechnet hypothetische Maßnahmen auf den realen Ausgangsdaten durch: zusätzliche
Fahrten auf echten Fahrwegvarianten (Taktverdichtung, Wochenendverkehr, Betriebszeiten) und neue
Haltestellen mit angenommener Bedienung. Die Wirkung wird je 100-m-Zelle berechnet und auf Gemeinde,
Landkreis und VGI-Gebiet aggregiert, ohne Doppelzählung. Ein leeres Szenario reproduziert die
Ausgangswerte exakt; eine unabhängige Python-Referenz bestätigt die Ergebnisse der Fallstudien.

| Fallstudie | Maßnahme (regelbasiert gewählt) | Modellierte Wirkung |
|---|---|---|
| Sonntag im Lkr. Neuburg-Schrobenhausen | Linie 430 sonntags, 7 Fahrten je Richtung 8–20 Uhr | Sonntagserschließung 19,7 % → 35,4 %, +15.275 Einwohner, 14 Fahrten, 602 Abfahrten, mind. 635 Fahrzeug-km je Sonntag (Luftlinie); Werktagsquote unverändert |
| Schweitenkirchen (niedrigste Werktagsquote) | Linie 9243, 4 zusätzliche Werktagsfahrten 6–20 Uhr | Versorgungsquote der Gemeinde 20,2 % → 61,2 % unter der vereinfachten Umlandregel (≥ 6 Abfahrten je Werktag, kein Nachweis von Fahrtenpaaren), +2.247 Einwohner (VGI-weit +2.826), 13 Haltestellen über der Regel |

Kosten sind ausschließlich Benutzerannahmen (€/km, €/h, Betriebstage); ohne Eingabe zeigt der
Simulator keinen Betrag. Kilometer sind Luftlinie (Untergrenze, „≥“); Kosten mit unbekannten
Bestandteilen, etwa der Bedienung neuer Haltestellen, gelten als unvollständig, nie als 0 €. Keine Nachfrage- oder Einnahmenprognose. Details:
[docs/simulation_engine.md](docs/simulation_engine.md).

| | |
|---|---|
| ![Fallstudie 2: Schweitenkirchen](docs/img/ingobility_sim_fallstudie2.png) | ![Szenarienvergleich](docs/img/ingobility_sim_vergleich.png) |

## Architektur

Python (PyArrow, pandas, Shapely, pyproj) und DuckDB/SQL berechnen alle Kennzahlen reproduzierbar
und exportieren sie als JSON und CSV. Die Oberfläche ist eine statische Anwendung aus ES-Modulen
ohne Build-Schritt und ohne Backend (GitHub Pages): Application Shell, Modulregistry
(`dashboard/assets/modules.json`), Komponenten für Tabelle, Karte und Diagramme, eine Datei je
Ansicht, Texte in `dashboard/assets/i18n/`. Der Szenario-Simulator rechnet im Browser in einem Web
Worker (`dashboard/assets/js/sim/`) auf einem versionierten Datenpaket (`dashboard/sim/`), das erst
beim Öffnen des Simulators geladen wird. Details in der Anwendung unter *Systemarchitektur*.

| | |
|---|---|
| ![Liniencontrolling](docs/img/ingobility_liniencontrolling.png) | ![Gemeindevergleich](docs/img/ingobility_gemeinden.png) |
| ![Versorgungslücken](docs/img/ingobility_versorgungsluecken.png) | ![Data Quality Center](docs/img/ingobility_datenqualitaet.png) |
| ![Netzabdeckung](docs/img/ingobility_netzabdeckung.png) | ![Roadmap](docs/img/ingobility_roadmap.png) |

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

`pytest` (Python, inkl. statischer Frontend-Prüfungen in `tests/test_frontend.py` und der
Simulation Engine: Node-Tests in `tests/sim/engine.test.mjs`, Abgleich mit der Python-Referenz in `tests/test_scenario.py`), `java/` (Java-Datenqualitätsprüfung, läuft in CI), `ruff check src tests scripts`.
`python scripts/qa_snapshot.py` führt die Tests aus und schreibt das Testprotokoll `dashboard/qa.json` für das Data Quality Center. `python -m ingomob.cli dq` führt die Prüfregeln aus und schreibt `dashboard/dq/` sowie `docs/pruefregeln.md`. DuckDB ist über `INGOMOB_DUCKDB_MEMORY` (Standard 3GB) und `INGOMOB_DUCKDB_THREADS` (Standard 2) begrenzt.

Browser-Tests (Navigation, Sprachwechsel, Deep Links, Filter, Karte, Tabellen, CSV-Export, fehlende
Daten und Kartendienste, Smartphone-Layout, Szenario-Simulator): `node tests/e2e/ingobility.e2e.mjs`. Voraussetzung ist
das npm-Paket `playwright` mit Chromium (`NODE_PATH` oder `PLAYWRIGHT_MODULE` zeigt auf die
Installation); `pytest` führt sie mit aus, sobald Playwright gefunden wird, sonst werden sie
übersprungen. Getestet wurden Chromium und Microsoft Edge. Firefox und WebKit waren auf dem
Entwicklungsrechner nicht installiert, Safari lässt sich unter Windows nicht testen.
Konfiguration: [`docs/configuration.md`](docs/configuration.md). Änderungen gegenüber der
Demo-Fassung: [`docs/aenderungen.md`](docs/aenderungen.md).

Autor: Velat Isik. MIT-Lizenz für den Code. Daten Dritter unterliegen ihren eigenen Lizenzen (siehe `docs/quellen.md`).
