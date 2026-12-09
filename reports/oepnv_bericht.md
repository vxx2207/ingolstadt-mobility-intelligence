# ÖPNV im VGI-Gebiet: Fahrplanangebot an drei Stichtagen

*Automatisch erzeugt von `ingomob transit` am 2026-12-09. Alle Zahlen in diesem
Bericht sind **Planwerte** (Soll-Fahrplan aus GTFS), keine Messwerte: Sie sagen nichts über
Fahrgastzahlen, Auslastung oder Pünktlichkeit.*

- **Datenbasis:** DELFI-GTFS (Fahrplan-Solldaten), auf VGI-Gebiet zugeschnitten; Feed gültig 2026-11-21 bis 2027-03-31.
- **Gebiet:** Ingolstadt (kreisfreie Stadt), Landkreis Eichstätt, Landkreis Neuburg-Schrobenhausen, Landkreis Pfaffenhofen a.d.Ilm.
- **Stichtage:** Normalwerktag 2026-12-01, Samstag 2026-11-28, Sonntag 2026-11-22
  (aus dem Feed abgeleitet, Regel unten).

## Kennzahlen

| Kennzahl | Wert |
|---|---|
| Haltestellen im Gebiet | 1.635 |
| Linien mit Fahrten am Werktag | 191 |
| Abfahrten am Werktag (alle Haltestellen) | 72.095 |
| Haltestellen unter dem Leitlinien-Grenzwert | 329 (20,1 %) |
| davon in Ingolstadt | 55 von 299 |
| Haltestellen mit Werktags-, aber ohne Sonntagsangebot | 1.048 |
| Buslinien-Richtungen in Ingolstadt mit 15-Minuten-Takt¹ | 6 von 53 |
| Buslinien-Richtungen in Ingolstadt mit höchstens 30-Minuten-Takt¹ | 34 von 53 |

