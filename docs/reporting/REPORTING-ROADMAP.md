# Reporting Center: Roadmap

Freigeschaltet sind nur Berichtstypen, die vollständig implementiert und validiert sind.
Vorbereitete Typen stehen in `dashboard/assets/js/report/config.js` mit `status: 'planned'`.
Die Oberfläche bietet sie nicht an, und ein Link auf einen vorbereiteten Typ endet in
einer Fehlermeldung statt in einem anderen Bericht.

## Verfügbar (3.1)

| Typ | Gebiet | Inhalt |
|---|---|---|
| Managementbericht | VGI-Gebiet | Kennzahlen, Verkehrstagsvergleich, regionale Unterschiede, schwächste Gemeinden, Datenqualitätsbefunde, Prüfempfehlungen |
| Landkreisbericht | Kreis oder Stadt Ingolstadt | Einwohner, Haltestellen, Abfahrten je Verkehrstag, je 1.000 Einwohner, Versorgungsquote, Gemeinderanking, Versorgungslücken, Vergleich mit dem Gesamtgebiet |
| Gemeindesteckbrief | Gemeinde | Einwohner, Haltestellen, Werktags- und Wochenendangebot, Erschließung, Fußwegerreichbarkeit mit ungeklärten Fällen, Vergleich mit Kreis und Region, Prüfempfehlungen |

## Vorbereitet

| Typ | Datengrundlage (vorhanden) | Offene Punkte vor der Freischaltung |
|---|---|---|
| Linienqualitätsbericht | `linien` (Takt, Lücken, Betriebszeiten je Tag), `profile` | Auswahl Linie/Richtung in der Konfiguration; Regeln für Taktlücken aus `lineFlags()` übernehmen; Abgrenzung Linie gegen Linienrichtung im Text |
| Wochenendversorgungsbericht | `haltestellen.dep_*`, `anteil_bedient_pct_*`, Fußweg je Tag | Bericht über alle Kreise mit Samstag/Sonntag-Vergleich; Abstimmung, ob der Bericht eine eigene Projektschwelle braucht |
| Datenqualitätsbericht | `dq/dq.json`, `dq/history.json` | Befundtabellen je Kategorie mit Kürzung großer Listen; Verlauf erst bei mehreren Lieferungen aussagekräftig |
| Szenario-Wirkungsbericht | Simulator-Szenarien (lokal gespeichert, JSON) | Übergabe eines Szenarios an das Reporting; durchgehende Kennzeichnung „Simulation“, getrennt von Ist- und Solldaten |
| Fahrplanwechsel-Sonderbericht | `tt/tt.json` | Lieferlücken-Verdacht und unsichere Zuordnungen als eigene Spalten; keine Darstellung als Angebotskürzung |

## Integration mit dem Excel/BI-Toolkit (Codex)

Das Reporting liefert keine XLSX-Dateien. Die Schnittstelle `workbookTables()` im Format
`ingobility-report-tables` 1.0.0 enthält je Berichtstabelle ein Blatt mit typisierten
Spalten, Rohwerten und den Berichtsmetadaten (Typ, Konfiguration, Erstellungszeit,
Datenstände) und ist in der Oberfläche als „Tabellen-Schnittstelle (JSON)“ herunterladbar.
Das Toolkit kann diese Datei unmittelbar in Arbeitsblätter übersetzen.

## Weitere Schritte

1. Nach Abschluss der Release-Abnahme von 3.0 den Branch auf den gemergten `main` heben
   und die Tests erneut ausführen (siehe REPORTING-VALIDATION.md).
2. Linienqualitäts- und Wochenendversorgungsbericht als nächste Typen, da ihre Daten
   bereits vollständig im Hauptexport liegen.
3. Seitenzahlen im PDF: die Kopf- und Fußzeilen des Browserdrucks sind browserabhängig;
   eine eigene Seitennummerierung ist mit CSS Paged Media in Chromium nicht zuverlässig.
