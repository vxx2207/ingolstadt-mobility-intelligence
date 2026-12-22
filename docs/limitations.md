# Grenzen

Vor jedem Zitat einer Zahl lesen.

## ÖPNV-Auswertung (echte Daten)

1. **Planwerte, keine Messwerte.** Grundlage ist der Soll-Fahrplan (GTFS). Ausfälle, Verspätungen,
   Fahrgastzahlen und Auslastung sind nicht enthalten. Das Echtzeit-Monitoring (2.3) zeigt Prognosen
   und ausdrückliche Ausfallmeldungen für einzelne, auf Anforderung aufgezeichnete Abrufe; bestätigte
   Ist-Zeiten liefern die Quellen nicht, Pünktlichkeit lässt sich daher weiterhin nicht messen
   (siehe [echtzeit.md](echtzeit.md)). Der Fahrplanvergleich (2.6) vergleicht nur Sollausgaben; eine
   Änderung im Soll ist keine bestätigte Änderung im Betrieb (siehe [fahrplanaenderungen.md](fahrplanaenderungen.md)).
   Die Fußwegerreichbarkeit (2.7) beruht auf modellierten OSM-Netzwegen, nicht auf vor Ort bestätigten
   Gehzeiten (siehe [erreichbarkeit.md](erreichbarkeit.md)).
2. **Der DELFI-Export vom 05.12.2026 ist ab dem 13.12.2026 lückenhaft.** Mehrere Lieferanten fehlen
   (Betreiber „Landkreis Neuburg-Schrobenhausen“: 0 Fahrten im Januar; außerdem u. a. die
   Ingolstädter Linien 15, 22 und 60 sowie die Linien 401–405). Deshalb liegen alle Stichtage vor dem 12.12.2026. Ein Stichtag im Januar hätte
   152 statt 191 Linien und 396 statt 329 Haltestellen unter Grenzwert ergeben.
3. **Raumkategorien der Leitlinie sind nicht zugeordnet.** Die Leitlinie unterscheidet Kernbereich,
   hohe/niedrige Nutzungsdichte, verdichteten und ländlichen Raum. Ohne diese Zuordnung gilt je
   Haltestelle der *mildeste* mögliche Grenzwert. „Unterversorgt“ ist damit eine Untergrenze: Mit den
   strengeren Werten (z. B. 15 min im Ingolstädter Kernbereich) wären es mehr Haltestellen.
4. **Einwohner in Gehweite sind eine Näherung.** Einwohner stammen aus dem Zensus 2022
   (15.05.2022), der Fahrplan aus Dezember 2026. Gemessen wird Luftlinie vom Zellmittelpunkt
   (100 m) zur Haltestelle, nicht der Fußweg. Haltestellen außerhalb des VGI-Gebiets (z. B. MVV im
   Süden) zählen nicht mit; Randgemeinden wie Schweitenkirchen können dadurch schlechter erscheinen.
   Ingolstädter Stadtbezirke sind nicht ausgewertet (keine offenen Bezirksgrenzen gefunden).
5. **Kursintervall ist eine Näherung.** 15 Stunden geteilt durch die Abfahrten je bediente Richtung
   (höchstens 2). Unregelmäßige Fahrpläne erscheinen dichter, als sie sich anfühlen; deshalb steht die
   größte Lücke je Linie mit im Bericht.
6. **Bedarfsverkehr ist unvollständig.** VGI-Flexi und Rufbusse stehen nur teilweise im Feed
   (`route_type` 715) und werden getrennt gezählt. Das echte Sonntagsangebot im Umland kann dadurch
   höher sein als ausgewiesen.
7. **Datenfehler im Feed.** Buslinie 614 ist als Typ 100 (Eisenbahn) eingetragen; Schiene wird deshalb
   nur über die Typen 2 und 106–117 erkannt. Einzelne Abfahrtszeiten weichen 1–3 Minuten von den
   VGI-PDFs ab (`docs/abgleich_fahrplaene.md`).
8. **Werks- und Schulhaltestellen** (z. B. Audi-Tore, Schulzentren) erscheinen oft als „unter
   Grenzwert“, weil sie nur zu Schicht- oder Schulzeiten bedient werden. Das ist für ihren Zweck
   ausreichend und kein Versorgungsproblem der Wohnbevölkerung.
