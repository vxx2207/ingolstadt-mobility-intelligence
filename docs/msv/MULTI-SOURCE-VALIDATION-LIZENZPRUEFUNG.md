# Multi-Source Validation 3.4: Lizenz-, Herkunfts- und Compliance-Prüfung

Stand: 13.12.2026. Das ist eine fachliche Prüfung der veröffentlichten Bedingungen, keine Rechtsberatung. Die
Entscheidung über eine Veröffentlichung liegt beim Projektinhaber.

## Ergebnis in Kürze

| Punkt | Befund | Maßnahme |
|---|---|---|
| Herkunft der VGI-Direktfeed-Daten | Offizieller Download `https://www.vgi.de/FileServlet?gtfs=true`, Seite „GTFS-Daten“. Abgerufen am 12.12.2026 (HTTP 200, GET), 12.567.056 Bytes, SHA-256 `4d0d75f15e18015e…`, Feedversion 2026-12-08, Gültigkeit 14.12.2025–12.12.2026 (Pilot-Quellenregister) | Herkunft ist nachvollziehbar belegt. Das Roh-ZIP liegt nur lokal im Pilotordner (`.local/downloads/`), nicht im Repository |
| Bedingungen VGI/INVG | Die Nutzungsbedingungen des OpenData-Service (`https://www.vgi.de/Nutzungsbedingungen_GTFS`, am 13.12.2026 gelesen, ohne Datum oder Version) stellen die Fahrplandaten in §5 Abs. 3 unter CC BY-SA 3.0 DE „als Open Data zur nicht kommerziellen Nutzung“ bereit. Abgeleitete Auszüge regeln sie nicht. §6 schließt die Gewähr aus, §7 schließt die Markennutzung ohne Zustimmung aus | Siehe öffentliche Fassung unten. Die nicht kommerzielle Nutzung ist erfüllt: unabhängiges, nicht kommerzielles Analyseprojekt. Die Wechselwirkung von CC BY-SA und dem Zusatz „nicht kommerziell“ bleibt offen |
| Weitere Quellen | DELFI CC BY (Namensnennung DELFI e.V.), GTFS.de CC BY 4.0, MVV CC BY (Namensnennung mit Abrufdatum und Feedversion), AVV CC BY 4.0 | Namensnennung in Datei und Oberfläche |
| Inhalt von `msv.json` vor der Bereinigung | Aus VGI abgeleitet: 6 Quelle-Tag-Profile, 9 Vergleichspaare, 4 Einzelbefunde (davon 1 mit 2 rohen VGI-Fahrt-IDs), 6 Gruppen ungeklärter Zuordnungen (318 Befunde, mit Beispiel-IDs), 1 Falllinie (Linie 400 mit Routen-ID und 6 Haltestellennamen), 1 Registereintrag. **Ohne Lizenzangabe und ohne Namensnennung** | Bereinigt (siehe unten) |
| Pilotempfehlung | Die Pilotübergabe (`INTEGRATION.md`) nimmt „unklare VGI-Weitergabe“ ausdrücklich aus der Integration aus und empfiehlt, die Nutzungsbedingungen zu klären | Die öffentliche Fassung ist datensparsam und eindeutig gekennzeichnet. Eine Fassung ganz ohne VGI liegt als Alternative bereit |
| Persönliche Daten | keine; keine Pfade, Namen oder E-Mail-Adressen in Export, Dokumentation oder Tests | – |
| Pilot-Originaldateien | unverändert (36 von 36 Prüfsummen) | – |

## Öffentliche Fassung (Standard von `scripts/msv_export.py`)

1. **Lizenz der Datei:** CC BY-SA 3.0 DE, weil sie aus dem VGI-Feed abgeleitete Werte enthält (Weitergabe unter
   gleichen Bedingungen). Die CC-BY- und CC-BY-4.0-Anteile sind mit Namensnennung darin zulässig.
2. **Namensnennung aller sechs Quellen** mit Stand und Lizenz in `meta.licence.attributions`. Die Ansicht zeigt sie
   im Bereich „Quellen und Methodik“ und als Kurzhinweis im Überblick.
3. **Datensparsamkeit:** Keine rohen VGI-Fahrt-, Objekt- oder Routen-IDs und keine VGI-Haltestellennamen. Mengen und
   Prüfhinweise bleiben vollständig: 48 Paare, 1.140 Hinweise. Die Fallstudien Neuburg-Schrobenhausen und 664
   stützen sich auf DELFI und MVV, nicht auf VGI.
