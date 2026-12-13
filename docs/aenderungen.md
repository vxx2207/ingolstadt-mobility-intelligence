# Was geändert wurde und warum

Gesprächsleitfaden zum Branch `feature/vgi-oepnv-echtdaten`.

## In 30 Sekunden

Die erste Fassung war eine Demo auf synthetischen Daten. Ihr ÖPNV-Teil hätte mit echten Fahrplänen
gar nicht funktioniert: Er erwartete erfundene Kalender-IDs, verstand keine Uhrzeiten nach Mitternacht
und mischte beide Fahrtrichtungen. Jetzt gibt es eine eigene ÖPNV-Schicht, die den deutschlandweiten
DELFI-Fahrplan auf das VGI-Gebiet zuschneidet und das Angebot an den Grenzwerten der bayerischen
Leitlinie misst. Jede Zahl ist als Plan-, Mess- oder Prognosewert gekennzeichnet und mit Quelle und
Seite belegt. Die simulierten Teile sind sichtbar abgetrennt.

## Die sechs Fehler: Was war falsch, was ist jetzt, wie ist es belegt

| # | Vorher (im Code bestätigt) | Jetzt | Test |
|---|---|---|---|
| 1 | **Live-Modus brach ohne Verkehrs-CSV ab.** `LiveSource.materialise()` lud Wetter, Ladesäulen und GTFS herunter und warf dann einen Fehler, bevor irgendetwas gespeichert war. Zusätzlich schrieb der Live-Modus nie die Detektor- und Haltestellen-Zuordnung, das Warehouse wäre also auch mit CSV gescheitert. | Jede Datenquelle wird geschrieben, sobald sie da ist. Fehlt die Verkehrs-CSV, steht das im Manifest; nur das Verkehrs-Warehouse stoppt mit Hinweis. `ingomob transit` braucht nur GTFS. | `test_live_mode_without_traffic_still_writes_transit_inputs`, `test_transit_runs_without_any_traffic_data`, `test_traffic_warehouse_does_not_need_gtfs` |
| 2 | **SQL filterte auf `service_id = 'weekday'`.** Das gibt es nur im Demo-Generator. `calendar_dates.txt` wurde nicht gelesen. DELFI setzt in `calendar.txt` alle Wochentage auf 0 und legt jeden Verkehrstag als Ausnahme ab: Die alte Logik hätte **null** Fahrten gefunden. | Verkehrstage = Wochenmuster aus `calendar.txt` plus Zusätze minus Streichungen aus `calendar_dates.txt` (`sql/transit/10_core.sql`, Tabelle `t_service_days`). | `test_calendar_dates_only_feed_has_service_days`, `test_calendar_dates_removal_is_honoured` |
| 3 | **Uhrzeiten über 24:00.** `CAST(departure_time AS TIME)` scheitert an „25:10:00“ (in GTFS erlaubt: Fahrt nach Mitternacht, gehört zum Vortag). DELFI schreibt außerdem „7:23:00“ ohne führende Null. | Zeiten werden in Sekunden seit Betriebstagbeginn umgerechnet (Makro `gtfs_secs`); 24:10 ist 87.000 s und bleibt beim richtigen Betriebstag. | `test_times_past_midnight_are_kept_and_ordered`, `test_non_padded_hours_parse` |
| 4 | **Takt mischte beide Richtungen.** `LAG(...) PARTITION BY route_id` legte Hin- und Rückfahrten in eine Reihe: Zwei 30-min-Richtungen mit 5 min Versatz ergaben „5 und 25 min“. Außerdem nahm der Code an, dass jede Fahrt mit `stop_sequence = 1` beginnt (DELFI beginnt bei 0). | Takt je Linie **und** Richtung (`direction_id`, ersatzweise Fahrtziel), gemessen an einer festen Referenzhaltestelle (die meistbediente der Richtung). Eine Schleife über zwei Steige derselben Haltestelle zählt einmal. | `test_headway_is_computed_per_direction` (15 und 30 min statt Mischwert), `test_loop_through_two_platforms_counts_once` |
| 5 | **Fester Zeitraum 01–06/2025** in `dim_date`, Feiertagsliste und Demo-Kalender. | `dim_date` reicht genau über die Daten; Feiertage werden für jedes Jahr berechnet (Osterformel, `holidays.py`). Die ÖPNV-Stichtage werden aus dem Feed abgeleitet. | `test_calendar_span_is_derived_from_the_data`, `test_holidays_are_computed_for_any_year`, `test_stichtage_come_from_the_feed_not_2025` |
| 6 | **Umland-Haltestellen in Ingolstädter Stadtteilen.** `_nearest_district()` ordnete jeden Punkt dem nächsten von zehn erfundenen Stadtteil-Mittelpunkten zu, ohne Abstandsgrenze: Gaimersheim landete in einem Ingolstädter Bezirk. | Haltestellen erhalten ihren Kreis aus der DHID (`de:09176:…` = Lkr. Eichstätt). Ladesäulen werden nur im Stadtgebiet abgefragt; einem Bezirk werden Punkte nur zugeordnet, wenn sie in einem echten Bezirkspolygon liegen. | `test_umland_halt_keeps_its_own_kreis`, `test_umland_point_is_not_put_into_a_city_district`, `test_charging_query_is_limited_to_the_city_area` |

