# Reporting Center: Validierung

Stand: 12.12.2026, Branch `feature-reporting-intelligence` (lokal, nicht gepusht),
Basis `17effc1ab629b969c79d50456f18ca89f718ee27` (eingefrorener Stand von PR #17).
Geprüft unter Windows 11, Python 3.12, Node 24, Playwright mit Chromium und Microsoft Edge.

## Ergebnisse

| Prüfung | Ergebnis |
|---|---|
| Engine, synthetisch und reale Daten (`node tests/report/engine.test.mjs`) | 22 von 22 |
| Python-Gegenrechnung und Modulverträge (`tests/test_reporting.py`) | 9 von 9 |
| Gesamte Python-Suite (`scripts/qa_snapshot.py`, enthält Engine- und Browser-Tests) | 241 von 242, 1 planmäßig übersprungen (Live-Quellen) |
| Browser-Tests (`tests/e2e/ingobility.e2e.mjs`, Chromium und Edge) | alle bestanden im Gesamtlauf, davon 9 neu für das Reporting je Browser |
| `ruff check src tests scripts` | ohne Befund |
| `node scripts/build_landing.mjs --check` | Einstiegsseite aktuell |
| Zentrale Fachdaten gegenüber `17effc1` | unverändert (`git diff` ohne Änderung an `oepnv.json`, `gemeinden.geojson`, `acc/acc.json`, `dq/dq.json`, `rt/rt.json`, `tt/tt.json`, `sim/ingobility_sim.json`) |

In einem ersten Einzellauf der Browser-Tests ist der bestehende Test „lazily loaded charts all
appear while scrolling“ in Chromium nach 342 s abgelaufen (in Edge bestanden, 15 s). Er betrifft
kein Reporting-Modul; im anschließenden Gesamtlauf bestand er. Ursache war vermutlich die
gleichzeitige Last auf dem Rechner.

## Was die Tests absichern

| Anforderung | Test |
|---|---|
| Berichtsgenerierung | alle drei Typen auf realen Daten mit Summary, KPIs, Diagrammen, Tabellen, Quellen, Einschränkungen, Datenständen; Platzhalter in DE und EN aufgelöst |
| Kennzahlenkonsistenz | VGI-Summen = veröffentlichte KPIs (72.095 / 33.215 / 15.760 Abfahrten, 1.635 Haltestellen, 329 mit Defizit, 191 Linien, 493.986 Einwohner, 66.426 ohne Versorgung); Kreise = Summe ihrer Gemeinden |
| Unabhängige Gegenrechnung | Python rechnet Gebietsvergleich, Gemeinderanking, Versorgungslücken und Fußwegwerte aus den Exporten nach und vergleicht mit der JS-Ausgabe |
| Bevölkerungsgewichtung | synthetischer Fall mit > 5 Pp. Abstand zwischen gewichtetem und ungewichtetem Mittel |
| Keine Doppelzählung | Einwohner der Gemeinden = Kreise = VGI-Gebiet |
| Bevölkerungsstand | je-1.000-Werte einheitlich auf Zensusgitter; Test, dass das Exportfeld mit amtlicher Zahl nicht übernommen wird |
| Gebietsauswahl | Landkreis- und Gemeindebericht über die Auswahlfelder, URL-Zustand, 18 Gemeinden im Ranking Neuburg-Schrobenhausen; kein stiller Standardkreis |
| Verkehrstagsfilter | Sonntag ändert Abfahrten (72.095 → 15.760), die Versorgungsquote (Mo–Fr) bleibt |
| Luftlinie/Fußweg | Kennzahlenschicht liest keine `air_*`-Felder |
| CSV/JSON | CSV mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) und Rohzahlen; Bericht als JSON mit Konfiguration; Tabellen-Schnittstelle mit allen Tabellen |
| Druck | Druckmedium blendet Navigation, Kopfzeile, Konfiguration und CSV-Schaltflächen aus; Bericht sichtbar; Berichtslogo mit eigener Verlaufs-ID |
| Fehlende Daten | ohne `acc.json`: Hinweis und „–“, keine Null; ohne `dq.json`: keine DQ-Tabelle, Hinweis; ohne Fahrplanexport: kein Bericht |
| Ungültige Konfiguration | geplanter Typ, unbekannte Gemeinde: Fehlermeldung, kein anderer Bericht |
| Sprachwechsel | Bericht vollständig auf Englisch, keine deutschen UI-Texte (Quellenzitate bleiben im Original) |
| Responsive | kein Seitenüberlauf bei 320 px für drei Berichtsansichten, 720 × 450 (200 %) für den Landkreisbericht |
| Reproduzierbarkeit | gleiche Konfiguration und Daten ergeben ein identisches Berichtsmodell |
| Reinheit der Engine | keine DOM-, Netz- oder Speicherzugriffe in den reinen Schichten |

## Referenzwerte (Abgleich mit früheren Releases)

| Wert | Bericht | Herkunft |
|---|---|---|
| Versorgungsquote VGI 86,6 %, ohne Versorgung 66.426 | Managementbericht | Executive Dashboard 2.1 |
| Sonntagsangebot Neuburg-Schrobenhausen 3,2 %, Sonntagserschließung 19,7 % | Landkreisbericht | Executive Dashboard, Fallstudie 1 |
| Schweitenkirchen 20,2 % | Gemeindesteckbrief | Gemeindevergleich, Fallstudie 2 |
| Fußweg Sonntag Modell-Obergrenze 96,6 % | Managementbericht (Sonntag) | Erreichbarkeit 2.7 |

## Visuelle Prüfung

Screenshots und PDF-Beispiele in `docs/reporting/img/`, erzeugt mit `scripts/report_shots.mjs`:

- Berichtsübersicht und drei Berichtstypen bei 1920 × 1080 (`report_*_1920.png`), Landkreisbericht auf Englisch
- Gemeindesteckbrief bei 390 × 844
- Druckdarstellung je Berichtstyp (`print_*_a4.png`) und PDF über die Druckengine von Chromium (`bericht_*.pdf`)

Beim Durchsehen korrigiert: Verkehrstagsdiagramm als horizontale Balken statt eines fast
leeren Säulendiagramms; Berichtslogo im Druck (die Verlaufs-ID lag im ausgeblendeten
Sidebar-Logo); Zahlen mit Einheit in Drucktabellen ohne Zeilenumbruch; doppelte
Quellenangaben zusammengeführt, Kartenkachel-Nachweis entfernt (Berichte enthalten keine Karte).

## Nicht geprüft

- Firefox und WebKit (nicht installiert), Safari (unter Windows nicht möglich).
- Druck aus anderen Browsern als Chromium/Edge; Seitenumbrüche können dort abweichen.
- Screenreader-Bedienung der Berichtsvorschau (manuell offen).
- GitHub-Actions-CI: der Branch ist nicht gepusht.
