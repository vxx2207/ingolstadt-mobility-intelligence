# Ingobility 4.0.0 · Release Notes

**Status: veröffentlicht am 22.12.2026.** 4.0.0 ersetzt den bisher veröffentlichten Stand 3.0.

Gegenüber dem veröffentlichten 3.0-Stand bündelt 4.0 eine neue Startseite, die Nachtkarte mit allen Linien, eine einfachere Übersicht, das überarbeitete Dashboard, die Navigation, Hell- und Dunkelmodus, Berichte für drei Gebietsebenen und den Quellenabgleich. Die vier technischen Korrekturen aus rc.2 bleiben erhalten. Dazu gehören die Desktop-Navigation, Kontraste auf weißem Berichtspapier, lesbare mobile Diagramme und die Beschriftung der M1-Prüfung.

## Ein Tag im Netz

Die Startseite zeigt jede geplante Fahrt eines Tages als Lichtpunkt auf der Karte der Region, zur Minute genau nach Sollfahrplan: 4.522 Fahrten am Werktag, 1.942 am Samstag, 984 am Sonntag. Sechs Szenen führen vom Tagesverlauf über die 24 Gemeinden ohne Sonntagsabfahrt bis zur Simulation der Linie 430. Ohne WebGL2 oder bei reduzierter Bewegung erscheinen Standbilder.

## Nachtkarte und Linien

Die Nachtkarte zeigt alle 68 Gemeinden als 3D-Karte mit 347.483 Gebäuden und 144 Wahrzeichen. Ein Haus leuchtet, wenn im Modell eine geplante Abfahrt in Gehweite liegt. 166 Bus- und Bahnlinien lassen sich suchen und auswählen, mit Fahrzeugen zur gewählten Uhrzeit und Abfahrten je Stunde. Der Verlauf folgt Linienrouten aus OpenStreetMap; wo keine bekannt ist, ist er als kürzester Weg über das Straßennetz berechnet und so gekennzeichnet. Nur 28 kurze Abschnitte bleiben gestrichelt.

Ein Klick auf eine Gemeinde zeigt ihre Linien auf der Karte und eine Zeitleiste, welche Linie dort wann fährt. Dazu kommen die Ortschaften ohne Abfahrt in Gehweite und 16 weitere Angebote, die nicht im Fahrplan stehen (VGI-Flexi, Rufbusse, Bürgerbus), jeweils mit Quelle. Diese Angebote zählen nicht als Abfahrt. Fahrten, die der Fahrplan doppelt führt, zeigt die Nachtkarte einmal, etwa den Stadtbus Neuburg 1 bis 5, der zusätzlich als 401 bis 405 geführt wird. Die Fachseiten und alle Kennzahlen bleiben dabei unverändert.

Quellen: Gebäude Bayerische Vermessungsverwaltung (CC BY 4.0, verändert); Wahrzeichen, Linienrouten, Straßennetz und Ortsnamen OpenStreetMap (ODbL). Die Dateien der Nachtkarte stehen unter der ODbL.

## Mehrfach gelistete Fahrten

Der Fahrplan führt manche Fahrten unter mehreren Linien-IDs. Die Kennzahlen zählen jede Auflistung, am Werktag sind das 437 von 4.522 Fahrten. Am stärksten betroffen ist der Landkreis Neuburg-Schrobenhausen: Ohne die Wiederholungen wären es dort werktags 8.165 statt 13.662 Abfahrten. Die Versorgungsquote im VGI-Gebiet läge bei 86,2 statt 86,6 %. Der Anteil der Einwohner mit mindestens einer Abfahrt in Gehweite und alle Sonntagsabfahrten bleiben gleich. Die Kennzahlen sind in 4.0 unverändert; die App weist darauf hin, und die Methodik zeigt beide Werte nebeneinander.

## Einfachere Übersicht, ruhigere Seiten

Die Übersicht zeigt oben nur noch den Antwortsatz, drei Kennzahlen, die Karte und vier Wegweiser: Wo fehlt Angebot, wie ist es am Sonntag, welche Linie fährt wo, was wäre, wenn. Alles Weitere steht unverändert unter „Mehr Details“. Auf allen Seiten stehen Gebiet und Verkehrstag nur noch in der Filterleiste, die Kennzeichnungen SOLL, MODELL und ABGELEITET im Info-Symbol des Kastens, und oben höchstens vier Kennzahlen.

## Sonntagsweg

