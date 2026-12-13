# Prüfung der vier Beispiel-PDFs (Reporting 3.1, Stand 7e29e11)

Am 13.12.2026 wurden die vier PDFs Seite für Seite visuell und inhaltlich geprüft:

| Bericht | Seiten |
|---|---|
| 01 VGI gesamt | 4 |
| 02 Stadt Ingolstadt | 4 |
| 03 Landkreis Neuburg-Schrobenhausen, Sonntag | 6 |
| 04 Gemeinde Schweitenkirchen | 5 |

PR #18 ist unverändert. Die Befunde 1–9 sind auf dem lokalen Branch `fix/reporting-3.1-pdf-qs` korrigiert und die Beispiele neu erzeugt (Abschnitt „Umsetzung“).

## In Ordnung

- **Zahlen:** Alle Werte stimmen mit den Exporten überein.
  - DQ: 44 Regeln, 24 ohne Befund, 18 mit Befund, 2 nicht ausführbar.
  - 329 von 1.635 Haltestellen mit Versorgungsdefizit.
  - Schweitenkirchen: 20,2 %, 76,7 %, 74/6/0 Abfahrten.
  - Neuburg-Schrobenhausen: 83,2 %, 3,2 %, 444 Abfahrten.
- **Datenstände im Kopf:** Fahrplan (Export, Gültigkeit), Stichtage, Zensus, amtliche Einwohnerzahl, OSM, beim VGI-Bericht zusätzlich die DQ-Prüfung.
- **Bevölkerungsbasis:** Zensus 2022 einheitlich, die amtliche Zahl zum 31.12.2025 wird nur ergänzend ausgewiesen. Im VGI-Bericht stehen beide Spalten je 1.000 Einwohner mit Fußnote.
- **Gebietszuschnitt:** Die Differenz 414 und 415 Haltestellen (13.662 und 13.681 Abfahrten) ist in Neuburg-Schrobenhausen erklärt.
- **Quellen und Hinweise:** Zensus/VG250 mit Stand und dl-de/by-2-0, OSM mit ODbL 1.0, Leitlinie 1998 Anhang C, Unabhängigkeitshinweis.
- **Darstellung:** Kein abgeschnittener Text und keine leeren Diagramme.

## Befunde und vorgeschlagene Korrektur

| Nr. | Bericht | Befund | Korrektur (nur Text/Layout, keine neuen Zahlen) |
|---|---|---|---|
| 1 | alle | **Ungeschärfte Fußweg-Obergrenze:** Sie ist korrekt definiert, wird aber nicht als ungeschärft gekennzeichnet. Neuburg-Schrobenhausen am Sonntag: 7,9–94,6 % bei 86,7 % ungeklärt. Die geschärfte Grenze laut Audit wäre 20,8 %. | `rep.kpi.walk`, `rep.cmp.walkUpper` und `rep.def.walk` mit „ungeschärft, zählt alle ungeklärten Einwohner als erreichbar“ ergänzen. Geschärfte Werte erst nach Freigabe der Methodik |
| 2 | 04 | Der Stichtag 01.12.2026 liegt **vor der Verlängerung der MVV-Linie 664**. Das ist nicht gekennzeichnet. | Neue Grenze `rep.lim.stichtag` („Werte gelten nur für die Stichtage; spätere Fahrplanänderungen nicht enthalten“) und ausdrücklicher Hinweis im README von Beispiel 04 |
| 3 | alle | **Keine Abgrenzung zu VGI-Flexi.** Bedarfsverkehr (route_type 715) wird nicht als Abfahrt gezählt, im Export haben alle Kreise `n_halts_only_on_demand` = 0. PR-03 empfiehlt trotzdem „Bedarfsverkehr prüfen“. | Grenze `rep.lim.flexi`, gestützt auf den vorhandenen Text `me.lim.flexi` der Methodikseite |
| 4 | 03 | Die Fußweg-Vergleichszeilen nennen **keinen Verkehrstag**: Die Sonntagswerte stehen ohne „So“ neben „Mo–Fr“-Zeilen. | Tag in den Zeilentext aufnehmen |
| 5 | 01, 03 | Die Spalte „≥ 80 % erschlossen“ beruht auf dem Werktag, steht aber im Sonntagsbericht neben Sonntagsspalten. | `rep.col.meets80` um „(Mo–Fr)“ ergänzen |
| 6 | alle | Die Legende MESSWERT ordnet den Zensus 2022 dem Bayerischen Landesamt zu. Die Gitterdaten stammen von den Statistischen Ämtern des Bundes und der Länder. | Text `dt.mess.long` präzisieren |
| 7 | 01 | **Ganze Seiten verkleinert:** Die breite Gebietsvergleichstabelle (13 Spalten) lässt Chromium den Inhalt auf etwa 7 pt Schrift verkleinern. | Druck-CSS für breite Tabellen anpassen; den Auslöser vorher im Druckmodus messen |
| 8 | 01 | Die Überschrift „Prüfempfehlungen“ mit Einleitung steht am Seitenende, die Karten erst auf der nächsten Seite. | `.rp-sec > h2 + p { break-after: avoid }` |
| 9 | 03 | Ein Legendeneintrag (MODELL) ist über den Seitenumbruch 5/6 geteilt. | `.rp-legend` mit `break-inside: avoid` |
| 10 | 02 | Eine einzelne Tabellenzeile (Peringerstraße) steht allein auf Seite 3. | kosmetisch, optional |
| 11 | 01, 03 | Die gestrichelte Referenzlinie bei 86,6 % schneidet Wertbeschriftungen (83,x %). | kosmetisch, optional |
| 12 | alle | Die DELFI-Lizenz steht als „CC BY“ ohne Version im Originalwortlaut des Exports. Für BKG ist der übliche Quellenvermerk „© GeoBasis-DE / BKG (Jahr)“. | nur Empfehlung: Exporttext unverändert lassen und gesondert prüfen |