¹ Median der Abstände 06-21 Uhr an der meistbedienten Haltestelle der Richtung; nur Richtungen
mit mindestens 6 Abfahrten in diesem Zeitraum (sonst „Einzelfahrten", kein Takt).

## Angebot je Kreis, mit Einwohnerbezug

| Gebiet | Einwohner 31.12.2025 | Abfahrten Werktag | je 1.000 EW | Abfahrten Sa | Abfahrten So | bediente Haltestellen | unter Grenzwert |
|---|---|---|---|---|---|---|---|
| Ingolstadt (kreisfreie Stadt) | 140.799 | 33.351 | 236,9 | 22.153 | 11.092 | 299 | 18,4 % |
| Landkreis Pfaffenhofen a.d.Ilm | 131.079 | 13.742 | 104,8 | 3.642 | 2.397 | 414 | 20,3 % |
| Landkreis Neuburg-Schrobenhausen | 99.429 | 13.662 | 137,4 | 4.121 | 444 | 412 | 18,4 % |
| Landkreis Eichstätt | 135.982 | 11.340 | 83,4 | 3.299 | 1.827 | 493 | 19,7 % |

Einwohner: Messwert (amtliche Fortschreibung). Abfahrten: Planwert. Eine Fahrt zählt an jeder
Haltestelle, an der sie abfährt; Abfahrten je 1.000 Einwohner messen also Angebotsdichte, nicht
Erreichbarkeit.

## Takt der Buslinien mit Referenzhaltestelle in Ingolstadt (Normalwerktag, 06-21 Uhr, je Richtung)

| Linie | Richtung | gemessen an | Fahrten | Takt (Median, min) | größte Lücke (min) | erste | letzte |
|---|---|---|---|---|---|---|---|
| 10 | Isidor-Stürber-Straße | St. Anton | 61 | 15 | 15 | 05:38 | 20:08 |
| 10 | Herschelstraße | St. Anton | 64 | 15 | 15 | 05:19 | 20:41 |
| 11 | Urnenfelderstraße | Bahnhof Ingolstadt Audi | 61 | 15 | 30 | 05:23 | 20:30 |
| 11 | Bahnhof Ingolstadt Audi | Scherzerstraße | 64 | 15 | 30 | 05:17 | 21:17 |
| 70 | Mailing | St. Pius / Mozartstraße | 65 | 15 | 15 | 05:40 | 22:10 |
| 70 | Klinikum | Johann-Michael-Sailer-Straße | 64 | 15 | 18 | 05:28 | 21:48 |
| 15 | Z O B | Audi - Tor 10 | 37 | 26,5 | 65 | 05:23 | 20:41 |
| X12 | Goethestraße | Bahnhof Ingolstadt Audi | 10 | 26,5 | 53 | 14:37 | 22:07 |
| 15 | Wettstetten | Kleingartenanlage | 34 | 27 | 93 | 06:14 | 20:47 |
| 315 | Ingolstadt Z O B | Audi - Tor 10 | 32 | 29 | 60 | 05:14 | 20:40 |
| 16 | Z O B | Aubürgerstraße | 37 | 30 | 62 | 05:40 | 20:10 |
| 17 | Boschstraße | Eriagstraße | 12 | 30 | 429 | 06:42 | 18:55 |
| 17 | Hauptbahnhof Ost | Eriagstraße | 12 | 30 | 429 | 06:52 | 19:05 |
| 20 | Ringsee | Geibelstraße | 32 | 30 | 38 | 05:45 | 20:49 |
| 20 | Goethestraße | Buchnerstraße | 32 | 30 | 42 | 05:40 | 20:40 |
| 21 | Audi-Sportpark | Ganghoferstraße | 33 | 30 | 35 | 05:57 | 20:27 |
| 21 | Mailing | Ganghoferstraße | 32 | 30 | 35 | 06:07 | 20:07 |
| 30 | Niederfeld | Weningstraße | 35 | 30 | 31 | 05:41 | 20:11 |
| 30 | Oberhaunstadt | Christoph-Scheiner-Gymnasium | 34 | 30 | 43 | 05:52 | 20:22 |
| 315 | Wettstetten | Audi - Tor 10 | 30 | 30 | 60 | 05:42 | 20:12 |
| 40 | Kösching | Hölderlinstraße | 31 | 30 | 30 | 05:53 | 20:23 |
| 40 | Z O B | Nürnberger Straße | 33 | 30 | 36 | 06:05 | 20:35 |
| 44 | Zuchering-Hagau | Einbogen | 36 | 30 | 32 | 06:20 | 20:20 |
| 44 | Nordfriedhof | Brunnerstraße | 35 | 30 | 43 | 05:30 | 20:30 |
| 52 | St. Monika | Saturn-Arena | 33 | 30 | 45 | 06:00 | 20:30 |
| 52 | Rathausplatz | Peisserstraße | 32 | 30 | 43 | 05:10 | 20:12 |
| 58 | Audi-Sportpark | Saturn-Arena | 34 | 30 | 34 | 06:36 | 20:59 |
| 58 | Pfingstäckerweg über Klinikum | Donautherme | 36 | 30 | 38 | 05:13 | 20:06 |
| 60 | Ingolstadt ZOB | Langgässerstraße | 36 | 30 | 30 | 05:50 | 20:20 |
| 61 | Z O B | Buxheimer Weg | 38 | 30 | 35 | 05:57 | 20:57 |
| 61 | Laubenstraße | Langgässerstraße | 39 | 30 | 30 | 05:34 | 20:04 |
| X12 | Bahnhof Ingolstadt Audi | Audi Tor 3 | 10 | 30 | 240 | 05:23 | 13:53 |
| X14 | Bahnhof I N Audi | Klinikum | 14 | 30 | 330 | 05:15 | 18:02 |
| X14 | Klinikum | Bahnhof Ingolstadt Audi | 12 | 30 | 405 | 05:36 | 22:12 |
| 50 | Z O B | Klinikum | 29 | 40 | 45 | 05:45 | 20:35 |
| X19 | Kösching | Bahnhof Ingolstadt Audi | 7 | 40 | 40 | 14:50 | 22:20 |
| X80 | Schnellbus Ingolstadt Z O B | Universität (Kreuztor) | 16 | 48 | 90 | 06:38 | 18:18 |
| 53 | Z O B | Brodmühlweg | 7 | 54,5 | 247 | 07:32 | 16:33 |
| 53 | Humboldtstraße | Linnestraße | 7 | 54,5 | 248 | 07:26 | 16:28 |
| 22 | Weiherfeld ü. Hauptbahnhof | St. Anton | 14 | 60 | 60 | 07:41 | 20:41 |
| 22 | Ingolstadt Village | Weiherfeld | 14 | 60 | 65 | 07:03 | 20:08 |
| 26 | Vohburg-Pförring | Ingolstadt ZOB | 13 | 60 | 149 | 06:10 | 20:20 |
| 540 | Baar-Ebenhausen Langenbruck | St. Anton | 19 | 60 | 63 | 06:23 | 24:26 |
| 540 | Z O B | Hennenbühlstraße | 21 | 60 | 70 | 05:28 | 23:53 |
| RE1 | Nürnberg Hbf (Nelson-Mandela-Platz/Südausgang) | Ingolstadt, Nordbahnhof West | 18 | 60 | 60 | 05:00 | 24:15 |
| X109 | Airport Express München | Kurt-Huber-Straße/Goethestraße | 20 | 60 | 60 | 03:08 | 22:23 |
| X441 | Karlskron | Karlskroner Straße | 11 | 60 | 110 | 08:09 | 22:54 |
| X80 | Schnellbus Eichstätt | Universität (Kreuztor) | 15 | 60 | 90 | 06:54 | 18:34 |
| 25 | Ingolstadt Z O B | Geibelstraße | 11 | 61 | 243 | 06:07 | 19:19 |
| 26 | Ingolstadt Z O B | Kurt-Huber-Straße/Goethestraße | 12 | 83 | 129 | 06:02 | 19:52 |
| 9112 | Neuburg Bahnhof | Laubenstraße | 6 | 90 | 270 | 06:55 | 17:50 |
| X44 | Karlshuld | Langer Oberfeldweg | 8 | 90 | 184 | 08:27 | 20:27 |
| X44 | Zuchering Karlskroner Str. | Langer Oberfeldweg | 7 | 114 | 192 | 06:58 | 18:58 |

## Definition „unterversorgt"

Takt = Median der Abstände zwischen aufeinanderfolgenden Abfahrten einer Linie in EINER Richtung an ihrer meistbedienten Haltestelle, 06-21 Uhr, am Normalwerktag-Stichtag. Haltestelle unterversorgt = verfehlt selbst den mildesten Grenzwert der Leitlinie zur Nahverkehrsplanung in Bayern (1998), der für sie gelten kann: Stadt Ingolstadt Kursintervall 06-21 Uhr über 40 min; Umland weniger als 3 Fahrtenpaare (6 Abfahrten) je Werktag. Fernverkehr (DB Fernverkehr, ÖBB, Fernbusse) ausgeschlossen; Bedarfsverkehr (Rufbus) separat.

Schwellen und Quellen:

- Stadt: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, Juli 1998), Anhang C, Tabelle 3, S. C4: Oberzentren mit Verdichtung, Bus, Gebiete niedriger Nutzungsdichte, NVZ (auch Nahverkehrsplan Ingolstadt 2017, Tabelle 11, Bericht S. 113).
- Umland: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, Juli 1998), Anhang C, Tabelle 3, S. C5: ländlicher Raum bis 1.000 Einwohner, mindestens 2+1+0 = 3 Fahrtenpaare je Werktag.
- Zusatzinfo Umland: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, Juli 1998), Anhang C, Tabelle 3, S. C4: verdichtete Räume bis 15.000 Einwohner, nicht zentrales Gebiet, NVZ.
- Normalverkehrszeit: 06:00-21:00 (Annahme des Nahverkehrsplans Ingolstadt 2017, Bericht S. 113).

