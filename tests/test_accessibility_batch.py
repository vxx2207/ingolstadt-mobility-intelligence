"""End-to-end tests for staged PBF, tile ownership, provenance and published data types.

Taken over from the Codex pilot (test_accessibility_batch.py); scratch files in the system temp dir.
"""
import copy
import csv
import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import duckdb
import osmium
from pyproj import Transformer

from ingomob.accessibility.batch import run, sha256
from ingomob.accessibility.stage_input import stage

ROOT = Path(__file__).resolve().parent
GX, GY = 680_000, 5_405_000


def write_rows(path, fields, rows):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(fields)
        writer.writerows(rows)


def fixture(root):
    root.mkdir()
    (root / "tiles").mkdir()
    osm = root / "tiles/alpha.osm.pbf"
    trans = Transformer.from_crs(25832, 4326, always_xy=True)
    with osmium.SimpleWriter(str(osm)) as writer:
        for ident, (x, y) in enumerate(((0,0), (600,0), (0,400), (600,400)), 1):
            lonlat = trans.transform(GX+x, GY+y)
            writer.add_node(osmium.osm.mutable.Node(id=ident, version=1, location=lonlat))
        writer.add_way(osmium.osm.mutable.Way(id=1, version=1, nodes=(1,2), tags={"highway":"footway"}))
        writer.add_way(osmium.osm.mutable.Way(id=2, version=1, nodes=(3,4), tags={"highway":"footway"}))
    write_rows(root / 'cells.csv', ('gitter_id','x','y','einwohner','ags','kreis'),
               [('routed',GX+10,GY,100,'09161000','09161'),
                ('unreachable',GX+25,GY+400,20,'09176001','09176'),
                ('unknown',GX+80,GY+200,30,'09176001','09176'),
                ('edge',GX-480,GY-480,50,'09176001','09176')])
    write_rows(root / 'stops.csv', ('entrance_id','stop_id','x','y','network_node'),
               [('synthetic-entrance','synthetic-stop',GX+290,GY,'')])

    def item(name):
        return {"file":name,"sha256":sha256(root / name)}

    config = dict(schema="ingobility-accessibility-input/1", crs=25832, scope="sample", expected_cells=4,
                  expected_population=200, service_date="2026-12-01", census_date="2022-05-15",
                  osm_snapshot="2026-12-01", delfi_version="synthetic", cells=item('cells.csv'),
                  stops=item('stops.csv'), tiles=[dict(id='alpha', osm=item('tiles/alpha.osm.pbf'),
                      core=[GX-490,GY-490,GX+1_000,GY+1_000],
                      support=[GX-500,GY-500,GX+1_200,GY+1_200], osm_complete=True, stops_complete=True)])
    (root / 'manifest.json').write_text(json.dumps(config), encoding='utf-8')
    return config


class BatchTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='access-synthetic-')
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / 'input'
        self.config = fixture(self.source)
        self.manifest = self.source / 'manifest.json'
        self.output = self.root / 'result'

    def bundle(self, extra=None):
        path = self.root / 'input.zip'
        with ZipFile(path, 'w', compression=ZIP_DEFLATED) as out:
            for source in self.source.rglob('*'):
                if source.is_file():
                    out.write(source, source.relative_to(self.source).as_posix())
            if extra:
                out.writestr(extra, 'unapproved')
        return path

    def test_artifact_to_parquet_and_summary_keeps_four_states_distinct(self):
        staged = self.root / 'staged'
        stage(self.bundle(), staged, sha256(self.manifest))
        report = run(staged / 'manifest.json', self.output)
        self.assertEqual(report['statuses'], {s:1 for s in ('routed','unreachable','not_computable','edge_critical')})
        self.assertEqual(report['population'], 200)
        with duckdb.connect() as con:
            rows = con.execute("""
                SELECT gitter_id,reachable_5,(walk_m IS NULL),district FROM read_parquet(?) ORDER BY gitter_id
            """, [str(self.output / 'cells.parquet')]).fetchall()
        self.assertEqual(rows,[('edge',None,True,'09176'),('routed',True,False,'09161'),
                               ('unknown',None,True,'09176'),('unreachable',False,True,'09176')])
        with (self.output / 'coverage.csv').open(encoding='utf-8',newline='') as stream:
            overall = next(r for r in csv.DictReader(stream) if r['scope']=='sample')
        self.assertEqual([int(overall[k]) for k in ('population','confirmed_5','unknown_5','people_unreachable')],
                         [200,100,80,20])
        self.assertTrue((self.output / 'inputs.json').exists())
        self.assertTrue((self.output / 'tile-diagnostics.json').exists())
        self.assertIn('OpenStreetMap contributors', (self.output / 'ATTRIBUTION.txt').read_text(encoding='utf-8'))

    def test_input_checksum_failure_does_not_create_results(self):
        with (self.source / 'cells.csv').open('ab') as stream:
            stream.write(b'\n')
        with self.assertRaisesRegex(ValueError, 'checksum'):
            run(self.manifest, self.output)
        self.assertFalse(self.output.exists())

    def test_overlapping_core_rejected_for_duplicate_ownership(self):
        clone = copy.deepcopy(self.config['tiles'][0])
        clone['id'] = 'overlap'
        self.config['tiles'].append(clone)
        self.manifest.write_text(json.dumps(self.config), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'exactly one core'):
            run(self.manifest, self.output)

    def test_vgi_requires_reference_population_and_buffer(self):
        self.config['scope'] = 'vgi'
        self.manifest.write_text(json.dumps(self.config), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'insufficient halo'):
            run(self.manifest, self.output)
        self.config['tiles'][0]['support'] = [GX-3000,GY-3000,GX+3000,GY+3000]
        self.manifest.write_text(json.dumps(self.config), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'Census totals'):
            run(self.manifest, self.output)

    def test_unapproved_artifact_and_path_traversal_are_rejected(self):
        good = self.bundle()
        dest = self.root / 'staged'
        with self.assertRaisesRegex(ValueError, 'approved copy'):
            stage(good, dest, '0'*64)
        bad = self.bundle('../undesired')
        with self.assertRaisesRegex(ValueError, 'approved input layout'):
            stage(bad, dest, sha256(self.manifest))
        self.assertFalse(dest.exists())


if __name__ == '__main__':
    unittest.main()
