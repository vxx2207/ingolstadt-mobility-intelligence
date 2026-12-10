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
- **Länge:** Summe der Luftlinien zwischen aufeinanderfolgenden Halten. Der regionale Auszug übernimmt
  `shapes.txt` bisher nicht (im DELFI-Originalarchiv vorhanden, 320 MB), und `stop_times.txt` enthält kein
  `shape_dist_traveled`. Die Länge ist deshalb **immer eine Näherung und
  Untergrenze** der Fahrweglänge, auch für Varianten ganz im VGI-Gebiet; die Oberfläche zeigt sie mit
  „≥“. 258 Varianten verlassen das Gebiet; dort fehlen zusätzlich Koordinaten (`km_complete = false`).
  Haben weniger als zwei Halte Koordinaten (8 Varianten), ist die Länge **unbekannt** (`km = null`)
  und zählt nie als 0 km.
- **Stabiler Schlüssel:** Jede Variante trägt `key` = SHA-1 aus Linien-ID, Richtung und
  Haltestellenfolge (16 Zeichen). Die laufende Nummer `id` gilt nur innerhalb eines Exports.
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
Fahrzeugfahrten und Haltestellenabfahrten werden getrennt ausgewiesen.

**Kombination auf derselben Linie (seit Engine 1.1.0):** Maßnahmen werden der Reihe nach geplant,
jeweils gegen den veröffentlichten Fahrplan **und** gegen die bereits im Szenario hinzugefügten Fahrten
derselben Linienrichtung und desselben Verkehrstags. Eine neue Fahrt darf an keinem gemeinsamen Halt
innerhalb von 60 s einer anderen Fahrt dieser Linienrichtung liegen, auch nicht einer Fahrt einer
anderen Variante (Vergleich über die Offsets der Vorlagefahrten). Dadurch:

- erzeugen zwei verschiedene Maßnahmen auf derselben Linie getrennte Fahrten mit eigenen Zeiten;
- fügt ein zweiter Zieltakt, der schon erreicht ist, keine Fahrten mehr hinzu;
- gilt eine **identische** Maßnahme (gleicher Typ, gleiche Varianten, gleicher Tag, gleiches
  Zeitfenster und gleiche Menge) als versehentliches Duplikat: Sie wird nicht gerechnet, die
  Oberfläche meldet es.

Die Prüfung auf doppelte Abfahrtsereignisse (`dupSkipped`) bleibt als Sicherung bestehen.
Vor 1.1.0 plante jede Maßnahme nur gegen den Originalfahrplan; identische Maßnahmen zählten Fahrten,
Kilometer und Stunden doppelt, die Abfahrten aber nur einmal (im Review bestätigt und behoben).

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
  Szenario den größten Zugewinn je zusätzlichem Euro bringt (Zielgröße: neu erschlossen am Tag oder
  neu ausreichend versorgt). Wirkung **und Kosten** werden für jede Kombination neu berechnet, damit
  sich überlappende Fahrten und Einzugsbereiche nicht doppelt auswirken. Bewertet werden nur
  Betriebskosten; szenarioweite Fix- und Infrastrukturkosten werden **einmal** vom Budget abgezogen.
  Maßnahmen mit unbekannten Kosten (z. B. Bedienung neuer Haltestellen, unbekannte Längen im
  km-Modell) werden nie ausgewählt und als „Kosten unbekannt“ gekennzeichnet. Die Budgetauslastung
  stammt aus der kombinierten Auswahl. Keine garantiert optimale Lösung.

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

**Unvollständige Kosten:** Die Bedienung hypothetischer Haltestellen hat keine Fahrweggrundlage,
ihre Betriebskosten sind unbekannt (`unknown: stop_service`). Ebenso Fahrten mit unbekannter Länge
im km-Modell (`km_unknown`). Dann ist der Betrag ein **bekannter Mindestwert** („≥ … unvollständig“)
oder „unbekannt“, Kennzahlen je Einwohner, Fahrt oder Abfahrt werden nicht berechnet, und die
Budgetheuristik wählt solche Maßnahmen nicht. Kilometerbasierte Beträge sind wegen der Luftlinie
immer als Untergrenze gekennzeichnet.

