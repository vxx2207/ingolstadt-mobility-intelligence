# Quellen

Alle Quellen wurden am **09.12.2026** geöffnet und gelesen. Seitenzahlen beziehen sich auf die
**gedruckte Seitenzahl** im Dokument; wo sie fehlt, steht die PDF-Seite („PDF-S.“). Jede Zahl ist
gekennzeichnet:

- **Messwert**: gezählt oder amtlich erhoben (Fahrgastzählung, Einwohnerstatistik, Leistungsdaten).
- **Prognose**: Modellergebnis für einen künftigen Zustand.
- **Planwert**: Soll-Vorgabe, Norm oder Fahrplan (auch GTFS-Sollfahrpläne).

PDFs und Datensätze Dritter liegen **nicht** im Repository.

## A. Daten, die im Code verwendet werden

### A1 DELFI: Deutschlandweite Sollfahrplandaten (GTFS)

| | |
|---|---|
| Herausgeber | DELFI e.V. (Datenhaltung rms GmbH) |
| Datei | `20261207_fahrplaene_gesamtdeutschland_gtfs.zip`, Export 05.12.2026, Begleitdokument `Beschreibung_DELFI-Datensatz_GTFS.pdf` in der ZIP |
| URL | <https://www.opendata-oepnv.de/ht/de/organisation/delfi/startseite> |
| Gültigkeit | 21.11.2026 bis 31.03.2027 (Begleitdokument S. 1; `feed_info.txt`) |
| Lizenz | „CC-BY“, lizenzpflichtig, derzeit ohne Gebühren (Begleitdokument S. 1) |
| Art der Werte | **Planwert** (Soll-Fahrplan) |

Verwendet: alle Fahrten im VGI-Gebiet (3.511 Haltepunkte, 17.021 Fahrten, 214 Linien nach dem
Zuschnitt). Das Begleitdokument (S. 3) warnt selbst: „Wir können nicht ausschließen, dass bei einigen
Lieferanten einzelne Linien auslaufen.“ Das ist hier eingetreten: Ab dem 13.12.2026 fehlen mehrere
Lieferanten (siehe `reports/oepnv_bericht.md`, Abschnitt Grenzen).

### A2 Einwohnerzahlen der Gemeinden und Kreise

| | |
|---|---|
| Titel | Statistische Berichte: Einwohnerzahlen, Stand 31. Dezember 2025, Gemeinden, Kreise und Regierungsbezirke in Bayern, Basis Zensus 2022 (A I 2-1 j 2025) |
| Herausgeber | Bayerisches Landesamt für Statistik, Fürth |
| Jahr | Mai 2026 |
| URL | <https://www.statistik.bayern.de/mam/produkte/veroffentlichungen/statistische_berichte/a1210c_202500.pdf> (Excel: gleiche Adresse mit `.xlsx`) |
| Lizenz | „Vervielfältigung und Verbreitung, auch auszugsweise, mit Quellenangabe gestattet“ (Impressum, S. 2) |

| Zahl | Seite | Art |
|---|---|---|
| Ingolstadt 140.799 Einwohner | Tabelle 2 (S. 7 ff.) | Messwert (amtliche Fortschreibung) |
| Landkreis Eichstätt 135.982 | Tabelle 2 | Messwert |
| Landkreis Neuburg-Schrobenhausen 99.429 | Tabelle 2 | Messwert |
| Landkreis Pfaffenhofen a.d.Ilm 131.079 | Tabelle 2 | Messwert |

Im Repo: `data/reference/einwohner_kreise.csv`.

### A3 Leitlinie zur Nahverkehrsplanung in Bayern (Grenz- und Richtwerte)

| | |
|---|---|
| Titel | Leitlinie zur Nahverkehrsplanung in Bayern, mit Anhang C „Tabellen“ |
| Herausgeber | Bayerisches Staatsministerium für Wirtschaft, Verkehr und Technologie |
| Jahr | Juli 1998; bekannt gemacht am 14.12.1998 (AllMBl. 1999 S. 9) |
| URL Leitlinie | <https://www.bay-landkreistag.de/media/106193/vwi-10062025-weiterentwicklung-der-leitlinie-zur-nahverkehrs.pdf> |
| URL Anhang C | <https://www.bay-landkreistag.de/media/106196/vwi-10062025-weiterentwicklung-der-leitlinie-zur-nahverkehrs.pdf> |
| Bekanntmachung | <https://www.gesetze-bayern.de/Content/Document/BayVwV97658/true> (nennt die Leitlinie, enthält die Tabellen nicht) |
| Lizenz | amtliches Werk; keine Lizenzangabe gefunden |
| Stand | Laut Rundschreiben des Bayerischen Landkreistags vom 10.06.2025 (media/106194) ist eine Fortschreibung vorgesehen; bis dahin gilt die Fassung von 1998 |