## Wie die Stichtage gewählt wurden

- **werktag** 2026-12-01: vollständige Tage (>= 95% von max. 196 Linien): 9 von 55; häufigster Fahrplan: 6 von 9 Tagen mit 4490-4522 Fahrten (±1%); darin häufigster Wert 4522, frühestes Datum
- **samstag** 2026-11-28: vollständige Tage (>= 95% von max. 106 Linien): 4 von 18; häufigster Fahrplan: 2 von 4 Tagen mit 1938-1942 Fahrten (±1%); darin häufigster Wert 1942, frühestes Datum
- **sonntag** 2026-11-22: vollständige Tage (>= 95% von max. 56 Linien): 3 von 19; häufigster Fahrplan: 2 von 3 Tagen mit 984-984 Fahrten (±1%); darin häufigster Wert 984, frühestes Datum

## Grenzen

- Soll-Fahrplan, keine Ist-Daten: Ausfälle, Verspätungen und Fahrgastzahlen fehlen.
- Der DELFI-Export vom 05.12.2026 enthält ab 13.12.2026 für mehrere Lieferanten keine Fahrten
  mehr (z. B. Landkreis Neuburg-Schrobenhausen: 0 Fahrten im Januar). Deshalb liegen alle
  Stichtage vor dem 12.12.2026.
- Haltestellen sind nicht den Raumkategorien der Leitlinie (Kernbereich, Nutzungsdichte,
  verdichteter/ländlicher Raum) zugeordnet; verwendet wird jeweils der mildeste Grenzwert.
- Der Einwohnerbezug ist auf Kreisebene. Wie viele Menschen im Einzugsbereich einer
  ausreichend bedienten Haltestelle wohnen, ist ohne kleinräumige Einwohnerdaten nicht berechnet.
- Rufbusse/Flexi-Verkehre sind nur teilweise im Feed und werden getrennt gezählt.

Quellen: Fahrplandaten: DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), Export 05.12.2026, Lizenz CC BY - zugeschnitten auf das VGI-Gebiet; Einwohner: Bayerisches Landesamt für Statistik, Statistischer Bericht A1210C 202500 (Stand 31.12.2025, Basis Zensus 2022); Grenzwerte: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, 1998), Anhang C; Kartenhintergrund: OpenStreetMap-Mitwirkende (ODbL). Vollständige Liste: [`docs/quellen.md`](../docs/quellen.md).
