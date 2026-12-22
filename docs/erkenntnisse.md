# ÖPNV im VGI-Gebiet: drei Erkenntnisse und ihre Grenzen

*Datenbasis: DELFI-Sollfahrplan (Export 05.12.2026) für Ingolstadt und die Landkreise Eichstätt,
Neuburg-Schrobenhausen und Pfaffenhofen. Stichtage: Di 01.12.2026, Sa 28.11.2026, So 22.11.2026.
Alle Angebotszahlen sind **Planwerte**; Einwohner sind **Messwerte** (31.12.2025). Details und
Herleitung: [`reports/oepnv_bericht.md`](../reports/oepnv_bericht.md).*

---

## 1. Am Wochenende bricht das Angebot im Umland fast vollständig weg

| | Ingolstadt | Lkr. Pfaffenhofen | Lkr. Eichstätt | Lkr. Neuburg-Schrobenhausen |
|---|---:|---:|---:|---:|
| Abfahrten je 1.000 Einwohner, Werktag | 236,9 | 104,8 | 83,4 | 137,4 |
| Sonntag in % des Werktags | 33 % | 17 % | 16 % | **3 %** |
| bediente Haltestellen ohne Sonntagsabfahrt | 19 % | 67 % | 67 % | **93 %** |

**Zu Neuburg-Schrobenhausen:** Der Fahrplan listet dort viele Fahrten mehrfach, vor allem den Stadtbus
Neuburg. Ohne diese Wiederholungen wären es werktags 82,1 Abfahrten je 1.000 Einwohner, also etwa so viele
wie in Eichstätt (83,1), und der Sonntag käme auf 5 % des Werktags. Es bliebe der niedrigste Wert.

Besonders groß ist der Unterschied zur Stadt am Wochenende: Im Landkreis
Neuburg-Schrobenhausen haben 384 von 412 werktags bedienten Haltestellen sonntags keine Abfahrt.

Auch wer werktags in Gehweite einer Haltestelle wohnt, ist im Umland seltener gut bedient: Mit den
Radien des NVP 2017 haben **83 %** der Einwohner in den Landkreisen Neuburg-Schrobenhausen und
Pfaffenhofen eine ausreichend bediente Haltestelle in Gehweite, in Eichstätt 90 %, in Ingolstadt
89 %. **10 von 68 Gemeinden** verfehlen die 80-%-Erschließung der Leitlinie, alle in
Neuburg-Schrobenhausen (z. B. Waidhofen 59 %) und Pfaffenhofen (z. B. Hohenwart 65 %).

**Grenzen:** Rufbusse und VGI-Flexi stehen nur teilweise im Feed; das tatsächliche
Sonntagsangebot kann höher sein. Einwohner sind vom Zensus 2022, Entfernungen Luftlinie;
Haltestellen außerhalb des VGI-Gebiets zählen nicht mit, und mit den mildesten Radien der Leitlinie
verfehlen nur 2 Gemeinden die 80 %. Abfahrten je Einwohner zählen jede Fahrt an jeder Haltestelle,
also Angebotsdichte, nicht Erreichbarkeit. Das hohe Werktagsangebot im Umland enthält viel
Schülerverkehr (Stichtag ist ein Schultag). Mehrfach gelistete Fahrten zählen mit; ohne sie hätten in
Neuburg-Schrobenhausen 81,5 % statt 83,2 % der Einwohner eine ausreichend bediente Haltestelle in Gehweite.

## 2. In Ingolstadt fahren nur drei Linien im 15-Minuten-Takt

Von 52 Buslinien-Richtungen mit regelmäßigem Verkehr (ohne Schienenersatzbusse) erreichen 6 einen 15-Minuten-Takt
(06–21 Uhr, Median): die Linien **10, 11 und 70**, je beide Richtungen. 34 der 52 fahren im
30-Minuten-Takt oder dichter. Der Nahverkehrsplan 2017 nannte noch die Linien 10, 11, 20, 60 und 70 als
„Premiumnetz“ mit 15-Minuten-Takt (Bericht S. 115); Linie 20 fährt im aktuellen Feed im
30-Minuten-Takt, Linie 60 ebenfalls (im Feed nur in Richtung ZOB enthalten). 55 von 299 Ingolstädter Haltestellen (18 %) verfehlen selbst den mildesten
Grenzwert der bayerischen Leitlinie (Kursintervall 40 min).

**Grenzen:** Der Takt ist an einer Referenzhaltestelle je Richtung gemessen; auf gemeinsamen
Abschnitten mehrerer Linien ist das Angebot dichter. Unter den 55 Haltestellen sind viele Werks- und
Schulhalte (Audi-Tore, Schulzentren), die nur zu Schicht- oder Schulzeiten bedient werden müssen.
Ohne Zuordnung zu den Raumkategorien der Leitlinie gilt der mildeste Wert; mit dem
Kernbereich-Grenzwert (15 min) wären es mehr. Der Vergleich mit 2017 stellt einen Plan von damals
einem Plan von heute gegenüber, keine gemessenen Fahrten.

## 3. Die Datenlage bestimmt das Ergebnis mit, und sie ist lückenhaft

Der DELFI-Export enthält ab dem 13.12.2026 für mehrere Lieferanten keine Fahrten mehr (190–196
aktive Linien an Werktagen davor, 154 danach; der Betreiber „Landkreis Neuburg-Schrobenhausen“ hat
im Januar null Fahrten). Mit einem Januar-Stichtag wären 396 statt 329 Haltestellen als unterversorgt
erschienen, also ein Datenfehler, der wie ein Versorgungsproblem aussieht. Die Auswertung wählt
Stichtage deshalb nur aus vollständigen Tagen. Eine Stichprobe gegen VGI-Linienfahrpläne zeigt:
Wochenenden stimmen exakt überein, werktags weichen die Zählungen um 1 bis 11 Abfahrten ab
(Linienvarianten, Fahrplanstand der PDFs vom September).

**Grenzen:** Die Stichprobe umfasst 4 von 191 Linien. Der VGI bietet einen eigenen GTFS-Feed an,
der eine vollständige Gegenprobe erlauben würde; er wurde nicht geladen, weil der Download die
Zustimmung zu Nutzungsbedingungen voraussetzt. Aktuelle Fahrgastzahlen für den Linienverkehr
wurden in keiner geöffneten Quelle gefunden. Ob das Angebot zur Nachfrage passt, bleibt deshalb offen.

---

**Was diese Auswertung nicht sagt:** wie pünktlich Busse fahren, wie voll sie sind und ob das
Angebot zur Nachfrage passt. Grenzen im Detail: [`docs/limitations.md`](limitations.md).
