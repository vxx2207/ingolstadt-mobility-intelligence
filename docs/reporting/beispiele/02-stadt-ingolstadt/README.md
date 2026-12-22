# Beispielbericht: Stadt Ingolstadt

Oberzentrum mit dem dichtesten Angebot; Vergleich mit dem Gesamtgebiet und Gemeindeebene (eine Gemeinde).

## Konfiguration

| Einstellung | Wert |
|---|---|
| Berichtstyp | Bericht kreisfreie Stadt |
| Gebiet | Ingolstadt |
| Verkehrstag | Werktag |
| Link in der Anwendung | `index.html#/berichte?typ=kreis&kreis=09161&lang=de` |
| Erstellt | 2026-12-22T10:06:28.284Z |

## Datenstände

| Eingang | Stand |
|---|---|
| Fahrplan (DELFI-GTFS, Sollfahrplan) | Export 05.12.2026, gültig 21.11.2026 bis 31.03.2027 |
| Stichtage | Mo–Fr 01.12.2026, Sa 28.11.2026, So 22.11.2026 |
| Bevölkerung (Zensus-Gitter) | 15.05.2022 |
| Amtliche Einwohnerzahl | 31.12.2025 |
| Wegenetz (OpenStreetMap) | 10.12.2026 |

## Zentrale Kennzahlen und Herkunft

| Kennzahl | Wert | Wertart | Definition |
|---|---|---|---|
| Einwohner (Zensus 2022) | 136.447 | Messwert | Einwohner im Zensus-2022-Gitter, Basis aller Quoten. Die amtliche Einwohnerzahl des Landesamts wird getrennt mit ihrem Stand ausgewiesen. |
| Versorgungsquote (Mo–Fr) | 89,0 % | Modell | Anteil der Einwohner (Zensus-2022-Gitter, 100 m), deren Zellmittelpunkt im Einzugsradius einer Haltestelle liegt, die am Werktag den Grenzwert der Leitlinie erfüllt. Radien nach Nahverkehrsplan Ingolstadt 2017 bzw. Leitlinie, Luftlinie, bevölkerungsgewichtet. Keine gemessene Versorgungsqualität. |
| Einwohner ohne ausreichende Versorgung | 14.960 | Modell | Einwohner, deren Zelle keine ausreichend bediente Haltestelle im Einzugsradius hat (gleiche Regel wie die Versorgungsquote). Jede Person wird genau einmal gezählt. |
| Haltestellenabfahrten | 33.351 | Soll | Summe der regulären Abfahrten an allen Haltestellen des Gebiets am Stichtag des gewählten Verkehrstags (Sollfahrplan). Eine Busfahrt zählt an jeder bedienten Haltestelle. |
| Abfahrten je 1.000 Einwohner | 244,4 | Soll, Abgeleitet | Haltestellenabfahrten des gewählten Verkehrstags je 1.000 Einwohner, einheitlich auf Basis des Zensus-2022-Gitters (Stand 15.05.2022). |
| Haltestellen mit Versorgungsdefizit | 55 | Abgeleitet | Haltestellen, die am Werktag den mildesten anwendbaren Grenzwert der Leitlinie verfehlen (unter Grenzwert) oder keine reguläre Abfahrt haben. |

## Zusammenfassung

- Ingolstadt: 136.447 Einwohner (Zensus 2022), 299 Haltestellen und 33.351 Haltestellenabfahrten am Werktag. Das entspricht 244,4 Abfahrten je 1.000 Einwohner (VGI-Gebiet 145,9).
- Die Versorgungsquote beträgt 89,0 % (+2,4 Pp. gegenüber dem VGI-Gebiet mit 86,6 %); 14.960 Einwohner sind nicht ausreichend versorgt.
- Samstags werden 66,4 %, sonntags 33,3 % des Werktagsangebots erreicht (VGI-Gebiet sonntags 21,9 %). Sonntags sind 89,8 % der Einwohner erschlossen; 56 Haltestellen haben werktags, aber nicht sonntags Abfahrten.
- Als kreisfreie Stadt besteht Ingolstadt aus einer Gemeinde; Versorgungslücken zeigen sich auf Haltestellenebene: 55 von 299 Haltestellen verfehlen den Grenzwert, 0 haben keine Werktagsabfahrt.

## Prüfempfehlungen (regelbasiert)

