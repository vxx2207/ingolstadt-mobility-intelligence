# Hauptwahrzeichen je Gemeinde festlegen und Dateigrößen (nur Kopfdaten) messen
import json, re, subprocess, math, collections
from concurrent.futures import ThreadPoolExecutor
import pyproj
from shapely.geometry import shape, Point
D = 'dashboard/'; O = 'arbeit/osm/'
geo = json.load(open(D + 'gemeinden.geojson', encoding='utf-8')); gem = {g['ags']: g for g in json.load(open(D + 'oepnv.json', encoding='utf-8'))['gemeinden']}
poly = {f['properties']['ags']: shape(f['geometry']) for f in geo['features'] if f['properties']['ags'] in gem}
A = json.load(open(O + 'auswahl.json', encoding='utf-8')); to = pyproj.Transformer.from_crs(4326, 25832, always_xy=True)
try:
    for e in json.load(open(O + 'wz_extra.json', encoding='utf-8'))['elements']:
        c = e.get('center') or e; t = e['tags']; p = Point(c['lon'], c['lat']); a = next((k for k, q in poly.items() if q.contains(p)), None)
        if a and not any(t['name'] == x[1] for x in A[a]): A[a].append([0, t['name'], round(c['lat'], 5), round(c['lon'], 5), f"{e['type'][0]}{e['id']}"])
except FileNotFoundError: print('ohne Nachsuche')
# von Hand geprüfte Auswahl: erster Treffer ist das Hauptwahrzeichen
W = {'Ingolstadt': 'Neues Schloss|Liebfrauenmünster|Kreuztor|Pfeifturm|St. Maria de Victoria|Herzogskasten|Reduit Tilly|Turm Triva', 'Neuburg a.d. Donau': 'Schloss Neuburg|Hofkirche|St. Peter|Jagdschloss Grünau', 'Pfaffenhofen a.d. Ilm': 'Pfarrkirche St. Johannes Baptist|Rathaus-Turm|Spitalkirche', 'Schrobenhausen': 'Stadtpfarrkirche Sankt Jakob|Museum im Pflegschloss|Schloß Sandizell|Hebammenturm', 'Eichstätt': 'Willibaldsburg|Dom Mariä|Klosterkirche St. Walburg|Sommerresidenz|Ehemalige Fürstbischöfliche|Kloster Rebdorf', 'Manching': 'St. Peter|Kelten- und Römermuseum', 'Wolnzach': 'Sankt Laurentius|Rathaus', 'Geisenfeld': 'Stadtpfarrkirche St. Emmeran|Rathaus', 'Beilngries': 'St. Walburga|Schloss Hirschberg|Rathaus', 'Vohburg a.d. Donau': 'Burg Vohburg|St. Peter', 'Scheyern': 'Basilika Hl. Kreuz', 'Kipfenberg': 'Burg Kipfenberg|St. Johann Baptist', 'Wellheim': 'Burg.*Wellheim|Wellheim|Sankt', 'Dollnstein': 'Burg|St. Peter', 'Mörnsheim': 'Burg|Schloss|St. Anna|St. Johannes'}
out, fehlt = {}, []
for a, g in gem.items():
    l = []
    for m in (W.get(g['gemeinde']) or '').split('|'):
        x = next((x for x in A[a] if m and re.search(m, x[1]) and x not in l), None)
        if m and x: l.append(x)
    if not l: l = sorted(A[a], key=lambda z: -z[0])[:2]
    if not l: fehlt.append(g['gemeinde'])
    out[a] = l
json.dump(out, open(O + 'wahl.json', 'w', encoding='utf-8'), ensure_ascii=False)
print('ohne Wahrzeichen:', fehlt, '| Wahrzeichen:', sum(map(len, out.values())))
for n in ('Kipfenberg', 'Wellheim', 'Dollnstein', 'Mörnsheim', 'Eitensheim', 'Egweil', 'Ernsgaden', 'Buxheim', 'Denkendorf'):
    a = next(k for k, g in gem.items() if g['gemeinde'] == n); print(' ', n, [x[1] for x in out[a]])


def kachel(x, y): return int(x // 2000 * 2), int(y // 2000 * 2)


kern, wz = set(), set()
for a, l in out.items():
    for i, x in enumerate(l):
        e, n = to.transform(x[3], x[2]); wz.add(kachel(e, n))
        if i == 0: kern |= {kachel(e + dx, n + dy) for dx in (-600, 600) for dy in (-600, 600)}
s = json.load(open(D + 'sim/ingobility_sim.json', encoding='utf-8'))['cells']; alle = {kachel(x, y) for x, y in zip(s['x'], s['y'])}


def kopf(k):
    r = subprocess.run(['curl', '-sI', '--max-time', '30', '-A', 'data-check/1.0', f'https://download1.bayernwolke.de/a/lod2/citygml/{k[0]}_{k[1]}.gml'], capture_output=True, text=True).stdout
    m = re.search(r'(?i)content-length: (\d+)', r); return k, int(m.group(1)) if ' 200' in r.split('\n')[0] and m else 0


with ThreadPoolExecutor(4) as ex: G = dict(ex.map(kopf, sorted(alle | kern | wz)))
gb = lambda S: f"{len(S)} Dateien, {sum(G[k] for k in S) / 1e9:.1f} GB, größte {max(G[k] for k in S) / 1e6:.0f} MB, ohne Datei {sum(G[k] == 0 for k in S)}"
print('A nur Wahrzeichen          :', gb(wz)); print('B Wahrzeichen + Ortskerne  :', gb(wz | kern)); print('C jedes Gebäude der Region :', gb(alle | wz | kern))
json.dump({f'{k[0]}_{k[1]}': G[k] for k in sorted(wz | kern)}, open(O + 'liste_B.json', 'w'))
