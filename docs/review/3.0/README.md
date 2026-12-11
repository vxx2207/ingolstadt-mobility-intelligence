# Ingobility 3.0: visuelle Abnahme

Stand: freigegebene Designrichtung (Branding, Farben, Typografie, Titelfoto, Einstiegsseite) mit den
Review-Korrekturen am Executive Dashboard und der Überarbeitung aller Detailmodule.

Screenshots in `1920x1080/`, `1440x900/`, `1280x800/`, `390x844/`, insgesamt 65 Aufnahmen:
- Einstiegsseite, Executive Dashboard (Deutsch und Englisch), Erreichbarkeit, Szenario-Simulator, Data Quality Center, Demo: in allen vier Auflösungen.
- 14 weitere Detailmodule: bei 1440 × 900 und 390 × 844.
- Die geöffnete mobile Navigation.

Erzeugt mit `scripts/review_shots.mjs`; Kartenkacheln sind dabei blockiert. `shots.json` enthält je
Aufnahme den gemessenen horizontalen Überlauf, in allen 65 Aufnahmen 0 px.

## Abgleich mit dem Mockup

| Element im Mockup | Umsetzung | Abweichung und Grund |
|---|---|---|
| Dunkle Petrol-Seitenleiste mit Logo, Wortmarke, aktiver Pille | umgesetzt, eigenes Logo (Region, Linie mit Halten, Terracotta-Ziel) | sechs fachliche Gruppen, weil 19 Module erreichbar bleiben müssen |
| Hero mit Stadtfoto, Headline mit Terracotta-Akzent, zwei Aktionen | Einstiegsseite groß, Dashboard kompakt (Review: −30 %), Foto rechts mit weichem Übergang | Titelfoto „Donau mit Neuem Schloss“ (DALIBRI, CC BY-SA 4.0, Wikimedia Commons, Ausschnitt), freigegeben als Option A; Namensnennung am Bild. Auf dem Smartphone zeigt das Dashboard das Foto nicht (Ladezeit) |
| Vier KPI-Karten, die in den Hero ragen | Einwohner, Haltestellen, Linien, Versorgungsquote; kompakt mit gestapeltem Balken bzw. Tagesfeldern | „98,5 % Betriebszuverlässigkeit“ entfällt: keine Ist-Daten. Haltestellen in drei Kategorien: 1.306 erfüllt, 312 unter Grenzwert, 17 ohne Werktagsabfahrt |
| Große Karte mit Legende und Ring | Versorgungsquote je Gemeinde, Haltestellen, Ring „Einwohner nach Versorgung“ | keine Güteklassen A–E (im Projekt nicht berechnet) |
| „Zentrale Erkenntnisse“ | Schlüsselzahl und Kurztext; Herleitung aufklappbar | sachlich statt Marketing |
| Balken „Ist-Zustand / Szenario“ | „Erreichbarkeit ≤ 10 min“: Luftlinie, Fußweg bestätigt, Modell-Obergrenze | Szenarien zeigt der Simulator |
| „Wirtschaftlichkeit“, „Mobility Priority Index“ in der Navigation | nicht in der Navigation | nicht implementiert; Roadmap |
| Glocke, Benutzer-Icon | entfallen | keine Benachrichtigungen oder Konten in einer statischen App |

## Prüfung

| Prüfung | Ausgangsstand 2.7 (Codex-Audit) | 3.0 |
|---|---|---|
| Codex-Regressionsprüfungen (`regression.mjs --strict`) | 12 von 17 | **17 von 17**; SIM ohne Seitenfehler (`messprotokolle/codex-regression.json`) |
| Browser-Tests (Chromium und Edge) | – | 104 von 104 |
| Einstiegsseite, komprimierte Nutzlast | – | 350 KB Desktop, 190 KB Smartphone, mit Titelfoto (Ziel < 500 KB) |
| Einstiegsseite, LCP Smartphone (gedrosselt) | – | 0,88–0,94 s (Ziel < 2,5 s), kein Plotly |
| Übersicht, LCP Smartphone (gedrosselt) | 2,92–3,12 s | 3,05–3,16 s |
| Übersicht, Karte bereit Smartphone | 11,9–12,1 s | 12,2–14,1 s |
| Übersicht, Karte bereit Desktop | 0,90–1,13 s | 0,77–0,81 s, ein Ausreißer 3,1 s |
| Übersicht, komprimierte Nutzlast Desktop | 1,63 MB | 1,81 MB (Schriften 85 KB, Titelfoto 77 KB) |
| Textansichten (z. B. Quellen) | 1,56 MB, davon 1,34 MB Plotly | ohne Plotly |

Messbedingungen wie im Audit:
- Chromium, je drei Kaltstarts.
- Desktop 1440 × 900; Smartphone 390 × 844 mit 4-facher CPU-Drosselung, 150 ms Latenz und 200 kB/s.
- Laborwerte, keine Felddaten. Rohdaten liegen in `messprotokolle/`.

