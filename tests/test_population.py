"""Population in walking distance: grid preparation and coverage.

Uses a synthetic census zip and a synthetic VG250 shapefile so the tests stay
offline and fast. Coordinates are built in EPSG:25832 and converted to the
census CRS (EPSG:3035) with pyproj, exactly like the real files.
"""
from __future__ import annotations

import io
import zipfile

import pandas as pd
import pytest

pytest.importorskip("shapely")
pytest.importorskip("pyproj")
shapefile = pytest.importorskip("shapefile")

from ingomob.population import RADII, coverage, prepare_grid, summarise  # noqa: E402

# Two square municipalities (EPSG:25832, metres): one in Ingolstadt, one in Lkr. Eichstaett,
# plus one in Munich (09162) that must be ignored.
SQUARES = {
    ("091610000", "Ingolstadt"): (670_000, 5_400_000),
    ("091761111", "Musterdorf"): (673_000, 5_400_000),
    ("091620000", "München"): (676_000, 5_400_000),
}


def _shapefile_zip(path):
    shp, shx, dbf = io.BytesIO(), io.BytesIO(), io.BytesIO()
    w = shapefile.Writer(shp=shp, shx=shx, dbf=dbf, shapeType=shapefile.POLYGON)
    w.field("AGS", "C", 12)
    w.field("GEN", "C", 50)
    w.field("GF", "N", 2)
    for (ags, name), (x0, y0) in SQUARES.items():
        w.poly([[(x0, y0), (x0, y0 + 2000), (x0 + 2000, y0 + 2000), (x0 + 2000, y0), (x0, y0)]])
        w.record(ags[:8], name, 4)
    w.close()
    with zipfile.ZipFile(path, "w") as z:
        for ext, buf in (("shp", shp), ("shx", shx), ("dbf", dbf)):
            z.writestr(f"EPSG_25832/VG250_GEM.{ext}", buf.getvalue())


def _census_zip(path, cells):
    from pyproj import Transformer
    t = Transformer.from_crs(25832, 3035, always_xy=True)
    lines = ["GITTER_ID_100m;x_mp_100m;y_mp_100m;Einwohner"]
    for i, (x, y, ew) in enumerate(cells):
        lx, ly = t.transform(x, y)
        lines.append(f"CELL{i};{lx:.0f};{ly:.0f};{ew}")
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("Zensus2022_Bevoelkerungszahl_100m-Gitter.csv", "\n".join(lines))


@pytest.fixture
def grid(tmp_path):
    cells = [
        (670_500, 5_400_500, 100),   # Ingolstadt
        (671_500, 5_401_500, 50),    # Ingolstadt
        (673_500, 5_400_500, 30),    # Musterdorf (Lkr. Eichstaett)
        (673_600, 5_400_600, "–"),   # confidentiality: counts as 0
        (676_500, 5_400_500, 999),   # Munich - outside the area
    ]
    _shapefile_zip(tmp_path / "grenzen.zip")
    _census_zip(tmp_path / "zensus.zip", cells)
    out = tmp_path / "grid.csv"
    manifest = prepare_grid(tmp_path / "zensus.zip", tmp_path / "grenzen.zip", out)
    return manifest, pd.read_csv(out, dtype={"kreis": str, "ags": str})


def test_grid_is_cut_to_the_area_and_assigned_to_municipalities(grid):
    manifest, cells = grid
    assert manifest["einwohner"] == 180                    # Munich's 999 excluded
    assert manifest["einwohner_je_kreis"] == {"09161": 150, "09176": 30}
    assert set(cells.gemeinde) == {"Ingolstadt", "Musterdorf"}
    assert cells.loc[cells.gitter_id == "CELL3", "einwohner"].item() == 0


def test_coverage_uses_city_and_umland_radii():
    cells = pd.DataFrame({"x": [0.0, 0.0, 10_000.0], "y": [0.0, 1000.0, 0.0],
                          "kreis": ["09161", "09161", "09176"], "einwohner": [10, 20, 30]})
    halts = pd.DataFrame({
        "x": [250.0, 0.0, 10_450.0], "y": [0.0, 1550.0, 0.0],
        "kreis": ["09161", "09161", "09176"], "has_rail": [False, True, False],
        "dep_werktag": [50, 40, 8], "klasse": ["erfüllt", "unter Grenzwert", "erfüllt"]})
    cov = coverage(cells, halts, RADII["nvp"])
    # cell 0: bus halt 250 m away (< 300 m city)          -> covered, well served
    # cell 1: rail halt 550 m away (< 600 m), but weak     -> erschlossen, not ausreichend
    # cell 2: Umland, bus halt 450 m away (< 500 m)        -> covered
    assert cov["erschlossen"].tolist() == [True, True, True]
    assert cov["ausreichend"].tolist() == [True, False, True]
    s = summarise(cov.assign(alle="x"), ["alle"]).iloc[0]
    assert s.einwohner_zensus == 60 and s.ausreichend == 40 and s.ohne_ausreichende_haltestelle == 20


def test_mild_radii_cover_at_least_as_many_people():
    cells = pd.DataFrame({"x": [0.0], "y": [0.0], "kreis": ["09176"], "einwohner": [5]})
    halts = pd.DataFrame({"x": [900.0], "y": [0.0], "kreis": ["09176"], "has_rail": [False],
                          "dep_werktag": [10], "klasse": ["erfüllt"]})
    assert not coverage(cells, halts, RADII["nvp"])["ausreichend"].item()
    assert coverage(cells, halts, RADII["mild"])["ausreichend"].item()


def test_day_specific_catchment_uses_the_departures_of_that_day():
    """A halt served only on weekdays counts for the weekday catchment, not for Sunday."""
    cells = pd.DataFrame({"x": [0.0], "y": [0.0], "kreis": ["09176"], "einwohner": [10]})
    halts = pd.DataFrame({"x": [100.0], "y": [0.0], "kreis": ["09176"], "has_rail": [False],
                          "dep_werktag": [20], "dep_sonntag": [0], "klasse": ["erfüllt"]})
    radii = {"stadt_bus": 300, "stadt_bahn": 600, "umland_bus": 500, "umland_bahn": 800}
    assert coverage(cells, halts, radii)["erschlossen"].iloc[0]
    assert not coverage(cells, halts, radii, dep_col="dep_sonntag")["erschlossen"].iloc[0]
