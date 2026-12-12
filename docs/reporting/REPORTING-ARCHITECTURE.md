# Reporting Center: Architektur

Stand: Ingobility 3.1 (Entwicklungsbranch `feature-reporting-intelligence`, Basis `17effc1`).

Das Reporting Center überführt die vorhandenen, validierten Datenexporte in druckfertige
Berichte. Es rechnet nichts neu aus Rohdaten, braucht kein Backend und lädt keine
zusätzliche Bibliothek. Alles läuft im Browser auf GitHub Pages.

## Schichten

```
oepnv.json ─┐
acc/acc.json ├─ 1 sources.js ──► 2 metrics.js ──► 3 rules.js
dq/dq.json ─┘   (einziger         (Kennzahlen,     (Prüfregeln)
                 Netzzugriff)      rein)               │
                                       │               │
                       4 config.js ──► 5 build.js ◄────┘
                       (Registry,      (Berichtsvorlagen → sprachneutrales Berichtsmodell)
                        Validierung)        │
                     ┌──────────────────────┼───────────────────────┐
                     ▼                      ▼                       ▼
              6a format.js            6b svg.js               7 export.js
              (Zahlen, Texte DE/EN)   (Diagramme als SVG)     (CSV, JSON, Tabellen-Schnittstelle)
                     └──────────────┬───────┴───────────────────────┘
                                    ▼
                          views/berichte.js  (Konfiguration, A4-Vorschau, Druck, Downloads)
                          assets/css/report.css (Bildschirm und @media print)
```

| Schicht | Datei | Aufgabe | rein* |
|---|---|---|---|
| 1 Datenbeschaffung | `report/sources.js` | nutzt die gecachten Loader aus `core/data.js`; optionale Quellen dürfen fehlen | nein |
| 2 Kennzahlen | `report/metrics.js` | Region-, Kreis- und Gemeindekennzahlen, Anteile, je-1.000-Werte, Fußwegerreichbarkeit, Datenqualitätszusammenfassung, Datenstände | ja |
| 3 Prüfregeln | `report/rules.js` | regelbasierte Prüfempfehlungen PR-01 bis PR-07 mit Schwelle und Grundlage | ja |
| 4 Konfiguration | `report/config.js` | Berichtstypen (live/planned), Validierung ohne stilles Ausweichen | ja |
| 5 Vorlagen | `report/build.js` | Management-, Landkreis- und Gemeindebericht als Berichtsmodell | ja |
| 6a Darstellung | `report/format.js` | typisierte Werte und Bezeichnungen in Deutsch oder Englisch | ja |
| 6b Visualisierung | `report/svg.js` | horizontale und gruppierte Balken als Inline-SVG | ja |
| 7 Export | `report/export.js` | CSV je Tabelle, Bericht als JSON, neutrale Tabellen-Schnittstelle | ja |
| Ansicht | `views/berichte.js` | rendert nur das Modell, rechnet selbst keine Zahl | nein |

\*rein: kein DOM, kein `fetch`, kein Speicherzugriff, keine globalen Zustände. Ein Test
(`engine is pure`) prüft das. Alle reinen Schichten laufen unverändert in Node.

## Berichtsmodell

`buildReport(config, { o, acc, dq })` liefert ein sprachneutrales Objekt:

- `config`, `created`, `stands` (getrennte Datenstände), `missing` (fehlende optionale Quellen)
- `scope` (Ebene, Schlüssel, Name als Label-Objekt)
- `kpis[]`: `{ id, value: { v, f }, ctx: { key, vars }, dt: ['soll'|'mess'|'mod'|'abg'] }`
- `summary[]`: `{ key, vars }`, Texte über i18n-Schlüssel mit typisierten Variablen
- `charts[]`: Diagrammdaten (`hbars`, `groupedBars`, `dayBars`)
- `tables[]`: Spalten mit Formattyp und Rohwerten
- `recommendations[]`: ausgelöste Regeln mit Beobachtung, Schwelle, Grundlage
- `sources[]`, `limits[]`, `metrics` (Rohkennzahlen für JSON-Export und Tests)

Zahlen werden erst bei der Darstellung gerundet und formatiert. Vorschau, Druck, CSV und
JSON greifen auf dasselbe Modell zu; deshalb zeigen alle Ausgaben dieselben Werte.

## Entscheidungen

- **Vanilla JavaScript beibehalten.** Die bestehende Modularchitektur (ES-Module ohne
  Build-Schritt) reicht aus. Ein Framework brächte für statische Berichte keinen Mehrwert.
- **SVG statt Plotly.** Berichtsdiagramme sind statische Abbildungen. Inline-SVG druckt
  verlustfrei, braucht keine 3,5-MB-Bibliothek und lässt sich in Node testen. Die
  Berichtsansicht ist deshalb in `TEXT_VIEWS` eingetragen: Plotly wird dort nicht geladen.
- **PDF über den Druckdialog.** Kein PDF-Generator im Browser. `@media print` blendet
  Navigation, Konfiguration und Schaltflächen aus, setzt A4 mit Rändern und verhindert
  Umbrüche in Kennzahlkarten, Diagrammen, Prüfempfehlungen und Tabellenzeilen;
  Tabellenköpfe wiederholen sich auf jeder Seite.
- **Kein XLSX-Generator.** Für das separate Excel/BI-Toolkit gibt es die Schnittstelle
  `workbookTables()` (Format `ingobility-report-tables` 1.0.0): ein Blatt je Berichtstabelle,
  typisierte Spalten (`integer`, `number`, `percent`, `percentage_points`, `string`,
  `boolean`), Rohwerte und Metadaten. Sie ist als „Tabellen-Schnittstelle (JSON)“ herunterladbar.
- **Zustand in der URL.** `#/berichte?typ=kreis&kreis=09185&tag=sonntag` bzw.
  `?typ=gemeinde&gem=<AGS>`. Jeder Bericht ist verlinkbar und reproduzierbar.
  Ein ungültiger Link (geplanter Typ, unbekanntes Gebiet) erzeugt eine Fehlermeldung,
  nie einen anderen Bericht.
- **Eigene Logo-Kennung im Bericht.** Das Sidebar-Logo ist im Druck ausgeblendet; das
  Berichtslogo nutzt daher eine eigene Verlaufs-ID, sonst bliebe es im PDF leer.

## Erweiterung um einen Berichtstyp

1. In `config.js` den vorbereiteten Eintrag von `planned` auf `live` setzen.
2. In `build.js` eine Vorlagenfunktion ergänzen und in `TEMPLATES` eintragen.
3. Kennzahlen als reine Funktionen in `metrics.js`, Regeln in `rules.js`.
4. Texte `rep.*` in `assets/i18n/de.json` und `en.json`.
5. Tests: synthetische Fälle in `tests/report/engine.test.mjs`, Python-Gegenrechnung in
   `tests/test_reporting.py`, Bedienung in `tests/e2e/ingobility.e2e.mjs`.

## Umfang

| Datei | Größe (unkomprimiert) |
|---|---|
| `report/*.js` (8 Dateien) | 49,6 KB |
| `views/berichte.js` | 13,4 KB |
| `assets/css/report.css` | 9,9 KB |

Die Ansicht lädt außer `oepnv.json` (bereits im Shell geladen) nur `acc/acc.json` und
`dq/dq.json`; beide nutzen den vorhandenen Cache des Datenlayers.
