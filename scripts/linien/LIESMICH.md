# Linienverläufe und Ortschaften der Nachtkarte

Erzeugt `dashboard/stadt/linien.json` und `dashboard/stadt/orte.json`.

`linien.json` enthält alle Bus- und Bahnlinien der Sim-Datei: Fahrtmuster, Haltestellen, Fahrten je Verkehrstag und
den Verlauf von Halt zu Halt. `orte.json` enthält die Ortschaften jeder Gemeinde: Einwohner und Licht je
Verkehrstag sowie weitere Angebote, die nicht im Fahrplan stehen.

## Schritte, in dieser Reihenfolge

1. `python scripts/linien/laden.py <arbeitsordner>`
   - Lädt die Linienrouten aus OpenStreetMap (Overpass), nur für die Liniennummern der Sim-Datei.
   - Teile zu je 30 Nummern. Bricht ein Teil ab, setzt ein neuer Aufruf dort fort.
2. `python scripts/linien/linien.py <arbeitsordner>`
   - Ordnet jedem Fahrtmuster die passende Route zu und schreibt die Datei.
   - Linien gleichen Namens in verschiedenen Orten werden getrennt. Ersatzbusse bekommen eine eigene Kennung.
3. `python scripts/linien/doppelt.py`
   - Zeigt Fahrten, die der Fahrplan doppelt führt, nur einmal.
   - Doppelte Fahrten innerhalb einer Linie stammen aus zwei Lieferungen.
   - Ganze Linien fallen weg, wenn eine andere Linie dieselben Fahrten fährt, etwa 401 bis 405 als Stadtbus Neuburg 1 bis 5.
   - Alles Entfernte steht unter `zusammengefasst`. Die Fachdatenpakete und alle Kennzahlen bleiben unverändert.
4. `python scripts/linien/strassen.py <arbeitsordner>`
   - Lädt das busfähige Straßennetz rund um die noch geraden Abschnitte.
   - Ersetzt einen geraden Abschnitt durch den kürzesten Weg über die Straßen. Der Weg muss dabei höchstens
     max(2 × Luftlinie, Luftlinie + 1 km) lang sein, sonst bleibt der Abschnitt gerade.
   - Kennungen: 1 = Route aus OpenStreetMap, 2 = berechnet, 0 = gerade.
5. `python scripts/linien/orte.py <arbeitsordner>`
   - Lädt die Ortsnamen und ordnet jede bewohnte Fläche aus `haeuser.json` dem nächsten Ort ihrer Gemeinde zu,
     gewichtet nach Größe.
   - Übernimmt die weiteren Angebote aus `weitere_angebote.json`. Jeder Eintrag hat eine Quelle, siehe
     `docs/nachtkarte/weitere-angebote.md`.

6. `python scripts/linien/wiederholungen.py`
   - Rechnet aus, wie viel die mehrfach gelisteten Fahrten in den Kennzahlen ausmachen, und schreibt
     `dashboard/stadt/wiederholungen.json` für den Hinweis in der App. Ändert keine Kennzahl.
   - `--check` prüft, ob die Datei aktuell ist. Danach `node scripts/build_landing.mjs`, die Startseite nennt zwei der Werte.

**Die Rohdaten liegen nicht im Repository.**
- Linienrouten: rund 100 MB.
- Straßennetz: rund 30 MB.
- Ortsnamen: rund 1 MB.

Sie werden nach dem Umrechnen gelöscht.

- **Quelle:** OpenStreetMap, © OpenStreetMap-Mitwirkende, ODbL. Auch `linien.json` und `orte.json` stehen unter der ODbL.
- **Stand vom 21.12.2026:** Wie viele Abschnitte einer Route folgen, berechnet sind oder gerade bleiben, steht in
  `linien.json` unter `statistik`.
- **Fehlende Routen:** Die Stadtbusse in Neuburg und Pfaffenhofen fehlen in OpenStreetMap als Linienroute. Ihr Weg ist
  deshalb aus dem Straßennetz berechnet.
