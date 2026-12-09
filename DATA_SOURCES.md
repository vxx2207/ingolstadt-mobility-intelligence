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

`demo` mode generates every input synthetically (including a demo GTFS). Everything derived from it
is labelled *simuliert*; the transit export then writes `oepnv_simuliert.json`, never `oepnv.json`.
