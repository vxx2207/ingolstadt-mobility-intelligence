# Stichprobe: DELFI-GTFS gegen veröffentlichte VGI-Linienfahrpläne

**Frage:** Bildet der aus DELFI zugeschnittene Feed das Angebot so ab, wie es der VGI veröffentlicht?
**Vorgehen:** Für vier Linien wurden die PDF-Linienfahrpläne von <https://www.vgi.de/fahrplan_2021_9>
geöffnet (09.12.2026). Gezählt wurden die Abfahrten an einer Haltestelle je Abschnitt (Mo–Fr,
Samstag, Sonn- und Feiertag) und Richtung, verglichen mit den Abfahrten im Feed an den Stichtagen
(Di 01.12.2026, Sa 28.11.2026, So 22.11.2026). Der Normalwerktag ist ein Schultag, deshalb zählen
die mit „S“ markierten Schulfahrten in beiden Quellen mit.

Werkzeug: `scripts/abgleich_fahrplan.py` (liest die `pdftotext -layout`-Ausgabe). Die PDFs liegen
nicht im Repo.

## Ergebnis

| Linie | Haltestelle | Tag | Richtung | VGI-PDF | DELFI | Bewertung |
|---|---|---|---|---:|---:|---|
| 10 | Rathausplatz | Sa | → Knoglersfreude | 28 | 28 | gleich |
| 10 | Rathausplatz | Sa | → Herschelstraße | 29 | 29 | gleich |
| 10 | Rathausplatz | So | beide | 13 / 13 | 13 / 13 | gleich |
| 10 | Rathausplatz | Mo–Fr | → Knoglersfreude | 59 | 60 | +1 |
| 10 | Rathausplatz | Mo–Fr | → Herschelstraße | 53 | 64 | +11, siehe unten |
| 11 | Scherzerstraße | Sa | beide | 30 / 32 | 30 / 32 | gleich |
| 11 | Scherzerstraße | So | → Bahnhof Ingolstadt Audi | 13 | 13 | gleich |
| 11 | Scherzerstraße | Mo–Fr | → Bahnhof Ingolstadt Audi | 68 | 63 | −5 |
| 400 | Schrobenhausen, Omnibusbahnhof | Mo–Fr | → Petershausen | 26 | 25 | −1 |

Nicht auswertbar (Layout): Linie 11 Mo–Fr und So Richtung Urnenfelderstraße sowie Linie 220
(Wegscheid). Dort stehen die Zeiten in An-/Ab-Zeilen oder rutschen bei der Textumwandlung in andere
Zeilen. Diese Fälle sind **nicht** gewertet, statt Zahlen zu schätzen.

## Abweichungen

- **Linie 10, Mo–Fr Richtung Herschelstraße (+11):** Im Feed fahren mittags elf Fahrten (11:00,
  11:30, … 15:00) am Rathausplatz ab, für die das PDF an dieser Haltestelle keine Zeit angibt
  (Linienvariante). Nachmittags liegt der Feed durchgehend 2 Minuten neben dem PDF (16:00 statt
  15:58). Das PDF ist „gültig ab 15. September 2026“, der DELFI-Export stammt vom 05.12.2026. Ein
  zwischenzeitlicher Fahrplanstand ist wahrscheinlich, aber nicht belegt.
- **Erste Abfahrten** weichen teils um 1–3 Minuten ab (z. B. Linie 10 Sa 06:51 im PDF, 06:50 im Feed;
  Linie 400 05:11 gegenüber 05:08). Ursache nicht geklärt (Fahrplanstand oder unterschiedliche
  Steige derselben Haltestelle).

## Einordnung

Wochenendangebote stimmen in allen auswertbaren Fällen exakt überein. Werktags weichen die
Zählungen um 1 bis 11 Abfahrten ab (2 % bis 21 %); die größte Abweichung ist mit einer
Linienvariante erklärbar, die Abweichung bei Linie 11 (−5, 7 %) nicht. Für die
Kennzahlen dieses Projekts (Takt je Richtung, Abfahrten je Haltestelle, Vergleich zu Grenzwerten)
reicht diese Genauigkeit. **Einzelne Abfahrtszeiten** aus dem Feed sollten aber nicht als
verbindlicher Fahrplan zitiert werden.

Die Stichprobe umfasst 4 von 191 Linien und ist nicht repräsentativ. Eine vollständige Gegenprobe
wäre mit dem VGI-eigenen GTFS-Feed möglich (siehe `docs/quellen.md`, B9).
