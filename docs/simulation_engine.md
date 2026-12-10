# Simulation Engine (Ingobility 2.2)

Technische Dokumentation des Mobility Scenario Simulators. Der Simulator berechnet, was
hypothetische Angebotsmaßnahmen an der modellierten ÖPNV-Erschließung ändern und welche
Betriebsressourcen sie mindestens binden. Er ist keine Fahrplanänderung, keine Nachfrageprognose
und keine betriebliche Machbarkeitsprüfung.

## 1. Architektur

```mermaid
flowchart LR
  subgraph Quellen
    G[DELFI-GTFS<br/>Soll-Fahrplan]
    Z[Zensus 2022<br/>100-m-Gitter]
    V[VG250<br/>Gemeindegrenzen]
  end
  subgraph Python_DuckDB[Python + DuckDB]
    B[transit_build.py<br/>t_stop_events, t_day_events]
    Q[transit_quality.py<br/>Haltestelleneinstufung]
    P[population.py<br/>Zellen, Radien, Gemeinden]
    S[sim_export.py<br/>Fahrwegvarianten, Vorlagefahrten,<br/>Fallstudien]
  end
  subgraph GitHub_Pages[Browser, GitHub Pages]
    J[(sim/ingobility_sim.json<br/>versioniert)]
    W[Web Worker<br/>worker.js + runner.js]
    E[engine.js<br/>reine Funktionen]
    U[simulator.js<br/>Oberfläche, Karten, Diagramme]
  end
  G --> B --> Q
  Z --> P
  V --> P
  Q --> S
  P --> S
  S --> J
  J -->|erst beim Öffnen des Simulators| W
  W --> E
  E -->|Ergebnis-Zusammenfassung| U
  U -->|Szenario, Parameter| W
```

| Datei | Rolle |
|---|---|
| `src/ingomob/sim_export.py` | Baut das Simulator-Datenpaket aus DuckDB und dem Bevölkerungsmodell; wählt die Fallstudien regelbasiert aus |
| `dashboard/sim/ingobility_sim.json` | Versioniertes Datenpaket (Modellversion, Datenkennung, Lizenzen, Ausgangswerte) |
| `dashboard/assets/js/sim/engine.js` | Simulationskern: reine Funktionen ohne DOM, in Node und Browser lauffähig |
| `dashboard/assets/js/sim/summary.js` | Fasst ein Ergebnis für das gewählte Gebiet zusammen (Gebiet, Kreis, Gemeinde) |
| `dashboard/assets/js/sim/runner.js` | Anfragetypen `evaluate`, `parts`, `sensitivity`, `budget` mit Cache |
| `dashboard/assets/js/sim/worker.js`, `client.js` | Web Worker; der Client verwirft veraltete Antworten und fällt ohne Worker auf den Hauptthread zurück |
| `dashboard/assets/js/sim/simmap.js` | Synchronisierte Vorher-Nachher-Karten |
| `dashboard/assets/js/sim/utm.js` | WGS84 → UTM 32N für Kartenklicks (Krüger-Reihe, Abweichung zu pyproj < 1 mm) |
| `dashboard/assets/js/views/simulator.js` | Ansicht: Konfiguration, Maßnahmen, KPI, Analysereiter |
| `src/ingomob/scenario.py` | Unabhängige Python-Referenz (numpy, scipy cKDTree) für den Abgleich |

Warum kein Backend: Alle Berechnungen sind Abfragen auf rund 22.600 Zellen und 1.600 Haltestellen.
Das ist im Browser in Millisekunden möglich. Damit bleibt GitHub Pages als einzige Infrastruktur.

## 2. Datenmodell (`ingobility_sim.json`)

Spaltenweise gespeichert (Arrays statt Objekte), damit das Paket klein bleibt: 2,06 MB, gzip 0,48 MB.