## Neue Bausteine

1. **`gtfs_region.py` / `ingomob gtfs-extract`:** Der DELFI-Feed hat 71 Mio. Haltereignisse
   (4,4 GB). Er wird blockweise direkt aus der ZIP gelesen, ohne Entpacken, weil auf dem Laufwerk nur
   9 GB frei waren. Zwei Durchläufe: Erst die Fahrten finden, die im Gebiet halten, dann diese
   Fahrten vollständig übernehmen, damit der echte Endhalt bekannt ist.
2. **`transit_build.py` + `sql/transit/`:** Kalender, Zeiten, Haltestellen und Kreise, Stichtage,
   Marts je Linie/Richtung, Haltestelle und Kreis.
3. **`transit_quality.py`:** Grenzwerte mit Quelle und Seite, Einstufung je Haltestelle,
   Einwohnerbezug je Kreis.
4. **`transit_export.py`:** `dashboard/oepnv.json` (Daten der Startseite `index.html`) und `reports/oepnv_bericht.md`.
   Ein Demo-Lauf schreibt nur `oepnv_simuliert.json`, nie die echte Datei.
5. **`scripts/abgleich_fahrplan.py`:** Stichprobe gegen VGI-PDF-Fahrpläne.
6. **`population.py` / `ingomob einwohner`:** schneidet das Zensus-2022-Gitter (100 m) auf das
   VGI-Gebiet zu, ordnet jede Zelle über die Gemeindegrenzen zu und zählt, wie viele Einwohner
   eine ausreichend bediente Haltestelle in Gehweite haben (KD-Baum, Luftlinie, Meter in UTM32).

## Ingobility 3.1: Reporting Center

- **Neu:** Ansicht „Reporting Center“ (`#/berichte`) mit Management-, Landkreis- und Gemeindebericht;
  Konfiguration von Typ, Gebiet und Verkehrstag in der URL.
- **Reporting Engine** in sieben Schichten (`dashboard/assets/js/report/`): Datenbeschaffung, Kennzahlen,
  Prüfregeln, Konfiguration, Vorlagen, Darstellung/SVG, Export. Details: `docs/reporting/`.
- **Kennzahlenprüfung:** Die je-1.000-Felder des Exports nutzen auf Kreisebene die amtliche Einwohnerzahl
  (31.12.2025), auf Gemeindeebene das Zensusgitter (15.05.2022). Das Reporting rechnet alle je-1.000-Werte
  einheitlich mit dem Zensusgitter und weist den Stand aus. Die Exportdaten selbst sind unverändert.
- **Druck:** eigenes `@media print` (A4, keine Bedienelemente, keine Umbrüche in Karten und Zeilen).
- **Exporte:** CSV mit Kontextspalten, JSON mit Konfiguration, Tabellen-Schnittstelle `ingobility-report-tables` 1.0.0.
- **Version 3.1.0**; Einstiegsseiten mit der neuen Versionsnummer neu erzeugt.
- **Tests:** `tests/report/engine.test.mjs` (25), `tests/test_reporting.py` (9, mit Python-Gegenrechnung),
  10 neue Browser-Tests je Browser (darunter der Zustandsvertrag der Berichtskonfiguration).
- **Übertragung auf 3.0 (`b816286`):** Berichtskonfiguration folgt dem gewünschten Zustand der URL; Details in
  `docs/reporting/REPORTING-3.1-UEBERTRAGUNG-B816286.md`.

## Ingobility 3.0: Produktauftritt, Designsystem und Detailmodule

- **Branding:** eigenes Logo, Wortmarke und Favicon; lokale Schriften (OFL); Palette Donau-Petrol, Navy, Terracotta.
- **Einstiegsseite** `dashboard/start/` (DE/EN):
  - statisch und aus den Exporten generiert;
  - Fallstudien mit derselben Simulations-Engine nachgerechnet;
  - die Projektadresse ohne `#` führt hierher.
- **Executive Dashboard nach Mockup und Review:**
  - Hero etwa 30 % niedriger, KPI-Karten etwa 40 % kompakter;
  - Karte und Erkenntnisse im ersten Bildschirm;
  - Haltestellen nach drei Kategorien (1.306 erfüllt, 312 unter Grenzwert, 17 ohne Werktagsabfahrt, zusammen 329 mit Versorgungsdefizit).
- **Detailmodule:**
  - Modulkopf mit Icon, Kontextleiste, kompakte KPIs, Tabellen, Filter, einklappbare Kartenlegende und geschlossenes Ebenenmenü;
  - Simulator mit Ergebnishierarchie (zwei Hauptkennzahlen, acht Nebenkennzahlen) und lesbarer Konfiguration;
  - Datenpipeline ohne Überlauf;
  - Netzabdeckung: Anteil unter Grenzwert ausdrücklich auf bediente Haltestellen bezogen.
