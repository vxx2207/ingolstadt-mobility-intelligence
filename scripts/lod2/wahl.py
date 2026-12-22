# Ordnet Kandidaten den 68 Gemeinden zu und schlägt je Gemeinde bis zu sechs Wahrzeichen vor
import json, re, collections
import pyproj
from shapely.geometry import shape, Point
from shapely.prepared import prep
D = 'dashboard/'; O = 'arbeit/osm/'
geo = json.load(open(D + 'gemeinden.geojson', encoding='utf-8')); gem = {g['ags']: g for g in json.load(open(D + 'oepnv.json', encoding='utf-8'))['gemeinden']}
poly = [(f['properties']['ags'], prep(shape(f['geometry']))) for f in geo['features'] if f['properties']['ags'] in gem]
el = {}
for n in ('burg', 'kirche', 'rat', 'wiki'):
    for e in json.load(open(O + f'wz_{n}.json', encoding='utf-8'))['elements']:
        if 'center' in e: el.setdefault((e['type'], e['id']), e)
raus = re.compile(r'(?i)friedhof|leichen|aussegnung|garage|wohnhaus|bauernhaus|stadel|scheune|wegkap|feldkap|hofkap|kindergarten|grundschule|stra(ß|ss)e \d|^haus |ehem\. (gasthaus|handwerker|schmied)|pfarrheim|gemeindehaus|königreichssaal|moschee|neuapost|feuerwehr|schützen')


def punkte(t):
    n = t['name']; s = 0; h = t.get('historic', '')
    if h in ('castle', 'palace') or re.search(r'(?i)schloss|burg\b|festung|residenz', n): s += 7
    if h == 'city_gate' or re.search(r'(?i)(stadt)?tor\b|(?<!kirch)turm\b', n): s += 5
    if h == 'monastery' or re.search(r'(?i)kloster|abtei|stift', n): s += 5
    if re.search(r'(?i)\bdom\b|münster|basilika|wallfahrt|asam|maria de victoria', n): s += 5
    if t.get('amenity') == 'place_of_worship' or t.get('building') in ('church', 'cathedral'): s += 2
    if re.search(r'(?i)pfarrkirche|stadtpfarr|stadtkirche', n): s += 2
    if re.search(r'(?i)kapelle|chapel', n) or t.get('building') == 'chapel': s -= 2
    if t.get('amenity') == 'townhall' or re.search(r'(?i)rathaus', n): s += 3
    if 'wikipedia' in t: s += 4
    if 'wikidata' in t: s += 1
    if t.get('ruins') or h == 'ruins': s -= 3
    return s


per = collections.defaultdict(list); tr = pyproj.Transformer.from_crs(4326, 25832, always_xy=True)
for e in el.values():
    t = e['tags']; c = e['center']
    if raus.search(t['name']): continue
    s = punkte(t)
    if s < 2: continue
    p = Point(c['lon'], c['lat']); a = next((k for k, q in poly if q.contains(p)), None)
    if a: per[a].append((s, t['name'], round(c['lat'], 5), round(c['lon'], 5), f"{e['type'][0]}{e['id']}"))
aus, kach = {}, collections.Counter()
for a, g in sorted(gem.items(), key=lambda z: -z[1]['einwohner_zensus']):
    l, seen = [], set()
    for x in sorted(per[a], key=lambda z: -z[0]):
        if x[1] in seen or any(abs(x[2] - y[2]) < .0002 and abs(x[3] - y[3]) < .0003 for y in l): continue
        seen.add(x[1]); l.append(x)
    n = 14 if g['einwohner_zensus'] > 1e5 else 8 if g['einwohner_zensus'] > 11000 else 5 if g['einwohner_zensus'] > 6000 else 3
    aus[a] = l[:n]
    print(f"{g['gemeinde']} ({g['einwohner_zensus']}) [{len(per[a])}]: " + ' · '.join(f'{x[1]} {x[0]}' for x in l[:n]))
json.dump(aus, open(O + 'auswahl.json', 'w', encoding='utf-8'), ensure_ascii=False)
for l in aus.values():
    for x in l: E, N = tr.transform(x[3], x[2]); kach[(int(E // 2000 * 2), int(N // 2000 * 2))] += 1
json.dump([list(k) for k in kach], open(O + 'kacheln.json', 'w'))
print('Gemeinden ohne Vorschlag:', [gem[a]['gemeinde'] for a in gem if not aus.get(a)]); print('Wahrzeichen', sum(map(len, aus.values())), 'Kacheln', len(kach))
