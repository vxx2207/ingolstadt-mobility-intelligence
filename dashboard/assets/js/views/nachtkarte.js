// Nachtkarte: the region at night. Every inhabited 100 m cell is a house; it is lit when a stop with at least
// one planned departure lies within walking distance on the selected day type (dashboard/stadt/haeuser.json,
// computed with the simulation engine by scripts/build_stadt.mjs). Real buildings (LoD2) load in 2 km tiles
// only when the camera comes close; 144 landmarks, at least one per municipality.
// Pure WebGL2 without a library, indexed triangles only (no instanced drawing). Without WebGL2, with reduced
// motion or when the map stays below 30 frames per second, the view shows the same figures without a map.
// Bus and rail lines (dashboard/stadt/linien.json: courses from OpenStreetMap route relations, else the shortest way
// over the OpenStreetMap street network, else straight between stops) are loaded after the map and shown one at a
// time: search, the timeline of a municipality, nearest stop of a landmark. A municipality shows all its lines on the
// map, a timeline "who runs here, and when", its places without a departure within walking distance and further
// services that are not in the timetable (dashboard/stadt/orte.json).
// Local parameters: g = AGS of the municipality, w = landmark (index in wahrzeichen.json), l = line,
// uhr = time of day in minutes for still images, q = question (viele | nichts | gut), fps = frame-rate limit for the fallback (0 switches the check off), ersatz = fallback.
import { esc } from '../core/dom.js';
import { t, fmt, pct, lang, date } from '../core/i18n.js';
import { S, href, setLocal } from '../core/state.js';
import { D, loadGeo, fetchJson } from '../core/data.js';
import { errorBox } from '../core/ui.js';

const FRAGEN = ['viele', 'nichts', 'gut'];
// landmarks named on the overview of the region and visited by the tour (as in the approved design)
const ORTE = ['Ingolstadt', 'Eichstätt', 'Neuburg a.d. Donau', 'Schrobenhausen', 'Pfaffenhofen a.d. Ilm', 'Beilngries|Hirschberg', 'Kipfenberg', 'Vohburg a.d. Donau', 'Scheyern', 'Wolnzach', 'Rennertshofen', 'Altmannstein'];
const C = Math.cos(48.72 * Math.PI / 180);
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const dayIdx = () => ['werktag', 'samstag', 'sonntag'].indexOf(S.day);

let MD = null;      // model data, built once from the packages
let SC = null;      // WebGL scene, kept across renders: a day or language change re-renders the view
let V = null;       // DOM and handlers of the current render
let failed = '';    // reason why the map cannot run in this session (fallback stays)

// ---------------------------------------------------------------- data
function model(geo, haus, wzd) {
  let bx = [1e9, -1e9, 1e9, -1e9];
  const rings = [];
  for (const f of geo.features) {
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const p of polys) rings.push([f.properties.ags, p[0]]);
  }
  for (const [, r] of rings) for (const [a, b] of r) { const x = a * C; bx = [Math.min(bx[0], x), Math.max(bx[1], x), Math.min(bx[2], b), Math.max(bx[3], b)]; }
  const K = 1 / (bx[3] - bx[2]), cx0 = (bx[0] + bx[1]) / 2, cy0 = (bx[2] + bx[3]) / 2;
  const P = (a, b) => [(a * C - cx0) * K, (b - cy0) * K], M100 = .0008993 * K, MU = M100 / 100;
  const G = D.gemeinden.map(g => ({ n: g.gemeinde, a: g.ags, e: g.einwohner_zensus,
    p: [g.anteil_bedient_pct_werktag, g.anteil_bedient_pct_samstag, g.anteil_bedient_pct_sonntag],
    f: [g.abfahrten_werktag, g.abfahrten_samstag, g.abfahrten_sonntag], r: [], b: [9, -9, 9, -9], m: [0, 0, 0] }));
  const idx = Object.fromEntries(G.map((g, i) => [g.a, i]));
  const RG = rings.map(([a, r]) => [idx[a] ?? -1, r.map(p => P(p[0], p[1]))]);
  for (const [i, r] of RG) if (i >= 0) { const g = G[i]; g.r.push(r); for (const p of r) g.b = [Math.min(g.b[0], p[0]), Math.max(g.b[1], p[0]), Math.min(g.b[2], p[1]), Math.max(g.b[3], p[1])]; }
  const H = haus.h, gi = haus.ags.map(a => idx[a]);
  for (let i = 0; i < H.length; i += 5) { const g = G[gi[H[i + 3]]], p = P(H[i], H[i + 1]), e = H[i + 2] ** 2; g.m[0] += p[0] * e; g.m[1] += p[1] * e; g.m[2] += e; }
  G.forEach(g => { if (g.m[2]) { g.m[0] /= g.m[2]; g.m[1] /= g.m[2]; } else g.m = [(g.b[0] + g.b[1]) / 2, (g.b[2] + g.b[3]) / 2, 0]; });
  const halts = D.haltestellen.map(h => ({ p: P(h.lon, h.lat), d: [h.dep_werktag, h.dep_samstag, h.dep_sonntag], name: h.halt_name, rail: !!h.has_rail, stadt: h.kreis === '09161' }));
  // light of a landmark: the house (inhabited cell) next to it, if within 140 m
  const licht = (lo, la) => { let m = 1e9, f = 0; for (let i = 0; i < H.length; i += 5) { const d = ((H[i] - lo) * C) ** 2 + (H[i + 1] - la) ** 2; if (d < m) { m = d; f = H[i + 4]; } } return Math.sqrt(m) * 111195 < 140 ? f : 0; };
  const WZ = wzd.wahrzeichen.map((w, id) => {
    const g = idx[w.g], rang = ORTE.findIndex(o => { const [a, n] = o.split('|'); return G[g].n === a && (n ? w.n.includes(n) : w.m); });
    return { id, n: w.n, h: w.h, r: w.r, m: w.m, gi: g, p: P(w.p[0], w.p[1]), lit: licht(w.p[0], w.p[1]), v: w.v, i: w.i, rang: rang < 0 ? 99 : rang };
  });
  const order = WZ.map((w, i) => i).sort((a, b) => WZ[a].rang - WZ[b].rang || WZ[b].m - WZ[a].m || WZ[b].r - WZ[a].r);
  const tiles = Object.entries(wzd.kacheln).map(([k, v]) => ({ k, o: P(v[0], v[1]) }));
  const E = D.einwohner;
  return { P, K, M100, MU, G, idx, RG, H, gi, halts, WZ, order, tiles, cov: [E.anteil_bedient_pct_werktag, E.anteil_bedient_pct_samstag, E.anteil_bedient_pct_sonntag], ew: E.einwohner_zensus };
}

// lines: shared sections (lon/lat * 1e5; first value 1 = route from OpenStreetMap, 2 = shortest way over the street
// network, 0 = straight). Lines that run the same trips as another line are not drawn twice: they are listed under
// "zusammengefasst" (401 = city bus 1), and their numbers still find the line in the search and in the address.
function lines(x) {
  const seg = x.abschnitte.map(f => { let lo = f[1], la = f[2]; const p = [MD.P(lo / 1e5, la / 1e5)]; for (let i = 3; i < f.length; i += 2) { lo += f[i]; la += f[i + 1]; p.push(MD.P(lo / 1e5, la / 1e5)); } return { osm: f[0] >= 1, calc: f[0] === 2, p }; });
  const L = x.linien.map((l, i) => ({ i, id: l.id || l.n, ort: l.id && l.id !== l.n ? l.ort : '', n: l.n, art: l.art, ag: l.ag, ids: l.ids, gem: new Set(l.gem), f: l.fahrten, mu: l.mu, auch: [], geo: null }));
  const byHalt = new Map(), byId = new Map(L.map(l => [l.id, l.i])), alias = new Map();
  L.forEach(l => l.mu.forEach(m => m.h.forEach(h => { if (h >= 0) { if (!byHalt.has(h)) byHalt.set(h, new Set()); byHalt.get(h).add(l.i); } })));
  for (const w of x.zusammengefasst || []) {
    if (w.wie === w.linie || !byId.has(w.wie) || byId.has(w.linie)) continue;
    const j = byId.get(w.wie); alias.set(w.linie, j); if (!L[j].auch.includes(w.n)) L[j].auch.push(w.n);
  }
  const find = id => (byId.has(id) ? byId.get(id) : alias.has(id) ? alias.get(id) : -1);
  return { seg, L, byHalt, alias, find, gem: new Map(), stat: x.statistik };
}
// first start and last arrival of a line on a day (minutes after midnight, beyond 24 h after midnight), all starts
function span(l, day) {
  let a = 1e9, b = -1; const z = [];
  for (const m of l.mu) for (const s of m.z[day]) { a = Math.min(a, s); b = Math.max(b, s + m.o[m.o.length - 1]); z.push(s); }
  return { a, b, z: z.sort((p, q) => p - q) };
}
// start and end of the busiest trip pattern; a loop names its turning point instead of the start twice.
// ort: name of the shown municipality, left out in front of stop names there ("Neuburg, Spitalplatz" -> "Spitalplatz")
function route(l, day, ort = '') {
  const pre = ort ? new RegExp(`^${ort.split(/[\s,]/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\([^)]*\\))?, `) : null;
  const big = l.mu.slice().sort((a, b) => b.z[day].length - a.z[day].length || b.z[0].length - a.z[0].length)[0], nm = h => (h < 0 ? '?' : pre ? MD.halts[h].name.replace(pre, '') : MD.halts[h].name);
  const a = nm(big.h[0]), b = nm(big.h[big.h.length - 1]);
  return t('nk.line.route', { a, b: a === b ? nm(big.h[Math.floor(big.h.length / 2)]) : b });
}
// most used direction of a line in oepnv.json on a day: trips, headway, first and last departure
function lineFacts(l, day) {
  const E = l.ids.map(id => D.linien.find(x => x.id === id)).filter(Boolean).map(x => x.tage && x.tage[['werktag', 'samstag', 'sonntag'][day]]).filter(x => x && x.fahrten);
  return { most: E.slice().sort((a, b) => b.fahrten - a.fahrten)[0], first: E.map(x => x.erste).filter(Boolean).sort()[0], last: E.map(x => x.letzte).filter(Boolean).sort().pop() };
}
// geometry of one line: drawn sections, one path per trip pattern (for the vehicles), bounds, stops
function lineGeo(l) {
  if (l.geo) return l.geo;
  const S0 = MD.lin.seg, used = new Set(), parts = []; let b = [9, -9, 9, -9];
  for (const m of l.mu) for (const r of m.s) { const id = r < 0 ? -r - 1 : r; if (!used.has(id)) { used.add(id); parts.push(S0[id]); for (const p of S0[id].p) b = [Math.min(b[0], p[0]), Math.max(b[1], p[0]), Math.min(b[2], p[1]), Math.max(b[3], p[1])]; } }
  const paths = l.mu.map(m => {
    const pts = [], at = [0];
    for (const r of m.s) { const q = r < 0 ? S0[-r - 1].p.slice().reverse() : S0[r].p; for (let k = pts.length ? 1 : 0; k < q.length; k++) pts.push(q[k]); at.push(pts.length - 1); }
    const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    return { pts, at, cum };
  });
  const stops = [...new Set(l.mu.flatMap(m => m.h))].filter(h => h >= 0);
  const len = q => q.p.reduce((a, p, k) => (k ? a + Math.hypot(p[0] - q.p[k - 1][0], p[1] - q.p[k - 1][1]) : 0), 0), all = parts.reduce((a, q) => a + len(q), 0);
  const share = f => (all ? parts.filter(f).reduce((a, q) => a + len(q), 0) / all : 0);
  return (l.geo = { parts, paths, b, stops, gerade: share(q => !q.osm), calc: share(q => q.calc) });
}
// position of a trip at minute tm, or null
function onTrip(m, path, start, tm) {
  const o = m.o, r = tm - start; if (r < o[0] || r > o[o.length - 1]) return null;
  let j = 0; while (j < o.length - 2 && o[j + 1] < r) j++;
  const f = o[j + 1] > o[j] ? (r - o[j]) / (o[j + 1] - o[j]) : 1, c = path.cum, L = c[path.at[j]] + f * (c[path.at[j + 1]] - c[path.at[j]]);
  let k = path.at[j]; while (k < path.at[j + 1] && c[k + 1] < L) k++;
  const a = path.pts[k], e = path.pts[Math.min(k + 1, path.pts.length - 1)], s = c[k + 1] > c[k] ? (L - c[k]) / (c[k + 1] - c[k]) : 0;
  return [a[0] + (e[0] - a[0]) * s, a[1] + (e[1] - a[1]) * s];
}
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