## Umsetzung (13.12.2026)

Geändert wurden nur Texte, Beschriftungen und das Druck-CSS. Neue Kennzahlen gibt es nicht.

| Nr. | Umsetzung | Kontrolle im neu erzeugten PDF |
|---|---|---|
| 1 | Kachel, Vergleichszeile, Definition und Gemeinde-Zusammenfassung sagen „ungeschärfte Obergrenze“; die Definition erklärt, warum | alle vier Berichte |
| 2 | Neue Einschränkung `rep.lim.stichtag`. Im README von Beispiel 04: Werktag-Stichtag 01.12.2026, vor der Verlängerung der MVV-Linie 664 zum 13.12.2026 | 04 |
| 3 | Neue Einschränkung `rep.lim.flexi` (Rufbus, VGI-Flexi nur teilweise enthalten, nicht als Abfahrten gezählt) | alle vier |
| 4 | Fußweg-Vergleichszeilen nennen den Verkehrstag (`{day}`, vom Formatierer aufgelöst) | 03: „(Sonntag, Modell)“; 04: „(Werktag, Modell)“ |
| 5 | Spalte „≥ 80 % erschlossen (Mo–Fr)“ | 01, 03 |
| 6 | Legende MESSWERT nennt Zensus (Statistische Ämter) und amtliche Zahl (Landesamt) getrennt | alle vier |
| 7 | Druck: Tabellen ab 12 Spalten mit festem Layout (erste Spalte 17 %), Silbentrennung in Kopfzeilen, kleinere Kopfschrift. Die Seite wird nicht mehr verkleinert (Messung im Druckmodus: Inhaltsbreite = A4-Breite, vorher 969 statt 695 px) | 01: normale Schriftgröße, 6 statt 4 Seiten |
| 8 | Einleitung nach einer Abschnittsüberschrift bleibt mit dem Folgeinhalt zusammen | 01: „Prüfempfehlungen“ steht mit PR-01 auf einer Seite |
| 9 | Legendeneinträge als nicht teilbare Blöcke | 03: Legende nicht mehr geteilt |

Die Befunde 10 bis 12 sind nicht umgesetzt:
- **10 und 11:** kosmetisch.
- **12:** Der Exporttext bleibt im Originalwortlaut.

**Tests:** Berichtsengine 25 von 25, gesamte Python-Suite bestanden, `ruff` ohne Befund.

**Datenartefakte:** JSON, CSV und Tabellen-JSON unterscheiden sich nur im Erstellungszeitpunkt und in den geänderten
Beschriftungen und Einschränkungen; kein Zahlenwert hat sich geändert.

## Browser-Regression vor der Übernahme in PR #18

| Lauf | Ergebnis |
|---|---|
| Gezielte Suite (`E2E_ONLY="report\|language\|deep link\|state\|print\|export\|320 CSS px\|smartphone\|bare URL"`), Chromium und Edge | 112 von 114. Die 2 Fehlschläge waren ein Testfehler: Die Prüfung „area selection“ suchte die KPI-Kachel noch unter der alten Beschriftung „bestätigt–Obergrenze“. Korrigiert, ebenso die Negativprüfung „walking shown as zero“, die sonst ins Leere gelaufen wäre |
| Wiederholung Reporting-Prüfungen und 320 px nach der Korrektur | 22 von 22 |

Die geänderten Tabellen wurden in der Bildschirmansicht geprüft: Desktop 1360 px und mobil 390 px, Deutsch und
Englisch. Die Seite ist nirgends breiter als das Fenster. Breite Tabellen scrollen wie bisher in ihrem Container.

Dabei fiel auf: Durch die längere Zeilenbeschriftung brachen in der Vergleichstabelle auf dem Desktop Werte wie
„83,2 %“ um. Korrigiert: Zahlenzellen brechen nicht mehr um (`.rp-table td.n`). In den PDFs galt das schon vorher.