Wiederholungen streuen auf diesem Rechner deutlich: Ein früherer Lauf mit demselben Code ergab mobil
3,4–6,0 s LCP. Angegeben ist der letzte vollständige Lauf.

Nicht erreichte Ziele:
- **LCP Smartphone in der App unter 2,5 s:** Die Überschrift wartet auf die Hauptdaten (144 KB komprimiert, bei 200 kB/s allein über 0,7 s, dazu Sprachdatei und Module). Unterbieten ließe sich das nur durch Aufteilen des Exports; das war in dieser Phase nicht vorgesehen.
- **Kartenbereitschaft unter 5 s:** Plotly allein braucht bei 200 kB/s rund 6,7 s Übertragung, und eine Kartenbibliotheks-Migration war ausgeschlossen.

## Behobene Befunde aus Audit und Review

- **Skip-Link:** fokussiert den Inhalt, ohne die Route zu ändern.
- **Mobile Navigation:** Geschlossen ist sie per `inert` aus der Tab-Reihenfolge, sie meldet `aria-expanded`, Escape schließt sie.
- **Tabs:** Pfeiltasten, Pos1 und Ende, roving `tabindex`; überlaufende Tabreihen zeigen einen Scrollhinweis.
- **Ladezustand:** wird angesagt (DE/EN); der Inhalt meldet `aria-busy`.
- **Sidebar:** Die Gruppentitel erreichen 7,0:1 Kontrast.
- **Simulator-Karten:** Die Aufrufe laufen nacheinander; „Style is not done loading“ tritt nicht mehr auf (Test vorhanden).
- **Nachgeladene Diagramme:** In elf Ansichten erscheinen beim Scrollen alle Diagramme (Test vorhanden).
- **Datenpipeline:** Lange Dateinamen brechen um; kein Überlauf mehr bei 1280 px.
- **Haltestellen:** Die drei Kategorien sind konsistent (Test prüft die Summe).

## Offene Punkte

1. Firefox und WebKit sind lokal nicht installiert; Safari ist unter Windows nicht testbar.
2. Screenreader-Prüfung (NVDA) und 200 % Textvergrößerung sind manuell noch durchzuführen.

## Nachbesserung nach der Release-Abnahme (Codex, NO-GO für `fea060c`)

| Befund | Ursache | Korrektur | Nachweis |
|---|---|---|---|
| P0: URL und Navigation zeigen eine andere Ansicht als der Inhalt | `route()` wartete auf Import und Datenabrufe; ältere Ansichten schrieben danach in `#content` | Monotone Navigationskennung (`state.js`), eigener Container je Navigation, Ladezustand und Fokus nur durch die aktuelle Navigation; Ansichten, Simulator-Worker und Kartenaufbau prüfen nach jedem `await`, ob sie noch aktuell sind | Browser-Tests: Codex-Ablauf `#/erreichbarkeit?tag=sonntag` → `#/angebot?tag=samstag&kreis=09186` → `#/quellen` mit 2,5 s verzögertem `acc.json`, zwei weitere Abfolgen, schnelle Filterwechsel |
| P1: Hauptadresse ohne JavaScript | leere App-Shell, Link auf Ordner ohne Index | sichtbare Einstiegslinks (Deutsch und Englisch) und konkrete CSV-Dateien im `noscript`-Bereich; Hash-Routen unverändert | Browser-Test ohne JavaScript an `index.html` |
| P1: Kontrast über dem Titelfoto | Text und Kopfzeile reichten in helle Himmelsflächen | dunklere Verläufe unter Textspalte und Kopfzeile, hinterlegte Bildquelle und Chips, hellere Eyebrow-Farbe | Browser-Test misst Textfarbe gegen die hellsten Pixel unter den Zeichen (99. Perzentil), Einstieg und Dashboard, DE/EN, 1920/1440/1280/390 px |
| P1: Reflow bei 320 CSS px | Grid-Spalten ohne `minmax(0, …)`, nicht umbrechende Chips und Schrittnamen, Tabelle ohne Scrollcontainer | gezielte Korrekturen je Ursache, kein pauschales `overflow-x: hidden` | Browser-Test: 27 Routen und Tabs bei 320 px, 4 Routen bei 720 × 450 (200-%-Äquivalent) |
| P1: Pages-Upload ohne Aktualitätsprüfung | Check lief nur in der CI | `pages.yml`: Node 20, `node scripts/build_landing.mjs --check` nach `run-all` und vor dem Upload; keine automatischen Commits | Python-Test prüft die Reihenfolge im Workflow |
| P2: Haltestellenzahl | — | „Haltestellen im Sollfahrplan-Export“ | Einstiegsseite |

Tests nach der Nachbesserung: Browser 114 von 114 (Chromium, Edge), Codex-Regression 17 von 17,
pytest 232 von 233 (1 planmäßig übersprungen), ruff ohne Befund. Die sechs zentralen Fachdatenpakete
sind unverändert.
