# Multi-Source Validation 3.4: Testbericht

Stand: 13.12.2026. Branch `feature/multi-source-validation-3.4`, Basis
`b816286142da5f1bbb78553e50eb7ff2748c1011`.

Die statischen Prüfungen liefen zuerst. Die Browser-Abnahme folgte nach dem Merge von PR #17 (siehe unten).

## B1: Verifikation des Piloten (vor der Integration)

| Prüfung | Ergebnis |
|---|---|
| Pilotordner `Desktop\Ingomobility\Ingobility-Multi-Source-Validation-Pilot` | vorhanden, 36 Manifesteinträge, **36 von 36 Prüfsummen stimmen** (vor und nach allen Arbeiten) |
| 20 Pilottests (`python -B -m unittest`, in einer Kopie unter `%TEMP%`) | **20 von 20 bestanden** |
| 48 Vergleichspaare | **bestätigt**: `results/comparison-matrix.json` hat 48 Zeilen (30 gleicher Tag, 18 über den Wechsel), `run.json` `comparisons: 48` |
| Datenquellen | 6 (DELFI Nov./Dez., GTFS.de, VGI, MVV, AVV), 6 Betriebstage, 36 Quelle-Tag-Profile |
| Prüfhinweise | 1.140 aus 8 Regeln mit Treffern. Die zwei weiteren Regeln (Zeitabweichung, Kalenderüberlappung) liefen laut Validierungsbericht ohne qualifizierten Treffer |
| Fall Neuburg-Schrobenhausen | 155 / 121 / 34, beide DELFI-Stände identisch; 78,1 % |
| Fall 664 | 3 → 71 Fahrten in DELFI Dez. und MVV, Routen-ID-Wechsel nur im MVV-Feed |
| Dokumentierte Einschränkungen | übernommen (Sollfahrplan, heuristische Zuordnung, DELFI und GTFS.de nicht unabhängig, VGI nur vor dem Wechsel gültig, AVV ungedeckt, VGI-Nutzungsbedingungen offen) |
| Pilot-Originaldateien | unverändert. Die Tests liefen in einer Kopie, der Export liest nur; nach allen Läufen gibt es keine neuen Dateien im Pilotordner |

## Ausgeführte Tests am Branch-Stand

| Prüfung | Ergebnis |
|---|---|
| Rechenschicht `node tests/msv/model.test.mjs` | **12 von 12** |
| Neue Python-Tests `tests/test_msv.py` | **12 von 12**, darunter: reproduzierbarer Export aus dem unveränderten Piloten (byte-gleich), Abbruch bei manipulierter Eingabe, unabhängige Nachrechnung 155/121/34/78,1 % und 664, `null` statt 0, Registrierung ohne globale Filter, keine externen Bibliotheken |
| Gesamte Python-Suite (`pytest`, ohne den Browser-Wrapper) | **243 bestanden**, 1 übersprungen (Kreuzvalidierung, unverändert), 0 fehlgeschlagen |
| `ruff check src tests scripts` | ohne Befund |
| `node scripts/build_landing.mjs --check` | aktuell |
| Syntax aller neuen und geänderten JS-Dateien (`node --check`) | ohne Befund |
| i18n | Alle von der Ansicht verwendeten Schlüssel sind vorhanden, auch die dynamischen. Die Parität DE/EN und die Platzhalter prüft `test_frontend.py` |
| Fachdatenpakete | Die sieben zentralen Pakete sind bytegleich zu `b816286` |
| Private Daten | keine in Export, Dokumentation, Skript oder Tests |

**Was die zwölf Tests der Rechenschicht abdecken:**

- Datenvertrag mit Ablehnung defekter Daten
- „unbekannt ≠ 0“
- Übersicht: Summen nur über gedeckte Paare
- Änderungsklassen, auch ausgeführte Regeln ohne Treffer
- Routen-ID-Wechsel
- Agency-Fall und Linie 664 mit echten Daten
- Prüfprotokoll: jeder der 1.140 Hinweise genau einmal, Filter nach Regel, Klasse und Quelle
- JSON-Export
- Quellzeilen
- kein Score
- reine Schicht ohne DOM, `fetch` oder Speicher