| Block | Inhalt | Umfang |
|---|---|---|
| `meta` | Modellversion, Datenkennung (`data_hash`), Feed, Stichtage, CRS (EPSG:25832), Radien, Schwellen, Normalverkehrszeit, Betriebstage, Lizenzen, Ausgangswerte | – |
| `cells` | bewohnte 100-m-Zellen: x, y (UTM 32N), lat, lon, Einwohner, Gemeinde, Kreis | 22.649 Zellen, 493.986 Einwohner |
| `halts` | Haltestellen: Koordinaten, Kreis, Gemeinde, Bahn ja/nein, Abfahrten je Verkehrstag, Abfahrten 6–21 Uhr, Richtungsmaske, Bedarfsfahrten, Einstufung | 1.635 |
| `patterns` | Fahrwegvarianten = Linie × Richtung × Haltestellenfolge, mit Offsets der Vorlagefahrt, Fahrzeit, Länge, Startzeiten je Verkehrstag | 1.680 |
| `route_dirs` | Linienrichtung × Verkehrstag: Referenzhaltestelle, Fahrten, Abfahrtszeiten dort | 680 |
| `cases` | Fallstudien mit Auswahlregel und Maßnahmen | 2 |

Nur Daten des VGI-Gebiets, keine bundesweiten Rohdaten. Lizenzen: DELFI CC BY, Zensus und VG250
dl-de/by-2-0; die Namensnennungen stehen in `meta.licences`.

## 3. Datenaufbereitung

- **Haltestellenfolge:** aus `t_day_events` (je Fahrt und Halt die früheste Abfahrt, ohne
  Endhalt, ohne Halte mit `pickup_type = 1`, ohne Bedarfsverkehr 715). Das ist exakt die
  Zähllogik von Ingobility 2.1.
- **Vorlagefahrt:** je Variante die Fahrt mit der mittleren Fahrzeit (bei Gleichstand die
  kleinste `trip_id`). Ihre Offsets je Halt werden für neue Fahrten verwendet.
- **Länge:** Summe der Luftlinien zwischen aufeinanderfolgenden Halten. Der DELFI-Feed enthält
  weder `shapes.txt` noch `shape_dist_traveled`. 258 Varianten verlassen das Gebiet; dort fehlen
  Koordinaten, die Länge ist als Untergrenze markiert (`km_complete = false`).
- **Betriebstage:** Kalender 2027 mit bayerischen Feiertagen, Feiertage wie Sonntag:
  253 Werktage, 50 Samstage, 62 Sonn- und Feiertage. In der Oberfläche änderbar.

## 4. Simulationsalgorithmen

### Ausgangszustand

`prepare()` baut Indizes, ein räumliches Gitter (250-m-Buckets) und die Ausgangszustände.
`classify()` stuft jede Haltestelle wie `transit_quality.py` ein:

- keine Werktagsabfahrt → *nur Bedarf* oder *keine Abfahrt*
- Stadt Ingolstadt: Kursintervall `ROUND(900 × min(2, Richtungen) / Abfahrten 6–21 Uhr, 1)`,
  über 40 min → *unter Grenzwert*
- Umland: weniger als 6 Werktagsabfahrten → *unter Grenzwert* (vereinfachte Projektregel,
  keine geprüften Fahrtenpaare)

`coverage()` markiert je Zelle, ob eine Haltestelle im Radius liegt, die am Tag mindestens
n Abfahrten hat (Erschließung) bzw. werktags *erfüllt* ist (Versorgung). Der Radius hängt vom
Zelltyp (Stadt/Umland) und von der Haltestelle (Bus/Bahn) ab.

### Maßnahmen

| Typ | Umsetzung |
|---|---|
| Taktverdichtung | Neue Starts im Zeitfenster: bei Fahrtenzahl jeweils in die größte Lücke (Fenstergrenzen als feste Punkte), bei Zieltakt ein Raster, wo noch keine Fahrt nahe liegt |
| Wochenendverkehr | wie Taktverdichtung auf Samstag oder Sonntag, optional zusätzlich auf der Gegenrichtung derselben Linie |
| Betriebszeit | frühere erste bzw. spätere letzte Fahrt im angegebenen Takt, Zeiten bis 29:59 (GTFS-Logik nach Mitternacht) |
| Neue Haltestelle | Punkt mit angenommenen Abfahrten je Tag, Abfahrten 6–21 Uhr, Richtungen und optionalem Radius; Einstufung nach derselben Regel |

Jede neue Fahrt erzeugt an jedem Halt der Variante eine Abfahrt zur Zeit Start + Offset.
Starts liegen auf vollen Minuten und mindestens 60 s neben bestehenden Starts derselben
Linienrichtung; doppelte Ereignisse (gleiche Linie, Richtung, Halt, Sekunde) werden verworfen und
gezählt (`dupSkipped`). Fahrzeugfahrten und Haltestellenabfahrten werden getrennt ausgewiesen.

