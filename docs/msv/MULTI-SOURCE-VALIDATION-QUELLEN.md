# Quellenübersicht Multi-Source Validation 3.4

Grundlage: `QUELLENREGISTER.csv` und `results/feed-metadata.json` des Piloten, übernommen in
`dashboard/msv/msv.json`. Alle Quellen sind veröffentlichte **Sollfahrpläne** im GTFS-Format. Ist-Daten werden
nicht verwendet.

| Quelle | Herausgeber | Umfang | Gültigkeit laut Inhalt | Feedversion | Pickup-Angabe | Lizenz (laut Register) | SHA-256 (Anfang) |
|---|---|---|---|---|---|---|---|
| DELFI, Stand November | DELFI e.V. | bundesweit, regional zugeschnitten | 07.11.2026 – 31.03.2027 | 2026-11-21T15:56:04 | nein | CC BY, Namensnennung DELFI e.V. | `68d8e3a2af1eabd0` |
| DELFI, Stand Dezember | DELFI e.V. | bundesweit, regional zugeschnitten | 21.11.2026 – 31.03.2027 | 2026-12-05T16:18:04 | ja | CC BY, Namensnennung DELFI e.V. | `f277cab6db83ff8c` |
| GTFS.de | gtfs.de, Daten von DELFI e.V. | bundesweit, regional zugeschnitten | 05.12.2026 – 04.01.2027 | latest-free | nein | CC BY 4.0 | `44726700bdc3051e` |
| VGI-Direktfeed | Verkehrsverbund Großraum Ingolstadt AöR | Verbundausschnitt VGI | 14.12.2025 – 12.12.2026 | 2026-12-08 | ja | CC BY-SA 3.0 DE laut VGI; verlinkte INVG-Bedingungen §5(3) zusätzlich nicht-kommerziell | `4d0d75f15e18015e` |
| MVV-Regionalbus | Münchner VerkehrsVerbund (MVV) | MVV-Regionalbusse | 01.12.2026 – 31.03.2027 | 20261210 | ja | CC BY laut MVV | `92a8686b24bcdf59` |
| AVV-Download | (im Feed nicht angegeben) | AVV-Regionalbusse | 15.12.2024 – 31.12.2025 (aus dem Inhalt erschlossen) | (im Feed nicht angegeben) | ja | CC BY 4.0 laut vom AVV verlinkter Lizenz | `56149a67dc2a5911` |

## Hinweise zur Vergleichbarkeit

- **DELFI und GTFS.de** haben dieselbe Herkunft. Sie zählen nicht als unabhängige Bestätigung derselben
  Ursprungsdaten.
- **VGI-Direktfeed:** nur für die drei Analysetage vor dem Wechsel gültig. Danach sind Mengen und Quoten
  unbekannt (`null`).
- **AVV-ZIP:** an allen sechs Analysetagen außerhalb seiner Inhaltsgültigkeit. Die Quelle ist registriert, liefert
  aber keine vergleichbaren Werte.
- **MVV:**
  - Er enthält keine nutzbaren Linienverläufe (Shapes).
  - Die angezeigte Prüfziffer ließ sich weder als MD5 noch als SHA-1 bestätigen. Das ist der eine Befund
    `SOURCE_VERSION_MISMATCH`.
- **Ältere Stände ohne Pickup-Angabe:** Ältere DELFI-Stände und GTFS.de enthalten keine Pickup-Angabe. Reguläre
  Abfahrten sind dort unbekannt.
- **VGI-Nutzungsbedingungen:** Für eine öffentliche oder kommerzielle Nutzung über den Bewerbungs- und
  Analysezweck hinaus müssen sie geklärt werden. Das ist eine offene Entscheidung aus der Pilotübergabe.

## Weitere Belegarten im Piloten

Amtliche Ankündigungen und Linienfahrpläne als PDF, z. B. zur Linie 664 (Landkreise Freising und Pfaffenhofen)
und zur Linie 400 (VGI). Diese Dokumente bleiben getrennte Ankündigungs- und Sollbelege. Sie sind nicht
maschinell abgetippt und nicht Teil des Exports.

## Prüfsummen der gelesenen Pilotdateien

`msv_export.py` gleicht jede Datei vor dem Lesen mit dem `SHA256SUMS.txt` des Piloten ab. Die Werte stehen in
`meta.input_sha256` und betreffen diese zehn Dateien:

- `comparison-matrix.json`
- `source-day.json`
- `migration.json`
- `case-lines.json`
- `findings.json`
- `feed-metadata.json`
- `run.json`
- `tests.txt`
- `QUELLENREGISTER.csv`
- `rules.py`

Am 13.12.2026 stimmten alle 36 Manifesteinträge des Piloten.
