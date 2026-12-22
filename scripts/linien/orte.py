# Ortschaften der Nachtkarte: welche Orte (Ortsteile, Dörfer, Weiler) haben eine Abfahrt in Gehweite?
# Aufruf: python scripts/linien/orte.py <arbeitsordner>   → dashboard/stadt/orte.json
#
# 1. Lädt die Ortsnamen aus OpenStreetMap (Overpass; place = city, town, suburb, quarter, village, hamlet) nach
#    <arbeitsordner>/orte_roh.json (Rohdaten, ODbL, werden nach dem Umrechnen gelöscht).
# 2. Jeder Ort gehört zu der Gemeinde, in deren Grenze er liegt (dashboard/gemeinden.geojson).
# 3. Jede bewohnte Fläche aus dashboard/stadt/haeuser.json gehört zum nächsten Ort derselben Gemeinde, gewichtet
#    nach Größe: Abstand geteilt durch das Gewicht der Ortsart, nur innerhalb ihrer Reichweite (Stadt 6 km, Kleinstadt
#    4 km, Stadtteil 2 km, Ortsteil und Dorf 1,5 km, Weiler 700 m). So schluckt ein Weiler am Stadtrand kein
#    Stadtviertel ohne eigenen Namen. Liegt kein Ort in Reichweite, zählt die Fläche als „verstreut“.
#    Einwohner und Licht je Verkehrstag werden nur übernommen:
#    ein Haus ist hell, wenn im Modell eine Abfahrt in Gehweite liegt (dieselbe Regel wie auf der Karte).
# 4. Weitere Angebote, die nicht im Sollfahrplan stehen (Rufbus, Bürgerbus …), kommen aus
#    scripts/linien/weitere_angebote.json, jeweils mit Quelle (siehe docs/nachtkarte/weitere-angebote.md).
import json, os, subprocess, sys, time
import pyproj
from scipy.spatial import cKDTree
from shapely.geometry import Point, shape
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from laden import ROOT, SERVER, BBOX

ARB = sys.argv[1] if len(sys.argv) > 1 else ''
ZIEL = os.path.join(ROOT, 'dashboard/stadt/orte.json')
# Ortsart: (Gewicht, Reichweite in m)
ART = {'city': (4.0, 6000), 'town': (3.0, 4000), 'suburb': (1.6, 2000), 'quarter': (1.3, 1500), 'village': (1.3, 1500), 'hamlet': (0.6, 700)}
ARTEN = ('city', 'town', 'suburb', 'quarter', 'village', 'hamlet')
to = pyproj.Transformer.from_crs(4326, 25832, always_xy=True)


def laden():
    os.makedirs(ARB, exist_ok=True)
    ziel = os.path.join(ARB, 'orte_roh.json')
    if os.path.exists(ziel): return ziel
    q = f'[out:json][timeout:180][bbox:{BBOX}];nwr["place"~"^({"|".join(ARTEN)})$"]["name"];out center tags;'
    for v in range(8):
        s = SERVER[v % len(SERVER)]
        r = subprocess.run(['curl', '-s', '--max-time', '240', '-A', 'ingobility-data/1.0', '--data-urlencode', f'data={q}', s, '-o', ziel + '.tmp', '-w', '%{http_code}'], capture_output=True, text=True)
        try:
            d = json.load(open(ziel + '.tmp', encoding='utf-8'))
            if r.stdout == '200' and 'elements' in d and not d.get('remark', '').startswith('runtime error'):
                os.replace(ziel + '.tmp', ziel); print('Orte', len(d['elements']), os.path.getsize(ziel) >> 10, 'KB', flush=True); return ziel
        except Exception: pass
        time.sleep(8 * (v + 1))
    print('FEHLER'); sys.exit(1)