- **PR-04 Haltestellen unter dem Bedienungsgrenzwert** (Leitlinie 1998): 55 von 299 Haltestellen verfehlen am Werktag den mildesten anwendbaren Grenzwert der Leitlinie.
- **PR-06 Fußwegerreichbarkeit teilweise ungeklärt** (Projektschwelle): Für 18,6 % der Einwohner (25.434) ist die Fußwegerreichbarkeit im Modell nicht entscheidbar.

## Dateien

| Datei | Inhalt |
|---|---|
| `bericht.pdf` | Druckfassung A4, erzeugt mit der Druckfunktion von Chromium aus der Anwendung |
| `bericht.png` | Bildschirmansicht 1920 × 1080 |
| `bericht.json` | Berichtsmodell mit Konfiguration, Datenständen, Kennzahlen, Tabellen, Quellen (Format `ingobility-report` 1.0.0) |
| `tabellen.json` | Tabellen-Schnittstelle für Excel/BI (Format `ingobility-report-tables` 1.0.0) |
| `compare.csv` | Vergleich mit dem VGI-Gebiet; mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) |
| `stops.csv` | Am schwächsten bediente Haltestellen (Werktag); mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) |

## Methodische Grenzen

- Alle Angebotskennzahlen sind Planwerte aus dem Sollfahrplan (DELFI-GTFS, Stichtage). Es gibt keine gemessenen Fahrten, keine Pünktlichkeitswerte und keine Fahrgastzahlen.
- Angebots- und Versorgungswerte gelten nur für die angegebenen Stichtage. Spätere Fahrplanänderungen, etwa zum Fahrplanwechsel im Dezember, sind nicht enthalten.
- Der Fahrplan listet manche Fahrten mehrfach, vor allem im Landkreis Neuburg-Schrobenhausen (Stadtbus Neuburg). Abfahrten, Versorgungsquote und Sonntagsanteil zählen jede Auflistung mit. Ohne die Wiederholungen läge die Versorgungsquote im VGI-Gebiet bei 86,2 statt 86,6 %, im Landkreis Neuburg-Schrobenhausen wären es werktags 8.165 statt 13.662 Abfahrten.
- Bedarfsverkehre (Rufbus, VGI-Flexi) sind im Sollfahrplan nur teilweise enthalten und werden nicht als Abfahrten gezählt; das Angebot im Umland, besonders am Wochenende, kann unterschätzt sein.
- Versorgungs- und Erschließungsquoten sind Modellwerte nach festgelegten Regeln (Radius, Grenzwert, Luftlinie ab Zellmittelpunkt) und beschreiben keine gemessene Versorgungsqualität.
- Quoten und Kennzahlen je 1.000 Einwohner beruhen auf dem Zensus 2022 (Stand 15.05.2022). Die amtliche Einwohnerzahl (Stand 31.12.2025) wird nur ergänzend ausgewiesen.
- Fußwege sind Modellwerte aus dem OpenStreetMap-Netz. Die Untergrenze zählt nur sicher erreichbare Einwohner. Die ungeschärfte Obergrenze zählt zusätzlich alle ungeklärten Fälle als erreichbar, selbst wenn Hindernisse den Weg verlängern könnten. Sie kann die Erreichbarkeit deutlich überschätzen.
- Prüfempfehlungen sind regelbasiert und nachvollziehbar, aber keine Entscheidung. Ohne Nachfrage- und Kostendaten ist keine Maßnahme als wirtschaftlich belegt.

## Quellen

- Fahrplandaten: DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), Export 05.12.2026, Lizenz CC BY - zugeschnitten auf das VGI-Gebiet
- Einwohner: Bayerisches Landesamt für Statistik, Statistischer Bericht A1210C 202500 (Stand 31.12.2025, Basis Zensus 2022)
- Grenzwerte: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, 1998), Anhang C
- Einwohner im Gitter: Zensus 2022, Statistische Ämter des Bundes und der Länder, dl-de/by-2-0; Gemeindegrenzen VG250 (Stand 15.05.2022), © BKG
- VG250 · 15.05.2022 · © GeoBasis-DE / BKG (2026) (Daten verändert) · https://www.bkg.bund.de · dl-de/by-2-0 · https://www.govdata.de/dl-de/by-2-0 · https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip
- Fußwegnetz: © OpenStreetMap-Mitwirkende, ODbL 1.0 (https://www.openstreetmap.org/copyright), Stand 10.12.2026 (Ingobility-Erreichbarkeitslauf 48700395146)
- Datenqualität: Ingobility Data Quality Center, Prüflauf 20261211T035321, Regelkatalog 1.3.0

Ingobility ist ein unabhängiges Analyse- und Portfolio-Projekt und kein offizielles Produkt des VGI.
