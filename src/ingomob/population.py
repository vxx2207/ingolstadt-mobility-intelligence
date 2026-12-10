"""Population in walking distance of a (well) served halt.

Inputs (not committed, see docs/quellen.md):

* Zensus 2022, "Bevoelkerungszahlen in Gitterzellen" (100 m grid, Stichtag
  15.05.2022, dl-de/by-2-0). Cell centres in ETRS89-LAEA (EPSG:3035); "–" means
  exactly zero or set to zero by the confidentiality procedure; empty cells are
  not listed.
* VG250 municipal boundaries at the census date (Destatis
  ``Shapefile_Zensus2022.zip``, EPSG:25832).

``prepare_grid`` cuts the national grid to the VGI area and attaches Kreis and
Gemeinde to every cell (point in polygon of the cell centre). ``coverage``
then flags, per cell, whether a halt lies within walking distance:

* **NVP radii** (main measure, as in the Nahverkehrsplan Ingolstadt 2017, S. 57):
  bus 300 m in the city, 500 m elsewhere; rail halts 600 m / 800 m
  (Leitlinie Anhang C, Tab. 1: Richtwert Oberzentrum-Kernbereich resp.
  Grenzwert Unter-/Kleinzentrum zentraler Bereich).
* **Mildest Grenzwerte** (lower bound): city bus 800 m / rail 1.200 m
  (Oberzentrum, niedrige Nutzungsdichte), elsewhere 1.000 m / 1.800 m
  (sonstige Raeume, laendlicher Raum).

All distances are straight lines (Luftlinie), as the Leitlinie defines them.
"""
from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

from .errors import SourceError
from .gtfs_region import VGI_KREISE
from .logging_conf import get_logger

log = get_logger(__name__)

CITY_KREIS = "09161"
RADII = {
    "nvp": {"stadt_bus": 300, "stadt_bahn": 600, "umland_bus": 500, "umland_bahn": 800},
    "mild": {"stadt_bus": 800, "stadt_bahn": 1200, "umland_bus": 1000, "umland_bahn": 1800},
}
RADII_SOURCE = {
    "nvp": ("Nahverkehrsplan Ingolstadt 2017, Bericht S. 57 (Bus 300 m Stadt / 500 m Umland); "
            "Bahn: Leitlinie zur Nahverkehrsplanung in Bayern, Anhang C, Tab. 1, S. C2"),
    "mild": "Leitlinie zur Nahverkehrsplanung in Bayern, Anhang C, Tab. 1, S. C2: mildeste Grenzwerte",
}
DEFAULT_GRID = Path("data") / "external" / "einwohner_gitter_vgi.csv"
GEMEINDEN_GEOJSON = "gemeinden_vgi.geojson"     # written next to the grid CSV


def municipalities_geojson(gem: pd.DataFrame, tolerance_m: float = 20.0) -> dict:
    """WGS84 FeatureCollection of the municipalities, simplified in metres first."""
    from shapely import simplify
    from shapely import transform as shp_transform
    t = _transformer(25832, 4326)

    def to_wgs(coords):
        x, y = t.transform(coords[:, 0], coords[:, 1])
        return np.column_stack([np.round(x, 5), np.round(y, 5)])

    feats = []
    for m in gem.itertuples():
        geom = shp_transform(simplify(m.geometry, tolerance_m, preserve_topology=True), to_wgs)
        feats.append({"type": "Feature",
                      "properties": {"ags": m.ags, "gemeinde": m.gemeinde, "kreis": m.kreis},
                      "geometry": json.loads(json.dumps(geom.__geo_interface__))})
    return {"type": "FeatureCollection", "features": feats}


def load_municipalities(path: Path) -> list[tuple[str, str, str, object]]:
    from shapely.geometry import shape
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    return [(f["properties"]["ags"], f["properties"]["gemeinde"], f["properties"]["kreis"],
             shape(f["geometry"])) for f in data["features"]]


def assign_points(lats, lons, municipalities) -> list[str | None]:
    """AGS of the municipality containing each WGS84 point (None outside all)."""
    from shapely import contains_xy
    lats, lons = np.asarray(lats, dtype=float), np.asarray(lons, dtype=float)
    out = np.full(len(lats), None, dtype=object)
    for ags, _name, _kreis, geom in municipalities:
        free = np.array([o is None for o in out])
        if not free.any():
            break
        hit = np.zeros(len(lats), dtype=bool)
        hit[free] = contains_xy(geom, lons[free], lats[free])
        out[hit] = ags
    return out.tolist()