const webgl2 = () => { try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return true; } catch (e) { return false; } };
const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

// ---------------------------------------------------------------- texts
const who = p => (p === 0 ? ['none', 'n'] : p >= 97.5 ? ['all', ''] : p < 5 ? ['few', 'n'] : ['n', p < 50 ? 'n' : '']);
const whoText = p => { const [k] = who(p); return k === 'n' ? t('nk.who.n', { n: Math.round(p / 10) }) : t(`nk.who.${k}`); };
const when = d => t(`nk.when.${['werktag', 'samstag', 'sonntag'][d]}`);
const figure = (i, v) => `<svg viewBox="0 0 20 46" aria-hidden="true" focusable="false"><defs><linearGradient id="nkg${i}" x1="0" x2="1"><stop offset="${v}" stop-color="#ffc66e"/><stop offset="${v}" stop-color="#2b414a"/></linearGradient></defs><g fill="url(#nkg${i})"><circle cx="10" cy="6" r="5"/><path d="M4.5 13h11a3.5 3.5 0 0 1 3.5 3.5V28a1.8 1.8 0 0 1-3.6 0v-9h-.6v24a2.2 2.2 0 0 1-4.4 0V30h-.8v13a2.2 2.2 0 0 1-4.4 0V19h-.6v9A1.8 1.8 0 0 1 1 28V16.5A3.5 3.5 0 0 1 4.5 13z"/></g></svg>`;
function sentence(p, d, hier) {
  const [k, c] = who(p), sc = hier ? 'gem' : 'reg';
  if (k === 'none' || k === 'all') return t(`nk.s.${sc}.${k}`, { when: when(d) });
  return t(`nk.s.${sc}.some`, { when: when(d), k: c, w: esc(whoText(p)) });
}
const dist = m => (m < 950 ? `${fmt(Math.round(m / 10) * 10)} m` : `${fmt(m / 1000, 1)} km`);
const sourceLine = () => `<p class="nk-quelle" id="nkQuelle"><span id="nkGross" hidden>${t('nk.big')} </span>${t('nk.src.bau', { a: '<a href="https://www.geodaten.bayern.de" target="_blank" rel="noopener">www.geodaten.bayern.de</a>', l: `<a href="https://creativecommons.org/licenses/by/4.0/${lang() === 'de' ? 'deed.de' : ''}" target="_blank" rel="noopener license">CC BY 4.0</a>` })} ${t('nk.src.osm', { a: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' })} ${t('nk.src.lin')}</p>`;

// ---------------------------------------------------------------- view
export async function render(root, { live } = { live: () => true }) {
  document.documentElement.dataset.nachtkarte = 'laedt';
  root.innerHTML = `<div class="nk" id="nk" aria-busy="true"><h1 class="sr-only">${t('nav.nachtkarte')}</h1><p class="nk-laden">${t('boot.loading')}</p></div>`;
  const [geo, haus, wzd] = await Promise.all([loadGeo(),
    fetchJson('stadt/haeuser.json', 30000, x => Array.isArray(x?.h) && Array.isArray(x.ags)),
    fetchJson('stadt/wahrzeichen.json', 30000, x => Array.isArray(x?.wahrzeichen) && x.kacheln)]);
  if (!live()) return;
  if (!geo || !haus || !wzd) { root.innerHTML = errorBox(t('err.data'), t('ui.unavailable'), true); return; }
  if (!MD) MD = model(geo, haus, wzd);
  if (!MD.linLaedt) {
    MD.linLaedt = Promise.all([fetchJson('stadt/linien.json', 30000, x => Array.isArray(x?.linien) && Array.isArray(x.abschnitte)),
      fetchJson('stadt/orte.json', 30000, x => x?.gemeinden && Array.isArray(x.weitere))]).then(([x, o]) => {
      if (o) MD.orte = o;
      if (x) MD.lin = lines(x);
      if ((x || o) && V && V.linesReady) V.linesReady();
    });
  }
  const want = S.p.ersatz !== undefined ? 'start' : failed || (reduced() ? 'bewegung' : !webgl2() ? 'webgl' : '');
  draw(root, want);
}

export function destroy() {
  if (V) V.off();
  V = null;
  delete document.documentElement.dataset.nachtkarte; delete document.documentElement.dataset.nachtkarteGrund;
}

