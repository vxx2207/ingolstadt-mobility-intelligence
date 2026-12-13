# Release-Fix 3.0: Konsistente Navigation, Filter- und Sprachzustände

Befund der Nachprüfung (Codex, `FINAL-FILTER-RETEST.md`, NO-GO für
`5c5c70ed1dd2e71172a4c68495a6eeb67815dcb7`): Codex hat zwei P1-Fehler festgestellt.

- **P1-A:** Wählt man einen Filter und klickt sofort einen Modul-Link in der Seitenleiste, geht der Filter verloren.
  Beispiel: Sonntag in Verkehrsangebot, dann sofort „Gemeindevergleich“. Ergebnis: `#/gemeinden` statt
  `#/gemeinden?tag=sonntag`. Die Seite zeigt dann Werktagswerte bzw. 68 statt 19 Gemeinden.
- **P1-B:** Während ein englischer Deep Link lädt, wird ein Filter geändert. Danach sind Wörterbuch, Speicher und
  `html[lang]` englisch, Sprachschalter, Navigation, Titel und Inhalt aber deutsch. Erst ein Reload behebt das.

## Gemeinsame technische Ursache

Die Anwendung hat zwei Zustände:

- **Gewünschter Zustand:** die URL. Jede Eingabe schreibt sie sofort.
- **Gerenderter Zustand:** `S` und das DOM. Beide folgen der URL erst, wenn der Router das `hashchange`
  verarbeitet hat.

Mehrere Schreibpfade bauten neue Ziele aus dem gerenderten statt aus dem gewünschten Zustand. Hinzu kam ein
Sprachpfad, der einen gültigen Zustand ohne Neuaufbau der Oberfläche übernahm.

| Stelle (Stand `5c5c70e`) | Fehler | Folge |
|---|---|---|
| `href()` | Tag und Kreis kamen aus `S`. `lang` wurde nie übernommen. | Jeder Link und jedes `go()` trug den zuletzt **gerenderten** Filter. |
| `updateSidebar()` | baut die Seitenleisten-Links erst im Router neu auf | Ein Klick vor dem ersten `hashchange` nutzt den alten Link (P1-A). |
| Links in Ansichten und Dialogen | dieselbe Entstehung wie die Seitenleisten-Links | dieselbe Lücke wie P1-A, z. B. Haltestellen-Links im Gemeindeprofil |
| `urlState()` / `setGlobal()` | `lang` fehlte im Zustand und damit im neu gebauten Hash | Ein Filter löschte ein explizites `?lang=en` (P1-B, P2 „Teilen“). |
| `route()` | wartete auf die Sprachdatei. War die Route inzwischen veraltet, wendete `setLang()` die Sprache trotzdem an, aber niemand renderte neu. | Wörterbuch EN, Oberfläche DE, ohne Reload dauerhaft (P1-B). |
| Sprachschalter | schrieb `?lang=` erst nach dem Eintreffen der Sprachdatei | Ein Filter oder Link dazwischen trug noch die alte Sprache. Der Router schaltete dann zurück. Dieser Fehlertyp wurde erst durch die Korrektur der Links wirksam und ist mit behoben. |

## Gewählte Zustandsarchitektur

Der Router wurde nicht neu geschrieben. Er wartet nur nicht mehr auf Sprachdateien. Die übrige Änderung legt fest,
wer welchen Zustand liest und schreibt.

**Invarianten**

1. **Zielmodul:** steht im Pfad der URL. Ein Link bestimmt nur das Zielmodul und dessen eigene lokale Parameter.
2. **Verkehrstag und Landkreis:** sind global. Sie werden nur über `setGlobal()` geändert. Jede Navigation
   übernimmt den **neuesten** Wert aus der URL.
3. **Lokale Parameter:** gehören zu genau einer URL. Sie werden nie in ein anderes Modul übertragen.
   `setLocal()` schreibt nicht, solange eine neuere Navigation in ein anderes Modul aussteht.
4. **Gewünschte Sprache:** ist ein explizites `?lang=` der URL, sonst die zuletzt gewählte Sprache. Sie bleibt bei
   jeder Filter- und Navigationsänderung erhalten. Nur eine neuere Sprachwahl ersetzt sie.
5. **Tatsächlich angewendete Sprache** (`lang()`, Wörterbuch, `html[lang]`, Speicher): wechselt nur durch die
   neueste Sprachanforderung (`setLang()`, unverändert).
