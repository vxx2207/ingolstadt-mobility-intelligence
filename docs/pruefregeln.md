# Prüfregeln des Data Quality Centers

Automatisch erzeugt aus `src/ingomob/dq/catalog.py` (Katalog 1.3.0, Engine 1.0.0).
Ergebnisse aus dem Prüflauf 20261211T035321 (Datenversion c16e0e1ced92839c, Dauer 3.97 s, DuckDB 3GB / 2 Threads).

Arten: **Datenfehler** (verletzt GTFS oder interne Konsistenz), **statistische Auffälligkeit** (plausibel, aber ungewöhnlich), **fachlicher Prüfhinweis** (meist durch das Datenmodell erklärbar), **Versorgungsdefizit** (Angebot, kein Datenfehler). Nicht ausführbare Regeln gelten nie als bestanden. Es gibt bewusst keinen aggregierten Qualitätsscore.

| Regel | Titel | Kategorie | Art | Schwere | Ergebnis | Befunde | geprüft |
|---|---|---|---|---|---|---:|---:|
| DQ-S01 | Doppelte Identifikatoren | Stammdaten | Datenfehler | kritisch | ohne Befund | 0 | 28262 |
| DQ-S02 | Fehlende Fremdschlüssel | Stammdaten | Datenfehler | kritisch | ohne Befund | 0 | 370227 |
| DQ-S03 | Haltestellen außerhalb des Auszugs | Stammdaten | Fachlicher Prüfhinweis | Hinweis | mit Befund | 850 | 4349 |
| DQ-S04 | Verwaiste Datensätze | Stammdaten | Fachlicher Prüfhinweis | Warnung | mit Befund | 1 | 4242 |
| DQ-S05 | Fehlende Haltestellennamen | Stammdaten | Datenfehler | kritisch | ohne Befund | 0 | 3511 |
| DQ-S06 | Ungültige Koordinaten | Stammdaten | Datenfehler | kritisch | ohne Befund | 0 | 3511 |
| DQ-S07 | Inkonsistente DHID-Kennungen | Stammdaten | Fachlicher Prüfhinweis | Warnung | mit Befund | 26 | 5146 |
| DQ-S08 | Potenziell doppelte Haltestellen | Stammdaten | Fachlicher Prüfhinweis | Hinweis | mit Befund | 12 | 1635 |
| DQ-F01 | Unplausible Fahrzeiten | Fahrplandaten | Datenfehler | kritisch | ohne Befund | 0 | 335959 |
| DQ-F02 | Fehlerhafte Haltestellenreihenfolge | Fahrplandaten | Datenfehler | kritisch | ohne Befund | 0 | 17021 |
| DQ-F03 | Inkonsistente Betriebskalender | Fahrplandaten | Datenfehler | Warnung | ohne Befund | 0 | 528 |
| DQ-F04 | Fehlende Pflichtfelder | Fahrplandaten | Datenfehler | kritisch | ohne Befund | 0 | 723242 |
| DQ-F05 | Ungewöhnliche Taktlücken | Fahrplandaten | Statistische Auffälligkeit | Warnung | mit Befund | 49 | 192 |
| DQ-F06 | Auffällige Betriebszeiten | Fahrplandaten | Statistische Auffälligkeit | Hinweis | ohne Befund | 0 | 17021 |
| DQ-F07 | Unplausible Geschwindigkeiten zwischen Haltestellen | Fahrplandaten | Statistische Auffälligkeit | Warnung | mit Befund | 177 | 335959 |
| DQ-F08 | Widersprüchliche Linien- und Richtungsangaben | Fahrplandaten | Fachlicher Prüfhinweis | Warnung | mit Befund | 15 | 17021 |
| DQ-F09 | Ungültige oder fragliche Verkehrsmittel | Fahrplandaten | Datenfehler | Warnung | ohne Befund | 0 | 214 |
| DQ-F10 | Doppelte Fahrten | Fahrplandaten | Statistische Auffälligkeit | Warnung | ohne Befund | 0 | 17021 |
| DQ-F11 | Verdacht auf Lücken in der Fahrplanlieferung | Fahrplandaten | Statistische Auffälligkeit | kritisch | mit Befund | 24 | 131 |
| DQ-F12 | Fahrten ohne Einstiegsmöglichkeit | Fahrplandaten | Fachlicher Prüfhinweis | Hinweis | ohne Befund | 0 | 17021 |
| DQ-P01 | Datenaktualität | Datenpipeline | Statistische Auffälligkeit | Warnung | ohne Befund | 0 | 2 |
| DQ-P02 | Vollständigkeit des Auszugs | Datenpipeline | Fachlicher Prüfhinweis | Hinweis | mit Befund | 5 | 25 |
| DQ-P03 | Schemaänderungen | Datenpipeline | Datenfehler | Warnung | ohne Befund | 0 | 8 |
| DQ-P04 | Verarbeitungsschritte | Datenpipeline | Datenfehler | kritisch | ohne Befund | 0 | 6 |
| DQ-P05 | Datenherkunft | Datenpipeline | Datenfehler | kritisch | ohne Befund | 0 | 5 |
| DQ-P06 | Reproduzierbarkeit | Datenpipeline | Datenfehler | kritisch | ohne Befund | 0 | 6 |
| DQ-P07 | Prüfsummen und Datenversion | Datenpipeline | Fachlicher Prüfhinweis | Hinweis | ohne Befund | 0 | 8 |
| DQ-V01 | Haltestellen ohne Abfahrt am Werktag-Stichtag | Versorgung (keine Datenfehler) | Fachlicher Prüfhinweis | Hinweis | mit Befund | 17 | 1635 |
| DQ-V02 | Haltestellen unter dem Bedienungsgrenzwert | Versorgung (keine Datenfehler) | Versorgungsdefizit | Hinweis | mit Befund | 312 | 1635 |
| DQ-R01 | Aktualität des GTFS-Realtime-Feeds | Echtzeit (Aggregate aus dashboard/rt) | Statistische Auffälligkeit | Warnung | ohne Befund | 0 | 1 |
| DQ-R02 | Matching-Qualität Soll/Echtzeit | Echtzeit (Aggregate aus dashboard/rt) | Statistische Auffälligkeit | Warnung | ohne Befund | 0 | 1 |
| DQ-R03 | Fehlende Echtzeitabdeckung | Echtzeit (Aggregate aus dashboard/rt) | Statistische Auffälligkeit | Warnung | mit Befund | 1 | 2 |
| DQ-R04 | Inkonsistente Prognosen | Echtzeit (Aggregate aus dashboard/rt) | Statistische Auffälligkeit | Warnung | nicht ausführbar | 0 | – |
| DQ-R05 | Gemeldete Fahrtentfälle | Echtzeit (Aggregate aus dashboard/rt) | Fachlicher Prüfhinweis | Hinweis | ohne Befund | 0 | 583 |
| DQ-R06 | Feed-Ausfälle | Echtzeit (Aggregate aus dashboard/rt) | Datenfehler | kritisch | ohne Befund | 0 | 1 |
| DQ-R07 | Abrufunterbrechungen | Echtzeit (Aggregate aus dashboard/rt) | Statistische Auffälligkeit | Warnung | nicht ausführbar | 0 | – |
| DQ-C01 | Mutmaßliche Lieferlücken zwischen Fahrplanständen | Fahrplanänderungen (dashboard/tt) | Statistische Auffälligkeit | Warnung | mit Befund | 9 | 28 |
| DQ-C02 | Revisionen für identische Betriebstage | Fahrplanänderungen (dashboard/tt) | Fachlicher Prüfhinweis | Hinweis | mit Befund | 9 | 14 |
| DQ-C03 | Unsichere Zuordnung von Linien und Haltestellen | Fahrplanänderungen (dashboard/tt) | Fachlicher Prüfhinweis | Hinweis | mit Befund | 5 | 5552 |
| DQ-C04 | Kalender gegen Archivkontrolle | Fahrplanänderungen (dashboard/tt) | Datenfehler | kritisch | ohne Befund | 0 | 56 |
| DQ-A01 | Vollständige Bevölkerungsbasis der Erreichbarkeit | Erreichbarkeit (dashboard/acc) | Datenfehler | kritisch | ohne Befund | 0 | 3 |
| DQ-A02 | Ungeklärte Erreichbarkeit | Erreichbarkeit (dashboard/acc) | Statistische Auffälligkeit | Warnung | mit Befund | 119 | 204 |
| DQ-A03 | Nicht angeschlossene Haltestellen | Erreichbarkeit (dashboard/acc) | Fachlicher Prüfhinweis | Hinweis | mit Befund | 69 | 177 |
| DQ-A04 | Räumliche Barrieren und Umwege | Erreichbarkeit (dashboard/acc) | Fachlicher Prüfhinweis | Hinweis | mit Befund | 13 | 1675 |

