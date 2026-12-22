# Beispielbericht: Gesamtes VGI-Gebiet

Managementüberblick über alle 68 Gemeinden: Versorgung, Verkehrstage, regionale Unterschiede und Datenqualität.

## Konfiguration

| Einstellung | Wert |
|---|---|
| Berichtstyp | Managementbericht |
| Gebiet | VGI-Gebiet gesamt |
| Verkehrstag | Werktag |
| Link in der Anwendung | `index.html#/berichte?lang=de` |
| Erstellt | 2026-12-22T10:06:28.284Z |

## Datenstände

| Eingang | Stand |
|---|---|
| Fahrplan (DELFI-GTFS, Sollfahrplan) | Export 05.12.2026, gültig 21.11.2026 bis 31.03.2027 |
| Stichtage | Mo–Fr 01.12.2026, Sa 28.11.2026, So 22.11.2026 |
| Bevölkerung (Zensus-Gitter) | 15.05.2022 |
| Amtliche Einwohnerzahl | 31.12.2025 |
| Wegenetz (OpenStreetMap) | 10.12.2026 |
| Datenqualitätsprüfung | 2026-12-11T03:53:21 |

## Zentrale Kennzahlen und Herkunft

| Kennzahl | Wert | Wertart | Definition |
|---|---|---|---|
| Versorgungsquote (Mo–Fr) | 86,6 % | Modell | Anteil der Einwohner (Zensus-2022-Gitter, 100 m), deren Zellmittelpunkt im Einzugsradius einer Haltestelle liegt, die am Werktag den Grenzwert der Leitlinie erfüllt. Radien nach Nahverkehrsplan Ingolstadt 2017 bzw. Leitlinie, Luftlinie, bevölkerungsgewichtet. Keine gemessene Versorgungsqualität. |
| Einwohner ohne ausreichende Versorgung | 66.426 | Modell | Einwohner, deren Zelle keine ausreichend bediente Haltestelle im Einzugsradius hat (gleiche Regel wie die Versorgungsquote). Jede Person wird genau einmal gezählt. |
| Haltestellenabfahrten | 72.095 | Soll | Summe der regulären Abfahrten an allen Haltestellen des Gebiets am Stichtag des gewählten Verkehrstags (Sollfahrplan). Eine Busfahrt zählt an jeder bedienten Haltestelle. |
| Sonntagsangebot | 21,9 % | Soll, Abgeleitet | Sonntagsabfahrten in Prozent der Werktagsabfahrten derselben Haltestellen (Sollfahrplan, Stichtage). |
| Haltestellen mit Versorgungsdefizit | 329 | Abgeleitet | Haltestellen, die am Werktag den mildesten anwendbaren Grenzwert der Leitlinie verfehlen (unter Grenzwert) oder keine reguläre Abfahrt haben. |
| Fußweg ≤ 10 min (bestätigt–ungeschärfte Obergrenze) | 80,9–97,9 % | Modell | Anteil der Einwohner mit einem bedienten Steig in höchstens 10 Minuten Fußweg bei 4,5 km/h über das OSM-Wegenetz (Modell). Bestätigt = im Modell sicher; Obergrenze = ungeschärft: zählt alle ungeklärten Einwohner als erreichbar und kann deshalb weit über dem tatsächlichen Wert liegen; keine Prognose. |

## Zusammenfassung

- Im VGI-Gebiet leben 493.986 Einwohner (Zensus 2022) in 68 Gemeinden. 86,6 % wohnen im Einzugsradius einer am Werktag ausreichend bedienten Haltestelle; 66.426 Einwohner sind nach dieser Modellrechnung nicht ausreichend versorgt.
- Der Sollfahrplan enthält 72.095 Haltestellenabfahrten am Werktag, 33.215 am Samstag und 15.760 am Sonntag. Sonntags sind das 21,9 % des Werktagsangebots; erschlossen sind sonntags 59,4 % der Einwohner (Werktag 92,1 %).
- Regional reicht die Versorgungsquote von 83,2 % (Lkr. Neuburg-Schrobenhausen) bis 89,6 % (Lkr. Eichstätt). Das geringste Sonntagsangebot hat Lkr. Neuburg-Schrobenhausen mit 3,2 % des Werktagsangebots.
- Data Quality Center: 44 Prüfregeln, davon 24 ohne Befund, 18 mit Befund und 2 nicht ausführbar; 1 Regel(n) mit kritischem Schweregrad.

## Prüfempfehlungen (regelbasiert)

- **PR-01 Erschließung unter 80 %** (Leitlinie 1998): 10 von 68 Gemeinden liegen unter 80 % Erschließung, darunter Schweitenkirchen, Gachenbach, Hohenwart, Waidhofen, Ilmmünster.
- **PR-03 Geringes Sonntagsangebot** (Projektschwelle): Sonntags 21,9 % der Werktagsabfahrten; erschlossen sonntags 59,4 % der Einwohner (Werktag 92,1 %); 1.048 Haltestellen mit Werktags-, aber ohne Sonntagsbedienung.
- **PR-04 Haltestellen unter dem Bedienungsgrenzwert** (Leitlinie 1998): 312 von 1.635 Haltestellen verfehlen am Werktag den mildesten anwendbaren Grenzwert der Leitlinie.
- **PR-05 Haltestellen ohne Werktagsabfahrt** (Leitlinie 1998): 17 Haltestellen haben am Werktag-Stichtag keine reguläre Abfahrt.
- **PR-06 Fußwegerreichbarkeit teilweise ungeklärt** (Projektschwelle): Für 17,0 % der Einwohner (83.766) ist die Fußwegerreichbarkeit im Modell nicht entscheidbar.
- **PR-07 Kritische Datenqualitätsauffälligkeit** (Datenqualität): 1 Prüfregel(n) mit kritischem Schweregrad: DQ-F11.