6. **Aktueller Navigationsvorgang:** Jede Route erhält eine eigene Kennung (unverändert). Wird eine Sprache
   angewendet, wird die **jeweils aktuelle** Route neu gerendert, egal welche Route sie angefordert hat.

**Umsetzung**

`dashboard/assets/js/core/state.js`:

- `urlState()` liefert zusätzlich `lang`.
- Neu: `desired()`. Sie gibt die URL zurück, bei Links im alten Format ersatzweise `S`.
- `href()` nimmt Tag, Kreis und explizites `lang` aus `desired()`. Globale Schlüssel in `params` werden
  ignoriert. Damit folgen auch `go()`, `setGlobal()` und `setLocal()` dem gewünschten Zustand.
- Neu: `currentLink(h)`. Sie behält Zielmodul und lokale Parameter eines Links und setzt den globalen Teil
  aus der URL.
- Neu: `setUrlLang(l)`. Sie ersetzt ein vorhandenes `?lang=` sofort per `replaceState`. Es entsteht kein
  Verlaufseintrag und kein Rendern.

`dashboard/assets/js/main.js`:

- **Links (P1-A):** Ein Listener im Capture-Modus läuft unmittelbar vor jeder Benutzung eines App-Links. Er setzt
  den globalen Teil des Links aus der URL, für alle Links mit `href="#/..."`: Seitenleiste, Ansichten, Dialoge und
  Brotkrumen. Abgedeckt sind
  - `mousedown`, `click` (auch Tastatur-Enter), `auxclick` (Mittelklick)
  - `contextmenu` (z. B. „In neuem Tab öffnen“), `dragstart`
  - `focusin` und `mouseover` (Statusleiste)

  Der Link bleibt ein normaler Link. Native Funktionen, modifizierte Klicks und das Öffnen in neuen Tabs
  funktionieren unverändert. Das Neusetzen der Links in `updateSidebar()` bleibt zusätzlich bestehen.
- **Sprache (P1-B):** Neu ist `requestLang()`. Der Router wartet nicht mehr auf eine Sprachdatei: Bis sie eintrifft,
  zeigt die Seite die aktive Sprache vollständig und konsistent. Wird die Anforderung angewendet und weicht die
  Sprache von der dargestellten ab (`shownLang`), werden Shell-Texte, Seitenleiste und die aktuelle Route neu
  aufgebaut.
- **Sprachschalter:** schreibt ein vorhandenes `?lang=` sofort um. Schlägt die Anforderung fehl, wird es
  zurückgesetzt.
- **Fokus:** Die bisherige Regel gilt unverändert: Bei einem Modulwechsel gegenüber der vorigen Navigation
  wandern Fokus und Scrollposition zum Inhalt. Ein Neuaufbau nach einem Sprachwechsel (`route({ relocalize: true })`)
  bewegt den Fokus nicht, er bleibt auf dem Sprachschalter. Hat dieser Neuaufbau einen noch nicht fertigen
  Modulwechsel überholt, übernimmt er dessen ausstehende Fokusbewegung (`moveDue`). Das ersetzt den früheren
  Parameter `force`.

Es gibt keine Wartezeiten, kein Debouncing, keine Eingabesperren und keine verworfenen Eingaben.
Das URL-Format bleibt gleich. Neu ist nur, dass ein explizites `lang` bei jeder Änderung erhalten bleibt. Deep
Links, Links im alten Format und `setLang()` mit der Regel „neueste Anforderung gewinnt“ sind unverändert.

**Auch geprüfte Schreibpfade:**

| Schreibpfad | Ergebnis |
|---|---|
| `go()` | folgt dem gewünschten Zustand; Aufrufer: Klick auf Gemeinde oder Haltestelle in der Karte von Abdeckung, Executive und Lücken |
| Demo (`href(…, { day, kreis: '' })`) | setzt die Filter bewusst ausdrücklich und übernimmt jetzt ein explizites `lang` |
| `setLocal()` | alle Ansichten mit lokalen Parametern |
| Ersatzroute bei unbekanntem Modul | geprüft |
| Übersetzung von Links im alten Format | unverändert, weil `S` dort noch bis zur Übersetzung gilt |