Die Frage „Wie verändert sich das Angebot am Sonntag?“ führt ohne Vorwissen von der Einstiegsseite zum Bericht. „Sonntag im Detail ansehen“ auf der Startseite öffnet das Verkehrsangebot am Sonntag. Dort stehen die Anteile der Einwohner mit mindestens einer geplanten Abfahrt in Gehweite im Modell: 92,1 % werktags, 76,7 % samstags, 59,4 % sonntags. Ein weiterer Link öffnet den Bericht für den Sonntag, und die geführte Demo endet dort. Die strengere Versorgungsquote von 86,6 % bleibt überall ein Werktagswert (Mo–Fr). Die 72.095 und 15.760 sind geplante Haltestellenabfahrten, keine Fahrten und keine Fahrgäste.

## Antwort zuerst und einfachere Namen

Sechs Module beginnen mit einem Satz in Alltagssprache, der nur geladene Werte nennt und dem gewählten Verkehrstag und Landkreis folgt. Die deutsche Oberfläche nutzt einfachere Namen: Übersicht, Berichte und Datenqualität. Am Handy ist die Filterleiste kompakter, der Simulator bietet ohne eigene Maßnahme ein Beispiel an. Im Englischen sind die Begriffe vereinheitlicht: source reconciliation, coverage rate und scheduled timetable.

## Tastaturbedienung

Eine Bestandsaufnahme mit axe-core und Tastaturwegen hat Funde ergeben, die in 4.0 behoben sind: Jede Tabelle ist ein Tabstopp, Pfeiltasten wechseln die Zeile und Enter öffnet das Detail. Register behalten den Fokus und bleiben auf schmalen Bildschirmen sichtbar. Überlaufende Tabellen und Codeblöcke lassen sich per Tastatur scrollen. Kontextleiste, Registerleisten und Simulator-Karten haben eigene Namen, Überschriften springen nicht mehr. Diese Notiz macht keine Aussage zur Konformität mit einer Norm; ein echter Screenreader wurde nicht eingesetzt.

## Messung

In einer Cloud-Sandbox wurden 4.0 und 3.0 je 150-mal kalt gestartet (sechs Breiten von 320 bis 1920 px, fünf Routen, fünf Läufe). Kein Lauf schlug fehl, keine Seite meldete Fehler. Ladezeit, Zeit bis zur Karte und Layoutsprünge liegen in derselben Größenordnung; alle Layoutsprünge (CLS) bleiben unter 0,1. Die Systemarchitektur überträgt in 4.0 rund 348 KiB statt 1.624 KiB, weil Plotly dort nicht mehr geladen wird. Langsamer ist die Netzabdeckung bei 768 px (größtes sichtbares Element im Median nach 560 ms statt 188 ms). Die Werte gelten nur für diese Sandbox. Gemessen wurde vor Startseite, Nachtkarte und einfacherer Übersicht; diese Teile sind nicht enthalten.

## Öffentliche Datenvariante

Der Quellenabgleich enthält fünf Quellstände ohne VGI-Direktfeed. 39 Vergleichspaare und 818 repräsentierte Befunde ersetzen die Anzeigen des vollständigen Piloten. CSV und JSON beziehen sich auf dieselbe Auswahl. Die sieben weiteren Fachpakete bleiben bytegleich. Die 121 bereits parallelen Listungen in der Kohorte von 155 Profilen sind kein Nachweis eines Betreiberwechsels. Der optionale Live-Modus der Pipeline wird für die Veröffentlichung nicht genutzt.

Die Linie 664 war vor dem 13.12.2026 bereits vorhanden. Die Untersuchung behandelt die angekündigte Verlängerung und Angebotsänderung. Eine geänderte Routen-ID allein belegt keine neue Linie. Sollfahrplan und tatsächlicher Betrieb bleiben getrennt.

Die Quellenabdeckung variiert. Insbesondere liegt das AVV-Archiv an allen sechs untersuchten Tagen außerhalb seines angegebenen Zeitfensters.

## Grenzen und KI-Einsatz

Ingobility trifft keine Aussagen zu Nachfrage, Pünktlichkeit oder Erlösen. Sollfahrplan, Modell, Prognose, Beobachtung und Simulation werden getrennt ausgewiesen. Velat Isik verantwortet das Projekt; ChatGPT/Codex, Claude Code und Gemini haben Entwicklung, Dokumentation, Prüfungen und Recherche unterstützt, die Ergebnisse wurden anhand von Quelldaten, Kontrollfällen und Tests überprüft.

[Lizenz- und Quellenhinweise](LICENSE-REVIEW.md) · [Anwendung und Installation](README.md) · [Änderungen](CHANGELOG.md)