- **Smartphone:** kompakter Hero, KPI-Karten zweispaltig, Tabreihen mit sichtbarem Scrollhinweis, Kartenlegende unter der Karte.
- **Korrekturen:**
  - Kartenaufrufe serialisiert: kein „Style is not done loading“ mehr im Simulator;
  - Plotly lädt nur für Ansichten mit Diagrammen und erst nach dem ersten Bild;
  - der Accessibility-Batch startet nicht mehr bei Pushes auf `main`.
- **README-Zahlen:**
  - 44 Prüfregeln, davon 42 ausgeführt (24 ohne Befund, 18 mit Befund), 2 nicht ausführbar;
  - Sonntags-Modell-Obergrenze 96,6 %.

## Ingobility 2.0: Enterprise-Oberfläche (`dashboard/`)

Die lange, redaktionelle Einzelseite ist durch eine Application Shell ersetzt: dunkle, einklappbare
Sidebar mit fünf Bereichen, Kopfzeile mit Breadcrumb, globalen Filtern, Datenstand und
Sprachumschaltung, darunter je Modul eine eigene Ansicht. Die Fachlogik (Python, SQL) ist unverändert.

- **Executive Dashboard:** sechs KPI-Karten (Versorgungsquote, Haltestellen, Linien, Abfahrten,
  Einwohner ohne ausreichende Versorgung, unterversorgte Haltestellen) mit Tooltip zu Definition und
  Quelle, Datenart-Kennzeichnung und Mini-Diagramm; Karte mit Choroplethen je Gemeinde; Angebot nach
  Verkehrstag; Gemeinderanking mit Abweichung zum VGI-Durchschnitt; Erkenntnisse; Prüfempfehlungen
  mit getrenntem Befund und Empfehlung; Datenbasis und Belastbarkeit.
- **Analysemodule:** Netzabdeckung, Liniencontrolling (Takt, Betriebszeiten, Tagesprofil,
  Verkehrstagsvergleich, Prüfhinweise), Haltestellenanalyse (Register, Stammdaten, Karte),
  Gemeindevergleich (Ranking, Profil, Vergleich bis fünf Gemeinden), Verkehrsangebot (Tageszeit,
  Taktklassen, Sonntagsverkehr), Versorgungslücken.
- **Data Quality Center:** Testprotokoll (`scripts/qa_snapshot.py` → `dashboard/qa.json`),
  Datenprüfungen mit Regel und Ergebnis (beim Laden neu berechnet), Feed-Vollständigkeit,
  Datenaktualität, Quellenabgleich, bekannte Einschränkungen. Die Testanzahl wird ausdrücklich nicht
  als Datenqualität dargestellt.
- **Geplante Module** (Szenario-Simulator, Echtzeit, Stammdaten, Fahrplanänderungen, Erreichbarkeit,
  Wirtschaftlichkeit, Einnahmeaufteilung) stehen mit Phase und dem Hinweis „Geplant · nicht
  implementiert“ in der Navigation. Ihre Seiten zeigen Zielbild und Datenbedarf, keine Zahlen.
- **Neue Daten im Export:** `stunden` (Abfahrten je Stunde, Kreis und Verkehrstag) aus der neuen
  Tabelle `mart_t_kreis_hour`. Die Stundenwerte summieren sich exakt auf die Abfahrten je
  Verkehrstag (Test in `tests/test_transit.py`, Prüfung im Data Quality Center).
- **Designsystem:** eigene Palette (Navy, Blau, Grün; keine offiziellen VGI-Farbwerte, kein VGI-Logo),
  eigenes Logo, Systemschrift mit Inter-Fallback-Kette, tabellarische Ziffern, Radien 6–10 px,
  eigene Linien-Icons als SVG. Karten nutzen Blau/Orange statt Grün/Rot (farbfehlsichtig lesbar).
- **Sprache:** sachlich und fachlich statt umgangssprachlich; alle Texte in
  `dashboard/assets/i18n/de.json` und `en.json` mit identischen Schlüsseln.

### Technische Entscheidungen

- **Kein Framework, kein Build:** Die Anwendung liest einen fertigen Export. ES-Module reichen für die
  Modularisierung; GitHub Pages liefert sie direkt aus. Ein Framework hätte Build-Kette und
  Abhängigkeiten gebracht, ohne fachlichen Mehrwert.
- **Lazy Loading:** Ansichten werden erst beim Aufruf geladen, Plotly (lokal, 4,4 MB) nach der Shell,
  Diagramme erst beim Sichtbarwerden gezeichnet, Gemeindegrenzen nur für Karten.
- **Karte:** Haltestellen erscheinen erst ab Ortsebene oder nach Auswahl einer Gemeinde, damit die
  Übersicht beim Laden lesbar bleibt (zoomabhängige Darstellung statt Clustering, weil Clustering
  die Einstufungsfarben verdecken würde).
- **Deep Links:** Ansicht, Verkehrstag, Kreis und Auswahl stehen in der URL. Links der Vorversion
  (`#tag=…&kreis=…&gem=…`) werden auf die neuen Seiten umgeleitet, `oepnv.html` bleibt Weiterleitung.
- **Tests ohne Browser:** `tests/test_frontend.py` prüft Registry gegen Ansichten, DE/EN-Parität,
  Platzhalter, Importe gegen Exporte, verwendete Datenschlüssel, fehlende externe Skripte und dass
  geplante Module nie als Datenansicht registriert sind.
