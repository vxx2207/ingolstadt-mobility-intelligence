# Echtzeit-Monitoring (Ingobility 2.3)

Technische Dokumentation des Moduls *Echtzeit-Monitoring*: Erfassung, Datenmodell, Kennzahlen,
Prüfregeln, Lizenz und Grenzen.

## Grundsätze

- **Prognosen, keine Ist-Zeiten.** Alle Zeitwerte aus GTFS-Realtime sind Prognosen der Quelle zum
  Abrufzeitpunkt. Beide Quellen liefern keine bestätigten Ist-Zeiten; Pünktlichkeitsquoten im Sinne
  eines Soll-Ist-Vergleichs lassen sich daraus nicht berechnen.
- **Fehlende Meldung ist kein Ausfall.** Als Ausfall zählt nur eine ausdrückliche Meldung
  `CANCELED` oder `DELETED`; ausgelassene Halte nur mit `SKIPPED`. Fahrten ohne Meldung heißen
  „ohne Meldung“.
- **Nur erhobene Daten.** Verlauf und wiederkehrende Muster erscheinen erst, wenn genug
  Betriebstage aufgezeichnet sind (2 bzw. 3). Vorher zeigt die Oberfläche einen Leerzustand.
- **Kein Dauerbetrieb.** Kein Server, kein Scheduler, keine Hintergrunderfassung. Ein Abruf wird
  bei Bedarf gestartet.

## Ablauf

```powershell
python -m ingomob.cli rt-collect --source gtfsde   # genau ein Abruf (gtfsde, delfi-tu oder all)
python -m ingomob.cli rt-export                    # Aggregate nach dashboard/rt/
python -m ingomob.cli dq                           # Prüfregeln DQ-R01 bis DQ-R07 neu berechnen
```

`rt-collect` startet im separaten Collector-Verzeichnis (`INGOMOB_RT_HOME`, Standard: das
Nachbarverzeichnis `Ingobility-2.3-Realtime-Audit`) einmal `continuous.py once --source <id>` mit
dessen eigener Python-Umgebung und wartet auf das Ende (Zeitlimit 300 s). Zugangsdaten
(Mobilithek-Zertifikat, Windows-DPAPI-Profil), Rohfeeds und Erfassungsdatenbanken bleiben dort und
gelangen nie in dieses Repository. Die im Collector dokumentierten Windows-Aufgaben werden nicht
eingerichtet.

`rt-export` liest die lokalen Erfassungsdatenbanken nur lesend (DuckDB, höchstens 3 GB und
2 Threads, wie die übrigen Pipeline-Schritte) und schreibt:

| Datei | Inhalt |
|---|---|
| `dashboard/rt/rt.json` | Aggregate je Quelle: Abrufprotokoll, Betriebstage, Verkehrsmittel, Linien, Unternehmen, Stunden, Halte, Ausfallmeldungen, Abdeckung je Abruf, Prognose-Widersprüche und -Sprünge, Muster, Lizenz |
| `dashboard/rt/rt_linien.csv` | Linien je Quelle und Betriebstag |
| `dashboard/rt/rt_ausfaelle.csv` | ausdrücklich gemeldete Ausfälle |
| `dashboard/rt/LIZENZ.txt` | Lizenz- und Quellenhinweis |

Gemessen auf dem Entwicklungsrechner (16 GB RAM) mit dem aktuellen Bestand: `rt-export` 11 s,
`rt.json` 198 KB. Das Datenpaket wird erst beim Öffnen des Moduls geladen.

## Datenquellen

| Quelle | Rolle | Lizenz | Bestand |
|---|---|---|---|
| GTFS.de Realtime (`realtime-free.pb`) | aufgezeichnete Abrufe, verknüpft mit dem GTFS.de-Sollstand vom 05.12.2026 | CC BY-SA 4.0 | 1 Abruf, 10.12.2026, 15:32 Uhr |
| DELFI Trip Updates über Mobilithek | Quellenvergleich, ein dokumentierter authentifizierter Einzelabruf | CC BY-SA | 10.12.2026, 14:05 Uhr; keine fortlaufende Aufzeichnung |
| GTFS.de- und DELFI-Sollstand | Nenner für Abdeckung und Verknüpfung, Haltestellen und Soll-Zeiten | CC BY 4.0 bzw. CC BY | versionierte VGI-Ausschnitte im Collector |

GTFS.de verknüpft über den eigenen Sollstand; DELFI nutzt dieselben Fahrt-IDs wie der
Ingobility-Sollfahrplan. Beide Abrufe liegen zu unterschiedlichen Zeitpunkten. Der Quellenvergleich
zeigt deshalb Unterschiede im Lieferumfang, aber keine Rangfolge der Datenqualität.

