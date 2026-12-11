# Fahrplanänderungen (Timetable Change Intelligence, Ingobility 2.6)

Ursprünglich als Phase 2.5 geplant; veröffentlicht als App-Version 2.6.0, weil 2.5.0 mit dem
Echtzeit-Monitoring vergeben war. Die Berechnung stammt aus dem Codex-Piloten
`Ingobility-2.5-Timetable-Pilot` und wurde vor der Übernahme geprüft.

## Grundsätze

- **Nur Sollfahrpläne.** Alle Werte stammen aus archivierten DELFI-Ausgaben
  (`verification = scheduled_feed_only`). Ob eine Änderung gefahren wird, zeigen Sollfahrpläne nicht.
- **Strikte Trennung der Vergleichsarten.**
  - *Verschiedene Betriebstage, eine Ausgabe* (`planned_service_change_on_aligned_weekdays`): geplante
    Angebotsänderung im Sollfahrplan, gleiche Wochentage paarweise.
  - *Derselbe Betriebstag, zwei Ausgaben* (`edition_revision_on_same_service_dates`): Änderung der
    Datenlieferung (Nachlieferung, Korrektur), keine Angebotsänderung.
- **Vier Einordnungen je Änderung**, in Oberfläche, Export und Prüfregeln gleich:

| Einordnung | Bedingung | Aussage |
|---|---|---|
| Geplante Änderung (Soll) | verschiedene Betriebstage, keine Qualitätswarnung | geplante Angebotsänderung im Sollfahrplan |
| Änderung der Lieferung | derselbe Betriebstag, zwei Ausgaben | Nachlieferung oder Korrektur der Daten |
| Prüfen: mögliche Lieferlücke | regionale oder Unternehmenswarnung am Tag (`review_possible_data_gap`) | Verdachtsfall, keine Kürzung |
| Zuordnung unsicher | mehrdeutige Linien- oder Haltestellenidentität (`identity_unresolved`) | keine Aussage über neu oder entfallen |
| Betrieblich bestätigt | – | nicht belegt; bräuchte Betriebs- oder Echtzeitdaten |

## Ablauf

```powershell
python -m ingomob.cli tt-export   # Standardvergleiche, schreibt dashboard/tt/
python -m ingomob.cli dq          # Prüfregeln DQ-C01 bis DQ-C04
```

`tt-export` liest die archivierten Ausgaben `delfi-*` aus `<INGOMOB_RT_HOME>/.local/schedules`
(überschreibbar mit `INGOMOB_TT_ARCHIVES`), das Zensusraster `data/external/einwohner_gitter_vgi.csv`
und die Gemeindegrenzen `data/external/gemeinden_vgi.geojson`. Es lädt nichts herunter, startet keinen
Server und keine Hintergrundprozesse. Gemessen: 16–20 s für alle drei Vergleiche; DuckDB je Archiv
mit einem Thread und 384 MB (`INGOMOB_TT_MEMORY`), temporäre Dateien im System-Temp.

### Standardvergleiche (Fahrplanwechsel 13.12.2026)

| ID | Ausgaben | Tagespaare | Art |
|---|---|---|---|
| `cutover_latest` | 05.12. / 05.12. | 06.–12.12. gegen 13.–19.12. | verschiedene Betriebstage |
| `revision` | 21.11. / 05.12. | 06.–19.12., jeweils derselbe Tag | derselbe Betriebstag |
| `cutover_previous` | 21.11. / 21.11. | 06.–12.12. gegen 13.–19.12. | verschiedene Betriebstage |

Gezeigt wird je Verkehrstag ein Tagespaar: Montag, Samstag, Sonntag (beim Lieferstandsvergleich die
Tage ab dem Wechsel). Die vollständigen Tagespaare stehen in den CSV-Dateien.

## Übernahme und Prüfung des Piloten

- `archive.py`, `matching.py` und die Berechnung aus `timetable.py` stehen unter
  `src/ingomob/timetable/`. Änderungen: SHA-256 blockweise statt `hashlib.file_digest`
  (Python 3.10 in der CI), ASCII-Schlüssel für Taktzustände, Ausgabe der Haltestellenkoordinaten für
  die Karte, Pilot-CLI durch `ingomob tt-export` ersetzt.