**Bezugsraum:** Fahrten, Abfahrten, Kilometer und Kosten gelten immer für die vollständigen Fahrten
einer Maßnahme. Ist ein Landkreis oder eine Gemeinde gewählt, beziehen sich Erschließung,
Versorgungsquote und neu erschlossene Einwohner auf dieses Gebiet; die Oberfläche weist darauf hin.
Kosten je neu erschlossenem Einwohner werden deshalb immer auf die Wirkung im gesamten VGI-Gebiet
bezogen.
Nicht abgebildet: Umläufe, Wende- und Pausenzeiten, Personal, Fahrzeugbeschaffung, Einnahmen.

## 7. Modellannahmen und bekannte Einschränkungen

- Vereinfachte Umlandregel (Abfahrten je Werktag), keine geprüften Fahrtenpaare.
- Luftlinienradien ab Zellmittelpunkt.
- Kilometer sind Luftlinie und damit immer eine Näherung und Untergrenze; bei Varianten über die
  Gebietsgrenze zusätzlich unvollständig.
- Die Gegenprüfung auf Kollisionen mit anderen Varianten nutzt die Offsets der jeweiligen
  Vorlagefahrt; einzelne reale Fahrten können abweichende Fahrzeiten haben.
- Keine Fahrgastzahlen, keine Nachfrage, keine Einnahmen.
- Neue Haltestellen werden nicht automatisch an Linien angebunden.
- Keine Prüfung von Straßen, Wendemöglichkeiten, Genehmigungen, Barrierefreiheit.
- Rufbusse und Bedarfsverkehre zählen wie in 2.1 nicht als reguläre Abfahrten.

## 8. Reproduzierbarkeit und Versionierung

- `python -m ingomob.cli transit --gtfs data/external/gtfs_vgi` erzeugt `oepnv.json` und das
  Simulator-Paket gemeinsam. Ein Demo-Lauf schreibt kein Paket.
- `meta.model_version` (Paketmodell, aktuell 1.1.0) und `meta.data_hash` (Hash über Zellen,
  Haltestellen und Varianten) werden mit jedem gespeicherten Szenario abgelegt. Maßnahmen speichern
  den stabilen Schlüssel ihrer Variante (`patternKey`, bei beiden Richtungen auch `twinKey`). Beim
  Laden wird über den Schlüssel zugeordnet, nie über die laufende Nummer. Gibt es die Variante in
  den aktuellen Daten nicht mehr, wird die Maßnahme deaktiviert und gemeldet; sie wird nie auf eine
  andere Linie übertragen.
- Szenarien lassen sich als JSON exportieren und importieren (`format: ingobility-scenarios`). Jede
  importierte oder gespeicherte Datei wird vollständig geprüft (Verkehrstag, Indikator, Radien,
  Gebiet und Gemeinde passend zueinander, Zeitfenster, Fahrtenzahl, Takt, Abfahrten, Radius,
  Koordinaten im Raum Ingolstadt, Kostensätze ≥ 0, höchstens 50 Maßnahmen und 100 Szenarien).
  Ungültige oder widersprüchliche Szenarien werden abgelehnt. Position, Gemeinde und Gebietstyp
  neuer Haltestellen werden aus den Koordinaten neu bestimmt, nicht aus der Datei übernommen.
- Die Fallstudien werden beim Export nach festen Regeln aus den Daten bestimmt:
  1. Sonntag Neuburg-Schrobenhausen: die Werktags-Busvariante, deren Halte ohne Sonntagsabfahrt die
     meisten Einwohner des Landkreises erreichen, die sonntags noch nicht erschlossen sind. Gezählt
     wird die Vereinigung der Einzugsbereiche, jede Zelle einmal (vor dem Review: Summe je Halt,
     also mit Doppelzählungen). Die Gegenrichtung wird nach derselben Regel gewählt. Ergebnis:
     Linie 430, beide Richtungen.
  2. Gemeinde mit der niedrigsten Werktags-Versorgungsquote (Schweitenkirchen, 20,2 %) und die
     Busvariante, die dort die meisten Halte unter Grenzwert bedient (Linie 9243). Die Steigerung
     auf 61,2 % gilt unter der vereinfachten Umlandregel (≥ 6 Abfahrten je Werktag); sie ist kein
     Nachweis einer leitlinienkonformen Bedienung mit Fahrtenpaaren. Die Fallstudie sagt das selbst.

