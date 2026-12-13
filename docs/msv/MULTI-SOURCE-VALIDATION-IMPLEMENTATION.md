# Multi-Source Validation 3.4: Implementierung des Moduls „Quellenabgleich“

Stand: 13.12.2026.
- Branch `feature/multi-source-validation-3.4`, Basis ist der 3.0-Release-Kandidat
  `b816286142da5f1bbb78553e50eb7ff2748c1011`.
- **Vorläufiger Entwicklungsstand:** kein Pull Request, kein Merge, keine Freigabe.
- Reporting 3.1 ist keine Abhängigkeit, der Branch lässt sich unabhängig prüfen und integrieren.

## Ziel und Abgrenzung

Das Modul zeigt die Ergebnisse des abgeschlossenen Multi-Source-Validation-Piloten in der Web-App. Verglichen
werden veröffentlichte **Sollfahrpläne** von sechs Datenbeständen an sechs Betriebstagen rund um den
Fahrplanwechsel am 13.12.2026.

- **Datenbestände:** DELFI in zwei Ständen, GTFS.de, VGI-Direktfeed, MVV-Regionalbus und AVV-Download.
- **Keine Neuberechnung:** Die App rechnet das Matching nicht neu. Sie liest einen geprüften Auszug der
  Pilotergebnisse.
- **Keine Ist-Daten:** Über tatsächlich gefahrene Fahrten sagt das Modul nichts aus.
- **Weder Score noch Ampel:** Kennzahlen unterschiedlicher Regeln ergeben keine gemeinsame Fehlerquote.

## Datenfluss

```
Pilot (Desktop\Ingomobility\Ingobility-Multi-Source-Validation-Pilot, nur gelesen)
  results/*.json, QUELLENREGISTER.csv, rules.py, results/tests.txt
        │  scripts/msv_export.py: Prüfsummen gegen das SHA256SUMS.txt des Piloten, Auswahl, Zählung
        ▼
dashboard/msv/msv.json   (Datenvertrag ingobility-msv/1, öffentliche, bereinigte Fassung, 129 KB, committet)
        │  fetch beim ersten Öffnen des Moduls
        ▼
assets/js/msv/model.js   reine Rechenschicht (kein DOM, kein fetch, kein Speicher)
        ▼
assets/js/views/quellenabgleich.js   Darstellung, Filter, Drilldown, Export
```

**Was `msv_export.py` macht:**

1. Es prüft jede gelesene Datei gegen das Manifest des Piloten. Weicht eine Datei ab, bricht der Export ab.
2. Es übernimmt die Vergleichspaare, Quelle-Tag-Profile, Migrationsauswertungen und Falllinien unverändert. Bei
   den Beispielen kürzt es auf höchstens zehn Fahrten bzw. sechs Haltestellennamen.
3. Es übernimmt die 64 Einzelbefunde vollständig.
4. Es bündelt die 1.076 ungeklärten Zuordnungen (`UNRESOLVED_MATCH`) nach Quellenpaar, Betriebstagen,
   Vergleichsart und Objekt. Das ergibt 40 Gruppen mit je bis zu drei Beispiel-IDs.
5. Es ordnet jeder der zehn Prüfregeln eine Änderungsklasse zu (siehe unten).

Ein neuer Export aus dem unveränderten Piloten ist byte-identisch mit der committeten Datei
(Test `test_export_is_reproducible_from_the_unchanged_pilot`).

## Bereiche des Moduls

| Bereich | Inhalt |
|---|---|
| Überblick | Kennzahlen (siehe [Kennzahlendefinitionen](MULTI-SOURCE-VALIDATION-KENNZAHLEN.md)), vier zentrale Befunde, Datenquellen mit Feedversion, Gültigkeit und gedeckten Tagen |
| Quellenvergleich | Tabelle der Vergleichsdimensionen mit Status „verglichen“, „teilweise“ oder „nicht vorhanden“; alle 48 Vergleichspaare mit Mengen und Zuordnungsstufen, filterbar nach Vergleichsart, CSV |
| Änderungserkennung | Acht Klassen mit Anzahl, Grundlage und Lesart; geänderte Routen-IDs derselben Linie in den Falllinien |
| Fall Neuburg-Schrobenhausen | 155 → 121 wiedergefunden, 34 ungeklärt, 78,1 %; Kriterien, Aussagekraft, Unsicherheit, Samstagskontrolle, Beispiele |
| Fall Linie 664 | Vier Ebenen getrennt: Sollveränderung, Exportabdeckung, Lieferant (Routen-ID), nicht vergleichbare Stände; Tabelle je Quelle und Tag |
| Prüfprotokoll | Alle 1.140 Prüfhinweise (64 einzeln, 1.076 in 40 Gruppen), Filter nach Regel, Klasse und Quelle, Drilldown, CSV- und JSON-Export |
| Quellen und Methodik | Quellenregister mit Lizenz und SHA-256, Identitätsstufen, Grenzen, alle zehn Regeln mit Trefferzahl |

