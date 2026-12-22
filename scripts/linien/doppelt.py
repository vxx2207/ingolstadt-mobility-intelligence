# Fasst doppelte Fahrten in dashboard/stadt/linien.json zusammen (nur für die Nachtkarte; die Fachdatenpakete
# und alle Kennzahlen bleiben unverändert). Aufruf nach linien.py: python scripts/linien/doppelt.py
#
# 1. Innerhalb einer Linie: Bei Fahrtmustern mit genau denselben Haltestellen zählt jede Startzeit einmal.
# 2. Zwischen Linien: Fährt eine Linie nur Fahrten, die eine andere Linie genauso fährt, fällt sie weg.
#    Zwei Fahrten gelten als gleich, wenn mindestens 80 % der Halte der kürzeren Fahrt in derselben Reihenfolge
#    auch in der anderen liegen und beide den ersten gemeinsamen Halt zur selben Minute (± 1) erreichen.
#    Decken sich zwei Linien gegenseitig, bleibt die mit der kleineren Nummer (Stadtbus 1 statt 401).
# Alles Entfernte steht unter "zusammengefasst" (Haltefolge, Fahrzeiten und Startzeiten), damit die Summe der Fahrten
# weiter mit der Sim-Datei abgeglichen werden kann. Ein zweiter Aufruf ändert nichts mehr.
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from laden import ROOT

ZIEL = os.path.join(ROOT, 'dashboard/stadt/linien.json')
ANTEIL, TOL = 0.8, 1


def nummer(n):
    return [(0, int(x), '') if x.isdigit() else (1, 0, x) for x in re.split(r'(\d+)', n) if x]


def lcs(a, b):
    """Längste gemeinsame Teilfolge: Länge und das erste gemeinsame Indexpaar."""
    n, m = len(a), len(b)
    T = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            T[i][j] = T[i + 1][j + 1] + 1 if a[i] == b[j] else max(T[i + 1][j], T[i][j + 1])
    i = j = 0
    while i < n and j < m:
        if a[i] == b[j]: return T[0][0], (i, j)
        if T[i + 1][j] >= T[i][j + 1]: i += 1
        else: j += 1
    return 0, None


def gleich(P, Q, cache):
    """Versatz (Minuten) zwischen den Startzeiten gleicher Fahrten von P und Q, oder None."""
    k = (id(P), id(Q))
    if k not in cache:
        n, ij = lcs(P['h'], Q['h'])
        cache[k] = None if not ij or n < ANTEIL * min(len(P['h']), len(Q['h'])) else Q['o'][ij[1]] - P['o'][ij[0]]
    return cache[k]


def deckt(A, B, cache):
    """Fährt Linie A jede Fahrt von Linie B?"""
    for P in B['mu']:
        Qs = [(Q, gleich(P, Q, cache)) for Q in A['mu']]
        Qs = [(Q, v) for Q, v in Qs if v is not None]
        if not Qs: return False
        for d in range(3):
            for s in P['z'][d]:
                if not any(abs(s - (t + v)) <= TOL for Q, v in Qs for t in Q['z'][d]): return False
    return True


def main():
    X = json.load(open(ZIEL, encoding='utf-8'))
    weg = X.get('zusammengefasst', [])
    # 1. innerhalb einer Linie: eine Startzeit, die ein früheres Muster mit denselben Haltestellen schon hat, ist doppelt.
    #    Ein Muster ohne eigene Fahrt fällt weg ("muster": true), sonst behält es seine übrigen Fahrten und Fahrzeiten.
    for L in X['linien']:
        frueher, bleibt = {}, []
        for m in L['mu']:
            k = tuple(m['h']); da = frueher.setdefault(k, [set(), set(), set()])
            dop = [sorted(t for t in m['z'][d] if t in da[d]) for d in range(3)]
            if any(dop):
                m['z'] = [[t for t in m['z'][d] if t not in da[d]] for d in range(3)]
                weg.append({'linie': L['id'], 'n': L['n'], 'wie': L['id'], 'h': m['h'], 'o': m['o'], 'z': dop, 'muster': not any(m['z'])})
            for d in range(3): da[d] |= set(m['z'][d])
            if any(m['z']): bleibt.append(m)
        L['mu'] = bleibt
    # 2. ganze Linien, die eine andere Linie vollständig fährt
    halt = {}
    for i, L in enumerate(X['linien']):
        for m in L['mu']:
            for h in m['h']: halt.setdefault(h, set()).add(i)
    raus, cache = set(), {}
    reihe = sorted(range(len(X['linien'])), key=lambda i: nummer(X['linien'][i]['n']), reverse=True)
    for b in reihe:
        B = X['linien'][b]
        nachbarn = sorted({a for m in B['mu'] for h in m['h'] for a in halt.get(h, ())} - {b} - raus, key=lambda i: nummer(X['linien'][i]['n']))
        for a in nachbarn:
            A = X['linien'][a]
            if A['art'] != B['art'] or not deckt(A, B, cache): continue
            if deckt(B, A, cache) and nummer(B['n']) < nummer(A['n']): continue
            raus.add(b)
            for r in weg:   # doubles inside the removed line are doubles of the kept line, too
                if r['linie'] == B['id'] and r['wie'] == B['id']: r['wie'] = A['id']; r['ids'] = B['ids']
            for m in B['mu']: weg.append({'linie': B['id'], 'n': B['n'], 'wie': A['id'], 'ids': B['ids'], 'h': m['h'], 'o': m['o'], 'z': m['z'], 'muster': True})
            print(f"{B['id']:>14} fällt weg, dieselben Fahrten wie {A['id']}")
            break
    X['linien'] = [L for i, L in enumerate(X['linien']) if i not in raus]
    for L in X['linien']: L['fahrten'] = [sum(len(m['z'][d]) for m in L['mu']) for d in range(3)]
    # nicht mehr benutzte Abschnitte entfernen und die Verweise neu nummerieren
    alt = X['abschnitte']; nutz = sorted({r if r >= 0 else -r - 1 for L in X['linien'] for m in L['mu'] for r in m['s']})
    neu = {o: i for i, o in enumerate(nutz)}
    for L in X['linien']:
        for m in L['mu']: m['s'] = [neu[r] if r >= 0 else -neu[-r - 1] - 1 for r in m['s']]
    X['abschnitte'] = [alt[o] for o in nutz]
    X['zusammengefasst'] = weg
    zaehle(X)
    open(ZIEL, 'w', encoding='utf-8').write(json.dumps(X, ensure_ascii=False, separators=(',', ':')))
    st = X['statistik']
    print('Linien', len(X['linien']), '| entfernte Fahrtmuster', sum(w['muster'] for w in weg), '| doppelte Fahrten', sum(len(z) for w in weg for z in w['z']), '| Abschnitte', st['abschnitte'], '| gerade', st['gerade'])


def zaehle(X):
    st = X['statistik']; A = X['abschnitte']
    st['abschnitte'] = len(A)
    for k, f in (('gerade', 0), ('osm', 1), ('berechnet', 2)): st[k] = sum(1 for s in A if s[0] == f)
    mus = [m for L in X['linien'] for m in L['mu']]
    st['muster'] = len(mus)
    st['muster_osm'] = sum(all(A[r if r >= 0 else -r - 1][0] == 1 for r in m['s']) for m in mus)
    st['muster_strasse'] = sum(all(A[r if r >= 0 else -r - 1][0] >= 1 for r in m['s']) for m in mus)


if __name__ == '__main__':
    main()