### Auswertung

`evaluate()` wendet alle aktiven Maßnahmen auf eine Kopie des Ausgangszustands an, stuft neu ein,
berechnet die Abdeckung je Zelle und vergleicht Zelle für Zelle mit dem Ausgangszustand. Jede Zelle
zählt höchstens einmal, auch wenn mehrere Maßnahmen sie erreichen. Aggregiert wird auf Gemeinde,
Landkreis und Gesamtgebiet; Einzugsbereiche über Gemeindegrenzen werden über die Gemeinde der
Zelle zugeordnet, nicht über die der Haltestelle.

Der Takt einer Linienrichtung wird wie im Liniencontrolling als Median-Abstand an der
Referenzhaltestelle berechnet (Paare mit vorheriger Abfahrt ab 6 Uhr und Abfahrt bis 21 Uhr,
mindestens 6 Abfahrten).

### Beitrag einzelner Maßnahmen

- **Isoliert:** Szenario nur mit dieser Maßnahme.
- **Marginal:** kombiniertes Szenario minus Szenario ohne diese Maßnahme. Unabhängig von der
  Reihenfolge; die Summe der marginalen Werte kann bei Überschneidungen kleiner sein als die
  Gesamtwirkung, die der isolierten größer.

### Sensitivität und Budget

- Sensitivität: Radien (Projektmethodik vs. großzügig), Fahrtenzahl ×0,5/×1/×2, Kostensätze
  niedrig/mittel/hoch, Betriebstage ±10 %. Jede Variante wird vollständig neu berechnet. Kein
  Konfidenzintervall.
- Budget: Greedy-Heuristik. In jedem Schritt wird die Maßnahme gewählt, die im bereits kombinierten
  Szenario den größten Zugewinn je Euro bringt (Zielgröße: neu erschlossen am Tag oder neu
  ausreichend versorgt). Keine garantiert optimale Lösung.

## 5. Räumliche Berechnungen

- Koordinaten in UTM 32N (EPSG:25832). Zellmittelpunkte aus dem Zensus-Gitter, Haltestellen mit
  pyproj aus WGS84 (auf 6 Nachkommastellen gerundet, wie in `population.py`).
- Entfernung = Luftlinie zwischen Zellmittelpunkt und Haltestelle. Keine Gehzeit, kein Fußwegenetz.
- Kartenklicks werden im Browser mit einer Krüger-Reihe nach UTM 32N umgerechnet; die Gemeinde
  eines neuen Standorts wird per Punkt-in-Polygon auf VG250 bestimmt. Außerhalb des VGI-Gebiets
  wird nicht gerechnet.

## 6. Kostenmodell

Alle Sätze sind Benutzerannahmen. Es gibt keine vorbelegten Euro-Werte.

| Modell | Formel je Betriebstag |
|---|---|
| Kilometer | Fahrzeug-km × (1 + Leerfahrtanteil) × €/km |
| Stunde | Fahrzeit der Vorlagefahrten × €/h |
| Kombiniert | beide Bestandteile getrennt ausgewiesen |

Jahreskosten = Σ Tageskosten × Betriebstage + sonstige und Infrastrukturkosten p. a.; einmalige
Kosten getrennt. Fehlt ein benötigter Satz, ist das Ergebnis `null` und die Oberfläche zeigt
„Kostensatz fehlt“, nie 0 €. Divisionen durch null ergeben „keine neu erschlossenen Einwohner“.
Hypothetische Haltestellen erzeugen keine Fahrzeug-km, weil sie keine Fahrweggrundlage haben.
Nicht abgebildet: Umläufe, Wende- und Pausenzeiten, Personal, Fahrzeugbeschaffung, Einnahmen.

## 7. Modellannahmen und bekannte Einschränkungen

- Vereinfachte Umlandregel (Abfahrten je Werktag), keine geprüften Fahrtenpaare.
- Luftlinienradien ab Zellmittelpunkt.
- Kilometer und Kosten sind bei Varianten über die Gebietsgrenze eine Untergrenze.
- Keine Fahrgastzahlen, keine Nachfrage, keine Einnahmen.
- Neue Haltestellen werden nicht automatisch an Linien angebunden.
- Keine Prüfung von Straßen, Wendemöglichkeiten, Genehmigungen, Barrierefreiheit.
- Rufbusse und Bedarfsverkehre zählen wie in 2.1 nicht als reguläre Abfahrten.