- **Gegenprobe:** Die neu berechneten Tabellen `days`, `routes` und die Lieferstandstage stimmen
  zeilengenau mit den Ergebnissen des Piloten überein.
- **Abgleich mit Ingobility:** Die Erschließung (≥ 1 Abfahrt) am 07.12. liegt bei 92,08 %, am
  06.12. bei 59,36 %; Ingobility weist für Werktag und Sonntag 92,1 % und 59,4 % aus. Radien wie im
  Nahverkehrsplan (Bus 300/500 m, Bahn 600/800 m).
- **Abweichung zur Ingobility-Methodik:** Der Pilot nutzt den Bahnradius nur, wenn an der Haltestelle
  Bahnabfahrten in der geforderten Anzahl stattfinden. „≥ 12 Abfahrten“ ist ein Pilotindikator der
  Bedienungstiefe und nicht die Versorgungsquote nach Leitlinie.
- Die 9 synthetischen Tests des Piloten laufen unverändert in `tests/test_timetable.py`.

## Qualitätswarnungen (aus dem Piloten übernommen)

- **Tag:** Sprung der regionalen Fahrten ≥ 20 % bei ≥ 25 Fahrten, leere Tage, Abweichung zur
  Archivkontrolle, ≥ 2 % Abfahrten ohne Zeit, ungültige `pickup_type`, fehlende Haltestellenreferenzen.
- **Unternehmen:** ≥ 20 Fahrten und ≥ 50 % Sprung oder ≥ 500 Fahrten, ≥ 15 % und ≥ 100 Fahrten.
  Eine Unternehmenswarnung stellt dessen Linien und vorsorglich alle Haltestellen- und
  Gebietswerte des Tages zurück.
- **Identität:** Linien mit neuer ID nur bei gleichem Anbieter, gleicher Linienkennung und eindeutigem
  Kandidaten (Jaccard der Haltestellenfamilien ≥ 0,55); Haltestellen über Anker, Name, Kreis und
  ≤ 75 m. Mehrdeutige Fälle bleiben offen.
- **Fachliche Hinweise** (Oberfläche, Karte „Bekannte Hinweise“): Linien 22 und 60 (Entfall bereits
  zum 15.09.2026 angekündigt), Busfahrpläne ab 01.12., RB17/RE18 mit befristetem Ersatzverkehr,
  MVV-Regionalbus 0 gegen 130 Fahrten am 14.12. je Ausgabe, fehlendes `pickup_type` in der
  Novemberausgabe, keine VGI-Tarifgeltung, Abhängigkeit von der Bedienungstiefe.

## Ergebnisse

| Vergleich | Tagespaar | Fahrten | Qualität | Erschließung ≥ 1 |
|---|---|---:|---|---|
| Wechsel, neueste Ausgabe | Mo 07.12. → 14.12. | 4.544 → 3.718 | prüfen (Neuburg-Schrobenhausen 155 → 0, Omnibus2, MVV-Regionalbus) | 92,08 % → 92,06 % |
| Wechsel, neueste Ausgabe | Sa 12.12. → 19.12. | 1.958 → 1.625 | prüfen | 76,67 % → 76,96 % |
| Wechsel, neueste Ausgabe | So 06.12. → 13.12. | 1.010 → 945 | vergleichbar | 59,36 % → 59,22 % (−730 / +9 Einwohner) |
| Lieferstände | Mo 14.12. | 3.571 → 3.718 | prüfen (MVV-Regionalbus 0 → 130) | 91,98 % → 92,06 % |

- Am Sonntag sind 14 Linienprofile als geplante Änderung eingeordnet; die Erschließung sinkt vor
  allem in Kipfenberg (71,9 % → 59,2 %).
- Im Wochenfenster sind 8 Linienprofile nur nach und 6 nur vor dem Wechsel ohne Warnung bedient;
  37 weitere stehen unter Lieferlückenverdacht.