## Browser-Abnahme (13.12.2026, nach dem Merge von PR #17)

Die Läufe fanden nacheinander statt. Verwendet wurden die Chromium Headless Shell aus Playwright und das
installierte Microsoft Edge.

**Browser-Prüfungen des Moduls** (`tests/e2e/ingobility.e2e.mjs`, Block „Multi-Source Validation Center (3.4)“),
je Browser:

1. Überblick mit Pilotzahlen, ohne Score-Kachel und ohne globale Filter; Seitenleiste
2. Fallstudien DE und EN (78,1 % bzw. 78.1%, „Was er nicht belegt“, 664 mit „unbekannt“ und Routen-ID-Wechsel)
3. Prüfprotokoll: Filter in der URL, `lang` erhalten, Drilldown mit `sel`, CSV mit Evidenzspalte, JSON-Export
4. Zustandsvertrag:
   - Deep Link mit Tab, Filter und `lang=en`
   - Filter und Modul-Link im selben Task: Das Modul gewinnt, lokale Parameter bleiben zurück
   - Zurück
5. Tabs per Pfeiltaste, Fokus und URL; 48 Vergleichspaare
6. Fehlender Export: Fehlermeldung mit Exportbefehl

Hinzu kommen vier Modulansichten in der 320-px-Prüfung ohne horizontales Scrollen.

| Lauf | Ergebnis |
|---|---|
| Gesamte Browser-Suite, Erstlauf gegen `8b8544f` | 208 von 210 ([Protokoll](messprotokolle/browser-tests-erstlauf.txt)). Die 2 Fehlschläge stammen aus **einem Testfehler**: Die Prüfung „kein Score“ suchte das Wort „Score“ im ganzen Text und traf den erklärenden Satz „Es gibt keinen Gesamt-Score“. Korrigiert: Jetzt wird geprüft, dass keine der sechs Kennzahlkacheln Score, Quote oder Ampel heißt |
| Modulprüfungen und 320-px-Prüfung nach der Korrektur (`E2E_ONLY="source validation\|320 CSS px"`) | **14 von 14** (Chromium und Edge, [Protokoll](messprotokolle/browser-tests-modul.txt)) |
| Codex `route-stress.mjs` | 15 von 18. Die drei Fehlschläge betreffen `filter-language`: Die Probe erwartet einen Hash ohne explizites `lang=de`. Das ist der bekannte Erwartungskonflikt aus 3.0 |
| Codex `route-stress`, Variante mit erhaltenem `lang=de` | 3 von 3 |
| Codex `audit.mjs LANG-RACE LANG-TOGGLE` / `language-stress.mjs` / `regression.mjs --strict` | 2 von 2 / 12 von 12 / 17 von 17 |
| Codex `zeiger.mjs` und `deeplink.mjs`, Chromium und Edge | je 8 von 8 bzw. 4 von 4 |
| Codex `angrenzend.mjs states` | alle 9 Folgen konsistent |

Die Ergebnisse der Codex-Skripte entsprechen denen des gemergten 3.0-Stands.

## Nachtrag nach der Lizenzprüfung (13.12.2026)

Nach der Browser-Abnahme kamen die öffentliche Fassung von `msv.json`, die Lizenz- und Namensnennungskarte und der
Lizenz-Kurzhinweis im Überblick dazu (`5cf9c30`). Geprüft wurde das **ohne Browser**, weil Codex in dieser Zeit das
Browserfenster nutzt:

| Prüfung | Ergebnis |
|---|---|
| Rechenschicht | 12 von 12 |
| `tests/test_msv.py` | 15 von 15. Neu sind: öffentliche Fassung ohne rohe VGI-Kennungen mit Namensnennung aller Quellen, Variante ohne VGI mit 39 Paaren und 818 Hinweisen, interne Fassung markiert |
| `test_frontend.py` und `test_premium_experience.py` | bestanden, auch die i18n-Parität der neuen Lizenztexte |
| `ruff`, `node --check` | ohne Befund |
| Pilot | 36 von 36 Prüfsummen, unverändert |

