# Financial Intelligence 3.2: Umsetzungsplan

Stand: 12.12.2026. Grundlage ist der Finance-Pilot unter
`Desktop\Ingomobility\Ingobility-2.7-Finance-Pilot` (Prüfstand 10.12.2026), gelesen, nicht verändert.
Financial Intelligence bleibt eine **separat vorbereitete Erweiterung**: kein Bestandteil von
Reporting 3.1, keine Freischaltung vor eigener Abnahme.

## 1. Verifizierter Bestand des Piloten

| Angabe der Übergabe | Geprüft in | Ergebnis |
|---|---|---|
| 254 Finanzbeobachtungen | `finanzpaket.json` (`facts`), `finanzdaten.csv` | **254** bestätigt |
| 25 Quellen | `quellenregister.csv`, `sources` | **25** bestätigt (24 lokale PDFs unter `sources/`, 15 MB) |
| 68 Konsistenzprüfungen | `konsistenzpruefung.csv`, `checks` | **68** bestätigt: 58 bestanden, 3 Quellenabweichungen, 3 Planrevisionen, je 1 Rundung, offene Abgrenzung, nicht vergleichbar, Centabweichung |

Weitere Inhalte: 17 Rechtsträger, 7 Evidenzklassen, 18 Zahlungsbeziehungen, 3 Vergaben,
8 Aufteilungsregeln, 6 dokumentierte Datenlücken; Schema `1.0.0`; Build `build_finance.py`
(Standardbibliothek, `Decimal`/Integer-Cent, Abbruch bei fehlgeschlagener Gleichheitsprüfung).

### Datenmodell des Piloten

| Tabelle | Schlüssel | Wesentliche Felder |
|---|---|---|
| `facts` | `fact_id` | `entity_id`, `period_start/_end`, `evidence_class`, `status`, `statement`, `metric_id`, `amount` (Dezimalstring), `amount_minor` (Cent), `source_value/_unit`, `scope`, `rollup_role`, `counterparty_id`, `reconciliation_group`, `reference_year`, `preferred`, `source_id`, `pdf_page`, `printed_page` |
| `sources` | `source_id` | Titel, Herausgeber, Publikations-/Dokument-/Bezugsdatum, Seiten, URL, `sha256` |
| `entities` | `entity_id` | Zweckverband (`zv`), VGI AöR (`aoer`), INVG, SBI, Stadt, vier Landkreise, Bayern, weitere |
| `payment_links` | `flow_id` | `payer_id`, `payee_id`, `amount_fact_id`, `mirror_fact_id`, `type`, `status` |
| `procurement` | Bekanntmachung | Vergabebeobachtungen (TED), Vertrags- oder Rahmenwert |
| `allocation_rules` | `rule_id` | Ebene (Finanzierung, Fahrgeld/EAV), Regelquelle, Version |
| `checks` | `check_id` | Referenz, Beobachtung, Delta, beteiligte `fact_ids` |
| `data_gaps` | `gap_id` | Bereich, benötigte Unterlage, Status, Behandlung |

Evidenzklassen: `abschluss_ist` (99), `haushaltsansatz` (134), `prognose` (9),
`vorlaeufige_abrechnung` (6), `vergabebekanntmachung` (4), `benchmark` (2), `modellannahme` (0).

Zeitliche Abdeckung (Beobachtungen nach Rechtsträger und Jahr): Zweckverband 2021–2026
(Schwerpunkt Umlagen 2025/2026), VGI AöR 2023 (Rumpfjahr) und 2024, INVG und SBI 2024/25
(Geschäftsjahr Oktober bis September), Landkreis Pfaffenhofen 2022–2026, VDV-Benchmark 2023/2024.
**Keine durchgehende Zeitreihe für einen Rechtsträger über mehr als zwei Ist-Jahre.**

## 2. Fachliche Bewertung je Untersuchungsbereich

