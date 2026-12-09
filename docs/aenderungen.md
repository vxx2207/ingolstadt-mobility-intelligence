# Was geändert wurde und warum

Gesprächsleitfaden zum Branch `feature/vgi-oepnv-echtdaten`.

## In 30 Sekunden

Die erste Fassung war eine Demo auf synthetischen Daten. Ihr ÖPNV-Teil hätte mit echten Fahrplänen
gar nicht funktioniert: Er erwartete erfundene Kalender-IDs, verstand keine Uhrzeiten nach Mitternacht
und mischte beide Fahrtrichtungen. Jetzt gibt es eine eigene ÖPNV-Schicht, die den deutschlandweiten
DELFI-Fahrplan auf das VGI-Gebiet zuschneidet und das Angebot an den Grenzwerten der bayerischen
Leitlinie misst. Jede Zahl ist als Plan-, Mess- oder Prognosewert gekennzeichnet und mit Quelle und
Seite belegt. Die simulierten Teile sind sichtbar abgetrennt.

## Die sechs Fehler: Was war falsch, was ist jetzt, wie ist es belegt

| # | Vorher (im Code bestätigt) | Jetzt | Test |
|---|---|---|---|
| 1 | **Live-Modus brach ohne Verkehrs-CSV ab.** `LiveSource.materialise()` lud Wetter, Ladesäulen und GTFS herunter und warf dann einen Fehler, bevor irgendetwas gespeichert war. Zusätzlich schrieb der Live-Modus nie die Detektor- und Haltestellen-Zuordnung, das Warehouse wäre also auch mit CSV gescheitert. | Jede Datenquelle wird geschrieben, sobald sie da ist. Fehlt die Verkehrs-CSV, steht das im Manifest; nur das Verkehrs-Warehouse stoppt mit Hinweis. `ingomob transit` braucht nur GTFS. | `test_live_mode_without_traffic_still_writes_transit_inputs`, `test_transit_runs_without_any_traffic_data`, `test_traffic_warehouse_does_not_need_gtfs` |
| 2 | **SQL filterte auf `service_id = 'weekday'`.** Das gibt es nur im Demo-Generator. `calendar_dates.txt` wurde nicht gelesen. DELFI setzt in `calendar.txt` alle Wochentage auf 0 und legt jeden Verkehrstag als Ausnahme ab: Die alte Logik hätte **null** Fahrten gefunden. | Verkehrstage = Wochenmuster aus `calendar.txt` plus Zusätze minus Streichungen aus `calendar_dates.txt` (`sql/transit/10_core.sql`, Tabelle `t_service_days`). | `test_calendar_dates_only_feed_has_service_days`, `test_calendar_dates_removal_is_honoured` |
| 3 | **Uhrzeiten über 24:00.** `CAST(departure_time AS TIME)` scheitert an „25:10:00“ (in GTFS erlaubt: Fahrt nach Mitternacht, gehört zum Vortag). DELFI schreibt außerdem „7:23:00“ ohne führende Null. | Zeiten werden in Sekunden seit Betriebstagbeginn umgerechnet (Makro `gtfs_secs`); 24:10 ist 87.000 s und bleibt beim richtigen Betriebstag. | `test_times_past_midnight_are_kept_and_ordered`, `test_non_padded_hours_parse` |
| 4 | **Takt mischte beide Richtungen.** `LAG(...) PARTITION BY route_id` legte Hin- und Rückfahrten in eine Reihe: Zwei 30-min-Richtungen mit 5 min Versatz ergaben „5 und 25 min“. Außerdem nahm der Code an, dass jede Fahrt mit `stop_sequence = 1` beginnt (DELFI beginnt bei 0). | Takt je Linie **und** Richtung (`direction_id`, ersatzweise Fahrtziel), gemessen an einer festen Referenzhaltestelle (die meistbediente der Richtung). Eine Schleife über zwei Steige derselben Haltestelle zählt einmal. | `test_headway_is_computed_per_direction` (15 und 30 min statt Mischwert), `test_loop_through_two_platforms_counts_once` |
| 5 | **Fester Zeitraum 01–06/2025** in `dim_date`, Feiertagsliste und Demo-Kalender. | `dim_date` reicht genau über die Daten; Feiertage werden für jedes Jahr berechnet (Osterformel, `holidays.py`). Die ÖPNV-Stichtage werden aus dem Feed abgeleitet. | `test_calendar_span_is_derived_from_the_data`, `test_holidays_are_computed_for_any_year`, `test_stichtage_come_from_the_feed_not_2025` |
| 6 | **Umland-Haltestellen in Ingolstädter Stadtteilen.** `_nearest_district()` ordnete jeden Punkt dem nächsten von zehn erfundenen Stadtteil-Mittelpunkten zu, ohne Abstandsgrenze: Gaimersheim landete in einem Ingolstädter Bezirk. | Haltestellen erhalten ihren Kreis aus der DHID (`de:09176:…` = Lkr. Eichstätt). Ladesäulen werden nur im Stadtgebiet abgefragt; einem Bezirk werden Punkte nur zugeordnet, wenn sie in einem echten Bezirkspolygon liegen. | `test_umland_halt_keeps_its_own_kreis`, `test_umland_point_is_not_put_into_a_city_district`, `test_charging_query_is_limited_to_the_city_area` |