| Wert | Seite | Art |
|---|---|---|
| Grenzwerte = Mindestanforderung, Richtwerte = „guter ÖPNV-Standard“ | C 1 | Planwert |
| Takt werktags NVZ/SVZ (Grenzwert), Oberzentrum mit Verdichtung, Bus: Kernbereich 15/30, hohe Nutzungsdichte 30/60, niedrige Nutzungsdichte **40**/60 min | C 4, Tab. 3 | Planwert |
| Verdichtete Räume bis 15.000 EW, nicht zentrales Gebiet: Grenzwert NVZ **120** min | C 4, Tab. 3 | Planwert |
| Ländlicher Raum bis 1.000 EW: Grenzwert HVZ 2, NVZ 1–2, SVZ 0–1 Fahrtenpaare/Werktag (mindestens **3** Fahrtenpaare) | C 5, Tab. 3 | Planwert |
| Einzugsbereiche (Luftlinie), z. B. Oberzentrum Kernbereich Bus 400 m (Grenzwert), 300 m (Richtwert) | C 2, Tab. 1 | Planwert |

Die Tabellen C 4 und C 5 wurden zusätzlich als Bild gelesen, weil die Texterkennung des Scans fehlerhaft ist.

### A4 Zensus 2022: Bevölkerungszahlen in Gitterzellen, mit Gemeindegrenzen

