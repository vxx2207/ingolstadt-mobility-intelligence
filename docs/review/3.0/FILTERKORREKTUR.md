# Release-Fix 3.0: Verlust globaler Filter bei schnellen Eingaben

Befund der Release-Entscheidung (Codex, `FINAL-RELEASE-DECISION.md`, NO-GO für `9e44a1b`):
Eine schnelle zweite Filtereingabe kann den zuvor gewählten Filter löschen. Belegt wurde das in
beiden Reihenfolgen mit vertrauenswürdigen Browserereignissen (Verkehrstag → Landkreis und
Landkreis → Verkehrstag).

## Ursache

`setGlobal()` in `core/state.js` baute die neue URL aus dem Anwendungszustand `S`:

```js
const day = patch.day ?? S.day;
const kreis = patch.kreis ?? S.kreis;
location.hash = href(S.view, S.p, { day, kreis });
```

`S` folgt der URL aber erst, wenn der Router das `hashchange`-Ereignis verarbeitet hat
(`parseHash()`). Kommt die zweite Eingabe davor an, steht der erste Filter schon in der URL,
`S` enthält noch den alten Wert, und die zweite Eingabe überschreibt die URL damit.

Beleg aus der Negativkontrolle (Tastatur, Verkehrstag → Landkreis, Chromium ohne Drosselung):

| Zeit | Ereignis | URL zu diesem Zeitpunkt |
|---|---|---|
| 1013,0 ms | Klick Sonntag | `#/angebot` |
| 1030,2 ms | Landkreis 09186 | `#/angebot?tag=sonntag` |
| 1092,0 ms | hashchange | `#/angebot?kreis=09186` (Sonntag verloren) |

`setLocal()` hatte dieselbe Schwäche bei lokalen Parametern: Es schrieb Tag und Kreis aus `S`.

## Lösung

**`core/state.js`** (kleinstmögliche Änderung, Routing und Zustandsmodell unverändert):

- Neue interne Funktion `urlState()` liest den neuesten Zustand direkt aus `location.hash`:
  Ansicht, Tag, Kreis und lokale Parameter.
- `setGlobal()` führt die Änderung in diesen Zustand zusammen. Andere Filter behalten ihren
  neuesten Wert; bei mehrfacher Änderung desselben Filters gewinnt die letzte Eingabe.
- `setLocal()` übernimmt Tag und Kreis ebenfalls aus der URL und schreibt nicht, solange eine
  neuere Navigation in eine andere Ansicht noch aussteht.
- Für Links im alten Format (`#tag=…`) gilt weiter `S`, bis der Router sie übersetzt hat.

**`main.js`**, Fokus in der Kopfzeile: Die Kopfzeile mit den Filtern wird bei jeder Route neu
aufgebaut. Dabei ging der Tastaturfokus verloren; die nächste Taste traf die Seite statt des
Filters. In den Belastungsproben verschwand dadurch die zweite Eingabe ganz (Edge, 4× gedrosselt:
12 von 12 Versuchen ohne angenommene zweite Eingabe). Der Fokus bleibt jetzt auf demselben
Bedienelement. Das betrifft auch langsame Tastaturbedienung: Nach einer Kreisauswahl per
Tastatur blieb der Fokus vorher nicht auf der Liste.

Keine Wartezeiten, kein Debouncing, keine Sperren. URL-Format, Deep Links, `?lang=` und die
bisherigen Sprach- und Routingkorrekturen bleiben unverändert.

## Negativkontrolle am alten Stand `9e44a1b`

Codex-Skripte (`release-decision-pr17/pruefskripte/filter-race.mjs`) und die neuen Browser-Tests
gegen eine unveränderte Kopie von `9e44a1b`. Protokolle in
`messprotokolle/filter/negativkontrolle-9e44a1b/`.

| Probe | verwertbar | Filter verloren | nicht verwertbar |
|---|---|---|---|
| Codex Tastatur Tag → Kreis (`--keyboard-day-first`) | 10 | **10** | 4 |
| Codex Kreis → Tag, normale Ereignisse (`--trusted-reverse-only`) | 6 | **3** | 0 |
| Codex gleicher JavaScript-Task (`--same-task-only`) | – | **3 von 3** | – |
| Neue Browser-Tests, alle Sequenzen, Chromium und Edge | 43 | **32** | 65 |

In der Negativkontrolle schlugen außerdem beide programmatischen Fälle (zwei Änderungen im
selben Task) und der kombinierte Sprach-, Filter- und Modultest fehl. Während dieses Laufs
ging der Laptop kurz in den Ruhezustand. Daher stammen die beiden Netzwerkfehler in Edge; sie
werden nicht als Befund gezählt.

## Nachweis am korrigierten Stand

Protokolle in `messprotokolle/filter/korrigiert/` (Codex-Gesamtreihe in `filter-race-gesamtreihe.json`, der Fall „gleicher Task“ in `filter-race-gleicher-task.json`; das Skript schreibt beide Reihen sonst in dieselbe Datei).