- **Entwicklungsserver:** `ingomob serve` nutzt jetzt einen Thread-Server, weil die Anwendung viele
  Module parallel lädt.

## Ingobility 2.1: Feinschliff und Kennzahlen-Integrität

- **Versorgungsquote nur für Werktage:** Die Berechnung in `population.py` nutzt die Einstufung am
  Werktag, weil die Leitlinie nur Werktags-Grenzwerte kennt. Bisher blieb die Quote beim Wechsel
  auf Samstag oder Sonntag unverändert stehen, ohne Hinweis. Jetzt tragen Versorgungsquote,
  Einwohner ohne ausreichende Versorgung und unterversorgte Haltestellen die Kennzeichnung
  „Werktag“; bei Samstag oder Sonntag erklärt ein Hinweis auf der Kennzahlenkarte, dass es ein
  Werktagswert ist. Tabellenköpfe und Legenden nennen „(Mo–Fr)“ bzw. „(Werktag)“.
- **Neue Kennzahl „Erschließung je Verkehrstag“:** Anteil der Einwohner mit einer Haltestelle im
  NVP-Radius, an der am jeweiligen Stichtag mindestens eine Abfahrt stattfindet (Werktag 92,1 %,
  Samstag 76,7 %, Sonntag 59,4 %; Lkr. Neuburg-Schrobenhausen sonntags 19,7 %). Bewusst einfach
  und als eigene Kennzahl gekennzeichnet; eine Wochenend-Versorgungsquote wäre ohne Grenzwerte
  nicht belastbar. Werktag entspricht exakt der bisherigen Erschließung (Konsistenzprüfung).
  Umsetzung: Parameter `dep_col` in `coverage()`, Felder `anteil_bedient_pct_{werktag,samstag,sonntag}`
  auf Gebiets-, Kreis- und Gemeindeebene, Test in `tests/test_population.py`.
- **Datenart „Modell“:** Versorgungsquote, Erschließung und Lücken heißen nicht mehr
  „Messwert + abgeleitet“, sondern „Modell“ (aus gezählten Einwohnern und Soll-Fahrplan nach
  festen Regeln berechnet, keine gemessene Versorgungsqualität).
- **Navigation:** Nicht implementierte Module stehen nicht mehr in der Sidebar, sondern auf der neuen
  Seite *Roadmap* (Phase 1 umgesetzt, Phasen 2–7 mit Ziel, Umfang und Datenbedarf). Die
  Modulregistry und die Einzelseiten bleiben erhalten.
- **Executive Dashboard:** kompaktere KPI-Karten (sechs nebeneinander ab 1360 px), Karte,
  Verkehrsangebot und Erkenntnisse in einer Zeile ab 1600 px; bei 1920 × 1080 ohne Scrollen
  sichtbar. Darunter Gemeindevergleich und Datenbasis.
- **Karte:** fünf feste Klassen statt Farbverlauf (unter 50 %, 50–70 %, 70–80 %, 80–90 %, ab 90 %),
  Orange unterhalb, Blau oberhalb von 80 %; in der Legende als eigene Einteilung gekennzeichnet.
  Versorgungslücken als dunkle Punkte bei abgeschwächten Flächen, Bahnhalte als Ring. Der
  Kartenausschnitt passt sich der tatsächlichen Kartengröße an.
- **Fehler behoben:** Waren die OpenStreetMap-Kacheln nicht erreichbar, wartete die Karte auf den
  Kartendienst, und Legende und Klicks wurden nie eingerichtet. Außerdem löste die Größenanpassung
  nach einem Seitenwechsel Fehlermeldungen aus. Beides ist behoben und durch Browser-Tests abgedeckt.
- **Browser-Tests:** `tests/e2e/ingobility.e2e.mjs` (16 Prüfungen je Browser), gestartet auch über
  `tests/test_e2e_browser.py`. Ergebnis: Chromium und Microsoft Edge bestanden; Firefox und WebKit
  nicht installiert, Safari nicht testbar (Windows).

## Ingobility 2.2: Mobility Scenario Simulator

- **Neues Modul *Szenario-Simulator*** (Strategische Planung), aktiv in der Navigation. Maßnahmen:
  Taktverdichtung (Fahrtenzahl oder Zieltakt 15/20/30/60/120 min oder eigener Wert), Wochenendverkehr
  (eine oder beide Richtungen), Betriebszeiten (frühere erste, spätere letzte Fahrt, bis 29:59) und
  neue Haltestellen (Kartenklick, Koordinaten, Bedienung, Radius). Mehrere Maßnahmen lassen sich
  kombinieren, duplizieren, ein- und ausschalten.
- **Simulation Engine** (`dashboard/assets/js/sim/`): reine Funktionen im Web Worker; Wirkung je
  Zelle, ohne Doppelzählung; isolierte und marginale Beiträge; Sensitivität; Greedy-Budgetheuristik.
- **Datenpaket** `dashboard/sim/ingobility_sim.json` aus `src/ingomob/sim_export.py`
  (22.649 Zellen, 1.635 Haltestellen, 1.680 Fahrwegvarianten), versioniert über Modellversion und
  Datenkennung; wird mit `ingomob transit` erzeugt und erst beim Öffnen des Simulators geladen.