## Dateien

| Datei | Inhalt |
|---|---|
| `bericht.pdf` | Druckfassung A4, erzeugt mit der Druckfunktion von Chromium aus der Anwendung |
| `bericht.png` | Bildschirmansicht 1920 × 1080 |
| `bericht.json` | Berichtsmodell mit Konfiguration, Datenständen, Kennzahlen, Tabellen, Quellen (Format `ingobility-report` 1.0.0) |
| `tabellen.json` | Tabellen-Schnittstelle für Excel/BI (Format `ingobility-report-tables` 1.0.0) |
| `districts.csv` | Gebietsvergleich; mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) |
| `lowest.csv` | Gemeinden mit der niedrigsten Versorgungsquote; mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) |
| `dq.csv` | Datenqualität: Regeln mit Befund (Warnung oder kritisch); mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) |

## Methodische Grenzen

- Alle Angebotskennzahlen sind Planwerte aus dem Sollfahrplan (DELFI-GTFS, Stichtage). Es gibt keine gemessenen Fahrten, keine Pünktlichkeitswerte und keine Fahrgastzahlen.
- Angebots- und Versorgungswerte gelten nur für die angegebenen Stichtage. Spätere Fahrplanänderungen, etwa zum Fahrplanwechsel im Dezember, sind nicht enthalten.
- Der Fahrplan listet manche Fahrten mehrfach, vor allem im Landkreis Neuburg-Schrobenhausen (Stadtbus Neuburg). Abfahrten, Versorgungsquote und Sonntagsanteil zählen jede Auflistung mit. Ohne die Wiederholungen läge die Versorgungsquote im VGI-Gebiet bei 86,2 statt 86,6 %, im Landkreis Neuburg-Schrobenhausen wären es werktags 8.165 statt 13.662 Abfahrten.
- Bedarfsverkehre (Rufbus, VGI-Flexi) sind im Sollfahrplan nur teilweise enthalten und werden nicht als Abfahrten gezählt; das Angebot im Umland, besonders am Wochenende, kann unterschätzt sein.
- Versorgungs- und Erschließungsquoten sind Modellwerte nach festgelegten Regeln (Radius, Grenzwert, Luftlinie ab Zellmittelpunkt) und beschreiben keine gemessene Versorgungsqualität.
- Quoten und Kennzahlen je 1.000 Einwohner beruhen auf dem Zensus 2022 (Stand 15.05.2022). Die amtliche Einwohnerzahl (Stand 31.12.2025) wird nur ergänzend ausgewiesen.
- Fußwege sind Modellwerte aus dem OpenStreetMap-Netz. Die Untergrenze zählt nur sicher erreichbare Einwohner. Die ungeschärfte Obergrenze zählt zusätzlich alle ungeklärten Fälle als erreichbar, selbst wenn Hindernisse den Weg verlängern könnten. Sie kann die Erreichbarkeit deutlich überschätzen.
- Prüfempfehlungen sind regelbasiert und nachvollziehbar, aber keine Entscheidung. Ohne Nachfrage- und Kostendaten ist keine Maßnahme als wirtschaftlich belegt.
- Datenqualitätsbefunde beschreiben Auffälligkeiten im Datenbestand. Mutmaßliche Lieferlücken sind Verdachtsfälle, keine bestätigten Angebotskürzungen.

## Quellen

- Fahrplandaten: DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), Export 05.12.2026, Lizenz CC BY - zugeschnitten auf das VGI-Gebiet
- Einwohner: Bayerisches Landesamt für Statistik, Statistischer Bericht A1210C 202500 (Stand 31.12.2025, Basis Zensus 2022)
- Grenzwerte: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, 1998), Anhang C
- Einwohner im Gitter: Zensus 2022, Statistische Ämter des Bundes und der Länder, dl-de/by-2-0; Gemeindegrenzen VG250 (Stand 15.05.2022), © BKG
- VG250 · 15.05.2022 · © GeoBasis-DE / BKG (2026) (Daten verändert) · https://www.bkg.bund.de · dl-de/by-2-0 · https://www.govdata.de/dl-de/by-2-0 · https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip
- Fußwegnetz: © OpenStreetMap-Mitwirkende, ODbL 1.0 (https://www.openstreetmap.org/copyright), Stand 10.12.2026 (Ingobility-Erreichbarkeitslauf 48700395146)
- Datenqualität: Ingobility Data Quality Center, Prüflauf 20261211T035321, Regelkatalog 1.3.0

Ingobility ist ein unabhängiges Analyse- und Portfolio-Projekt und kein offizielles Produkt des VGI.