| Probe | verwertbar | Filter verloren | nicht verwertbar |
|---|---|---|---|
| Codex Gesamtreihe (`filter-race.mjs`, 65 Läufe, 1× und 4× CPU, mit und ohne Abstand) | 62 | **0** | 0 (3 programmatisch: 0 verloren) |
| Codex Tastatur Tag → Kreis | 14 | **0** | 0 |
| Codex Warteschlange mit Renderblockade (`--overlap-only`) | 12 | **0** | 0 |
| Codex Kreis → Tag (`--trusted-reverse-only`) | 6 | **0** | 0 |
| Codex gleicher Task | – | **0 von 3** | – |
| Neue Browser-Tests, 4 Sequenzen × 2 CPU-Profile × 2 Browser | 48 | **0** | 7 |

„Verwertbar“ heißt: Beide Eingaben kamen als vertrauenswürdige Browserereignisse auf der Seite
an. Ein Lauf gilt nur dann als bestanden, wenn danach URL, aktive Filter, sichtbare
Filterbeschriftungen und angezeigte Daten übereinstimmen. Geprüft werden dafür die
Sonntagsabfahrten des Kreises (aus `oepnv.json` berechnet), die Gebietsangabe der Seite und die
Verkehrstagsangabe im Taktdiagramm. Nicht verwertbare Läufe werden getrennt ausgewiesen und nie
als bestanden gezählt.

## Neue Regressionstests (`tests/e2e/ingobility.e2e.mjs`)

1. Tag → Kreis mit echten Tastaturereignissen (Leertaste, Tab, Ende), 1× und 4× CPU
2. Kreis → Tag mit echten Tastaturereignissen (Ende, Umschalt+Tab, Leertaste), 1× und 4× CPU
3. Beide Reihenfolgen mit echtem Mausklick und Tastatur in der Liste, 1× und 4× CPU
4. Mehrere Änderungen vor dem ersten `hashchange` (gleicher Task): Tag + Kreis, Kreis + Tag,
   drei Änderungen
5. Mehrfache Änderung desselben Filters (letzte Eingabe gewinnt)
6. Zurücksetzen einzelner Filter und aller Filter
7. Browser-Zurück und -Vorwärts
8. Reload, direkter Deep Link und explizit gesetzter Standardwert `?tag=werktag`
9. Kombinierter Sprach-, Filter- und Modulwechsel bei zurückgehaltener EN-Antwort
10. Je Browser mindestens drei verwertbare Läufe pro Sequenz, keiner mit Filterverlust

Der Sprachtest „Nachprüfungsablauf“ wählt Tag und Kreis jetzt wieder unmittelbar nacheinander.
Die zuvor nötige Wartezeit zwischen den Filtern ist entfernt; der Test ist damit strenger.

## Testergebnisse am korrigierten Stand

| Prüfung | Ergebnis |
|---|---|
| Python-Suite (`scripts/qa_snapshot.py`, enthält die Browser-Tests in Chromium und Edge) | 232 von 233 bestanden, 0 fehlgeschlagen, 1 übersprungen (Live-Quellen) |
| Codex `route-stress.mjs` | 18 von 18 |
| Codex `language-stress.mjs` und `audit.mjs LANG-RACE LANG-TOGGLE` | alle bestanden |
| UX-Regression `regression.mjs --strict` | 17 von 17 |
| `ruff check src tests scripts` | ohne Befund |
| `node scripts/build_landing.mjs --check` | aktuell |
| Firefox, WebKit, Safari | nicht getestet (nicht installiert bzw. unter Windows nicht verfügbar) |

## Fachdaten

Die sieben zentralen Pakete sind gegenüber `9e44a1b` unverändert (`git diff` leer). SHA-256,
erste 16 Zeichen:

| Datei | SHA-256 |
|---|---|
| `oepnv.json` | `77bb6366c7724027` |
| `gemeinden.geojson` | `d9e66c6f5dcc30b1` |
| `acc/acc.json` | `9abfea1ad990337e` |
| `dq/dq.json` | `098090394fae611b` |
| `rt/rt.json` | `8804933fd67e1ade` |
| `tt/tt.json` | `36dfa02cba1420df` |
| `sim/ingobility_sim.json` | `b809296774f44a79` |

## Verbleibende Einschränkungen

- **Nicht verwertbare Läufe:** Ein Mausklick, der genau während des Neuaufbaus der Kopfzeile
  fällt (Maus gedrückt auf dem alten, losgelassen auf dem neuen Knopf), erzeugt im Browser keinen
  Klick. Diese Eingabe geht verloren, ohne einen anderen Filter zu verändern. In den neuen Tests
  betraf das 7 von 55 Versuchen.
- Die Belastungsproben sagen nichts über die Häufigkeit im normalen Betrieb.
- Die Anwendung schreibt Tag und Kreis nur aus der URL. Ein ungültiger Wert in einem Deep Link
  fällt wie bisher auf den Standard zurück.
