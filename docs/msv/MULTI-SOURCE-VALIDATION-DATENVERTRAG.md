# Datenvertrag `ingobility-msv/1` (`dashboard/msv/msv.json`)

> **Nachtrag vom 14.12.2026** · [M1 · Methode und Reproduktion](M1-NEUBURG.md) gilt für beide DELFI-Ausgaben. Von 155 Einträgen waren alle 121 Treffer bereits parallel gelistet. Kein erstmals beobachtetes Ziel in der Kohorte. 33 ohne Zielprofil und ein unzureichendes Profil bleiben offen.


Erzeugt mit `python -B scripts/msv_export.py --pilot <Pilotordner> --exclude-source vgi`. Die Datei ist UTF-8-JSON
ohne Einrückung.

Die Mengenangaben unten beschreiben die veröffentlichte Datei `dashboard/msv/msv.json` (`meta.variant = "public"`):
fünf Quellstände, 39 Vergleichspaare, 818 Befunde. Die ältere Variante mit VGI-Direktfeed (48 Paare, 1.140 Hinweise)
ist ausgeschlossen und nur noch in `meta.pilot_totals` dokumentiert.

**Grundregeln**

- **Unbekannt bleibt `null`:** Es gibt kein Ersetzen durch 0.
- **Herkunft** · Pilotdateien und ihre Zählungen, für M1 zusätzlich die separat geprüften Regionalarchive.
- **Prüfung der Eingaben:** Die Ansicht prüft die Datei beim Laden mit `validate()` aus `assets/js/msv/model.js`.
  Bei einer Abweichung zeigt sie eine Fehlermeldung, aber keine Teilwerte.

## Oberste Ebene

| Feld | Typ | Inhalt |
|---|---|---|
| `format` | Text | immer `ingobility-msv/1` |
| `meta` | Objekt | Lauf- und Herkunftsangaben (siehe unten) |
| `sources` | Liste (5) | Datenbestände mit Registerangaben |
| `source_day` | Liste (30) | Profil je Quelle und Betriebstag, aus `results/source-day.json` |
| `comparisons` | Liste (39) | Vergleichspaare, aus `results/comparison-matrix.json` |
| `migration` | Liste (12) | Agency-Kohorten je Paar, aus `results/migration.json` mit M1-Zusatzfeldern für beide Montage (Beispiele gekürzt auf 10) |
| `case_lines` | Liste (37) | Falllinien 22, 60, 400, 664 u. a., aus `results/case-lines.json` (Haltestellenbeispiele gekürzt auf 6) |
| `rules` | Liste (10) | Prüfregeln mit Änderungsklasse, Ausführungsstatus und Trefferzahl |
| `findings` | Liste (60) | alle Prüfhinweise außer `UNRESOLVED_MATCH`, vollständig, mit laufender Nummer `n` aus `findings.json` |
| `unresolved_groups` | Liste (34) | die 758 `UNRESOLVED_MATCH`-Hinweise, gebündelt |

**Invariante:** `len(findings)` + Σ `unresolved_groups[].count` = `meta.findings_total`, also 60 + 758 = 818. Die Zählung je
Regel ist gleich `meta.findings_per_rule`.

## `meta`

| Feld | Inhalt |
|---|---|
| `analysis_dates` | sechs Betriebstage (ISO-Datum) |
| `change_date` | Fahrplanwechsel `2026-12-13` |
| `comparisons` | 39 |
| `crosswalk_rows` | 9.811 Stations- und Routenbeziehungen des Piloten (nicht exportiert) |
| `findings_total`, `findings_per_rule` | 818 und Verteilung je Regel |
| `tests` | `{ ran, ok, failed }` aus `results/tests.txt` (20, true, 0) |
| `resources` | Laufzeit und Speicherbedarf des Pilotlaufs |
| `boundary_sha256` | Prüfsumme der Gemeindegrenzen (identisch mit `dashboard/gemeinden.geojson`) |
| `input_sha256` | SHA-256 jeder gelesenen Pilotdatei; vorher gegen das Pilotmanifest geprüft |
| `evidence` | `planned_timetable`: nur Sollfahrplan |
| `variant` | `public` (Standard, bereinigt) oder `internal` (`--internal`, nicht veröffentlichen) |
| `licence` | nur `public`: Lizenz der Datei, Grund, Hinweis „nicht kommerziell“, entfernte Felder, Namensnennung je Quelle, Unabhängigkeitshinweis |
| `excluded_sources`, `pilot_totals` | nur `public`: weggelassene Quellen (`--exclude-source`, hier `["vgi"]`) und die Summen der ausgeschlossenen Pilotvariante (48 Paare, 1.140 Hinweise). Sie dokumentieren nur den Ausschluss und gehen in keine Kennzahl ein |

