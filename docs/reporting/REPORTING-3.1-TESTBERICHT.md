# Reporting 3.1: Testbericht (Integrationsstand)

Branch `integration/reporting-3.1-on-3.0` auf Basis `5c5c70e`, Stand 12.12.2026.
Windows 11, Python 3.12, Node 24, Playwright mit Chromium und Microsoft Edge.
Alle Browserläufe nacheinander, nie parallel.

## Ergebnisse

| Prüfung | Bestanden | Fehlgeschlagen | Übersprungen | Nicht verwertbar |
|---|---|---|---|---|
| Python-Suite (`scripts/qa_snapshot.py`, enthält Engine-, Reporting- und Browser-Tests) | 241 | 0 | 1 (Live-Quellen, Netz) | – |
| Reporting Engine (`node tests/report/engine.test.mjs`) | 25 | 0 | 0 | – |
| Python-Gegenrechnung und Modulverträge (`tests/test_reporting.py`) | 9 | 0 | 0 | – |
| Browser-Tests (`tests/e2e/ingobility.e2e.mjs`), Chromium und Edge | alle | 0 | – | 14 Filterversuche (siehe unten) |
| davon Reporting je Browser | 10 | 0 | – | – |
| Codex `filter-race.mjs` Gesamtreihe (65 Läufe) | 62 verwertbar, 0 Verlust | 0 | – | 0 (3 programmatisch, 0 Verlust) |
| Codex `filter-race.mjs --keyboard-day-first` | 14, 0 Verlust | 0 | – | 0 |
| Codex `filter-race.mjs --overlap-only` | 12, 0 Verlust | 0 | – | 0 |
| Codex `filter-race.mjs --trusted-reverse-only` | 6, 0 Verlust | 0 | – | 0 |
| Codex `filter-race.mjs --same-task-only` | 3 von 3 ohne Verlust | 0 | – | – |
| Codex `route-stress.mjs` | 18 | 0 | – | – |
| Codex `language-stress.mjs` | 12 | 0 | – | – |
| Codex `audit.mjs LANG-RACE LANG-TOGGLE` | 2 | 0 | – | – |
| Codex UX-Regression (`regression.mjs --strict`) | 17 | 0 | – | – |
| `ruff check src tests scripts` | ohne Befund | – | – | – |
| `node scripts/build_landing.mjs --check` | aktuell | – | – | – |

Browser-Filtertests: 61 Versuche, davon 47 verwertbar (beide vertrauenswürdigen Eingaben
angekommen), 0 mit Filterverlust, 14 nicht verwertbar (zweite Eingabe während des Neuaufbaus
der Kopfzeile, getrennt gezählt und nie als bestanden gewertet).

## Neue Tests im Integrationsstand

| Test | Absicherung |
|---|---|
| Engine: Gebietstabelle mit beiden je-1.000-Basen | amtliche Basis = Formel des Dashboard-Diagramms (Ingolstadt 236,9), Zensusbasis = Bericht |
| Engine: Quellen sprachneutral | eigene Quellenzeilen übersetzt, Tabellen-Schnittstelle liefert Text |
| Engine: Bericht kreisfreie Stadt | Titel, keine Einzeilen-Rangliste, Haltestellentabelle, kein „1 Gemeinden“ |
| Browser: schnelle Berichtskonfiguration | Gebiet und Verkehrstag unmittelbar nacheinander, dreimal; beide Werte in der URL und im Bericht |
| Browser: Fokus im Konfigurationsbereich | Gebietsauswahl per Tastatur, Fokus bleibt auf der Liste |
| Browser: Englisch | Titel „Independent city report“ für Ingolstadt |

## Beispielberichte

Erzeugt mit `scripts/report_examples.mjs`, visuell geprüft (PDF-Seiten gelesen):
`01-vgi-gesamt`, `02-stadt-ingolstadt`, `03-landkreis-neuburg-schrobenhausen` (Sonntag),
`04-gemeinde-schweitenkirchen`. Beim Durchsehen fiel die Darstellung der kreisfreien Stadt auf und
wurde korrigiert (siehe Integrationsbericht).

## Fachdaten

Unverändert gegenüber `5c5c70e` (sieben zentrale Pakete, `git diff` leer).

## Nicht geprüft

Firefox, WebKit, Safari; Druck außerhalb von Chromium und Edge; Screenreader; GitHub-CI
(Branch nicht gepusht).

## Protokolle

`docs/reporting/messprotokolle-integration/`: Codex-Filter-, Routing-, Sprach- und UX-Protokolle
am Integrationsstand, `e2e-filter-runs.json` mit allen Browser-Filterversuchen.