| | |
|---|---|
| Titel | Ergebnisse des Zensus 2022, Tabelle „Bevölkerungszahlen in Gitterzellen“ (100 m, 1 km, 10 km); Shapefile „Verwaltungsgrenzen mit Stand 15. Mai 2022 (UTM32)“ (VG250) |
| Herausgeber | Statistische Ämter des Bundes und der Länder (Destatis); Grenzen: VG250 des BKG, Stand 15.05.2022 |
| Jahr | Version 2 vom 30.09.2024 (Datensatzbeschreibung, Impressum); Grenzen mit Archivzeitstempel 2023 und letztem belegtem Bezug 2026 |
| URL | <https://www.destatis.de/static/DE/zensus/gitterdaten/Zensus2022_Bevoelkerungszahl.zip> (18,5 MB); <https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip> (64,3 MB); Übersicht: <https://www.destatis.de/DE/Themen/Gesellschaft-Umwelt/Bevoelkerung/Zensus2022/_inhalt.html> |
| Lizenz | Datenlizenz Deutschland – Namensnennung – Version 2.0 (dl-de/by-2-0) laut Datensatzbeschreibung, Blatt „Erläuterungen“; Grenzen [© GeoBasis-DE / BKG (2026) (Daten verändert)](https://www.bkg.bund.de/) · [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0) · [Destatis](https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip) |
| Art der Werte | **Messwert** (Zensus, Stichtag 15.05.2022). Zellen ohne Einwohner fehlen; „–“ = genau null oder aus Geheimhaltungsgründen auf null gesetzt |

Die Gemeindegrenzen VG250 haben den Gebietsstand **15.05.2022**. Die regionale Verarbeitung umfasst Zuschnitt, Vereinfachung, Umprojektion und Rundung. Das Jahr 2026 bezeichnet den letzten belegten Bezug des identischen Destatis-Archivs am **14.12.2026**. Der ursprüngliche Downloadzeitpunkt bleibt unbekannt. Die Zuordnung der Einwohner wurde unverändert übernommen.

Das [Destatis-Archiv](https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip) enthält `EPSG_25832/VG250_GEM.shp`. Die mitgelieferte Produktdokumentation `vg250.pdf` erläutert den Vermerk auf Seite 21 in Abschnitt 7. SHA-256 des ZIP-Archivs `a47c8344386db1cd3697b367a2d392bdd5677de6a6245e42c60482f651fabde0`.

Verwendet: 22.649 bewohnte 100-m-Zellen in 68 Gemeinden des VGI-Gebiets, zusammen 493.986 Einwohner
(Ingolstadt 136.447, Lkr. Eichstätt 133.160, Lkr. Neuburg-Schrobenhausen 96.826, Lkr. Pfaffenhofen
127.553). Das sind 2,6 % weniger als die Fortschreibung zum 31.12.2025 (A2): drei Jahre Wachstum und
Geheimhaltung im Gitter. Zuschnitt: `ingomob einwohner`.

Aktuellere kleinräumige Daten gesucht, nicht gefunden: Das Statistikportal bietet „Georeferenzierte
Bevölkerungszahlen“ nur zum 31.12.2021 und nur im 1-km-Gitter
(<https://www.statistikportal.de/de/veroeffentlichungen/georeferenzierte-bevoelkerungszahlen>).
Neuere Grenzen gäbe es beim BKG (VG250, Stand 01.01.2026, 70,6 MB); verwendet sind die zum
Zensusstichtag passenden.

Einzugsradien: Leitlinie Anhang C, Tabelle 1 (S. C2), als Bild gelesen: Grenzwert Bus/Bahn
Oberzentrum Kernbereich 400/600, niedrige Nutzungsdichte 800/1.200; Unter-/Kleinzentrum zentraler
Bereich 500/800; sonstige Räume ländlicher Raum 1.000/1.800 m; Richtwert Kernbereich Bus 300 m.
Räumliche Erschließung: „Mindestens 80 % der Einwohner … sollen im Einzugsbereich von Haltestellen
liegen“ (**Planwert**).

### A5 Abgeleitete Daten im Simulator-Datenpaket (Ingobility 2.2)

`dashboard/sim/ingobility_sim.json` enthält keine Rohdaten Dritter, sondern daraus abgeleitete Werte
für das VGI-Gebiet: bewohnte 100-m-Zellen mit Einwohnerzahl (aus A4), Haltestellen,
Fahrwegvarianten und Abfahrtszeiten (aus A1) sowie die Gemeindezuordnung (VG250, A4). Die
Lizenzen erlauben die Weitergabe abgeleiteter Daten mit Namensnennung (CC BY bzw.
dl-de/by-2-0); die Namensnennungen stehen in `meta.licences` des Pakets und in der Anwendung unter
*Datenquellen*. Kostensätze sind keine Quelle, sondern Eingaben der Benutzer.

### A6 Grundlagen der Prüfregeln (Data Quality Center)

- GTFS Schedule Reference: https://gtfs.org/documentation/schedule/reference/ (Pflichtfelder,
  Schlüssel, Fremdschlüssel, gültige `route_type`-Werte einschließlich erweiterter Typen).
- MobilityData GTFS Validator, Regelübersicht: https://gtfs-validator.mobilitydata.org/rules.html
  (Orientierung für u. a. `duplicate_key`, `foreign_key_violation`, `missing_required_field`,
  `fast_travel_between_consecutive_stops`). Die Ingobility-Regeln sind eigene Implementierungen mit
  eigenen Schwellenwerten; sie ersetzen den Validator nicht.

### A7 GTFS-Realtime: GTFS.de und DELFI über Mobilithek (Ingobility 2.3)

| | |
|---|---|
| GTFS.de Realtime | https://www.gtfs.de/de/realtime/ · Lizenz CC BY-SA 4.0 · Vollstände (`FULL_DATASET`), keine verbindliche Abrufquote angegeben |
| DELFI Trip Updates | https://mobilithek.info/offers/858688352316981248 · Lizenz CC BY-SA · Zugang per Maschinenzertifikat (mTLS) |
| Sollstände | GTFS.de-Vollfeed (CC BY 4.0) und DELFI-Export vom 05.12.2026, jeweils als versionierter VGI-Ausschnitt im Collector |
| Art der Werte | **Prognose** (Zeit- und Verspätungsangaben) und **Statusmeldung** (`CANCELED`, `DELETED`, `SKIPPED`); keine Ist-Zeiten |
| Verwendung | nur Aggregate in `dashboard/rt/`, Details in [echtzeit.md](echtzeit.md) |

### A8 Archivierte DELFI-Ausgaben für den Fahrplanvergleich (Ingobility 2.6)

| | |
|---|---|
| Ausgaben | DELFI-Sollfahrplan, Inhaltsstand 21.11.2026 (Abruf 23.11.) und 05.12.2026, je als versionierter VGI-Ausschnitt mit Prüfsummen im Collector (`.local/schedules/delfi-*`) |
| Lizenz | CC BY, Quellenangabe DELFI e.V. |
| Art der Werte | **Planwert** (Soll-Fahrplan); Vergleich von Ausgaben und Betriebstagen, keine gefahrene Leistung |
| Gegenprüfung | VGI-Meldung zum Fahrplanwechsel September 2026 (Entfall Linien 22 und 60), VGI-Linienfahrpläne (Gültigkeit ab 01.12.), agilis-Fahrpläne Netz Mitte (RB17/RE18 ab 13.12.) |
| Verwendung | nur Aggregate in `dashboard/tt/`, Details in [fahrplanaenderungen.md](fahrplanaenderungen.md) |

### A9 OpenStreetMap-Fußwegenetz (Ingobility 2.7)

| | |
|---|---|
| Quelle | Geofabrik-Auszug `bayern-latest.osm.pbf` aus OpenStreetMap, Stand 10.12.2026; SHA-256 im Laufbericht `data/accessibility/runs/` |
| Lizenz | Open Database License 1.0, © OpenStreetMap-Mitwirkende |
| Verwendung | nur auf dem GitHub-Runner; veröffentlicht werden Aggregate (Gebiete, 1-km-Quadrate), keine Wege oder Knoten |
| Art der Werte | **Modellwert** (modellierte Netzwege, keine vor Ort bestätigten Gehzeiten) |
| Details | [erreichbarkeit.md](erreichbarkeit.md) |

### A10 Titelfoto (Ingobility 3.0)

| | |
|---|---|
| Quelle | Wikimedia Commons, „Donau in Ingolstadt von der Konrad-Adenauer-Brücke 004“, DALIBRI, Aufnahme 19.01.2025 |
| Lizenz | CC BY-SA 4.0; Namensnennung am Bild auf Einstiegsseite und Dashboard |
| Bearbeitung | Ausschnitt 2:1, Größen 1920/1280/800 px, WebP/JPEG; die bearbeiteten Dateien stehen ebenfalls unter CC BY-SA 4.0 |
| Details | `dashboard/assets/img/hero/ATTRIBUTION.txt` |

## B. Berichte zur Einordnung

### B1 Beschlussvorlage V0444/17 „Fortschreibung Nahverkehrsplan“

| | |
|---|---|
| Herausgeber | Ingolstädter Verkehrsgesellschaft mbH (INVG), Geschäftsführer Dr. Robert Frank |
| Datum | 21.06.2017; Entscheidung im Stadtrat 27.07.2017 |
| URL | <https://www.ingolstadt.de/sessionnet/vo0050.php?__kvonr=10183>, Vorlage: `getfile.php?id=113536&type=do` (5 S.) |
| Lizenz | keine Angabe (öffentliche Sitzungsvorlage) |

Keine Kennzahlen. Inhalt: Der NVP ist ein Rahmenplan für 5–10 Jahre; Schlüsselmaßnahmen sind
Audi-Bahnhalt, Verbundtarif in der Region und bedarfsgerechte Angebotsentwicklung (S. 2).
Barrierefreiheit nach PBefG soll bis Januar 2022 erreicht werden (S. 2, **Planwert**).

### B2 Nahverkehrsplan Ingolstadt, Fortschreibung 2017 (Anlage zu V0444/17)

| | |
|---|---|
| Herausgeber | gevas humberg & partner im Auftrag der INVG |
| Jahr | Juni 2017 (Datei „IN-NVP Bericht 170719“) |
| URL | <https://www.ingolstadt.de/sessionnet/getfile.php?id=115337&type=do> (160 PDF-Seiten) |
| Lizenz | © gevas humberg & partner 2017 |

| Zahl | Seite | Art |
|---|---|---|
| über 129.000 Einwohner (31.12.2013, Hauptwohnsitz) | 23 | Messwert |
| 51.332 Einsteiger je Werktag (Mo–Fr), Zählung März 2014; −4,7 % gegenüber Vorjahr | 95 | Messwert |
| davon ca. 44.900 in der Stadt Ingolstadt, Rest in 16 Umlandgemeinden | 101 | Messwert |
| Haltestelleneinzugsbereich 300 m (Stadt) / 500 m (Umland) Luftlinie | 57 | Planwert (Methode) |
| Tabelle 10/11: Leitlinienwerte für Ingolstadt (identisch mit A3) | 111, 113 | Planwert |
| Normalverkehrszeit 6–21 Uhr (Annahme des Gutachters) | 113 | Planwert |
| 15-min-Takt in der NVZ nur auf dem Premiumnetz (Linien 10, 11, 20, 60, 70) | 115 | Messwert des damaligen Fahrplans |
| Grenzwerte „überwiegend“ erreicht, Richtwerte nicht | 116 | Bewertung |

### B3 Beschlussvorlage V0628/24 „Massenverkehrsmittelstudie“

| | |
|---|---|
| Herausgeber | Stadt Ingolstadt, Referat VII / Amt für Verkehrsmanagement und Geoinformation; Stadtbus Ingolstadt GmbH |
| Datum | 05.09.2024; Beschluss Stadtrat 22.10.2024 „mit allen Stimmen“ |
| URL | <https://www.ingolstadt.de/sessionnet/vo0050.php?__kvonr=19393>; Vorlage `getfile.php?id=223308&type=do` (12 S.), Beschluss `id=230131` (1 S.) |
| Lizenz | keine Angabe |

| Zahl | Seite | Art |
|---|---|---|
| Beschluss: wegen fehlenden Fahrgastpotentials keine weiteren Untersuchungen; Datenbasis (MiD) aktualisieren, Bussystem weiterentwickeln | Beschluss S. 1 | Entscheidung |
| ca. 30.000 (höherwertiger Bus) bzw. 38.000 (Straßenbahn) Fahrgäste/Tag | Vorlage S. 6 | **Prognose** (2035+) |
| 1.520 bzw. 1.890 Fahrgäste je Tag und km; Schwelle Verkehrswürdigkeit ca. 1.000 (Bus) / 2.000 (Tram) | S. 6 | Prognose / Planwert |
| Anteil an allen Wegen 4,5 % bzw. 5,7 %; 9.300 bzw. 13.300 vermiedene Pkw-Fahrten/Tag | S. 7 | Prognose |
| Investitionen Gesamtnetz mindestens ca. 670 Mio. € (Tram) / 380 Mio. € (Bus) | S. 9 | Planwert (Kostenschätzung) |

### B4 Schlussbericht Massenverkehrsmittelstudie (Anlage 1 zu V0628/24)

| | |
|---|---|
| Herausgeber | BERNARD Gruppe ZT GmbH mit Axel Kühn, im Auftrag von Stadt Ingolstadt und Stadtbus Ingolstadt GmbH |
| Datum | 10.09.2024, 26 S. |
| URL | <https://www.ingolstadt.de/sessionnet/getfile.php?id=223461&type=do> |

| Zahl | Seite | Art |
|---|---|---|
| Verkehrsmodell: Analysejahr 2019, Prognosehorizont 2035 | 4 | Methode |
| 16.700 Fahrgäste/Tag über die Konrad-Adenauer-Brücke (nachfragestärkste Strecke) | 8 | **Prognose** 2035 ohne Massenverkehrsmittel |

Anlage 2 (Folien, 58 S., `id=224118`) wurde heruntergeladen, aber nicht ausgewertet.

### B5 Beteiligungsbericht 2026 der Stadt Ingolstadt

| | |
|---|---|
| Herausgeber | Stadt Ingolstadt |
| Datum | Oktober 2026; Geschäftsjahr 01.10.2024–30.09.2025 |
| URL | <https://www.ingolstadt.de/media/custom/3052_1116_1.PDF?1540804089> (die Suche nannte den „Beteiligungsbericht 2024“; unter dieser Adresse liegt inzwischen die Ausgabe 2026) |

| Zahl | Seite | Art |
|---|---|---|
| Busflotte Stadtbus Ingolstadt GmbH: 102 Fahrzeuge (30.09.2025) | 244 | Messwert |
| Über den Öffentlichen Dienstleistungsauftrag vergütete Verkehrsleistung: 5.236.275 km (2024/25) gegenüber 5.641.609 km (2023/24), −7,2 % | 247 | Messwert |
| Airport Express: 142.342 Fahrgäste (+2,1 %) | 247 | Messwert |
| Seit 01.04.2023 erbringt die VGI AöR die Planungsleistungen der INVG; VGI-Gemeinschaftstarif seit 01.09.2018 | 244 | Fakt |

**Fahrgastzahlen für den Stadtbus-Linienverkehr enthält der Bericht nicht.**

### B6 Nahverkehrsplan Landkreis Pfaffenhofen a.d.Ilm, Teilfortschreibung

| | |
|---|---|
| Herausgeber | Landkreis Pfaffenhofen a.d.Ilm; Bearbeitung nbsw nahverkehrsberatung, Heidelberg |
| Datum | April 2026, 25 S. |
| URL | <https://www.landkreis-pfaffenhofen.de/media/19373/nvp_fortschreibung-2026_aktuell.pdf> |

Teilfortschreibung zu Linienbündeln und Bedienungsstandards, u. a. „Taktachse Verdichtung Ingolstadt I
(IN – Manching)“ und „II (IN – Langenbruck)“ (Anlage 4, S. 24–25). Die Standards sind dort als
Farbtabelle je Stunde dargestellt und wurden **nicht** in Zahlen übernommen.

### B7 VGI: Fahrplanwechsel 9. November 2026

URL <https://www.vgi.de/fahrplanwechsel-november2026>, Herausgeber VGI, undatiert (Inhalt: Änderungen ab
09.11.2026). Neue Linie 58 (Stinnesstraße), Linie 52 entfällt, Linie 40 endet am ZOB; im Landkreis
überwiegend Anpassungen im Schulverkehr. **Planwert**. Hinweis: Im DELFI-Feed ist die neue Linie 58
am 01.12.2026 enthalten (70 Fahrten), die angeblich entfallene Linie 52 aber ebenfalls (65 Fahrten;
ab 13.12.2026 nicht mehr). Ob die Änderung verschoben wurde oder der Feed die Linie zu lange führt,
ist nicht geklärt.

