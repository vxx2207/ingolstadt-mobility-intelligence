# Ordnet jedem Fahrtmuster der Sim-Datei einen Straßenverlauf aus OpenStreetMap zu und schreibt
# dashboard/stadt/linien.json. Aufruf: python scripts/linien/linien.py <arbeitsordner mit osm_routen_*.json>
#
# Vorgehen je Fahrtmuster (Haltestellen in Reihenfolge):
#   1. OSM-Routen mit derselben vereinheitlichten Nummer (laden.py: norm) sind Kandidaten.
#   2. Die Wege einer Route werden in Reihenfolge zu einer Linie zusammengesetzt.
#   3. Gewählt wird die Route, bei der die meisten Haltestellen höchstens 60 m neben dem Weg liegen und deren
#      Projektion in Fahrtrichtung zunimmt (die Route darf in Gegenrichtung erfasst sein).
#   4. Von Halt zu Halt wird der Weg ausgeschnitten. Liegt ein Halt zu weit weg, läuft die Projektion rückwärts
#      oder ist der Umweg unplausibel lang, wird der Abschnitt gerade verbunden und so markiert.
# Abschnitte zwischen denselben zwei Haltestellen werden nur einmal gespeichert.
import glob, json, math, os, re, sys
import pyproj
from shapely.geometry import LineString, Point
from shapely.ops import substring
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from laden import norm, ROOT

ARB = sys.argv[1] if len(sys.argv) > 1 else ''
NAH, WEIT = 60, 90                     # m: Halt gilt als „am Weg“ / Abschnitt darf noch ausgeschnitten werden
to = pyproj.Transformer.from_crs(4326, 25832, always_xy=True); back = pyproj.Transformer.from_crs(25832, 4326, always_xy=True)
DAYS = ['werktag', 'samstag', 'sonntag']


def kette(rel):
    """Wege einer Route in Reihenfolge zu einer Koordinatenliste (UTM) zusammensetzen."""
    ws = [m['geometry'] for m in rel['members'] if m['type'] == 'way' and m.get('geometry') and m.get('role', '') in ('', 'forward', 'backward', 'main', 'route')]
    ws = [[to.transform(p['lon'], p['lat']) for p in w] for w in ws if len(w) > 1]
    if not ws: return None
    d = lambda a, b: math.hypot(a[0] - b[0], a[1] - b[1])
    if len(ws) > 1:   # Richtung des ersten Wegs nach dem Anschluss an den zweiten
        a, b = ws[0], ws[1]
        if min(d(a[0], b[0]), d(a[0], b[-1])) < min(d(a[-1], b[0]), d(a[-1], b[-1])): ws[0] = a[::-1]
    c = list(ws[0])
    for w in ws[1:]:
        if d(c[-1], w[-1]) < d(c[-1], w[0]): w = w[::-1]
        c += w[1:] if d(c[-1], w[0]) < 1 else w
    return LineString(c) if len(c) > 1 else None


