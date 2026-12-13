# Kennzahlendefinitionen Multi-Source Validation 3.4

Alle Kennzahlen werden in `dashboard/assets/js/msv/model.js` aus `msv.json` berechnet.

- **Herkunft:** Jede Kennzahl ist eine Kopie, eine Zählung oder eine Summe der Pilotergebnisse.
- **Unbekannte Werte:** Sie fließen nicht in Summen ein. `sumKnown()` weist bekannte und unbekannte Werte getrennt
  aus. Ist nichts bekannt, ist die Summe `null` und wird als „unbekannt“ angezeigt.
- **Keine Gesamtbewertung:** Es gibt keinen Gesamt-Score, keine Ampel und keine Fehlerquote über Regeln hinweg.

| Kennzahl | Definition | Wert | Einschränkung |
|---|---|---:|---|
| Verglichene Datenbestände | Anzahl `sources` | 6 | AVV ohne gedeckten Analysetag |
| Vergleichspaare | Anzahl `comparisons` | 48 | davon 30 am gleichen Betriebstag, 18 über den Wechsel |
| Vergleichszeitraum | erster bis letzter Analysetag | 06.12. – 19.12.2026 | sechs einzelne Tage, kein durchgehender Zeitraum |
| Paare mit Deckung auf beiden Seiten | `availability = both_within_window` | 33 | 15 Paare mit mindestens einer ungedeckten Seite |
| Sicher zugeordnete Fahrten | Σ `trip_secure` über die 33 gedeckten Paare | 8.685 | Zuordnungen, keine unterschiedlichen Fahrten; eine Fahrt kann in mehreren Paaren vorkommen. „Sicher“ erlaubt bis 60 min Zeitabweichung und ist nicht exakt |
| Identifizierte Abweichungen | Σ Treffer der Regeln mit Klasse Betreiberzuordnung, Zeitlage, Lücke | 48 | Prüfaufträge, keine festgestellten Fehler |
| Nicht eindeutig zuordenbar | Treffer `UNRESOLVED_MATCH` | 1.076 | ohne gelabeltes Referenzset keine Präzision oder Trefferquote |
| Prüfhinweise gesamt | `meta.findings_total` | 1.140 | Summe verschiedener Regeln, keine gemeinsame Quote |

## Fall Neuburg-Schrobenhausen

Grundlage: `migration`, Vergleichsart `cutover`, Montag 07.12. → Montag 14.12., beide DELFI-Stände.

| Kennzahl | Definition | Wert |
|---|---|---:|
| Sollfahrten bisherige Agency | `left_cohort`: Fahrten der Agency 13086 am 07.12. | 155 |
| Unter Omnibus2 wiedergefunden | `exact_omnibus2`: eindeutige Entsprechung mit gleicher Linie, gleicher geordneter Haltefolge im Landkreis 09185 und identischen GTFS-Zeiten | 121 |
| Ungeklärt | `no_unique_match` | 34 |
| Wiederfindungsquote | 121 / 155 | 78,1 % |
| Kontrolle Samstagspaar | 12.12. → 19.12. | 12 von 24 (50 %) |
| Omnibus2 mit Landkreisberührung | `new_omnibus2_in_district` am 07.12. und am 14.12. | 1.028 → 618 |

Beide DELFI-Stände ergeben dieselben Werte.

## Linie 664

Grundlage: `case_lines` mit Linie `664`.

| Kennzahl | Definition | Wert |
|---|---|---|
| Fahrten mit regionalem Halt, Montag vor → nach | `trips` am 07.12. und 14.12. | DELFI Dez. 3 → 71, MVV 3 → 71 |
| Reguläre regionale Abfahrten | `regular_departures` (nur mit Pickup-Angabe) | 10 → 504; DELFI Nov. und GTFS.de unbekannt |
| Routen-ID-Wechsel | verschiedene `route_id` derselben Linie in einer Quelle | nur im MVV-Feed |

## Änderungsklassen

Definitionen und Lesart stehen in [MULTI-SOURCE-VALIDATION-IMPLEMENTATION.md](MULTI-SOURCE-VALIDATION-IMPLEMENTATION.md).
Eine Regel mit 0 Treffern gilt als „ausgeführt, kein qualifizierter Treffer“. Nicht ausgeführte Regeln gibt es
in diesem Lauf nicht.