## Kennzahlen

| Kennzahl | Definition | Datenart |
|---|---|---|
| Fahrten mit Echtzeitmeldung | eindeutige Soll-Fahrten des Betriebstags mit mindestens einer Meldung in einem frischen Abruf | Statusmeldung (Zählung) |
| Abdeckung laufender Fahrten | je Abruf und Verkehrsmittel: Fahrten mit Meldung geteilt durch Soll-Fahrten, deren regionales Zeitfenster den Feed-Zeitstempel enthält; über die Abrufe summiert | abgeleitet |
| Prognostizierte Verspätung | je Fahrt der Median der letzten Prognose je Halt (Abfahrt, sonst Ankunft); darüber Median (P50) und 90-%-Quantil (P90) | Prognose |
| Tageszeit | Stunde aus der Soll-Zeit des Haltereignisses; Stunden mit weniger als 10 Fahrten werden nicht gezeichnet | Prognose |
| Karte | Median je Halt; Halte mit weniger als 3 Fahrten werden nicht gezeichnet | Prognose |
| Gemeldete Ausfälle | Fahrten mit mindestens einer Meldung `CANCELED` oder `DELETED` | Statusmeldung |
| Ausgelassene Halte | eindeutige Haltereignisse mit `SKIPPED` | Statusmeldung |
| Wiederkehrendes Muster | Linie und Soll-Stunde mit Median ≥ 3 min an mindestens 3 Betriebstagen | Prognose |

Widersprüchliche Werte für dasselbe Haltereignis innerhalb eines Feed-Stands werden ausgeschlossen
und gezählt (DQ-R04).

### Fahrplanversionen

Jede Beobachtung trägt die `static_version` des Sollstands, gegen den der Collector sie verknüpft hat.
Fahrt-IDs können sich zwischen Versionen wiederholen. Deshalb gilt:

- Soll-Fahrten, Abdeckung laufender Fahrten, Halte (Koordinaten) und Soll-Stunden werden nur für
  Beobachtungen berechnet, deren Version dem archivierten Sollstand entspricht.
- Enthält ein Betriebstag Meldungen anderer Versionen, gibt es für ihn keine Soll-Fahrten und keine
  Abdeckungsquote; die Oberfläche weist darauf hin, DQ-R03 ist dann nicht ausführbar.
- Linien, Fahrten, Ausfallmeldungen und Prognosesprünge werden je Version getrennt geführt;
  `schedule_version_mismatch` zählt Fahrten fremder Versionen.

### Wiedergaben

Wiedergaben gespeicherter Feeds (`is_replay`) erscheinen im Abrufprotokoll, zählen aber nicht als
Abruf, nicht als Beobachtung, nicht als Betriebstag und nicht als letzte Momentaufnahme. Eine Quelle
mit ausschließlich Wiedergaben gilt als ohne Daten.

### Aktualität

Zwei Werte werden getrennt gezeigt: das Alter des Feeds beim Abruf (`age_s`, Abrufzeit minus
Feed-Zeitstempel) und das heutige Alter der Momentaufnahme, das die Oberfläche beim Öffnen berechnet.
Ist die letzte Momentaufnahme älter als eine Stunde, erscheint auf allen Reitern der Hinweis
„Historische Momentaufnahme“. DQ-R01 meldet zusätzlich einen letzten Abruf, der älter als 24 h ist.

## Prüfregeln DQ-R01 bis DQ-R07

Die Regeln laufen im Data Quality Center auf `dashboard/rt/rt.json`. Ohne diese Datei oder ohne
Prüfgrundlage (null geprüfte Datensätze) sind sie „nicht ausführbar“ und gelten nie als bestanden.
Das Data Quality Center erzwingt das zusätzlich für alle Echtzeitregeln.