Die App setzt in keinem Link selbst einen globalen Filter. Gesucht wurde nach `href(` mit drittem Argument und
nach fest kodierten `#/…`-Links. Deshalb darf `currentLink()` den globalen Teil jedes App-Links ersetzen.

**P2 im selben Zug (ohne zusätzliches Architektur- oder Designrisiko):**

- **Explizites `lang` in geteilten Links:** bleibt erhalten. Das folgt direkt aus Invariante 4.
- **Fokus nach vollständigem Reset:** Verschwindet der Reset-Knopf, liegt der Fokus jetzt auf dem aktiven
  Verkehrstag. Tab führt zum nächsten Filter.
- **Verschiebung der Filterelemente:** **zurückgestellt.** Der Reset-Knopf erscheint und verschiebt dadurch die
  Nachbarn. Eine Behebung wäre eine Layoutänderung der Kopfzeile auf allen Breiten mit eigenem Design- und
  Regressionsrisiko. Keine Eingabe geht verloren, die betroffenen Mausversuche zählen als „nicht verwertbar“.

## Geänderte Dateien

| Datei | Änderung |
|---|---|
| `dashboard/assets/js/core/state.js` | gewünschter Zustand mit `lang`; `href()`, `go()`, `setGlobal()` und `setLocal()` lesen ihn; neu `currentLink()` und `setUrlLang()` |
| `dashboard/assets/js/main.js` | Links vor der Benutzung auffrischen; `requestLang()` statt wartender Router; `shownLang` und `moveDue`; Sprachschalter; Fokus nach Reset |
| `tests/e2e/ingobility.e2e.mjs` | 27 neue Prüfungen je Browser (Zustandsmatrix, P1-A, P1-B, Folgefälle, Fokusregel); `E2E_ONLY` für gezielte Läufe |
| `docs/review/3.0/ZUSTANDSKONSISTENZ-KORREKTUR.md` | dieser Bericht |
| `docs/review/3.0/messprotokolle/zustand/` | Protokolle der Negativkontrolle und des korrigierten Stands |

Fachdaten, Kennzahlen, Styles, Texte und Wörterbücher sind unverändert.

## Negativkontrollen am unveränderten Stand `5c5c70e`

Für die Negativkontrolle wurde eine unveränderte Kopie von `dashboard/` aus `5c5c70e` erzeugt (`git archive`).
Die Läufe nutzten Chromium Headless Shell aus Playwright und das installierte Microsoft Edge, nacheinander.

**Codex-Skripte aus `filter-retest-pr17/pruefskripte`, Chromium:**

| Probe | `5c5c70e` | korrigiert |
|---|---|---|
| `zeiger.mjs` P1-A Tag (Zeiger schon am Link, Leertaste, Klick) | **3 von 3** Filter verloren (`#/gemeinden`) | 0 von 3, `#/gemeinden?tag=sonntag`, Sonntagsspalten |
| `zeiger.mjs` P1-A Kreis (Ende, Klick) | **2 von 3** Filter verloren (68 statt 19 Gemeinden) | 0 von 3, 19 Gemeinden |
| `deeplink.mjs` P1-B (EN zurückgehalten, Sonntag, Freigabe) | **3 von 3** inkonsistent: Wörterbuch EN, Schalter DE, Überschrift „Gemeindevergleich“ | 0 von 3, alles EN, „Municipality comparison“ |
| Kontrollläufe ohne Eingriff (je 1) | korrekt | korrekt |

Protokolle: `messprotokolle/zustand/negativkontrolle-5c5c70e/codex-*.json` und
`messprotokolle/zustand/korrigiert/codex-*.json`.

**Neue Browser-Tests gegen `5c5c70e`** (dieselbe Testdatei, nur das Dashboard ausgetauscht):
`messprotokolle/zustand/negativkontrolle-5c5c70e/zustandstests.json`.

