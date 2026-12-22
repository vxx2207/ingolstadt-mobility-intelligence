# Lädt die Linienrouten aus OpenStreetMap (Overpass), nur für die Liniennummern der Sim-Datei.
# Aufruf: python scripts/linien/laden.py <arbeitsordner>
# Ergebnis: <arbeitsordner>/osm_routen_<n>.json (Rohdaten, ODbL; werden nach dem Umrechnen gelöscht)
import json, os, re, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARB = sys.argv[1] if len(sys.argv) > 1 else ''
BBOX = '48.33,10.88,49.17,11.97'
SERVER = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']


def norm(ref):
    """Liniennummer vereinheitlichen: Großschreibung, ohne Leerzeichen und Bindestriche, ohne Netz-Zusatz."""
    return re.sub(r'[\s\-]', '', re.sub(r'_[A-Za-z]+$', '', str(ref))).upper()


def main():
    os.makedirs(ARB, exist_ok=True)
    sim = json.load(open(os.path.join(ROOT, 'dashboard/sim/ingobility_sim.json'), encoding='utf-8'))
    refs = sorted({norm(p['line']) for p in sim['patterns']})
    teile = [refs[i:i + 30] for i in range(0, len(refs), 30)]
    for n, t in enumerate(teile):
        ziel = os.path.join(ARB, f'osm_routen_{n}.json')
        if os.path.exists(ziel): continue
        # OSM schreibt Nummern mal mit, mal ohne Leerzeichen: "RB 15" und "RB15" passen beide
        rx = '|'.join(re.sub(r'^([A-Z]+)(\d)', r'\1 ?\2', re.escape(r)) for r in t)
        q = f'[out:json][timeout:240][bbox:{BBOX}];relation["type"="route"]["route"~"^(bus|train|light_rail|tram|trolleybus)$"]["ref"~"^({rx})$",i];out geom;'
        for v in range(8):
            s = SERVER[v % len(SERVER)]
            r = subprocess.run(['curl', '-s', '--max-time', '300', '-A', 'ingobility-data/1.0', '--data-urlencode', f'data={q}', s, '-o', ziel + '.tmp', '-w', '%{http_code}'], capture_output=True, text=True)
            try:
                d = json.load(open(ziel + '.tmp', encoding='utf-8'))
                if r.stdout == '200' and 'elements' in d and not d.get('remark', '').startswith('runtime error'):
                    os.replace(ziel + '.tmp', ziel); print(n, len(t), 'Nummern', len(d['elements']), 'Routen', os.path.getsize(ziel) >> 10, 'KB', flush=True); break
            except Exception: pass
            time.sleep(8 * (v + 1))
        else:
            print(n, 'FEHLER'); sys.exit(1)


if __name__ == '__main__':
    main()
