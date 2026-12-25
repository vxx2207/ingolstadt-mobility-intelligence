# Ingobility 4.0

**Wie gut erreichen Menschen in der Region Ingolstadt den öffentlichen Nahverkehr – und wie stark verändert sich das Angebot am Wochenende?**

Ingobility verbindet Fahrpläne, Zensusdaten und modellierte Fußwege. Die Anwendung zeigt, wo sich eine vertiefte Prüfung lohnt, und macht die verwendeten Daten und Annahmen nachvollziehbar. Ein unabhängiges Portfolio-Projekt von Velat Isik, ohne Auftrag oder offizielle Trägerschaft des VGI.

[Öffentliche Anwendung](https://vxx2207.github.io/ingolstadt-mobility-intelligence/) · [Release Notes](RELEASE-NOTES-4.0.0.md) · [Daten und Lizenzen](LICENSE-REVIEW.md) · [Changelog](CHANGELOG.md)

**Status: 4.0.1, veröffentlicht am 25.12.2026.** Eine Korrekturversion zu 4.0.0 vom 22.12.2026. Der Link öffnet diese Version. Die folgenden Screenshots stammen aus der lokalen Prüfung von **4.0.0** mit der öffentlichen Datenvariante.

![Startseite „Ein Tag im Netz“: jede geplante Fahrt eines Werktags als Lichtpunkt auf der Karte der Region, darunter der Tagesverlauf](docs/img/4.0.0/startseite.jpg)

## Was die Daten zeigen

Die Auswertung umfasst **68 Gemeinden**, **22.649 bewohnte 100-m-Rasterzellen** und **493.986 Einwohner** auf Zensusbasis 2022. Der hier gezeigte Fahrplanexport hat den Stand 05.12.2026.

| Verkehrstag | Geplante Haltestellenabfahrten | Bevölkerung mit mindestens einer Abfahrt in Gehweite |
|---|---:|---:|
| Werktag | 72.095 | 92,1 % |
| Samstag | 33.215 | 76,7 % |
| Sonntag | 15.760 | 59,4 % |

Die Erschließung sinkt zwischen Werktag und Sonntag um 32,7 Prozentpunkte. Für die strengere werktägliche **Versorgungsquote** muss eine Haltestelle zusätzlich die Bedienungsvorgaben erfüllen. 86,6 % erreichen im Modell eine solche Haltestelle. 66.426 Menschen liegen außerhalb der entsprechenden Einzugsbereiche. Von 1.635 Haltestellen liegen 312 unter dem Grenzwert und 17 haben keine Werktagsabfahrt. Die Quote bleibt beim Wechsel auf Sonntag als Werktagskennzahl erkennbar.

Die Abfahrten sind Haltestellenereignisse im Sollfahrplan. Ein Bus kann an mehreren Haltestellen gezählt werden. Aus der Tabelle lassen sich weder Fahrgastzahlen noch tatsächlich durchgeführte Fahrten ableiten. [Datenbasis](dashboard/oepnv.json)

**Mehrfach gelistete Fahrten:** Der Fahrplan führt manche Fahrten unter mehreren Linien-IDs, vor allem den Stadtbus Neuburg. Die Kennzahlen zählen jede Auflistung. Ohne diese Wiederholungen wären es werktags 66.507 statt 72.095 Abfahrten, und die Versorgungsquote läge bei 86,2 statt 86,6 %. Die Erschließung in der Tabelle und alle Sonntagswerte bleiben gleich. [Alle Werte im Vergleich](docs/limitations.md)

## Neu in 4.0

* **Ein Tag im Netz:** Die Startseite zeigt jede geplante Fahrt eines Tages als Lichtpunkt, zur Minute genau nach Sollfahrplan (4.522 Fahrten am Werktag, 984 am Sonntag). Sechs Szenen führen vom Tagesverlauf über die 24 Gemeinden ohne Sonntagsabfahrt bis zur Simulation der Linie 430. Ohne WebGL2 oder bei reduzierter Bewegung erscheinen Standbilder.
* **Nachtkarte:** Alle 68 Gemeinden als 3D-Karte mit 347.483 Gebäuden und 144 Wahrzeichen. Licht brennt dort, wo eine Abfahrt in Gehweite liegt. 166 Bus- und Bahnlinien lassen sich suchen und auswählen, mit Fahrzeugen zur gewählten Uhrzeit und Abfahrten je Stunde. Der Verlauf folgt den Straßen: als Linienroute aus OpenStreetMap oder, wo keine bekannt ist, aus dem Straßennetz berechnet. Nur wo auch das nicht passt, ist die Linie gestrichelt.
* **Gemeinde im Detail:** Ein Klick auf eine Gemeinde zeigt alle ihre Linien auf der Karte und eine Zeitleiste, welche Linie dort wann fährt. Dazu kommen die Ortschaften ohne Abfahrt in Gehweite und weitere Angebote, die nicht im Fahrplan stehen, etwa VGI-Flexi, Rufbusse und Bürgerbusse, jeweils mit Quelle. Fahrten, die der Fahrplan doppelt führt, zeigt die Karte einmal. Der Fahrplan führt zum Beispiel den Stadtbus Neuburg 1 bis 5 zusätzlich als 401 bis 405.
* **Sonntagsweg:** Von der Startseite führt „Sonntag im Detail ansehen“ zum Verkehrsangebot am Sonntag (92,1 % werktags, 76,7 % samstags, 59,4 % sonntags, jeweils Einwohner mit mindestens einer geplanten Abfahrt in Gehweite im Modell) und von dort zum Bericht für den Sonntag. Die geführte Demo endet in diesem Bericht. Die Versorgungsquote 86,6 % bleibt dabei als Werktagswert (Mo–Fr) gekennzeichnet.
* **Antwort zuerst:** Übersicht, Verkehrsangebot, Netzabdeckung, Erreichbarkeit, Versorgungslücken und Gemeindevergleich beginnen mit einem Satz in Alltagssprache, der nur geladene Werte nennt und dem gewählten Verkehrstag und Landkreis folgt. Fehlt ein Wert, entfällt der Satz.
* **Einfachere Namen:** Die deutsche Oberfläche heißt jetzt Übersicht, Berichte und Datenqualität statt Executive Dashboard, Reporting Center und Data Quality Center. Der Simulator zeigt ohne eigene Maßnahme einen Einstieg mit Beispiel. Englische Fachbegriffe sind vereinheitlicht (source reconciliation, coverage rate, scheduled timetable).
* **Tastaturbedienung:** Jede Tabelle ist ein Tabstopp, Pfeiltasten wechseln die Zeile, Enter öffnet das Detail. Register behalten den Fokus und bleiben auf schmalen Bildschirmen sichtbar, überlaufende Tabellen und Codeblöcke lassen sich per Tastatur scrollen. Kontextleiste, Registerleisten und Simulator-Karten haben eigene Namen. Grundlage ist eine Bestandsaufnahme mit axe-core und Tastaturwegen; eine Aussage zur Konformität mit Normen ist damit nicht verbunden.
* **Messung:** 300 Kaltstarts von 4.0 und 3.0 in einer Cloud-Sandbox (sechs Breiten von 320 bis 1920 px, fünf Routen, je fünf Läufe) liefen ohne Fehlschlag und ohne Seitenfehler. Ladezeit, Zeit bis zur Karte und Layoutsprünge liegen in beiden Versionen in derselben Größenordnung; alle Layoutsprünge (CLS) liegen unter 0,1. Die Systemarchitektur überträgt in 4.0 rund 348 KiB statt 1.624 KiB. Langsamer ist die Netzabdeckung bei 768 px: Median des größten sichtbaren Elements 560 ms statt 188 ms. Die Werte gelten nur für diese Sandbox und wurden vor Startseite, Nachtkarte und einfacherer Übersicht gemessen.

![Nachtkarte mit Linie 10 in Ingolstadt: Verlauf entlang der Straßen, Haltestellen, Fahrten am Werktag und Abfahrten je Stunde](docs/img/4.0.0/nachtkarte-linie.jpg)

## 14 Fachmodule

![Übersicht mit Antwortsatz, drei Kennzahlen, der Karte und vier Wegweisern; alles Weitere unter „Mehr Details“](docs/img/4.0.0/uebersicht.png)

| Modul | Mögliche Analyse |
|---|---|
| Übersicht | Regionale Kennzahlen einordnen und zum Detail wechseln |
| Berichte | Management-, Landkreis- und Gemeindeberichte mit Quellen erstellen |
| Netzabdeckung | Einzugsbereiche und alternative Radien vergleichen |
| Liniencontrolling | Angebot je Linie und Verkehrstag untersuchen |
| Haltestellenanalyse | Abfahrten und Grenzwerte einzelner Haltestellen prüfen |
| Gemeindevergleich | Kommunale Unterschiede auf gemeinsamer Bevölkerungsbasis betrachten |
| Verkehrsangebot | Zeitliche und räumliche Verteilung des Angebots auswerten |
| Erreichbarkeit | Modellierte Fußwege und Gehgeschwindigkeiten untersuchen |
| Versorgungslücken | Räumliche Schwerpunkte für weitere Prüfungen finden |
| Szenario-Simulator | Wirkungen eines hypothetischen Fahrplanangebots berechnen |
| Echtzeit-Monitoring | Gespeicherte Meldungen und deren Abdeckung einordnen |
| Fahrplanänderungen | Unterschiede eingefrorener Fahrplanstände nachvollziehen |
| Quellenabgleich | Parallele Listungen und Lieferlücken auseinanderhalten |
| Datenqualität | Prüfkriterien, Befunde und dokumentierte Teststände einsehen |

Weitere sechs Ansichten erläutern Methodik, Quellen, Pipeline, Architektur, Roadmap und Projekt. [Modulregister](dashboard/assets/modules.json)

## Fallbeispiel · Wer führt eine Fahrt im Fahrplan?

Beim Vergleich zweier Montage im Landkreis Neuburg-Schrobenhausen könnten anders zugeordnete Fahrten zunächst wie eine Verlagerung wirken. Der Abgleich prüft je DELFI-Stand 155 Ausgangsprofile über die relevanten Agencies hinweg. 121 sind bereits parallel gelistet, 33 bleiben ohne passende Zielzuordnung und eines hat eine unzureichende Signatur. Innerhalb dieser Kohorte wurden **keine erstmals auftretenden Zielzuordnungen** gefunden. Das erlaubt keine Aussage über einen tatsächlichen Betreiberwechsel. Die beiden DELFI-Stände werden getrennt ausgewertet.

![Quellenabgleich mit fünf Datenständen, 39 Vergleichspaaren und sechs Betriebstagen](docs/img/4.0.0/quellenabgleich.png)

Die öffentliche Fassung nutzt zwei DELFI-Stände, GTFS.de, MVV-Regionalbus und AVV. Der VGI-Direktfeed ist ausgeschlossen. 30 der 39 Vergleichspaare liegen beidseitig innerhalb der jeweiligen Gültigkeit. Bei neun Paaren bleibt mindestens eine Seite unbekannt. Die **818 Prüfhinweise** umfassen 60 Einzelbefunde und 758 ungeklärte Zuordnungen in 34 Gruppen. Entsprechend enthält das vollständige Protokoll 94 Zeilen. Die früheren 48 Vergleiche und 1.140 Hinweise beschreiben den vollständigen Ausgangspiloten. [Datenpaket](dashboard/msv/msv.json) · [M1-Methode](docs/msv/M1-NEUBURG.md)

## Vom Fahrplan zur Webanwendung

1. Python liest GTFS-Tabellen, Verkehrskalender und regionale Referenzen. DuckDB und SQL unterstützen die Aufbereitung. Eingangsstände und Prüfprotokolle ermöglichen getrennte Vergleiche.
2. Zensuszellen werden räumlich zugeordnet. Radien und modellierte Wege auf dem OpenStreetMap-Netz beantworten unterschiedliche Fragen. Netzlücken und unklare Anschlüsse begrenzen die Aussagekraft.
3. Die Pipeline schreibt kompakte JSON- und GeoJSON-Pakete. Die Browseranwendung lädt sie bedarfsweise. JavaScript-Module, Plotly und der Simulator-Worker führen Darstellung und interaktive Szenarien lokal aus.
4. GitHub Pages stellt die statischen Dateien bereit. Der veröffentlichte Client benötigt kein eigenes Backend. Externe Kartenkacheln können Netzverbindungen auslösen.

[Python-Pipeline](src/ingomob/) · [SQL](sql/) · [Browsermodule](dashboard/assets/js/) · [Tests](tests/)

## Lokal starten

Im Projektstamm genügt für die vorbereitete Webanwendung ein Python-HTTP-Server.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dashboard
```

[Startseite](http://127.0.0.1:8000/start/) · [Dashboard](http://127.0.0.1:8000/index.html#/uebersicht) · [Quellenabgleich](http://127.0.0.1:8000/index.html#/quellenabgleich)

Für die Entwicklung Python ab 3.10, empfohlen 3.12, und Node.js ab 22 bereitstellen. Unter Windows PowerShell im Projektstamm ausführen.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
python -m ingomob.cli --help
```

Unter Linux und macOS die Umgebung mit `source .venv/bin/activate` aktivieren. Der Zugriff auf archivierte GTFS-Stände, das externe MSV-Pilotverzeichnis und separate Netzberechnungen ist nur für die entsprechende Neuerzeugung nötig. Die lokale Vorschau verwendet die mitgelieferten Pakete. [Quellen und Aufbereitung](docs/quellen.md)

## Qualitätssicherung

```sh
python -m pytest tests/test_frontend.py tests/test_premium_experience.py tests/test_reporting.py tests/test_msv.py tests/test_msv_m1.py tests/test_packaging.py
node --test --test-concurrency=1 tests/foundation/technical.test.mjs tests/msv/model.test.mjs tests/report/engine.test.mjs tests/sim/engine.test.mjs
node scripts/build_landing.mjs --check
```

Die Tests prüfen unter anderem Paket-Hashes, Übersetzungen, fachliche Kontrollwerte und Exportumfang. Für die vier externen Pilotprüfungen muss `MSV_PILOT` auf das vorhandene Prüfverzeichnis zeigen. Ein fehlender Pilot wird im Testprotokoll ausgewiesen. Für die umfassende Browser-Suite (`node tests/e2e/ingobility.e2e.mjs`) sind zusätzlich Playwright und Chromium erforderlich; sie stellt die Browsersprache selbst auf Deutsch. Das in der Datenqualität gespeicherte Protokoll hat einen eigenen Datenstand.

## Grenzen, Lizenzen und KI-Einsatz

* Die Modellwerte beschreiben potenzielle Erreichbarkeit. Sie belegen weder individuelle Wege noch Nachfrage. Simulierte Zusatzfahrten sind hypothetisch. Interne VGI-Fahrgast-, Kosten- oder Erlösdaten liegen nicht vor.
* Echtzeitdaten werden auf Anforderung erfasst. Eine Meldung kann eine Prognose sein. Fehlende Meldungen sind kein Zuverlässigkeitsurteil. Eine fortlaufende 90-Tage-Historie bestätigter Ist-Ankünfte liegt nicht vor.
* [MIT](LICENSE) gilt für den Projektcode. DELFI, GTFS.de, MVV, AVV, Zensus 2022, © GeoBasis-DE / BKG (2026), © OpenStreetMap-Mitwirkende, das Titelfoto und die Schriften haben eigene Bedingungen. [Quellen, Bearbeitungen und Lizenzstand](LICENSE-REVIEW.md)
* Velat Isik verantwortet das Portfolio-Projekt. ChatGPT/Codex und Claude Code unterstützten Entwicklung, Dokumentation und Prüfungen. Gemini unterstützte die Recherche. KI-generierte Vorschläge wurden anhand von Quelldaten, Kontrollfällen und Tests überprüft. Die fachliche Verantwortung und die Veröffentlichungsentscheidung liegen beim Projektverantwortlichen.
