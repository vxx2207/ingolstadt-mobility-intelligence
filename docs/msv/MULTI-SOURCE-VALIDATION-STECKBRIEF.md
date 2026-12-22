# Projektsteckbrief: Quellenabgleich von Fahrplandaten (Multi-Source Validation 3.4)

> **Nachtrag vom 14.12.2026** · [M1 · Methode und Reproduktion](M1-NEUBURG.md) gilt für beide DELFI-Ausgaben. Von 155 Einträgen waren alle 121 Treffer bereits parallel gelistet. Kein erstmals beobachtetes Ziel in der Kohorte. 33 ohne Zielprofil und ein unzureichendes Profil bleiben offen.


**Fragestellung:** Stimmen die Sollfahrpläne verschiedener Datenlieferanten für die Region Ingolstadt überein?
Wo weichen sie rund um den Fahrplanwechsel ab, und welche Abweichungen sind Datenzuordnung, Lieferlücke oder
echte Fahrplanänderung?

**Daten:** fünf veröffentlichte GTFS-Quellstände an sechs Betriebstagen (06.–19.12.2026), Fahrplanwechsel am
13.12.2026 (`sources`, `meta.analysis_dates`, `meta.change_date` in `dashboard/msv/msv.json`).

- DELFI in zwei Ständen
- GTFS.de
- MVV-Regionalbus
- AVV

Der VGI-Direktfeed ist von der Veröffentlichung ausgeschlossen (`meta.excluded_sources`).

Grundlage sind nur Sollfahrpläne, keine Ist-Daten.

**Vorgehen:**

1. Der Pilot gleicht Haltestellen, Linien und Fahrten über Identitätsstufen ab (sicher, wahrscheinlich, offen).
2. Er wendet zehn Prüfregeln an. Jeder Befund trägt Quelle, Tag, Vergleichsart und Belege.
3. Die Web-App zeigt einen geprüften Auszug: Die Prüfsummen werden gegen das Pilotmanifest abgeglichen, und ein
   neuer Export ist byte-gleich reproduzierbar.

**Ergebnisse (Auszug):**

- **39 Vergleichspaare und 818 Prüfhinweise** (`meta.comparisons`, `meta.findings_total`): Die Hinweise sind nach
  Regel und Ursache transparent klassifiziert, ohne Gesamt-Score. Die ältere Pilotvariante mit VGI-Direktfeed
  (48 Paare, 1.140 Hinweise, `meta.pilot_totals`) ist ausgeschlossen und nicht Teil dieser Ergebnisse.
- **Neuburg-Schrobenhausen** · 78,1 % Wiederfunde je Ausgabe. Die 121 Kreisprofile waren schon am 07.12. unter den Agencies 13086 und 14577 parallel gelistet. Ob sich der reale Betrieb änderte, bleibt offen. Fallzahlen nicht addieren.
- **Linie 664:**
  - **Verlängerung:** Die amtlich angekündigte Verlängerung ist in zwei Quellen sichtbar (3 → 71 Fahrten).
  - **Kein ID-Abgleich:** Der MVV-Feed wechselt gleichzeitig die Routen-ID, ein reiner ID-Abgleich würde scheitern.
  - **Exportabdeckung:** Ältere Stände ohne Einträge nach dem Wechsel sind eine Frage der Exportabdeckung, nicht
    des Betriebs.
- **Revisionsbefund:** Zwei DELFI-Stände unterscheiden sich am selben Tag um 147 Fahrten (Paar `delfi_nov` →
  `delfi_dec` am 14.12.: 3.571 und 3.718 Fahrten). Eine Änderung zwischen
  Feedständen ist kein zeitlicher Angebotswechsel.

**Einsatz in der Praxis:** Das Vorgehen passt zu Aufgaben in Datenmanagement, Datenqualität und Verkehrscontrolling.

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
- Das AVV-ZIP ist an keinem Analysetag gültig.
- Es ist eine Momentaufnahme von sechs Tagen.
- Der VGI-Direktfeed ist wegen ungeklärter Nutzungsbedingungen nicht enthalten.