## Stammdaten

### DQ-S01 Doppelte Identifikatoren

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Primärschlüssel müssen innerhalb ihrer Datei eindeutig sein: agency_id, stop_id, route_id, trip_id, service_id (calendar) und (service_id, date) in calendar_dates.
- **Berechnung:** Gruppierung je Datei nach dem Schlüssel; Treffer bei mehr als einem Datensatz je Schlüssel.
- **Schwellenwert:** > 1 Datensatz je Schlüssel
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (https://gtfs.org/documentation/schedule/reference/ · MobilityData: duplicate_key)
- **Empfohlene Korrektur:** Doppelte Datensätze beim Datenlieferanten melden; bis zur Korrektur bleibt unklar, welcher Datensatz gilt.
- **Methodische Einschränkungen:** Geprüft wird der regionale Auszug, nicht der bundesweite Feed.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 28262 geprüften Datensätzen

### DQ-S02 Fehlende Fremdschlüssel

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Verweise zwischen den Dateien müssen auflösbar sein: trips → routes, trips → Betriebskalender, routes → agency, stop_times → trips, stops.parent_station → stops.
- **Berechnung:** Anti-Join je Verweis; jeder nicht auflösbare Wert ist ein Treffer.
- **Schwellenwert:** jeder nicht auflösbare Verweis
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: foreign_key_violation)
- **Empfohlene Korrektur:** Fehlende Datensätze ergänzen oder Verweis korrigieren lassen.
- **Methodische Einschränkungen:** Verweise von stop_times auf Haltestellen außerhalb des VGI-Gebiets prüft DQ-S03 getrennt, weil der Auszug sie bewusst nicht enthält.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 370227 geprüften Datensätzen

### DQ-S03 Haltestellen außerhalb des Auszugs

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Fahrten, die das VGI-Gebiet verlassen, enthalten Halte, deren Stammdaten der regionale Auszug bewusst nicht übernimmt.
- **Berechnung:** stop_times.stop_id ohne Eintrag in stops.txt des Auszugs, je Haltestelle gezählt.
- **Schwellenwert:** keine Schwelle (Kontext)
- **Datenquelle:** GTFS-Auszug VGI (DELFI)
- **Empfohlene Korrektur:** Keine Korrektur nötig. Für Kilometer und Fahrzeiten außerhalb des Gebiets den bundesweiten Feed verwenden.
- **Methodische Einschränkungen:** Kein Datenfehler des Lieferanten, sondern eine Folge des Zuschnitts.
- **Ergebnis 20261211T035321:** mit Befund, 850 Befunde bei 4349 geprüften Datensätzen

### DQ-S04 Verwaiste Datensätze

- **Art / Schwere:** Fachlicher Prüfhinweis, Warnung
- **Beschreibung:** Datensätze, auf die nichts verweist: Haltepositionen ohne Halt in stop_times, Linien ohne Fahrten, Betriebskalender ohne Fahrten.
- **Berechnung:** Anti-Join von stops (location_type 0), routes und calendar gegen die verweisenden Dateien.
- **Schwellenwert:** jeder unbenutzte Datensatz
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: unused_station, unusable_trip)
- **Empfohlene Korrektur:** Prüfen, ob die Datensätze veraltet sind oder Fahrten fehlen.
- **Methodische Einschränkungen:** Im Auszug sind nur Fahrten mit Halt im VGI-Gebiet enthalten; ein im Auszug unbenutzter Halt kann bundesweit genutzt sein.
- **Ergebnis 20261211T035321:** mit Befund, 1 Befunde bei 4242 geprüften Datensätzen

### DQ-S05 Fehlende Haltestellennamen

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Haltepositionen, Stationen und Eingänge brauchen einen Namen (GTFS: stop_name für location_type 0–2 Pflicht).
- **Berechnung:** stop_name leer oder nur Leerzeichen.
- **Schwellenwert:** jeder fehlende Name
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (GTFS stops.txt: stop_name conditionally required)
- **Empfohlene Korrektur:** Namen im Haltestellenverzeichnis (zHV) ergänzen lassen.
- **Methodische Einschränkungen:** Prüft nur das Vorhandensein, nicht die Schreibweise.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 3511 geprüften Datensätzen

### DQ-S06 Ungültige Koordinaten

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Koordinaten müssen vorhanden, numerisch und plausibel sein.
- **Berechnung:** stop_lat/stop_lon fehlend, nicht numerisch, (0, 0) oder außerhalb Deutschlands (47–56° N, 5–16° O).
- **Schwellenwert:** jede ungültige Koordinate
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: point_near_origin, point_near_pole)
- **Empfohlene Korrektur:** Koordinate im Haltestellenverzeichnis korrigieren lassen.
- **Methodische Einschränkungen:** Erkennt grobe Fehler; eine um wenige hundert Meter falsche Lage fällt nicht auf (dafür DQ-S07).
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 3511 geprüften Datensätzen