def _transformer(src: int, dst: int):
    from pyproj import Transformer
    return Transformer.from_crs(src, dst, always_xy=True)


def _read_municipalities(grenzen_zip: Path, kreise) -> pd.DataFrame:
    import shapefile
    from shapely.geometry import shape
    with zipfile.ZipFile(grenzen_zip) as z:
        names = {Path(n).name: n for n in z.namelist()}
        if "VG250_GEM.shp" not in names:
            raise SourceError(f"{grenzen_zip.name} contains no VG250_GEM.shp")
        parts = {ext: io.BytesIO(z.read(names[f"VG250_GEM.{ext}"])) for ext in ("shp", "shx", "dbf")}
    reader = shapefile.Reader(shp=parts["shp"], shx=parts["shx"], dbf=parts["dbf"], encoding="utf-8")
    rows = []
    for sr in reader.iterShapeRecords():
        rec = sr.record.as_dict()
        ags = str(rec["AGS"])
        if ags[:5] in kreise and int(rec.get("GF", 4)) == 4:    # GF 4 = land area
            rows.append({"ags": ags, "gemeinde": rec["GEN"], "kreis": ags[:5],
                         "geometry": shape(sr.shape.__geo_interface__)})
    if not rows:
        raise SourceError(f"No municipalities with Kreisschluessel {sorted(kreise)} in {grenzen_zip.name}")
    return pd.DataFrame(rows)


def assign_cells(cells: pd.DataFrame, municipalities: pd.DataFrame) -> pd.DataFrame:
    """Attach ags/gemeinde/kreis to cells (columns x, y in the polygons' CRS)."""
    from shapely import contains_xy
    out = cells.copy()
    out["ags"] = None
    for m in municipalities.itertuples():
        free = out["ags"].isna().to_numpy()
        if not free.any():
            break
        inside = np.zeros(len(out), dtype=bool)
        inside[free] = contains_xy(m.geometry, out["x"].to_numpy()[free], out["y"].to_numpy()[free])
        out.loc[inside, ["ags", "gemeinde", "kreis"]] = [m.ags, m.gemeinde, m.kreis]
    return out.dropna(subset=["ags"])