- **Kostenmodell** mit Kilometer-, Stunden- oder kombiniertem Ansatz; alle Sätze sind
  Benutzerannahmen, fehlende Sätze ergeben keinen Betrag.
- **Szenarienvergleich** mit lokaler Speicherung, Versionsprüfung und JSON-Export/-Import; der
  Vergleich warnt, wenn Verkehrstag, Indikator oder Gebiet nicht zusammenpassen.
- **Zwei Fallstudien**, regelbasiert aus den Daten gewählt (Sonntag im Lkr. Neuburg-Schrobenhausen,
  Taktverdichtung in Schweitenkirchen); die Ergebnisse entstehen in der Simulation.
- **Prüfung:** leeres Szenario = Ausgangswerte (86,6 %, 92,1/76,7/59,4 %, 0 abweichende Einstufungen
  bei 1.635 Haltestellen); 29 Engine-Tests auf synthetischen Daten und echten Daten; unabhängige
  Python-Referenz (`src/ingomob/scenario.py`) liefert für beide Fallstudien dieselben Werte;
  Browser-Tests für den Simulator (Chromium, Edge).
- **Bestehende Kennzahlen unverändert.** Die Ausgangswerte aus 2.1 werden nur gelesen und reproduziert.
- **Gefunden und behoben:** Zwei Diagramm-IDs kollidierten mit den Auswahlfeldern; der Stopp-Editor
  lehnte Haltestellen ab, wenn die Werktagsabfahrten unter den Standardwert für 6–21 Uhr gesenkt
  wurden; mit gesperrten Kartenkacheln reagierte die Karte nicht auf Klicks.
- Technische Dokumentation: [`docs/simulation_engine.md`](simulation_engine.md).

### 2.2: Abschließendes Review vor dem Merge

| # | Befund | Bestätigt? | Korrektur | Test |
|---|---|---|---|---|
| 1 | PR #11 (Achsenbeschriftungen) fehlte im Simulator-Branch | ja | Branch von #11 in den Simulator-Branch gemergt (nicht nach `main`), Konflikt in den Sprachdateien als Vereinigung gelöst; Simulator nutzt die zweizeiligen Kreislabels | Browser-Tests |
| 2 | Kombinierte Maßnahmen planten nur gegen den Originalfahrplan | ja: zwei identische Maßnahmen ergaben 6 statt 3 Fahrten (km und Stunden doppelt, Abfahrten einfach); ein zweiter Zieltakt fügte 23 weitere Fahrten hinzu; eine andere Variante derselben Linie konnte ein vorhandenes Abfahrtsereignis duplizieren | Planung gegen Fahrplan **und** bereits simulierte Fahrten; Kollisionsprüfung an gemeinsamen Halten auch über Varianten; identische Maßnahmen als Duplikat gemeldet und einmal gezählt | 4 neue Engine-Tests, Browser-Test |
| 3 | Bedienung neuer Haltestellen erschien als 0 € | ja | Kosten mit unbekannten Bestandteilen sind „≥ … unvollständig“ oder „unbekannt“; keine Werte je Einwohner | Engine- und Browser-Test |
| 4 | Budget zählte Fixkosten je Maßnahme, Kosten isoliert summiert | ja | Fixkosten einmal vom Budget abgezogen; Kosten und Wirkung je Kombination neu berechnet; Auslastung aus der kombinierten Auswahl; Maßnahmen mit unbekannten Kosten nie gewählt | 2 Engine-Tests |
| 5 | Bezugsraum bei Kreis/Gemeinde unklar | ja: Kosten der ganzen Fahrten neben Wirkung nur im Gebiet | Hinweis im Simulator; Kosten je Einwohner immer auf die VGI-weite Wirkung bezogen und so beschriftet | Browser-Test |
| 6 | Luftlinie nur teilweise als Untergrenze gekennzeichnet; 8 Varianten mit 0,0 km | ja | Alle km-Werte mit „≥“ und Hinweis; unbekannte Länge = `null`, nie 0 km, macht km-Kosten unvollständig | Engine- und pytest-Test |
| 7 | Fallstudie 1: Auswahl summierte Einwohner je Halt (Doppelzählung); Fallstudie 2: Regelvorbehalt nur in der Doku | ja | Auswahl über die Vereinigung der Einzugsbereiche (jede Zelle einmal), Gegenrichtung nach derselben Regel; Fallstudie 2 nennt die vereinfachte Regel direkt. Neue Werte Fallstudie 1: 19,7 % → 35,4 %, +15.275 Einwohner, 602 Abfahrten (vorher 34,7 %, +14.597, 371); Fallstudie 2 unverändert | pytest-Test |
| 8 | Gespeicherte Szenarien referenzierten Varianten über die laufende Nummer | ja | stabiler Schlüssel je Variante; Zuordnung beim Laden nur über den Schlüssel, sonst Maßnahme deaktiviert; Importe vollständig geprüft, ungültige abgelehnt | pytest- und Browser-Tests |

