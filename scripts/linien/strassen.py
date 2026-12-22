# Ersetzt gerade verbundene Abschnitte in dashboard/stadt/linien.json durch einen Weg über das Straßennetz.
# Aufruf nach doppelt.py: python scripts/linien/strassen.py <arbeitsordner>
#
# 1. Lädt aus OpenStreetMap (Overpass) die busfähigen Straßen in Kacheln um die geraden Abschnitte
#    (500 m Rand) nach <arbeitsordner>/strassen_<n>.json. Rohdaten, ODbL, werden nach dem Umrechnen gelöscht.
#    Bricht ein Teil ab, setzt ein neuer Aufruf dort fort.
# 2. Sucht je Abschnitt den kürzesten Weg von Haltestelle zu Haltestelle (Dijkstra): Einbahnstraßen gelten, außer
#    wenn sie für Busse freigegeben sind; Wege für Anlieger und Fußgänger nur, wenn Busse dort fahren dürfen;
#    Erschließungsstraßen kosten etwas, Zufahrtswege deutlich mehr. Eine Haltestelle hängt am nächsten
#    Straßenpunkt, höchstens 150 m entfernt.
# 3. Übernimmt den Weg nur, wenn er höchstens max(2 × Luftlinie, Luftlinie + 1 km) lang ist, und markiert ihn mit
#    Kennung 2 („aus dem Straßennetz berechnet“). Sonst bleibt der Abschnitt gerade (Kennung 0).
import glob, json, math, os, subprocess, sys, time
import numpy as np
import pyproj
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shapely.geometry import LineString
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from laden import ROOT, SERVER
from doppelt import zaehle

ARB = sys.argv[1] if len(sys.argv) > 1 else ''
ZIEL = os.path.join(ROOT, 'dashboard/stadt/linien.json')
RAND, ZELLE, KACHEL, FANG = 500, 250, 5000, 150          # m
to = pyproj.Transformer.from_crs(4326, 25832, always_xy=True); back = pyproj.Transformer.from_crs(25832, 4326, always_xy=True)
KLASSEN = 'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|busway|road'
KOSTEN = {'service': 3.0, 'residential': 1.3, 'living_street': 1.5, 'unclassified': 1.1, 'busway': 0.9, 'road': 1.5}
FREI = ('yes', 'designated', 'permissive')


def punkte(s):
    lo, la = s[1], s[2]; p = [(lo, la)]
    for i in range(3, len(s), 2): lo += s[i]; la += s[i + 1]; p.append((lo, la))
    return [to.transform(x / 1e5, y / 1e5) for x, y in p]