## 8. Reproduzierbarkeit und Versionierung

- `python -m ingomob.cli transit --gtfs data/external/gtfs_vgi` erzeugt `oepnv.json` und das
  Simulator-Paket gemeinsam. Ein Demo-Lauf schreibt kein Paket.
- `meta.model_version` (Engine-Modell) und `meta.data_hash` (Hash über Zellen, Haltestellen und
  Varianten) werden mit jedem gespeicherten Szenario abgelegt. Passt ein gespeichertes Szenario
  nicht zum aktuellen Paket, weist die Oberfläche darauf hin und rechnet neu.
- Szenarien lassen sich als JSON exportieren und importieren (`format: ingobility-scenarios`).
- Die Fallstudien werden beim Export nach festen Regeln aus den Daten bestimmt:
  1. Sonntag Neuburg-Schrobenhausen: die Werktags-Busvariante mit den meisten Einwohnern im
     500-m-Umkreis von Halten ohne Sonntagsabfahrt (Linie 430), dazu die Gegenrichtung.
  2. Gemeinde mit der niedrigsten Werktags-Versorgungsquote (Schweitenkirchen, 20,2 %) und die
     Busvariante, die dort die meisten Halte unter Grenzwert bedient (Linie 9243).

## 9. Performance

Gemessen am 10.12.2026 auf dem Entwicklungsrechner (Windows 11, 18 logische Kerne):

| Schritt | Node 24 | Chromium 145 (Worker) |
|---|---|---|
| `prepare` (Indizes, Gitter) | 8 ms | – |
| Einstufung + Abdeckung Ausgangszustand | 19 ms | – |
| Fallstudie 1 auswerten | 15 ms | 8–9 ms (erste Anfrage 24 ms) |
| Beiträge (`parts`, 1 Maßnahme) | – | 22 ms |
| Sensitivität (alle Varianten) | – | 65 ms |
| Worker starten und Paket laden (aus dem Browser-Cache) | – | 36 ms |

Der erste Abruf des Pakets hängt von der Verbindung ab (0,48 MB komprimiert). Andere Rechner
liefern andere Werte; die Zahlen sind keine Zusage.

## 10. Testabdeckung

| Test | Prüft |
|---|---|
| `tests/sim/engine.test.mjs` (29 Tests, Node) | leeres Szenario = Ausgangswerte; null Fahrten = null Wirkung; keine Doppelzählung bei überlappenden Radien; Haltestelle ohne Bedienung ohne Wirkung; mehr Fahrten an versorgten Halten ohne neue Einwohner; Sonntag ändert Werktagsquote nicht; Stadt-/Umland- und Bus-/Bahnradien; Gemeindezuordnung über Grenzen; Fahrten ≠ Abfahrten; doppelte Ereignisse; fehlende Kostensätze ≠ 0; keine Doppelzählung km/h; ungültige Eingaben; Zeiten nach Mitternacht; Kombination; Reproduzierbarkeit; Budget; reale Ausgangswerte und Fallstudien |
| `tests/test_scenario.py` (pytest) | Betriebstage, Paketversion und Lizenzen, Python-Referenz reproduziert die Ausgangswerte, eine Abfahrt je Fahrt und Halt, Node-Tests, **Abgleich JavaScript gegen Python** für beide Fallstudien |
| `tests/e2e/ingobility.e2e.mjs` (Playwright) | Simulator lädt, Ausgangswerte, Fallstudie 1, Kosten erst nach Eingabe, Validierung, Haltestelle per Kartenklick ohne Kartendienst, Speichern/Vergleich/JSON-Export/-Import, Sensitivität, Budget, Englisch, Smartphone-Layout |
| `tests/test_frontend.py` | Modulregistry (Simulator ist live), Texte DE/EN vollständig und mit gleichen Platzhaltern |

Getestete Browser: Chromium und Microsoft Edge. Firefox und WebKit waren nicht installiert,
Safari lässt sich unter Windows nicht testen.
