# Data sources

The complete, page-referenced source list (German) is in [`docs/quellen.md`](docs/quellen.md).
This file only maps each pipeline input to its origin.

| Input | Origin | Used by | Status |
|---|---|---|---|
| Timetables (GTFS) | DELFI e.V., nationwide GTFS export, cut to the VGI area by `ingomob gtfs-extract` | `ingomob transit` | **Real data**, CC BY. Not committed; place the ZIP in `data/external/` |
| Population per Kreis | Bayerisches Landesamt für Statistik, A1210C 202500 | `data/reference/einwohner_kreise.csv` | **Real data**, reuse with attribution |
| Population per 100 m cell + municipal boundaries | Zensus 2022 grid and VG250 shapefile (Destatis), cut by `ingomob einwohner` | population coverage in `ingomob transit` | **Real data**, dl-de/by-2-0. Not committed; place both zips in `data/external/` |
| Service thresholds | Leitlinie zur Nahverkehrsplanung in Bayern (1998), Anhang C | `transit_quality.py` | Norm values, cited by page |
| Hourly weather | DWD Open Data (live mode) | traffic simulation | Parser tested against a mock server |
| Charging stations | OpenStreetMap via Overpass, city area 09161000 (live mode) | charging heuristic | Parser tested against a mock server |
| Traffic counts | none published openly by the City of Ingolstadt | traffic simulation | **Synthetic** in demo mode; local export via `INGOMOB_TRAFFIC_CSV` |
| 3D buildings (LoD2) | Bayerische Vermessungsverwaltung, 3D-Gebäudemodelle LoD2 (CityGML), converted into 2 km tiles by `scripts/lod2/region.py` | `dashboard/stadt/*.bin` (night map) and the landmark models | **Real data**, CC BY 4.0, modified. Attribution: „Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, verändert“. Raw data not committed (see `scripts/lod2/LIESMICH.md`) |
| Landmarks (names, positions) | OpenStreetMap via Overpass, chosen by `scripts/lod2/wahl.py` and `kern.py` | `dashboard/stadt/wahrzeichen.json` (night map, entry page) | **Real data**, © OpenStreetMap contributors, ODbL. Queries not committed |
| Bus and rail line courses | OpenStreetMap route relations via Overpass (21.12.2026), matched to the stops of the simulator package by `scripts/linien/linien.py`; trips the timetable lists twice shown once by `scripts/linien/doppelt.py` | `dashboard/stadt/linien.json` (night map) | **Real data**, © OpenStreetMap contributors, ODbL. Sections without a matching route follow a calculated way over the street network (flag 2) or, where none fits, are straight between stops (flag 0, dashed on the map). Removed doubles are listed under `zusammengefasst`; the seven data packages and all figures are unchanged. Raw data not committed |
| Street network for calculated line courses | OpenStreetMap ways (`highway` usable by buses) via Overpass (21.12.2026), around the sections without a matching route, `scripts/linien/strassen.py` | `dashboard/stadt/linien.json`, sections with flag 2 | **Derived**: shortest way between two stops over the street network, kept only if at most max(2 × straight line, straight line + 1 km). © OpenStreetMap contributors, ODbL. Raw data not committed |
| Places of the night map | OpenStreetMap place names (`place` = city … hamlet) via Overpass (21.12.2026), `scripts/linien/orte.py` | `dashboard/stadt/orte.json` | **Model**: each inhabited cell of `haeuser.json` belongs to the nearest place of its municipality (weighted by place type); inhabitants and light per day type are taken over unchanged. Names © OpenStreetMap contributors, ODbL. Raw data not committed |
| Further services outside the timetable | Official pages of VGI, Stadt Pfaffenhofen and Gemeinde Schweitenkirchen (21.12.2026), `scripts/linien/weitere_angebote.json`, see `docs/nachtkarte/weitere-angebote.md` | `dashboard/stadt/orte.json` (`weitere`) | **Reference**: name, type, municipalities and service hours with source. No trips, no departures, no effect on any figure |
| Houses of the night map | Simulator package (Zensus 2022 cells, DELFI timetable) and the browser simulation engine, `scripts/build_stadt.mjs` | `dashboard/stadt/haeuser.json` | **Model**: planned departure within walking distance per day type, same values as `oepnv.json` |

`live` mode (`--source live`) is optional and only meant for a local pipeline run. It downloads weather,
charging stations and a GTFS archive; without `INGOMOB_GTFS_ZIP` it falls back to an unverified VGI
download address. The published version does not use the live mode, and the VGI direct feed is not used
in this publication: the public-transport figures come from the DELFI export listed above.

`demo` mode generates every input synthetically (including a demo GTFS). Everything derived from it
is labelled *simuliert*; the transit export then writes `oepnv_simuliert.json`, never `oepnv.json`.
