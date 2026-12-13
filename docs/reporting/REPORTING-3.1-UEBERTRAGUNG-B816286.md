# Reporting 3.1: Übertragung auf den 3.0-Release-Kandidaten `b816286`

Stand: 13.12.2026. **Vorläufiger Integrationskandidat.** Kein Pull Request, kein Merge, keine Freigabe.
Browser-Abnahme am 13.12.2026 durchgeführt (siehe unten). PR #17 ist inzwischen vom Projektinhaber gemergt; dieser Branch basiert auf dessen Head `b816286`.

## Ausgangs- und Zielstand

| Element | Stand |
|---|---|
| 3.0-Release-Kandidat (PR #17) | `b816286142da5f1bbb78553e50eb7ff2748c1011` (unverändert) |
| Bisheriger Integrationsstand | `integration/reporting-3.1-on-3.0` = `c799bb807fefd60e457d47f93688db1c5628761b`, Basis `5c5c70e` (unverändert) |
| Sicherung des bisherigen Integrationsstands | Branch `backup/integration-reporting-3.1-c799bb8` → `c799bb8` |
| Reporting-Original und Backup | `feature-reporting-intelligence` und `backup/reporting-intelligence-acd9885` → `acd9885` (unverändert) |
| **Neuer Integrationsbranch** | `integration/reporting-3.1-on-b816286`, Worktree `Desktop\Ingomobility\Ingobility-3.1-on-b816286` |

Übernahme per `git cherry-pick` der beiden Commits von `c799bb8`:

- `050c131` → `95da093`: Reporting Center
- `c799bb8` → `6e804d0`: Integrationsanpassungen, Beispielberichte und der Plan 3.2 als Dokument

Die Konfliktauflösung in `state.js` und der Schutz in `views/berichte.js` stecken im Cherry-pick-Commit `6e804d0`.
Dessen Nachricht nennt noch die alte Basis `5c5c70e`. Danach folgt ein Commit mit dem neuen Browser-Test und dieser
Dokumentation.

**Konflikt:** Es gab einen einzigen Konflikt, in `dashboard/assets/js/core/state.js`.

- Die 3.0-Korrektur hatte `href()`, `currentLink()`, `go()` und `setGlobal()` an derselben Stelle umgebaut, an der
  das Reporting `currentState()` ergänzt hatte.
- Gelöst wurde er zugunsten der neuen Zustandsarchitektur.
- `currentState()` liefert jetzt den **gewünschten** Zustand `desired()` mit einer Kopie der lokalen Parameter,
  einschließlich eines expliziten `lang`.

Sonst sind keine Konflikte im Anwendungscode aufgetreten. `tests/e2e/ingobility.e2e.mjs` wurde automatisch
zusammengeführt: Die 3.0-Zustandstests und die Reporting-Tests sind beide enthalten.

Unterschied zu `c799bb8` (ohne die 3.0-Dokumente unter `docs/review/3.0/`): nur
- `core/state.js`
- `main.js` (die 3.0-Korrektur; die Reporting-Zeile `TEXT_VIEWS` ist erhalten)
- `views/berichte.js`
- der E2E-Test
- diese Datei

Engine, Wörterbücher, Styles, Fachdaten, Beispielberichte und Exporte sind **bytegleich** zu `c799bb8`.

## Zustandsvertrag der Reporting-Schreibpfade

| Schreibpfad | Verhalten am neuen Stand |
|---|---|
| Berichtskonfiguration `goCfg()` (Berichtstyp, Kreis, Gemeinde, Verkehrstag) | Liest den gewünschten Zustand. Es gilt die jeweils letzte Eingabe; ein explizites `lang` bleibt erhalten. **Neu:** Zeigt die URL schon auf ein anderes Modul, ein Link wurde also vor dem `hashchange` benutzt, schreibt die Konfiguration nichts. Ein veralteter Klick holt den Nutzer nicht in den Bericht zurück. |
| Links im Bericht und in der Seitenleiste | Gelten automatisch über `currentLink()`: Der globale Teil kommt direkt vor der Benutzung aus der URL. |
| Rendern nach dem Laden der Quellen | `isCurrent(navAt)`: Eine überholte Navigation schreibt nicht ins DOM (unverändert). |
| Sprachwechsel | Der Bericht wird bei angewendeter Sprache von der aktuellen Route neu aufgebaut (3.0-Architektur). Texte kommen aus `t()` und `createFormat({ lang })`. |
| Fokus | Die Konfiguration merkt sich das fokussierte Bedienelement und stellt es nach dem Neuaufbau wieder her (unverändert). Die globale Fokusregel stammt aus 3.0. |
| Druck, `afterprint` | Der Titel wird nach dem Druck zurückgesetzt. `destroy()` entfernt den Listener (unverändert). |
| Exporte (CSV, JSON, Tabellen) | Nur Downloads, keine Änderung an URL oder Zustand. |

Neuer Browser-Test (noch nicht ausgeführt, siehe unten): „report configuration follows the desired state
(module change wins, lang kept)“.

## Fachliche Kontrolle (A2)

| Prüfpunkt | Ergebnis und Grundlage |
|---|---|
| Managementbericht, Landkreisbericht, Bericht kreisfreie Stadt, Gemeindesteckbrief | Engine-Tests 25 von 25, darunter: echte Daten; die kreisfreie Stadt bekommt einen Stadtbericht ohne einzeilige Gemeinderangliste; gleiche Konfiguration ergibt einen identischen Bericht; die Engine-Schichten greifen nicht auf DOM, `fetch` oder Speicher zu |
| Deutsche und englische Fassung | `test_every_rule_kpi_and_table_has_texts_in_both_languages` bestanden; der Browser-Test „reporting center in English“ ist vorbereitet |
| CSV, JSON, Tabellen-Schnittstelle | Engine-Tests (Exportmodell); der Browser-Test „exports carry context and configuration“ ist vorbereitet |
| Druckoptimierung | `test_print_layout_is_a4_and_hides_controls` bestanden; der Browser-Test „print layout shows only the A4 report“ ist vorbereitet |
| Bevölkerungsgrundlagen | Zensus 15.05.2022 für Versorgung und Dichte; die amtliche Bevölkerung 31.12.2025 nur als zweite, getrennt ausgewiesene Basis der Angebotsdichte. Bestätigt durch den Abgleich unten |
| Abfahrten je 1.000 Einwohner | Python-Nachrechnung (`test_district_table_matches_independent_python_computation`) und BI-Abgleich |
| Konsistenz mit dem BI-Toolkit | `abgleich_reporting.py` des BI-Toolkits gegen die Beispielberichte **dieses** Branches: **38 von 38 Kennzahlen identisch**. Der Lauf erfolgte in einer Kopie unter `%TEMP%`, das BI-Toolkit blieb unverändert |
| Quellen und methodische Grenzen | Jeder Bericht enthält Quellenliste, Datenstände, Definitionen und Grenzen (`rep.lim.*`). `test_reporting_reads_only_existing_exports_and_writes_nothing` bestanden |
| Wochenendwerte | `test_day_type_does_not_turn_weekday_rates_into_weekend_rates` bestanden |

**Zusätzlicher Fahrplanwechselbericht: bewusst nicht umgesetzt.** Die vorhandenen, geprüften Fahrplanwechseldaten
(`tt/tt.json`) zeigt bereits das 3.0-Modul „Fahrplanänderungen“. Ein vierter Berichtstyp wäre ein neuer
Engine-Pfad mit eigenen Regeln, Texten und Tests. Das hätte den Prüfumfang vor der Bewerbung vergrößert, ohne neue
Fachaussagen zu liefern. Er bleibt eine Option für die Roadmap.

## Ausgeführte Prüfungen (ressourcenschonend, ohne Browser)

| Prüfung | Ergebnis |
|---|---|
| Reporting-Engine (`node tests/report/engine.test.mjs`) | 25 von 25 |
| Python-Suite (`pytest`, ohne den Browser-Wrapper) | 240 bestanden, 1 übersprungen (Kreuzvalidierung, unverändert), 0 fehlgeschlagen |
| `ruff check src tests scripts` | ohne Befund |
| `node scripts/build_landing.mjs --check` | aktuell |
| Syntax aller geänderten Module (`node --check`) | ohne Befund |
| BI-Abgleich | 38 von 38 |
| Datenintegrität | Die sieben Fachdatenpakete sind bytegleich zu `b816286` (Diff leer) |

## Browser-Abnahme (13.12.2026, nach dem Merge von PR #17)

Die Läufe fanden nacheinander statt, gegen Commit `b5a590662c1869a5c1944c7d32bf5f49e4ce3a94`. Verwendet wurden
die Chromium Headless Shell aus Playwright und das installierte Microsoft Edge. Firefox und WebKit sind nicht
installiert und nicht getestet.

| Prüfung | Ergebnis |
|---|---|
| Browser-Suite `tests/e2e/ingobility.e2e.mjs`, Chromium und Edge | **218 von 218** bestanden ([Protokoll](messprotokolle-b816286/browser-tests.txt)). Enthalten sind die 3.0-Suite mit den Zustandstests, alle Reporting-Prüfungen und der neue Test „report configuration follows the desired state (module change wins, lang kept)“ |
| Codex `route-stress.mjs` | 15 von 18. Die drei Fehlschläge betreffen `filter-language`: Die Probe erwartet einen Hash ohne das explizite `lang=de`. Das ist der bekannte Erwartungskonflikt aus 3.0, keine Regression |
| Codex `route-stress`, Variante mit erhaltenem `lang=de` | 3 von 3 |
| Codex `audit.mjs LANG-RACE LANG-TOGGLE` | 2 von 2 |
| Codex `language-stress.mjs` | 12 von 12 |
| Codex `regression.mjs --strict` (UX) | 17 von 17 |
| Codex `zeiger.mjs` (P1-A), Chromium und Edge | je 8 von 8 mit erhaltenem Filter |
| Codex `deeplink.mjs` (P1-B), Chromium und Edge | je 4 von 4 vollständig EN |
| Codex `angrenzend.mjs states` | alle 9 Folgen konsistent |

Die Ergebnisse entsprechen denen des gemergten 3.0-Stands. Die Reporting-Integration verschlechtert keine
3.0-Prüfung.

## Kontrolle der Beispielberichte (13.12.2026, ohne Browser)

`scripts/report_examples.mjs` lief mit `NO_BROWSER=1` und dem ursprünglichen Erstellungszeitpunkt
(`REPORT_DATE=2026-12-12T16:13:35.032Z`) in einer `git archive`-Kopie dieses Branches. Die Datenartefakte aller vier
Beispielberichte wurden neu erzeugt und mit den committeten Dateien verglichen:

| Bericht | `bericht.json` | `tabellen.json` | CSV | `README.md` |
|---|---|---|---|---|
| 01 VGI-Gebiet (Management) | identisch | identisch | 3 von 3 identisch | identisch |
| 02 Stadt Ingolstadt | identisch | identisch | 2 von 2 identisch | identisch |
| 03 Landkreis Neuburg-Schrobenhausen (Sonntag) | identisch | identisch | 3 von 3 identisch | identisch |
| 04 Gemeinde Schweitenkirchen | identisch | identisch | 2 von 2 identisch | identisch |

Bei den CSV-Dateien unterscheiden sich nur die Zeilenenden des Windows-Checkouts.

**Fachliche Aussagen der Beispielbeschreibungen gegen `oepnv.json` geprüft:**

- Schweitenkirchen hat die niedrigste Versorgungsquote aller Gemeinden: 20,2 %, die nächste liegt bei 49,3 %.
- Neuburg-Schrobenhausen hat das geringste Sonntagsangebot im Verhältnis zum Werktag: 3,2 %. Zum Vergleich:
  Pfaffenhofen 17,4 %, Eichstätt 16,1 %, Ingolstadt 33,3 %.

Der BI-Abgleich (38 von 38) steht oben.

Nicht neu erzeugt sind `bericht.pdf` und `bericht.png`, denn dafür wäre ein Browser nötig. Sie stammen vom inhaltsgleichen
Stand `c799bb8`.

## Grenzen und Risiken

- Die Beispielberichte, PDFs und Screenshots unter `docs/reporting/beispiele` und `docs/reporting/img` stammen vom
  Stand `c799bb8`. Ihre Inhalte sind identisch, denn Engine, Daten und Texte sind unverändert. Die Aufnahmen sind
  aber nicht neu erzeugt.
- Die Integrationsprotokolle unter `docs/reporting/messprotokolle-integration/` beziehen sich auf die Basis
  `5c5c70e`.
- Bevölkerungs- und Fahrplandaten sind Stichtagswerte. Fahrgast-, Kosten- und Erlösdaten fehlen.