## Änderungsklassen (transparente Fehlerklassifikation)

Eine Klasse ordnet Befunde für die Prüfung. Sie benennt **keine Ursache**. Jeder Befund behält Regel, Stufe,
Kategorie und Belege.

| Klasse | Grundlage | Anzahl | Lesart |
|---|---|---:|---|
| Sicher zugeordnet | Identitätsstufe „sicher“ in den 33 Paaren mit Deckung auf beiden Seiten | 8.685 Zuordnungen (Summe über Paare) | Hohe Übereinstimmung, aber **nicht attributgleich**: bis 60 Minuten Zeitabweichung zulässig |
| Exakt übereinstimmend | Strenger Test nur im Agency-Fall: Linie, Haltefolge im Landkreis, identische GTFS-Zeiten | 121 Fahrten | Für andere Paare nicht ermittelt, daher keine Gesamtzahl exakt gleicher Datensätze |
| Geänderte Betreiberzuordnung | `AGENCY_ID_MIGRATION_SUSPECTED` | 2 | Änderung der Datenzuordnung, kein Beleg für Betreiberwechsel oder Betrieb |
| Geänderte Zeitlage | `SOURCE_DEPARTURE_TIME_DEVIATION` | 0 | Regel ausgeführt, kein qualifizierter Treffer; sie prüft nur sichere Paare am selben Tag ab 300 s |
| Geändertes Linienmerkmal | Routen-ID derselben Linie in einer Quelle über die Analysetage | 4 Falllinien | Nur ausgewählte Falllinien, keine Vollerhebung |
| Mögliche Liefer- oder Deckungslücke | `SOURCE_MISSING_ROUTE` (6), `SOURCE_MISSING_STOP` (27), `CALENDAR_CUTOFF` (13) | 46 | Prüfauftrag; kann auch Umbenennung, Ersatzverkehr oder Gültigkeitsende sein |
| Ungeklärte Abweichung | `UNRESOLVED_MATCH` (1.076), `SOURCE_TRIP_COUNT_DEVIATION` (12), `DUPLICATE_SERVICE_SUSPECTED` (3) | 1.091 | Keine Ursache bestimmbar |
| Herkunft und Kalenderstruktur | `SOURCE_VERSION_MISMATCH` (1), `CALENDAR_OVERLAP` (0) | 1 | Ohne Wirkung auf Mengen |

**Bewusste Abweichung vom Auftragswortlaut „exakt übereinstimmende Datensätze“:** Der Pilot bestimmt exakte
Gleichheit nur im Agency-Fall. Die Stufe „sicher“ ist breiter, sie erlaubt bis 60 Minuten Abweichung. Das Modul
zeigt beide Klassen getrennt und meldet keine erfundene Gesamtzahl exakter Datensätze.

**Keine Angebotsstreichung aus einer Agency-ID:** Der Fall Neuburg-Schrobenhausen erklärt ausdrücklich, was
der Befund stützt (geänderte Datenzuordnung) und was er nicht belegt. Nicht belegt sind ein Betreiberwechsel, der
Betrieb und eine Streichung der 34 ungeklärten Fahrten.

## Zustandsvertrag (3.0-Architektur)

- **Lokale Parameter:** `tab`, `cmp`, `rule`, `cls`, `src` und `sel` schreibt nur `setLocal()`. Das ist ein
  `replaceState` auf den gewünschten Zustand, ohne neuen Verlaufseintrag. Ein explizites `lang` bleibt erhalten.
- **Kein Zurückschreiben:** Das Modul schreibt nie selbst in `location.hash` oder `history`. Steht in der URL
  schon eine neuere Navigation in ein anderes Modul, schreibt `setLocal()` nicht. Das ist der 3.0-Schutz.
- **Globale Filter:** Verkehrstag und Landkreis gelten hier nicht, weil die sechs Analysetage nicht den Tagestypen
  der App entsprechen. Das Modul ist deshalb mit `filters: []` registriert. Die globalen Parameter bleiben
  trotzdem in der URL erhalten und gehen beim Modulwechsel nicht verloren.