Die Browserprüfung dazu folgt im nächsten Abschnitt.

## Browser-Abnahme der öffentlichen Fassung (13.12.2026)

Geprüft wurde der öffentliche Kandidat `183b7ad` (PR #19), nachdem Codex fertig war. Vor dem Lauf liefen keine anderen
Test-Browser. Die Prüfung fand vier Mängel, die in diesem Nachtrag behoben sind:

| Befund | Korrektur |
|---|---|
| Die Lizenzkarte nannte Quellen ohne Links | Jede Quelle hat jetzt einen Link auf die Anbieterseite und auf die Lizenz (`https`, neues Fenster, `rel=noopener`) |
| Die CSV-Exporte enthielten keine Lizenzangabe | Alle Tabellen-CSVs tragen die Spalten Lizenz und Namensnennung |
| Der JSON-Export enthielt keinen Lizenzblock | `licence` mit Datensatzlizenz (CC BY-SA 3.0 DE) und sechs Namensnennungen |
| Die englische Lizenzkarte zeigte die Minimierungsliste auf Deutsch, Absätze hatten keinen Abstand | Text kommt jetzt aus i18n, Abstände per CSS |

| Lauf | Ergebnis |
|---|---|
| Neue Browserprüfung „Lizenzkarte, Namensnennungs-Links und Lizenzmetadaten in Exporten (DE, EN, mobil)“ und Modulblock (`E2E_ONLY="source validation"`) | **14 von 14**, Chromium und Edge. Der erste Lauf scheiterte nur an einer falschen Großschreibung in der Testerwartung |
| 320-px-Prüfung, erweitert um die Ansichten `line664` und `method` | bestanden |
| Gesamte Browser-Suite | **210 von 212** ([Protokoll](messprotokolle/browser-tests-oeffentlich.txt)). Die 2 Fehlschläge sind die Edge-Zeitmessung „fast filter input“ unter vierfacher CPU-Drosselung: Es kam kein auswertbarer Lauf zustande, ein Filter ging dabei nicht verloren. Diese Prüfung betrifft die Filter des Dashboards, nicht das Modul |
| Wiederholung `E2E_ONLY="fast filter"` | 16 von 18: wieder nur die Folge „Bezirk → Tag (End, dann Mausklick)“ in Edge ohne auswertbaren Lauf, kein verlorener Filter |
| Gegenprobe: dieselbe Prüfung auf dem unveränderten Reporting-Stand `7e29e11` (ohne Modul) | 13 von 18: dieselbe Folge scheitert dort in Chromium und Edge, obwohl dieser Stand zuvor 218 von 218 bestand. Die Fehlschläge hängen also von Zeitverhalten und Last des Testrechners ab, nicht vom Modul |
| Rechenschicht / `test_msv` / `test_frontend` / `test_premium_experience` / `ruff` | 12 von 12 / bestanden / bestanden / bestanden / ohne Befund |

Durchgesehen wurden die Bildschirmfotos der Lizenzkarte auf Deutsch, auf Englisch und mobil (390 px), des
Überblicks und beider Fallstudien:
- **Neuburg-Schrobenhausen:** 155 / 121 / 34 Fahrten, 78,1 %
- **Linie 664:** vier Stufen, „unbekannt“ bei fehlenden Abfahrten

Alle 48 Vergleichspaare und alle 1.140 Hinweise werden angezeigt.

## Nicht geprüft

- Screenreader, echte Mobilgeräte, Firefox und Safari
- Kontrast der neuen Balkenfarben. Sie nutzen vorhandene Design-Tokens (Petrol, Terrakotta), ein Messwert fehlt
- Fachliche Gegenprüfung der Pilotlogik selbst. Sie liegt beim Piloten (20 Tests, Validierungsbericht). Das
  Modul übernimmt dessen Ergebnisse.
