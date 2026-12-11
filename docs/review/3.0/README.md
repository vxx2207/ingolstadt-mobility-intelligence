# Ingobility 3.0: visuelle Zwischenabnahme

Erster Schnitt: Branding, Einstiegsseite, Executive Dashboard, Navigation und Smartphone-Ansicht.
Die Detailmodule übernehmen bisher nur das neue Designsystem (Farben, Schrift, Karten, Tabs,
Navigation); ihr Layout wird erst nach dieser Abnahme überarbeitet.

Screenshots je Auflösung in `1920x1080/`, `1440x900/`, `1280x800/`, `390x844/`
(erzeugt mit `scripts/review_shots.mjs`, Kartenkacheln dabei blockiert; `shots.json` enthält je
Aufnahme den gemessenen horizontalen Überlauf).

## Abgleich mit dem Mockup

| Element im Mockup | Umsetzung | Abweichung und Grund |
|---|---|---|
| Dunkle Petrol-Seitenleiste mit Logo, Wortmarke, aktiver Pille | umgesetzt, eigenes Logo (Region, Linie mit Halten, Terracotta-Ziel) | sechs fachliche Gruppen statt einer flachen Liste, weil 19 Module erreichbar bleiben müssen |
| Hero mit Stadtfoto, Eyebrow, Headline mit Terracotta-Akzent, zwei Aktionen | umgesetzt in Einstiegsseite und Executive Dashboard, Foto rechts mit weichem Übergang | Titelfoto „Donau mit Neuem Schloss“ (DALIBRI, CC BY-SA 4.0, Wikimedia Commons, Ausschnitt), vom Auftraggeber als Option A freigegeben; Namensnennung am Bild. Auf dem Smartphone zeigt das Dashboard das Foto nicht (Ladezeit) |
| Vier große KPI-Karten, die in den Hero ragen | umgesetzt: Einwohner, Haltestellen, Linien, Versorgungsquote | „98,5 % Betriebszuverlässigkeit +1,2 %-P.“ entfällt: keine Ist-Daten, keine Zeitreihe. Stattdessen Versorgungsquote (Modell, Werktag) |
| Große Karte „ÖV-Güteklassen & Netzabdeckung“ mit Legende und Ring | umgesetzt: Versorgungsquote je Gemeinde, Haltestellen, Ring „Einwohner nach Versorgung“ | keine Güteklassen A–E (im Projekt nicht berechnet); stattdessen die drei Versorgungsstufen nach Leitlinie |
| „Zentrale Erkenntnisse“ mit drei Punkten | umgesetzt, aus den Daten berechnet; vierte Erkenntnis aufklappbar | Texte sachlich statt Marketing-Formulierungen |
| Balken „Ist-Zustand / Szenario (PZ)“ | ersetzt durch „Erreichbarkeit ≤ 10 min“: Luftlinie, Fußweg bestätigt, Modell-Obergrenze | Szenariowerte im Mockup sind illustrativ; echte Szenarien zeigt der Simulator |
| „Wirtschaftlichkeit“, „Mobility Priority Index“ in der Navigation | nicht in der Navigation | nicht implementiert; stehen auf der Roadmap |
| Glocke, Benutzer-Icon, Region-Auswahl oben rechts | Region als Landkreisfilter, keine Glocke/Benutzer | keine Benachrichtigungen oder Konten in einer statischen App |
| Einstellungen und Nachtmodus unten links | Sprache DE/EN in der Topbar | Dark Mode optional laut Auftrag, nicht Teil dieses Schnitts |

## Zahlen auf Einstiegsseite und Dashboard

Alle Werte kommen aus `oepnv.json`, `acc/acc.json` und dem Simulatorpaket. Die Einstiegsseite wird
mit `node scripts/build_landing.mjs` erzeugt; ein Test prüft, dass die eingecheckte Seite dem
aktuellen Datenstand entspricht. Die Fallstudien rechnet der Generator mit derselben
Simulations-Engine wie die App (19,7 → 35,4 % mit +15.275 Einwohnern; 20,2 → 61,2 % mit +2.247).

## Prüfung dieses Schnitts

| Prüfung | Ausgangsstand 2.7 (Codex-Audit) | 3.0 Zwischenstand |
|---|---|---|
| Codex-Regressionsprüfungen (`regression.mjs --strict`) | 12 von 17 | **17 von 17** (`messprotokolle/codex-regression.json`) |
| pytest gesamt inkl. Browser-Tests | – | 230 von 231 bestanden, 1 planmäßig übersprungen |
| Browser-Tests (Chromium und Edge) | – | 100 von 100 |
| Einstiegsseite, komprimierte Nutzlast | – | 350 KB Desktop, 190 KB Smartphone, mit Titelfoto (Ziel < 500 KB) |
| Einstiegsseite, LCP Smartphone (gedrosselt) | – | 0,95–0,96 s (Ziel < 2,5 s), kein Plotly |
| Übersicht, LCP Smartphone (gedrosselt) | 2,92–3,12 s | 2,97–3,32 s |
| Übersicht, Karte bereit Smartphone | 11,9–12,1 s | 11,2–14,4 s |
| Übersicht, komprimierte Nutzlast Desktop | 1,63 MB | 1,77–1,91 MB (+85 KB Schriften, +42 KB Hero-Grafik; gemessen vor dem Titelfoto, das die Hero-Grafik ersetzt und als WebP 77 KB bei 1280 px wiegt) |
| Textansichten (z. B. Quellen) | 1,56 MB, davon 1,34 MB Plotly | ohne Plotly |
| Horizontaler Überlauf in 37 Abnahme-Screenshots | – | 0 px |

Rohdaten in `messprotokolle/` (Übersicht 3.0, Baseline 2.7 des Audits, Einstiegsseite, Lazy Loading, Regression). Messbedingungen wie im Audit: Chromium, je drei Kaltstarts, Desktop 1440 × 900, Smartphone 390 × 844
mit 4-facher CPU-Drosselung, 150 ms Latenz, 200 kB/s. Laborwerte, keine Felddaten.
Die Kartenbereitschaft unter fünf Sekunden ist mit Plotly unter dieser Drosselung nicht erreichbar:
Plotly allein braucht bei 200 kB/s rund 6,7 s Übertragung. Eine Kartenbibliotheks-Migration war
ausdrücklich ausgeschlossen.

Behoben gegenüber dem Audit:
- **Skip-Link:** fokussiert den Inhalt, ohne die Route zu ändern.
- **Mobile Navigation:** Geschlossen ist sie per `inert` aus der Tab-Reihenfolge, sie meldet `aria-expanded`, und Escape schließt sie mit Fokusrückgabe.
- **Tabs:** Pfeiltasten, Pos1/Ende und roving `tabindex` in allen Tabreihen.
- **Ladehinweis:** Der Ladezustand wird angesagt (DE/EN), und der Inhalt meldet `aria-busy`.
- **Kontrast:** Die Sidebar-Gruppentitel erreichen 7,0:1.
- **Sprache:** Skip-Link und Landmark-Namen folgen der Sprache.

## Offene Punkte für die Abnahme

1. Detailmodule: Layout-Überarbeitung nach Freigabe dieses Schnitts.
2. Firefox und WebKit sind lokal nicht installiert.