## `sources[]`

- **Felder:** `id`, `namespace`, `scope`, `status`, `kind`, `window` ([von, bis]), `window_type`,
  `pickup_available`, `region_stops`, `archive_sha256`, `publisher`, `feed_version`.
- **`register`:** Auszug aus `QUELLENREGISTER.csv` mit HTTP-Status, Direktlink-SHA, Gültigkeit, Format, Lizenz,
  Lizenz-URL, Stichprobenzeit und technischem Befund.

## `comparisons[]`

- **Seiten:** `left_*` und `right_*` für Quelle, Datum, Halte, Linien, Fahrten, zeitlich bekannte Ereignisse,
  reguläre Abfahrten, Kalenderzusätze und -entfälle sowie Feedversion.
- **Vergleich:** `comparison` (`same_date` | `cutover`), `scope_comparison`, `availability`
  (`both_within_window` | `unknown_on_at_least_one_side`).
- **Zuordnung:** `matched_trips`, `trip_secure`, `trip_probable`, `trip_probable_shared_anchors`,
  `trip_ambiguous`, `trip_unmatched_rows`, `left|right_unlinked_trips`, `left|right_trip_match_share`,
  `matched_stations`, `matched_routes` und die zugehörigen Unverknüpft-Zahlen.

Ist eine Seite außerhalb ihres Gültigkeitsfensters, sind ihre Mengen `null`.

## `rules[]`

| Feld | Inhalt |
|---|---|
| `id` | Regelname des Piloten |
| `change_class` | `operator` · `timing` · `gap` · `unresolved` · `provenance` |
| `executed` | immer `true`: Alle zehn Regeln liefen (Pilot-Validierungsbericht) |
| `findings` | Trefferzahl im realen Datensatz; 0 heißt „ausgeführt, kein qualifizierter Treffer“ |
| `severity`, `category` | aus den Befunden; bei 0 Treffern `null` |

## `findings[]` und `unresolved_groups[]`

- **Pflichtfelder eines Befunds:** `rule`, `severity`, `category`, die Quelle(n) (`source` bzw.
  `left_source`/`right_source`), der oder die Betriebstage, gegebenenfalls `comparison` und das betroffene Objekt
  (`entity`, `left_id`, `route`, `left_route`/`right_route`, `left_trip`/`right_trip`) mit Belegfeldern wie
  `count`, `denominator`, `sample_ids` oder `detail`.
- **Gruppe in `unresolved_groups[]`:** Regel, Stufe, Kategorie, Quellenpaar, Daten, Vergleichsart, `entity`,
  `count` und bis zu drei `examples` (`left_id`, Zahl der Kandidaten).

## Exporte der Ansicht

| Export | Format |
|---|---|
| CSV je Tabelle | Spalten der Tabelle. Im Prüfprotokoll zusätzlich `rule_id`, `object`, `grouped` und der Evidenzhinweis „Sollfahrplan; Prüfhinweis, keine festgestellte Ursache“ |
| JSON des Prüfprotokolls | `{ format: "ingobility-msv-protocol/1", filters, evidence, analysis_dates, input_sha256, findings_represented, rows }`. `rows` enthält die Originalbefunde bzw. Gruppen der gefilterten Ansicht |
| Gesamtdatei | `msv/msv.json` per Download-Link im Bereich „Quellen und Methodik“ |