def main():
    sim = json.load(open(os.path.join(ROOT, 'dashboard/sim/ingobility_sim.json'), encoding='utf-8'))
    oe = json.load(open(os.path.join(ROOT, 'dashboard/oepnv.json'), encoding='utf-8'))
    SH = sim['halts']; HX = list(zip(SH['x'], SH['y']))
    hidx = {h['halt_id']: i for i, h in enumerate(oe['haltestellen'])}            # Index wie in der App
    sim2app = [hidx.get(i, -1) for i in SH['id']]
    ags = [h.get('ags') for h in oe['haltestellen']]
    routen = {}
    for f in sorted(glob.glob(os.path.join(ARB, 'osm_routen_*.json'))):
        for r in json.load(open(f, encoding='utf-8'))['elements']:
            ln = kette(r)
            if ln is not None and ln.length > 50: routen.setdefault(norm(r['tags'].get('ref', '')), []).append((r['id'], ln, r['tags'].get('route', '')))
    # Linien gleichen Namens sind nur dann eine Linie, wenn ihre Fahrtmuster Haltestellen teilen
    # (sonst z. B. Stadtbus 2 in Neuburg und Stadtbus 2 in Pfaffenhofen)
    teil = {p['id']: p['id'] for p in sim['patterns']}
    def wurzel(x):
        while teil[x] != x: teil[x] = teil[teil[x]]; x = teil[x]
        return x
    for name in {p['line'] for p in sim['patterns']}:
        erst = {}
        for p in sim['patterns']:
            if p['line'] != name: continue
            for h in p['halts']:
                if h in erst: teil[wurzel(p['id'])] = wurzel(erst[h])
                else: erst[h] = p['id']
    komp = {p['id']: wurzel(p['id']) for p in sim['patterns']}
    gname = {g['ags']: g['gemeinde'] for g in oe['gemeinden']}
    agn = {l['id']: l['agency_name'] for l in oe['linien']}
    seg, segid = [], {}                                                       # gemeinsame Abschnitte
    linien, stat = {}, {'abschnitte': 0, 'osm': 0, 'gerade': 0, 'muster': 0, 'muster_osm': 0}
    for p in sim['patterns']:
        if not any(p['starts'][d] for d in DAYS) or len(p['halts']) < 2: continue
        H = [HX[i] for i in p['halts']]; best = None
        for rid, ln, art in routen.get(norm(p['line']), []):
            for l2 in (ln, LineString(list(ln.coords)[::-1])):
                ds = [l2.distance(Point(h)) for h in H]; pr = [l2.project(Point(h)) for h in H]
                nah = sum(x <= NAH for x in ds) / len(H); auf = sum(pr[i + 1] > pr[i] for i in range(len(H) - 1)) / (len(H) - 1)
                sc = nah + .5 * auf
                if nah >= .5 and (best is None or sc > best[0]): best = (sc, l2, ds, pr, rid)
        ref, osm_n = [], 0
        for i in range(len(H) - 1):
            a, b = p['halts'][i], p['halts'][i + 1]; k = (a, b)
            if k in segid and seg[segid[k]][0] == 1: ref.append(segid[k]); osm_n += 1; continue
            if (b, a) in segid and seg[segid[(b, a)]][0] == 1: ref.append(-segid[(b, a)] - 1); osm_n += 1; continue
            g, fl = None, 0
            if best:
                _, l2, ds, pr, _ = best; luft = math.dist(H[i], H[i + 1])
                if ds[i] <= WEIT and ds[i + 1] <= WEIT and pr[i + 1] > pr[i] and pr[i + 1] - pr[i] < 3 * luft + 400:
                    c = list(substring(l2, pr[i], pr[i + 1]).coords)
                    g = LineString([H[i]] + c + [H[i + 1]]).simplify(4).coords; fl = 1
            if g is None:
                if k in segid: ref.append(segid[k]); continue
                if (b, a) in segid: ref.append(-segid[(b, a)] - 1); continue
                g = [H[i], H[i + 1]]
            lo, la = back.transform([x for x, _ in g], [y for _, y in g])
            pts = [(round(x * 1e5), round(y * 1e5)) for x, y in zip(lo, la)]
            flat = [fl, pts[0][0], pts[0][1]] + [v for j in range(1, len(pts)) for v in (pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1])]
            if k in segid: seg[segid[k]] = flat
            else: segid[k] = len(seg); seg.append(flat)
            ref.append(segid[k]); osm_n += fl
        stat['muster'] += 1; stat['muster_osm'] += osm_n == len(ref)
        name = p['line'].replace('_VGI', ''); key = (name, bool(p['rail']), komp[p['id']])
        L = linien.setdefault(key, {'n': name, 'art': 'bahn' if p['rail'] else 'bus', 'ag': p['agency'], 'ids': set(), 'gem': set(), 'mu': [], 'halte': {}})
        for i in p['halts']:
            a = ags[sim2app[i]] if sim2app[i] >= 0 else None
            if a: L['halte'][a] = L['halte'].get(a, 0) + 1
        L['ids'].add(f"{p['route']}|{p['dir']}")
        L['gem'] |= {ags[sim2app[i]] for i in p['halts'] if sim2app[i] >= 0 and ags[sim2app[i]]}
        L['mu'].append({'k': p['headsign'], 'h': [sim2app[i] for i in p['halts']], 's': ref, 'o': [round(x / 60, 1) for x in p['offs']],
                        'z': [[round(x / 60) for x in p['starts'][d]] for d in DAYS]})
    for f in seg: stat['abschnitte'] += 1; stat['osm' if f[0] else 'gerade'] += 1
    # Teile zusammenführen: Bahnlinien immer ganz, Busse je Hauptort (Varianten im selben Ort sind eine Linie)
    ganz = {}
    for (n, rail, _), L in linien.items():
        ort = gname.get(max(L['halte'], key=L['halte'].get), '') if L['halte'] else ''
        M = ganz.setdefault((n, rail, '' if rail else ort), {**L, 'ids': set(), 'gem': set(), 'mu': [], 'halte': {}})
        M['ids'] |= L['ids']; M['gem'] |= L['gem']; M['mu'] += L['mu']
        for k, v in L['halte'].items(): M['halte'][k] = M['halte'].get(k, 0) + v
    linien = ganz
    aus = []; zahl = {}
    for (n, _, _), L in linien.items(): zahl[n] = zahl.get(n, 0) + 1
    for (n, _, _), L in sorted(linien.items(), key=lambda kv: (kv[1]['art'] != 'bahn', [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', kv[0][0])])):
        z = [sum(len(m['z'][d]) for m in L['mu']) for d in range(3)]
        ort = gname.get(max(L['halte'], key=L['halte'].get), '') if L['halte'] else ''
        ag = next((agn[i] for i in sorted(L['ids']) if agn.get(i) and not re.match(r'^Omnibus\d*$', agn[i])), '')
        del L['halte']
        aus.append({**L, 'id': n if zahl[n] == 1 else f"{n} {re.sub(r' a\.d\..*', '', ort)}", 'ort': ort, 'ag': ag, 'ids': sorted(L['ids']), 'gem': sorted(L['gem']), 'fahrten': z})
    # eindeutige Kennung für die Adresse: Ersatzbusse heißen oft wie die Bahnlinie
    vergeben = set()
    for L in aus:
        if L['id'] in vergeben: L['id'] += ' Bus' if L['art'] == 'bus' else ' Bahn'
        vergeben.add(L['id'])
    out = {'hinweis': 'Linienverläufe: © OpenStreetMap-Mitwirkende, ODbL (https://www.openstreetmap.org/copyright). Abschnitte mit Kennung 0 sind gerade zwischen Haltestellen verbunden. Diese Datei steht unter der ODbL.',
           'stand': {'osm': sorted({os.path.basename(f) for f in glob.glob(os.path.join(ARB, 'osm_routen_*.json'))}).__len__(), 'sim': sim['meta']['generated']},
           'statistik': stat, 'abschnitte': seg, 'linien': aus}
    ziel = os.path.join(ROOT, 'dashboard/stadt/linien.json')
    open(ziel, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    print('Linien', len(aus), '| Muster', stat['muster'], 'davon ganz entlang der Straße', stat['muster_osm'], '| Abschnitte', stat['abschnitte'], 'davon OSM', stat['osm'], 'gerade', stat['gerade'], '|', os.path.getsize(ziel) >> 10, 'KB')


if __name__ == '__main__':
    main()