| Gruppe | Chromium | Edge |
|---|---|---|
| P1-A Tag, 1× CPU | 3 von 3 inkonsistent | 3 von 3 inkonsistent |
| P1-A Kreis, 1× CPU | 3 von 3 inkonsistent | 2 von 3 inkonsistent |
| P1-A Tag, 4× CPU | 3 von 3 inkonsistent | 1 von 3 inkonsistent |
| P1-A Kreis, 4× CPU | 1 von 3 inkonsistent | 0 von 3 |
| P1-B (EN-Deep-Link, Filter, Freigabe) | 3 von 3 inkonsistent | 3 von 3 inkonsistent |
| Matrix Tag → Modul | 1 von 2 | 1 von 2 |
| Matrix Kreis → Modul | 2 von 2 | 1 von 2 |
| Matrix Sprache → globaler Filter (`lang` verloren) | 2 von 2 | 2 von 2 |
| Matrix Modul → Sprache (`lang` verloren) | 2 von 2 | 2 von 2 |
| Mehrere Aktionen vor dem ersten `hashchange` | fehlgeschlagen | fehlgeschlagen |
| Neuer Tab, Kontextmenü, Mittelklick | fehlgeschlagen | fehlgeschlagen (neuer Tab `#/gemeinden`) |
| Verzögerte Daten, Sprachdatei mit Fehler | fehlgeschlagen (Kreis verloren) | fehlgeschlagen (`lang` verloren) |
| Reset und Fokus (P2) | fehlgeschlagen (Fokus auf BODY) | fehlgeschlagen |

**Summe:** 74 Serienversuche, alle verwertbar. **35 inkonsistent.** Von den 40 Prüfungen dieses Laufs schlugen 25
fehl. Der später ergänzte Fokustest besteht an `5c5c70e`, weil die Fokusregel dort noch die ursprüngliche war.
Die anderen Matrixfälle bestanden schon am alten Stand. Das ist erwartet: Tag ↔ Kreis, Modul → Filter,
Filter ↔ lokaler Parameter, Filter → Sprache und Sprache → Modul ohne explizites `lang` waren nicht betroffen.

## Im Verlauf gefundene und behobene Regression

Der erste Korrekturstand `309e8bedb97c4e2ae45caf59d1da2de3080ba749` hatte eine Fokusregel eingeführt, die sich
nach dem zuletzt **fertig gerenderten** Modul richtete. Codex' `route-stress.mjs` deckte den Fehler auf: In der
Probe `original-sequence` blieb in 2 von 3 Läufen der Fokus nicht auf dem Inhalt. Der Ablauf war
Quellen → Erreichbarkeit (Daten zurückgehalten) → Angebot → Quellen, zwei Modulwechsel wurden also überholt.

Mit `d8f7d90d280b3044c9b72d554dfb019de4a1625c` gilt wieder die bisherige Regel. Nur der Neuaufbau nach einem
Sprachwechsel übernimmt eine noch ausstehende Fokusbewegung. Ein neuer deterministischer Test hält dafür die Daten
und das Ansichtsmodul zurück. Er schlägt an `309e8be` in Chromium und Edge fehl und besteht an `5c5c70e` und am
korrigierten Stand. `309e8be` wurde nie gepusht.

## Ergebnisse am korrigierten Stand

Alle Läufe beziehen sich auf `d8f7d90d280b3044c9b72d554dfb019de4a1625c`. Die Codex-Skripte liefen gegen
eine `git archive`-Kopie genau dieses Commits. Gestartet wurde jeweils ein Browser, nacheinander. Protokolle liegen
in `messprotokolle/zustand/korrigiert/`.

**Zustandsmatrix und P1-Tests** (`zustandstests.json`; ab dem zweiten Versuch einer Serie mit gelöschtem
Sprachspeicher, also wie ein frischer deutscher Kontext):

| Prüfung | Chromium | Edge |
|---|---|---|
| P1-A Tag → Modul, Zeiger am Link, 1× / 4× CPU, danach Zurück, Vorwärts, Reload | 3/3 und 3/3 konsistent | 3/3 und 3/3 konsistent |
| P1-A Kreis → Modul, 1× / 4× CPU, danach Zurück, Vorwärts, Reload | 3/3 und 3/3 | 3/3 und 3/3 |
| P1-B EN-Deep-Link, Sonntag, verspätete EN-Datei; geteilter Link in frischem DE-Kontext | 3/3 | 3/3 |
| Matrix: Tag → Kreis, Kreis → Tag | je 2/2 | je 2/2 |
| Matrix: Tag → Modul, Kreis → Modul | je 2/2 | je 2/2 |
| Matrix: Modul → globaler Filter | 2/2 | 2/2 |
| Matrix: globaler Filter → lokaler Parameter, lokaler Parameter → globaler Filter | je 2/2 | je 2/2 |
| Matrix: Sprache → globaler Filter, globaler Filter → Sprache (EN verzögert) | je 2/2 | je 2/2 |
| Matrix: Sprache → Modul, Modul → Sprache (EN verzögert) | je 2/2 | je 2/2 |
| Mehrere Aktionen vor dem ersten `hashchange` (Filter + Link, `setGlobal` + `go()`, Link + Filter, Kreis gesetzt und zurückgesetzt + Link, Sprache + Filter + Link) | bestanden | bestanden |
| Neuer Tab (Strg+Klick), Kontextmenü, Mittelklick, Fokus vor dem `hashchange` | bestanden | bestanden |
| Verzögerte Ansichtsdaten (`gemeinden.geojson` +1,5 s), Sprachdatei HTTP 503 und Wiederholung | bestanden | bestanden |
| Vollständiger Reset per Tastatur: Fokus, Tab, Modulwechsel direkt danach | bestanden | bestanden |
| Fokusregel bei überholten Modulwechseln und bei Neuaufbau nach Sprachwechsel | bestanden | bestanden |