### DQ-S07 Inkonsistente DHID-Kennungen

- **Art / Schwere:** Fachlicher Prüfhinweis, Warnung
- **Beschreibung:** Die bundesweite Haltestellen-ID (DHID, de:Kreis:Halt:Bereich:Position) muss zum Aufbau, zur übergeordneten Station und zur Lage passen.
- **Berechnung:** Format-Prüfung per Muster (der im Feed häufige Zusatz „_G“ wird gezählt, aber nicht gemeldet); Präfix der Halteposition gegen parent_station; Kreisschlüssel der DHID gegen den Kreis der Gemeinde, in der die Koordinate liegt (Punkt-in-Polygon, VG250).
- **Schwellenwert:** jede Abweichung
- **Datenquelle:** GTFS-Auszug VGI (DELFI); VG250
- **Empfohlene Korrektur:** Bei Formatabweichungen Schreibweise klären; bei Kreisabweichungen Koordinate oder DHID prüfen lassen.
- **Methodische Einschränkungen:** Die Bedeutung des Zusatzes „_G“ ist im Feed nicht dokumentiert. Haltestellen nahe der Kreisgrenze können korrekt im Nachbarkreis liegen.
- **Ergebnis 20261211T035321:** mit Befund, 26 Befunde bei 5146 geprüften Datensätzen

### DQ-S08 Potenziell doppelte Haltestellen

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Zwei getrennt geführte Haltestellen (verschiedene DHID-Halte) liegen sehr nah beieinander oder tragen bei geringem Abstand denselben Namen.
- **Berechnung:** Paare von Haltestellen mit Abstand ≤ 25 m, oder gleichem normalisiertem Namen und Abstand ≤ 150 m (Luftlinie, UTM 32N).
- **Schwellenwert:** ≤ 25 m, bzw. gleicher Name ≤ 150 m
- **Datenquelle:** DuckDB-Warehouse (Ingobility)
- **Empfohlene Korrektur:** Prüfen, ob die Haltestellen zusammengehören; doppelte Halte verfälschen Haltestellenzahlen und Einzugsbereiche nicht, aber Angebotszahlen je Halt.
- **Methodische Einschränkungen:** Gegenüberliegende Steige sind oft eigene Halteplätze, aber derselbe Halt; Treffer sind Hinweise, keine Fehler.
- **Ergebnis 20261211T035321:** mit Befund, 12 Befunde bei 1635 geprüften Datensätzen

## Fahrplandaten

### DQ-F01 Unplausible Fahrzeiten

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Zeiten einer Fahrt müssen lesbar sein und dürfen nicht rückwärts laufen.
- **Berechnung:** Zeit nicht im Format H:MM:SS; Abfahrt vor Ankunft am selben Halt; Ankunft vor der Abfahrt am vorherigen Halt; Zeit ab 48:00.
- **Schwellenwert:** jede Verletzung
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: stop_time_with_arrival_before_previous_departure_time)
- **Empfohlene Korrektur:** Fahrt beim Datenlieferanten prüfen lassen.
- **Methodische Einschränkungen:** Zeiten über 24:00 sind in GTFS erlaubt (Betriebstag). Halte außerhalb des Gebiets werden mitgeprüft.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 335959 geprüften Datensätzen

### DQ-F02 Fehlerhafte Haltestellenreihenfolge

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Jede Fahrt braucht mindestens zwei Halte mit eindeutiger, aufsteigender stop_sequence.
- **Berechnung:** Doppelte stop_sequence je Fahrt; Fahrten mit weniger als zwei Halten.
- **Schwellenwert:** jede Verletzung
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: duplicate_key, unusable_trip)
- **Empfohlene Korrektur:** Fahrt korrigieren lassen.
- **Methodische Einschränkungen:** Lücken in der Nummerierung sind in GTFS erlaubt und werden nicht gemeldet.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 17021 geprüften Datensätzen

### DQ-F03 Inkonsistente Betriebskalender

- **Art / Schwere:** Datenfehler, Warnung
- **Beschreibung:** Betriebskalender müssen widerspruchsfrei sein und im Gültigkeitszeitraum des Feeds mindestens einen Verkehrstag haben.
- **Berechnung:** start_date nach end_date; exception_type nicht 1 oder 2; ungültiges Datum; Kalender ohne einen einzigen Verkehrstag innerhalb von feed_start_date bis feed_end_date.
- **Schwellenwert:** jede Verletzung
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: start_and_end_range_out_of_order)
- **Empfohlene Korrektur:** Kalender beim Lieferanten prüfen lassen.
- **Methodische Einschränkungen:** Ein Kalender ohne Verkehrstag kann gewollt sein (z. B. vorbereitete Sonderfahrten).
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 528 geprüften Datensätzen

### DQ-F04 Fehlende Pflichtfelder

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Pflichtfelder der GTFS-Spezifikation müssen befüllt sein.
- **Berechnung:** agency_name, agency_url, agency_timezone; route_type; route_short_name oder route_long_name; trip_id, route_id, service_id; stop_sequence; Ankunfts- und Abfahrtszeit an erstem und letztem Halt; feed_publisher_name, feed_lang.
- **Schwellenwert:** jedes leere Pflichtfeld
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: missing_required_field)
- **Empfohlene Korrektur:** Felder beim Lieferanten ergänzen lassen.
- **Methodische Einschränkungen:** Bedingte Pflichtfelder, die von anderen Dateien abhängen (z. B. shapes), werden nicht geprüft.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 723242 geprüften Datensätzen

### DQ-F05 Ungewöhnliche Taktlücken

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Linienrichtungen, deren größte Lücke zwischen 6 und 21 Uhr am Werktag weit über dem üblichen Abstand liegt.
- **Berechnung:** mart_t_route_dir (Werktag, ohne Rufbus, mindestens 6 Abfahrten 6–21 Uhr): größte Lücke > 60 min und > 3 × Median-Abstand, an der Referenzhaltestelle.
- **Schwellenwert:** > 60 min und > 3 × Median
- **Datenquelle:** DuckDB-Warehouse (Ingobility)
- **Empfohlene Korrektur:** Fahrplan auf fehlende Fahrten prüfen; oft gewollt (Schulverkehr, Mittagspause).
- **Methodische Einschränkungen:** Statistische Auffälligkeit, kein Fehler. Gemessen an einem Stichtag.
- **Ergebnis 20261211T035321:** mit Befund, 49 Befunde bei 192 geprüften Datensätzen

