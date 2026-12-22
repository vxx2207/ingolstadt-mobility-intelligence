# Kennzahlendefinitionen Multi-Source Validation 3.4 (öffentliche Fassung)

> **Nachtrag vom 14.12.2026** · [M1 · Methode und Reproduktion](M1-NEUBURG.md) gilt für beide DELFI-Ausgaben. Von 155 Einträgen waren alle 121 Treffer bereits parallel gelistet. Kein erstmals beobachtetes Ziel in der Kohorte. 33 ohne Zielprofil und ein unzureichendes Profil bleiben offen.


Alle Kennzahlen werden in `dashboard/assets/js/msv/model.js` aus `msv.json` berechnet. Die Werte unten gelten für
die öffentliche Fassung (`meta.variant = "public"`): fünf Quellstände, 39 Vergleichspaare, 818 Befunde. Jede Zahl
ist mit dem Feld in `dashboard/msv/msv.json` belegt, aus dem sie stammt.

**Ausgeschlossen:** Die ältere Variante des Piloten mit VGI-Direktfeed (sechs Quellen, 48 Paare, 1.140 Hinweise) ist
nicht Teil der Veröffentlichung. Ihre Summen stehen nur zur Dokumentation in `meta.pilot_totals`
(`meta.excluded_sources = ["vgi"]`) und fließen in keine Kennzahl ein.

- **Herkunft:** Jede Kennzahl ist eine Kopie, eine Zählung oder eine Summe der Pilotergebnisse.
- **Unbekannte Werte:** Sie fließen nicht in Summen ein. `sumKnown()` weist bekannte und unbekannte Werte getrennt
  aus. Ist nichts bekannt, ist die Summe `null` und wird als „unbekannt“ angezeigt.
- **Keine Gesamtbewertung:** Es gibt keinen Gesamt-Score, keine Ampel und keine Fehlerquote über Regeln hinweg.

| Kennzahl | Definition | Wert | Einschränkung |
|---|---|---:|---|
| Verglichene Datenbestände | Anzahl `sources` | 5 | AVV ohne gedeckten Analysetag |
| Vergleichspaare | Anzahl `comparisons` (= `meta.comparisons`) | 39 | davon 24 am gleichen Betriebstag (`comparison = same_date`), 15 über den Wechsel (`cutover`) |
| Vergleichszeitraum | erster bis letzter Wert in `meta.analysis_dates` | 06.12. – 19.12.2026 | sechs einzelne Tage, kein durchgehender Zeitraum |
| Paare mit Deckung auf beiden Seiten | `availability = both_within_window` | 30 | 9 Paare mit mindestens einer ungedeckten Seite (`unknown_on_at_least_one_side`) |
| Sicher zugeordnete Fahrten | Σ `trip_secure` über die 30 gedeckten Paare | 8.685 | Zuordnungen, keine unterschiedlichen Fahrten; eine Fahrt kann in mehreren Paaren vorkommen. „Sicher“ erlaubt bis 60 min Zeitabweichung und ist nicht exakt |
| Identifizierte Abweichungen | Σ `rules[].findings` der Klassen `operator`, `timing`, `gap` | 45 | 2 + 0 + 43; Prüfaufträge, keine festgestellten Fehler |
| Nicht eindeutig zuordenbar | `meta.findings_per_rule.UNRESOLVED_MATCH` | 758 | ohne gelabeltes Referenzset keine Präzision oder Trefferquote |
| Prüfhinweise gesamt | `meta.findings_total` | 818 | Summe verschiedener Regeln, keine gemeinsame Quote |

## Fall Neuburg-Schrobenhausen

Grundlage: `migration`, Vergleichsart `cutover`, Montag 07.12. → Montag 14.12., beide DELFI-Stände. Die Werte sind
in beiden Ausgaben gleich, außer bei der Ziel-Trip-ID (`target_id_preexisting`).

| Kennzahl | Definition | Wert |
|---|---|---:|
| Sollfahrten bisherige Agency | `left_cohort`: Fahrten der Agency 13086 am 07.12. | 155 |
| Unter Omnibus2 wiedergefunden | `exact_omnibus2`: eindeutige Entsprechung mit gleicher Linie, gleichen geordneten Stationsfamilien im Landkreis 09185 und identischen Sollabfahrtssekunden | 121 |
| Ungeklärt | `no_unique_match` | 34 |
| Wiederfindungsquote | 121 / 155 (`rate_percent`) | 78,1 % |
| Kontrolle Samstagspaar | `exact_omnibus2` / `left_cohort`, 12.12. → 19.12. | 12 von 24 (50 %) |
| Omnibus2 mit Landkreisberührung | `new_omnibus2_in_district`: Paar am 07.12. (`same_date`) und Paar 07.12. → 14.12. (`cutover`) | 1.028 → 618 |

Die Fallzahlen stimmen überein. Die spätere Ziel-Trip-ID war bereits 73-mal im Novemberstand und 58-mal im Dezemberstand aktiv (`target_id_preexisting`).

## Linie 664

Grundlage: `case_lines` mit Linie `664`.

| Kennzahl | Definition | Wert |
|---|---|---|
| Fahrten mit regionalem Halt, Montag vor → nach | `trips` am 07.12. und 14.12. | DELFI Dez. 3 → 71, MVV 3 → 71 |
| Reguläre regionale Abfahrten | `regular_departures` (nur mit Pickup-Angabe) | 10 → 504; DELFI Nov. und GTFS.de unbekannt |
| Routen-ID-Wechsel | verschiedene `route_id` derselben Linie in einer Quelle | nur im MVV-Feed |

## Änderungsklassen

Definitionen und Lesart stehen im Kopf von `dashboard/assets/js/msv/model.js`; die Zuordnung jeder Regel zu ihrer
Klasse steht in `rules[].change_class`. Verteilung der 818 Befunde nach Klasse: `unresolved` 772, `gap` 43,
`operator` 2, `provenance` 1, `timing` 0. Eine Regel mit 0 Treffern gilt als „ausgeführt, kein qualifizierter Treffer“. Nicht ausgeführte Regeln gibt es
in diesem Lauf nicht.
