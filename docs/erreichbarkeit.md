# Erreichbarkeit (Accessibility Intelligence I, Ingobility 2.7)

Haltestellenerreichbarkeit zu Fuß über das modellierte Fußwegenetz aus OpenStreetMap, je
100-m-Zensuszelle, für alle 68 Gemeinden des VGI-Gebiets. Grundlage ist der Codex-Pilot
`Ingobility-2.6-Accessibility-Pilot`, unabhängig geprüft und erweitert.

**Wichtig:** OSM-basierte Fußwege sind modellierte Netzwege, keine vor Ort bestätigten Gehzeiten.
Noch keine multimodalen Reisezeiten zu Arbeitsplätzen, Schulen oder Krankenhäusern; das folgt in
Accessibility Intelligence II.

## Ergebnis des Flächenlaufs

GitHub-Lauf 48700395146 (Linux, Python 3.10), OSM-Stand 10.12.2026 (Geofabrik Bayern),
DELFI-Ausgabe 05.12.2026, Zensus 2022. Validiert: je Verkehrstag 22.649 Zellen und 493.986 Einwohner,
jede Zelle mit genau einem Status.

| Werktag, VGI-Gebiet | Wert |
|---|---|
| Bestätigt ≤ 10 min bei 4,5 km/h (Untergrenze) | 80,9 % (399.868 Einwohner) |
| Modell-Obergrenze ≤ 10 min (konservativ, alle ungeklärten als erreichbar gezählt) | 97,9 % |
| Luftlinie ≤ 750 m zur nächsten bedienten Haltestelle (feste Referenz 4,5 km/h) | 97,7 % |
| Luftlinie ≤ 750 m, aber Fußweg länger oder ohne Weg | 6.001 Einwohner |
| Umwegfaktor Fußweg / Luftlinie, Median | 1,34 |
| ≤ 10 min bei 3,6 / 3,0 km/h (Untergrenze) | 77,9 % / 73,6 % |

| Verkehrstag | ≤ 10 min Untergrenze | Obergrenze | nicht berechenbar | randkritisch |
|---|---:|---:|---:|---:|
| Werktag (01.12.2026) | 80,9 % | 97,9 % | 82.340 | 1.426 |
| Samstag (28.11.2026) | 65,8 % | 96,1 % | 113.945 | 35.669 |
| Sonntag (22.11.2026) | 47,5 % | 96,7 % | 145.538 | 97.482 |

Werktag nach Landkreis (Untergrenze / Obergrenze / Luftlinie ≤ 750 m): Ingolstadt 81,3 / 99,9 /
100,0 %, Eichstätt 85,3 / 98,2 / 99,0 %, Neuburg-Schrobenhausen 83,7 / 96,5 / 95,7 %,
Pfaffenhofen a.d. Ilm 74,0 / 96,5 / 95,5 %.

Kein Einwohner ist „nicht erreichbar“: Diese Aussage verlangt ein vollständiges Modell ohne offene
Zugangsregel, Katalog- oder Randgrenze in Reichweite. Wo das nicht belegt ist, bleibt die Zelle
ungeklärt. Am Wochenende werden weniger Steige bedient, die Wege werden länger und erreichen öfter den
Kachelrand; daher die breite Spanne.

## Vier Ergebnisse je Zelle (aus dem Piloten)

| Status | Bedeutung | Schwellen 5/10/15 min |
|---|---|---|
| berechnet (`routed`) | kürzester Weg im Modell, gegen Rand- und Anschlussunsicherheit abgesichert | ja/nein |
| nicht erreichbar (`unreachable`) | angeschlossen, im vollständigen Modell kein gerichteter Weg | nein |
| nicht berechenbar (`not_computable`) | Eingabe, Anschluss, Zugangsregel oder Haltestellenkatalog lässt keine sichere Aussage zu | unbekannt |
| randkritisch (`edge_critical`) | Ergebnis könnte vom Kachelrand abhängen | unbekannt |

Ungeklärte Zellen bleiben im Nenner: Untergrenze = bestätigt / alle Einwohner, Modell-Obergrenze =
(bestätigt + ungeklärt) / alle Einwohner. Gründe am Werktag: Zugangsregel 64.154 Einwohner,
nicht angeschlossener Steig 9.862, Katalog-Grenze 6.043, Zellanschluss 2.281, Kachelrand 1.426.

## Prüfung des Piloten und Änderungen

- **Übernommen** nach Durchsicht: Fußprofil (`foot_profile.py`), gerichtetes Netz mit Ebenen,
  Barrieren und Anschlüssen (`network.py`), Batch mit Prüfsummen und Kachelbesitz (`batch.py`),
  Staging (`stage_input.py`). Die 30 synthetischen Pilottests laufen unverändert.
