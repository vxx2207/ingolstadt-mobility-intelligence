# Änderungen

## 4.0.1 · veröffentlicht am 25.12.2026

Korrekturen und schnellerer Aufbau. Keine Kennzahl und kein Datensatz geändert.

* Dunkler Modus: Die Legende der Gemeindekarten und die Gemeindeliste der Netzabdeckung zeigen jetzt dieselben Klassenfarben wie die Karte. Vorher wichen zwei der fünf Klassen ab.
* Karten: Die Zoom-Knöpfe liegen unter dem Knopf „Ebenen“ statt dahinter. Am Handy verdeckt der Hinweis zu den Haltestellen den Quellennachweis nicht mehr.
* Nachtkarte am Handy: Wer unter der Karte eine Linie oder eine Ortschaft wählt, sieht danach die Karte mit dem Ergebnis.
* Startseite: Die Animation wird in kleinen Schritten aufgebaut, die Zeitleiste nicht mehr in jedem Bild neu gezeichnet. Auf einem simulierten langsamen Handy sinkt die längste Blockade beim Laden von 1,0 auf 0,2 Sekunden.
* Nachtkarte: Ortsnamen und Liniennummern werden nicht mehr in jedem Bild neu vermessen. In der Ansicht einer Gemeinde sinkt die Rechenzeit je Bild dort von 16 auf 6 Millisekunden. Ist die Karte aus dem Bild gescrollt, ruht sie.
* Übersicht: Antwort und Kennzahlen erscheinen zuerst. Die Kartenbibliothek lädt erst, wenn die Karte in die Nähe des sichtbaren Bereichs kommt.
* Aktionen der GitHub-Prüfungen sowie pyarrow und ruff aktualisiert.

## 4.0.0 · veröffentlicht am 22.12.2026

