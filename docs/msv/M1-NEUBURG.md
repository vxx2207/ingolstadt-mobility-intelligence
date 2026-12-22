# Neuburg-Schrobenhausen · Parallele Fahrplaneinträge

**14.12.2026 · DELFI e.V. · Sollfahrplan · CC BY.** Verglichen werden die Montage 07.12. und 14.12.2026 innerhalb jeder Ausgabe. GTFS.de beruht ebenfalls auf DELFI. Die Ergebnisse dürfen weder über die Ausgaben addiert noch zur automatischen Bereinigung der Fahrplansummen verwendet werden.

| Einträge im Kreis 09185 | Stand 23.11. | Stand 05.12. |
|---|---:|---:|
| Alle Agencies vorher / nachher | 1.273 / 708 | 1.273 / 708 |
| Ausgangskohorte der Agency 13086 | 155 | 155 |
| Eindeutige Wiederfunde bei 14577 (Omnibus2) | 121 | 121 |
| Davon schon am 07.12. dort parallel gelistet | 121 | 121 |
| Davon erstmals am 14.12. sichtbar | 0 | 0 |
| Ohne passende Zielsignatur | 33 | 33 |
| Unzureichende Signatur, ein Halt auf Linie 445 | 1 | 1 |
| Alte Ziel-Trip-ID bereits aktiv | 73 | 58 |
| Identische Ankunftsfolge / rohe Steigfolge | 121 / 0 | 121 / 0 |

121 / 155 = 78,1 %. Das einzelne unzureichende Profil bleibt im Nenner. Die 121 Parallellistungen sind Teil der 121 Treffer. Die Zahl 0 gilt nur innerhalb dieser Kohorte und dieses Datumspaars. Tatsächlicher Betrieb, Betreiberwechsel oder Streichung lassen sich daraus nicht ableiten. Vor einer fachlichen Bewertung sind Grenzabschnitte, Haltefolgen, Zeiten und Zuständigkeit abzuklären. Die eigenständige historische Fallstudie zur Linie 664 bleibt unverändert.

## Verfahren und Datenvertrag

1. Über das SHA-256-Manifest des Piloten die Feed-Metadaten prüfen. Je Ausgabe das Regionalmanifest, die registrierte Archivkennung sowie die sechs verwendeten Parquets abgleichen. Kalender und Ausnahmetage anwenden. Alle Einträge mit archiviertem `kreis=09185` je Tag nach Fahrt und Stoppreihenfolge ordnen.
2. Normierte Linie, geordnete Stationsfamilien und vollständige Abfahrtssekunden einschließlich Stunden ab 24 verwenden. Elternstation bzw. Stationsstamm hat Vorrang. Mindestens zwei verschiedene Familien sind erforderlich. Steige, Fahrt-IDs und Ankünfte sind Zusatzprüfungen. Außerhalb des Kreises können Verläufe abweichen.
3. Vor der Kohortenwahl alle Agencies beider Tage mit Mehrfachbelegungen indexieren. Eindeutigkeit am Ausgangstag gilt innerhalb 13086. Am Zieltag muss über alle Agencies genau ein Treffer bei 14577 vorliegen. Vorherigen Eintrag bei 14577 separat nachschlagen. Mehrdeutige und fremde Ziele bleiben offen. Kein Ziel wird doppelt vergeben.
4. `migration` und die zwei zugehörigen Prüfhinweise führen `parallel`, `first_observed`, `no_target`, `insufficient`, `many_old`, `many_targets`, `other_target` sowie die Kontrollzahlen je Ausgabe. `target_id_preexisting` misst den engeren ID-Vergleich. Der historische Regelname `AGENCY_ID_MIGRATION_SUSPECTED` ist ein Prüfschlüssel. Die Ergebnis-JSON und das CSV-Prüfprotokoll behalten die Herkunft je Ausgabe. Bei fachfremden Zeilen bleiben Zusatzspalten leer.

## Reproduktion mit den archivierten Dateien

Python mit DuckDB, ein Thread und 128 MB DuckDB-Speichergrenze. Das vorhandene Feld für die Kreiszuordnung bleibt erhalten. Der öffentliche Export liest die archivierten Eingaben nur lokal.

```text
python -B scripts/msv_export.py --pilot <Pilot> --schedules <Regionalarchive> --exclude-source vgi --output <separater-Pfad>/msv.json
python -B -m pytest tests/test_msv_m1.py tests/test_msv.py
```

Die beiden Regionalverzeichnisse heißen `delfi-20261123` und `delfi-20261205`. Ihre Manifest-SHA-256 sind `c82799e26eba82e6b456d252fe6f916fe3f4adedf72394a2224fd93faf8d90e4` und `7d1cfb7cd89c021f6d60e32a571953d3fa8f71782fc4b96d814719b0600fc96f`. Pilot- und Regionalarchive liegen nicht im Repository. Die Exporttests, die sie brauchen, werden ohne sie übersprungen; der Pfad lässt sich über `MSV_PILOT` angeben. Alle Zahlen dieser Seite stehen in `dashboard/msv/msv.json` im Feld `migration` (Paare `delfi_nov` und `delfi_dec`, 07.12. → 14.12.2026: `district_before`, `district_after`, `left_cohort`, `exact_omnibus2`, `parallel`, `first_observed`, `no_target`, `insufficient`, `target_id_preexisting`, `arrival_equal`, `raw_equal`, `rate_percent`, `region_manifest_sha256`). Die veröffentlichte Datei ist die öffentliche Fassung mit fünf Quellständen, 39 Vergleichspaaren und 818 Befunden. Die ältere Variante mit VGI-Direktfeed (48 Paare, 1.140 Hinweise) ist ausgeschlossen; ihre Summen stehen nur zur Dokumentation in `meta.pilot_totals`.
