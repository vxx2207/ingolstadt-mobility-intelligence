# Nachtrag: Eitensheim (St. Andreas, eine Kachel neu laden) und die Neuburger Hochhäuser aus dem ersten Versuch
import os, sys, json, pickle, subprocess, re
sys.path.insert(0, os.path.dirname(__file__))
from region import rings, B, G, S, ROH, to, back
import xml.etree.ElementTree as ET
from shapely.geometry import Polygon
from shapely.ops import unary_union
ID, NAME = 'DEBY_LOD2_4076126', 'St. Andreas'
D = 'dashboard/'; gem = json.load(open(D + 'oepnv.json', encoding='utf-8'))['gemeinden']; ags = next(g['ags'] for g in gem if g['gemeinde'] == 'Eitensheim')
bau = {}
for p in os.listdir(S + 'lod2_teil'):
    for b in pickle.load(open(S + 'lod2_teil/' + p, 'rb'))['bau']: bau[b[5]] = (p[:-4], b)
k, b = bau[ID]; f = ROH + k + '.gml'
subprocess.run(['curl', '-s', '--fail', '--max-time', '300', '-A', 'data-check/1.0', '-o', f, f'https://download1.bayernwolke.de/a/lod2/citygml/{k}.gml'], check=True)
teile = []
for _, el in ET.iterparse(f, events=('end',)):
    if el.tag != B + 'Building': continue
    if el.get(G + 'id') == ID:
        wand = [r for s in el.iter(B + 'WallSurface') for r in rings(s)]; dach = [r for s in el.iter(B + 'RoofSurface') for r in rings(s)]; grund = [r for s in el.iter(B + 'GroundSurface') for r in rings(s)]
        fp = unary_union([Polygon([p[:2] for p in r]) for r in grund]); teile.append({'w': '', 'e': 0, 'id': ID, 'h': float(el.findtext(B + 'measuredHeight')), 'fn': '3041', 'name': NAME, 'a': fp.area, 'fl': dach + wand, 'z0': min(p[2] for r in wand for p in r), 'x': fp.centroid.x, 'y': fp.centroid.y})
    el.clear()
os.remove(f); assert teile, 'Kirche nicht gefunden'
pickle.dump([(ags, 0, NAME, teile)], open(S + 'osm/nachtrag.pkl', 'wb')); print('Eitensheim', k, teile[0]['h'], 'm')