def prepare_grid(zensus_zip: Path, grenzen_zip: Path, out_csv: Path, kreise=VGI_KREISE) -> dict:
    """Cut the national 100 m census grid to the area and attach Kreis/Gemeinde."""
    zensus_zip, grenzen_zip, out_csv = Path(zensus_zip), Path(grenzen_zip), Path(out_csv)
    for p in (zensus_zip, grenzen_zip):
        if not p.exists():
            raise SourceError(f"Input not found: {p}")
    gem = _read_municipalities(grenzen_zip, kreise)
    from shapely import union_all
    region = union_all(list(gem.geometry))
    minx, miny, maxx, maxy = region.bounds
    to_laea = _transformer(25832, 3035)
    xs, ys = to_laea.transform([minx, maxx, minx, maxx], [miny, miny, maxy, maxy])
    box = (min(xs) - 200, min(ys) - 200, max(xs) + 200, max(ys) + 200)
    with zipfile.ZipFile(zensus_zip) as z:
        member = next((n for n in z.namelist() if n.endswith("100m-Gitter.csv")), None)
        if member is None:
            raise SourceError(f"{zensus_zip.name} contains no 100m-Gitter.csv")
        parts = []
        with z.open(member) as fh:
            for chunk in pd.read_csv(fh, sep=";", dtype=str, chunksize=500_000, encoding="utf-8"):
                chunk.columns = [c.strip() for c in chunk.columns]
                xc, yc = chunk.columns[1], chunk.columns[2]
                x = pd.to_numeric(chunk[xc], errors="coerce")
                y = pd.to_numeric(chunk[yc], errors="coerce")
                keep = x.between(box[0], box[2]) & y.between(box[1], box[3])
                if keep.any():
                    parts.append(pd.DataFrame({"gitter_id": chunk.loc[keep, chunk.columns[0]],
                                               "x3035": x[keep], "y3035": y[keep],
                                               "einwohner_raw": chunk.loc[keep, chunk.columns[3]]}))
    cells = pd.concat(parts, ignore_index=True)
    # "–" (and any non-number) = exactly zero or set to zero for confidentiality
    cells["einwohner"] = pd.to_numeric(cells["einwohner_raw"], errors="coerce").fillna(0).astype(int)
    to_utm = _transformer(3035, 25832)
    cells["x"], cells["y"] = to_utm.transform(cells["x3035"].to_numpy(), cells["y3035"].to_numpy())
    cells = assign_cells(cells, gem)
    lon, lat = _transformer(25832, 4326).transform(cells["x"].to_numpy(), cells["y"].to_numpy())
    cells["lat"], cells["lon"] = np.round(lat, 6), np.round(lon, 6)
    cells = cells[["gitter_id", "x", "y", "lat", "lon", "einwohner", "kreis", "ags", "gemeinde"]]
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    cells.to_csv(out_csv, index=False, encoding="utf-8")
    manifest = {
        "zensus": zensus_zip.name, "grenzen": grenzen_zip.name, "stichtag": "2022-05-15",
        "zellen": int(len(cells)), "zellen_mit_einwohnern": int((cells.einwohner > 0).sum()),
        "einwohner": int(cells.einwohner.sum()), "gemeinden": int(cells.ags.nunique()),
        "einwohner_je_kreis": {k: int(v) for k, v in cells.groupby("kreis").einwohner.sum().items()},
    }
    out_csv.with_suffix(".json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False),
                                            encoding="utf-8")
    (out_csv.parent / GEMEINDEN_GEOJSON).write_text(
        json.dumps(municipalities_geojson(gem), separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8")
    log.info("population grid: %s", manifest)
    return manifest


def halts_to_utm(halts: pd.DataFrame) -> pd.DataFrame:
    x, y = _transformer(4326, 25832).transform(halts["lon"].to_numpy(), halts["lat"].to_numpy())
    return halts.assign(x=x, y=y)


def coverage(cells: pd.DataFrame, halts: pd.DataFrame, radii: dict,
             dep_col: str = "dep_werktag") -> pd.DataFrame:
    """Flag per cell: any served halt / a well-served halt within walking distance.

    ``cells``: x, y (metres), kreis. ``halts``: x, y, kreis, has_rail,
    dep_werktag, klasse. The radius depends on where the *resident* lives
    (city/Umland) and on whether the halt is served by rail.

    "erschlossen" = a halt with at least one departure in ``dep_col`` (default:
    the weekday reference day). "ausreichend" additionally requires the halt to
    meet the guideline threshold, which is defined for weekdays only.
    """
    from scipy.spatial import cKDTree
    out = cells.copy()
    is_city = out["kreis"].eq(CITY_KREIS).to_numpy()
    pts = out[["x", "y"]].to_numpy()
    served = halts[halts[dep_col] > 0]
    good = served[served["klasse"] == "erfüllt"]
    for label, hs in (("erschlossen", served), ("ausreichend", good)):
        hit = np.zeros(len(out), dtype=bool)
        for mode, mask in (("bus", np.ones(len(hs), dtype=bool)),
                           ("bahn", hs["has_rail"].astype(bool).to_numpy())):
            sub = hs[mask]
            if sub.empty:
                continue
            tree = cKDTree(sub[["x", "y"]].to_numpy())
            dist, _ = tree.query(pts, k=1)
            r = np.where(is_city, radii[f"stadt_{mode}"], radii[f"umland_{mode}"])
            hit |= dist <= r
        out[label] = hit
    return out


def summarise(cov: pd.DataFrame, by: list[str]) -> pd.DataFrame:
    g = cov.assign(ew_ersch=cov.einwohner * cov.erschlossen,
                   ew_ausr=cov.einwohner * cov.ausreichend).groupby(by)
    s = g.agg(einwohner_zensus=("einwohner", "sum"), erschlossen=("ew_ersch", "sum"),
              ausreichend=("ew_ausr", "sum")).reset_index()
    s["anteil_erschlossen_pct"] = (s.erschlossen * 100 / s.einwohner_zensus).round(1)
    s["anteil_ausreichend_pct"] = (s.ausreichend * 100 / s.einwohner_zensus).round(1)
    s["ohne_ausreichende_haltestelle"] = s.einwohner_zensus - s.ausreichend
    return s