- **Überholte Navigation:** `isCurrent(navAt)` nach dem Laden der Daten. Eine überholte Navigation schreibt
  nichts ins DOM.
- **Sprache:** Alle Texte kommen aus `t()`. Den Neuaufbau bei angewendeter Sprache übernimmt der 3.0-Router.
- **Links:** Das Modul enthält keine App-Links mit eigenen globalen Parametern.
- **Fehler:** Ein fehlender oder fehlerhafter Datenvertrag führt zu einer Fehlermeldung mit dem Exportbefehl.
  Ein fehlgeschlagener Abruf wird beim nächsten Öffnen wiederholt.

## Barrierefreiheit und Darstellung

- **Tabellen:** Alle Tabellen sind echte Tabellen mit `scope`. Sortierung und Suche kommen aus dem bestehenden
  `DataTable`, das per Tastatur bedienbar ist.
- **Bereiche:** Die Bereiche folgen dem WAI-ARIA-Tab-Muster der App mit Pfeiltasten, Home und End.
- **Diagramm:** Die Balken des Fallbeispiels tragen ein `role="img"` mit Textalternative.
- **Layout:** responsiv über das Grid der App; eigene Styles nur in `assets/css/msv.css` (20 Zeilen).
- **Abhängigkeiten:** keine externe Bibliothek und kein Plotly; das Modul ist in `TEXT_VIEWS` eingetragen.

## Geänderte und neue Dateien

| Datei | Art |
|---|---|
| `scripts/msv_export.py` | neu: Export aus dem Piloten mit Prüfsummenkontrolle |
| `dashboard/msv/msv.json` | neu: Datenauszug (Datenvertrag `ingobility-msv/1`) |
| `dashboard/assets/js/msv/model.js` | neu: reine Rechenschicht |
| `dashboard/assets/js/views/quellenabgleich.js` | neu: Ansicht |
| `dashboard/assets/css/msv.css` | neu: Styles des Moduls |
| `dashboard/assets/modules.json` | Modul `quellenabgleich` in der Gruppe „Betrieb“ |
| `dashboard/assets/js/main.js` | `quellenabgleich` in `TEXT_VIEWS` (kein Plotly) |
| `dashboard/index.html` | Stylesheet `msv.css` |
| `dashboard/assets/i18n/de.json`, `en.json` | 267 Schlüssel je Sprache |
| `tests/msv/model.test.mjs` | neu: 12 Unit- und Integrationstests der Rechenschicht |
| `tests/test_msv.py` | neu: 12 Python-Tests (Vertrag, Nachrechnung, Reproduktion, Registrierung) |
| `tests/test_premium_experience.py` | Modulzahl 21 → 22 |
| `tests/e2e/ingobility.e2e.mjs` | 6 Browser-Prüfungen je Browser und 4 Ansichten in der 320-px-Prüfung (bestanden in Chromium und Edge, siehe Testbericht) |
| `docs/msv/*.md` | Dokumentation |

## Integration mit Reporting 3.1

Beide Branches gehen von `b816286` aus und berühren gemeinsam nur folgende Stellen. Alles ist mechanisch
auflösbar: Beide Einträge bleiben erhalten.

- `modules.json`: je ein neues Modul
- `main.js`: je ein Eintrag in `TEXT_VIEWS`
- `index.html`: je ein Stylesheet
- die beiden Wörterbücher: disjunkte Schlüssel `rep.*` und `msv.*`
- `tests/test_premium_experience.py`: Modulzahl; mit beiden Modulen 23
- `tests/e2e/ingobility.e2e.mjs`: getrennte Blöcke

Den Merge selbst habe ich nicht ausgeführt.

Weitere Unterlagen: [Datenvertrag](MULTI-SOURCE-VALIDATION-DATENVERTRAG.md) ·
[Quellenübersicht](MULTI-SOURCE-VALIDATION-QUELLEN.md) · [Kennzahlen](MULTI-SOURCE-VALIDATION-KENNZAHLEN.md) ·
[Testbericht](MULTI-SOURCE-VALIDATION-TESTBERICHT.md) · [Projektsteckbrief](MULTI-SOURCE-VALIDATION-STECKBRIEF.md) · [Lizenzprüfung](MULTI-SOURCE-VALIDATION-LIZENZPRUEFUNG.md)
