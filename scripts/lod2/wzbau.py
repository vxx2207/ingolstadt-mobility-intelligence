# Baut aus den Teilergebnissen die Wahrzeichen (wz.js) und das Kachelverzeichnis
import sys, os, json, re, math, glob, pickle, gzip
sys.path.insert(0, os.path.dirname(__file__))
from region import ear, back, to, C, DEG, S, OUT, TEIL
D = 'dashboard/'
gem = {g['ags']: g for g in json.load(open(D + 'oepnv.json', encoding='utf-8'))['gemeinden']}; wahl = json.load(open(S + 'osm/wahl.json', encoding='utf-8'))
from shapely.geometry import shape, Point
geo = {f['properties']['ags']: shape(f['geometry']) for f in json.load(open(D + 'gemeinden.geojson', encoding='utf-8'))['features']}
nah, bau, idx, n, li, tri = {}, {}, {}, 0, 0, 0
for p in glob.glob(TEIL + '*.pkl'):
    k = os.path.basename(p)[:-4]; d = pickle.load(open(p, 'rb')); n += d['n']; li += d['licht']; tri += d['tri']
    if d['n']: idx[k] = [round(d['lo'], 6), round(d['la'], 6), os.path.getsize(OUT + k + '.bin')]
    for x in d['nah']: nah.setdefault(x['w'], {})[x['id']] = x
    for b in d['bau']: bau[b[5]] = b
KIR, SCH = {'3041', '3043', '3048'}, {'3031', '3038', '3048', '3034'}
istK = lambda s: bool(re.search(r'(?i)kirche|münster|dom\b|st\.|sankt|maria|mariä|heilig|hl\.|basilika|salvator|walburg', s)); istS = lambda s: bool(re.search(r'(?i)schlo(ss|ß)|burg\b|residenz|kloster|reduit|abtei', s))
kurz = lambda s: re.sub(r'^(Röm\.-kath\. |Kath\. |Katholische |Evang?\. )?(Pfarr- und Wallfahrtskirche|Pfarrkirche|Stadtpfarrkirche|Wallfahrtskirche) ', '', s).replace('Sankt ', 'St. ').replace('St.M', 'St. M').replace('St.A', 'St. A').strip()
aus, weg = [], []


def mesh(teile, lo, la):
    V, I, ix = [], [], {}; Z = min(t['z0'] for t in teile)
    for t in teile:
        dz = t['z0'] - Z if abs(t['z0'] - Z) < 12 else 0
        for r in t['fl']:
            u = []
            for p in r: a, c = back.transform(p[0], p[1]); u.append(((a - lo) * C * DEG, (c - la) * DEG, p[2] - t['z0'] + dz))
            for q in ear(u):
                for j in q:
                    key = tuple(round(v * 10) for v in u[j])
                    if key not in ix: ix[key] = len(V); V.append(key)
                    I.append(ix[key])
    return V, I


def nimm(a, i, name, teile):
    A = sum(t['a'] for t in teile); x = sum(t['x'] * t['a'] for t in teile) / A; y = sum(t['y'] * t['a'] for t in teile) / A; lo, la = back.transform(x, y); V, I = mesh(teile, lo, la)
    aus.append({'g': a, 'n': name, 'p': [round(lo, 6), round(la, 6)], 'h': round(max(t['h'] for t in teile), 1), 'r': round(max(math.hypot(v[0], v[1]) for v in V) / 10), 'm': int(i == 0), 'v': [c for v in V for c in v], 'i': I, 'f': teile[0]['fn'], 'ln': teile[0]['name']})


for a, l in wahl.items():
    for i, x in enumerate(l):
        c0 = c = list(nah.get(f'{a}|{i}', {}).values()); name = x[1]; soll = SCH if istS(name) else KIR if istK(name) else set()
        wort = [w for w in re.split(r'\W+', name.lower()) if len(w) > 4]
        sc = lambda t: t['e'] - (45 if t['fn'] in soll else 0) - (25 if any(w in t['name'].lower() for w in wort) else 0) - min(t['h'], 45) * .25 - (8 if t['a'] > 150 else 0)
        c = [t for t in c if t['e'] < 40 or (t['e'] < 125 and (t['fn'] in soll or any(w in t['name'].lower() for w in wort)))]
        if not c: weg.append((gem[a]['gemeinde'], name)); continue
        b = min(c, key=sc); teile = [b]
        if istS(name): teile += [t for t in c if t is not b and t['fn'] in SCH and math.hypot(t['x'] - b['x'], t['y'] - b['y']) < 95][:8]
        if re.search(r'Willibaldsburg|Hirschberg|Rebdorf|Basilika Hl|Burg Vohburg|Burg Kipfenberg|Burg Nassenfels|Grünau|Niederarnbach|Wackerstein', name): teile = [b] + [t for t in c0 if t is not b and t['a'] > 45][:26]
        nimm(a, i, kurz(name), teile)
# Hochhäuser Max-Peschel-Straße und Eitensheim gesondert (Rohflächen liegen nicht vor): siehe nachtrag.json
if os.path.exists(S + 'osm/nachtrag.pkl'):
    for a, i, name, teile in pickle.load(open(S + 'osm/nachtrag.pkl', 'rb')): nimm(a, i, name, teile)
ohne = [g['gemeinde'] for a, g in gem.items() if not any(w['g'] == a for w in aus)]
for a, g in gem.items():
    if not any(w['g'] == a and w['m'] for w in aus):
        w = next((w for w in aus if w['g'] == a), None)
        if w: w['m'] = 1
open(OUT + 'wahrzeichen.json', 'w', encoding='utf-8').write(json.dumps({'wahrzeichen': [{k: v for k, v in w.items() if k not in ('f', 'ln')} for w in aus], 'kacheln': idx}, ensure_ascii=False, separators=(',', ':')) + '\n')
b = open(OUT + 'wahrzeichen.json', 'rb').read()
print('Kacheln', len(idx), '| Gebäude', n, '| Dreiecke', tri, '| sonntags Licht', li, '| Stadtdaten MB', round(sum(v[2] for v in idx.values()) / 1e6, 1)); print('Wahrzeichen', len(aus), '| wahrzeichen.json', len(b) >> 10, 'KB, gepackt', len(gzip.compress(b)) >> 10, 'KB'); print('nicht gefunden', weg); print('Gemeinden ohne', ohne)
for a in gem:
    if gem[a]['gemeinde'] in ohne: print(gem[a]['gemeinde'], [(round(b[2]), b[3], b[4], b[5]) for b in bau.values() if geo[a].contains(Point(*back.transform(b[0], b[1])))][:5])
for w in aus:
    if w['h'] < 9 or w['r'] < 8: print('klein:', gem[w['g']]['gemeinde'], w['n'], w['h'], 'm r', w['r'], w['f'], w['ln'])
