# Alle LoD2-Kacheln der Region: laden, umrechnen, Rohdatei löschen. Wiederaufnehmbar.
# Ausgabe je Kachel: stadt/<kachel>.bin (gzip): uint32 nv, uint32 ni, nv*8 Byte Ecken (int16 x,y,z in dm, uint8 Licht|Typ<<4, uint8 Zufall), Indizes uint32
import sys, os, json, math, gzip, struct, subprocess, random, pickle, time
import xml.etree.ElementTree as ET
from multiprocessing import Pool
import numpy as np, pyproj
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union

S = 'arbeit/'; OUT = 'dashboard/stadt/'
ROH, TEIL = S + 'lod2_roh/', S + 'lod2_teil/'
B = '{http://www.opengis.net/citygml/building/1.0}'; G = '{http://www.opengis.net/gml}'
C = math.cos(math.radians(48.72)); DEG = 111194.93
to = pyproj.Transformer.from_crs(4326, 25832, always_xy=True); back = pyproj.Transformer.from_crs(25832, 4326, always_xy=True)


def ear(r):
    n = [0., 0., 0.]
    for i in range(len(r)):
        a, b = r[i], r[(i + 1) % len(r)]
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1])
    k = max(range(3), key=lambda i: abs(n[i]))
    if abs(n[k]) < 1e-6: return []
    if len(r) == 3: return [(0, 1, 2)]
    u = [(p[(k + 1) % 3], p[(k + 2) % 3]) for p in r]
    if n[k] < 0: u = [(q[1], q[0]) for q in u]
    ix = list(range(len(r))); t = []
    cr = lambda a, b, c: (u[b][0] - u[a][0]) * (u[c][1] - u[a][1]) - (u[b][1] - u[a][1]) * (u[c][0] - u[a][0])
    while len(ix) > 3:
        for i in range(len(ix)):
            a, b, c = ix[i - 1], ix[i], ix[(i + 1) % len(ix)]
            if cr(a, b, c) <= 1e-9: continue
            if any(cr(a, b, p) >= 0 and cr(b, c, p) >= 0 and cr(c, a, p) >= 0 for p in ix if p != a and p != b and p != c): continue
            t.append((a, b, c)); ix.pop(i); break
        else: ix.pop(0)
    t.append(tuple(ix)); return t


def rings(el):
    out = []
    for p in el.iter(G + 'Polygon'):
        r = p.find(f'{G}exterior//{G}posList')
        if r is None or not r.text: continue
        v = [float(x) for x in r.text.split()]; q = [(v[i], v[i + 1], v[i + 2]) for i in range(0, len(v) - 2, 3)]
        if len(q) > 3 and q[0] == q[-1]: q.pop()
        if len(q) > 2: out.append(q)
    return out


