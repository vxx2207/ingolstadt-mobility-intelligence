# Weitere Angebote, die nicht im Fahrplan stehen

Stand der Recherche: 21.12.2026. Datenquelle für die App: `scripts/linien/weitere_angebote.json`, übernommen nach
`dashboard/stadt/orte.json` (Schlüssel `weitere`).

Die Nachtkarte rechnet nur mit dem Sollfahrplan (DELFI-Export vom 05.12.2026). Busse auf Bestellung, Rufbusse
und Bürgerbusse stehen dort nicht als Fahrten. Sie werden deshalb beim Klick auf eine Gemeinde unter
„Außerdem, nicht im Fahrplan“ genannt. Sie zählen nicht als Abfahrt, machen kein Haus hell und ändern keine
Kennzahl. Eingetragen ist nur, was auf einer amtlichen Seite steht. Zeiten sind Bedienzeiten laut Quelle.

| Angebot | Art | Gemeinden | Bedienzeit laut Quelle | Quelle |
|---|---|---|---|---|
| VGI-Flexi FX70 Schrobenhausen (ab 01.01.2027) | Bus auf Bestellung | Schrobenhausen mit Ortsteilen | Mo–Fr 5–23 Uhr, Sa 8–1 Uhr, So 9:30–22 Uhr | [vgi.de](https://www.vgi.de/vgi-flexi_Neuburg-Schrobenhausen) |
| VGI-Flexi FX55 Pfaffenhofen Nordwest | Bus auf Bestellung | Pörnbach, Reichertshofen, Hohenwart, Manching, Baar-Ebenhausen, Karlskron | täglich 6–20 Uhr | [vgi.de](https://www.vgi.de/vgi-flexi_Pfaffenhofen) |
| VGI-Flexi FX57 Pfaffenhofen Nordost (seit 01.08.2026) | Bus auf Bestellung | Münchsmünster, Vohburg, Ernsgaden, Geisenfeld, Rohrbach, Wolnzach | täglich 6–20 Uhr | [vgi.de](https://www.vgi.de/vgi-flexi_Pfaffenhofen) |
| VGI-Flexi FX3 Scheyern | Bus auf Bestellung | Scheyern (Fahrten nach Pfaffenhofen, Gerolsbach, Ilmmünster, Hettenshausen, Reichertshausen) | Mo–Fr ab 5:30, Sa ab 7, So ab 8 Uhr | [vgi.de](https://www.vgi.de/vgi-flexi_Pfaffenhofen) |
| VGI-Flexi FX1 | Bus auf Bestellung | Beilngries, Denkendorf, Kinding, Kipfenberg | Mo–Fr 5:30–20:30, Sa/So 7:30–20:30 Uhr | [vgi.de](https://www.vgi.de/vgi-flexi_Eichstaett) |
| VGI-Flexi FX7 (seit 01.01.2026) | Bus auf Bestellung | Altmannstein, Mindelstetten, Oberdolling, Pförring | wie FX1 | [vgi.de](https://www.vgi.de/vgi-flexi_Eichstaett) |
| VGI-Flexi FX8 (seit 01.12.2025) | Bus auf Bestellung | Böhmfeld, Eitensheim, Hitzhofen, Walting | wie FX1 | [vgi.de](https://www.vgi.de/vgi-flexi_Eichstaett) |
| VGI-Flexi FX9 (ab 01.01.2027) | Bus auf Bestellung | Adelschlag, Buxheim, Egweil, Nassenfels, Wellheim | wie FX1 | [vgi.de](https://www.vgi.de/vgi-flexi_Eichstaett) |
| VGI-Flexi FX10 | Bus auf Bestellung | Schernfeld, Dollnstein, Mörnsheim | wie FX1 | [vgi.de](https://www.vgi.de/vgi-flexi_Eichstaett) |
| VGI-Flexi FX2 Ingolstadt | Bus auf Bestellung, nachts | Ingolstadt | Nächte Fr/Sa 1:30–6:30, Sa/So 1:30–7:30 Uhr | [vgi.de](https://www.vgi.de/vgi-flexi_IN) |
| Rufbus+ Rennertshofen (Rufbus 5) | Rufbus mit Fahrplan | Rennertshofen | nach Fahrplan, Anmeldung 60 min vorher | [vgi.de](https://www.vgi.de/VGI-Rufbus_PLUS) |
| Rufbus+ R204 und R205 Eichstätt | Rufbus mit Fahrplan | Eichstätt (Stadtbahnhof – Burgberg – Am Wald – Blumenberg) | nach Fahrplan | [vgi.de](https://www.vgi.de/VGI-Rufbus_PLUS) |
| Rufbus+ Pörnbach (R550) | Rufbus mit Fahrplan | Pörnbach, Reichertshofen, Pfaffenhofen | Mo–Fr 6–20, Sa/So 7–20 Uhr | [vgi.de](https://www.vgi.de/VGI-Rufbus_PLUS) |
| Rufbus Schweitenkirchen – Pfaffenhofen | Rufbus mit Fahrplan, gefahren vom Busunternehmen Stanglmeier | Schweitenkirchen (25 Ortsteile), Pfaffenhofen | werktags, ab Rathaus 7:00, 8:05, 16:27, 17:27 Uhr, Anmeldung 1 Stunde vorher | [schweitenkirchen.de](https://www.schweitenkirchen.de/buergerservice-und-politik/service/oepnv/rufbus) |
| Bürgerbus Wolnzach | Bürgerbus | Wolnzach (Ortsteile) | laut Markt Wolnzach | [vgi.de](https://www.vgi.de/rufbusse) |
| Expressbus Pfaffenhofen | Stadtbus auf Bestellung, kostenlos | Pfaffenhofen a.d. Ilm | Mo–So, Buchung nötig | [pfaffenhofen.de](https://pfaffenhofen.de/artikel/stadtbus/) |

## Geprüft und ohne Zusatzangebot

- **Stadtbus Neuburg a.d. Donau:** Die fünf Linien der Stadtwerke Neuburg stehen im Fahrplan. Herrenwörth,
  Heinrichsheim und die Strecke über den Bahnhof zum Schwalbanger fahren sie alle 30 Minuten an, Neuburg-Nord, den
  Kreuzberg und die Obere Altstadt stündlich. Einen Rufbus nennt die Seite nicht
  ([stadtwerke-neuburg.de](https://stadtwerke-neuburg.de/stadtbus/)).
- **Stadtbus Pfaffenhofen:** Die Linien 1 bis 4 stehen im Fahrplan. Nur der Expressbus auf Bestellung fehlt dort.

## Nicht aufgenommen

- Angebote, die nur in PDF-Fahrplänen oder Nahverkehrsplänen stehen. Diese Dateien wurden nicht heruntergeladen und
  nicht geprüft. Ein Nachtrag braucht nur einen Eintrag mit Quelle in `weitere_angebote.json`.
- Fernbusse und reine Schulbusse (freigestellter Schülerverkehr). Sie stehen nicht jedem offen oder verbinden keine
  Orte innerhalb der Region.
