# Reporting 3.1: Integrationsbericht

Stand: 12.12.2026. **Vorläufiger Integrationskandidat, keine veröffentlichungsfähige Version.**
Kein Push, kein Pull Request, kein Merge.

## Ausgangsstand

| Element | Zustand |
|---|---|
| 3.0-Release-Kandidat (PR #17) | `5c5c70ed1dd2e71172a4c68495a6eeb67815dcb7`, unverändert |
| Reporting-Worktree `Desktop\Ingomobility\Ingobility-3.1-Reporting` | Branch `feature-reporting-intelligence`, sauber (keine uncommitteten Änderungen), `acd9885bab9588b58f2a8a95388dd7413f298e58` |
| Backup `backup/reporting-intelligence-acd9885` | zeigt auf `acd9885…`, unverändert |
| Basis des Reporting-Stands | `17effc1` (vor den 3.0-Korrekturen `9e44a1b`, `e4bda18`, `5c5c70e`) |

## Integrationsbranch

- Worktree: `Desktop\Ingomobility\Ingobility-3.1-Integration`
- Branch: `integration/reporting-3.1-on-3.0`, Basis `5c5c70e`
- Übernahme: `git cherry-pick -x acd9885` (Commit `050c131`, Herkunft im Commit vermerkt)
- Konflikte: `tests/e2e/ingobility.e2e.mjs` (3.0-Sprach- und Filtertests und 3.1-Reportingtests
  an derselben Stelle eingefügt; beide Blöcke übernommen) und `dashboard/qa.json`
  (Stand von 3.0 behalten, danach neu erzeugt). Keine Konflikte im Anwendungscode.
- Danach ein Integrationscommit mit den unten beschriebenen Anpassungen.

## Erhaltene 3.0-Korrekturen (Nachweis)

| Korrektur | Code im Integrationsbranch | Prüfung am Integrationsstand |
|---|---|---|
| Asynchrones Routing (Navigationskennung, eigener Container) | `main.js` `nextNav`/`isCurrent`, `view-host` | Codex `route-stress.mjs` 18 von 18 |
| Sprachzustand „latest request wins“ | `core/i18n.js` `requestedLang`, Anfrage-Kennung | Codex `language-stress.mjs` 12 von 12, LANG-RACE und LANG-TOGGLE bestanden; Browser-Sprachtests bestanden |
| Globaler Filterzustand | `core/state.js` `urlState()`, `setGlobal()`, `setLocal()` | Codex `filter-race.mjs`: 62 + 14 + 12 + 6 verwertbare Läufe, 0 verloren; gleicher Task 0 von 3; Browser-Filtertests 47 verwertbare Läufe, 0 verloren |
| Tastaturfokus in der Kopfzeile | `main.js` `renderTopbar` | Browser-Tastaturtests (Fokus bleibt auf dem Filter) |
| Deep Links, Verlauf, Reload | unverändert | Browser-Tests Deep Link, Zurück, Vorwärts, Reload |
| Mobile Darstellung, Barrierefreiheit | unverändert | Codex UX-Regression 17 von 17; 320-px-Prüfung inkl. drei Berichtsansichten |

Protokolle: `docs/reporting/messprotokolle-integration/`.

## Anpassungen im Integrationscommit

**Angleichung an die 3.0-Korrekturen**

- `views/berichte.js`: Konfigurationswechsel (Berichtstyp, Gebiet, Gemeinde, Verkehrstag) bauten
  die URL aus `S`, also mit demselben Muster wie der in 3.0 behobene Filterfehler. Sie werden jetzt
  in den neuesten URL-Zustand eingefügt (`currentState()` aus `core/state.js`, nur lesend
  exportiert). Zwei schnelle Eingaben (Gebiet, dann Verkehrstag) bleiben erhalten.
- `views/berichte.js`: Der Konfigurationsbereich wird bei jeder Änderung neu aufgebaut; der
  Tastaturfokus bleibt jetzt auf demselben Bedienelement (wie in der 3.0-Kopfzeile).

**Fachliche Verbesserungen**

- **Kreisfreie Stadt:** Ingolstadt besteht aus einer Gemeinde. Der Landkreisbericht zeigte dort
  „in 1 Gemeinden“, ein Gemeinderanking mit einer Zeile und eine Lückenliste mit einer Zeile. Jetzt
  heißt er „Bericht kreisfreie Stadt“, fasst die Versorgungslücken auf Haltestellenebene zusammen
  und zeigt die am schwächsten bedienten Haltestellen statt des Rankings.
- **Bezugsgröße je 1.000 Einwohner:** Das Executive Dashboard rechnet die Kreise mit der amtlichen
  Einwohnerzahl 31.12.2025, die Berichte einheitlich mit dem Zensus-2022-Gitter (nur diese Basis
  gibt es auch für Gemeinden). Die Gebietstabelle des Managementberichts zeigt jetzt beide Werte
  nebeneinander, mit Hinweis; z. B. Ingolstadt 244,4 (Zensus) und 236,9 (amtlich, wie im Dashboard).
  Ein Test sichert beide Formeln.
- **Quellen auf Englisch:** Die zwei vom Bericht selbst erzeugten Quellenzeilen (Fußwegnetz,
  Datenqualität) sind jetzt übersetzt; Zitate aus den Datenexporten bleiben im Originalwortlaut,
  mit Hinweis im Bericht.
- **Titel im Modell:** `titleKey` im Berichtsmodell und im JSON-Export, damit Vorschau, Druck,
  CSV-Kontextspalte und Beispiele denselben Titel tragen.

**Neue Artefakte**

- `scripts/report_examples.mjs` und vier Beispielberichte in `docs/reporting/beispiele/`
  (PDF, Screenshot, CSV, JSON, Tabellen-Schnittstelle, README mit Herkunft der Kennzahlen).
- `docs/reporting/REPORTING-PROJEKTSTECKBRIEF.md`, `REPORTING-3.1-TESTBERICHT.md`, dieser Bericht.
- `docs/finance/FINANCIAL-INTELLIGENCE-3.2-IMPLEMENTATION-PLAN.md` (nur Plan, kein Code).

## Geprüfte Funktionen

| Funktion | Ergebnis |
|---|---|
| Managementbericht, Landkreisbericht, Gemeindesteckbrief | vollständig, auf realen Daten erzeugt, in Node und im Browser getestet |
| Deutsch und Englisch | vollständig; Testprüfung auf unaufgelöste Platzhalter in beiden Sprachen |
| A4-Druck | Seitenumbrüche geprüft in den PDF-Beispielen; Tabellenköpfe wiederholen sich |
| CSV, JSON, Tabellen-Schnittstelle | identisch zwischen Anwendung und Beispielen (gleiche Engine) |
| Filter und Konfiguration | URL-Zustand, schnelle Eingaben, Fokus |
| Quellen, Datenstände, Einschränkungen | in jedem Bericht und jeder Beispiel-README |
| Kennzahlenkonsistenz | VGI-Summen = veröffentlichte KPIs; Kreise = Summe ihrer Gemeinden; Python-Gegenrechnung |

## Fachdaten

Die sieben zentralen Pakete sind gegenüber `5c5c70e` unverändert (`git diff` leer):
`oepnv.json`, `gemeinden.geojson`, `acc/acc.json`, `dq/dq.json`, `rt/rt.json`, `tt/tt.json`,
`sim/ingobility_sim.json`. Geändert wurden nur der Testlauf `dashboard/qa.json` und die
Einstiegsseiten (Versionsnummer 3.1.0, aus dem übernommenen 3.1-Commit).

## Offene Risiken

- **Weitere 3.0-Korrekturen:** Verlangt Codex Änderungen an 3.0, muss dieser Branch auf den neuen
  Stand gehoben werden (`git rebase` oder erneuter Cherry-Pick). Konfliktträchtig sind
  `tests/e2e/ingobility.e2e.mjs`, `main.js` und `core/state.js`.
- **Versionsnummer:** Der Branch führt 3.1.0. Bis zur Freigabe von 3.0 ist das eine
  Entwicklungsangabe.
- **CSV mit Dezimalpunkt:** maschinenlesbar wie die übrigen Exporte; deutsches Excel braucht beim
  Import die Einstellung „Dezimaltrennzeichen Punkt“. Die Tabellen-Schnittstelle ist die
  empfohlene Brücke zu Excel und BI.
- **Nicht getestet:** Firefox, WebKit, Safari; Druck aus anderen Browsern; Screenreader.
- **Kein CI-Lauf:** Der Branch ist nicht gepusht.

## Nächste Schritte nach Freigabe von 3.0 durch Codex

1. PR #17 mergen (durch den Auftraggeber).
2. Diesen Branch auf den gemergten `main` heben; bei Konflikten die 3.0-Fassung bevorzugen und die
   Reporting-Anpassungen erneut einspielen.
3. Gesamte Testsuite, Codex-Proben und Beispielberichte erneut ausführen.
4. Pushen und Pull Request „Ingobility 3.1: Reporting Center“ anlegen; CI prüfen; unabhängige Abnahme.
5. Danach Financial Intelligence 3.2 nach dem Umsetzungsplan beginnen (Datenvertrag und Import zuerst).
