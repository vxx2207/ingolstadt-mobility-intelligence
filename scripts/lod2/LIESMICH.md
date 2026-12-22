# Gebäude und Wahrzeichen der Nachtkarte (LoD2)

Mit diesen Skripten wurden die Gebäudekacheln `dashboard/stadt/*.bin` und `dashboard/stadt/wahrzeichen.json`
erzeugt. Sie stammen aus dem freigegebenen Entwurf (Branch `design/startseite`, Ordner `entwurf-startseite/werkzeuge/`)
und wurden nur in den Pfaden angepasst: Ausgabe nach `dashboard/stadt/`, Wahrzeichen als JSON statt `wz.js`,
Häuser aus `dashboard/stadt/haeuser.json`.

**Die Rohdaten liegen nicht im Repository.** Die Skripte laden die CityGML-Dateien der Bayerischen
Vermessungsverwaltung (3D-Gebäudemodelle LoD2, CC BY 4.0) und Auszüge aus OpenStreetMap (ODbL) in einen
Arbeitsordner `arbeit/`, rechnen sie um und löschen die Rohdateien danach. Für einen neuen Lauf müssen
diese Daten neu geladen werden; die OSM-Abfragen (`arbeit/osm/wz_*.json`) liegen ebenfalls nicht bei.
Im Repository liegen nur die umgerechneten Ergebnisse.

Die Häuser selbst (`dashboard/stadt/haeuser.json`) entstehen nicht hier, sondern mit
`node scripts/build_stadt.mjs` aus dem Simulatorpaket und der Simulations-Engine (`--check` prüft den Stand).

| Skript | Aufgabe |
| --- | --- |
| `wahl.py` | Kandidaten aus OSM den 68 Gemeinden zuordnen, je Gemeinde bis zu sechs Vorschläge (`arbeit/osm/auswahl.json`) |
| `kern.py` | Hauptwahrzeichen je Gemeinde festlegen (`wahl.json`, liegt hier bei), Dateigrößen der Kacheln prüfen |
| `region.py` | Alle LoD2-Kacheln der Region laden, umrechnen und als `dashboard/stadt/<kachel>.bin` schreiben |
| `nachtrag.py` | Einzelne Gebäude nachladen (St. Andreas, Eitensheim) |
| `wzbau.py` | Wahrzeichen-Modelle und Kachelverzeichnis bauen (`dashboard/stadt/wahrzeichen.json`) |

Benötigt: Python 3 mit `numpy`, `pyproj`, `shapely` (nicht in `requirements.txt`, weil die App sie nicht braucht).

## Format

- Kachel `stadt/<E>_<N>.bin` (2 × 2 km, UTM-Kilometer der Südwestecke, gzip): `uint32` Zahl der Ecken,
  `uint32` Zahl der Indizes, je Ecke `int16` x, y, z in Dezimetern (Ost, Nord, Höhe über Grund ab Kachelmitte),
  `uint8` Licht (Bit 0 Mo–Fr, 1 Samstag, 2 Sonntag) | Typ << 4 (0 bewohnt, 1 sonstiges Gebäude), `uint8` Zufall;
  danach die Indizes als `uint32`.
- `wahrzeichen.json`: `wahrzeichen` (Gemeinde-AGS `g`, Name `n`, Lage `p` [Länge, Breite], Höhe `h` in m,
  Radius `r` in m, Hauptwahrzeichen `m`, Ecken `v` in dm, Dreiecke `i`) und `kacheln` (Kachel → Mitte [Länge, Breite], Bytes).

## Nachweis

Gebäude: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, verändert.
Wahrzeichen (Namen und Lage): © OpenStreetMap-Mitwirkende (ODbL). Offene Rechtsfragen: `LICENSE-REVIEW.md`.

Bekannte Grenzen: Gelände flach. Burgruinen fehlen teils in den Gebäudedaten (Mörnsheim, Alte Burg Oberhausen).
