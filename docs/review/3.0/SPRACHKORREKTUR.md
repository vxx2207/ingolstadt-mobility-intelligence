# Release-Fix 3.0: Sprachzustand bei verspäteter Sprachdatei

Befund der Nachprüfung (Codex, `FINAL-RELEASE-RETEST.md`, NO-GO für `17effc1`): Eine
verspätete Antwort auf `assets/i18n/en.json` kann englische Texte unter aktivem DE-Schalter
und `html[lang=de]` dauerhaft anzeigen, auch in der nächsten Ansicht.

## Ursache

`core/i18n.js` setzte in `setLang()` die globale Sprache `LANG` **vor** den asynchronen
Abrufen der Wörterbücher und übernahm danach jede Antwort in `DICT`, auch wenn inzwischen
eine neuere Sprachwahl erfolgt war:

```js
LANG = lang;                                    // sofort global
FALLBACK = await fetchDict('de');
DICT = LANG === 'de' ? FALLBACK : await fetchDict(LANG);   // späte EN-Antwort überschreibt DICT
```

Ablauf des Fehlers: EN wählen (LANG = en, Abruf läuft) → DE wählen (LANG = de, DICT = DE,
Ansicht deutsch) → die zurückgehaltene EN-Antwort trifft ein → der erste Aufruf setzt
`DICT = EN` und `html[lang]` auf den inzwischen deutschen Wert. Ergebnis: englische Texte,
deutscher Schalter, `lang=de`. Die Navigationskennung in `route()` schützt davor nicht, weil
der Schreibzugriff in `setLang()` selbst geschieht.

Zwei weitere Stellen verstärkten den Fehler:

- `main.js`, Sprachschalter: `if (b.dataset.v === lang()) return;` Ein Klick auf die bereits
  dargestellte Sprache wurde verworfen und konnte eine ausstehende Anforderung nicht überholen.
- `main.js`, `route()`: Ein Deep Link `?lang=de` löste nur dann einen Sprachwechsel aus, wenn
  sich die aktive Sprache unterschied; eine noch ausstehende EN-Anforderung blieb wirksam.

## Lösung: die zuletzt angeforderte Sprache gewinnt

`core/i18n.js`:

- Jede Anforderung erhält eine fortlaufende Kennung (`REQ`). Angeforderte (`requestedLang()`)
  und aktive Sprache (`lang()`) sind getrennt.
- Wörterbücher werden zuerst in lokale Variablen geladen. Nur wenn die Anforderung danach
  noch die neueste ist, werden `FALLBACK`, `DICT`, `LANG`, `html[lang]` und die gespeicherte
  Wahl gemeinsam gesetzt. Eine überholte Anforderung ändert nichts und meldet `false`.
- Schlägt der Abruf der neuesten Anforderung fehl, bleibt die bisherige Sprache vollständig
  aktiv (`requestedLang()` fällt auf sie zurück), und der Fehler wird gemeldet.
- Fehlgeschlagene Abrufe werden aus dem Cache entfernt; der nächste Versuch lädt neu.

`main.js`:

- Der Sprachschalter ignoriert einen Klick nur, wenn die gewählte Sprache angezeigt wird
  **und** keine andere angefordert ist. Sonst überholt der Klick die ausstehende Anforderung.
- Neu gerendert wird nur, wenn `setLang()` die Sprache tatsächlich übernommen hat.
- Ein vorhandener `?lang=` im Deep Link folgt der Schalterwahl (er würde sonst beim nächsten
  Rendern zurückschalten).
- `route()` übernimmt ein explizites `?lang=` auch dann, wenn es der aktiven Sprache
  entspricht, aber eine andere Sprache noch geladen wird.

Keine Wartezeiten, kein Debouncing, keine Sperre des Sprachschalters. Die übrigen Dateien,
das Design und alle Datenexporte sind unverändert.

## Negativkontrolle am alten Stand (`17effc1`)

Prüfskripte von Codex (`retest-pr17/pruefskripte`), Chromium 145, Protokolle in
`messprotokolle/sprache/negativkontrolle-17effc1/`:

| Probe | Ergebnis |
|---|---|
| `route-stress.mjs filter-language`, 3 Läufe | 3 von 3 mit Abweichung: nach der späten EN-Antwort h1 und Titel „Service supply“ bei DE-Schalter und `lang=de`; danach `#/quellen?lang=de` mit „Data sources“ |
| `audit.mjs LANG-RACE` (Deep Links) | Abweichung: `#/abdeckung?lang=de` zeigt „Network coverage“ |
| `audit.mjs LANG-TOGGLE` (Schaltflächen) | Abweichung: `#/quellen?lang=de` zeigt „Data sources“, DE-Schalter aktiv |