- **Python 3.10:** Prüfsummen blockweise; alle Tests laufen in der CI und auf dem Runner unter 3.10.
- **Verkehrstage:** Das Netz einer Kachel wird einmal gebaut und je Verkehrstag geroutet.
- **Haltestellenkatalog endet an der VGI-Grenze:** Statt ganze Randkacheln als nicht berechenbar zu
  führen, prüft der Batch je Zelle: Eine Haltestelle außerhalb liegt mindestens die Luftlinie zur
  Katalog-Grenze entfernt. Ein Weg bleibt nur bestätigt, wenn er kürzer ist; „nicht erreichbar“
  verlangt einen Katalog, der die Kachel abdeckt. Sonst Grund `stop_catalogue_boundary_could_affect_result`.
- **Engere Untergrenze für unklare Zugangsregeln:** Der Pilot hielt eine Route zurück, sobald ein
  Wegstück mit unklarer Regel in Luftlinie näher lag als der gefundene Weg. Ein Weg über ein solches
  Stück ist aber mindestens |Zelle–Stück| + |Stück–nächste Haltestelle| lang. Nur wenn diese Summe den
  gefundenen Weg nicht übersteigt, kann das Stück ihn verkürzen. Die Garantie bleibt erhalten
  (zwei neue Tests). Wirkung in der Stichprobe: ungeklärt 36 % → 18 %.
- **Luftlinie** zur nächsten bedienten Haltestelle je Zelle, für den Vergleich und den Umwegfaktor.
- **Gehgeschwindigkeiten** 4,5 / 3,6 / 3,0 km/h aus der Wegelänge; langsamere Geschwindigkeiten
  verkürzen die Distanzschwellen (höchstens 1.125 m) und bleiben im abgesicherten Bereich.

## Lesart der Kennzahlen und Filter

- **Modell-Obergrenze:** konservativ und ungeschärft. Sie zählt alle ungeklärten Einwohner als
  erreichbar und ist keine prognostizierte Erreichbarkeitsquote; der Modellwert liegt zwischen Unter-
  und Obergrenze.
- **Luftlinie:** liegt nur für 375, 750 und 1.125 m vor, also 5, 10 und 15 Minuten bei 4,5 km/h. Sie ist
  eine feste Referenz und folgt nicht der gewählten Gehgeschwindigkeit (3,6 oder 3,0 km/h); Oberfläche
  und CSV sagen das ausdrücklich.
- **Filter je Reiter:** Übersicht sowie Gemeinden und Kreise folgen Gehgeschwindigkeit und Gehzeit.
  Karte, Problemgebiete und Barrieren nutzen fest 10 min bei 4,5 km/h; dort sind die Filter
  ausgeblendet. Gehgeschwindigkeiten zeigt alle Werte zugleich; Status und Gründe, Methodik und
  Prüfregeln hängen nicht von Gehgeschwindigkeit und Gehzeit ab.
- **CSV-Metadaten** beschreiben, was die jeweilige Tabelle tatsächlich verwendet, nicht den
  aktuellen Filterzustand. `acc_gebiete.csv` enthält zusätzlich `air_reference` und `upper_bound_note`.

## Ablauf

```powershell
python -m ingomob.cli acc-inputs   # Eingaben data/accessibility/ (lokal, ca. 1 s, kein Routing)
```

Die Berechnung läuft nicht lokal, sondern im Workflow `.github/workflows/accessibility.yml`:

- **Start:** nur manuell, per `workflow_dispatch` oder per Commit von `data/accessibility/run-request.json`
  (`{"scope": "sample" | "full"}`). Kein Zeitplan, kein Server.
- **Runner:** GitHub-gehosteter Linux-Runner (öffentliches Repository, kostenfrei), Python 3.10,
  `osmium-tool`, ein Job zur Zeit.
- **OSM:** Geofabrik `bayern-latest.osm.pbf`, mit Wiederholungen geladen und je UTC-Tag zwischengespeichert;
  VGI-Ausschnitt, Filter auf die vom Fußprofil ausgewerteten Merkmale, ein PBF je Kachel (`complete_ways`).
- **Ablauf:** erst synthetische Tests, dann Batch, Validierung (Basis je Verkehrstag vollständig) und
  Aggregation. Nur ein validierter Lauf schreibt `dashboard/acc/` und einen Laufbericht nach
  `data/accessibility/runs/` zurück.

Reihenfolge in diesem Branch: Stichprobe (Ingolstadt-Mitte und Schweitenkirchen, 2.007 Zellen,
83.621 Einwohner), Prüfung der Gründe, Korrektur der Zugangsuntergrenze, erneute Stichprobe, dann
Flächenlauf.

