# Projektsteckbrief: Ingobility Reporting Intelligence

*Unabhängiges Analyse- und Portfolio-Projekt von Velat Isik. Kein Produkt des VGI.*

## Das geschäftliche Problem

Ein Verkehrsverbund muss regelmäßig dieselben Fragen beantworten: Wie gut ist die Bevölkerung
mit Bus und Bahn versorgt? Wo sind die Lücken? Wie stark bricht das Angebot am Wochenende ein?
Wie zuverlässig sind die Daten? Die Antworten liegen verteilt in Fahrplandaten, Statistiken und
Prüfprotokollen. Für Geschäftsführung, Verkehrsplanung und Controlling müssen sie jedes Mal neu
zusammengesucht, gerechnet und in eine Vorlage übertragen werden. Das kostet Zeit, und
Kennzahlen weichen zwischen Präsentation, Tabelle und Dashboard leicht voneinander ab.

## Der analytische Ansatz

- **Eine Rechenlogik für alles:** Dashboard, Bericht, PDF, CSV und JSON zeigen dieselben Zahlen,
  weil sie aus demselben Berichtsmodell entstehen.
- **Gewichtet statt gemittelt:** Gebietsquoten werden aus Einwohnerzahlen gebildet, nie als
  Mittelwert von Gemeindequoten. Jede Person wird genau einmal gezählt.
- **Klare Wertarten:** Jede Kennzahl ist als Sollfahrplan, amtlicher Messwert, Modellwert oder
  abgeleitete Einstufung gekennzeichnet. Keine erfundenen Fahrgastzahlen oder Kosten.
- **Prüfempfehlungen statt Behauptungen:** Sieben feste Regeln trennen Beobachtung, Empfehlung
  und die Daten, die vor einer Entscheidung noch fehlen.

## Die technische Architektur

```
DELFI-GTFS, Zensus 2022, OSM ─► Python + DuckDB (Pipeline, Qualitätsprüfung) ─► JSON-Exporte
                                                                                     │
                     Reporting Engine im Browser (reine JavaScript-Funktionen) ◄─────┘
                     Kennzahlen · Prüfregeln · Vorlagen · SVG-Diagramme · Exporte
                                                 │
                      A4-Bericht / PDF · CSV je Tabelle · JSON · Tabellen-Schnittstelle für Excel/BI
```

Läuft vollständig auf GitHub Pages, ohne Server und ohne kostenpflichtige Dienste. Die Engine ist
in Node getestet; eine unabhängige Python-Nachrechnung prüft die Berichtszahlen.

## Der konkrete Mehrwert

- Ein Bericht für ein Gebiet entsteht in Sekunden statt in Stunden, mit festen Datenständen.
- Gleiche Zahlen in allen Formaten, nachvollziehbar bis zur Quelle.
- Entscheidungsvorlagen, die ihre Grenzen offen ausweisen (z. B. „Modellwert, keine gemessene
  Versorgungsqualität“; „Lieferlücke ist ein Verdacht, keine bestätigte Kürzung“).
- Weiterverarbeitung in Excel oder BI-Werkzeugen über eine dokumentierte Tabellen-Schnittstelle.

## Beispielergebnisse (aus den Beispielberichten)

| Gebiet | Ergebnis |
|---|---|
| VGI-Gebiet | 493.986 Einwohner; Versorgungsquote 86,6 %; 66.426 Einwohner ohne ausreichende Versorgung; sonntags 21,9 % der Werktagsabfahrten |
| Stadt Ingolstadt | 244,4 Abfahrten je 1.000 Einwohner am Werktag (VGI 145,9); Versorgungsquote 89,0 % |
| Landkreis Neuburg-Schrobenhausen | Sonntagsangebot 3,2 % des Werktags; sonntags 19,7 % der Einwohner erschlossen |
| Gemeinde Schweitenkirchen | Versorgungsquote 20,2 % (Landkreis 83,3 %); 18 von 23 Haltestellen unter dem Grenzwert |

Die vollständigen Berichte mit PDF, CSV und JSON liegen in `docs/reporting/beispiele/`.

## Methodische Grenzen

- Angebotswerte sind Planwerte des Sollfahrplans, keine gemessenen Fahrten.
- Versorgungsquoten beruhen auf Luftlinienradien ab Zellmittelpunkt (Modell).
- Fußwege sind modellierte OpenStreetMap-Netzwege; ungeklärte Fälle werden ausgewiesen.
- Keine Nachfrage-, Kosten- oder Erlösdaten: Prüfempfehlungen sind keine Wirtschaftlichkeitsaussagen.
- Bevölkerung nach Zensus 2022; die amtliche Zahl 2025 wird nur ergänzend gezeigt.

## Kompetenzen, die das Projekt zeigt

Datenmodellierung und Kennzahlendefinition, gewichtete Aggregation, Datenqualität und
Validierung, reproduzierbare Pipelines (Python, DuckDB, SQL), testgetriebene Frontend-Logik,
Berichtsgestaltung für Management und Fachbereich, transparente Kommunikation von Unsicherheit.