## Neue Bausteine

1. **`gtfs_region.py` / `ingomob gtfs-extract`:** Der DELFI-Feed hat 71 Mio. Haltereignisse
   (4,4 GB). Er wird blockweise direkt aus der ZIP gelesen, ohne Entpacken, weil auf dem Laufwerk nur
   9 GB frei waren. Zwei Durchläufe: Erst die Fahrten finden, die im Gebiet halten, dann diese
   Fahrten vollständig übernehmen, damit der echte Endhalt bekannt ist.
2. **`transit_build.py` + `sql/transit/`:** Kalender, Zeiten, Haltestellen und Kreise, Stichtage,
   Marts je Linie/Richtung, Haltestelle und Kreis.
3. **`transit_quality.py`:** Grenzwerte mit Quelle und Seite, Einstufung je Haltestelle,
   Einwohnerbezug je Kreis.
4. **`transit_export.py`:** `dashboard/oepnv.json` (Daten der Startseite `index.html`) und `reports/oepnv_bericht.md`.
   Ein Demo-Lauf schreibt nur `oepnv_simuliert.json`, nie die echte Datei.
5. **`scripts/abgleich_fahrplan.py`:** Stichprobe gegen VGI-PDF-Fahrpläne.
6. **`population.py` / `ingomob einwohner`:** schneidet das Zensus-2022-Gitter (100 m) auf das
   VGI-Gebiet zu, ordnet jede Zelle über die Gemeindegrenzen zu und zählt, wie viele Einwohner
   eine ausreichend bediente Haltestelle in Gehweite haben (KD-Baum, Luftlinie, Meter in UTM32).

## Oberfläche „Ingobility“ (`dashboard/index.html`)

- **Aufbau Story + Explorer:** oben drei Kennzahlen und vier Erkenntnisse mit je einem Vorbehalt (für
  den schnellen Eindruck), darunter ein Explorer zum Selbstprüfen. Die Simulation liegt getrennt unter
  `methodik.html`.
- **Explorer:**
  - Tag-Schalter Werktag/Samstag/Sonntag
  - Filter Kreis → Gemeinde, Linie, Einstufung
  - Kartenebenen zum Ein- und Ausschalten: Haltestellen, Bahnhalte, Einwohner ohne ausreichende Haltestelle, Gemeinden, Straßenkarte
  - Gemeinde- und Haltestellen-Steckbrief
  - Tagesprofil je Linie (Abfahrten je Stunde, beide Richtungen)
  - sortierbare Tabellen und CSV-Download
- **Gestaltung:** hell und redaktionell, farbenblind-sichere Palette (Okabe-Ito), Deutsch/Englisch, mobil benutzbar.
- **Teilbare Ansichten:** Filter, Tag und Sprache stehen in der URL.
- **Datenschutz:** keine Cookies, keine Tracker, keine Web-Fonts; Plotly liegt lokal. Nur die Straßenkarte lädt Kacheln von OpenStreetMap und ist abschaltbar. CARTO-Kacheln verlangen inzwischen einen API-Schlüssel und sind deshalb nicht im Einsatz.
- **Vorschaubild:** `og.png` für Links auf LinkedIn und in Messengern.
- **Zahlen aus den Daten:** Alle Zahlen auf der Seite werden aus `oepnv.json` berechnet, keine ist von Hand eingetragen.
- **Kennzahl Stadtbuslinien:** Busse mit Zugnummer (z. B. „RE1“, Schienenersatzverkehr) zählen nicht als Stadtbuslinie. Seitdem lautet die Kennzahl 6 von 52 (vorher 53) Richtungen im 15-Minuten-Takt.