Summe der Serien: **74 Versuche, 74 verwertbar, 74 konsistent, 0 inkonsistent.** Geprüft wurden jeweils:
- URL: Modul, Tag, Kreis, explizites `lang` und lokaler Parameter;
- aktive Bedienelemente;
- Sprache: Wörterbuch, angeforderte Sprache, `html[lang]`, Speicher und Sprachschalter;
- Texte: Navigation, Titel, Überschrift und Sprunglink;
- Inhalt: Ladezustand, Anzahl der Gemeinden und die Spalten des gewählten Tags bzw. die Taktbeschriftung.

**Bestehende Prüfungen**

| Prüfung | Ergebnis |
|---|---|
| Browser-Suite `tests/e2e/ingobility.e2e.mjs`, Chromium und Edge (alle bisherigen Prüfungen plus 27 neue je Browser) | **198 von 198** bestanden (`browser-tests.txt`) |
| darin: ursprüngliche schnelle Filterfolgen | 71 Versuche, 45 verwertbar, **0 Filterverluste**, 26 nicht verwertbar (`filtertests.json`) |
| Python-Suite (`pytest`, ohne den Browser-Wrapper, der dieselbe Suite oben aufruft) | 231 bestanden, 1 übersprungen (Kreuzvalidierung, unverändert), 0 fehlgeschlagen |
| `ruff check src tests scripts` | ohne Befund |
| `node scripts/build_landing.mjs --check` | aktuell |
| Firefox, WebKit/Safari | nicht getestet (nicht installiert bzw. unter Windows nicht verfügbar) |

**Codex-Prüfskripte** (`filter-retest-pr17/pruefskripte`, unverändert, außer der ausgewiesenen Variante unten):

| Skript | Ergebnis am Commit `d8f7d90` |
|---|---|
| `zeiger.mjs` (P1-A), Chromium / Edge | je 8 von 8 mit erhaltenem Filter, davon je 2 Kontrollläufe; Sonntagsspalten bzw. 19 Gemeinden |
| `deeplink.mjs` (P1-B), Chromium / Edge | je 3 von 3 vollständig EN („Municipality comparison“, Schalter EN), `lang=en` bleibt in der URL; Kontrolllauf korrekt |
| `angrenzend.mjs nav` | 20 von 20 angenommen, 0 Filterverluste (vorher laut Codex 20 Verluste bei 32 Folgen) |
| `angrenzend.mjs states` | alle 9 Folgen konsistent; `lang-link` behält jetzt `lang=en`; `pending-language` endet in EN |
| `angrenzend.mjs focus` | Reset: Fokus auf „Werktag“, Tab zu „Samstag“ (vorher BODY und Menü); Mobilmenü und Sprachschalter unverändert |
| `angrenzend.mjs mouse`, Chromium / Edge | 16 bzw. 19 angenommen ohne Verlust; 8 bzw. 5 nicht angenommen (P2 „bewegliches Klickziel“) |
| `ziel.mjs`, Chromium / Edge | je 8 von 9; Wiederholung 8 von 9 (Chromium) und 9 von 9 (Edge); jeder angenommene Lauf mit korrektem Endzustand (zum Klick-Timeout siehe unten) |
| `filter-direct.mjs` | 65 Läufe, 62 echte Paare, 0 Verluste; programmatisch 0 Verluste |
| `filter-direct.mjs --overlap-only` | 12 von 12, 0 Verluste |
| `filter-race.mjs --keyboard-day-first` / `--trusted-reverse-only` / `--same-task-only` | 14/0, 6/0, 3 programmatisch/0 Verluste |
| `fokus.mjs --exclusive`, Chromium | 53 von 53 geplanten Läufen, 38 OK, 15 Beobachtungen, 0 Prüffehler |
| `fokus.mjs --exclusive`, Edge | 48 von 53, Wiederholung 51 von 53; 0 Verluste, 0 Prüffehler; je ein Lauf Code C (siehe unten) |
| `audit.mjs LANG-RACE LANG-TOGGLE` | 2 von 2 |
| `language-stress.mjs` | 12 von 12, einschließlich HTTP 503 und Wiederholung |
| `regression.mjs --strict` (UX) | 17 von 17 |
| `route-stress.mjs` | 15 von 18; `filter-language` 0 von 3 wegen geänderter URL-Erwartung (siehe unten) |
| `route-stress.mjs`, Variante `filter-language` mit erhaltenem `lang=de` | 3 von 3 |