9. **Mehrfach gelistete Fahrten zählen mit.** Der Fahrplan führt manche Fahrten unter mehreren Linien-IDs. Der Stadtbus
   Neuburg steht zum Beispiel als Linie 1 bis 5 und noch einmal als 401 bis 405 im Datensatz. Doppelte Abfahrten werden
   nur innerhalb derselben Linien-ID entfernt, auch die Prüfregel DQ-F10 sucht nur dort. Am Werktag sind 437 der 4.522
   Fahrten solche Wiederholungen, am Samstag 149 von 1.942, am Sonntag keine. Die Nachtkarte zeigt ihre Linien ohne
   Wiederholungen, alle anderen Kennzahlen zählen sie mit:

   | Kennzahl | veröffentlicht | ohne Wiederholungen |
   |---|---:|---:|
   | Abfahrten am Werktag, VGI-Gebiet | 72.095 | 66.507 |
   | Abfahrten am Samstag, VGI-Gebiet | 33.215 | 31.420 |
   | Abfahrten am Werktag, Landkreis Neuburg-Schrobenhausen | 13.662 | 8.165 |
   | Abfahrten je 1.000 Einwohner, Landkreis Neuburg-Schrobenhausen | 137,4 | 82,1 |
   | Sonntag in % des Werktags, Landkreis Neuburg-Schrobenhausen | 3,2 % | 5,4 % |
   | Abfahrten am Werktag, Neuburg a.d. Donau | 7.452 | 3.594 |
   | Versorgungsquote, VGI-Gebiet | 86,6 % | 86,2 % |
   | Versorgungsquote, Landkreis Neuburg-Schrobenhausen | 83,2 % | 81,5 % |
   | Einwohner ohne ausreichende Versorgung | 66.426 | 68.161 |

   20 von 1.635 Haltestellen bekämen eine andere Einstufung. Die Erschließung (92,1 / 76,7 / 59,4 %) und alle
   Sonntagsabfahrten bleiben gleich. Rechenweg: `scripts/linien/wiederholungen.py`.

## Szenario-Simulator (2.2)

- **Modellierte Wirkung, keine Prognose.** Der Simulator zeigt, was eine Maßnahme unter den
  Projektregeln an Erschließung bewirkt. Ob Fahrgäste das Angebot nutzen, bleibt offen.
- **Kosten sind Annahmen.** Es liegen keine Betriebskosten des VGI vor; Sätze gibt der Benutzer ein.
  Kilometer sind Luftlinie zwischen Halten (keine Linienverläufe im Feed) und bei Varianten über die
  Gebietsgrenze eine Untergrenze. Umläufe, Wende- und Pausenzeiten, Personal und Depotfahrten sind
  nicht enthalten.
- **Neue Haltestellen** sind Punkte mit angenommener Bedienung. Sie werden nicht mit Linien
  verknüpft; Straßenführung, Genehmigung, Barrierefreiheit und bauliche Eignung werden nicht geprüft.
- **Gleiche Vereinfachungen wie die Ausgangskennzahlen:** Luftlinienradien, vereinfachte Umlandregel,
  keine Raumkategorien der Leitlinie, Haltestellen außerhalb des VGI-Gebiets zählen nicht.
- **Vereinfachte Umlandregel in Fallstudie 2:** Die Steigerung der Versorgungsquote in
  Schweitenkirchen gilt unter der Projektregel „≥ 6 Abfahrten je Werktag“. Die vier Fahrten liegen nur
  in einer Richtung; ein Nachweis leitlinienkonformer Fahrtenpaare ist das nicht.
- **Kollisionsprüfung mit Vorlagefahrten:** Neue Fahrten werden gegen andere Varianten derselben
  Linienrichtung mit den Fahrzeiten der jeweiligen Vorlagefahrt geprüft; einzelne reale Fahrten können
  abweichen.
- **Gespeicherte Szenarien** verweisen über stabile Schlüssel auf Fahrwegvarianten. Ändert sich eine
  Variante im neuen Fahrplan (andere Halte), wird die Maßnahme deaktiviert statt übertragen.
- **Budgetbewertung ist eine Heuristik** und maximiert nur erschlossene Einwohner; soziale Teilhabe,
  Barrierefreiheit und Anschlussqualität sind ohne Daten nicht abgebildet.

## Simulation (Verkehr, Prognose, Laden)

9. **Synthetische Daten.** Die Stadt Ingolstadt veröffentlicht keine offenen stündlichen
   Zählschleifendaten. Verkehrsprognose und Ladestandort-Heuristik laufen auf einem seeded
   Generator und beschreiben Ingolstadt nicht. Sie sind überall als „simuliert“ markiert.
10. **Modellmetriken** auf synthetischen Daten messen, wie gut ein bekannter Prozess wiedergefunden
    wird, nicht echte Prognosegüte (siehe `docs/model_card.md`).
11. **Die Ladestandort-Bewertung ist ordinal.** Netzkapazität, Flächen, Parkdauer und Kosten fehlen.
12. **Live-Endpunkte** (DWD, Overpass) sind nur gegen einen lokalen Mock-Server getestet. Die
    Overpass-Abfrage auf das Stadtgebiet (Gemeindeschlüssel 09161000) wurde nicht gegen den
    Produktivserver ausgeführt.

## Technik

13. Einzelrechner, Batch. Keine Orchestrierung, keine inkrementellen Loads.
14. Java- und Python-Datenqualitätsprüfung duplizieren die Regeln; ein Test prüft nur gleiche Namen.