- Werktags sind die Rückgänge als „Prüfen“ zurückgestellt: Sie decken sich mit der im Data Quality
  Center gemeldeten Lieferlücke ab 14.12.2026 (DQ-F11).
- Die neuere Ausgabe enthält für die Woche ab dem Wechsel je Werktag 144 bis 149 Fahrten mehr als die
  ältere Ausgabe für dieselben Tage (DQ-C02).

## Prüfregeln DQ-C01 bis DQ-C04

| Regel | Prüfung | Ergebnis |
|---|---|---|
| DQ-C01 Mutmaßliche Lieferlücken | Unternehmenssprünge je Tagespaar (Schwellen des Piloten) | 9 Befunde |
| DQ-C02 Revisionen derselben Betriebstage | Fahrten je Tag in zwei Ausgaben | 9 Befunde (14 Tage geprüft) |
| DQ-C03 Unsichere Zuordnung | mehrdeutige Linien- und Haltestellenidentitäten | 5 Befunde |
| DQ-C04 Kalender gegen Archivkontrolle | rekonstruierte Fahrten gegen `planned_journeys`; fehlender Abgleichswert gilt als nicht prüfbar | ohne Befund (56 Prüfpunkte) |

Ohne Export oder ohne zweite Ausgabe sind die Regeln „nicht ausführbar“, nie „bestanden“.

## Export

`dashboard/tt/tt.json` (456 KB, erst beim Öffnen des Moduls geladen) enthält je Vergleich die
Ausgaben (Version, Veröffentlichung, Abruf, Fenster), alle Tagespaare mit Qualitätszustand, je
Verkehrstag Linien, Haltestellen (Index auf eine Haltestellenliste mit Koordinaten), Takte, Gebiete,
Erschließung, Unternehmen sowie das Wochenfenster und offene Zuordnungen. CSV je Vergleich:
`days`, `routes`, `headways`, `window_changes`, `geography`, `coverage`, `agency_counts`, `quality`.
Lizenz: CC BY 4.0 mit Quellenangabe DELFI, Zensus 2022 und BKG (`dashboard/tt/LIZENZ.txt`).

Jede Zeile der CSV-Dateien trägt `comparison`, `comparison_kind`, `analysis_type` und
`verification` sowie die Spalte `quality` des Piloten (`review_possible_data_gap`,
`identity_unresolved`, `comparable_within_feed`). Die in der Oberfläche heruntergeladenen Tabellen
enthalten zusätzlich Vergleich, Vergleichsart, Tagespaar, Qualität und Warnungen des Tagespaars,
die Einordnung und den Hinweis „nur Sollfahrplan, nicht betrieblich bestätigt“; die
Gebietstabellen liefern die Werte vorher und nachher statt der Sortierdifferenzen.

## Grenzen

- Zwei archivierte Ausgaben (21.11. und 05.12.2026); weitere öffentliche Vorstände sind nicht
  archiviert. Es gibt keine erfundenen historischen Stände.
- Der Fahrplanwechsel lag zum Archivzeitpunkt in der Zukunft; spätere Nachlieferungen können das Bild
  ändern.
- Linienprofile sind Anbieter- und Korridorprofile; dieselbe Liniennummer kann mehrfach vorkommen.
- Abfahrtszahlen sind nur innerhalb desselben Vergleichs vergleichbar (Einstiegsregel).
- Ferien, Feiertage und Baustellen sind nur über `calendar_dates` der Lieferung abgebildet.

## Tests

- `tests/test_timetable.py`: 9 Pilottests (Kalender, Nachtfahrten, Takt, Versorgung, ID-Wechsel,
  Anbieterabbrüche, defekte Eingaben) und 8 Integrationstests (Einordnung, Trennung der
  Vergleichsarten, Warnung verhindert „geplant“, kompakter Export, Prüfregeln, nicht ausführbar).
- `tests/e2e/ingobility.e2e.mjs`: Übersicht, alle Reiter, Lieferstandsvergleich, Karte ohne
  Kartenkacheln, Englisch, fehlender Export, Smartphone.