Außerdem: Kurzmeldungen (Eingabefehler, Import) haben einen eigenen Bereich und werden nicht mehr von
der Neuberechnung überschrieben. Modellversion des Pakets 1.1.0, Engine 1.1.0.

## Ingobility 2.4: Enterprise Data Quality Center

- **Quality Engine** (`src/ingomob/dq/`): versionierter Regelkatalog (1.0.0) mit 36 Regeln in fünf
  Kategorien (Stammdaten, Fahrplandaten, Datenpipeline, Versorgung, Echtzeit), Implementierung in
  DuckDB-SQL auf dem GTFS-Auszug (alle Spalten als Text gelesen, damit fehlerhafte Werte sichtbar
  bleiben) und dem schreibgeschützt eingebundenen Warehouse. Export `dashboard/dq/dq.json`,
  `history.json`, `befunde.csv`; Regeldokumentation `docs/pruefregeln.md` wird mit erzeugt.
- **Klassifikation:** Datenfehler, statistische Auffälligkeit, Prüfhinweis, Versorgungsdefizit; Status
  „ohne Befund“, „mit Befund“, „nicht ausführbar“, „Ausführungsfehler“. Nicht ausführbar zählt nie als
  bestanden. Kein aggregierter Score (Begründung in der Oberfläche).
- **Kalibriert an den echten Daten:** Der im Feed häufige DHID-Zusatz „_G“ (527 Halte) wird gezählt,
  aber nicht gemeldet; Fernzüge und Fernbusse sind von der Betriebszeitregel ausgenommen; Lieferlücken
  je Unternehmen werden gegen das 90-%-Quantil gemessen, weil die Lücke von „Landkreis
  Neuburg-Schrobenhausen“ länger als die Hälfte des Zeitraums dauert und der Median sonst 0 wäre.
- **Echtzeit vorbereitet:** sieben Regeln (Aktualität, Matching, Abdeckung, Prognosen, gemeldete
  Ausfälle, Feed-Ausfälle, Abrufunterbrechungen) im Katalog, nicht ausführbar. Fehlende Meldungen
  werden ausdrücklich nicht als Ausfälle gewertet.
- **Oberfläche:** Data Quality Center mit Übersicht, Fehler-Explorer, Karte, Regelkatalog,
  Entwicklung, Maßnahmen; die bisherige Seite bleibt als Reiter „Tests & Abgleich“.
- **Review vor dem Merge (DQ-F11):** Je Zeitraum werden jetzt niedrigste und höchste Fahrtenzahl der
  auffälligen Tage ausgewiesen (vorher nur das Minimum unter dem Wort „höchstens“). Auffällige
  Verkehrstage und Kalenderspanne stehen getrennt; Treffer heißen „Verdacht“ und nennen Feiertage und
  Ferien als mögliche Erklärung. Die dokumentierten Schwellenwerte entsprechen der Berechnung (Median
  gesamt, 90-%-Quantil je Unternehmen und Wochentag, nur Wochentage mit Quantil ≥ 20, ab 3 auffälligen
  Tagen). Der Regressionstest zur Lieferlücke läuft auf einem synthetischen Warehouse statt auf den
  Echtdaten, damit eine korrigierte Lieferung keinen Testfehler auslöst.
- **Ressourcen:** DuckDB in Engine und Warehouse-Zugriff auf 3 GB und 2 Threads begrenzt
  (konfigurierbar). Prüflauf etwa 10 s, keine neuen Downloads.
- **Korrektur:** Das DELFI-Originalarchiv enthält `shapes.txt`; nur der regionale Auszug übernimmt die
  Datei nicht. Die Simulator-Dokumentation sagte bisher, der Feed habe keine Linienverläufe.

## Ingobility 2.3: Echtzeit-Monitoring

Auf Basis des Data Quality Centers (2.4) und der von Codex vorbereiteten Echtzeiterfassung.
App-Version 2.5.0, weil 2.4.0 bereits vergeben war.

- **Erfassung auf Anforderung:** `ingomob rt-collect` startet genau einen Abruf im separaten
  Collector (`INGOMOB_RT_HOME`); kein Server, kein Scheduler, keine Hintergrunderfassung.
  Zugangsdaten, Zertifikate und Rohfeeds bleiben dort.
- **Export:** `ingomob rt-export` aggregiert die lokale Historie nur lesend nach `dashboard/rt/`
  (Anzahlen, Anteile, Quantile, Lizenzhinweis CC BY-SA 4.0), keine Rohmeldungen.
- **Oberfläche:** neues Modul *Echtzeit-Monitoring* mit Übersicht, Verspätungsprognosen nach Linie,
  Unternehmen und Tageszeit, Ausfallmeldungen, Quellenvergleich GTFS.de/DELFI, Verlauf und Muster
  (Leerzustand bei zu wenigen Betriebstagen), Karte und Prüfregeln; CSV- und JSON-Export; DE und EN.
- **Datenarten:** neue Kennzeichen *Prognose* und *Statusmeldung*. Fehlende Meldungen sind keine
  Ausfälle; es gibt keine bestätigten Ist-Zeiten und keinen Live-Indikator.
- **Prüfregeln DQ-R01 bis R07** sind jetzt ausführbar (Katalog 1.1.0). R07 bleibt bei Erfassung auf
  Anforderung bewusst „nicht ausführbar“.