* Startseite „Ein Tag im Netz“: jede geplante Fahrt eines Tages als Lichtpunkt auf der Karte der Region, zur Minute genau nach Sollfahrplan (4.522 Fahrten am Werktag, 1.942 am Samstag, 984 am Sonntag). Sechs Szenen führen vom Tagesverlauf über die 24 Gemeinden ohne Sonntagsabfahrt bis zur Simulation der Linie 430. Ohne WebGL2 oder bei reduzierter Bewegung erscheinen Standbilder.
* Nachtkarte: alle 68 Gemeinden als 3D-Karte mit 347.483 Gebäuden (3D-Gebäudemodelle LoD2, Bayerische Vermessungsverwaltung, CC BY 4.0) und 144 Wahrzeichen (OpenStreetMap, ODbL). Ein Haus leuchtet, wenn im Modell eine Abfahrt in Gehweite liegt. Eigener Eintrag in der Navigation, ohne die Zahl der Fachmodule zu ändern.
* Linien in der Nachtkarte: 166 Bus- und Bahnlinien lassen sich suchen und auswählen, mit Fahrzeugen zur gewählten Uhrzeit und Abfahrten je Stunde. Der Verlauf folgt Linienrouten aus OpenStreetMap oder ist aus dem Straßennetz berechnet (710 Abschnitte), nur 28 Abschnitte bleiben gerade verbunden. Fahrten, die der Fahrplan doppelt führt, zeigt die Karte einmal, etwa den Stadtbus Neuburg 1 bis 5, der zusätzlich als 401 bis 405 geführt wird; Fachseiten und Kennzahlen bleiben unverändert.
* Gemeinde im Detail: Ein Klick auf eine Gemeinde zeigt ihre Linien auf der Karte, eine Zeitleiste „Wer fährt hier wann“, die Ortschaften ohne Abfahrt in Gehweite und 16 weitere Angebote außerhalb des Fahrplans (VGI-Flexi, Rufbusse, Bürgerbus) mit Quelle.
* Übersicht einfacher: oben nur Antwortsatz, drei Kennzahlen, Karte und vier Wegweiser; Erkenntnisse, Rangliste, Diagramme, Datenbasis und Empfehlungen unverändert unter „Mehr Details“.
* Ruhigere Fachseiten: Gebiet und Verkehrstag stehen nur noch in der Filterleiste, SOLL, MODELL und ABGELEITET im Info-Symbol des Kastens, höchstens vier Kennzahlen oben („Weitere Kennzahlen“ zum Aufklappen), kurze Untertitel, Datenstand nur in der Kopfleiste.
* Sonntagsweg: „Sonntag im Detail ansehen“ auf der Startseite führt zum Verkehrsangebot am Sonntag mit den Anteilen nach Verkehrstag und weiter zum Bericht für den Sonntag. Die geführte Demo hat sieben Schritte und endet in diesem Bericht.
* Antwort zuerst: ein Satz in Alltagssprache über den Kennzahlen von Übersicht, Verkehrsangebot, Netzabdeckung, Erreichbarkeit, Versorgungslücken und Gemeindevergleich, nur aus geladenen Werten.
* Einfachere deutsche Namen (Übersicht, Berichte, Datenqualität), kompaktere Filterleiste am Handy, Simulator-Einstieg mit Beispiel. Englische Begriffe vereinheitlicht: source reconciliation, coverage rate, scheduled timetable.
* Tastaturbedienung: ein Tabstopp je Tabelle (auch die Gemeindeliste der Netzabdeckung), Pfeiltasten in Tabellen, Register behalten den Fokus und bleiben sichtbar, scrollbare Bereiche per Tastatur erreichbar, lesbare Quellenlinks auf der Einstiegsseite, benannte Kontextleiste, Registerleisten und Simulator-Karten, Überschriften ohne Sprung.
* Aufräumen für die Veröffentlichung: interne Arbeitsnotizen entfernt, Pages-Workflow ohne Neuerzeugung der Daten, Plotly-Lizenz ergänzt, Live-Modus als optional beschrieben, VGI-Direktfeed in dieser Veröffentlichung nicht verwendet.
* Vorschaubild `og.png` im Design der Startseite, Beispielberichte und Berichtsbilder neu erzeugt (keine Zahl geändert), Testprotokoll `qa.json` aus einem vollständigen Lauf.
* Karten bleiben sichtbar, wenn der Kartenhintergrund von OpenStreetMap ganz oder teilweise ausfällt. Vorher konnte eine einzelne fehlende Kachel die Karte durch eine Fehlermeldung ersetzen. Die Browser-Tests laufen jetzt neben Chromium und Edge auch in Firefox und WebKit.
* Hinweis auf mehrfach gelistete Fahrten: Der Fahrplan führt manche Fahrten unter mehreren Linien-IDs, und die Kennzahlen zählen jede Auflistung (am Werktag 437 von 4.522 Fahrten). Verkehrsangebot, Gemeindeprofil, Berichte und Startseite weisen darauf hin, die Methodik zeigt die Werte mit und ohne Wiederholungen. Zwei Definitionen, die das falsch beschrieben, und ein Vergleich in `docs/erkenntnisse.md` sind korrigiert. Keine Kennzahl geändert.
* Methodik: Das Inhaltsverzeichnis liegt auf schmalen Bildschirmen nicht mehr über dem Text und bleibt auf breiten beim Scrollen sichtbar. Links auf einen Abschnitt (`?zu=`) springen auch beim direkten Öffnen dorthin. Beispielberichte neu erzeugt.
* Messung 4.0 gegen 3.0 (300 Kaltstarts in einer Cloud-Sandbox): keine Fehlschläge, Ladezeiten in derselben Größenordnung, siehe README. Gemessen vor Startseite, Nachtkarte und einfacherer Übersicht.
* Öffentlicher Quellenabgleich auf die verifizierte Variante ohne VGI-Direktfeed umgestellt. Die M1-Logik, die zwei DELFI-Editionen und sieben weitere Fachpakete bleiben erhalten.
* Versionsangaben von Paket, Anwendung und Einstiegsseiten auf 4.0.0 vereinheitlicht. Separate Sollwerte für rc.2 und 4.0.0 ergänzt.
* README mit Aufnahmen der aktuellen Fassung, Nutzungsgrenzen und reproduzierbaren Prüfhinweisen erneuert.

## 4.0.0-rc.2 · lokaler Korrekturstand

Bedienung der Seitenleiste, Berichtskontrast, Syntaxfarben, Diagramme und Sprach- sowie Importprüfungen korrigiert.

## 4.0.0-rc.1 · lokaler Designstand

Executive Dashboard und Anwendungsschale überarbeitet. Hell- und Dunkelmodus, Gemeindeliste und Diagrammalternativen eingeführt.

Historische Entwicklungs- und Pilotdokumente beziehen sich auf ihre jeweiligen Versionsstände.