| Bereich | Vorhanden | Möglich in 3.2 | Nicht möglich (Grund) |
|---|---|---|---|
| Rechtsträger | 17 Einheiten mit Rollen | Rechtsträgerübersicht mit Belegstand je Einheit | – |
| Haushaltsplanung und Ist | Satzungen 2025/26, Jahresrechnung ZV 2024, Abschlüsse AöR, INVG, SBI | getrennte Sichten Plan / Ist mit Status | Plan-Ist-Vergleich gleicher Periode nur für wenige Positionen; ZV-Ist 2025 fehlt (Lücke `zv_later`) |
| Zuschüsse und Umlagen | Umlagen 2025/26 je Zahlstelle und Art, Schlüssel 50 % Einwohner / 50 % Nutzwagen-km, Sonderumlage 365-Euro-Ticket | Umlage nach Zahlstelle und Art, Jahresvergleich 2025/26 | endgültige Festsetzung und Spitzenausgleich nicht belegt |
| Investitionen | Vermögenshaushalt ZV 2025/26, INVG-Investitionsbudget 2025/26, Vergaben | Investitionsübersicht als Plangrößen | Investitions-Ist und Projektzuordnung fehlen; TED Betriebshof ohne nutzbaren Wert (0 €/1 €) |
| Finanzierungsströme | 18 Beziehungen, davon 1 mit beidseitig belegter Gegenbuchung (SBI→INVG 437.121,22 €) | Flussdiagramm mit Belegstatus je Kante | konsolidierte Gesamtsumme: Konsolidierungskreis und Gegenbuchungen fehlen |
| Zeitreihen | 2–3 Perioden je Rechtsträger | kurze Reihen mit Periodenabgrenzung (Rumpfjahr, abweichendes Geschäftsjahr) | Trendaussagen über mehrere Jahre |
| Kostenkennzahlen | Aufwandspositionen der Abschlüsse, ÖDLA-Rechenstand | Strukturkennzahlen je Abschluss (z. B. Personal- und Materialanteil) | Kosten je Fahrzeug- oder Nutzwagen-km: validierte Betriebsleistung je Rechtsträger fehlt; Kosten je Fahrgast: keine Fahrgastzahlen |
| Szenariokosten | Simulator 2.2 rechnet Zusatzleistung, Kostensätze nur als Nutzereingabe | Verweis auf Simulator mit klar getrennten Modellannahmen | belegte Kostensätze je km/Stunde aus VGI-Daten |
| Datenqualitätsregeln | 68 Prüfungen mit Status | Übernahme in eigene DQ-Kategorie `finance` | – |
| Doppelzählungen | Regeln in `INTEGRATION.md` (Mitglied→ZV, SBI↔INVG, Linie 9159, Fahrkartenpool) | erzwungene Rollup-Regeln, Tests mit Eliminierungsfall 437.121,22 € | – |
| Interne VGI-Daten | nicht vorhanden | – | EAV-Ist, Verkäufe, Poolmengen, Linienerlöse, Kostenrechnung, Betriebsleistung je Unternehmen |

## 3. Modulstruktur

Neue Gruppe „Finanzen“ in `modules.json`; jedes Teilmodul zunächst `status: planned`, Freischaltung
einzeln nach Abnahme. Bewertung: **voll** = mit vorhandenen Daten fachlich tragfähig,
**eingeschränkt** = nur Teilansichten, **nicht** = ohne neue Daten nicht seriös.

| Teilmodul | Inhalt | Bewertung |
|---|---|---|
| Executive Finance Dashboard | Kernzahlen je Rechtsträger mit Evidenzklasse und Stand: ZV-Haushalt und Umlage 2025/26, AöR-Umsatz und Ergebnis 2024, INVG-Verlust vor Übernahme 2024/25, offene Lücken | **eingeschränkt** (keine Gesamtsumme über Rechtsträger) |
| Finanzierungsübersicht | Umlage nach Zahlstelle und Art, Schlüsselgrundlagen, Sonderumlage 365-Euro-Ticket, Finanzierungsflüsse mit Belegstatus | **voll** für 2025/26-Plan, Ist nicht belegt |
| Rechtsträgervergleich | Tabellen je Rechtsträger: Periode, Abschlussart, Kernpositionen | **eingeschränkt** (unterschiedliche Perioden und Rechnungsstile: kameral/doppisch) |
| Zeitreihenanalyse | je Rechtsträger verfügbare Perioden mit Periodenkennzeichnung | **eingeschränkt** (2–3 Punkte; keine Trendaussage) |
| Investitionsübersicht | Vermögenshaushalt, Investitionsbudgets, Vergaben mit Wertbasis | **eingeschränkt** (Planwerte und Vergabewerte, kein Ist) |
| Finanzdatenqualität | 68 Prüfungen, Quellenabweichungen, Planrevisionen, 6 Datenlücken | **voll** |
| Quellen und Methodik | Quellenregister mit Seite, Stichtag, Prüfsumme; Evidenzklassen; Rollup-Regeln | **voll** |

