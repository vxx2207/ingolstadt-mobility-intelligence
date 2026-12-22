# Beispielbericht: Gemeinde Schweitenkirchen

Niedrigste Versorgungsquote aller Gemeinden (20,2 %) bei hoher Fußweg-Untergrenze: zeigt den Unterschied zwischen Radius-Modell, Bedienungsgrenzwert und Fußwegmodell. Historischer Stand: Werktag-Stichtag 01.12.2026, also vor der Verlängerung der MVV-Linie 664 zum Fahrplanwechsel am 13.12.2026; der Bericht zeigt nicht das Angebot danach.

## Konfiguration

| Einstellung | Wert |
|---|---|
| Berichtstyp | Gemeindesteckbrief |
| Gebiet | Schweitenkirchen |
| Verkehrstag | Werktag |
| Link in der Anwendung | `index.html#/berichte?typ=gemeinde&gem=09186152&lang=de` |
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
| Einwohner (Zensus 2022) | 5.489 | Messwert | Einwohner der Gemeinde im Zensus-2022-Gitter (Zuordnung der Zellen zur Gemeindefläche). |
| Versorgungsquote (Mo–Fr) | 20,2 % | Modell | Anteil der Einwohner (Zensus-2022-Gitter, 100 m), deren Zellmittelpunkt im Einzugsradius einer Haltestelle liegt, die am Werktag den Grenzwert der Leitlinie erfüllt. Radien nach Nahverkehrsplan Ingolstadt 2017 bzw. Leitlinie, Luftlinie, bevölkerungsgewichtet. Keine gemessene Versorgungsqualität. |
| Haltestellen im Gemeindegebiet | 23 | Soll, Abgeleitet | Haltestellen im Gemeindegebiet (räumliche Zuordnung über die Gemeindefläche) mit ihrer Werktagseinstufung nach der Leitlinie. |
| Abfahrten am Werktag | 74 | Soll | Haltestellenabfahrten im Gemeindegebiet am Werktag-Stichtag; Samstag und Sonntag zum Vergleich. |
| Abfahrten je 1.000 Einwohner | 13,5 | Soll, Abgeleitet | Haltestellenabfahrten des gewählten Verkehrstags je 1.000 Einwohner, einheitlich auf Basis des Zensus-2022-Gitters (Stand 15.05.2022). |
| Fußweg ≤ 10 min (bestätigt–ungeschärfte Obergrenze) | 75,8–92,9 % | Modell | Anteil der Einwohner mit einem bedienten Steig in höchstens 10 Minuten Fußweg bei 4,5 km/h über das OSM-Wegenetz (Modell). Bestätigt = im Modell sicher; Obergrenze = ungeschärft: zählt alle ungeklärten Einwohner als erreichbar und kann deshalb weit über dem tatsächlichen Wert liegen; keine Prognose. |

## Zusammenfassung

- Historischer Stand vor dem Fahrplanwechsel. Die Werktagswerte vom 01.12.2026 enthalten die Verlängerung der MVV-Linie 664 zum 13.12.2026 noch nicht.
- Schweitenkirchen (Lkr. Pfaffenhofen): 5.489 Einwohner (Zensus 2022), 23 Haltestellen im Gemeindegebiet, 4 Linien am Werktag.
- Versorgungsquote 20,2 %, Erschließung 76,7 %: Die Gemeinde liegt unter 80 % Erschließung. Nicht ausreichend versorgt sind 4.378 Einwohner (Landkreis 83,3 %, VGI-Gebiet 86,6 %).
- Haltestellenabfahrten: 74 am Werktag, 6 am Samstag, 0 am Sonntag. Erschlossen sind sonntags 0,0 % der Einwohner (Werktag 76,7 %).
- Fußweg (Modell, Werktag, höchstens 10 min bei 4,5 km/h): bestätigt 75,8 %, ungeschärfte Modell-Obergrenze 92,9 %; für 937 Einwohner ist die Erreichbarkeit ungeklärt.

## Prüfempfehlungen (regelbasiert)

- **PR-01 Erschließung unter 80 %** (Leitlinie 1998): Schweitenkirchen: 76,7 % der Einwohner wohnen im Einzugsradius einer am Werktag bedienten Haltestelle.
- **PR-02 Versorgung deutlich unter dem übergeordneten Gebiet** (Projektschwelle): Versorgungsquote 20,2 % gegenüber 83,3 % in Landkreis Pfaffenhofen a.d.Ilm (−63,1 Pp.).
- **PR-03 Geringes Sonntagsangebot** (Projektschwelle): Sonntags 0,0 % der Werktagsabfahrten; erschlossen sonntags 0,0 % der Einwohner (Werktag 76,7 %); 21 Haltestellen mit Werktags-, aber ohne Sonntagsbedienung.
- **PR-04 Haltestellen unter dem Bedienungsgrenzwert** (Leitlinie 1998): 18 von 23 Haltestellen verfehlen am Werktag den mildesten anwendbaren Grenzwert der Leitlinie.
- **PR-05 Haltestellen ohne Werktagsabfahrt** (Leitlinie 1998): 2 Haltestellen haben am Werktag-Stichtag keine reguläre Abfahrt.
- **PR-06 Fußwegerreichbarkeit teilweise ungeklärt** (Projektschwelle): Für 17,1 % der Einwohner (937) ist die Fußwegerreichbarkeit im Modell nicht entscheidbar.

## Dateien

| Datei | Inhalt |
|---|---|
| `bericht.pdf` | Druckfassung A4, erzeugt mit der Druckfunktion von Chromium aus der Anwendung |
| `bericht.png` | Bildschirmansicht 1920 × 1080 |
| `bericht.json` | Berichtsmodell mit Konfiguration, Datenständen, Kennzahlen, Tabellen, Quellen (Format `ingobility-report` 1.0.0) |
| `tabellen.json` | Tabellen-Schnittstelle für Excel/BI (Format `ingobility-report-tables` 1.0.0) |
| `compare.csv` | Vergleich mit Landkreis und VGI-Gebiet; mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) |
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