### DQ-F06 Auffällige Betriebszeiten

- **Art / Schwere:** Statistische Auffälligkeit, Hinweis
- **Beschreibung:** Fahrten mit ungewöhnlich langer Dauer oder sehr später Lage im Betriebstag.
- **Berechnung:** Regionale Bus- und Straßenbahnfahrten mit mehr als 4 h Fahrzeit oder mit Zeiten ab 30:00 (6 Uhr des Folgetags). Fernzüge und Fernbusse sind ausgenommen, bei ihnen ist beides üblich.
- **Schwellenwert:** > 4 h bzw. ≥ 30:00 (Bus, Straßenbahn)
- **Datenquelle:** GTFS-Auszug VGI (DELFI)
- **Empfohlene Korrektur:** Fahrt prüfen: Zusammenlegung mehrerer Umläufe oder Fehler in der Zeitangabe?
- **Methodische Einschränkungen:** Lange Überlandlinien können korrekt sein.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 17021 geprüften Datensätzen

### DQ-F07 Unplausible Geschwindigkeiten zwischen Haltestellen

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Die rechnerische Geschwindigkeit zwischen zwei aufeinanderfolgenden Halten einer Fahrt ist für das Verkehrsmittel unrealistisch.
- **Berechnung:** Luftlinie zwischen den Halten geteilt durch die Fahrzeit (mindestens 1 min, weil Zeiten minutengenau sind). Je Linie und Abschnitt zusammengefasst.
- **Schwellenwert:** Bus > 120 km/h, Straßenbahn > 100 km/h, Bahn > 250 km/h
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: fast_travel_between_consecutive_stops)
- **Empfohlene Korrektur:** Koordinaten der beiden Halte und die Zeiten prüfen; oft liegt ein Halt falsch.
- **Methodische Einschränkungen:** Nur Abschnitte, deren beide Halte im Gebiet liegen. Luftlinie unterschätzt die Strecke, die Geschwindigkeit ist also eher zu niedrig.
- **Ergebnis 20261211T035321:** mit Befund, 177 Befunde bei 335959 geprüften Datensätzen

### DQ-F08 Widersprüchliche Linien- und Richtungsangaben

- **Art / Schwere:** Fachlicher Prüfhinweis, Warnung
- **Beschreibung:** Gleiche Haltestellenfolge einer Linie mit unterschiedlicher direction_id, oder dieselbe Liniennummer eines Unternehmens mit verschiedenen Verkehrsmitteln.
- **Berechnung:** Gruppierung der Fahrten nach Linie und vollständiger Haltestellenfolge; Gruppierung der Linien nach Unternehmen und route_short_name.
- **Schwellenwert:** jede Abweichung
- **Datenquelle:** GTFS-Auszug VGI (DELFI)
- **Empfohlene Korrektur:** Richtungs- bzw. Linienkennzeichnung beim Lieferanten klären.
- **Methodische Einschränkungen:** Ingobility bildet Richtungen zusätzlich aus dem Fahrtziel; Abweichungen verfälschen den Takt einer Richtung.
- **Ergebnis 20261211T035321:** mit Befund, 15 Befunde bei 17021 geprüften Datensätzen

### DQ-F09 Ungültige oder fragliche Verkehrsmittel

- **Art / Schwere:** Datenfehler, Warnung
- **Beschreibung:** route_type muss ein gültiger GTFS-Wert sein (Basis- oder erweiterte Typen). Zusätzlich: Bahn-Typ bei einem Busunternehmen.
- **Berechnung:** Abgleich mit der Liste gültiger Typen; Bahn-Typen (100–117) bei Unternehmen mit „Bus“ im Namen.
- **Schwellenwert:** ungültiger Wert bzw. Widerspruch
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: invalid_route_type)
- **Empfohlene Korrektur:** Verkehrsmittel beim Lieferanten korrigieren lassen.
- **Methodische Einschränkungen:** Der Widerspruch zum Unternehmensnamen ist eine Heuristik.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 214 geprüften Datensätzen

### DQ-F10 Doppelte Fahrten

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Fahrten derselben Linie und Richtung mit identischem Kalender, identischer Haltestellenfolge und identischen Zeiten.
- **Berechnung:** Gruppierung nach Linie, direction_id, service_id und der vollständigen Folge (Halt, Ankunft, Abfahrt).
- **Schwellenwert:** > 1 Fahrt je Gruppe
- **Datenquelle:** GTFS-Auszug VGI (DELFI) (MobilityData: duplicate trips (validator: overlapping frequency / block))
- **Empfohlene Korrektur:** Doppelte Fahrt entfernen lassen; Ingobility zählt Abfahrten je Halt nur einmal.
- **Methodische Einschränkungen:** Verschiedene Kalender mit überlappenden Tagen werden nicht erkannt.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 17021 geprüften Datensätzen

### DQ-F11 Verdacht auf Lücken in der Fahrplanlieferung

- **Art / Schwere:** Statistische Auffälligkeit, kritisch
- **Beschreibung:** Verkehrstage im Gültigkeitszeitraum, an denen deutlich weniger Fahrten hinterlegt sind als an vergleichbaren Tagen – insgesamt und je Verkehrsunternehmen. Treffer sind Verdachtsfälle auf unvollständige Lieferungen, keine bestätigten Betriebsausfälle.
- **Berechnung:** (a) Alle Fahrten je Datum gegen den Median aller Daten mit gleichem Wochentag. (b) Je Unternehmen: Fahrten je Datum gegen das 90-%-Quantil des Unternehmens am gleichen Wochentag (das Quantil bleibt auch bei Lücken über mehr als die Hälfte des Zeitraums aussagekräftig, der Median nicht). Auffällige Tage eines Unternehmens werden zu Zeiträumen zusammengefasst, wenn höchstens ein unauffälliger Tag dazwischen liegt; gemeldet ab 3 auffälligen Verkehrstagen. Ausgewiesen werden auffällige Tage und Kalenderspanne getrennt sowie die niedrigste und höchste Fahrtenzahl der auffälligen Tage.
- **Schwellenwert:** (a) < 60 % des Medians gleicher Wochentage; (b) < 60 % des 90-%-Quantils gleicher Wochentage, nur Wochentage mit 90-%-Quantil ≥ 20 Fahrten, Zeitraum ab 3 auffälligen Verkehrstagen
- **Datenquelle:** DuckDB-Warehouse (Ingobility)
- **Empfohlene Korrektur:** Lieferstand beim Datenlieferanten klären; Stichtage nur aus vollständigen Tagen wählen (so in Ingobility umgesetzt).
- **Methodische Einschränkungen:** Feiertage, Schulferien und Fahrplanwechsel können dieselbe Wirkung haben und sind als Erklärung zu prüfen. Ob tatsächlich Fahrten entfallen, lässt sich aus dem Soll-Fahrplan nicht ableiten.
- **Ergebnis 20261211T035321:** mit Befund, 24 Befunde bei 131 geprüften Datensätzen