Bewusst nicht vorgesehen: Einnahmeaufteilung als Ergebnisrechnung, Kosten je Fahrgast,
Wirtschaftlichkeit von Linien, konsolidierte VGI-Gesamtsumme.

## 4. Datenverträge

### 4.1 Export `dashboard/fin/fin.json` (Format `ingobility-fin` 1.0.0)

```json
{
  "format": "ingobility-fin", "version": "1.0.0",
  "meta": { "pilot_schema": "1.0.0", "checked_on": "2026-12-10", "built": "...", "facts": 254, "sources": 25, "checks": 68 },
  "entities": [{ "id": "zv", "name": {"de": "...", "en": "..."}, "kind": "zweckverband", "fiscal_year": "calendar|oct_sep" }],
  "facts": [{ "id": "...", "entity": "zv", "period": ["2026-01-01", "2026-12-31"], "class": "haushaltsansatz", "status": "vorlaeufige_umlage",
              "metric": "member_levy_total", "label_de": "...", "amount_minor": 659795111, "unit": "EUR", "scope": "einzel",
              "rollup": "summe", "counterparty": "lk_ei", "group": "...", "ref_year": 2026, "preferred": true, "source": "zv26", "page": 12 }],
  "flows": [{ "id": "...", "payer": "sbi", "payee": "invg", "fact": "...", "mirror": "...", "type": "gewinnabfuehrung", "status": "bilanzieller_spiegel" }],
  "procurement": [], "rules": [], "checks": [], "gaps": [], "sources": [{ "id": "...", "title": "...", "url": "...", "sha256": "...", "reference_date": "..." }]
}
```

Regeln: Beträge ausschließlich als Integer-Cent (`amount_minor`), Anzeige erst im Frontend;
`null` nur für fehlende Werte, explizite Null bleibt 0; keine lokalen PDF-Pfade im Export
(nur URL und Prüfsumme); `preferred` steuert die Standardsicht, nie die Summenbildung.

### 4.2 Aggregationsvertrag (verbindlich, getestet)

- Summen nur über `rollup in {position, detail}` **oder** `summe`, nie gemischt (Schutz vor Doppelzählung).
- Je Jahr und Zweck genau eine Sicht: Gesamtumlage **oder** Mitgliederzeilen **oder** Umlagedetails.
- `vergleich`, `quotient`, `benchmark`, `obergrenze`, `vertragsreferenz` gehen in keine Summe.
- Konfliktwerte (z. B. 6.689 € vs. 76.689 €) bleiben beide sichtbar; in Summen nur der belegte Wert.
- Gegenbuchungen über `flows.mirror` eliminieren (Testfall SBI→INVG 437.121,22 €).
- Plan, Prognose, vorläufige Abrechnung und Ist nie in derselben Zahl.

## 5. Vorgeschlagene Dateistruktur

```
src/ingomob/finance/          import.py (liest finanzpaket.json, prüft Schema, Schlüssel, Seiten)
                              rollup.py (Aggregationsvertrag, Eliminierung), export.py (fin.json)
sql/finance/                  10_import.sql, 20_views.sql (Sichten je Evidenzklasse)
data/reference/finance/       finanzpaket.json, Quellenregister (Kopie aus dem Pilot, versioniert)
dashboard/fin/fin.json        Export für das Frontend
dashboard/assets/js/fin/      metrics.js (rein), flows.js (Flussgraph), format.js
dashboard/assets/js/views/    finanzen.js, fin_flows.js, fin_entities.js, fin_quality.js
tests/test_finance.py         Import, Rollup, Eliminierung, Konflikte, Cent-Arithmetik
tests/fin/metrics.test.mjs    reine Frontend-Logik
docs/finance/                 Methodik, Datenvertrag, Abnahmeprotokoll
```