def kachel(k):
    ziel = OUT + k + '.bin'
    if os.path.exists(ziel) and os.path.exists(TEIL + k + '.pkl'): return k, 'da', 0, 0, 0, os.path.getsize(ziel)
    E, N = (int(x) * 1000 for x in k.split('_')); f = ROH + k + '.gml'; t0 = time.time()
    for v in range(4):
        r = subprocess.run(['curl', '-s', '--fail', '--max-time', '400', '-A', 'data-check/1.0', '-o', f, f'https://download1.bayernwolke.de/a/lod2/citygml/{k}.gml']).returncode
        if r == 0: break
        time.sleep(3 * (v + 1))
    else: return k, 'FEHLER laden', 0, 0, 0, 0
    with open(f, 'rb') as h:
        if b'<!DOCTYPE' in h.read(4000): os.remove(f); return k, 'FEHLER Format', 0, 0, 0, 0
    t1 = time.time(); gb = os.path.getsize(f)
    Z = json.load(open(S + 'osm/zellen_utm.json')) if not hasattr(kachel, 'z') else kachel.z; kachel.z = Z
    W = json.load(open(S + 'osm/wahl_utm.json', encoding='utf-8')) if not hasattr(kachel, 'w') else kachel.w; kachel.w = W
    za = np.array([z for z in Z if E - 150 < z[0] < E + 2150 and N - 150 < z[1] < N + 2150], float).reshape(-1, 3); wn = [w for w in W if E - 300 < w[0] < E + 2300 and N - 300 < w[1] < N + 2300]
    lo0, la0 = back.transform(E + 1000, N + 1000); rng = random.Random(E * 7 + N); V, I, nah, kirchen, n, licht, gesehen = [], [], [], [], 0, 0, set()
    for _, el in ET.iterparse(f, events=('end',)):
        if el.tag != B + 'Building': continue
        gid = el.get(G + 'id'); h = float(el.findtext(B + 'measuredHeight') or 0); fn = (el.findtext(B + 'function') or '').split('_')[-1]; name = el.findtext(G + 'name') or ''
        dach = [r for s in el.iter(B + 'RoofSurface') for r in rings(s)]; wand = [r for s in el.iter(B + 'WallSurface') for r in rings(s)]; grund = [r for s in el.iter(B + 'GroundSurface') for r in rings(s)]
        el.clear()
        if gid in gesehen or h < 2.6 or not wand or not grund: continue
        gesehen.add(gid); fp = [Polygon([p[:2] for p in r]) for r in grund]; fp = unary_union([p if p.is_valid else p.buffer(0) for p in fp])
        if fp.is_empty or fp.area < 22: continue
        x, y = fp.centroid.x, fp.centroid.y; fl, bew = 0, False
        if len(za):
            d = np.hypot(za[:, 0] - x, za[:, 1] - y); j = int(d.argmin()); bew = d[j] < 75; fl = int(za[j, 2]) if bew else 0
        z0 = min(p[2] for r in wand for p in r); fl_ = dach + wand
        for w in wn:
            e = fp.distance(Point(w[0], w[1]))
            if e < 130: nah.append({'w': w[2], 'e': e, 'id': gid, 'h': h, 'fn': fn, 'name': name, 'a': fp.area, 'fl': fl_, 'z0': z0, 'x': x, 'y': y})
        if fn in ('3041', '3031', '3038', '3048'): kirchen.append((x, y, h, fn, name, gid))
        xs, ys = zip(*[(p[0], p[1]) for r in fl_ for p in r]); lon, lat = back.transform(xs, ys); q = iter(zip(lon, lat)); idx = {}; b = len(V); z = rng.randrange(10, 246); typ = 0 if bew else 1
        for r in fl_:
            u = []
            for p in r: a, c = next(q); u.append(((a - lo0) * C * DEG, (c - la0) * DEG, p[2] - z0))
            for t in ear(u):
                for j in t:
                    key = (round(u[j][0] * 10), round(u[j][1] * 10), round(u[j][2] * 10))
                    if key not in idx: idx[key] = b + len(idx)
                    I.append(idx[key])
        V += [(*p, fl | typ << 4, z) for p in idx]; n += 1; licht += bool(fl & 4)
    os.remove(f)
    a = np.zeros(len(V), dtype=[('p', '<i2', 3), ('f', 'u1'), ('z', 'u1')])
    if V: a['p'] = np.clip(np.array([v[:3] for v in V]), -32767, 32767); a['f'] = [v[3] for v in V]; a['z'] = [v[4] for v in V]
    raw = struct.pack('<II', len(V), len(I)) + a.tobytes() + np.array(I, '<u4').tobytes(); gz = gzip.compress(raw, 9, mtime=0)
    open(ziel, 'wb').write(gz); pickle.dump({'nah': nah, 'bau': kirchen, 'n': n, 'licht': licht, 'lo': lo0, 'la': la0, 'tri': len(I) // 3}, open(TEIL + k + '.pkl', 'wb'))
    return k, 'ok', round(t1 - t0, 1), round(time.time() - t1, 1), n, len(gz), gb


if __name__ == '__main__':
    for d in (OUT, ROH, TEIL): os.makedirs(d, exist_ok=True)
    D = 'dashboard/'; s = json.load(open(D + 'sim/ingobility_sim.json', encoding='utf-8'))['cells']
    hs = json.load(open(OUT + 'haeuser.json', encoding='utf-8'))['h']; fl = hs[4::5]; assert len(fl) == len(s['x']) == 22649
    json.dump([[x, y, f] for x, y, f in zip(s['x'], s['y'], fl)], open(S + 'osm/zellen_utm.json', 'w'))
    wahl = json.load(open(S + 'osm/wahl.json', encoding='utf-8')); wl = []
    for a, l in wahl.items():
        for i, x in enumerate(l): e, n = to.transform(x[3], x[2]); wl.append([e, n, f'{a}|{i}'])
    json.dump(wl, open(S + 'osm/wahl_utm.json', 'w', encoding='utf-8'))
    K = {(int(x // 2000 * 2), int(y // 2000 * 2)) for x, y in zip(s['x'], s['y'])}
    for e, n, _ in wl: K |= {(int((e + dx) // 2000 * 2), int((n + dy) // 2000 * 2)) for dx in (-600, 600) for dy in (-600, 600)}
    K = sorted(f'{a}_{b}' for a, b in K); t0 = time.time(); ges = [0, 0, 0, 0]; err = []
    with Pool(3, maxtasksperchild=12) as p:
        for i, r in enumerate(p.imap_unordered(kachel, K), 1):
            if r[1].startswith('FEHLER'): err.append(r[0])
            ges[0] += r[4]; ges[1] += r[5]; ges[2] += r[6] if len(r) > 6 else 0
            if i % 25 == 0 or i == len(K): print(f'{i}/{len(K)}  {time.time() - t0:.0f}s  Gebäude {ges[0]}  fertig {ges[1] / 1e6:.1f} MB  geladen {ges[2] / 1e9:.2f} GB  Fehler {err}', flush=True)
    print('ENDE', 'Fehler' if err else 'ok', err)