### DQ-F12 Fahrten ohne Einstiegsmöglichkeit

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Fahrten, an deren Halten nirgends eingestiegen werden kann (pickup_type = 1 an allen Halten außer dem letzten).
- **Berechnung:** Je Fahrt: alle Halte bis auf den letzten mit pickup_type = 1.
- **Schwellenwert:** jede solche Fahrt
- **Datenquelle:** GTFS-Auszug VGI (DELFI)
- **Empfohlene Korrektur:** Prüfen, ob es Betriebs- oder Leerfahrten sind; im Fahrgastfahrplan sind sie entbehrlich.
- **Methodische Einschränkungen:** Ingobility zählt Halte ohne Einstieg nicht als Abfahrten.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 17021 geprüften Datensätzen

## Datenpipeline

### DQ-P01 Datenaktualität

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Alter des verwendeten Fahrplanexports und verbleibende Gültigkeit des Feeds am Prüftag.
- **Berechnung:** Exportdatum (feed_version) bis Prüftag; Prüftag bis feed_end_date.
- **Schwellenwert:** Export älter als 14 Tage; Restgültigkeit unter 30 Tagen
- **Datenquelle:** feed_info.txt
- **Empfohlene Korrektur:** Neuen DELFI-Export laden und die Pipeline neu ausführen.
- **Methodische Einschränkungen:** Hängt vom Prüftag ab; ein später erneuter Prüflauf kann ohne Datenänderung anders ausfallen.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 2 geprüften Datensätzen

### DQ-P02 Vollständigkeit des Auszugs

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Datensatzzahlen von Auszug, Manifest und Warehouse stimmen überein; Dateien des Originalarchivs, die der Auszug nicht übernimmt, werden ausgewiesen.
- **Berechnung:** Zeilenzahlen je Datei gegen region_manifest.json und die Warehouse-Tabellen; Dateiliste des Originalarchivs (ohne Entpacken) gegen den Auszug.
- **Schwellenwert:** jede Abweichung bzw. nicht übernommene Datei
- **Datenquelle:** GTFS-Auszug VGI (DELFI); Originalarchiv; DuckDB-Warehouse (Ingobility)
- **Empfohlene Korrektur:** Abweichungen klären; nicht übernommene Dateien bei Bedarf in den Auszug aufnehmen (z. B. shapes.txt für echte Linienlängen).
- **Methodische Einschränkungen:** Das Originalarchiv muss lokal vorliegen, sonst entfällt der Dateiabgleich.
- **Ergebnis 20261211T035321:** mit Befund, 5 Befunde bei 25 geprüften Datensätzen

### DQ-P03 Schemaänderungen

- **Art / Schwere:** Datenfehler, Warnung
- **Beschreibung:** Spalten der GTFS-Dateien gegen die Pflichtspalten der Spezifikation und gegen das Schema des letzten Prüflaufs.
- **Berechnung:** Kopfzeile je Datei; fehlende Pflichtspalten; hinzugekommene oder entfallene Spalten gegenüber dem vorherigen Lauf.
- **Schwellenwert:** jede fehlende Pflichtspalte oder Änderung
- **Datenquelle:** GTFS-Auszug VGI (DELFI)
- **Empfohlene Korrektur:** Pipeline auf die neue Struktur prüfen, bevor Ergebnisse veröffentlicht werden.
- **Methodische Einschränkungen:** Beim ersten Lauf wird das Schema nur als Ausgangsstand erfasst.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 8 geprüften Datensätzen

### DQ-P04 Verarbeitungsschritte

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Jeder Schritt der Pipeline hat ein Ergebnis hinterlassen: Auszug, Warehouse, Bevölkerungsmodell, Export, Simulator-Paket.
- **Berechnung:** Vorhandensein und Inhalt der Artefakte (Manifest, Tabellen mit Zeilen, Gitterdatei, oepnv.json, Simulator-Paket) mit Zeitstempel.
- **Schwellenwert:** jeder fehlende oder leere Schritt
- **Datenquelle:** Pipeline-Artefakte
- **Empfohlene Korrektur:** Fehlenden Schritt erneut ausführen (siehe Datenpipeline).
- **Methodische Einschränkungen:** Prüft Ergebnisse, nicht die Protokolle der Läufe.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 6 geprüften Datensätzen

### DQ-P05 Datenherkunft

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Herkunft der Daten ist dokumentiert: Quellarchiv, Herausgeber und Version des Feeds, Lizenzangaben im Export.
- **Berechnung:** Pflichtangaben in Manifest, feed_info.txt und den Quellenangaben des Exports.
- **Schwellenwert:** jede fehlende Angabe
- **Datenquelle:** region_manifest.json; feed_info.txt; oepnv.json
- **Empfohlene Korrektur:** Herkunftsangaben ergänzen; ohne sie ist die Weitergabe nach CC BY bzw. dl-de/by nicht zulässig.
- **Methodische Einschränkungen:** Prüft Vorhandensein, nicht die inhaltliche Richtigkeit der Angaben.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 5 geprüften Datensätzen

### DQ-P06 Reproduzierbarkeit

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Die veröffentlichten Kennzahlen lassen sich aus dem Warehouse exakt neu berechnen; das Simulator-Paket passt zu seiner Prüfsumme.
- **Berechnung:** Abfahrten je Verkehrstag, Haltestellen, Linien und Einwohner aus den Tabellen gegen oepnv.json; data_hash des Simulator-Pakets neu berechnet.
- **Schwellenwert:** jede Abweichung
- **Datenquelle:** DuckDB-Warehouse (Ingobility); oepnv.json; Simulator-Paket
- **Empfohlene Korrektur:** Export neu erzeugen; bei bleibender Abweichung die Berechnung prüfen.
- **Methodische Einschränkungen:** Prüft die wichtigsten Kennzahlen, nicht jede Zahl der Anwendung.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 6 geprüften Datensätzen

### DQ-P07 Prüfsummen und Datenversion

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** SHA-256 je Rohdatei bilden die Datenversion; Änderungen gegenüber dem letzten Prüflauf werden ausgewiesen.
- **Berechnung:** SHA-256 der Dateien des Auszugs; Vergleich mit dem vorherigen Lauf.
- **Schwellenwert:** jede geänderte Datei
- **Datenquelle:** GTFS-Auszug VGI (DELFI)
- **Empfohlene Korrektur:** Bei unerwarteter Änderung die Herkunft klären.
- **Methodische Einschränkungen:** Beim ersten Lauf wird nur der Ausgangsstand erfasst.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 8 geprüften Datensätzen