## 9. Performance

Gemessen am 10.12.2026 auf dem Entwicklungsrechner (Windows 11, 18 logische Kerne):

| Schritt | Node 24 | Chromium 145 (Worker) |
|---|---|---|
| `prepare` (Indizes, Gitter) | 8–17 ms | – |
| Einstufung + Abdeckung Ausgangszustand | 11–19 ms | – |
| Fallstudie 1 auswerten | 15–16 ms | 8–11 ms (erste Anfrage 24–30 ms) |
| Beiträge (`parts`, 1 Maßnahme) | – | 22 ms |
| Sensitivität (alle Varianten) | – | 65–68 ms |
| Budget, 2 Maßnahmen (kombinierte Neuberechnung) | – | 52 ms |
| Worker starten und Paket laden | – | 36 ms aus dem Browser-Cache, 947 ms ohne Cache (lokaler Server) |

Gemessen vor und nach dem Review (Engine 1.0.0 und 1.1.0); die Kollisionsprüfung über Varianten
ändert die Rechenzeit nicht messbar. Der erste Abruf des Pakets hängt von der Verbindung ab (0,48 MB komprimiert). Andere Rechner
liefern andere Werte; die Zahlen sind keine Zusage.

## 10. Testabdeckung

| Test | Prüft |
|---|---|
| `tests/sim/engine.test.mjs` (38 Tests, Node) | identische Maßnahmen zählen einmal; getrennte Maßnahmen auf derselben Linie ohne gemeinsame Startzeiten; erreichter Zieltakt fügt nichts hinzu; keine Kollision mit Abfahrten anderer Varianten; Haltestellenbedienung macht Kosten unvollständig; unbekannte Länge ≠ 0 km; km-Kosten als Untergrenze; Fixkosten im Budget einmal; Budget wählt keine Maßnahmen mit unbekannten Kosten; leeres Szenario = Ausgangswerte; null Fahrten = null Wirkung; keine Doppelzählung bei überlappenden Radien; Haltestelle ohne Bedienung ohne Wirkung; mehr Fahrten an versorgten Halten ohne neue Einwohner; Sonntag ändert Werktagsquote nicht; Stadt-/Umland- und Bus-/Bahnradien; Gemeindezuordnung über Grenzen; Fahrten ≠ Abfahrten; doppelte Ereignisse; fehlende Kostensätze ≠ 0; keine Doppelzählung km/h; ungültige Eingaben; Zeiten nach Mitternacht; Kombination; Reproduzierbarkeit; Budget; reale Ausgangswerte und Fallstudien |
| `tests/test_scenario.py` (pytest) | Betriebstage, Paketversion und Lizenzen, Längen nie 0 km, stabile und eindeutige Variantenschlüssel, Fallstudienauswahl mit eindeutig gezählten Einwohnern, Python-Referenz reproduziert die Ausgangswerte, eine Abfahrt je Fahrt und Halt, Node-Tests, **Abgleich JavaScript gegen Python** für beide Fallstudien |
| `tests/e2e/ingobility.e2e.mjs` (Playwright) | Simulator lädt, Ausgangswerte, Fallstudie 1 mit Bezugsraum-Hinweis und km-Untergrenze, Duplikat zählt einmal, Fallstudie 2 nennt die vereinfachte Regel, Haltestellenkosten unvollständig statt 0 €, ungültiger Import abgelehnt, veraltetes Szenario nicht auf andere Linie übertragen, Kosten erst nach Eingabe, Validierung, Haltestelle per Kartenklick ohne Kartendienst, Speichern/Vergleich/JSON-Export/-Import, Sensitivität, Budget, Englisch, Smartphone-Layout |
| `tests/test_frontend.py` | Modulregistry (Simulator ist live), Texte DE/EN vollständig und mit gleichen Platzhaltern |

Getestete Browser: Chromium und Microsoft Edge. Firefox und WebKit waren nicht installiert,
Safari lässt sich unter Windows nicht testen.