// Builds the page for the map (grund = '') or for the fallback without map (grund = reason).
function draw(root, grund) {
  const ersatz = !!grund, d = dayIdx(), ds = document.documentElement.dataset;
  // state for tests and screenshots: laedt -> bereit (map drawn) or ersatz (+ reason)
  ds.nachtkarte = ersatz ? 'ersatz' : 'laedt';
  if (ersatz) ds.nachtkarteGrund = grund; else delete ds.nachtkarteGrund;
  root.innerHTML = `<div class="nk${ersatz ? ' nk-ersatz' : ''}" id="nk">
    <h1 class="sr-only">${t('nav.nachtkarte')}</h1>
    ${ersatz ? '' : `<div class="nk-map" id="nkMap"></div>`}
    <div class="nk-oben" id="nkOben"><div class="nk-such"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg><input id="nkS" type="search" placeholder="${esc(t('nk.search'))}" aria-label="${esc(t('nk.search'))}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="nkTreffer"><div id="nkTreffer" role="listbox" aria-label="${esc(t('nk.search'))}" hidden></div></div></div>
    ${ersatz ? `<p class="nk-hinweis" role="status">${grund === 'start' ? '' : t(`nk.ersatz.${grund}`)}</p>` : ''}
    <section class="nk-ort" id="nkOrt" aria-live="polite"><div class="nk-weg" id="nkWeg"></div><h2 id="nkN"></h2><div class="nk-leute" id="nkL" role="img"></div><p class="nk-satz" id="nkZ"></p><div class="nk-tage" id="nkT"></div><div class="nk-zeit" id="nkZeit" hidden></div><div class="nk-ohne" id="nkOhne" hidden></div><div class="nk-mehr" id="nkMehr" hidden></div><div class="nk-orte" id="nkOrte" hidden></div><div class="nk-orte nk-lin" id="nkLin" hidden></div><div class="nk-std" id="nkStd" hidden></div><div class="nk-tun" id="nkA"></div></section>
    <div class="nk-unten" id="nkUnten">${ersatz ? '' : `<div class="nk-fragen" role="group" aria-label="${esc(t('nk.q.aria'))}">${FRAGEN.map(f => `<button type="button" data-q="${f}" aria-pressed="false">${t(`nk.q.${f}`)}</button>`).join('')}</div>
      <div class="nk-lg"><span><i class="l"></i>${t('nk.lg.on')}</span><span><i></i>${t('nk.lg.off')}</span></div>`}
      ${sourceLine()}</div>
    <div class="nk-tip" id="nkTip" aria-hidden="true"></div></div>`;
  const byId = id => root.querySelector('#' + id);
  const st = { sel: -1, wz: -1, ln: -1, hl: -1, pt: null, frage: '', liste: [], pos: 0, day: d, uhr: 0 };
  const G = MD.G, WZ = MD.WZ;
  const offs = [];
  const listen = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); offs.push(() => el.removeEventListener(ev, fn, o)); };
  V = { root, st, ersatz, off: () => { offs.splice(0).forEach(f => f()); if (SC) SC.pause(); } };

  // layout: side panel where the view has room for it, otherwise one column; the view fills the window below the bars
  const nk = root.querySelector('.nk');
  const fit = () => {
    const h = Math.max(0, Math.round(innerHeight - (nk.getBoundingClientRect().top + scrollY)));
    nk.style.setProperty('--nk-h', `${h}px`);
    if (ersatz) return;
    const w = nk.clientWidth, side = w >= 700 && h >= 430 && w / h >= 1.15;
    nk.classList.remove('nk-kurz'); nk.classList.toggle('nk-side', side); nk.classList.toggle('nk-stack', !side);
    if (!side) return;
    const ort = byId('nkOrt'), oben = byId('nkOben'), unten = byId('nkUnten');
    const fits = () => ort.offsetHeight <= h - 24 && oben.getBoundingClientRect().bottom + 8 <= unten.getBoundingClientRect().top;
    if (fits()) return;
    nk.classList.add('nk-kurz');
    if (!fits()) { nk.classList.remove('nk-kurz', 'nk-side'); nk.classList.add('nk-stack'); }
  };
  const relayout = () => { fit(); if (SC && !ersatz) SC.layout(); };
  listen(window, 'resize', relayout);
  const mine = () => MD.order.filter(i => WZ[i].gi === st.sel);
  const url = () => setLocal({ g: st.sel >= 0 ? G[st.sel].a : '', w: st.wz >= 0 ? WZ[st.wz].id : '', l: st.ln >= 0 && MD.lin ? MD.lin.L[st.ln].id : '', q: st.frage });
  const near = p => MD.halts.map(h => ({ h, m: Math.hypot(h.p[0] - p[0], h.p[1] - p[1]) / MD.MU, r: h.rail ? 800 : 500 })).filter(x => x.h.d[st.day] > 0).sort((a, b) => a.m - b.m);
  const pressed = () => root.querySelectorAll('[data-q]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.q === st.frage)));

  // lines as chips: sorted by trips on the selected day; lines without a trip that day are dimmed
  function lineChips(set, title, max) {
    const o = byId('nkLin'); o.textContent = ''; o.hidden = !MD.lin || !set || !set.size;
    if (o.hidden) return;
    const L = MD.lin.L, day = st.day, l = [...set].sort((a, b) => (L[b].f[day] > 0) - (L[a].f[day] > 0) || L[b].f[day] - L[a].f[day] || L[a].n.localeCompare(L[b].n, 'de', { numeric: true }));
    const h = document.createElement(V.ersatz ? 'h3' : 'b'); h.textContent = title; o.append(h);
    const add = i => { const b = document.createElement('button'); b.type = 'button'; b.className = `nk-ln ${L[i].art}${L[i].f[day] ? '' : ' aus'}`; b.textContent = L[i].n; b.title = t(L[i].f[day] ? 'nk.line.chip' : 'nk.line.chipNone', { n: L[i].n, f: fmt(L[i].f[day]), when: when(day) }); b.onclick = () => pickLine(i); return b; };
    l.slice(0, max).forEach(i => o.append(add(i)));
    if (l.length > max) { const m = document.createElement('button'); m.type = 'button'; m.className = 'nk-mehr'; m.textContent = t('nk.line.more', { n: fmt(l.length - max) }); m.onclick = () => { m.remove(); l.slice(max).forEach(i => o.append(add(i))); relayout(); }; o.append(m); }
  }
  function showLine() {
    const l = MD.lin.L[st.ln], day = st.day, nk = root.querySelector('.nk');
    nk.classList.add('nk-imwz', 'nk-imln'); nk.classList.remove('nk-ln-bus', 'nk-ln-bahn', 'nk-gem'); nk.classList.add(`nk-ln-${l.art}`);
    byId('nkN').textContent = t(`nk.line.title.${l.art}`, { n: l.n }) + (l.ort ? ` · ${l.ort.replace(/ a\.d\..*/, '')}` : '');
    byId('nkWeg').innerHTML = `<button type="button" id="nkHeim">‹ ${esc(st.sel >= 0 ? G[st.sel].n : t('nk.back'))}</button>`;
    const { most, first, last } = lineFacts(l, day);
    const satz = l.f[day] ? t('nk.line.some', { when: when(day), n: fmt(l.f[day]), a: first || '–', b: last || '–' }) + (most && most.takt ? ` ${t('nk.line.takt', { m: fmt(most.takt) })}` : '') : t('nk.line.none', { when: when(day) });
    const geo = lineGeo(l), notes = [l.auch.length ? esc(t('nk.line.alias', { n: l.auch.join(', ') })) : '', geo.calc > .03 && !V.ersatz ? t('nk.line.calc') : '', geo.gerade > .03 && !V.ersatz ? t('nk.line.gerade') : ''].filter(Boolean);
    byId('nkZ').innerHTML = `${satz} <span class="nk-klein">${esc(route(l, day))}${l.ag ? ` · ${esc(l.ag)}` : ''}</span>${V.ersatz || !l.f[day] ? '' : `<span class="nk-uhr" id="nkUhr"></span>`}${notes.length ? `<span class="nk-klein">${notes.join(' ')}</span>` : ''}`;
    ['nkZeit', 'nkOhne', 'nkMehr'].forEach(k => { byId(k).hidden = true; });
    // departures per hour at all stops of the line, 5 to 24 o'clock
    const dn = ['werktag', 'samstag', 'sonntag'][day], hrs = Array(30).fill(0);
    for (const id of l.ids) { const pr = D.profile && D.profile[id] && D.profile[id][dn]; if (pr) pr.forEach((v, i) => { hrs[i] += v; }); }
    const mx = Math.max(1, ...hrs.slice(5, 25)), sd = byId('nkStd'); sd.hidden = !l.f[day];
    sd.innerHTML = l.f[day] ? `<b>${t('nk.line.hours')}</b><div class="nk-std-b" role="img" aria-label="${esc(t('nk.line.hoursAria', { a: first || '', b: last || '' }))}">${hrs.slice(5, 25).map((v, i) => `<i style="height:${Math.max(v ? 8 : 0, Math.round(v / mx * 100))}%" title="${i + 5}:00 – ${fmt(v)}"></i>`).join('')}</div><span>5</span><span>12</span><span>18</span><span>24</span>` : '';
    const o = byId('nkOrte'); o.textContent = ''; o.hidden = false;
    const hb = document.createElement(V.ersatz ? 'h3' : 'b'); hb.textContent = t('nk.line.stops'); o.append(hb);
    G.map((g, i) => i).filter(i => l.gem.has(G[i].a)).sort((a, b) => G[a].n.localeCompare(G[b].n, 'de')).forEach(i => { const b = document.createElement('button'); b.type = 'button'; b.textContent = G[i].n; b.onclick = () => { st.ln = -1; choose(i); }; o.append(b); });
    byId('nkLin').hidden = true; byId('nkL').innerHTML = ''; byId('nkT').innerHTML = '';
    const top = l.ids.map(id => D.linien.find(x => x.id === id)).filter(Boolean).sort((a, b) => b.n_trips - a.n_trips)[0];
    byId('nkA').innerHTML = top ? `<a href="${href('linien', { sel: top.id })}"><span>${t('nk.line.ctrl')}</span><span aria-hidden="true">›</span></a>` : '';
    byId('nkHeim').onclick = () => { st.ln = -1; if (SC) SC.target(true); show(); url(); };
    pressed(); relayout();
  }
  // one column (phone): the lists lie below the map, so after a choice there the map comes back into view
  const zurKarte = () => {
    const m = byId('nkMap'); if (!m || !nk.classList.contains('nk-stack')) return;
    const r = m.getBoundingClientRect(); if (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= r.height * .6) return;
    m.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  function pickLine(i) { if (!MD.lin || !MD.lin.L[i]) return; st.ln = i; st.wz = -1; st.hl = -1; st.pt = null; st.frage = ''; tour(false); if (SC) SC.target(true); showLine(); url(); zurKarte(); }
  function showWz() {
    const w = WZ[st.wz], l = near(w.p), da = l.some(x => x.m <= x.r), x = l[0], list = mine();
    root.querySelector('.nk').classList.add('nk-imwz'); root.querySelector('.nk').classList.remove('nk-gem');
    ['nkZeit', 'nkOhne', 'nkMehr'].forEach(k => { byId(k).hidden = true; });
    byId('nkN').textContent = w.n;
    byId('nkWeg').innerHTML = `<button type="button" id="nkHeim">‹ ${esc(G[st.sel].n)}</button>${!V.ersatz && list.length > 1 ? `<span class="nk-blatt"><button type="button" id="nkVor" aria-label="${esc(t('nk.prevWz'))}">‹</button><button type="button" id="nkNach" aria-label="${esc(t('nk.nextWz'))}">›</button></span>` : ''}`;
    byId('nkZ').innerHTML = `${t(da ? 'nk.wz.da' : 'nk.wz.nichts', { when: when(st.day) })} <span class="nk-klein">${esc(x ? t('nk.wz.detail', { h: x.h.name, d: dist(x.m), m: fmt(Math.round(w.h)) }) : t('nk.wz.keine', { m: fmt(Math.round(w.h)) }))}</span>`;
    byId('nkA').innerHTML = `<a href="${href('erreichbarkeit')}"><span>${t('nk.go.walk1')}</span><span aria-hidden="true">›</span></a>`;
    byId('nkOrte').hidden = true; byId('nkStd').hidden = true; byId('nkL').innerHTML = ''; byId('nkT').innerHTML = '';
    const hi = x ? MD.halts.indexOf(x.h) : -1; lineChips(MD.lin && hi >= 0 ? MD.lin.byHalt.get(hi) : null, t('nk.line.atStop', { h: x ? x.h.name : '' }), 8);
    byId('nkHeim').onclick = () => choose(st.sel);
    if (byId('nkVor')) { const step = r => () => { tour(false); fly(list[(list.indexOf(st.wz) + r + list.length) % list.length]); }; byId('nkVor').onclick = step(-1); byId('nkNach').onclick = step(1); }
    pressed();
    relayout();
  }
  // ---------- municipality: who runs here and when, places without a departure, services outside the timetable
  const A0 = 240, A1 = 1560, at = m => ((cl(m, A0, A1) - A0) / (A1 - A0) * 100).toFixed(2);
  const head = (o, k) => { const b = document.createElement(V.ersatz ? 'h3' : 'b'); b.textContent = t(k); o.append(b); };
  function zeit(g) {
    const o = byId('nkZeit'); o.textContent = ''; o.hidden = !g || !MD.lin;
    if (o.hidden) return;
    // groups: only within the municipality (city bus), to other places, rail; lines without a trip that day at the end
    const L = MD.lin.L, day = st.day, grp = l => (!l.f[day] ? 3 : l.art === 'bahn' ? 2 : l.gem.size === 1 ? 0 : 1);
    const mine = L.filter(l => l.gem.has(g.a)).sort((a, b) => grp(a) - grp(b) || b.f[day] - a.f[day] || a.n.localeCompare(b.n, 'de', { numeric: true }));
    if (!mine.length) { o.hidden = true; return; }
    head(o, 'nk.zeit.t');
    if (!V.ersatz) { const p = document.createElement('p'); p.className = 'nk-zhint'; p.textContent = t('nk.zeit.hint'); o.append(p); }
    const ax = document.createElement('div'); ax.className = 'nk-zachse'; ax.setAttribute('aria-hidden', 'true');
    ax.innerHTML = [6, 12, 18, 24].map(h => `<span style="left:${at(h * 60)}%">${h}</span>`).join(''); o.append(ax);
    const zeile = l => {
      const s = span(l, day), { most } = lineFacts(l, day), r = route(l, day, g.n), b = document.createElement('button');
      b.type = 'button'; b.className = `nk-zr ${l.art}${l.f[day] ? '' : ' aus'}`; b.dataset.l = l.id;
      b.setAttribute('aria-label', l.f[day] ? t('nk.zeit.aria', { n: l.n, r, when: when(day), f: fmt(l.f[day]), a: hhmm(s.a), b: hhmm(s.b) }) : t('nk.zeit.ariaNone', { n: l.n, r }));
      const info = l.f[day] ? t('nk.zeit.f', { f: fmt(l.f[day]) }) + (most && most.takt ? ` · ${t('nk.zeit.takt', { m: fmt(most.takt) })}` : '') : t('nk.zeit.none');
      b.innerHTML = `<span class="nk-zn">${esc(l.n)}</span><span class="nk-zw">${esc(r)}</span><span class="nk-zf">${esc(info)}</span><span class="nk-zb">${l.f[day] ? `<i class="nk-zs" style="left:${at(s.a)}%;width:${(at(s.b) - at(s.a)).toFixed(2)}%"></i>${s.z.map(z => `<i class="nk-zt" style="left:${at(z)}%"></i>`).join('')}` : ''}</span>`;
      b.onclick = () => pickLine(l.i);
      if (!V.ersatz) { b.onmouseenter = b.onfocus = () => V.hl(l.i); b.onmouseleave = b.onblur = () => V.hl(-1); }
      return b;
    };
    const max = mine.length > 12 ? 9 : mine.length; let last = -1;
    const add = (l, k) => {
      if (grp(l) !== last) { last = grp(l); const h = document.createElement('span'); h.className = 'nk-zg'; h.textContent = last === 0 ? t('nk.zeit.in', { g: g.n.replace(/ a\.d\..*/, '') }) : t(['', 'nk.zeit.out', 'nk.zeit.bahn', 'nk.zeit.nicht'][last]); o.insertBefore(h, k); }
      o.insertBefore(zeile(l), k);
    };
    mine.slice(0, max).forEach(l => add(l, null));
    if (mine.length > max) {
      const m = document.createElement('button'); m.type = 'button'; m.className = 'nk-zm'; m.textContent = t('nk.zeit.more', { n: fmt(mine.length) });
      m.onclick = () => { mine.slice(max).forEach(l => add(l, m)); m.remove(); relayout(); }; o.append(m);
    }
  }
  function ohne(g) {
    const o = byId('nkOhne'), gg = g && MD.orte ? MD.orte.gemeinden[g.a] : null; o.textContent = ''; o.hidden = !gg;
    if (!gg) return;
    const day = st.day, dark = gg.orte.filter(r => r[4] > 0 && !r[5 + day]).sort((a, b) => b[4] - a[4]);
    head(o, 'nk.ohne.t');
    if (!dark.length) { const p = document.createElement('p'); p.className = 'nk-klein'; p.textContent = t('nk.ohne.none', { when: when(day) }); o.append(p); return; }
    const host = V.ersatz ? document.createElement('ul') : o, max = dark.length > 10 ? 8 : dark.length;
    const item = r => {
      const k = document.createElement(V.ersatz ? 'li' : 'button'); k.textContent = `${r[0]} · ${t('nk.ohne.ew', { n: fmt(r[4]) })}${day && r[5] ? ` · ${t('nk.ohne.wt')}` : ''}`;
      if (!V.ersatz) { k.type = 'button'; k.onclick = () => { st.pt = MD.P(r[2] / 1e5, r[3] / 1e5); st.ptn = r[0]; if (SC) SC.target(true); zurKarte(); }; }
      return k;
    };
    dark.slice(0, max).forEach(r => host.append(item(r)));
    if (V.ersatz) o.append(host);
    if (dark.length > max) {
      const m = document.createElement('button'); m.type = 'button'; m.className = 'nk-zm'; m.textContent = t('nk.ohne.more', { n: fmt(dark.length - max) });
      m.onclick = () => { dark.slice(max).forEach(r => host.insertBefore(item(r), V.ersatz ? null : m)); m.remove(); relayout(); }; o.append(m);
    }
  }
  function mehr(g) {
    const o = byId('nkMehr'), W = g && MD.orte ? MD.orte.weitere.filter(w => w.gem.includes(g.a)) : []; o.textContent = ''; o.hidden = !W.length;
    if (!W.length) return;
    head(o, 'nk.mehr.t');
    const heute = new Date().toISOString().slice(0, 10), hm = s => s.replace(/^0(\d)/, '$1');
    for (const w of W) {
      const d = document.createElement('div'); d.className = 'nk-mw';
      const z = w.zeiten.map(([k, a, b]) => `${t(`nk.tg.${k}`)} ${hm(a)}–${hm(b)}`).join(', ');
      const host = (() => { try { return new URL(w.q).hostname.replace(/^www\./, ''); } catch (e) { return ''; } })();
      d.innerHTML = `<b>${esc(w.n)}</b><span>${esc([t(`nk.mehr.${w.art}`), z, w.ab && w.ab > heute ? t('nk.mehr.ab', { d: date(w.ab) }) : ''].filter(Boolean).join(' · '))}</span><a href="${esc(w.q)}" target="_blank" rel="noopener">${esc(t('nk.mehr.q'))}: ${esc(host)}</a>`;
      o.append(d);
    }
    const p = document.createElement('p'); p.className = 'nk-klein'; p.textContent = t('nk.mehr.note'); o.append(p);
  }
  function show() {
    if (st.ln >= 0 && MD.lin) return showLine();
    if (st.wz >= 0) return showWz();
    const g = G[st.sel], p = g ? g.p : MD.cov, day = st.day;
    root.querySelector('.nk').classList.remove('nk-imwz', 'nk-imln', 'nk-ln-bus', 'nk-ln-bahn'); root.querySelector('.nk').classList.toggle('nk-gem', !!g); byId('nkStd').hidden = true;
    pressed();
    byId('nkN').textContent = g ? g.n : t('nk.region');
    byId('nkWeg').innerHTML = g ? `<button type="button" id="nkHeim">‹ ${t('nk.back')}</button>${st.frage && st.liste.length > 1 ? `<span class="nk-blatt"><button type="button" id="nkVor" aria-label="${esc(t('nk.prevGem'))}">‹</button><button type="button" id="nkNach" aria-label="${esc(t('nk.nextGem'))}">›</button></span>` : ''}` : `<span>${t('nk.regionSub', { n: fmt(MD.ew), g: fmt(G.length) })}</span>`;
    const w = whoText(p[day]), k = who(p[day])[0];
    byId('nkL').setAttribute('aria-label', k === 'none' || k === 'all' ? w : t('nk.who.people', { w }));
    byId('nkL').innerHTML = Array.from({ length: 10 }, (_, i) => figure(i, cl(p[day] / 10 - i))).join('');
    byId('nkZ').innerHTML = sentence(p[day], day, !!g) + (g ? '' : ` <span class="nk-klein">${t('nk.note')}</span>`);
    byId('nkT').innerHTML = ['werktag', 'samstag', 'sonntag'].map((n, i) => `<span class="${i === day ? 'an' : ''}">${t(`day.${n}`)}</span><i><u style="width:${p[i]}%"></u></i><span>${pct(p[i])}</span>`).join('');
    byId('nkA').innerHTML = g ? [['szenario', {}, 'nk.go.sim'], ['erreichbarkeit', {}, 'nk.go.walk'], ['berichte', { typ: 'gemeinde', gem: g.a }, 'nk.go.report']].map(([r, o, k2]) => `<a href="${href(r, o)}"><span>${t(k2)}</span><span aria-hidden="true">›</span></a>`).join('')
      : (!V.ersatz ? `<a href="#" id="nkRund"><span>${t('nk.tour')}</span><span aria-hidden="true">›</span></a>` : '');
    const o = byId('nkOrte'); o.textContent = ''; o.hidden = st.sel < 0;
    if (st.sel >= 0) {
      const b = document.createElement(V.ersatz ? 'h3' : 'b'); b.textContent = t('nk.wz'); o.append(b);
      const host = V.ersatz ? document.createElement('ul') : o;
      for (const i of mine()) {
        const k3 = document.createElement(V.ersatz ? 'li' : 'button'); k3.textContent = WZ[i].n;
        if (!V.ersatz) { k3.type = 'button'; k3.onclick = () => fly(i); }
        host.append(k3);
      }
      if (V.ersatz) o.append(host);
    }
    byId('nkLin').hidden = true;
    zeit(g); ohne(g); mehr(g);
    if (byId('nkRund')) byId('nkRund').onclick = e => { e.preventDefault(); tour(true); };
    if (byId('nkHeim')) byId('nkHeim').onclick = () => { st.frage = ''; choose(-1); };
    if (byId('nkVor')) { byId('nkVor').onclick = () => leaf(-1); byId('nkNach').onclick = () => leaf(1); }
    relayout();
  }
  function choose(i) { st.sel = i; st.wz = -1; st.ln = -1; st.hl = -1; st.pt = null; st.ptn = ''; if (SC) SC.target(true); show(); url(); }
  function fly(i) { st.wz = i; st.sel = WZ[i].gi; st.ln = -1; st.hl = -1; st.pt = null; st.frage = ''; if (SC) SC.target(true); showWz(); url(); }
  function leaf(r) { st.pos = (st.pos + r + st.liste.length) % st.liste.length; choose(st.liste[st.pos]); }
  function rank(w) {
    const o = G.map((g, i) => i), day = st.day;
    return w === 'viele' ? o.sort((a, b) => G[b].e * (100 - G[b].p[day]) - G[a].e * (100 - G[a].p[day])).slice(0, 10)
      : w === 'nichts' ? o.filter(i => !G[i].f[day]).sort((a, b) => G[b].e - G[a].e)
        : o.sort((a, b) => G[b].p[day] - G[a].p[day] || G[b].e - G[a].e).slice(0, 10);
  }
  function ask(w) {
    st.frage = w; st.liste = rank(w); st.pos = 0;
    if (w !== 'nichts') return choose(st.liste[0]);
    choose(-1);
    if (!st.liste.length) { byId('nkZ').textContent = t('nk.nichts.0', { when: when(st.day) }); return; }
    byId('nkZ').innerHTML = t('nk.nichts.n', { when: when(st.day), n: fmt(st.liste.length), g: fmt(G.length) });
    byId('nkA').innerHTML = `<a href="#" id="nkDurch"><span>${t('nk.durch')}</span><span aria-hidden="true">›</span></a>`;
    byId('nkDurch').onclick = e => { e.preventDefault(); choose(st.liste[0]); };
    relayout();
  }
  let clock = 0;
  function tour(on) {
    clearInterval(clock); clock = 0; V.touring = false;
    if (!on) return;
    let i = 0; const l = MD.order.filter(j => WZ[j].rang < 99), next = () => fly(l[i++ % l.length]);
    V.touring = true; next(); clock = setInterval(next, 8500);
  }
  offs.push(() => clearInterval(clock));
  V.tour = tour; V.choose = choose; V.fly = fly; V.show = show; V.mine = mine; V.pickLine = pickLine;
  V.linesReady = () => { if (!root.isConnected) return; const l0 = MD.lin && S.p.l ? MD.lin.find(S.p.l) : -1; if (l0 >= 0 && st.ln < 0) pickLine(l0); else show(); };
  // a line of the timeline lights up on the map while the pointer or the focus is on it
  V.hl = i => {
    if (st.hl === i) return; st.hl = i;
    const id = i >= 0 && MD.lin ? MD.lin.L[i].id : null;
    root.querySelectorAll('.nk-zr').forEach(b => b.classList.toggle('an', b.dataset.l === id));
    if (SC) SC.wake();
  };

  // search
  const sIn = byId('nkS'), sOut = byId('nkTreffer'); let hits = [], hi = 0;
  const norm = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const close = () => { sOut.hidden = true; sIn.setAttribute('aria-expanded', 'false'); sIn.removeAttribute('aria-activedescendant'); };
  const take = h => { st.frage = ''; sIn.value = ''; close(); if (h.l >= 0) pickLine(h.l); else choose(h.g); };
  sIn.oninput = () => {
    const w = norm(sIn.value.trim()); hi = 0; sOut.hidden = !w; sIn.setAttribute('aria-expanded', String(!!w)); sOut.textContent = '';
    // a number (with or without "Linie"/"line") finds lines; names find municipalities
    const lw = w.replace(/^(linie|line)\s*/, '').replace(/[\s-]/g, ''), num = MD.lin && lw && /\d/.test(lw), key = x => norm(x).replace(/[\s-]/g, '');
    // numbers of lines that run as another line find that line: 401 runs as city bus 1
    const ln = num ? MD.lin.L.filter(l => key(l.n).startsWith(lw)).sort((a, b) => (norm(b.n) === lw) - (norm(a.n) === lw) || b.f[0] - a.f[0]).map(l => ({ l: l.i, g: -1 }))
      .concat([...MD.lin.alias].filter(([a]) => key(a).startsWith(lw)).sort(([a], [b]) => (key(b) === lw) - (key(a) === lw)).map(([a, j]) => ({ l: j, g: -1, a }))).slice(0, 5) : [];
    hits = w ? ln.concat(G.map((g, i) => i).filter(i => norm(G[i].n).includes(w)).sort((a, b) => norm(G[b].n).startsWith(w) - norm(G[a].n).startsWith(w) || G[b].e - G[a].e).slice(0, 6 - Math.min(3, ln.length)).map(i => ({ g: i, l: -1 }))) : [];
    for (const [n, h] of (hits.length ? hits : [null]).entries()) {
      const b = document.createElement('div'); b.setAttribute('role', 'option'); b.id = `nkT${n}`;
      b.textContent = !h ? t('nk.noHit') : h.l >= 0 ? (h.a ? t('nk.hit.alias', { a: h.a, n: MD.lin.L[h.l].n }) : t('nk.hit.line', { n: MD.lin.L[h.l].n, art: t(`nk.art.${MD.lin.L[h.l].art}`) })) + (MD.lin.L[h.l].ort ? ` · ${MD.lin.L[h.l].ort}` : '') : G[h.g].n;
      b.setAttribute('aria-selected', String(!!h && n === 0)); if (!h) b.setAttribute('aria-disabled', 'true'); else b.onmousedown = e => { e.preventDefault(); take(h); };
      sOut.append(b);
    }
    if (hits.length) sIn.setAttribute('aria-activedescendant', 'nkT0');
  };
  sIn.onkeydown = e => {
    if (e.key === 'Enter' && hits.length) { e.preventDefault(); take(hits[hi]); } else if (e.key === 'Escape') { sIn.value = ''; close(); } else if (/Arrow(Up|Down)/.test(e.key) && hits.length) {
      e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      [...sOut.children].forEach((b, n) => b.setAttribute('aria-selected', String(n === hi))); sIn.setAttribute('aria-activedescendant', `nkT${hi}`);
    }
  };
  sIn.onblur = () => setTimeout(close, 150);
  root.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => { tour(false); ask(b.dataset.q); }; });
  listen(document, 'keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || (st.sel < 0 && st.ln < 0) || document.activeElement === sIn || !root.isConnected) return;
    if (document.querySelector('.modal-bg, [role="dialog"]:not([hidden])')) return;
    if (st.ln >= 0) { st.ln = -1; if (SC) SC.target(true); show(); url(); } else if (st.wz >= 0) choose(st.sel); else { st.frage = ''; choose(-1); }
  });

  // state from the address: municipality, landmark, question (day comes from the app)
  const g0 = MD.idx[S.p.g], w0 = WZ.findIndex(w => String(w.id) === S.p.w), q0 = FRAGEN.includes(S.p.q) ? S.p.q : '';
  if (q0) { st.frage = q0; st.liste = rank(q0); }
  const l0 = MD.lin && S.p.l ? MD.lin.find(S.p.l) : -1;   // lines already loaded: the address picks the line at once
  if (l0 >= 0) { st.ln = l0; st.frage = ''; }
  if (w0 >= 0) { st.wz = w0; st.sel = WZ[w0].gi; st.frage = ''; }
  else if (g0 !== undefined) { st.sel = g0; if (st.frage) { st.pos = st.liste.indexOf(g0); if (st.pos < 0) { st.frage = ''; st.pos = 0; } } }
  if (!ersatz) {
    try { scene(root); } catch (e) { console.error(e); failed = 'webgl'; draw(root, failed); return; }
  }
  if (st.ln >= 0) show();
  else if (q0 === 'nichts' && st.sel < 0 && st.wz < 0) ask('nichts');
  else if (q0 && q0 !== 'nichts' && g0 === undefined && w0 < 0) ask(q0);
  else show();
  if (SC && !ersatz) SC.start();
}