### B8 VGI: Optimierung der S-Linien zum Audi-Werk und GVZ

URL <https://www.vgi.de/presse_s-linien>, Herausgeber VGI, **ohne Datum** (laut Inhalt 2025:
„voraussichtlich bis Ende 2025“). „Bei einer Auswertung der Fahrgastzahlen seit 2016 ist ein
Rückgang um 42 Prozent festzustellen“: **Messwert** laut VGI; Zählmethode und Bezugsjahr der
Auswertung sind nicht angegeben.

### B9 VGI: GTFS-Daten und Linienfahrpläne

- GTFS-Seite <https://www.vgi.de/GTFS-Daten_Download>: eigener Soll-Fahrplan-Feed, „Download der
  aktuellen Version (08.12.2026)“. Lizenz laut Seite „Creative Commons Namensnennung 3.0
  Deutschland“, im selben Satz „(CC BY-SA 3.0)“; Namensnennung „Verkehrsverbund Großraum
  Ingolstadt, VGI“. Laut Seite stimmt man mit dem Download den Nutzungsbedingungen zu. Deshalb
  **nicht heruntergeladen**. Er wäre die naheliegende Gegenprobe zum DELFI-Feed.
- Linienfahrpläne <https://www.vgi.de/fahrplan_2021_9>: PDFs für Linie 10 (Stand „gültig ab
  15. September 2026“), 11 (ebenso), 220 (erstellt 02.11.2026) und 400 (erstellt 30.11.2026) für den
  Abgleich geöffnet, siehe `docs/abgleich_fahrplaene.md`. „alle Angaben ohne Gewähr“.