## Wiederholung am korrigierten Stand

Protokolle in `messprotokolle/sprache/korrigiert/`:

| Probe | Ergebnis |
|---|---|
| `route-stress.mjs` (alle sechs Szenarien, je 3 Läufe) | 18 von 18 bestanden, darunter filter-language 3 von 3 |
| `audit.mjs LANG-RACE LANG-TOGGLE` | bestanden |
| `audit.mjs SIM-BOTH EXECUTIVE FILTERS MODULES-1440 MODULES-390 LANDING DEMO` | alle bestanden |

## Neue Regressionstests (`tests/e2e/ingobility.e2e.mjs`)

Jede Sequenz läuft in einem frischen Browserkontext und prüft am Ende gemeinsam:
Wörterbuch (sichtbare h1, Sidebar), aktiven Schalter, `html[lang]`, Browsertitel, Datumsformat
der Kopfzeile, gespeicherte Sprache, aktive Navigation, Route und Filter, Ladezustand und
genau einen Ansichtscontainer.

| Test | Ablauf |
|---|---|
| Nachprüfungsablauf, Lauf 1 bis 3 | DE öffnen, EN-Antwort zurückhalten, EN und DE klicken, Sonntag und Kreis 09186 wählen, EN zustellen; danach `#/quellen?lang=de` |
| Deep Links überholen eine ausstehende Anforderung | `?lang=en` zurückgehalten, dann `?lang=de`; späte EN-Antwort; weitere Deep Links DE und EN; Schalter nach EN-Deep-Link |
| Viele schnelle Wechsel | EN zurückgehalten, dann DE, EN, DE, EN; nach allen Antworten bleibt EN; anschließend EN → DE → EN |
| Erneute Wahl der angezeigten Sprache | EN zurückgehalten, DE (bereits angezeigt) klicken, EN zustellen: DE bleibt |
| Wechsel mit Modulwechsel | EN zurückgehalten, Datenquellen öffnen, EN zustellen: Datenquellen auf Englisch |
| Zurück, Vorwärts, Neu laden | Sprache bleibt über Verlauf und Reload erhalten |
| Fehlgeschlagener Abruf | EN-Abruf mit HTTP 503: DE bleibt vollständig; zweiter Versuch lädt EN |

EN → DE → EN mit verzögerter **DE**-Antwort ist in der Anwendung nicht herstellbar: Das
deutsche Wörterbuch ist zugleich Rückfallwörterbuch und wird beim Start immer zuerst geladen.
Die Sequenz ist daher ohne Verzögerung geprüft.

## Testergebnisse

| Prüfung | Ergebnis |
|---|---|
| Browser-Tests (Chromium, Edge) | 132 von 132, davon je Browser 10 neue Sprachtests |
| Python-Suite (`scripts/qa_snapshot.py`, enthält die Browser-Tests) | 232 von 233, 1 planmäßig übersprungen (Live-Quellen) |
| UX-Regressionsprüfungen aus dem Audit (`regression.mjs --strict`) | 17 von 17 |
| `ruff check src tests scripts` | ohne Befund |
| `node scripts/build_landing.mjs --check` | Einstiegsseite aktuell |

Bei der Entwicklung der neuen Tests fiel ein bestehendes Verhalten auf, das nicht zur
Sprachumschaltung gehört: Wird ein zweiter Filter gewählt, bevor die Anwendung den ersten
Filterwechsel verarbeitet hat (unter einer Millisekunde, nur automatisiert erreichbar), baut
der Filter die URL aus dem zuletzt gerenderten Zustand. Die Tests warten deshalb wie die
Probe von Codex, bis jeder Filterschritt gerendert ist. Die Anwendung ist an dieser Stelle
unverändert.

## Fachdaten

Die sieben zentralen Pakete (`oepnv.json`, `gemeinden.geojson`, `acc/acc.json`, `dq/dq.json`,
`rt/rt.json`, `tt/tt.json`, `sim/ingobility_sim.json`) sind gegenüber `17effc1` bytegleich.
Geändert sind nur `core/i18n.js`, `main.js`, die Browser-Tests, `dashboard/qa.json` und diese
Dokumentation.
