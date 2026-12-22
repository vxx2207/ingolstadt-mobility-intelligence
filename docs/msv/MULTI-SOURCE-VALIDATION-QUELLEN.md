# Quellenübersicht Multi-Source Validation 3.4

> **Nachtrag vom 14.12.2026** · [M1 · Methode und Reproduktion](M1-NEUBURG.md) gilt für beide DELFI-Ausgaben. Von 155 Einträgen waren alle 121 Treffer bereits parallel gelistet. Kein erstmals beobachtetes Ziel in der Kohorte. 33 ohne Zielprofil und ein unzureichendes Profil bleiben offen.


Grundlage: `QUELLENREGISTER.csv` und `results/feed-metadata.json` des Piloten, übernommen in
`dashboard/msv/msv.json` (`sources[]` mit `window`, `feed_version`, `pickup_available`, `archive_sha256` und
`register.lizenz`). Alle Quellen sind veröffentlichte **Sollfahrpläne** im GTFS-Format. Ist-Daten werden nicht
verwendet.

Die öffentliche Fassung enthält fünf Quellstände. Der VGI-Direktfeed gehörte zu einer älteren Pilotvariante und ist
ausgeschlossen (`meta.excluded_sources = ["vgi"]`). Er liefert keinen Wert in dieser Veröffentlichung.

| Quelle | Herausgeber | Umfang | Gültigkeit laut Inhalt | Feedversion | Pickup-Angabe | Lizenz (laut Register) | SHA-256 (Anfang) |
|---|---|---|---|---|---|---|---|
| DELFI, Stand November | DELFI e.V. | bundesweit, regional zugeschnitten | 07.11.2026 – 31.03.2027 | 2026-11-21T15:56:04 | nein | CC BY, Namensnennung DELFI e.V. | `68d8e3a2af1eabd0` |
| DELFI, Stand Dezember | DELFI e.V. | bundesweit, regional zugeschnitten | 21.11.2026 – 31.03.2027 | 2026-12-05T16:18:04 | ja | CC BY, Namensnennung DELFI e.V. | `f277cab6db83ff8c` |
| GTFS.de | gtfs.de, Daten von DELFI e.V. | bundesweit, regional zugeschnitten | 05.12.2026 – 04.01.2027 | latest-free | nein | CC BY 4.0 | `44726700bdc3051e` |
| MVV-Regionalbus | Münchner VerkehrsVerbund (MVV) | MVV-Regionalbusse | 01.12.2026 – 31.03.2027 | 20261210 | ja | CC BY laut MVV | `92a8686b24bcdf59` |
| AVV-Download | (im Feed nicht angegeben) | AVV-Regionalbusse | 15.12.2024 – 31.12.2025 (aus dem Inhalt erschlossen) | (im Feed nicht angegeben) | ja | CC BY 4.0 laut vom AVV verlinkter Lizenz | `56149a67dc2a5911` |

## Hinweise zur Vergleichbarkeit

- **DELFI und GTFS.de** haben dieselbe Herkunft. Sie zählen nicht als unabhängige Bestätigung derselben
  Ursprungsdaten.
- **AVV-ZIP:** an allen sechs Analysetagen außerhalb seiner Inhaltsgültigkeit. Die Quelle ist registriert, liefert
  aber keine vergleichbaren Werte.
- **MVV:**
  - Er enthält keine nutzbaren Linienverläufe (Shapes).
  - Die angezeigte Prüfziffer ließ sich weder als MD5 noch als SHA-1 bestätigen. Das ist der eine Befund
    `SOURCE_VERSION_MISMATCH`.
- **Ältere Stände ohne Pickup-Angabe:** Ältere DELFI-Stände und GTFS.de enthalten keine Pickup-Angabe. Reguläre
  Abfahrten sind dort unbekannt.
- **VGI-Direktfeed:** wegen ungeklärter Nutzungsbedingungen ausgeschlossen. Die Rechtsfrage ist in
  `LICENSE-REVIEW.md` als offen geführt.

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

Am 13.12.2026 stimmten alle 36 Manifesteinträge des Piloten. Diese Zahl stammt aus dem Pilotmanifest und steht
nicht in `msv.json`; sie ist hier nicht nachprüfbar.

## M1 · DELFI e.V., CC BY

Die regionalen Fahrplanauszüge vom 23.11. und 05.12.2026 werden jeweils für den 07.12. und 14.12.2026 separat ausgewertet. Das gespeicherte Kreisfeld begrenzt die Aussage räumlich. Manifest und Prüfsummen stehen im M1-Nachweis.
