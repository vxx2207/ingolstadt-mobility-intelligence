# Beispielberichte Reporting Intelligence 3.1

> **20.12.2026 · Stand 4.0.0.** Datendateien, PDFs und Screenshots stammen aus einem gemeinsamen Lauf von `scripts/report_examples.mjs`; die Erstellungszeit steht in der jeweiligen README. Gegenüber dem Stand vom 14.12.2026 hat sich keine Zahl geändert, nur Erstellungszeit und Oberflächentexte. Die PDF-Seiten wurden nur stichprobenartig angesehen. Siehe [Bezugsnachweis](../VG250-NACHWEIS.md).

Datendateien erzeugt mit `node scripts/report_examples.mjs` aus den Datenexporten im Repository. Die Datendateien
(`bericht.json`, `tabellen.json`, `*.csv`) stammen aus derselben Reporting Engine wie die Downloads
in der Anwendung. Das PDF druckt Chromium aus der Anwendung (Druckstil, A4), der Screenshot zeigt die
Bildschirmansicht bei 1920 × 1080. Jeder Ordner enthält eine README mit Konfiguration, Datenständen,
Kennzahlen samt Herkunft und den regelbasierten Prüfempfehlungen.

| Ordner | Bericht | Gebiet | Verkehrstag | Warum dieses Beispiel |
|---|---|---|---|---|
| [01-vgi-gesamt](01-vgi-gesamt/) | Managementbericht | VGI-Gebiet (68 Gemeinden) | Werktag | Gesamtbild für die Geschäftsführung, mit Datenqualitätsbefunden |
| [02-stadt-ingolstadt](02-stadt-ingolstadt/) | Bericht kreisfreie Stadt | Ingolstadt | Werktag | Oberzentrum; Lücken auf Haltestellenebene, da nur eine Gemeinde |
| [03-landkreis-neuburg-schrobenhausen](03-landkreis-neuburg-schrobenhausen/) | Landkreisbericht | Lkr. Neuburg-Schrobenhausen | Sonntag | Geringstes Sonntagsangebot (3,2 % des Werktags) |
| [04-gemeinde-schweitenkirchen](04-gemeinde-schweitenkirchen/) | Gemeindesteckbrief | Schweitenkirchen | Werktag | Niedrigste Versorgungsquote (20,2 %); Radiusmodell, Grenzwert und Fußwegmodell im Vergleich |

## Datenstände

Fahrplan DELFI-GTFS, Export 05.12.2026 (Stichtage Mo–Fr 01.12., Sa 28.11., So 22.11.2026);
Bevölkerung Zensus 2022 (15.05.2022), amtliche Einwohnerzahl 31.12.2025; Wegenetz OpenStreetMap
10.12.2026; Datenqualitätsprüfung 11.12.2026.

## Formate

- **CSV:** Semikolon, UTF-8 mit BOM, Rohzahlen mit Dezimalpunkt (maschinenlesbar, wie die CSV-Downloads
  der Anwendung). Jede Zeile trägt Bericht, Gebiet, Verkehrstag, Fahrplanstand, Bevölkerungsstand,
  Erstellungszeit und den Hinweis auf Soll- und Modellwerte.
- **bericht.json:** Berichtsmodell (`ingobility-report` 1.0.0), sprachneutral: typisierte Werte und Textschlüssel.
- **tabellen.json:** Tabellen-Schnittstelle (`ingobility-report-tables` 1.0.0) für Excel/BI: ein Blatt je
  Tabelle mit typisierten Spalten.