| Regel | Prüfung | Schwelle | Ergebnis 10.12.2026 |
|---|---|---|---|
| DQ-R01 Aktualität | Feed-Alter je Live-Abruf; Alter des letzten Abrufs | > 90 s; > 24 h | ohne Befund (61 s) |
| DQ-R02 Matching | eindeutig verknüpfte / Meldungen mit VGI-Bezug | < 95 % | ohne Befund (583 / 583) |
| DQ-R03 Abdeckung | Meldungen / laufende Soll-Fahrten je Verkehrsmittel | < 80 % | 1 Befund: Bus 77 von 108 (71,3 %); Bahn 6 von 6 |
| DQ-R04 Prognosen | Widersprüche in einem Feed-Stand; Sprünge ≥ 10 min zwischen vergleichbaren Feed-Ständen | jeder; ≥ 10 min | nicht ausführbar: kein Paar aus zwei Feed-Ständen derselben Fahrt |
| DQ-R05 Ausfallmeldungen | ausdrückliche `CANCELED`/`DELETED` | jede | ohne Befund (0 von 583) |
| DQ-R06 Feed-Ausfälle | Ergebnis ≠ ok, HTTP ≠ 200 oder nicht frisch | jeder Abruf | ohne Befund |
| DQ-R07 Abrufunterbrechungen | Abstand der Live-Abrufe gegen den Takt | > 2 × Takt | nicht ausführbar: Erfassung auf Anforderung hat keinen Takt |

Alle Schwellen sind eigene Festlegungen und im Regelkatalog dokumentiert
([pruefregeln.md](pruefregeln.md)).

## Lizenz und Veröffentlichung

Geprüft am 10.12.2026 auf den Angebotsseiten:

- **GTFS.de:** „Der GTFS-RT-Stream wird unter einer Creative Commons 4.0 (CC BY-SA 4.0) Lizenz
  veröffentlicht“, ohne Gewähr. Die Anbieterliste nennt für Bayern unter anderem „DEFAS Bayern –
  gesonderte Vereinbarung“ und „SIRI Bayern – CC BY-SA“. Diese Vereinbarungen bestehen zwischen
  GTFS.de und den Lieferanten; Nutzern gegenüber gilt CC BY-SA 4.0 für den Stream. Von welchem
  Lieferanten eine einzelne VGI-Meldung stammt, ist im Feed nicht erkennbar.
- **DELFI Trip Updates (Mobilithek):** Nutzungsbedingungen „Lizenz, freie Nutzung/Open Data“,
  Standardlizenz „Creative Commons Namensnennung – Weitergabe unter gleichen Bedingungen (CC-BY-SA)“
  ohne Versionsangabe; API-Zugriff erst nach Freigabe des Abonnements.

Weil beide Quellen ShareAlike verlangen, stehen die abgeleiteten Aggregate unter CC BY-SA 4.0. Ältere
CC-BY-SA-Versionen erlauben die Weitergabe von Bearbeitungen unter einer späteren Version mit
denselben Lizenzelementen; 4.0 ist daher auch bei der unbestimmten DELFI-Version zulässig.

Veröffentlicht werden nur Aggregate (Anzahlen, Anteile, Quantile) mit Fahrt-, Linien- und
Haltestellenbezug, keine Rohmeldungen, keine Protobuf-Dateien, keine Fahrzeugpositionen und keine
Zugangsdaten. Die abgeleiteten Daten stehen unter CC BY-SA 4.0 mit Quellenangabe
(`dashboard/rt/LIZENZ.txt`, `meta.licence` in `rt.json`, Seite *Quellenvergleich*). Ein Test prüft,
dass der Export keine Rohfelder und keine Hinweise auf Zugangsdaten enthält.

## Grenzen

- Der aktuelle Bestand umfasst einen Abruf an einem Betriebstag. Alle Werte sind Momentaufnahmen.
- Ein Abruf erfasst nur laufende und anstehende Fahrten. Der Anteil am Tagessoll ist deshalb kein
  Abdeckungsmaß; dafür steht die Abdeckung laufender Fahrten.
- Fahrten des Vortags nach Mitternacht gehen nicht in die Abdeckung laufender Fahrten ein.
- Die Feeds enthalten keine Fahrzeugpositionen; die Karte zeigt Halte, keine Fahrzeuge.
- DELFI ist auf diesem Rechner nur als Einzelnachweis vorhanden; eine fortlaufende Aufzeichnung
  setzt das Mobilithek-Profil im Collector voraus.
- GTFS.de nennt keine verbindliche Abrufquote; die Erfassung bleibt deshalb manuell.

## Tests

- `tests/test_realtime.py`: synthetische Erfassungsdatenbanken mit bekannten Ergebnissen
  (nur ausdrückliche Ausfälle, Abdeckung im regionalen Zeitfenster, Widersprüche und Sprünge,
  Wiedergaben, veraltete Abrufe, Matching, Taktlücken, keine Rohdaten im Export, Leerzustände).
- `tests/e2e/ingobility.e2e.mjs`: Übersicht, alle Reiter, Englisch, fehlende Exportdatei,
  Karte ohne Kartenkacheln, Smartphone ohne seitliches Scrollen.
