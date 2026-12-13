# Reporting Center: Kennzahlen

Jede Kennzahl im Bericht stammt aus einem vorhandenen Export und wird in
`dashboard/assets/js/report/metrics.js` berechnet. Datentyp-Kennzeichen wie in der
übrigen Anwendung: **Soll** (Sollfahrplan), **Messwert** (amtliche Statistik),
**Modell** (Regelrechnung aus Einwohnern und Fahrplan), **Abgeleitet** (Einstufung durch Ingobility).

## Grundsätze

- **Bevölkerungsgewichtet.** Quoten größerer Gebiete entstehen aus Absolutwerten:
  `100 − Σ ohne ausreichende Versorgung / Σ Einwohner`. Es wird nie ein Mittelwert von
  Gemeinde- oder Kreisquoten gebildet. Test: synthetischer Fall, in dem beide Rechenwege
  um mehr als 5 Prozentpunkte auseinanderliegen.
- **Keine Doppelzählung.** Jede Person liegt in genau einer 100-m-Zensuszelle und einer
  Gemeinde. Die Einwohner der Gemeinden ergeben exakt die Kreise, die Kreise exakt das
  VGI-Gebiet (493.986).
- **Kein Nullwert ohne Basis.** Anteile und je-1.000-Werte sind `null` („–“), wenn die
  Bezugsgröße fehlt oder 0 ist. Beispiel: Sonntagsanteil einer Gemeinde ohne Werktagsabfahrt.
- **Werktagskennzahlen bleiben Werktagskennzahlen.** Die Wahl „Samstag“ oder „Sonntag“
  ändert nur Tageskennzahlen (Abfahrten, Linien, je-1.000-Werte, Erschließung am Tag,
  Fußweg am Tag). Die Versorgungsquote bleibt der Werktagswert und heißt „(Mo–Fr)“.
- **Luftlinie und Fußweg getrennt.** Versorgungsquote und Erschließung nutzen Luftlinien-
  Radien. Die Fußwegkennzahl stammt ausschließlich aus dem OSM-Netzmodell; die Luftlinien-
  felder des Erreichbarkeitsexports (`air_*`) liest das Reporting nicht.

## Kennzahlen

| Kennzahl | Formel | Quelle | Typ | Filter |
|---|---|---|---|---|
| Versorgungsquote (Mo–Fr) | Anteil Einwohner mit ausreichend bedienter Haltestelle im NVP-Radius | `einwohner`, `kreise.bev_*`, `gemeinden.*_nvp` | Modell | nur Gebiet |
| Erschließung (Mo–Fr) | Anteil Einwohner im Radius einer am Werktag bedienten Haltestelle | wie oben, `anteil_erschlossen_pct_nvp` | Modell | nur Gebiet |
| Einwohner ohne ausreichende Versorgung | Σ `ohne_ausreichende_haltestelle_nvp` | wie oben | Modell | nur Gebiet |
| Erschlossen am Verkehrstag | `anteil_bedient_pct_<tag>` | wie oben | Modell | Gebiet, Tag |
| Haltestellenabfahrten | Σ `dep_<tag>` der Haltestellen des Gebiets | `haltestellen` | Soll | Gebiet, Tag |
| Linien | Anzahl `route_id` mit Fahrten am Tag, die eine Haltestelle des Gebiets bedienen; VGI-Werktag = `kpis.n_lines_werktag` | `linien`, `haltestellen.linien` | Soll | Gebiet, Tag |
| Abfahrten je 1.000 Einwohner | Abfahrten des Tages × 1.000 / Einwohner im Zensusgitter | wie oben | Soll, abgeleitet | Gebiet, Tag |
| Sonntagsangebot | Sonntags- / Werktagsabfahrten derselben Haltestellen | `haltestellen` | Soll, abgeleitet | Gebiet |
| Haltestellen mit Versorgungsdefizit | `unter_grenzwert` + `keine_abfahrt` (Werktag, Leitlinie 1998) | `haltestellen.klasse_key` | abgeleitet | Gebiet |
| Fußweg ≤ 10 min | bestätigt `ok_75_10 / population`, Obergrenze `(ok_75_10 + unk_75_10) / population`, 4,5 km/h | `acc/acc.json areas` | Modell | Gebiet, Tag |
| Datenqualität | Anzahl Regeln je Status, Regeln mit Befund nach Schweregrad | `dq/dq.json` | abgeleitet | – (VGI) |
| Abweichung VGI | Gebietsquote − VGI-Quote in Prozentpunkten | wie Versorgungsquote | Modell | Gebiet |

