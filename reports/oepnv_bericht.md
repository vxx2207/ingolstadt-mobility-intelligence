# ÖPNV im VGI-Gebiet: Fahrplanangebot an drei Stichtagen

*Automatisch erzeugt von `ingomob transit` am 2026-12-10. Alle Zahlen in diesem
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
| Buslinien-Richtungen in Ingolstadt mit 15-Minuten-Takt¹ | 6 von 52 |
| Buslinien-Richtungen in Ingolstadt mit höchstens 30-Minuten-Takt¹ | 34 von 52 |

¹ Median der Abstände 06-21 Uhr an der meistbedienten Haltestelle der Richtung; nur Richtungen
mit mindestens 6 Abfahrten in diesem Zeitraum (sonst „Einzelfahrten", kein Takt).

## Angebot je Kreis, mit Einwohnerbezug

| Gebiet | Einwohner 31.12.2025 | Abfahrten Werktag | je 1.000 EW | Abfahrten Sa | Abfahrten So | bediente Haltestellen | unter Grenzwert |
|---|---|---|---|---|---|---|---|
| Ingolstadt (kreisfreie Stadt) | 140.799 | 33.351 | 236,9 | 22.153 | 11.092 | 299 | 18,4 % |
| Landkreis Eichstätt | 135.982 | 11.340 | 83,4 | 3.299 | 1.827 | 493 | 19,7 % |
| Landkreis Neuburg-Schrobenhausen | 99.429 | 13.662 | 137,4 | 4.121 | 444 | 412 | 18,4 % |
| Landkreis Pfaffenhofen a.d.Ilm | 131.079 | 13.742 | 104,8 | 3.642 | 2.397 | 414 | 20,3 % |

Einwohner: Messwert (amtliche Fortschreibung). Abfahrten: Planwert. Eine Fahrt zählt an jeder
Haltestelle, an der sie abfährt; Abfahrten je 1.000 Einwohner messen also Angebotsdichte, nicht
Erreichbarkeit. Listet der Fahrplan eine Fahrt unter mehreren Linien-IDs, zählt jede Auflistung
(siehe `docs/limitations.md`, Punkt 9).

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
| X109 | Airport Express München | Kurt-Huber-Straße/Goethestraße | 20 | 60 | 60 | 03:08 | 22:23 |
| X441 | Karlskron | Karlskroner Straße | 11 | 60 | 110 | 08:09 | 22:54 |
| X80 | Schnellbus Eichstätt | Universität (Kreuztor) | 15 | 60 | 90 | 06:54 | 18:34 |
| 25 | Ingolstadt Z O B | Geibelstraße | 11 | 61 | 243 | 06:07 | 19:19 |
| 26 | Ingolstadt Z O B | Kurt-Huber-Straße/Goethestraße | 12 | 83 | 129 | 06:02 | 19:52 |
| 9112 | Neuburg Bahnhof | Laubenstraße | 6 | 90 | 270 | 06:55 | 17:50 |
| X44 | Karlshuld | Langer Oberfeldweg | 8 | 90 | 184 | 08:27 | 20:27 |
| X44 | Zuchering Karlskroner Str. | Langer Oberfeldweg | 7 | 114 | 192 | 06:58 | 18:58 |

## Einwohner in Gehweite einer ausreichend bedienten Haltestelle

Grundlage: Zensus 2022, Bevölkerungszahlen in 100-m-Gitterzellen (Statistische Ämter des Bundes und der Länder, dl-de/by-2-0); Gemeindegrenzen VG250 Stand 15.05.2022; Stichtag 2022-05-15 (**Messwert**). Jede bewohnte
100-m-Zelle zählt mit ihrem Mittelpunkt. „Ausreichend bedient" = Haltestelle erfüllt den
Grenzwert oben; „erschlossen" = irgendeine Haltestelle mit Werktagsverkehr. Luftlinie.
Die Anteile sind **Modellwerte** (Einwohner gezählt, Bewertung nach festen Regeln) und beziehen
sich auf den **Werktag**: Die Leitlinie nennt Grenzwerte nur für Werktage.

**Erschließung je Verkehrstag** (eigene Kennzahl: Haltestelle mit mindestens einer Abfahrt am
Stichtag im NVP-Radius; Untergrenze, keine Bewertung der Bedienqualität): Werktag
92,1 %, Samstag 76,7 %,
Sonntag 59,4 %.

| Radien | Stadt Bus / Bahn | Umland Bus / Bahn | Einwohner mit ausreichend bedienter Haltestelle | ohne |
|---|---|---|---|---|
| wie NVP Ingolstadt 2017 (Hauptmaß) | 300 / 600 m | 500 / 800 m | 86,6 % | 66.426 |
| mildeste Leitlinien-Grenzwerte (Untergrenze) | 800 / 1200 m | 1000 / 1800 m | 95,5 % | 22.108 |

Quellen der Radien: Nahverkehrsplan Ingolstadt 2017, Bericht S. 57 (Bus 300 m Stadt / 500 m Umland); Bahn: Leitlinie zur Nahverkehrsplanung in Bayern, Anhang C, Tab. 1, S. C2; Leitlinie zur Nahverkehrsplanung in Bayern, Anhang C, Tab. 1, S. C2: mildeste Grenzwerte.

| Gebiet | Einwohner (Zensus 2022) | erschlossen (NVP-Radien, %) | ausreichend bedient (NVP-Radien, %) | ohne ausreichend bediente Haltestelle | ausreichend bedient (milde Radien, %) | erschlossen Samstag (%) | erschlossen Sonntag (%) |
|---|---|---|---|---|---|---|---|
| Ingolstadt (kreisfreie Stadt) | 136.447 | 94,2 | 89 | 14.960 | 99,6 | 90,3 | 89,8 |
| Landkreis Eichstätt | 133.160 | 93,8 | 89,6 | 13.882 | 96,9 | 75,1 | 58,6 |
| Landkreis Neuburg-Schrobenhausen | 96.826 | 90 | 83,2 | 16.264 | 92,5 | 67,5 | 19,7 |
| Landkreis Pfaffenhofen a.d.Ilm | 127.553 | 89,8 | 83,3 | 21.320 | 92,1 | 70,9 | 57,9 |

**Räumliche Erschließung je Gemeinde** (Leitlinie, Anhang C, Tab. 1: mindestens 80 % der
Einwohner im Einzugsbereich): 10 von 68
Gemeinden liegen mit den NVP-Radien darunter, 2 mit den
mildesten Radien. Die 15 Gemeinden mit dem geringsten Anteil ausreichend bedienter Einwohner:

| Gemeinde | Kreis | Einwohner | erschlossen (NVP, %) | ausreichend (NVP, %) | ausreichend (mild, %) |
|---|---|---|---|---|---|
| Schweitenkirchen | Landkreis Pfaffenhofen a.d.Ilm | 5.489 | 76,7 | 20,2 | 22,1 |
| Gachenbach | Landkreis Neuburg-Schrobenhausen | 2.589 | 73,1 | 49,3 | 59,8 |
| Hohenwart | Landkreis Pfaffenhofen a.d.Ilm | 4.730 | 65,1 | 50,6 | 66,2 |
| Rennertshofen | Landkreis Neuburg-Schrobenhausen | 4.793 | 97,7 | 58,5 | 67,4 |
| Waidhofen | Landkreis Neuburg-Schrobenhausen | 2.282 | 58,8 | 58,8 | 72,9 |
| Brunnen | Landkreis Neuburg-Schrobenhausen | 1.771 | 97,6 | 61,1 | 62,5 |
| Ilmmünster | Landkreis Pfaffenhofen a.d.Ilm | 2.210 | 70,4 | 62,9 | 94,3 |
| Burgheim | Landkreis Neuburg-Schrobenhausen | 4.545 | 76,8 | 64,4 | 97,4 |
| Scheyern | Landkreis Pfaffenhofen a.d.Ilm | 4.675 | 74,8 | 65,8 | 90,1 |
| Berg im Gau | Landkreis Neuburg-Schrobenhausen | 1.303 | 67,9 | 67,9 | 77,3 |
| Beilngries | Landkreis Eichstätt | 9.901 | 92,2 | 70,6 | 88,4 |
| Reichertshausen | Landkreis Pfaffenhofen a.d.Ilm | 5.095 | 84,4 | 74,9 | 89,7 |
| Kinding | Landkreis Eichstätt | 2.561 | 95,4 | 75 | 78,6 |
| Königsmoos | Landkreis Neuburg-Schrobenhausen | 4.735 | 81,2 | 75,4 | 95,1 |
| Hettenshausen | Landkreis Pfaffenhofen a.d.Ilm | 2.171 | 75,6 | 75,6 | 80,9 |

Alle 68 Gemeinden: `dashboard/oepnv.json` (Schlüssel `gemeinden`).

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
- Einwohner aus dem Zensus 2022 (15.05.2022), Fahrplan Dezember 2026: dreieinhalb Jahre Abstand. Haltestellen außerhalb des VGI-Gebiets (z. B. MVV) zählen nicht mit, Randgemeinden können dadurch schlechter erscheinen. Luftlinie statt Fußweg.
- Rufbusse/Flexi-Verkehre sind nur teilweise im Feed und werden getrennt gezählt.

Quellen: Fahrplandaten: DELFI e.V., Deutschlandweite Sollfahrplandaten (GTFS), Export 05.12.2026, Lizenz CC BY - zugeschnitten auf das VGI-Gebiet; Einwohner: Bayerisches Landesamt für Statistik, Statistischer Bericht A1210C 202500 (Stand 31.12.2025, Basis Zensus 2022); Grenzwerte: Leitlinie zur Nahverkehrsplanung in Bayern (StMWVT, 1998), Anhang C; Einwohner im Gitter: Zensus 2022, Statistische Ämter des Bundes und der Länder, dl-de/by-2-0; Gemeindegrenzen VG250 (Stand 15.05.2022), © BKG; Kartenhintergrund: © OpenStreetMap-Mitwirkende (ODbL), Kacheln von tile.openstreetmap.org. Vollständige Liste: [`docs/quellen.md`](../docs/quellen.md).