CLI: `ingomob fin-export` (liest die Pilotdaten, schreibt `dashboard/fin/fin.json`, keine Netzzugriffe).
Die Quell-PDFs werden nicht ins Repository übernommen (Größe, Weiterverbreitung); Prüfsummen
und URLs genügen für die Nachvollziehbarkeit.

## 6. UI-Konzept

- Bestehendes 3.0-Designsystem, neue Gruppe „Finanzen“, Modulkopf mit Datentyp-Badges je Evidenzklasse
  (Ist, Plan, Prognose, Vorläufig, Vergabe, Benchmark) analog zu Soll/Modell/Messwert.
- Jede Zahl mit Rechtsträger, Periode, Evidenzklasse und Quellenlink (Seite) im Tooltip; Perioden
  mit abweichendem Geschäftsjahr sichtbar markiert.
- Finanzierungsübersicht als Sankey-ähnlicher Flussgraph (SVG, kein neues Framework); Kanten mit
  Belegstatus (durchgezogen = belegt, gestrichelt = Plan/Regel).
- Keine Gesamtsumme über Rechtsträger ohne Konsolidierungskreis; stattdessen Hinweis-Karte.
- Reporting: späterer Berichtstyp „Finanzierungsbericht“ über die vorhandene Reporting Engine
  (neue Vorlage, gleiche Export- und Druckwege).

## 7. Testmatrix

| Bereich | Test | Art |
|---|---|---|
| Import | 254 Fakten, 25 Quellen, 68 Prüfungen; alle `source_id` und Seiten auflösbar | pytest |
| Geld | Summen in Integer-Cent identisch zu den Gleichheitsprüfungen des Piloten | pytest |
| Doppelzählung | Umlage 2025/2026 je Sicht genau einmal; Konfliktwert nicht doppelt | pytest |
| Eliminierung | SBI→INVG 437.121,22 € einmal, Saldo 0 | pytest |
| Vergaben | 0-/1-€-Werte aus Volumenkennzahlen ausgeschlossen | pytest |
| Evidenz | keine Mischsumme aus Plan und Ist | pytest + node |
| Frontend | Formatierung DE/EN, Periodenkennzeichnung, Tooltips mit Quelle | node + Browser |
| Lücken | 6 Datenlücken sichtbar, kein Platzhalterwert | Browser |
| Regression | bestehende Suite, Reporting 3.1, 17 UX-Prüfungen | alle |

## 8. Abnahmekriterien

1. Alle Zahlen exakt (Cent) aus dem Pilotpaket, mit Quelle und Seite.
2. Keine Summe ohne dokumentierte Rollup-Regel; Doppelzählungstests grün.
3. Evidenzklassen in jeder Ansicht unterscheidbar; keine Plan-Ist-Mischung.
4. Datenlücken und Quellenabweichungen sichtbar, nicht geglättet.
5. Kein Kostenwert je km, Fahrgast oder Linie ohne entsprechende Daten.
6. DE/EN vollständig; Druck über die Reporting Engine.
7. Bestehende Module unverändert (Regressionstests, Prüfsummen der Fachdaten).

## 9. Fehlende interne VGI-Daten (für einen späteren Ausbau)

Endgültige EAV-Abrechnungen je Verkehrsunternehmen und Periode, Verkäufe und Stornos,
Produktsplits, Poolmengen, validierte Nutzwagenkilometer je Linie und Unternehmen,
Kostenrechnung je Leistungseinheit, Ist-Buchungen der Kommunen mit Zahlungs-ID,
Jahresrechnung Zweckverband 2025 ff., Abschluss VGI AöR 2025 ff.

## 10. Reihenfolge nach Freigabe

1. Datenvertrag und Import mit Tests (`ingomob fin-export`), noch ohne UI.
2. Finanzdatenqualität, Quellen und Methodik (voll tragfähig).
3. Finanzierungsübersicht (Umlagen 2025/26, Flüsse mit Belegstatus).
4. Rechtsträgervergleich, Zeitreihen und Investitionen als eingeschränkte Ansichten.
5. Executive Finance Dashboard zuletzt, weil es auf den anderen Sichten aufbaut.
6. Optional: Berichtstyp „Finanzierungsbericht“ in der Reporting Engine.