## C. Nicht gefunden oder nicht geöffnet

| Gesucht | Ergebnis |
|---|---|
| Gemeinsamer Nahverkehrsplan der Region 10 / des VGI | nicht gefunden. Gefunden nur NVP Stadt Ingolstadt 2017 (B2) und NVP Lkr. Pfaffenhofen 2026 (B6) |
| Nahverkehrspläne Lkr. Eichstätt und Lkr. Neuburg-Schrobenhausen | nicht gefunden |
| Aktuelle Fahrgastzahlen VGI / Stadtbus (Linienverkehr) | nicht gefunden. Letzte Zählung in einer geöffneten Quelle: März 2014 (B2). Wikipedia nennt ca. 15,5 Mio. Fahrgäste mit widersprüchlichem Bezugsjahr (2018 bzw. 2019); als Sekundärquelle **nicht verwendet** |
| Fahrgastdaten des Landesamts für Statistik auf Kreis- oder Verbundebene | nicht gefunden (die Personenverkehrsstatistik erscheint auf Landes-/Bundesebene) |
| Offene Geodaten der Ingolstädter Stadtbezirke | nicht gefunden. Bezirksnamen stehen im NVP 2017 (B2, S. 113–114), Grenzen nur als Karte |
| Anlage 2 zu V0628/24 (Folien) | heruntergeladen, nicht ausgewertet |