Gebietszuordnung: Kreissummen der Haltestellen und Abfahrten nach Haltestellenkennung
(`haltestellen.kreis`), wie in der übrigen Anwendung. Gemeindewerte nach Gemeindefläche
(`haltestellen.ags`). Im Landkreisbericht steht ein Abgleich beider Summen, z. B. Neuburg-
Schrobenhausen: 414 Haltestellen / 13.662 Werktagsabfahrten nach Kennung, 415 / 13.681 nach
Fläche. Die Differenz entsteht durch Haltestellen nahe der Kreisgrenze.

## Bevölkerungsstand (Befund der Kennzahlenprüfung)

Der Export enthält zwei Einwohnerzahlen:

| Feld | Stand | Verwendung im Export |
|---|---|---|
| `bev_einwohner_zensus`, `einwohner_zensus` | Zensus 2022, 15.05.2022 (100-m-Gitter) | alle Quoten; `gemeinden.abfahrten_werktag_je_1000_ew` |
| `kreise.einwohner` | amtlich, 31.12.2025 (Basis Zensus 2022) | `kreise.abfahrten_werktag_je_1000_ew` |

Die vorhandenen je-1.000-Felder nutzen damit je nach Ebene eine andere Basis
(Kreis Ingolstadt: 236,9 je 1.000 nach amtlicher Zahl, 244,4 nach Zensusgitter).
Das Reporting rechnet deshalb alle je-1.000-Werte selbst und einheitlich mit dem
Zensusgitter und weist den Stand in Kennzahl, Spaltentitel und Methodik aus. Die amtliche
Einwohnerzahl erscheint nur ergänzend mit eigenem Stand. Ein Test sichert, dass der Bericht
die beiden Basen nicht vermischt.

## Prüfregeln

| Regel | Ebene | Auslöser | Schwelle | Grundlage |
|---|---|---|---|---|
| PR-01 Erschließung unter 80 % | alle | Erschließung < 80 % (Gemeinde) bzw. Gemeinden darunter | 80 % | Leitlinie 1998 (Projektmethodik) |
| PR-02 Versorgung unter übergeordnetem Gebiet | Kreis, Gemeinde | Quote ≤ übergeordnetes Gebiet − 5 Pp. | −5 Pp. | Projektschwelle |
| PR-03 Geringes Sonntagsangebot | alle | Sonntagsabfahrten < 25 % des Werktags | 25 % | Projektschwelle |
| PR-04 Haltestellen unter Grenzwert | alle | mindestens eine Haltestelle | – | Leitlinie 1998 |
| PR-05 Haltestellen ohne Werktagsabfahrt | alle | mindestens eine Haltestelle | – | Leitlinie 1998 |
| PR-06 Fußwegerreichbarkeit ungeklärt | alle | ungeklärter Anteil > 10 % | 10 % | Projektschwelle |
| PR-07 Kritische Datenqualitätsauffälligkeit | VGI | Regel mit Schweregrad „kritisch“ und Befund | – | Data Quality Center |

Jede Empfehlung trennt **Beobachtung** (gemessener oder modellierter Sachverhalt),
**Prüfempfehlung** und **vor einer Entscheidung erforderlich** (fehlende Nachfrage-,
Kosten- oder Ortsdaten). Keine Regel behauptet, eine Angebotsausweitung sei wirtschaftlich.
Projektschwellen sind als solche gekennzeichnet und keine amtlichen Grenzwerte.

## Was das Reporting ausdrücklich nicht ausweist

- Fahrgastzahlen, Auslastung, Einnahmen, Kosten oder Wirtschaftlichkeit (keine Daten).
- Pünktlichkeit oder bestätigte Ist-Fahrten (nur Sollfahrplan; die Echtzeitmomentaufnahme
  ist kein Berichtsbestandteil).
- Szenarioergebnisse als Betriebsentwicklung (der Szenario-Wirkungsbericht ist vorbereitet,
  aber nicht freigeschaltet).
- Mutmaßliche Lieferlücken als Angebotskürzung: DQ-F11 erscheint als Verdacht mit
  ausdrücklichem Hinweis.