- **Kleine Stichproben:** Stunden mit weniger als 10 Fahrten und Halte mit weniger als 3 Fahrten
  werden nicht gezeichnet und ausgewiesen; sie bleiben im JSON.
- **Tests:** `tests/test_realtime.py` (synthetische Erfassungsdatenbanken), Browser-Tests für alle
  Reiter, Englisch, fehlende Exportdatei und Smartphone.

### 2.3: Review vor dem Merge (PR #14)

- **Fahrplanversionen:** Verknüpfungen mit Soll-Fahrten, Stop-Times und Haltestellen nur noch für
  Beobachtungen der archivierten Version; Prognosesprünge und Linien je Version. Ohne passenden
  Sollstand keine Abdeckungsquote (DQ-R03 nicht ausführbar).
- **Wiedergaben:** zählen nicht mehr als Abruf, Beobachtung, Betriebstag oder letzte Momentaufnahme.
- **Nicht ausführbar statt bestanden:** jede Echtzeitregel ohne Prüfgrundlage, insbesondere DQ-R04
  ohne zwei vergleichbare Feed-Stände; zusätzlich im Data Quality Center erzwungen (Katalog 1.1.1).
- **Aktualität:** Alter beim Abruf und heutiges Alter der Momentaufnahme getrennt; Hinweis
  „Historische Momentaufnahme“ ab einer Stunde.
- **Lizenz:** Bedingungen beider Angebote am 10.12.2026 geprüft und in `docs/echtzeit.md` belegt.
- **Tests:** acht synthetische Regressionstests in `tests/test_realtime.py`.

## Ingobility 2.6: Fahrplanänderungen (Timetable Change Intelligence)

Ursprünglich als 2.5 geplant; App-Version 2.6.0, weil 2.5.0 mit dem Echtzeit-Monitoring vergeben war.

- **Übernahme des Codex-Piloten** nach Prüfung in `src/ingomob/timetable/` (Archiv mit Prüfsummen,
  konservative Linien- und Haltestellenzuordnung, Vergleich je Tagespaar). Korrigiert: Python-3.10-
  Kompatibilität der Prüfsumme. Ergebnisse zeilengenau wie im Piloten.
- **`ingomob tt-export`:** drei Standardvergleiche zum Fahrplanwechsel am 13.12.2026, kompakter Export
  `dashboard/tt/` (JSON und CSV, CC BY 4.0).
- **Modul Fahrplanänderungen:** Übersicht, Linien, Haltestellen mit Karte, Takt und Betriebszeiten,
  Gemeinden und Kreise mit bevölkerungsgewichteter Erschließung, Lieferstände, Prüfregeln; DE und EN.
- **Strikte Trennung:** geplante Änderung, Lieferänderung, mögliche Lieferlücke, unsichere Zuordnung;
  betrieblich bestätigt ist nichts. Alle Qualitätswarnungen und fachlichen Hinweise des Piloten sind
  übernommen.
- **Data Quality Center:** Kategorie „Fahrplanänderungen“ mit DQ-C01 bis C04 (Katalog 1.2.0).
- **Tests:** 17 in `tests/test_timetable.py`, Browser-Tests für das Modul.

### 2.6: Review vor dem Merge (PR #15)

- **CSV-Exporte mit Kontext:** Alle herunterladbaren Tabellen tragen Vergleichsart, Tagespaar,
  Qualitätsstatus, Warnungen, Einordnung und den Hinweis „nur Sollfahrplan“; die Gebietstabellen
  enthalten die Werte vorher und nachher. Die CSVs in `dashboard/tt/` haben je Zeile Vergleich,
  Vergleichsart, Vergleichstyp und Nachweisstufe.
- **DQ-C04:** Ein fehlender Abgleichswert gilt als nicht prüfbar; ohne prüfbares Tagespaar ist die
  Regel nicht ausführbar (Katalog 1.2.1). Synthetischer Regressionstest.
- **Browser-Tests:** Prüfungen nach Sprach- und Vergleichswechsel warten auf die neu gezeichneten Texte.

## Ingobility 2.7: Erreichbarkeit (Accessibility Intelligence I)

- **Übernahme des Codex-Piloten** nach Prüfung in `src/ingomob/accessibility/`; 30 Pilottests unverändert.
- **Erweiterungen:** Verkehrstage, Zellprüfung an der Grenze des Haltestellenkatalogs, Luftlinie und
  Umwegfaktor, Gehgeschwindigkeiten, Aggregation mit Unter- und Obergrenze, 1-km-Quadrate.
- **Korrektur einer zu strengen Pilotregel:** Unklare Zugangsregeln halten eine Route nur noch zurück,
  wenn ein Weg über sie nach Luftlinien-Untergrenze kürzer sein könnte (ungeklärt in der Stichprobe 36 % → 18 %).
- **Workflow `accessibility.yml`:** manuell, Linux, Python 3.10, Stichprobe vor Flächenlauf, Validierung,
  Ressourcenmessung; nur validierte Aggregate werden zurückgeschrieben.
