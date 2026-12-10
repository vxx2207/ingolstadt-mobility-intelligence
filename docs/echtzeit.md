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
und gezählt (DQ-R04). Wiedergaben gespeicherter Feeds (`is_replay`) zählen nicht als Live-Abruf.

## Prüfregeln DQ-R01 bis DQ-R07

Die Regeln laufen im Data Quality Center auf `dashboard/rt/rt.json`. Ohne diese Datei sind sie
„nicht ausführbar“ und gelten nicht als bestanden.

| Regel | Prüfung | Schwelle | Ergebnis 10.12.2026 |
|---|---|---|---|
| DQ-R01 Aktualität | Feed-Alter je Live-Abruf; Alter des letzten Abrufs | > 90 s; > 24 h | ohne Befund (61 s) |
| DQ-R02 Matching | eindeutig verknüpfte / Meldungen mit VGI-Bezug | < 95 % | ohne Befund (583 / 583) |
| DQ-R03 Abdeckung | Meldungen / laufende Soll-Fahrten je Verkehrsmittel | < 80 % | 1 Befund: Bus 77 von 108 (71,3 %); Bahn 6 von 6 |
| DQ-R04 Prognosen | Widersprüche in einem Feed-Stand; Sprünge ≥ 10 min zwischen Feed-Ständen | jeder; ≥ 10 min | ohne Befund (Sprünge brauchen ≥ 2 Feed-Stände) |
| DQ-R05 Ausfallmeldungen | ausdrückliche `CANCELED`/`DELETED` | jede | ohne Befund (0 von 583) |
| DQ-R06 Feed-Ausfälle | Ergebnis ≠ ok, HTTP ≠ 200 oder nicht frisch | jeder Abruf | ohne Befund |
| DQ-R07 Abrufunterbrechungen | Abstand der Live-Abrufe gegen den Takt | > 2 × Takt | nicht ausführbar: Erfassung auf Anforderung hat keinen Takt |

Alle Schwellen sind eigene Festlegungen und im Regelkatalog dokumentiert
([pruefregeln.md](pruefregeln.md)).

## Lizenz und Veröffentlichung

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
