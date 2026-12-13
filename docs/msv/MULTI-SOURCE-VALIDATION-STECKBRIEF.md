# Projektsteckbrief: Quellenabgleich von Fahrplandaten (Multi-Source Validation 3.4)

**Fragestellung:** Stimmen die Sollfahrpläne verschiedener Datenlieferanten für die Region Ingolstadt überein?
Wo weichen sie rund um den Fahrplanwechsel ab, und welche Abweichungen sind Datenzuordnung, Lieferlücke oder
echte Fahrplanänderung?

**Daten:** sechs veröffentlichte GTFS-Bestände an sechs Betriebstagen (06.–19.12.2026), Fahrplanwechsel am
13.12.2026.

- DELFI in zwei Ständen
- GTFS.de
- VGI-Direktfeed
- MVV-Regionalbus
- AVV

Grundlage sind nur Sollfahrpläne, keine Ist-Daten.

**Vorgehen:**

1. Der Pilot gleicht Haltestellen, Linien und Fahrten über Identitätsstufen ab (sicher, wahrscheinlich, offen).
2. Er wendet zehn Prüfregeln an. Jeder Befund trägt Quelle, Tag, Vergleichsart und Belege.
3. Die Web-App zeigt einen geprüften Auszug: Die Prüfsummen werden gegen das Pilotmanifest abgeglichen, und ein
   neuer Export ist byte-gleich reproduzierbar.

**Ergebnisse (Auszug):**

- **48 Vergleichspaare und 1.140 Prüfhinweise:** Die Hinweise sind nach Regel und Ursache transparent
  klassifiziert, ohne Gesamt-Score.
- **Fall Landkreis Neuburg-Schrobenhausen:** 121 von 155 Sollfahrten (78,1 %) der bisherigen Landkreis-Agency sind
  nach dem Wechsel unter „Omnibus2“ mit identischer Linie, Haltefolge und Zeit wiedergefunden. Das ist eine
  geänderte Datenzuordnung, kein Beleg für Betreiberwechsel oder Streichung. 34 Fahrten bleiben ungeklärt.
- **Linie 664:**
  - **Verlängerung:** Die amtlich angekündigte Verlängerung ist in zwei Quellen sichtbar (3 → 71 Fahrten).
  - **Kein ID-Abgleich:** Der MVV-Feed wechselt gleichzeitig die Routen-ID, ein reiner ID-Abgleich würde scheitern.
  - **Exportabdeckung:** Ältere Stände ohne Einträge nach dem Wechsel sind eine Frage der Exportabdeckung, nicht
    des Betriebs.
- **Revisionsbefund:** Zwei DELFI-Stände unterscheiden sich am selben Tag um 147 Fahrten. Eine Änderung zwischen
  Feedständen ist kein zeitlicher Angebotswechsel.

**Bezug zur Stelle (Datenmanagement, Datenqualität, Verkehrscontrolling):**

- **Stammdaten und Quellenabgleich:** Abgleich von Haltestellen-, Linien- und Fahrtstammdaten zwischen
  Datenlieferanten.
- **Fahrplanwechsel:** Trennung von Plananpassung, Lieferlücke und Datenzuordnung.
- **Datenqualität:** nachvollziehbare Prüfregeln mit Schwellen, Belegen und Enthaltung bei unklarer Lage;
  unbekannt bleibt unbekannt.
- **Werkzeuge:** Python, DuckDB/SQL, GTFS, JavaScript ohne Zusatzbibliotheken, automatisierte Tests,
  zweisprachige Oberfläche.

**Grenzen:**

- Zuordnungen sind heuristisch, ohne gelabeltes Referenzset.
- Es gibt keine Ist-Daten.
- Der VGI-Feed ist nur vor dem Wechsel gültig, das AVV-ZIP an keinem Analysetag.
- Es ist eine Momentaufnahme von sechs Tagen.
- Die VGI-Nutzungsbedingungen für eine öffentliche Nutzung sind ungeklärt.