- **Modul Erreichbarkeit:** Übersicht, Karte, Gemeinden und Kreise, Gehgeschwindigkeiten,
  Problemgebiete und Barrieren, Gründe, Methodik und Lizenz, Prüfregeln; DE und EN.
- **Data Quality Center:** DQ-A01 bis A04 (Katalog 1.3.0). App-Version 2.7.0.
- **Review vor dem Merge (nur Darstellung und Export, kein neuer OSM-Lauf):** Luftlinie als feste
  Referenz bei 4,5 km/h gekennzeichnet; Filter nur in Reitern sichtbar, die sie verwenden; CSV-Metadaten
  nach tatsächlicher Tabellenlogik (feste Referenz oder nicht anwendbar); Obergrenze als konservative
  Modell-Obergrenze ohne Prognosecharakter benannt; `acc_gebiete.csv` mit Erläuterungsspalten.

## Entscheidungen, die man begründen können sollte

- **Warum DHID statt Gemeindegrenzen?** Die Haltestellen-ID enthält den amtlichen Kreisschlüssel.
  Das ist exakt, braucht keine Geodaten und keinen Download. Für Gemeinde- oder Bezirksebene
  bräuchte man Polygone (offen; siehe Grenzen).
- **Warum diese Stichtage?** Ein Normalwerktag ist üblich Di–Do außerhalb von Ferien und Feiertagen.
  Statt Ferienlisten von Hand zu pflegen, sucht die Regel den Fahrplan, der an den meisten Tagen gilt.
  Dabei fiel auf, dass der Feed ab 13.12. unvollständig ist. Deshalb zählen nur Tage mit mindestens
  95 % der aktiven Linien. Ohne diese Regel wäre der 12.01.2027 gewählt worden, und die Analyse hätte
  396 statt 329 „unterversorgte“ Haltestellen gemeldet (rund 20 % mehr), obwohl die Differenz aus
  Datenlücken stammt.
- **Warum der mildeste Grenzwert?** Die Leitlinie unterscheidet Raumkategorien, die den Haltestellen
  nicht zugeordnet sind. Mit dem mildesten Wert ist „unterversorgt“ eine Aussage, die für jede
  Kategorie stimmt. Der Preis: Es ist eine Untergrenze.
- **Warum Fernverkehr raus?** ICE, Nightjet und FlixBus sind kein ÖPNV und würden Haltestellen wie den
  Hauptbahnhof künstlich aufwerten. Rufbusse zählen getrennt, weil eine Fahrplanzeile dort keine
  garantierte Fahrt ist.
- **Kursintervall** = 15 Stunden geteilt durch (Abfahrten 6–21 Uhr / bediente Richtungen). Die erste
  Fassung teilte immer durch 2 und verdoppelte so das Intervall an Endhaltestellen; das ist korrigiert.
- **Takt erst ab 6 Abfahrten:** Ein Schulbus mit vier Fahrten im Abstand von 2 Minuten hat keinen
  „2-Minuten-Takt“.

## Rückfragen, die kommen könnten

- *„Sind das echte Fahrgastzahlen?“* Nein. Es sind Planwerte aus dem Soll-Fahrplan. Die letzte
  Fahrgastzählung in einer geöffneten Quelle ist von März 2014 (NVP 2017, S. 95).
- *„Warum DELFI und nicht der VGI-Feed?“* DELFI war vorgegeben und ist bundesweit einheitlich. Der
  VGI-Feed wäre die beste Gegenprobe; sein Download setzt die Zustimmung zu Nutzungsbedingungen voraus
  und ist deshalb noch nicht erfolgt.
- *„Wie sicher sind die Zahlen?“* Wochenendzählungen stimmen in der Stichprobe exakt mit den
  VGI-PDFs überein, werktags weichen sie um 1 bis 11 Abfahrten ab (`docs/abgleich_fahrplaene.md`).
- *„Wie viele Menschen sind unterversorgt?“* Mit den Radien des NVP 2017 haben 66.426 von 493.986
  Einwohnern (Zensus 2022) keine ausreichend bediente Haltestelle in Gehweite, mit den mildesten
  Leitlinien-Radien 22.108. Zwei Werte, weil die Radien eine Setzung sind; beide sind belegt.
- *„Warum Zensus 2022 und keine neueren Zahlen?“* Es gibt nichts Feineres oder Neueres: Das
  Statistikportal hat nur ein 1-km-Gitter zum 31.12.2021.
- *„Was ist noch simuliert?“* Verkehrsprognose und Ladestandorte, weil die Stadt keine offenen
  Zählschleifendaten veröffentlicht. Beides ist auf jeder Seite als „SIMULIERT“ markiert.

## Was offen ist

- Ingolstädter Stadtbezirke (keine offenen Bezirksgrenzen gefunden).
- Haltestellen jenseits der VGI-Grenze (MVV, VGN) für Randgemeinden mitzählen.
- Zuordnung der Haltestellen zu Raumkategorien der Leitlinie (braucht die Gebietsfestlegung des
  Aufgabenträgers).
- Gegenprobe mit dem VGI-eigenen GTFS-Feed.
- Ein neuer DELFI-Export, sobald die Lieferanten das Fahrplanjahr 2027 vollständig geliefert haben.