def main():
    roh = json.load(open(laden(), encoding='utf-8'))['elements']
    H = json.load(open(os.path.join(ROOT, 'dashboard/stadt/haeuser.json'), encoding='utf-8'))
    geo = json.load(open(os.path.join(ROOT, 'dashboard/gemeinden.geojson'), encoding='utf-8'))
    grenzen = [(f['properties']['ags'], shape(f['geometry'])) for f in geo['features']]
    ags = H['ags']; gi = {a: i for i, a in enumerate(ags)}
    # Orte je Gemeinde (ein Name je Gemeinde nur einmal: Knoten vor Fläche)
    orte = {a: [] for a in ags}; namen = set()
    for e in sorted(roh, key=lambda e: (e['type'] != 'node', e['id'])):
        lo, la = (e['lon'], e['lat']) if e['type'] == 'node' else (e['center']['lon'], e['center']['lat'])
        a = next((a for a, g in grenzen if g.contains(Point(lo, la))), None)
        n = e['tags']['name'].strip()
        if a not in orte or (a, n) in namen: continue
        namen.add((a, n)); orte[a].append({'n': n, 'typ': e['tags']['place'], 'lo': lo, 'la': la, 'xy': to.transform(lo, la), 'w': [0, 0, 0, 0]})
    rows = [H['h'][i:i + 5] for i in range(0, len(H['h']), 5)]
    verstreut = {a: [0, 0, 0, 0] for a in ags}
    baum = {a: cKDTree([o['xy'] for o in os_]) for a, os_ in orte.items() if os_}
    for lo, la, ew, g, bit in rows:
        a = ags[g]; ziel = verstreut[a]
        if a in baum:
            n = len(orte[a]); ds, ii = baum[a].query(to.transform(lo, la), k=min(12, n))
            if n == 1: ds, ii = [ds], [ii]
            best = min(((d / ART[orte[a][i]['typ']][0], i) for d, i in zip(ds, ii) if d <= ART[orte[a][i]['typ']][1]), default=None)
            if best: ziel = orte[a][best[1]]['w']
        ziel[0] += ew
        for k, b in enumerate((1, 2, 4)):
            if bit & b: ziel[k + 1] += ew
    zusatz = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'weitere_angebote.json'), encoding='utf-8'))
    out = {'hinweis': 'Ortsnamen: © OpenStreetMap-Mitwirkende, ODbL (https://www.openstreetmap.org/copyright). Einwohner und Licht je '
                      'Verkehrstag aus haeuser.json (Zensus 2022, Modell der Simulation). Ein Ort hat Licht, wenn im Modell eine geplante '
                      'Abfahrt in Gehweite liegt. Diese Datei steht unter der ODbL.',
           'felder': ['name', 'art', 'lon*1e5', 'lat*1e5', 'einwohner', 'hell werktag', 'hell samstag', 'hell sonntag'],
           'gemeinden': {}, 'weitere': [{k: w[k] for k in ('n', 'art', 'ab', 'zeiten', 'gem', 'q')} for w in zusatz['angebote']],
           'weitere_stand': zusatz['stand']}
    unbekannt = [a for w in zusatz['angebote'] for a in w['gem'] if a not in gi]
    if unbekannt: print('unbekannte Gemeinden in weitere_angebote.json:', unbekannt); sys.exit(1)
    for a in ags:
        liste = sorted((o for o in orte[a] if o['w'][0] > 0), key=lambda o: -o['w'][0])
        out['gemeinden'][a] = {'orte': [[o['n'], o['typ'], round(o['lo'] * 1e5), round(o['la'] * 1e5)] + o['w'] for o in liste], 'verstreut': verstreut[a]}
    open(ZIEL, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    alle = [o for g in out['gemeinden'].values() for o in g['orte']]
    print('Orte mit Einwohnern', len(alle), '| ohne Licht werktags', sum(o[5] == 0 for o in alle), 'sonntags', sum(o[7] == 0 for o in alle),
          '| verstreut', sum(v['verstreut'][0] for v in out['gemeinden'].values()), 'Einwohner |', os.path.getsize(ZIEL) >> 10, 'KB')


if __name__ == '__main__':
    main()