def kacheln(X):
    """Kacheln (UTM-Rechtecke) um alle geraden Abschnitte, aus einem 250-m-Raster zusammengefasst."""
    zellen = set()
    for s in X['abschnitte']:
        if s[0] != 0: continue
        p = punkte(s); (x0, x1), (y0, y1) = sorted([p[0][0], p[-1][0]]), sorted([p[0][1], p[-1][1]])
        for x in range(int((x0 - RAND) // ZELLE), int((x1 + RAND) // ZELLE) + 1):
            for y in range(int((y0 - RAND) // ZELLE), int((y1 + RAND) // ZELLE) + 1): zellen.add((x, y))
    k = ZELLE * 1.0; per = KACHEL // ZELLE; box = {}
    for x, y in zellen:
        t = (x // per, y // per); b = box.get(t)
        box[t] = (x, y, x, y) if not b else (min(b[0], x), min(b[1], y), max(b[2], x), max(b[3], y))
    out = []
    for t in sorted(box):
        x0, y0, x1, y1 = box[t]
        lo0, la0 = back.transform(x0 * k, y0 * k); lo1, la1 = back.transform((x1 + 1) * k, (y1 + 1) * k)
        out.append((round(la0, 5), round(lo0, 5), round(la1, 5), round(lo1, 5)))
    return out, len(zellen) * k * k / 1e6


def laden(X):
    os.makedirs(ARB, exist_ok=True)
    ks, km2 = kacheln(X)
    teile = [ks[i:i + 8] for i in range(0, len(ks), 8)]
    print(len(ks), 'Kacheln,', round(km2), 'km², in', len(teile), 'Teilen', flush=True)
    for n, t in enumerate(teile):
        ziel = os.path.join(ARB, f'strassen_{n}.json')
        if os.path.exists(ziel): continue
        bb = [f'{s},{w},{nn},{e}' for s, w, nn, e in t]
        q = '[out:json][timeout:300];(' + ''.join(
            f'way["highway"~"^({KLASSEN})$"]({b});way["highway"="service"]["service"!~"^(driveway|parking_aisle|drive-through|emergency_access)$"]({b});way["highway"~"^(pedestrian|track)$"]["bus"~"^(yes|designated)$"]({b});'
            for b in bb) + ');out geom;'
        for v in range(8):
            s = SERVER[v % len(SERVER)]
            r = subprocess.run(['curl', '-s', '--max-time', '400', '-A', 'ingobility-data/1.0', '--data-urlencode', f'data={q}', s, '-o', ziel + '.tmp', '-w', '%{http_code}'], capture_output=True, text=True)
            try:
                d = json.load(open(ziel + '.tmp', encoding='utf-8'))
                if r.stdout == '200' and 'elements' in d and not d.get('remark', '').startswith('runtime error'):
                    os.replace(ziel + '.tmp', ziel); print(n, 'Wege', len(d['elements']), os.path.getsize(ziel) >> 10, 'KB', flush=True); break
            except Exception: pass
            time.sleep(8 * (v + 1))
        else:
            print(n, 'FEHLER'); sys.exit(1)


def netz():
    """Straßengraph: Knoten (UTM), gerichtete Kanten mit Kosten und Länge."""
    idx, xy, kanten, gesehen = {}, [], {}, set()
    for f in sorted(glob.glob(os.path.join(ARB, 'strassen_*.json'))):
        for w in json.load(open(f, encoding='utf-8'))['elements']:
            if w['type'] != 'way' or w['id'] in gesehen or not w.get('geometry'): continue
            gesehen.add(w['id']); tg = w.get('tags', {}); hw = tg.get('highway', '')
            bus = any(tg.get(k) in FREI for k in ('bus', 'psv'))
            if any(tg.get(k) in ('no', 'private') for k in ('access', 'motor_vehicle', 'vehicle')) and not bus: continue
            ow = tg.get('oneway', 'no')
            if ow == 'no' and (tg.get('junction') in ('roundabout', 'circular') or hw in ('motorway',)): ow = 'yes'
            if tg.get('oneway:bus') == 'no' or tg.get('oneway:psv') == 'no' or hw == 'busway': ow = 'no'
            fak = KOSTEN.get(hw, 1.0) if not (bus and hw in ('pedestrian', 'track', 'service')) else 1.2
            ids = []
            for nd, g in zip(w['nodes'], w['geometry']):
                if nd not in idx: idx[nd] = len(xy); xy.append(to.transform(g['lon'], g['lat']))
                ids.append(idx[nd])
            for a, b in zip(ids, ids[1:]):
                if a == b: continue
                l = math.dist(xy[a], xy[b]); c = l * fak
                if ow in ('yes', 'true', '1', 'no'):
                    if (a, b) not in kanten or kanten[(a, b)][0] > c: kanten[(a, b)] = (c, l)
                if ow in ('-1', 'reverse', 'no'):
                    if (b, a) not in kanten or kanten[(b, a)][0] > c: kanten[(b, a)] = (c, l)
    n = len(xy); ks = list(kanten.items())
    r = np.fromiter((k[0] for k, _ in ks), int, len(ks)); c = np.fromiter((k[1] for k, _ in ks), int, len(ks))
    G = csr_matrix((np.fromiter((v[0] for _, v in ks), float, len(ks)), (r, c)), shape=(n, n))
    laenge = {k: v[1] for k, v in ks}
    benutzt = np.zeros(n, bool); benutzt[r] = True; benutzt[c] = True
    return np.array(xy), G, laenge, benutzt


def main():
    X = json.load(open(ZIEL, encoding='utf-8'))
    laden(X)
    xy, G, laenge, benutzt = netz()
    knoten = np.nonzero(benutzt)[0]; baum = cKDTree(xy[knoten])
    print('Straßennetz', len(knoten), 'Knoten,', G.nnz, 'Kanten', flush=True)
    neu = gerade = 0
    for k, s in enumerate(X['abschnitte']):
        if s[0] != 0: continue
        p = punkte(s); A, B = p[0], p[-1]; luft = math.dist(A, B); erlaubt = max(2 * luft, luft + 1000)
        qa = [knoten[i] for d, i in zip(*baum.query(A, k=8, distance_upper_bound=FANG)) if d <= FANG]
        qb = {knoten[i]: d for d, i in zip(*baum.query(B, k=8, distance_upper_bound=FANG)) if d <= FANG}
        weg = None
        if qa and qb:
            dist, pred, quelle = dijkstra(G, directed=True, indices=qa, min_only=True, return_predecessors=True, limit=erlaubt * 2)
            ziel = min(qb, key=lambda j: dist[j] + qb[j])
            if np.isfinite(dist[ziel]):
                kette = [ziel]
                while pred[kette[-1]] >= 0: kette.append(pred[kette[-1]])
                kette.reverse()
                m = sum(laenge[(a, b)] for a, b in zip(kette, kette[1:])) + math.dist(A, xy[kette[0]]) + math.dist(xy[kette[-1]], B)
                if m <= erlaubt: weg = [tuple(xy[i]) for i in kette]
        if weg is None: gerade += 1; continue
        # vereinfacht wird nur der Straßenweg: erster und letzter Straßenpunkt bleiben, davor und danach die Haltestellen
        g = [A] + (list(LineString(weg).simplify(4).coords) if len(weg) > 1 else weg) + [B]
        lo, la = back.transform([x for x, _ in g], [y for _, y in g])
        pts = [(round(x * 1e5), round(y * 1e5)) for x, y in zip(lo, la)]
        X['abschnitte'][k] = [2, pts[0][0], pts[0][1]] + [v for j in range(1, len(pts)) for v in (pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1])]
        neu += 1
    zaehle(X)
    X['hinweis'] = ('Linienverläufe: © OpenStreetMap-Mitwirkende, ODbL (https://www.openstreetmap.org/copyright). Kennung 1: Linienroute aus '
                    'OpenStreetMap; Kennung 2: kürzester Weg über das Straßennetz aus OpenStreetMap berechnet; Kennung 0: gerade zwischen '
                    'Haltestellen verbunden. Diese Datei steht unter der ODbL.')
    X['stand']['strassen'] = len(glob.glob(os.path.join(ARB, 'strassen_*.json')))
    open(ZIEL, 'w', encoding='utf-8').write(json.dumps(X, ensure_ascii=False, separators=(',', ':')))
    st = X['statistik']
    print('berechnet', neu, '| weiter gerade', gerade, '| Abschnitte', st['abschnitte'], 'OSM', st['osm'], 'berechnet', st['berechnet'], 'gerade', st['gerade'],
          '| Muster ganz auf der Straße', st['muster_strasse'], 'von', st['muster'], '|', os.path.getsize(ZIEL) >> 10, 'KB')


if __name__ == '__main__':
    main()