**`route-stress.mjs filter-language`: Konflikt mit der Erwartung, keine Regression.** Die Probe beginnt mit
`#/angebot?lang=de`. Nach dem Tag- und dem Kreisfilter erwartet sie exakt `#/angebot?tag=sonntag` bzw.
`#/angebot?tag=sonntag&kreis=09186`, also **ohne** `lang=de`. Das ist genau das Verhalten, das Codex als P2
(„expliziter Sprachparameter geht verloren“) befundet hat und das dieser Auftrag behebt. Die Anwendung schreibt
jetzt `…&lang=de`, die Probe wartet deshalb vergeblich auf den alten Hash.

Die Variante `route-stress-lang-erhalten.mjs` ändert nur diese beiden erwarteten Hashes:

```diff
-  const last = '#/angebot?tag=sonntag&kreis=09186';
+  const last = '#/angebot?tag=sonntag&kreis=09186&lang=de';
-    await check(page,rows,'Tagesfilter bei ausstehendem EN','#/angebot?tag=sonntag');
+    await check(page,rows,'Tagesfilter bei ausstehendem EN','#/angebot?tag=sonntag&lang=de');
```

Alle übrigen Schritte und Prüfungen sind unverändert: Titel, Überschrift, Navigation, Sprache, Schalter, Ladezustand,
Fokus, Tag und Kreis, späte EN-Antwort, DE- und EN-Deep-Links. Ergebnis: 3 von 3 bestanden. Ob die Original-Probe
angepasst wird, entscheidet Codex.

## Nicht verwertbare Versuche

Ein Versuch ist **verwertbar**, wenn alle Eingaben als vertrauenswürdige Browserereignisse
(`isTrusted`) auf der Seite angekommen sind. Nur verwertbare Versuche werden bewertet. Nicht verwertbare werden
getrennt gezählt und nie als bestanden gewertet.

| Quelle | Versuche | verwertbar | nicht verwertbar | Ursache der nicht verwertbaren |
|---|---:|---:|---:|---|
| Neue Zustandsserien (beide Browser) | 74 | 74 | 0 | – |
| Ursprüngliche schnelle Filterfolgen in der Browser-Suite | 71 | 45 | 26 | Klick oder Taste fiel in den Neuaufbau der Kopfzeile; die zweite Eingabe erreichte die Seite nicht (P2) |
| Codex `angrenzend.mjs mouse` | 48 | 35 | 13 | wie oben, Mausposition vor der ersten Änderung gespeichert |
| Codex `filter-direct.mjs` | 65 | 62 | 0 | 3 programmatische Fälle, getrennt gezählt |

**Abgebrochene Läufe vor der ersten Eingabe** (Messumgebung, kein Befund der Anwendung):

- **Codex `fokus.mjs`, Edge:** Je ein Lauf bei 4× CPU überschritt beim Laden der Startseite das Zeitlimit von
  3,5 s. Das war vor jeder Eingabe (Code C). Das Skript beendet die Gruppe danach, deshalb 48 bzw. 51 von 53.
  Gegenkontrolle: Dieselbe Reihe gegen `5c5c70e` lieferte auf diesem Rechner ebenfalls einen solchen Abbruch (44 von 53).
