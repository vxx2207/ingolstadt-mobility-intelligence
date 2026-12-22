# Lizenzprüfung für Ingobility 4.0.0

Arbeitsstand für die Veröffentlichung. Eine vollständige rechtliche Freigabe steht aus. Die MIT-Lizenz des Projekts betrifft eigenen Code. Für Daten, Bilder, Schriften und mitgelieferte Bibliotheken gelten deren eigene Bedingungen.

## Öffentlicher Quellenabgleich

Die Anwendung prüft und aggregiert Fahrpläne regional. Die folgenden fünf Eingänge stammen aus dem Quellenregister des ausgelieferten Pakets. Der Export deklariert CC BY 4.0 für diese Auswertung. Bei Weitergabe Namensnennung, Originalquelle, Lizenzlink und Änderungen sichtbar halten. CSV zusammen mit dem Quellenregister bereitstellen. Die Archivangabe CC BY bei DELFI vor Freigabe gegen den jeweiligen Originalstand abgleichen.

- [delfi_nov](https://archiv.opendata-oepnv.de/DELFI/Soll-Fahrplandaten%20%28GTFS%29/) – DELFI e.V., Soll-Fahrplandaten (GTFS), Stand 2026-11-21 · [CC BY](https://creativecommons.org/licenses/by/4.0/) · Feedversion 2026-11-21T15:56:04
- [delfi_dec](https://www.opendata-oepnv.de/ht/de/organisation/delfi/startseite?tx_vrrkit_view%5Baction%5D=details&tx_vrrkit_view%5Bcontroller%5D=View&tx_vrrkit_view%5Bdataset_name%5D=deutschlandweite-sollfahrplandaten-gtfs) – DELFI e.V., Soll-Fahrplandaten (GTFS), Stand 2026-12-05 · [CC BY](https://creativecommons.org/licenses/by/4.0/) · Feedversion 2026-12-05T16:18:04
- [gtfsde](https://gtfs.de/de/feeds/de_full/) – gtfs.de – GTFS für Deutschland, Daten bereitgestellt von DELFI e.V. · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Feedversion latest-free
- [mvv](https://www.mvv-muenchen.de/index.php?L=0&id=446) – Münchner Verkehrs- und Tarifverbund GmbH (MVV), Regionalbus-GTFS, Feedversion 20261210, abgerufen 2026-12-12 · [CC BY](https://www.mvv-muenchen.de/index.php?L=0&id=446) · Feedversion 20261210
- [avv](https://www.avv-augsburg.de/der-avv/ueber-uns/open-data) – Augsburger Verkehrs- und Tarifverbund (AVV), GTFS-Download · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de) · Feedversion None

Der VGI-Direktfeed ist ausgeschlossen. Angaben zur Region und historische Pilotzahlen sind keine weiteren Eingangsdaten. Die Rechte der Direktfeed-Variante bleiben ungeklärt. Vor Veröffentlichung auch historische Beispiele, verlinkte Dateien und Git-Historie getrennt prüfen.

## Weitere Bestandteile

- Statistische Ämter des Bundes und der Länder, Zensus 2022. Gemeindegrenzen zum 15.05.2022 über Destatis, © GeoBasis-DE / BKG (2026), Daten verändert. [Datenlizenz Deutschland – Namensnennung 2.0](https://www.govdata.de/dl-de/by-2-0). Bezugsjahr und Gebietsstand getrennt halten.
- © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL. Attribution auch auf Kartenbildern erhalten. Bei Weitergabe abgeleiteter Datenbanken Lizenzfortführung und Bereitstellungspflicht gesondert beurteilen. Nutzungsbedingungen des Kacheldienstes prüfen.
- Titelbild von DALIBRI, [Donau in Ingolstadt](https://commons.wikimedia.org/wiki/File:Donau_in_Ingolstadt_von_der_Konrad-Adenauer-Br%C3%BCcke_004.jpg), zugeschnitten, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Bearbeitung unter gleicher Lizenz weitergeben. Das Foto ist auch im Vorschaubild `dashboard/og.png` enthalten (Ausschnitt, abgedunkelt); der Bildnachweis steht im Bild.
- Inter, IBM Plex Mono und Space Grotesk unter SIL OFL. Beilagen in dashboard/assets/fonts erhalten. Lizenzhinweise eingebundener JavaScript-Bibliotheken mitliefern.

## Ergänzungen vom 20.12.2026

### Echtzeit-Aggregate (`dashboard/rt/`)

- Quellen: [GTFS.de Realtime](https://www.gtfs.de/de/realtime/) unter [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) und DELFI Trip Updates über die Mobilithek unter CC BY-SA (Version in den Nutzungsbedingungen nicht angegeben, nur ein dokumentierter Einzelabruf im Quellenvergleich). Der verknüpfte GTFS.de-Sollfahrplan steht unter CC BY 4.0, Daten bereitgestellt von DELFI e.V.
- Die abgeleiteten Aggregate in `dashboard/rt/` stehen deshalb unter CC BY-SA 4.0. Lizenz- und Quellenhinweis liegen in `dashboard/rt/LIZENZ.txt`, die Begründung in `docs/echtzeit.md`, Abschnitt „Lizenz und Veröffentlichung“.
- Bei Weitergabe der Aggregate Namensnennung, Lizenzlink und Änderungen sichtbar halten und unter gleichen Bedingungen weitergeben.

### Amtliche Einwohnerzahlen

- Bayerisches Landesamt für Statistik, Statistischer Bericht A1210C 202500 (Einwohnerzahlen, Stand 31.12.2025, Basis Zensus 2022), [Quelle](https://www.statistik.bayern.de/mam/produkte/veroffentlichungen/statistische_berichte/a1210c_202500.pdf).
- Verwendet in `data/reference/einwohner_kreise.csv` und als „Amtliche Einwohnerzahl 31.12.2025“ in den Berichten.
- Nutzungsbedingung laut Impressum des Berichts (S. 2): „Vervielfältigung und Verbreitung, auch auszugsweise, mit Quellenangabe gestattet“. Eine eigene Lizenzbezeichnung ist nicht angegeben. Quellenangabe deshalb überall erhalten. Belegstelle: `docs/quellen.md`, Abschnitt A2.

### Mitgelieferte JavaScript-Bibliothek

- Plotly.js 2.35.2, `dashboard/vendor/plotly-2.35.2.min.js`, MIT-Lizenz, Copyright Plotly, Inc. Die Datei ist bytegleich mit `dist/plotly.min.js` aus dem npm-Paket `plotly.js@2.35.2` und unverändert.
- Lizenztext des Pakets: `dashboard/vendor/plotly-2.35.2.LICENSE.txt` (Datei `LICENSE` aus `plotly.js@2.35.2`).
- Lizenzhinweise der im Bundle enthaltenen Bibliotheken: `dashboard/vendor/plotly.min.js.LICENSE.txt` (Datei `dist/plotly.min.js.LICENSE.txt` aus `plotly.js@2.35.2`, auf sie verweist die Kopfzeile des Bundles).
- Beide Dateien liegen unter `dashboard/` und gehen damit ins Pages-Artefakt.

### Gebäude und Wahrzeichen der Nachtkarte (`dashboard/stadt/`)

- Gebäude: Bayerische Vermessungsverwaltung, 3D-Gebäudemodelle LoD2 (CityGML), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de). Umgerechnet in Kacheln von 2 × 2 km (Koordinaten in Dezimetern, Dreiecke, Lichtwert je Gebäude ergänzt) und für 144 Wahrzeichen als Einzelmodelle. Nachweis, sichtbar auf der Nachtkarte und auf der Startseite: „Gebäude: Bayerische Vermessungsverwaltung – [www.geodaten.bayern.de](https://www.geodaten.bayern.de), CC BY 4.0, verändert“. Die Lizenzangabe wurde am 20.12.2026 auf der Produktseite „3D-Gebäudemodelle (LoD2)“ von geodaten.bayern.de geprüft: CC BY 4.0, Kacheln 2 × 2 km, wöchentliche Aktualisierung.
- Wahrzeichen: Namen und Lage aus OpenStreetMap, © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL. Nachweis sichtbar auf der Nachtkarte und auf der Startseite: „Wahrzeichen: © OpenStreetMap-Mitwirkende (ODbL)“. Google-Daten werden nicht verwendet.
- Linienverläufe: Wege der Bus- und Bahnrouten aus OpenStreetMap, © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL, abgerufen am 21.12.2026 über Overpass und den Haltestellen der Sim-Datei zugeordnet (`scripts/linien/`). Wo keine passende Route gefunden wurde, sind Haltestellen gerade verbunden und in der Datei sowie auf der Karte (gestrichelt) gekennzeichnet. Nachweis sichtbar auf der Nachtkarte: „Linienverläufe: © OpenStreetMap-Mitwirkende (ODbL), teils gerade verbunden“.
- Straßennetz und Ortsnamen: OpenStreetMap, © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL, abgerufen am 21.12.2026 über Overpass (`scripts/linien/strassen.py`, `scripts/linien/orte.py`). Aus dem Straßennetz berechnete Linienwege sind in `linien.json` mit Kennung 2 gekennzeichnet; auf der Linie steht „Der Weg ist teils aus dem Straßennetz berechnet“. Nachweis sichtbar auf der Nachtkarte: „Linienverläufe, Ortsnamen und Straßennetz: © OpenStreetMap-Mitwirkende (ODbL), Wege teils berechnet, teils gerade verbunden“.
- Weitere Angebote (Rufbus, Bürgerbus, Bus auf Bestellung): nur Name, Art, Gemeinden und Bedienzeiten mit Quellenangabe von amtlichen Seiten (`docs/nachtkarte/weitere-angebote.md`), keine Fahrplandaten.
- `dashboard/stadt/wahrzeichen.json`, `dashboard/stadt/linien.json` und `dashboard/stadt/orte.json` stehen als abgeleitete Datenbanken unter der ODbL (siehe `dashboard/stadt/LIZENZ.txt`).
- Die Rohdaten liegen nicht im Repository; die Werkzeuge stehen in `scripts/lod2/` und `scripts/linien/`. Die Häuser der Nachtkarte (`dashboard/stadt/haeuser.json`) sind ein Modellergebnis aus dem Simulatorpaket und unterliegen dessen Quellen (Zensus 2022, DELFI).

### Rechtsfragen: Entscheidung des Autors

Am 21.12.2026 hat der Autor alle folgenden Fragen für die Veröffentlichung als unabhängiges, nicht kommerzielles Projekt mit „Ja, so veröffentlichen“ entschieden. Eine Rechtsberatung wurde nicht eingeholt. Umgesetzt sind die sichtbaren Quellenangaben, der Änderungshinweis „verändert“ und die ODbL für die aus OpenStreetMap abgeleiteten Dateien (`dashboard/stadt/LIZENZ.txt`). Wird die Seite stärker genutzt, ist Frage 3 (Kartenkacheln) neu zu bewerten.

1. Ob die CC-BY-SA-Pflicht der Echtzeitdaten auf andere Teile ausstrahlt, etwa Berichte oder Exporte, die `rt/`-Werte enthalten.
2. Ob `data/accessibility/cells.csv` und die CSV-Dateien unter `dashboard/acc/` „Produced Work“ oder abgeleitete Datenbank im Sinne der ODbL sind. Davon hängen Lizenzfortführung und Bereitstellungspflicht ab.
3. Ob eine öffentliche Seite die OSM-Standardkacheln (`tile.openstreetmap.org`) nach deren Nutzungsrichtlinie verwenden darf oder einen anderen Kachelanbieter braucht.
4. Ob DELFI „CC BY“ ohne Version als CC BY 4.0 gelesen werden darf, wie der Export des Quellenabgleichs es tut.
5. Ob der Verweis auf den VGI-Direktfeed in Dokumenten und im optionalen Live-Modus ohne geklärte Rechte öffentlich stehen soll.
6. Die Rechte an der Direktfeed-Variante bleiben ungeklärt. Diese Variante wird nicht veröffentlicht. Sie steckt aber in Testsollwerten (`tests/foundation/msv-versions.json`, „4.0.0-rc.2“) und in den Pilotsummen `meta.pilot_totals` von `dashboard/msv/msv.json`.
7. Ob `dashboard/stadt/wahrzeichen.json` (Namen und Lage aus OpenStreetMap, verbunden mit LoD2-Modellen) eine abgeleitete Datenbank im Sinne der ODbL ist. Davon hängen Lizenzfortführung und Bereitstellungspflicht ab.
8. Ob „verändert“ als Änderungshinweis nach CC BY 4.0 für die umgerechneten LoD2-Kacheln genügt oder die Änderungen genauer beschrieben werden müssen.
9. Ob das Pages-Artefakt mit rund 60 MB Gebäudekacheln unter den Nutzungsbedingungen der Bayerischen Vermessungsverwaltung so weitergegeben werden darf (Umfang, Wiederverbreitung als Kacheln).