## Entscheidungen, die man begründen können sollte

- **Warum DHID statt Gemeindegrenzen?** Die Haltestellen-ID enthält den amtlichen Kreisschlüssel.
  Das ist exakt, braucht keine Geodaten und keinen Download. Für Gemeinde- oder Bezirksebene
  bräuchte man Polygone (offen; siehe Grenzen).
- **Warum diese Stichtage?** Ein Normalwerktag ist üblich Di–Do außerhalb von Ferien und Feiertagen.
  Statt Ferienlisten von Hand zu pflegen, sucht die Regel den Fahrplan, der an den meisten Tagen gilt.
  Dabei fiel auf, dass der Feed ab 13.12. unvollständig ist. Deshalb zählen nur Tage mit mindestens
  95 % der aktiven Linien. Ohne diese Regel wäre der 12.01.2027 gewählt worden, und die Analyse hätte
  396 statt 329 „unterversorgte“ Haltestellen gemeldet (rund 20 % mehr), obwohl die Differenz aus
  Datenlücken stammt.
- **Warum der mildeste Grenzwert?** Die Leitlinie unterscheidet Raumkategorien, die den Haltestellen
  nicht zugeordnet sind. Mit dem mildesten Wert ist „unterversorgt“ eine Aussage, die für jede
  Kategorie stimmt. Der Preis: Es ist eine Untergrenze.
- **Warum Fernverkehr raus?** ICE, Nightjet und FlixBus sind kein ÖPNV und würden Haltestellen wie den
  Hauptbahnhof künstlich aufwerten. Rufbusse zählen getrennt, weil eine Fahrplanzeile dort keine
  garantierte Fahrt ist.
- **Kursintervall** = 15 Stunden geteilt durch (Abfahrten 6–21 Uhr / bediente Richtungen). Die erste
  Fassung teilte immer durch 2 und verdoppelte so das Intervall an Endhaltestellen; das ist korrigiert.
- **Takt erst ab 6 Abfahrten:** Ein Schulbus mit vier Fahrten im Abstand von 2 Minuten hat keinen
  „2-Minuten-Takt“.

## Rückfragen, die kommen könnten

- *„Sind das echte Fahrgastzahlen?“* Nein. Es sind Planwerte aus dem Soll-Fahrplan. Die letzte
  Fahrgastzählung in einer geöffneten Quelle ist von März 2014 (NVP 2017, S. 95).
- *„Warum DELFI und nicht der VGI-Feed?“* DELFI war vorgegeben und ist bundesweit einheitlich. Der
  VGI-Feed wäre die beste Gegenprobe; sein Download setzt die Zustimmung zu Nutzungsbedingungen voraus
  und ist deshalb noch nicht erfolgt.
- *„Wie sicher sind die Zahlen?“* Wochenendzählungen stimmen in der Stichprobe exakt mit den
  VGI-PDFs überein, werktags weichen sie um 1 bis 11 Abfahrten ab (`docs/abgleich_fahrplaene.md`).
- *„Wie viele Menschen sind unterversorgt?“* Mit den Radien des NVP 2017 haben 66.426 von 493.986
  Einwohnern (Zensus 2022) keine ausreichend bediente Haltestelle in Gehweite, mit den mildesten
  Leitlinien-Radien 22.108. Zwei Werte, weil die Radien eine Setzung sind; beide sind belegt.
- *„Warum Zensus 2022 und keine neueren Zahlen?“* Es gibt nichts Feineres oder Neueres: Das
  Statistikportal hat nur ein 1-km-Gitter zum 31.12.2021.
- *„Was ist noch simuliert?“* Verkehrsprognose und Ladestandorte, weil die Stadt keine offenen
  Zählschleifendaten veröffentlicht. Beides ist auf jeder Seite als „SIMULIERT“ markiert.

## Was offen ist

- Ingolstädter Stadtbezirke (keine offenen Bezirksgrenzen gefunden).
- Haltestellen jenseits der VGI-Grenze (MVV, VGN) für Randgemeinden mitzählen.
- Zuordnung der Haltestellen zu Raumkategorien der Leitlinie (braucht die Gebietsfestlegung des
  Aufgabenträgers).
- Gegenprobe mit dem VGI-eigenen GTFS-Feed.
- Ein neuer DELFI-Export, sobald die Lieferanten das Fahrplanjahr 2027 vollständig geliefert haben.