4. **Unabhängigkeit:** Der Hinweis lautet: unabhängiges Analyseprojekt, keine Billigung der Verbünde, keine Marken,
   keine Gewähr.
5. **Hinweis auf die nicht kommerzielle Bereitstellung** der VGI/INVG-Daten in Datei und Oberfläche.

Die unbereinigte interne Fassung entsteht nur mit `--internal`. Sie ist markiert (`meta.variant = "internal"`) und
nicht die committete Datei.

**Alternative ohne VGI-Anteile** (`--exclude-source vgi`):

- **Umfang:** 39 Vergleichspaare und 818 Prüfhinweise. Die Pilotsummen 48 und 1.140 werden ausgewiesen.
- **Lizenz der Datei:** CC BY 4.0.
- **Fallstudien:** unverändert.

Sie ist die Wahl, falls die Bedingungen von VGI/INVG keine öffentliche Weitergabe abgeleiteter Daten zulassen sollten.

## Saubere Git-Historie

Die internen Commits `8b8544f` und `2700408` auf `feature/multi-source-validation-3.4` enthalten die unbereinigte
`msv.json` mit rohen VGI-Kennungen. Sie bleiben **lokal**: Branch und Backup `backup/multi-source-3.4-2700408`
sowie das Bundle unter `Desktop\Ingomobility\Sicherung-2026-12-13`.

Für eine Veröffentlichung gibt es einen eigenen Branch `public/multi-source-validation-3.4`. Er besteht aus genau
einem Commit auf `main` mit dem bereinigten Endstand, ohne die interne Historie. Er ist noch nicht gepusht.

## Entscheidung des Projektinhabers (13.12.2026)

**Veröffentlicht werden soll die bereinigte, vollständige Fassung mit VGI-Direktfeed. Die verbleibende
lizenzrechtliche Unsicherheit ist akzeptiert.**

| Anforderung | Umsetzung |
|---|---|
| Alle 48 Vergleichspaare und 1.140 Prüfhinweise erhalten | erfüllt (`meta.comparisons` 48, `meta.findings_total` 1.140, Tests) |
| Keine rohen VGI-Fahrt-IDs und keine unnötigen Rohdatenauszüge | erfüllt: Für VGI-Anteile sind Fahrt-, Objekt- und Routen-IDs, Richtungs-IDs, Haltestellennamen und Beispiel-IDs ungeklärter Zuordnungen entfernt. Das Roh-ZIP ist nicht im Repository. Test `test_public_version_…` prüft das |
| Quellenangaben, Lizenzhinweise, Namensnennung | `meta.licence.attributions` für alle sechs Quellen (Stand, Abruf, Lizenz). Die Ansicht zeigt sie unter „Quellen und Methodik“, der Überblick hat einen Kurzhinweis. Das Quellenregister enthält Lizenz und Lizenz-URL je Quelle |
| Unabhängigkeit und nicht monetarisierter Charakter | `meta.licence.no_endorsement` und `meta.licence.not_monetised` („keine Werbung, keine Bezahlfunktionen, keine Einnahmen, kein Verkauf der Daten“). Beides steht in Datei und Oberfläche |
| Lizenzunsicherheit transparent | dieser Bericht, `meta.licence.uncertainty` und ein eigener Absatz „Offene Lizenzfrage“ in der Oberfläche. Auf Hinweis der Datenanbieter werden die VGI-Anteile entfernt |
| Rückfallstand ohne VGI | lokaler Branch `fallback/multi-source-3.4-ohne-vgi` (39 Paare, 818 Hinweise, CC BY 4.0) mit grünen Tests, dazu eine Kopie der Datei und ein Bundle unter `Desktop\Ingomobility\Sicherung-2026-12-13`. Nicht zur Veröffentlichung |
| Nur der bereinigte Branch zur Veröffentlichung | `public/multi-source-validation-3.4`: ein Commit auf `main`, ohne interne Historie. Noch nicht gepusht |

**Bleibt offen:** Der Begriff „nicht kommerziell“ ist in den Bedingungen nicht definiert. Das betrifft auch die
Nutzung als Arbeitsprobe in einer Bewerbung. Eine Rückfrage beim VGI bzw. bei der INVG würde die Unsicherheit
beseitigen.