## Versorgung (keine Datenfehler)

### DQ-V01 Haltestellen ohne Abfahrt am Werktag-Stichtag

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Haltestellen im Datenbestand, an denen am Werktag-Stichtag keine reguläre Abfahrt stattfindet.
- **Berechnung:** mart_t_halt: keine reguläre Werktagsabfahrt (Rufbus-Abfahrten separat ausgewiesen).
- **Schwellenwert:** keine Abfahrt am Stichtag
- **Datenquelle:** DuckDB-Warehouse (Ingobility)
- **Empfohlene Korrektur:** Prüfen, ob die Haltestelle nur an anderen Tagen, nur als Ausstieg oder nur im Bedarfsverkehr bedient wird.
- **Methodische Einschränkungen:** Kann ein Datenproblem oder ein echtes Angebot sein; deshalb Prüfhinweis.
- **Ergebnis 20261211T035321:** mit Befund, 17 Befunde bei 1635 geprüften Datensätzen

### DQ-V02 Haltestellen unter dem Bedienungsgrenzwert

- **Art / Schwere:** Versorgungsdefizit, Hinweis
- **Beschreibung:** Versorgungsdefizit des geplanten Angebots: Haltestellen unter dem Werktags-Grenzwert der Projektmethodik. Kein Datenfehler.
- **Berechnung:** Einstufung aus 2.1: Stadt Kursintervall > 40 min (6–21 Uhr), Umland < 6 Abfahrten je Werktag.
- **Schwellenwert:** Grenzwert der Projektmethodik
- **Datenquelle:** DuckDB-Warehouse (Ingobility)
- **Empfohlene Korrektur:** Verkehrsplanerisch prüfen (siehe Versorgungslücken und Szenario-Simulator).
- **Methodische Einschränkungen:** Vereinfachte Projektregel, keine Prüfung amtlicher Fahrtenpaare.
- **Ergebnis 20261211T035321:** mit Befund, 312 Befunde bei 1635 geprüften Datensätzen

## Echtzeit (Aggregate aus dashboard/rt)

### DQ-R01 Aktualität des GTFS-Realtime-Feeds

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Alter des Feed-Zeitstempels beim Abruf und Alter des letzten erfolgreichen Abrufs.
- **Berechnung:** (a) Je Live-Abruf: Abrufzeit minus FeedHeader.timestamp; (b) Prüfzeitpunkt minus letzter erfolgreicher Abruf.
- **Schwellenwert:** (a) > max_age_seconds des Collectors (90 s); (b) > 24 h
- **Datenquelle:** GTFS-Realtime-Aggregate (dashboard/rt, Ingobility 2.3) (GTFS-Realtime: FeedHeader.timestamp)
- **Empfohlene Korrektur:** Bei (a) Quelle und Abrufzeitpunkt prüfen; bei (b) bei Bedarf einen neuen Abruf starten (ingomob rt-collect).
- **Methodische Einschränkungen:** Erfassung auf Anforderung (kein Dauerbetrieb); Ergebnisse gelten nur für die erfassten Live-Abrufe, Wiedergaben gespeicherter Feeds zählen nicht. Ohne Prüfgrundlage ist eine Regel nicht ausführbar. Zeitwerte sind Prognosen, keine bestätigten Ist-Zeiten. Fehlende Meldungen sind keine Fahrtausfälle.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 1 geprüften Datensätzen

### DQ-R02 Matching-Qualität Soll/Echtzeit

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Anteil der Echtzeitmeldungen mit VGI-Bezug, die eindeutig einer Soll-Fahrt desselben Betriebstags zugeordnet werden.
- **Berechnung:** Je Abruf: eindeutig zugeordnete Fahrten geteilt durch Meldungen mit VGI-Hinweis über Fahrt, Route oder Halt.
- **Schwellenwert:** < 95 % (eigene Festlegung)
- **Datenquelle:** GTFS-Realtime-Aggregate (dashboard/rt, Ingobility 2.3) (Collector: regional_exact / regional_candidates)
- **Empfohlene Korrektur:** Sollstand prüfen (Version, Gültigkeit) und offene Zuordnungen auswerten.
- **Methodische Einschränkungen:** Erfassung auf Anforderung (kein Dauerbetrieb); Ergebnisse gelten nur für die erfassten Live-Abrufe, Wiedergaben gespeicherter Feeds zählen nicht. Ohne Prüfgrundlage ist eine Regel nicht ausführbar. Zeitwerte sind Prognosen, keine bestätigten Ist-Zeiten. Fehlende Meldungen sind keine Fahrtausfälle.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 1 geprüften Datensätzen

### DQ-R03 Fehlende Echtzeitabdeckung

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Soll-Fahrten, die zum Abrufzeitpunkt im VGI-Gebiet unterwegs sind, ohne Echtzeitmeldung. Fehlende Meldungen sind keine Fahrtausfälle.
- **Berechnung:** Je Abruf und Verkehrsmittel: Fahrten mit Meldung geteilt durch laufende Soll-Fahrten (regionales Zeitfenster enthält den Feed-Zeitstempel).
- **Schwellenwert:** < 80 % (eigene Festlegung)
- **Datenquelle:** GTFS-Realtime-Aggregate (dashboard/rt, Ingobility 2.3)
- **Empfohlene Korrektur:** Abdeckung mit dem Datenlieferanten klären; Linien ohne Meldungen im Echtzeit-Monitor prüfen.
- **Methodische Einschränkungen:** Erfassung auf Anforderung (kein Dauerbetrieb); Ergebnisse gelten nur für die erfassten Live-Abrufe, Wiedergaben gespeicherter Feeds zählen nicht. Ohne Prüfgrundlage ist eine Regel nicht ausführbar. Zeitwerte sind Prognosen, keine bestätigten Ist-Zeiten. Fehlende Meldungen sind keine Fahrtausfälle. Nur Abrufe, deren Fahrplanversion dem archivierten Sollstand entspricht; sonst nicht ausführbar. Fahrten des Vortags nach Mitternacht werden nicht gezählt.
- **Ergebnis 20261211T035321:** mit Befund, 1 Befunde bei 2 geprüften Datensätzen