## Ressourcen (gemessen auf dem Runner)

| Lauf | Kacheln | Batch inkl. Staging | Spitze RSS | Job gesamt |
|---|---:|---:|---:|---:|
| Stichprobe (48699911203) | 2 | 39,8 s | 3,7 GiB | ca. 2 min (OSM aus Cache) |
| Flächenlauf (48700395146) | 59 | 414 s (6,9 min), davon Staging 95 s | 3,7 GiB | ca. 8,5 min |

Die Speicherspitze entsteht beim Zuschneiden des Bayern-Auszugs mit `osmium`; die längste Kachel
brauchte 14,7 s. Der Download des Auszugs (rund 800 MB) dauerte ohne Cache rund 5 Minuten.

## Eingaben (`data/accessibility/`, mit SHA-256 in `inputs.json`)

| Datei | Inhalt | Quelle |
|---|---|---|
| `cells.csv` | 22.649 Zellen mit Einwohnern, AGS, Kreis (EPSG:25832) | Zensus 2022, dl-de/by-2-0 |
| `stops_werktag/samstag/sonntag.csv` | 3.386 / 1.812 / 1.045 Steige mit regulärer, nicht endender Abfahrt am Stichtag | DELFI GTFS, CC BY |
| `catalogue.geojson` | VGI-Fläche, in der der Haltestellenkatalog vollständig ist | VG250 © BKG, dl-de/by-2-0 |
| `tiles.json` | 59 Kacheln, 8 × 8 km Kern, 2.000 m Halo | eigene Festlegung |

## Lizenz (ODbL)

Veröffentlicht werden nur Aggregate: Gebiete und 1-km-Quadrate, Status- und Gründezahlen,
Laufbericht. Keine Zellwerte, keine Wegegeometrie, keine OSM-Knoten. Die Ergebnisse gelten als
Produced Work nach ODbL 1.0; Namensnennung „© OpenStreetMap-Mitwirkende, ODbL 1.0“ steht an der Karte,
im Methodik-Reiter, in jeder CSV-Zeile und in `dashboard/acc/ATTRIBUTION.txt`. Nach § 4.6 sind Methode,
Fußprofil, Eingaben mit Prüfsummen, OSM-Quelle mit Prüfsumme und Stand sowie der vollständige Code
öffentlich im Repository dokumentiert, sodass die Berechnung reproduziert werden kann.

## Grenzen

- Konstante Gehgeschwindigkeit, keine Steigung, keine Wartezeit an Querungen; kein Profil für
  mobilitätseingeschränkte Personen.
- Ziele sind Steigkoordinaten, keine kartierten Eingänge; Bahnhöfe und Unterführungen sind vereinfacht.
- Keine Auflösung von Multipolygon- und Abbiegerelationen, keine zeitabhängigen Zugangsregeln.
- Haltestellen außerhalb des VGI-Gebiets fehlen im Katalog; betroffene Randzellen sind ungeklärt.
- 75 Steige ohne sicheren Netzanschluss am Werktag (DQ-A03).
- Die Erschließungskennzahl der Analyse (Luftlinie, Radius nach Nahverkehrsplan) bleibt eine eigene
  Referenz; die Fußwegwerte ersetzen sie nicht.

## Prüfregeln (Data Quality Center)

| Regel | Prüfung | Ergebnis |
|---|---|---|
| DQ-A01 | Bevölkerungsbasis je Verkehrstag vollständig | ohne Befund |
| DQ-A02 | Ungeklärter Anteil > 20 % je Gemeinde und Verkehrstag | 119 Befunde (überwiegend Wochenende) |
| DQ-A03 | Steige ohne Netzanschluss je Kachel und Verkehrstag | 69 Befunde |
| DQ-A04 | ≥ 100 Einwohner je 1-km-Quadrat mit Luftlinie ≤ 750 m, aber längerem Fußweg | 13 Befunde |

## Tests

- 32 Tests aus dem Piloten (30 unverändert, 2 neue zur Zugangsuntergrenze) in
  `tests/test_accessibility_network.py` und `tests/test_accessibility_batch.py`.
- 12 Tests in `tests/test_accessibility_ingobility.py`: Verkehrstage, Basis vollständig, Luftlinie als
  Untergrenze, Katalog-Grenze, Aggregation mit Unter- und Obergrenze, Geschwindigkeiten, Kachelraster,
  Stichprobe, Eingaben mit Prüfsummen, Prüfregeln A01 bis A04.
- Browser-Tests: Übersicht, Karte ohne Kartenkacheln, Gemeindetabelle mit CSV-Kontext, alle Reiter,
  Englisch, fehlender Export, Smartphone.