// ---------------------------------------------------------------- WebGL scene
function scene(root) {
  if (!SC) SC = makeScene();
  SC.attach(root);
}

function makeScene() {
  const cv = document.createElement('canvas'), ov = document.createElement('div');
  cv.className = 'nk-gl'; ov.className = 'nk-ov'; ov.setAttribute('aria-hidden', 'true');
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  if (!gl) throw new Error('no WebGL2');
  const { G, WZ, RG, H, gi, MU, M100 } = MD;
  const FM = gl.getExtension('EXT_color_buffer_float') ? gl.R11F_G11F_B10F : gl.RGBA8;
  const prog = (v, s) => {
    const p = gl.createProgram();
    for (const [ty, c] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, s]]) { const h = gl.createShader(ty); gl.shaderSource(h, '#version 300 es\nprecision highp float;\n' + c); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  // houses: one box per inhabited cell, height from inhabitants, light from the day flags
  const HS = prog(`layout(location=0) in vec2 a;layout(location=1) in vec3 c;layout(location=2) in vec4 e;
uniform mat4 M;uniform vec2 S;uniform vec3 W;uniform float fat,hz,sel,hov,near,nc,dm;out vec3 q;out float l,d,k;
void main(){float b=e.y;vec3 fl=vec3(mod(b,2.),mod(floor(b/2.),2.),floor(b/4.));l=smoothstep(e.w-.12,e.w+.12,dot(fl,W)*1.24-.12);
float h=(.22+.78*sqrt(e.x/471.))*hz;h*=1.-nc;vec2 p=a+c.xy*${(M100 * .5).toFixed(7)}*fat*mix(1.,.8,near)*(1.-nc);q=vec3(p,c.z*h);k=c.z*h/hz;
d=sel<0.?1.:abs(e.z-sel)<.5?1.15:.085;if(abs(e.z-hov)<.5)d=max(d,1.);d*=dm;vec4 o=M*vec4(q,1.);o.xy+=S*o.w;gl_Position=o;}`,
  `in vec3 q;in float l,d,k;uniform float near,hz;out vec4 o;
void main(){vec3 n=cross(dFdx(q),dFdy(q));float nl=length(n);n=nl>1e-14?n/nl:vec3(0.,0.,1.);float top=step(.8,abs(n.z)),side=.55+.45*abs(n.x);vec3 dk=vec3(.052,.088,.108)*mix(side,1.5,top);
float f=fract(q.z/(hz*.085)),w=mix(1.,smoothstep(.12,.3,f)*smoothstep(1.,.82,f)*.8+.3,near*(1.-top));
vec3 li=mix(vec3(1.,.46,.12),vec3(1.,.72,.34),clamp(k*1.6+.25,0.,1.))*mix(side*w*1.05,mix(1.7,.95,near),top);o=vec4(mix(dk,li,l)*d,1.);}`);
  // real buildings (tiles) and landmarks: int16 decimetres, light|type<<4, random
  const ST = prog(`layout(location=0) in vec3 p;layout(location=1) in float f;layout(location=2) in float z;uniform mat4 M;uniform vec2 S;uniform vec3 W,O;uniform float sk;out vec3 q,m;out float l,t;
void main(){float b=mod(f,16.);t=floor(f/16.);vec3 fl=vec3(mod(b,2.),mod(floor(b/2.),2.),floor(b/4.));l=smoothstep(z-.12,z+.12,dot(fl,W)*1.24-.12);m=p*.1;q=vec3(O.xy+p.xy*sk,p.z*sk+O.z);vec4 o=M*vec4(q,1.);o.xy+=S*o.w;gl_Position=o;}`,
  `in vec3 q,m;in float l,t;uniform float a,hm;out vec4 o;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec3 n=cross(dFdx(m),dFdy(m));float nl=length(n);n=nl>1e-9?n/nl:vec3(0.,0.,1.);float top=smoothstep(.35,.6,abs(n.z)),side=.6+.4*abs(n.x*.8+n.y*.6);vec2 tg=normalize(vec2(-n.y,n.x)+1e-5);vec2 c=vec2(dot(m.xy,tg)/2.7,m.z/3.);vec2 g=fract(c),fw=fwidth(c);
float fe=smoothstep(.2,.2+fw.x+.02,g.x)*smoothstep(.8,.8-fw.x-.02,g.x)*smoothstep(.28,.28+fw.y+.02,g.y)*smoothstep(.82,.82-fw.y-.02,g.y);fe=mix(fe,.3,clamp(max(fw.x,fw.y)*1.6-.2,0.,1.))*step(.3,h(floor(c)))*(1.-top);
vec3 dk=(t>.5&&t<1.5?vec3(.030,.052,.064):vec3(.050,.085,.104))*mix(side,1.35,top),li=vec3(1.,.60,.23);
vec3 k=mix(dk+vec3(.02,.035,.045)*fe,li*(.16*side+.13*top)+vec3(1.,.74,.38)*fe*1.5,l);
if(t>1.5){float u=clamp(m.z/hm,0.,1.);vec3 w=vec3(.93,.95,1.)*mix(side,1.05,top)*mix(1.0,.5,u);k=w*.78;}k*=a;o=vec4(k.r>=0.&&k.r<60.?k:vec3(0.),1.);}`);
  // municipal borders as screen-space quads (red: nothing runs on that day, for the question "nichts")
  const LN = prog(`layout(location=0) in vec2 c;layout(location=1) in vec2 A;layout(location=2) in vec2 B;layout(location=3) in float g;
uniform mat4 M;uniform vec2 V,S;uniform float px,sel,hov;uniform float no[72];out float s;flat out vec3 k;
void main(){bool x=abs(g-sel)<.5,h=abs(g-hov)<.5;int i=int(g+.5);float z=g<0.?0.:no[i];
k=x?vec3(1.,.72,.34)*1.5:h?vec3(.9):z>.5?vec3(1.,.28,.14)*.85:vec3(.085,.15,.175)*(sel<0.?1.:.45);float w=x||h||z>.5?px*2.:px,y=x||h?.0006:.0003;
vec4 a=M*vec4(A,y,1.),b=M*vec4(B,y,1.);if(a.w<.02||b.w<.02){gl_Position=vec4(2.,2.,2.,1.);return;}vec4 p=mix(a,b,c.x);
vec2 d=(b.xy/b.w-a.xy/a.w)*V;d=length(d)<1e-4?vec2(1,0):normalize(d);p.xy+=(vec2(-d.y,d.x)*c.y*w*2./V+S)*p.w;s=c.y;gl_Position=p;}`,
  `in float s;flat in vec3 k;out vec4 o;void main(){o=vec4(k*smoothstep(1.,.2,abs(s)),1.);}`);
  // walking radius around every stop with a departure on the day
  const RI = prog(`layout(location=0) in vec2 a;layout(location=1) in vec2 c;layout(location=2) in vec4 e;uniform mat4 M;uniform vec2 S;uniform vec3 W;out vec2 u;out float v;
void main(){u=c;v=dot(vec3(greaterThan(e.yzw,vec3(0.))),W);vec4 o=M*vec4(a+c*e.x,.0002,1.);o.xy+=S*o.w;gl_Position=o;}`,
  `in vec2 u;in float v;uniform float n;out vec4 o;void main(){float r=length(u);if(r>1.)discard;float w=fwidth(r);
float e=smoothstep(1.-w*2.5,1.-w,r)*.10+.012+smoothstep(.045,.02,r)*1.6;o=vec4(vec3(.55,.80,1.)*e*v*n,1.);}`);
  // the selected line: screen-space ribbon (dashed where straight), stops as points, vehicles as bright points
  const LI = prog(`layout(location=0) in vec2 c;layout(location=1) in vec2 A;layout(location=2) in vec2 B;layout(location=3) in vec2 m;
uniform mat4 M;uniform vec2 V,S;uniform float px;out float s,v;flat out float o;
void main(){vec4 a=M*vec4(A,.0004,1.),b=M*vec4(B,.0004,1.);if(a.w<.002||b.w<.002){gl_Position=vec4(2.,2.,2.,1.);return;}vec4 p=mix(a,b,c.x);
vec2 d=(b.xy/b.w-a.xy/a.w)*V;d=length(d)<1e-4?vec2(1,0):normalize(d);p.xy+=(vec2(-d.y,d.x)*c.y*px*2./V+S)*p.w;s=c.y;o=m.x;v=m.y+c.x*length(B-A)/${MU.toFixed(10)};gl_Position=p;}`,
  `in float s,v;flat in float o;uniform vec3 k;out vec4 q;void main(){if(o<.5&&fract(v/42.)>.55)discard;float e=1.-abs(s);q=vec4(k*(e*e*1.5+.3*e),1.);}`);
  const PT = prog(`layout(location=0) in vec2 a;uniform mat4 M;uniform vec2 S;uniform float px;void main(){vec4 o=M*vec4(a,.0006,1.);o.xy+=S*o.w;gl_Position=o;gl_PointSize=px;}`,
  `uniform vec3 k;out vec4 q;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;q=vec4(k*(r<.5?2.2:smoothstep(1.,.62,r)),1.);}`);
  const FX = prog(`layout(location=0) in vec2 c;out vec2 u;void main(){vec2 q=vec2(c.x*2.-1.,c.y);u=q*.5+.5;gl_Position=vec4(q,0.,1.);}`,
  `in vec2 u;uniform sampler2D A,B;uniform vec2 d;uniform float mode;uniform vec3 bg;out vec4 o;
void main(){if(mode<.5){vec3 s=texture(A,u).rgb*.2042;for(int i=1;i<5;i++){float w=i==1?.1802:i==2?.1238:i==3?.0663:.0276;vec2 k=d*(float(i)*1.5);s+=(texture(A,u+k).rgb+texture(A,u-k).rgb)*w;}o=vec4(s,1.);}
else{vec3 c=texture(A,u).rgb+texture(B,u).rgb*.8;c=1.-exp(-c*1.2);o=vec4(bg+(1.-bg)*c,1.);}}`);
  const va = (data, st, at, ix) => {
    const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    at.forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st * 4, o * 4); });
    if (ix) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); }
    return { v, n: ix ? ix.length : data.length / st };
  };
  let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, nH = H.length / 5;
  const hv = new Float32Array(nH * 72), hx = new Uint32Array(nH * 30), FC = [0, 1, 5, 0, 5, 4, 1, 3, 7, 1, 7, 5, 3, 2, 6, 3, 6, 7, 2, 0, 4, 2, 4, 6, 4, 5, 7, 4, 7, 6];
  for (let i = 0, o = 0; i < nH; i++) {
    const p = MD.P(H[i * 5], H[i * 5 + 1]), z = .04 + .92 * rnd();
    for (let k = 0; k < 8; k++) { hv.set([p[0], p[1], k & 1 ? 1 : -1, k & 2 ? 1 : -1, k > 3 ? 1 : 0, H[i * 5 + 2], H[i * 5 + 4], gi[H[i * 5 + 3]], z], o); o += 9; }
    for (let j = 0; j < 30; j++) hx[i * 30 + j] = i * 8 + FC[j];
  }
  const VH = va(hv, 9, [[0, 2, 0], [1, 3, 2], [2, 4, 5]], hx);
  const mesh = (b, i) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); const bb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bb); gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 8, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, false, 8, 6); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, true, 8, 7); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); return { v, n: i.length, b: [bb, ib] }; };
  // real buildings in 2 km tiles: loaded only when the camera comes close, far ones are released again
  const KA = MD.tiles.map(x => ({ k: x.k, o: x.o, st: 0, a: 0, v: null }));
  let loading = 0;
  async function fetchTile(x) {
    x.st = 1; loading++;
    try {
      const r = await fetch(`stadt/${x.k}.bin`); if (!r.ok) throw Error(r.status);
      const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), [nv, ni] = new Uint32Array(b, 0, 2);
      if (gl.isContextLost()) throw Error('lost');
      x.v = mesh(new Uint8Array(b, 8, nv * 8), new Uint32Array(b, 8 + nv * 8, ni)); x.a = 0; x.st = 2;
    } catch (e) { x.st = 3; }
    loading--; wake();
  }
  function stream(dd, dt) {
    const r = 1900 * MU + dd * .55, x = go.x, y = go.y, l = KA.map(k => [Math.max(Math.abs(k.o[0] - x), Math.abs(k.o[1] - y)), k]).sort((a, b) => a[0] - b[0]);
    if (go.d * zo < .3) for (const [w, k] of l.slice(0, 16)) if (w < r && k.st === 0 && loading < 4) fetchTile(k);
    const da = KA.filter(k => k.st === 2);
    if (da.length > 34) { const k = da.sort((a, b) => Math.hypot(b.o[0] - x, b.o[1] - y) - Math.hypot(a.o[0] - x, a.o[1] - y))[0]; gl.deleteVertexArray(k.v.v); k.v.b.forEach(b => gl.deleteBuffer(b)); k.v = null; k.st = 0; }
    for (const k of KA) if (k.st === 2 && k.a < 1) k.a = still ? 1 : Math.min(1, k.a + dt * .0022);
    const n = l.slice(0, 4).filter(q => q[0] < 1600 * MU); return n.length ? n.reduce((s, q) => s + (q[1].st === 3 ? 1 : q[1].a), 0) / n.length : 0;
  }
  const WL = WZ.map(w => {
    const n = w.v.length / 3, b = new ArrayBuffer(n * 8), s = new Int16Array(b), u = new Uint8Array(b), f = 32 | w.lit;
    for (let i = 0; i < n; i++) { s[i * 4] = w.v[i * 3]; s[i * 4 + 1] = w.v[i * 3 + 1]; s[i * 4 + 2] = w.v[i * 3 + 2]; u[i * 8 + 6] = f; u[i * 8 + 7] = 120; }
    const e = document.createElement('span'); e.className = 'nk-wz'; ov.append(e);
    return { w, e, t: '', b: 0, o: -1, s: null, v: mesh(u, new Uint32Array(w.i)) };
  });
  const quad = (st, fill, n) => { const v = [], x = []; for (let i = 0; i < n; i++) { const o = v.length / st; for (let k = 0; k < 4; k++) v.push(...fill(i, k)); x.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } return [new Float32Array(v), new Uint32Array(x)]; };
  const SG = RG.flatMap(([i, r]) => r.slice(1).map((p, j) => [r[j], p, i]));
  const [lv, lx] = quad(7, (i, k) => [k & 1, k > 1 ? 1 : -1, ...SG[i][0], ...SG[i][1], SG[i][2]], SG.length), VL = va(lv, 7, [[0, 2, 0], [1, 2, 2], [2, 2, 4], [3, 1, 6]], lx);
  const [rv, rx] = quad(8, (i, k) => { const h = MD.halts[i]; return [...h.p, k & 1 ? 1 : -1, k > 1 ? 1 : -1, (h.rail ? (h.stadt ? 6 : 8) : (h.stadt ? 3 : 5)) * M100, ...h.d]; }, MD.halts.length), VR = va(rv, 8, [[0, 2, 0], [1, 2, 2], [2, 4, 4]], rx);
  const VQ = va(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), 2, [[0, 2, 0]]);
  // buffers of the selected line, rebuilt when the selection changes
  let LB = null, LBi = -2; const VB = gl.createVertexArray(), VBb = gl.createBuffer(); gl.bindVertexArray(VB); gl.bindBuffer(gl.ARRAY_BUFFER, VBb); gl.bufferData(gl.ARRAY_BUFFER, 4096 * 8, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  const lnr = document.createElement('span'); lnr.className = 'nk-lnr'; ov.append(lnr); let lnrT = '', lnrB = 40;
  // outside the line view the number goes at once (no fade): names of places may take its place in the same frame
  const hideLnr = () => { if (lnr.style.opacity !== '0') { lnr.style.transition = 'none'; lnr.style.opacity = 0; } };
  // names of places without a departure within walking distance (municipality view), one pool of labels
  const ON = Array.from({ length: 14 }, () => { const e = document.createElement('span'); e.className = 'nk-ortn'; ov.append(e); return { e, t: '', o: -1 }; });
  // widths of these names, measured once per municipality in one go: measuring while drawing makes the browser lay out the page for every name
  const breiten = names => { const es = names.map(n => { const e = document.createElement('span'); e.className = 'nk-ortn'; e.textContent = n; ov.append(e); return e; }), w = es.map(e => e.offsetWidth); es.forEach(e => e.remove()); return w; };
  if (document.fonts) document.fonts.ready.then(() => ortP.clear());
  const ortP = new Map();
  // all lines of the selected municipality, thin and dim: one ribbon buffer for buses, one for rail
  let GB = null, GBi = -2;
  function gemBuf(gi) {
    if (GBi === gi) return GB;
    if (GB) for (const x of [GB.bus, GB.bahn]) if (x) { gl.deleteVertexArray(x.v); x.bufs.forEach(b => gl.deleteBuffer(b)); }
    GB = null; GBi = gi; if (gi < 0 || !MD.lin) return null;
    const parts = { bus: new Set(), bahn: new Set() };
    for (const l of MD.lin.L) if (l.gem.has(G[gi].a)) for (const p of lineGeo(l).parts) parts[l.art].add(p);
    const make = set => {
      const sg = []; for (const p of set) { let dd = 0; for (let k = 1; k < p.p.length; k++) { const a = p.p[k - 1], b = p.p[k]; sg.push([a, b, p.osm ? 1 : 0, dd]); dd += Math.hypot(b[0] - a[0], b[1] - a[1]) / MU; } }
      if (!sg.length) return null;
      const [rv, rx] = quad(8, (j, k) => [k & 1, k > 1 ? 1 : -1, ...sg[j][0], ...sg[j][1], sg[j][2], sg[j][3]], sg.length);
      const r = va(rv, 8, [[0, 2, 0], [1, 2, 2], [2, 2, 4], [3, 2, 6]], rx); r.bufs = [gl.getParameter(gl.ARRAY_BUFFER_BINDING), gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING)]; return r;
    };
    return (GB = { bus: make(parts.bus), bahn: make(parts.bahn) });
  }
  function lineBuf(i) {
    if (LBi === i) return LB; if (LB) { [LB.r, LB.p].forEach(x => { gl.deleteVertexArray(x.v); }); LB.bufs.forEach(b => gl.deleteBuffer(b)); } LB = null; LBi = i; if (i < 0 || !MD.lin) return null;
    const g = lineGeo(MD.lin.L[i]), sg = [];
    for (const p of g.parts) { let dd = 0; for (let k = 1; k < p.p.length; k++) { const a = p.p[k - 1], b = p.p[k]; sg.push([a, b, p.osm ? 1 : 0, dd]); dd += Math.hypot(b[0] - a[0], b[1] - a[1]) / MU; } }
    const [rv, rx] = quad(8, (j, k) => [k & 1, k > 1 ? 1 : -1, ...sg[j][0], ...sg[j][1], sg[j][2], sg[j][3]], sg.length);
    const r = va(rv, 8, [[0, 2, 0], [1, 2, 2], [2, 2, 4], [3, 2, 6]], rx), rb = [gl.getParameter(gl.ARRAY_BUFFER_BINDING), gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING)];
    const p = va(new Float32Array(g.stops.flatMap(h => MD.halts[h].p)), 2, [[0, 2, 0]]), pb = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    return (LB = { r, p, bufs: [...rb, pb], g });
  }
  let W = 1, Hh = 1, cap = Math.min(1.6, devicePixelRatio || 1), F = [], MS = null, size0 = '';
  const SM = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, FM, gl.SAMPLES) || [0])[0] || 0);
  const tx = (w, h) => {
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, FM, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const b = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); return { t: x, b, w, h };
  };
  // camera
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const nrm = a => { const l = Math.hypot(...a); return a.map(x => x / l); }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cam = { x: 0, y: 0, d: 3.2, e: 62, w: -30 }, go = { x: 0, y: 0, d: 2, e: 50, w: -8 }, fo = 1 / Math.tan(16 * Math.PI / 180);
  let M, SH = [0, 0], eye, ax, port = false, zo = 1, hov = -1, drag = null, moved = 0, Wd = [0, 0, 0], still = false, fpsLimit = 30, frei = [0, 0, 1, 1];
  let raf = 0, last = 0, ms = 16, cnt = 0, slow = 0, root = null, map = null, tip = null, blocks = [], first = true;
  const st = () => V.st;
  function resize() {
    const r = map.getBoundingClientRect(); W = Math.max(1, Math.round(r.width)); Hh = Math.max(1, Math.round(r.height));
    const key = `${W}x${Hh}x${cap}`; if (key === size0) return; size0 = key;
    cv.width = Math.round(W * cap); cv.height = Math.round(Hh * cap); const w = cv.width, h = cv.height;
    F.forEach(x => { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.b); }); if (MS) { gl.deleteFramebuffer(MS.b); MS.r.forEach(x => gl.deleteRenderbuffer(x)); }
    F = [tx(w, h), tx(Math.max(1, w >> 2), Math.max(1, h >> 2)), tx(Math.max(1, w >> 2), Math.max(1, h >> 2))];
    const b = gl.createFramebuffer(), rb = [gl.createRenderbuffer(), gl.createRenderbuffer()]; gl.bindFramebuffer(gl.FRAMEBUFFER, b);
    [[FM, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([m, a], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, cap < 1 ? 0 : SM, m, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, rb[i]); });
    MS = { b, r: rb };
  }
  // free part of the map (not under the panel, search or questions), in pixels of the map: [x0, y0, x1, y1]
  function measure() {
    if (!map) return;
    const m = map.getBoundingClientRect(), box = e => { const r = e.getBoundingClientRect(); return [r.left - m.left, r.top - m.top, r.right - m.left, r.bottom - m.top]; };
    blocks = [...root.querySelectorAll('#nkOben, #nkOrt, .nk-fragen, .nk-lg, #nkQuelle, #nkWeg, #nkN')].filter(e => e.offsetParent && !e.hidden).map(box).filter(b => b[2] > 0 && b[0] < m.width && b[3] > 0 && b[1] < m.height);
    const o = root.querySelector('#nkOrt'), side = root.querySelector('.nk').classList.contains('nk-side');
    const up = root.querySelector('#nkOben'), dn = root.querySelector('#nkUnten');
    frei = [0, side && up ? box(up)[3] + 8 : 0, side && o ? box(o)[0] - 12 : W, side && dn ? box(dn)[1] - 8 : Hh];
    frei = [cl(frei[0], 0, W), cl(frei[1], 0, Hh * .4), cl(frei[2], W * .45, W), cl(frei[3], Hh * .55, Hh)];
  }
  function target(soft) {
    const s = st(), fw = (frei[2] - frei[0]) || W, fh = (frei[3] - frei[1]) || Hh, asp = fw / fh;
    port = asp < 1; const fr = (port ? Math.max(1.2, .8 / asp) : Math.max(.8, 1.3 / asp)) * Math.max(1, Hh / fh * .85);
    if (s.ln >= 0 && MD.lin) { const b = lineGeo(MD.lin.L[s.ln]).b; const vh = 2 * Math.tan(16 * Math.PI / 180), need = Math.max(Math.hypot(b[1] - b[0], b[3] - b[2]) / Math.min(1, asp), 400 * MU) / vh * 1.08 * Math.max(1, Hh / fh * .85); Object.assign(go, { x: (b[0] + b[1]) / 2, y: (b[2] + b[3]) / 2, d: cl(need, .04, 2.2), e: 52 }); }
    else if (s.sel < 0) Object.assign(go, { x: 0, y: 0, d: (Hh < 720 && !port ? 2.14 : 1.98) * fr, e: port ? 58 : 50 });
    else if (s.wz >= 0) { const w = WZ[s.wz]; Object.assign(go, { x: w.p[0], y: w.p[1], d: Math.max(w.r, w.h) * MU * 6.6 * fr, e: 21 }); }
    else if (s.pt) Object.assign(go, { x: s.pt[0], y: s.pt[1], d: 2600 * MU * fr, e: 34 });
    else { const b = G[s.sel].b, sz = Math.max(b[1] - b[0], b[3] - b[2]); Object.assign(go, { x: (b[0] + b[1]) / 2, y: (b[2] + b[3]) / 2, d: cl(sz * 2.75, .32, .95) * fr, e: 38 }); }
    if (soft) { zo = 1; go.w = s.ln >= 0 ? cam.w + (still ? 0 : 10) : s.sel >= 0 ? cam.w + (still ? 0 : s.wz >= 0 ? 40 : 14) : -8; }
    // centre of the free part: shift in clip space
    SH = [((frei[0] + frei[2]) / 2 / W * 2 - 1), -((frei[1] + frei[3]) / 2 / Hh * 2 - 1)];
    wake();
  }
  function view() {
    const Y = cam.w * Math.PI / 180, E = cam.e * Math.PI / 180, d = cam.d * zo, tt = [cam.x, cam.y, 0];
    eye = [tt[0] + Math.sin(Y) * Math.cos(E) * d, tt[1] - Math.cos(Y) * Math.cos(E) * d, Math.sin(E) * d];
    const fw = nrm(tt.map((x, j) => eye[j] - x)), rt = nrm(crs([0, 0, 1], fw)), up = crs(fw, rt); ax = [fw, rt, up]; const asp = W / Hh, n = Math.min(.01, cam.d * zo * .05), fr = 12;
    M = mul([fo / asp, 0, 0, 0, 0, fo, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0], [rt[0], up[0], fw[0], 0, rt[1], up[1], fw[1], 0, rt[2], up[2], fw[2], 0, -dot(rt, eye), -dot(up, eye), -dot(fw, eye), 1]);
  }
  const prj = (x, y, z = 0) => { const w = M[3] * x + M[7] * y + M[11] * z + M[15]; return [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + SH[0] + 1) * W / 2, (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w - SH[1]) * Hh / 2]; };
  const ground = (px, py) => { const a = (px / W * 2 - 1 - SH[0]) * W / Hh / fo, b = (1 - py / Hh * 2 - SH[1]) / fo, [fw, rt, up] = ax, v = [0, 1, 2].map(i => rt[i] * a + up[i] * b - fw[i]); if (v[2] >= 0) return null; const s = -eye[2] / v[2]; return [eye[0] + v[0] * s, eye[1] + v[1] * s]; };
  const inP = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const place = (x, y) => G.findIndex(g => x >= g.b[0] && x <= g.b[1] && y >= g.b[2] && y <= g.b[3] && g.r.some(r => inP(r, x, y)));
  const hit = (x, y) => WL.findIndex(l => l.s && Math.abs(x - l.s[0]) < l.s[2] && y > l.s[1] - 26 && y < l.s[3] + 8);
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; moved = 0; cv.setPointerCapture(e.pointerId); if (V && V.touring) V.tour(false); });
  cv.addEventListener('pointermove', e => {
    if (!V) return;
    if (drag) { const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; moved += Math.abs(dx) + Math.abs(dy); for (const c of [go, cam]) { c.w -= dx * .3; c.e = cl(c.e + dy * .2, 16, 86); } drag = [e.clientX, e.clientY]; wake(); return; }
    const [x, y] = pos(e), p = ground(x, y), s = st();
    if (s.ln >= 0 && LB) { let bi = -1, bd = 196; for (const h of LB.g.stops) { const q = prj(...MD.halts[h].p), dd = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (dd < bd) { bd = dd; bi = h; } }
      if (bi >= 0 && e.pointerType !== 'touch') { const h = MD.halts[bi]; tip.textContent = ''; const b = document.createElement('b'); b.textContent = h.name; tip.append(b, t('nk.line.stopTip', { n: fmt(h.d[s.day]), when: when(s.day) })); tip.style.opacity = 1; tip.style.transform = `translate(${Math.min(W - 220, x + 16)}px,${Math.max(8, y - 58)}px)`; } else tip.style.opacity = 0;
      cv.classList.toggle('an', bi >= 0); return; }
    const h0 = hov; hov = p && s.wz < 0 ? place(...p) : -1; cv.classList.toggle('an', hov >= 0 || hit(x, y) >= 0);
    if (hov >= 0 && hov !== s.sel && e.pointerType !== 'touch') { const g = G[hov]; tip.textContent = ''; const b = document.createElement('b'); b.textContent = g.n; tip.append(b, t('nk.tip', { w: whoText(g.p[s.day]) })); tip.style.opacity = 1; tip.style.transform = `translate(${Math.min(W - 220, x + 16)}px,${Math.max(8, y - 58)}px)`; } else tip.style.opacity = 0;
    if (h0 !== hov) wake();
  });
  cv.addEventListener('pointerup', e => {
    if (drag && moved < 7 && V) {
      const [x, y] = pos(e), p = ground(x, y), i = p ? place(...p) : -1, k = hit(x, y), s = st();
      if (s.ln >= 0) { /* line view: the map only turns and zooms */ } else if (k >= 0) V.fly(k); else if (s.wz >= 0) { if (p) { go.x = p[0]; go.y = p[1]; wake(); } } else if (i >= 0 ? i !== s.sel : s.sel >= 0) { s.frage = ''; V.choose(i); }
    }
    drag = null;
  });
  cv.addEventListener('pointercancel', () => { drag = null; }); cv.addEventListener('pointerleave', () => { hov = -1; if (tip) tip.style.opacity = 0; });
  cv.addEventListener('wheel', e => { e.preventDefault(); if (V && V.touring) V.tour(false); zo = cl(zo * Math.exp(e.deltaY * .0011), .35, st().wz >= 0 ? 6 : 1.7); wake(); }, { passive: false });
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); failed = 'webgl'; if (V) { const r = V.root; V.off(); draw(r, 'webgl'); } });

  // ---------- frame ----------
  const no = new Float32Array(72);
  function frame(dt) {
    const s = st(), k = still ? 1 : 1 - Math.exp(-dt * .0034), way = Math.hypot(go.x - cam.x, go.y - cam.y);
    for (const n of ['x', 'y', 'd', 'e', 'w']) cam[n] += (go[n] + (n === 'd' && k < 1 ? way * 1.5 : 0) - cam[n]) * k;
    if (!still && !drag) go.w += dt * (s.sel < 0 ? .0009 : .0028);
    Wd = Wd.map((w, i) => { const tt = +(i === s.day); return still || first || Math.abs(tt - w) < .004 ? tt : w + (tt - w) * Math.min(1, dt * .0026); }); first = false; view();
    const nah = cl((1.25 - cam.d * zo / (port ? 1.35 : 1)) / .75), fat = mix(2.1, 1, nah), hz = mix(.085, .034, nah), dd = cam.d * zo, ready = stream(dd, dt), nc = cl((.34 - dd) / .14) * ready, mpx = 2 * dd * Math.tan(16 * Math.PI / 180) / Hh;
    G.forEach((g, i) => { no[i] = s.frage === 'nichts' && !g.f[s.day] ? 1 : 0; });
    const set = (p, o) => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.M, false, M); gl.uniform2fv(p.u.S, SH); for (const n in o) gl.uniform1f(p.u[n], o[n]); }, el = v => { gl.bindVertexArray(v.v); gl.drawElements(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0); };
    gl.bindFramebuffer(gl.FRAMEBUFFER, MS.b); gl.viewport(0, 0, cv.width, cv.height); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    const lm = s.ln >= 0 && MD.lin, dm = lm ? .32 : 1;
    set(HS, { nc, fat, hz, sel: lm ? -9 : s.sel, hov: hov < 0 ? -9 : hov, near: nah, dm }); gl.uniform3fv(HS.u.W, Wd); el(VH);
    if (nc > 0) for (const x of KA) if (x.st === 2) { set(ST, { sk: MU * .1, a: nc * x.a * (lm ? .45 : 1), hm: 45 }); gl.uniform3fv(ST.u.W, Wd); gl.uniform3f(ST.u.O, x.o[0], x.o[1], 0); el(x.v); }
    // landmarks: enlarged on the overview, real size up close; names never on other text
    const big = [], taken = [], rp = s.sel < 0 ? (port ? 17 : 25) : (port ? 24 : 36), free = b => !blocks.some(u => b[0] < u[2] + 4 && b[2] > u[0] - 4 && b[1] < u[3] + 2 && b[3] > u[1] - 2) && !taken.some(u => b[0] < u[2] + 6 && b[2] > u[0] - 6 && b[1] < u[3] + 2 && b[3] > u[1] - 2) && b[0] > 2 && b[2] < W - 2 && b[1] > 2 && b[3] < Hh - 2;
    let enlarged = false;
    for (const l of MD.order.map(i => WL[i])) {
      const w = l.w, px = w.r * MU / mpx, cand = !lm && nc < .5 && (s.sel < 0 ? w.rang < 99 : w.gi === s.sel), only = !lm && nc >= .5 && px > 6 && Math.hypot(w.p[0] - go.x, w.p[1] - go.y) < 3000 * MU; l.s = null; let on = false, f = 1, q = null;
      if (cand || only) q = prj(w.p[0], w.p[1], 0);
      if (cand) { f = Math.max(1, rp / px); on = q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < Hh && !big.some(([b]) => Math.abs(b.q[0] - q[0]) < (s.sel < 0 ? 62 : 84) && Math.abs(b.q[1] - q[1]) < (s.sel < 0 ? 46 : 52)); }
      let o = 0;
      if (on || only) {
        const a = prj(w.p[0], w.p[1], w.h * MU * f), n = s.sel < 0 ? G[w.gi].n.replace(/ a\.d\..*/, '') : w.n;
        if (l.t !== n) { l.e.textContent = l.t = n; l.b = l.e.offsetWidth; }
        const b = [a[0] - l.b / 2, a[1] - 23, a[0] + l.b / 2, a[1] - 4];
        if (free(b)) { o = 1; taken.push(b); l.e.style.transform = `translate(${Math.round(b[0])}px,${Math.round(b[1])}px)`; l.s = [a[0], a[1], Math.max(18, px * f), q[1]]; if (on) { big.push([{ q, l }, f]); if (f > 1.05) enlarged = true; } }
        else if (only) l.s = null;
        if (only) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); set(ST, { sk: MU * .1 * 1.008, a: nc * 1.1, hm: w.h }); gl.uniform3fv(ST.u.W, Wd); gl.uniform3f(ST.u.O, w.p[0], w.p[1], 0); el(l.v); gl.disable(gl.POLYGON_OFFSET_FILL); }
      }
      if (l.o !== o) { l.e.style.opacity = o; l.o = o; }
    }
    // places without a departure within walking distance: dim names in the municipality view, never on other text
    const og = !lm && s.sel >= 0 && s.wz < 0 && MD.orte ? MD.orte.gemeinden[G[s.sel].a] : null; let on2 = 0;
    if (og) {
      if (!ortP.has(s.sel)) ortP.set(s.sel, { p: og.orte.map(r => MD.P(r[2] / 1e5, r[3] / 1e5)), b: breiten(og.orte.map(r => r[0])) });
      const { p: pp, b: pb } = ortP.get(s.sel);
      for (let j = 0; j < og.orte.length && on2 < ON.length; j++) {
        const r = og.orte[j]; if (r[4] <= 0 || r[5 + s.day]) continue;
        const q = prj(pp[j][0], pp[j][1], 0), b = [q[0] - pb[j] / 2, q[1] - 10, q[0] + pb[j] / 2, q[1] + 9];
        if (!free(b)) continue;
        const l = ON[on2]; if (l.t !== r[0]) l.e.textContent = l.t = r[0];
        taken.push(b); on2++; l.e.classList.toggle('an', s.ptn === r[0]); l.e.style.transform = `translate(${Math.round(b[0])}px,${Math.round(b[1])}px)`;
        if (l.o !== 1) { l.e.style.opacity = 1; l.o = 1; }
      }
    }
    for (let j = on2; j < ON.length; j++) if (ON[j].o !== 0) { ON[j].e.style.opacity = 0; ON[j].o = 0; }
    const gr = root && root.querySelector('#nkGross'); if (gr && gr.hidden === enlarged) gr.hidden = !enlarged;
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    set(LN, { px: cap * .9, sel: s.sel < 0 ? -9 : s.sel, hov: hov < 0 ? -9 : hov }); gl.uniform2f(LN.u.V, cv.width, cv.height); gl.uniform1fv(LN.u['no[0]'], no); if (s.sel >= 0 && nc < .5) gl.disable(gl.DEPTH_TEST); el(VL); gl.enable(gl.DEPTH_TEST);
    let fz = 0;
    // municipality: all its lines thin and dim; the line under the pointer in the timeline bright, with its stops
    const gm = !lm && s.sel >= 0 && s.wz < 0 && !!MD.lin, hl = gm && s.hl >= 0 && MD.lin.L[s.hl] ? s.hl : -1;
    if (gm) {
      const B2 = gemBuf(s.sel);
      if (B2) {
        gl.disable(gl.DEPTH_TEST); set(LI, { px: cap * 1.25 }); gl.uniform2f(LI.u.V, cv.width, cv.height);
        if (B2.bus) { gl.uniform3f(LI.u.k, ...(hl >= 0 ? [.13, .12, .1] : [.26, .23, .19])); el(B2.bus); }
        if (B2.bahn) { gl.uniform3f(LI.u.k, ...(hl >= 0 ? [.08, .13, .2] : [.15, .27, .42])); el(B2.bahn); }
        gl.enable(gl.DEPTH_TEST);
      }
    } else gemBuf(-1);
    if (lm) {
      const B = lineBuf(s.ln), col = MD.lin.L[s.ln].art === 'bahn' ? [.5, .85, 1.25] : [1.25, .92, .55];
      gl.disable(gl.DEPTH_TEST);
      set(LI, { px: cap * 3.1 }); gl.uniform2f(LI.u.V, cv.width, cv.height); gl.uniform3f(LI.u.k, ...col); el(B.r);
      set(PT, { px: cap * 7 }); gl.uniform3f(PT.u.k, .9, .95, 1); gl.bindVertexArray(B.p.v); gl.drawArrays(gl.POINTS, 0, B.p.n);
      // vehicles of this line at the clock time
      const l = MD.lin.L[s.ln], buf = []; if (!still) s.uhr = s.uhr + dt * .02 > 1500 ? 240 : s.uhr + dt * .02;
      l.mu.forEach((m, j) => { for (const z of m.z[s.day]) { const q = onTrip(m, B.g.paths[j], z, s.uhr); if (q && buf.length < 8190) buf.push(q[0], q[1]); } });
      fz = buf.length / 2;
      if (fz) { gl.bindVertexArray(VB); gl.bindBuffer(gl.ARRAY_BUFFER, VBb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(buf)); set(PT, { px: cap * 13 }); gl.uniform3f(PT.u.k, 1.3, 1.25, 1.1); gl.drawArrays(gl.POINTS, 0, fz); }
      gl.enable(gl.DEPTH_TEST);
      const u = root && root.querySelector('#nkUhr'); if (u) { const tx = t('nk.line.now', { t: hhmm(s.uhr), n: fmt(fz) }); if (u.textContent !== tx) u.textContent = tx; }
      // line number at the middle of the busiest path, never on other text
      const pth = B.g.paths[l.mu.reduce((bi, m, j) => (m.z[s.day].length + m.z[0].length > l.mu[bi].z[s.day].length + l.mu[bi].z[0].length ? j : bi), 0)], mid = pth.pts[Math.floor(pth.pts.length / 2)], a = prj(...mid);
      if (lnrT !== l.id) { lnrT = l.id; lnr.className = `nk-lnr ${l.art}`; lnr.textContent = l.n; lnrB = lnr.offsetWidth || 40; }
      const bw = lnrB, bb = [a[0] - bw / 2, a[1] - 34, a[0] + bw / 2, a[1] - 8], ok = !blocks.some(u2 => bb[0] < u2[2] + 4 && bb[2] > u2[0] - 4 && bb[1] < u2[3] + 2 && bb[3] > u2[1] - 2) && bb[0] > 2 && bb[2] < W - 2 && bb[1] > 2 && bb[3] < Hh - 2;
      lnr.style.transition = ''; lnr.style.opacity = ok ? 1 : 0; lnr.style.transform = `translate(${Math.round(bb[0])}px,${Math.round(bb[1])}px)`;
    } else if (hl >= 0) {
      const B = lineBuf(hl), col = MD.lin.L[hl].art === 'bahn' ? [.5, .85, 1.25] : [1.25, .92, .55];
      gl.disable(gl.DEPTH_TEST);
      set(LI, { px: cap * 3.1 }); gl.uniform2f(LI.u.V, cv.width, cv.height); gl.uniform3f(LI.u.k, ...col); el(B.r);
      set(PT, { px: cap * 7 }); gl.uniform3f(PT.u.k, .9, .95, 1); gl.bindVertexArray(B.p.v); gl.drawArrays(gl.POINTS, 0, B.p.n);
      gl.enable(gl.DEPTH_TEST); hideLnr();
    } else { lineBuf(-1); hideLnr(); }
    if (!lm && nah > .35 && s.sel >= 0) { set(RI, { n: (nah - .35) / .65 * (1 - nc * .65) }); gl.uniform3fv(RI.u.W, Wd); el(VR); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const [{ l }, f] of big) { set(ST, { sk: MU * .1 * f, a: 2.3, hm: l.w.h * 1.6 }); gl.uniform3f(ST.u.W, 0, 0, 0); gl.uniform3f(ST.u.O, l.w.p[0], l.w.p[1], .0008); el(l.v); }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, MS.b); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F[0].b); gl.blitFramebuffer(0, 0, cv.width, cv.height, 0, 0, cv.width, cv.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.useProgram(FX.p); gl.bindVertexArray(VQ.v); gl.uniform1i(FX.u.A, 0); gl.uniform1i(FX.u.B, 1); gl.uniform1f(FX.u.mode, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    for (const [a, b, x, y] of [[0, 1, 1, 0], [1, 2, 0, 1], [2, 1, 2.2, 0], [1, 2, 0, 2.2]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, F[b].b); gl.viewport(0, 0, F[b].w, F[b].h); gl.bindTexture(gl.TEXTURE_2D, F[a].t); gl.uniform2f(FX.u.d, x / F[b].w, y / F[b].h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.uniform1f(FX.u.mode, 1); gl.uniform3f(FX.u.bg, .043, .086, .11); gl.bindTexture(gl.TEXTURE_2D, F[0].t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, F[2].t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.activeTexture(gl.TEXTURE0);
    return Math.abs(go.d - cam.d) + Math.abs(go.x - cam.x) + Math.abs(go.y - cam.y) + Math.abs(go.e - cam.e) + Math.abs(go.w - cam.w) > 1e-4 || Wd.some((w, i) => Math.abs(w - +(i === s.day)) > 0) || KA.some(x => x.st === 2 && x.a < 1) || loading > 0 || (!!lm && !still);
  }
  // ---------- loop: stops when nothing moves (still image), the map is scrolled out of view (phone) or the view is left ----------
  let io = null, seen = true;
  function loop(z) {
    raf = 0; if (!root || !root.isConnected || document.visibilityState !== 'visible' || (!seen && !first)) return;
    const raw = Math.min(400, z - last || 16); last = z;
    const busy = frame(Math.min(60, raw));
    document.documentElement.dataset.nachtkarte = 'bereit';
    if (still && !busy) return;
    ms = ms * .93 + raw * .07;
    if (!still && ++cnt > 45 && ms > Math.min(28, fpsLimit > 0 ? 1000 / fpsLimit : 28) && cap > .6) { cap = cap > 1 ? 1 : cap > .8 ? .75 : .6; cnt = 0; ms = 16; resize(); }
    if (!still && fpsLimit > 0 && cap <= .6 && cnt > 10 && ms > 1000 / fpsLimit) slow += raw; else slow = 0;
    if (slow > 3000) { failed = 'bildrate'; if (V) { const r = V.root; V.off(); draw(r, 'bildrate'); } return; }
    raf = requestAnimationFrame(loop);
  }
  function wake() { if (!raf && root && root.isConnected) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  const onVis = () => wake();
  return {
    attach(r) {
      root = r; map = r.querySelector('#nkMap'); tip = r.querySelector('#nkTip');
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', t('nk.canvas')); map.append(cv, ov); still = S.p.still !== undefined; V.st.uhr = S.p.uhr !== undefined ? cl(+S.p.uhr || 480, 240, 1500) : (() => { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); return m < 300 ? 480 : m; })(); fpsLimit = S.p.fps !== undefined ? +S.p.fps || 0 : 30; cnt = 0; slow = 0; ms = 16;
      hov = -1;
      document.addEventListener('visibilitychange', onVis);
      seen = true;
      if ('IntersectionObserver' in window) { io = new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; if (seen) wake(); }); io.observe(map); }
    },
    layout() { if (!map) return; measure(); resize(); target(false); },
    target(soft) { measure(); target(soft); },
    start() { measure(); resize(); target(false); if (first) Object.assign(cam, go); wake(); },
    pause() { if (raf) cancelAnimationFrame(raf); raf = 0; document.removeEventListener('visibilitychange', onVis); if (io) io.disconnect(); io = null; root = null; map = null; },
    wake: () => wake(),
    info: () => ({ cam: { ...cam }, go: { ...go }, zo, linie: V && V.st.ln >= 0 && MD.lin ? MD.lin.L[V.st.ln].id : '', linien: MD.lin ? MD.lin.L.length : 0, orte: !!MD.orte, hl: V && V.st.hl >= 0 && MD.lin ? MD.lin.L[V.st.hl].id : '', ortnamen: ON.filter(x => x.o === 1).map(x => x.t), ms, cap, slow, cnt, fpsLimit, loading, kacheln: KA.filter(x => x.st === 2).length, fehler: KA.filter(x => x.st === 3).length, n: WL.length, laeuft: !!raf, still }),
  };
}

// test hook: frame time, resolution and tiles of the running map
window.__nachtkarte = () => (SC ? SC.info() : null);