### DQ-R04 Inkonsistente Prognosen

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Widersprüchliche Prognosen für dasselbe Haltereignis in einem Feed-Stand und große Sprünge zwischen zwei Feed-Ständen. Prognosen sind keine Ist-Zeiten.
- **Berechnung:** (a) Mehrere unterschiedliche Verspätungswerte für Fahrt, Halt-Sequenz und Feed-Stand; (b) Änderung desselben Haltereignisses zwischen zwei aufeinanderfolgenden Feed-Ständen.
- **Schwellenwert:** (a) jeder Widerspruch; (b) ≥ 10 min (eigene Festlegung)
- **Datenquelle:** GTFS-Realtime-Aggregate (dashboard/rt, Ingobility 2.3)
- **Empfohlene Korrektur:** Betroffene Fahrten mit der Quelle abgleichen; widersprüchliche Werte fließen nicht in die Verspätungskennzahlen ein.
- **Methodische Einschränkungen:** Erfassung auf Anforderung (kein Dauerbetrieb); Ergebnisse gelten nur für die erfassten Live-Abrufe, Wiedergaben gespeicherter Feeds zählen nicht. Ohne Prüfgrundlage ist eine Regel nicht ausführbar. Zeitwerte sind Prognosen, keine bestätigten Ist-Zeiten. Fehlende Meldungen sind keine Fahrtausfälle. (b) braucht mindestens zwei vergleichbare Feed-Stände derselben Fahrt und Fahrplanversion; ohne solche Paare und ohne Widerspruch ist die Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** nicht ausführbar, 0 Befunde – Prognosesprünge brauchen mindestens zwei vergleichbare Feed-Stände derselben Fahrt; keine vorhanden. Widersprüche innerhalb eines Feed-Stands: keine.

### DQ-R05 Gemeldete Fahrtentfälle

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Fahrten, die die Quelle ausdrücklich als CANCELED oder DELETED meldet. Fahrten ohne Meldung zählen nicht.
- **Berechnung:** Je Betriebstag und Fahrt: mindestens eine Meldung mit CANCELED oder DELETED.
- **Schwellenwert:** jede gemeldete Fahrt
- **Datenquelle:** GTFS-Realtime-Aggregate (dashboard/rt, Ingobility 2.3) (GTFS-Realtime: TripDescriptor.ScheduleRelationship)
- **Empfohlene Korrektur:** Meldung fachlich prüfen; eine Statusmeldung ist kein bestätigter Betriebsausfall.
- **Methodische Einschränkungen:** Erfassung auf Anforderung (kein Dauerbetrieb); Ergebnisse gelten nur für die erfassten Live-Abrufe, Wiedergaben gespeicherter Feeds zählen nicht. Ohne Prüfgrundlage ist eine Regel nicht ausführbar. Zeitwerte sind Prognosen, keine bestätigten Ist-Zeiten. Fehlende Meldungen sind keine Fahrtausfälle.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 583 geprüften Datensätzen

### DQ-R06 Feed-Ausfälle

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Abrufe ohne gültige, frische Antwort des Feeds.
- **Berechnung:** Je Live-Abruf: Ergebnis ungleich ok, HTTP-Status ungleich 200 oder Feed-Stand nicht frisch.
- **Schwellenwert:** jeder betroffene Abruf
- **Datenquelle:** GTFS-Realtime-Aggregate (dashboard/rt, Ingobility 2.3)
- **Empfohlene Korrektur:** Protokoll des Collectors prüfen; bei wiederholten Fehlern Quelle kontaktieren.
- **Methodische Einschränkungen:** Erfassung auf Anforderung (kein Dauerbetrieb); Ergebnisse gelten nur für die erfassten Live-Abrufe, Wiedergaben gespeicherter Feeds zählen nicht. Ohne Prüfgrundlage ist eine Regel nicht ausführbar. Zeitwerte sind Prognosen, keine bestätigten Ist-Zeiten. Fehlende Meldungen sind keine Fahrtausfälle.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 1 geprüften Datensätzen

### DQ-R07 Abrufunterbrechungen

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Lücken im planmäßigen Abruftakt.
- **Berechnung:** Abstand aufeinanderfolgender Live-Abrufe einer Quelle gegen den konfigurierten Takt.
- **Schwellenwert:** > 2 × Takt; nur bei planmäßiger Erfassung definiert
- **Datenquelle:** GTFS-Realtime-Aggregate (dashboard/rt, Ingobility 2.3)
- **Empfohlene Korrektur:** Bei planmäßiger Erfassung Aufgabenplanung und Rechnerverfügbarkeit prüfen.
- **Methodische Einschränkungen:** Bei Erfassung auf Anforderung gibt es keinen Takt; die Regel ist dann nicht ausführbar und gilt nicht als bestanden.
- **Ergebnis 20261211T035321:** nicht ausführbar, 0 Befunde – Erfassung auf Anforderung: ohne planmäßigen Takt sind Abrufunterbrechungen nicht definiert.

## Fahrplanänderungen (dashboard/tt)

### DQ-C01 Mutmaßliche Lieferlücken zwischen Fahrplanständen

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Abrupte Sprünge der Fahrtenzahl eines Unternehmens zwischen den verglichenen Tagen oder Ausgaben. Verdachtsfall, keine bestätigte Angebotskürzung.
- **Berechnung:** Je Tagespaar und Unternehmen: Fahrten vorher und nachher; Sprung bezogen auf den größeren Bestand.
- **Schwellenwert:** ≥ 20 Fahrten und ≥ 50 % oder (≥ 500 Fahrten, ≥ 15 % und ≥ 100 Fahrten) (Schwellen des Piloten)
- **Datenquelle:** Fahrplanversionsvergleich (dashboard/tt, Ingobility 2.6) (Codex-Pilot 2.5: agency_flags)
- **Empfohlene Korrektur:** Neuere Lieferung für dieselben Betriebstage und den Betreiberfahrplan prüfen; erst danach als Angebotsänderung werten.
- **Methodische Einschränkungen:** Nur archivierte Sollfahrpläne (scheduled_feed_only); keine Aussage über gefahrene Leistung. Ohne zwei vergleichbare Ausgaben oder Tagespaare ist eine Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** mit Befund, 9 Befunde bei 28 geprüften Datensätzen

### DQ-C02 Revisionen für identische Betriebstage

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Unterschiede zwischen zwei Fahrplanausgaben für genau denselben Betriebstag. Das ist eine Änderung der Datenlieferung, keine Angebotsänderung zwischen zwei Tagen.
- **Berechnung:** Je Betriebstag: kalenderaktive regionale Fahrten in der älteren und der neueren Ausgabe.
- **Schwellenwert:** jede Differenz
- **Datenquelle:** Fahrplanversionsvergleich (dashboard/tt, Ingobility 2.6)
- **Empfohlene Korrektur:** Revision mit dem Betreiberfahrplan abgleichen; Nachlieferungen vor dem Fahrplanwechsel einplanen.
- **Methodische Einschränkungen:** Nur archivierte Sollfahrpläne (scheduled_feed_only); keine Aussage über gefahrene Leistung. Ohne zwei vergleichbare Ausgaben oder Tagespaare ist eine Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** mit Befund, 9 Befunde bei 14 geprüften Datensätzen