- **Codex `ziel.mjs`:** Je ein Klick-Timeout beim ersten Versuch mit 4× CPU, wechselnd zwischen den Browsern.
  Gegenkontrolle an `5c5c70e`: Edge ebenfalls 1 von 9.

Protokolle der Gegenkontrolle: `negativkontrolle-5c5c70e/codex-*-lokal.json`. Diese Läufe werden nicht als
bestanden gezählt.

## Fachdatenpakete

Die sieben zentralen Pakete sind gegenüber `5c5c70e` unverändert: `git diff` leer, SHA-256 identisch.

| Datei | SHA-256 |
|---|---|
| `oepnv.json` | `77bb6366c7724027c7a8108408bb560f10687fa3afec05bc49f90a5e99f90782` |
| `gemeinden.geojson` | `d9e66c6f5dcc30b1f239d961075f41ef99b12bf7dc0821300c1a630908f2d9e8` |
| `acc/acc.json` | `9abfea1ad990337e22014820b12d69c6b634a31ca4b99fc87ab4b342d64ed749` |
| `dq/dq.json` | `098090394fae611b4d16246bf3531e126baedb2e42c65613b0f6f5e261fa82a0` |
| `rt/rt.json` | `8804933fd67e1ade1f1c8b789844f7b81bf13b5e4cc251c2e2550e8ca6be9405` |
| `tt/tt.json` | `36dfa02cba1420df5d0fb5f4f855571ba505c279704ba001413139a26c06d879` |
| `sim/ingobility_sim.json` | `b809296774f44a7966c61d6bf39612422b1d69e5eb9b3d1fe0921444b33f1b66` |

## Commit und CI

| Bezug | Wert |
|---|---|
| Korrekturstand (Produktcode und Tests) | `d8f7d90d280b3044c9b72d554dfb019de4a1625c` |
| Erster Korrekturcommit (im selben Push) | `309e8bedb97c4e2ae45caf59d1da2de3080ba749`, durch `d8f7d90` ergänzt (Fokusregel) |
| GitHub Actions für genau `d8f7d90` | [CI #46](https://github.com/vxx2207/ingolstadt-mobility-intelligence/actions/runs/49054563237): Python 3.10 und 3.12 auf Ubuntu, Windows und macOS erfolgreich (6 von 6), Live Sources planmäßig übersprungen |
| Ausgangsstand | `5c5c70ed1dd2e71172a4c68495a6eeb67815dcb7` |

Der Commit mit diesem Bericht und den endgültigen Protokollen folgt auf `d8f7d90`. Er ändert nur Dateien unter
`docs/review/3.0/`. Den SHA dieses Kopf-Commits und seinen CI-Lauf nennt der Entwicklungsbericht in PR #17.
Die CI führt keine Browser-Tests aus, die Browserergebnisse oben stammen aus den lokalen Läufen.

## Verbleibende Risiken

- **Links:** Das Auffrischen beruht darauf, dass der Browser das Linkziel erst nach den Klick-Listenern liest.
  So ist es im HTML-Standard festgelegt und in Chromium und Edge geprüft. Firefox und WebKit/Safari sind hier
  nicht installiert und **nicht getestet**.
- **Sprachwechsel per Deep Link:** Wird eine noch nicht geladene Sprache angefordert, zeigt das geöffnete Modul
  kurz die aktive Sprache, vollständig und konsistent. Nach dem Eintreffen der Sprachdatei wird es neu gerendert.
  Vorher blieb in dieser Zeit die alte Ansicht stehen. Der Kaltstart mit `?lang=` wartet wie bisher und zeigt
  sofort die gewünschte Sprache.
- **Belastungsproben:** Die Serien prüfen feste, gezielte Folgen. Über die Häufigkeit im Alltag sagen sie nichts.
- **Nicht verwertbare Mausfolgen:** Fällt ein Klick genau in den Neuaufbau der Kopfzeile, kann er weiterhin
  ausbleiben (P2 „bewegliches Klickziel“, zurückgestellt). Dabei geht keine bereits angenommene Eingabe verloren.
- **Weitere Grenzen:** Kein Test auf echten Mobilgeräten, keine Screenreader-Sprachausgabe, keine externe
  Pages-Prüfung.

Dieser Bericht ist keine Freigabe. Die unabhängige Nachprüfung übernimmt Codex. Über den Merge entscheidet der
Projektinhaber.