### DQ-C03 Unsichere Zuordnung von Linien und Haltestellen

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Linien oder Haltestellen, deren Identität zwischen zwei Ausgaben nicht eindeutig zugeordnet werden kann (Umnummerierung, Betreiberwechsel, Teilung).
- **Berechnung:** Konservativer Crosswalk: gleiche ID mit Korridorprüfung oder eindeutiger Kandidat über Anbieter, Liniencode und Haltestellenkorridor (Jaccard ≥ 0,55); Haltestellen über Anker, Name, Kreis und ≤ 75 m.
- **Schwellenwert:** jede mehrdeutige Zuordnung
- **Datenquelle:** Fahrplanversionsvergleich (dashboard/tt, Ingobility 2.6) (Codex-Pilot 2.5: route/stop crosswalk)
- **Empfohlene Korrektur:** Zuordnung fachlich prüfen; bis dahin keine Aussage über neue oder entfallene Linien.
- **Methodische Einschränkungen:** Nur archivierte Sollfahrpläne (scheduled_feed_only); keine Aussage über gefahrene Leistung. Ohne zwei vergleichbare Ausgaben oder Tagespaare ist eine Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** mit Befund, 5 Befunde bei 5552 geprüften Datensätzen

### DQ-C04 Kalender gegen Archivkontrolle

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Die aus den GTFS-Kalendern rekonstruierten Fahrten je Betriebstag müssen mit der Kontrolltabelle des Archivs übereinstimmen.
- **Berechnung:** Je Tagespaar und Seite: rekonstruierte kalenderaktive Fahrten gegen planned_journeys.
- **Schwellenwert:** jede Abweichung
- **Datenquelle:** Fahrplanversionsvergleich (dashboard/tt, Ingobility 2.6)
- **Empfohlene Korrektur:** Kalendertabellen und Archivierung prüfen; Vergleich bis zur Klärung nicht verwenden.
- **Methodische Einschränkungen:** Nur archivierte Sollfahrpläne (scheduled_feed_only); keine Aussage über gefahrene Leistung. Ohne zwei vergleichbare Ausgaben oder Tagespaare ist eine Regel nicht ausführbar. Tagespaare ohne Abgleichswert gelten als nicht prüfbar, nicht als bestanden.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 56 geprüften Datensätzen

## Erreichbarkeit (dashboard/acc)

### DQ-A01 Vollständige Bevölkerungsbasis der Erreichbarkeit

- **Art / Schwere:** Datenfehler, kritisch
- **Beschreibung:** Jede Zensuszelle bleibt je Verkehrstag mit genau einem Status in der Basis, auch ungeklärte Zellen.
- **Berechnung:** Je Verkehrstag: Zellen und Einwohner des VGI-Gebiets sowie Summe der vier Status gegen 22.649 Zellen und 493.986 Einwohner.
- **Schwellenwert:** jede Abweichung
- **Datenquelle:** Haltestellenerreichbarkeit über das OSM-Fußwegenetz (dashboard/acc, Ingobility 2.7)
- **Empfohlene Korrektur:** Lauf verwerfen und Eingaben prüfen; Ergebnisse nicht veröffentlichen.
- **Methodische Einschränkungen:** Modellierte Netzwege aus OpenStreetMap, keine vor Ort bestätigten Gehzeiten. Ohne flächendeckenden, validierten Lauf ist eine Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** ohne Befund, 0 Befunde bei 3 geprüften Datensätzen

### DQ-A02 Ungeklärte Erreichbarkeit

- **Art / Schwere:** Statistische Auffälligkeit, Warnung
- **Beschreibung:** Einwohneranteil mit Status nicht berechenbar oder randkritisch. Er weitet die Spanne zwischen Unter- und Obergrenze.
- **Berechnung:** Je Verkehrstag und Gemeinde: (nicht berechenbar + randkritisch) / Einwohner.
- **Schwellenwert:** > 20 % in einer Gemeinde (eigene Festlegung)
- **Datenquelle:** Haltestellenerreichbarkeit über das OSM-Fußwegenetz (dashboard/acc, Ingobility 2.7)
- **Empfohlene Korrektur:** Gründe prüfen (Katalog-Grenze, Anschluss, Zugangsregeln, Kachelrand); Halo vergrößern oder Haltestellenkatalog über die VGI-Grenze erweitern.
- **Methodische Einschränkungen:** Modellierte Netzwege aus OpenStreetMap, keine vor Ort bestätigten Gehzeiten. Ohne flächendeckenden, validierten Lauf ist eine Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** mit Befund, 119 Befunde bei 204 geprüften Datensätzen

### DQ-A03 Nicht angeschlossene Haltestellen

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Bediente Steige, die das Fußprofil nicht sicher ans Netz anschließen kann (kein zulässiger Anschluss innerhalb 80 m, unklare Ebene).
- **Berechnung:** Je Kachel und Verkehrstag: Steige im Suchraum ohne Netzanschluss.
- **Schwellenwert:** jeder nicht angeschlossene Steig
- **Datenquelle:** Haltestellenerreichbarkeit über das OSM-Fußwegenetz (dashboard/acc, Ingobility 2.7)
- **Empfohlene Korrektur:** Steigkoordinate und OSM-Wegenetz vor Ort oder im Luftbild prüfen.
- **Methodische Einschränkungen:** Modellierte Netzwege aus OpenStreetMap, keine vor Ort bestätigten Gehzeiten. Ohne flächendeckenden, validierten Lauf ist eine Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** mit Befund, 69 Befunde bei 177 geprüften Datensätzen

### DQ-A04 Räumliche Barrieren und Umwege

- **Art / Schwere:** Fachlicher Prüfhinweis, Hinweis
- **Beschreibung:** Einwohner, deren nächste Haltestelle in Luftlinie innerhalb 750 m liegt, die zu Fuß aber länger als 750 m brauchen oder keinen Weg haben.
- **Berechnung:** Je 1-km-Quadrat (Werktag): Einwohner mit Luftlinie ≤ 750 m und Fußweg > 750 m oder nicht erreichbar.
- **Schwellenwert:** ≥ 100 Einwohner je Quadrat (eigene Festlegung)
- **Datenquelle:** Haltestellenerreichbarkeit über das OSM-Fußwegenetz (dashboard/acc, Ingobility 2.7)
- **Empfohlene Korrektur:** Ursache prüfen (Bahn, Fluss, Autobahn, Zaun oder fehlender OSM-Weg); fehlende Querungen oder Datenlücken melden.
- **Methodische Einschränkungen:** Modellierte Netzwege aus OpenStreetMap, keine vor Ort bestätigten Gehzeiten. Ohne flächendeckenden, validierten Lauf ist eine Regel nicht ausführbar.
- **Ergebnis 20261211T035321:** mit Befund, 13 Befunde bei 1675 geprüften Datensätzen
