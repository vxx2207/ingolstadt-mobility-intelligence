// Ingobility simulation engine (pure ES module, no DOM: runs in a Web Worker,
// in the page and in Node for tests).
//
// It re-implements the 2.1 methodology on the exported inputs and applies
// user-defined measures to a copy of the state:
//   * stop classification (weekday): city = Kursintervall 06-21 Uhr
//     round(900 * min(2, served directions) / departures_NVZ, 1) <= 40 min,
//     elsewhere >= 6 departures per weekday (simplified project rule derived
//     from "3 Fahrtenpaare"; not a checked pair count)
//   * catchment per 100 m cell: a halt within the radius of the cell's area
//     type (city / elsewhere) and mode (bus / rail) - straight line between the
//     cell centre and the halt
//   * "Versorgungsquote" (weekday only): halt within radius meets the threshold
//   * "Erschließung je Verkehrstag": halt within radius has >= minDep departures
// Every result is computed from cells, never by scaling a published rate.
export const ENGINE_VERSION = '1.1.0';
export const DAYS = ['werktag', 'samstag', 'sonntag'];
export const KLASSE = ['erfuellt', 'unter_grenzwert', 'nur_bedarf', 'keine_abfahrt'];
const BUCKET = 250;                       // spatial grid bucket for cells (m)
const MAX_SEC = 30 * 3600;                // service day incl. hours after midnight

// ---------------------------------------------------------------- prepare
export function prepare(pkg) {
  const c = pkg.cells, h = pkg.halts, m = pkg.meta;
  const cityK = pkg.kreise.indexOf(m.city_kreis);
  const n = c.ew.length;
  const ctx = {
    pkg, meta: m, cityK, n,
    cx: Float64Array.from(c.x), cy: Float64Array.from(c.y), ew: Int32Array.from(c.ew),
    cg: Int32Array.from(c.g), ck: Int32Array.from(c.k), city: new Uint8Array(n),
    nh: h.id.length, hx: Float64Array.from(h.x), hy: Float64Array.from(h.y),
    hk: Int32Array.from(h.k), hrail: Uint8Array.from(h.rail.map(Boolean)),
    patterns: pkg.patterns, routeDirs: {}, total: 0,
  };
  for (let i = 0; i < n; i++) { ctx.city[i] = ctx.ck[i] === cityK ? 1 : 0; ctx.total += ctx.ew[i]; }
  // spatial grid of cells
  let minx = Infinity, miny = Infinity;
  for (let i = 0; i < n; i++) { if (ctx.cx[i] < minx) minx = ctx.cx[i]; if (ctx.cy[i] < miny) miny = ctx.cy[i]; }
  ctx.gx0 = minx - 1; ctx.gy0 = miny - 1;
  const buckets = new Map();
  for (let i = 0; i < n; i++) {
    const key = bkey(ctx, ctx.cx[i], ctx.cy[i]);
    let b = buckets.get(key); if (!b) { b = []; buckets.set(key, b); } b.push(i);
  }
  ctx.buckets = buckets;
  for (const r of pkg.route_dirs) ctx.routeDirs[`${r.day}|${r.route}|${r.dir}`] = r;
  // existing trip starts per route-direction and day (collision checks)
  ctx.rdStarts = {};
  for (const p of pkg.patterns) for (const d of DAYS) {
    const k = `${d}|${p.route}|${p.dir}`;
    (ctx.rdStarts[k] = ctx.rdStarts[k] || []).push(...p.starts[d]);
  }
  for (const k in ctx.rdStarts) ctx.rdStarts[k].sort((a, b) => a - b);
  ctx.patternById = new Map(pkg.patterns.map(p => [p.id, p]));
  // offset of each halt within a pattern (template trip), for event-level collision checks
  ctx.offAt = new Map(pkg.patterns.map(p => [p.id, new Map(p.halts.map((hi, k) => [hi, p.offs[k]]))]));
  // existing vehicle trips per route-direction and day: [patternId, start]
  ctx.rdOcc = {};
  for (const p of pkg.patterns) for (const d of DAYS) {
    const k = `${d}|${p.route}|${p.dir}`;
    const a = ctx.rdOcc[k] || (ctx.rdOcc[k] = []);
    for (const t of p.starts[d]) a.push([p.id, t]);
  }
  return ctx;
}
function bkey(ctx, x, y) { return Math.floor((x - ctx.gx0) / BUCKET) * 100003 + Math.floor((y - ctx.gy0) / BUCKET); }

// cells within distance r of (x, y): calls fn(cellIndex, d2)
function cellsNear(ctx, x, y, r, fn) {
  const bx0 = Math.floor((x - r - ctx.gx0) / BUCKET), bx1 = Math.floor((x + r - ctx.gx0) / BUCKET);
  const by0 = Math.floor((y - r - ctx.gy0) / BUCKET), by1 = Math.floor((y + r - ctx.gy0) / BUCKET);
  for (let bx = bx0; bx <= bx1; bx++) for (let by = by0; by <= by1; by++) {
    const b = ctx.buckets.get(bx * 100003 + by);
    if (!b) continue;
    for (const i of b) { const dx = ctx.cx[i] - x, dy = ctx.cy[i] - y; fn(i, dx * dx + dy * dy); }
  }
}

// ---------------------------------------------------------------- state
export function baselineState(ctx) {
  const h = ctx.pkg.halts;
  return {
    dep: { werktag: Int32Array.from(h.dep_werktag), samstag: Int32Array.from(h.dep_samstag), sonntag: Int32Array.from(h.dep_sonntag) },
    nvz: Int32Array.from(h.dep_nvz), dmask: Int32Array.from(h.dir_mask), bedarf: Int32Array.from(h.bedarf),
    extra: [],            // hypothetical stops {x,y,rail,city,dep:{...},nvz,ndir,name}
  };
}
function cloneState(s) {
  return { dep: { werktag: s.dep.werktag.slice(), samstag: s.dep.samstag.slice(), sonntag: s.dep.sonntag.slice() },
    nvz: s.nvz.slice(), dmask: s.dmask.slice(), bedarf: s.bedarf.slice(), extra: s.extra.map(e => ({ ...e, dep: { ...e.dep } })) };
}
const popcount = v => { let c = 0; while (v) { c += v & 1; v >>>= 1; } return c; };
export const round1 = x => Math.sign(x) * Math.round(Math.abs(x) * 10) / 10;   // DuckDB ROUND(x, 1)

// weekday class of one halt (code into KLASSE)
export function classOf(city, depW, nvz, ndir, bedarf, t) {
  if (depW === 0) return bedarf > 0 ? 2 : 3;
  if (city) {
    if (nvz <= 0) return 1;
    const iv = round1((900 * Math.min(2, ndir)) / nvz);
    return iv > t.stadt_grenzwert_min ? 1 : 0;
  }
  return depW < t.umland_min_abfahrten_werktag ? 1 : 0;
}
export function classify(ctx, state) {
  const t = ctx.meta.thresholds, out = new Uint8Array(ctx.nh);
  for (let i = 0; i < ctx.nh; i++) {
    out[i] = classOf(ctx.hk[i] === ctx.cityK, state.dep.werktag[i], state.nvz[i], popcount(state.dmask[i]), state.bedarf[i], t);
  }
  const extra = state.extra.map(e => classOf(e.city, e.dep.werktag, e.nvz, e.ndir, 0, t));
  return { halts: out, extra };
}

// ---------------------------------------------------------------- coverage
// flags[cell] = 1 if a qualifying halt lies within the radius
function cover(ctx, state, radii, qualifies, qualifiesExtra) {
  const flags = new Uint8Array(ctx.n);
  const rmax = (rail) => Math.max(rail ? radii.stadt_bahn : radii.stadt_bus, rail ? radii.umland_bahn : radii.umland_bus);
  const mark = (x, y, rail, fixed) => {
    const rc = fixed || (rail ? radii.stadt_bahn : radii.stadt_bus), ru = fixed || (rail ? radii.umland_bahn : radii.umland_bus);
    const rc2 = rc * rc, ru2 = ru * ru;
    cellsNear(ctx, x, y, fixed || rmax(rail), (i, d2) => { if (d2 <= (ctx.city[i] ? rc2 : ru2)) flags[i] = 1; });
  };
  for (let i = 0; i < ctx.nh; i++) if (qualifies(i)) mark(ctx.hx[i], ctx.hy[i], ctx.hrail[i]);
  state.extra.forEach((e, j) => { if (qualifiesExtra(e, j)) mark(e.x, e.y, e.rail, e.radius); });
  return flags;
}
export function coverage(ctx, state, { radii, minDep = 1, cls } = {}) {
  const R = radii || ctx.meta.radii.nvp;
  const c = cls || classify(ctx, state);
  const out = { adequate: cover(ctx, state, R, i => c.halts[i] === 0, (e, j) => c.extra[j] === 0) };
  for (const d of DAYS) out[d] = cover(ctx, state, R, i => state.dep[d][i] >= minDep, e => (e.dep[d] || 0) >= minDep);
  return out;
}

// residents with flag, in total / per district / per municipality
export function aggregate(ctx, flags) {
  const nk = ctx.pkg.kreise.length, ng = ctx.pkg.gemeinden.length;
  const r = { ew: 0, k: new Float64Array(nk), g: new Float64Array(ng) };
  for (let i = 0; i < ctx.n; i++) if (flags[i]) { r.ew += ctx.ew[i]; r.k[ctx.ck[i]] += ctx.ew[i]; r.g[ctx.cg[i]] += ctx.ew[i]; }
  return r;
}
export function totals(ctx) {
  const nk = ctx.pkg.kreise.length, ng = ctx.pkg.gemeinden.length;
  const k = new Float64Array(nk), g = new Float64Array(ng);
  for (let i = 0; i < ctx.n; i++) { k[ctx.ck[i]] += ctx.ew[i]; g[ctx.cg[i]] += ctx.ew[i]; }
  return { ew: ctx.total, k, g };
}

// ---------------------------------------------------------------- trip generation
// Start times are whole minutes. A new trip must not pass any halt within 60 s
// of another trip of the same line direction and day - neither an existing one
// (any route variant, compared at their common halts with template offsets)
// nor one added earlier in the same scenario. So no departure event duplicates
// an existing or already simulated one, and every added trip is a separate
// vehicle trip.
const roundMin = t => Math.round(t / 60) * 60;
function conflicts(ctx, p, t, occ) {
  const offP = ctx.offAt.get(p.id);
  for (const [qid, S] of occ) {
    if (qid === p.id) { if (Math.abs(t - S) < 60) return true; continue; }
    const offQ = ctx.offAt.get(qid);
    for (const [hi, op] of offP) { const oq = offQ.get(hi); if (oq !== undefined && Math.abs(t + op - S - oq) < 60) return true; }
  }
  return false;
}

// occ: vehicle trips already running on this line direction and day
// ([patternId, start]); defaults to the published timetable.
export function planTrips(ctx, m, occ) {
  const p = ctx.patternById.get(m.pattern);
  const errors = [];
  if (!p) return { starts: [], errors: ['pattern'] };
  if (!DAYS.includes(m.day)) errors.push('day');
  const key = `${m.day}|${p.route}|${p.dir}`;
  const busy = (occ || ctx.rdOcc[key] || []).slice();
  const existing = busy.map(x => x[1]).sort((a, b) => a - b);
  const out = [];
  const add = t => { t = roundMin(t); if (t >= 0 && t + p.dur < MAX_SEC && !conflicts(ctx, p, t, busy)) { out.push(t); busy.push([p.id, t]); return true; } return false; };
  const addNear = (t, lo, hi) => { for (const d of [0, 60, -60, 120, -120, 180, -180]) { const u = t + d; if (u >= lo && u <= hi && add(u)) return true; } return false; };
  if (m.type === 'hours') {
    const H = (m.headway || 60) * 60;
    if (!(H >= 300)) errors.push('headway');
    const first = existing.length ? existing[0] : null, last = existing.length ? existing[existing.length - 1] : null;
    if (m.first != null) {
      if (!(m.first >= 0 && m.first < MAX_SEC)) errors.push('first');
      else if (first == null) errors.push('no_service');
      else for (let t = first - H; t >= m.first - 1e-9 && out.length < 200; t -= H) add(t);
    }
    if (m.last != null) {
      if (!(m.last >= 0 && m.last < MAX_SEC)) errors.push('last');
      else if (last == null) errors.push('no_service');
      else for (let t = last + H; t <= m.last + 1e-9 && out.length < 200; t += H) add(t);
    }
    return { starts: out.sort((a, b) => a - b), errors, existing: existing.length };
  }
  const from = m.from, to = m.to;
  if (!(from >= 0 && to > from && to < MAX_SEC)) errors.push('window');
  if (errors.length) return { starts: [], errors };
  const inWin = existing.filter(t => t >= from && t <= to);
  if (m.headway) {                                    // target headway in the window
    const H = m.headway * 60;
    if (!(H >= 300)) return { starts: [], errors: ['headway'] };
    if (!inWin.length) { for (let t = from; t <= to; t += H) add(t); }
    else {
      for (let t = inWin[0] - H; t >= from; t -= H) add(t);
      for (let t = inWin[inWin.length - 1] + H; t <= to; t += H) add(t);
      for (let i = 0; i + 1 < inWin.length; i++) {
        const g = inWin[i + 1] - inWin[i], k = Math.ceil(g / H - 1e-9) - 1;
        for (let j = 1; j <= k; j++) add(inWin[i] + (g * j) / (k + 1));
      }
    }
  } else {                                            // n trips into the largest gaps
    const n = m.trips | 0;
    if (!(n >= 0 && n <= 200)) return { starts: [], errors: ['trips'] };
    if (!inWin.length) {                              // no service in the window: even slots
      for (let j = 0; j < n; j++) addNear(from + ((j + 0.5) * (to - from)) / n, from, to);
    } else {
      // window edges act as fixed points; each new trip goes to the midpoint of
      // the currently largest gap (existing and already added trips)
      const pts = inWin.slice();
      for (let j = 0; j < n; j++) {
        const s = [from, ...pts.slice().sort((a, b) => a - b), to];
        let bi = 0;
        for (let i = 1; i + 1 < s.length; i++) if (s[i + 1] - s[i] > s[bi + 1] - s[bi]) bi = i;
        const t = (s[bi] + s[bi + 1]) / 2;
        if (!addNear(t, from, to)) break;
        pts.push(out[out.length - 1]);
      }
    }
  }
  return { starts: out.sort((a, b) => a - b), errors, existing: existing.length };
}

// ---------------------------------------------------------------- apply
export function applyScenario(ctx, base, measures) {
  const st = cloneState(base);
  const nvz0 = ctx.meta.nvz_sec[0], nvz1 = ctx.meta.nvz_sec[1];
  const res = { trips: [], hourly: { werktag: new Array(30).fill(0), samstag: new Array(30).fill(0), sonntag: new Array(30).fill(0) },
    addDep: { werktag: 0, samstag: 0, sonntag: 0 }, addTrips: { werktag: 0, samstag: 0, sonntag: 0 },
    km: { werktag: 0, samstag: 0, sonntag: 0 }, kmIncomplete: false, kmUnknown: 0, stopService: false, hours: { werktag: 0, samstag: 0, sonntag: 0 },
    lines: {}, errors: [], extraIdx: [], dupSkipped: 0 };
  const seen = new Set();
  const occ = {};                                   // vehicle trips per line direction and day, incl. simulated ones
  const sigs = new Map();                           // accidental duplicates: identical measure definitions
  for (const [mi, m] of measures.entries()) {
    if (m.active === false) continue;
    const sig = signature(m);
    if (sigs.has(sig)) { res.errors.push({ measure: mi, errors: ['duplicate'], of: sigs.get(sig) }); continue; }
    sigs.set(sig, mi);
    if (m.type === 'stop') {
      const e = validateStop(m);
      if (e.length) { res.errors.push({ measure: mi, errors: e }); continue; }
      const dep = { werktag: m.dep.werktag | 0, samstag: m.dep.samstag | 0, sonntag: m.dep.sonntag | 0 };
      st.extra.push({ x: m.x, y: m.y, rail: m.mode === 'rail', city: !!m.city, dep, nvz: Math.min(m.nvz | 0, dep.werktag), ndir: Math.max(1, Math.min(2, m.ndir | 0)), name: m.name || '', measure: mi, radius: m.radius > 0 ? Number(m.radius) : null });
      res.extraIdx.push(mi);
      if (DAYS.some(d => dep[d] > 0)) res.stopService = true;   // service without a route basis: cost unknown
      for (const d of DAYS) res.addDep[d] += dep[d];
      continue;
    }
    const pats = Array.isArray(m.patterns) ? m.patterns : [m.pattern];
    for (const pid of pats) {
      const p0 = ctx.patternById.get(pid);
      const ok = p0 ? `${m.day}|${p0.route}|${p0.dir}` : null;
      if (ok && !occ[ok]) occ[ok] = (ctx.rdOcc[ok] || []).slice();
      const plan = planTrips(ctx, { ...m, pattern: pid }, ok ? occ[ok] : undefined);
      if (plan.errors.length) { res.errors.push({ measure: mi, pattern: pid, errors: plan.errors }); continue; }
      const p = p0;
      const lk = ok;
      for (const T of plan.starts) occ[lk].push([p.id, T]);
      const line = res.lines[lk] || (res.lines[lk] = { day: m.day, route: p.route, dir: p.dir, line: p.line, newSecsRef: [], added: 0 });
      const rd = ctx.routeDirs[lk];
      for (const T of plan.starts) {
        res.trips.push({ measure: mi, pattern: pid, day: m.day, start: T });
        res.addTrips[m.day]++; line.added++;
        // straight-line length between halts: always an approximate lower bound;
        // unknown (fewer than two located halts) is never counted as 0 km
        if (p.km == null) res.kmUnknown++; else res.km[m.day] += p.km;
        res.hours[m.day] += p.dur / 3600;
        if (!p.km_complete) res.kmIncomplete = true;
        for (let k = 0; k < p.halts.length; k++) {
          const hi = p.halts[k], t = T + p.offs[k];
          const ek = `${m.day}|${p.route}|${p.dir}|${hi}|${t}`;
          if (seen.has(ek)) { res.dupSkipped++; continue; }      // same line, direction, halt, second
          seen.add(ek);
          st.dep[m.day][hi]++; res.addDep[m.day]++;
          res.hourly[m.day][Math.min(29, Math.floor(t / 3600))]++;
          if (m.day === 'werktag' && t >= nvz0 && t < nvz1) { st.nvz[hi]++; st.dmask[hi] |= (1 << p.dir); }
          if (rd && rd.ref === hi) line.newSecsRef.push(t);
        }
      }
    }
  }
  return { state: st, res };
}
// canonical definition of a measure (ignores id, name and active flag)
function signature(m) {
  if (m.type === 'stop') return JSON.stringify(['stop', m.x, m.y, m.mode, m.dep, m.nvz, m.ndir, m.radius ?? null]);
  const pats = (Array.isArray(m.patterns) ? m.patterns : [m.pattern]).slice().sort((a, b) => a - b);
  return JSON.stringify([m.type === 'hours' ? 'hours' : 'trips', pats, m.day, m.from ?? null, m.to ?? null, m.trips ?? null, m.headway ?? null, m.first ?? null, m.last ?? null]);
}
function validateStop(m) {
  const e = [];
  if (!(Number.isFinite(m.x) && Number.isFinite(m.y))) e.push('coords');
  if (m.inside === false) e.push('outside');
  for (const d of DAYS) if (!(Number.isInteger(m.dep?.[d] ?? 0) && (m.dep?.[d] ?? 0) >= 0 && (m.dep?.[d] ?? 0) <= 2000)) e.push(`dep_${d}`);
  if ((m.nvz | 0) > (m.dep?.werktag | 0)) e.push('nvz');
  if (m.radius != null && m.radius !== '' && !(Number(m.radius) >= 50 && Number(m.radius) <= 3000)) e.push('radius');
  return e;
}

// median gap 06-21 Uhr at the reference halt (as mart_t_route_dir)
export function headway(secs, nvz0, nvz1, minDep) {
  const s = secs.slice().sort((a, b) => a - b);
  const nNvz = s.filter(t => t >= nvz0 && t < nvz1).length;
  const gaps = [];
  for (let i = 1; i < s.length; i++) if (s[i - 1] >= nvz0 && s[i] <= nvz1) gaps.push(s[i] - s[i - 1]);
  if (!gaps.length || nNvz < minDep) return null;
  gaps.sort((a, b) => a - b);
  const mid = gaps.length >> 1;
  return (gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2) / 60;
}

// ---------------------------------------------------------------- evaluate
export function evaluate(ctx, scenario, opts = {}) {
  const radiiKey = opts.radii || 'nvp';
  const radii = ctx.meta.radii[radiiKey];
  const minDep = opts.minDep || 1;
  const base = opts.base || baselineState(ctx);
  const cache = opts.cache || {};
  const ck = `${radiiKey}|${minDep}`;
  if (!cache[ck]) {
    const cls = classify(ctx, base);
    cache[ck] = { cls, cov: coverage(ctx, base, { radii, minDep, cls }) };
  }
  const B = cache[ck];
  const { state, res } = applyScenario(ctx, base, scenario.measures || []);
  const cls = classify(ctx, state);
  const cov = coverage(ctx, state, { radii, minDep, cls });
  const T = totals(ctx);
  const block = (flagsB, flagsS) => {
    const a = aggregate(ctx, flagsB), b = aggregate(ctx, flagsS);
    const newly = new Uint8Array(ctx.n), lost = new Uint8Array(ctx.n);
    for (let i = 0; i < ctx.n; i++) { if (flagsS[i] && !flagsB[i]) newly[i] = 1; if (flagsB[i] && !flagsS[i]) lost[i] = 1; }
    const nw = aggregate(ctx, newly);
    return { base: a, scen: b, newly: nw, newlyCells: newly, lost: aggregate(ctx, lost).ew };
  };
  const out = { engine: ENGINE_VERSION, radii: radiiKey, minDep, total: T, res,
    adequate: block(B.cov.adequate, cov.adequate) };
  for (const d of DAYS) out[d] = block(B.cov[d], cov[d]);
  // halts: weekday class changes and newly served halts per day
  out.halts = { classUp: [], classDown: [], newServed: {} };
  for (let i = 0; i < ctx.nh; i++) {
    if (B.cls.halts[i] !== 0 && cls.halts[i] === 0) out.halts.classUp.push(i);
    if (B.cls.halts[i] === 0 && cls.halts[i] !== 0) out.halts.classDown.push(i);
  }
  for (const d of DAYS) {
    out.halts.newServed[d] = [];
    for (let i = 0; i < ctx.nh; i++) if (base.dep[d][i] === 0 && state.dep[d][i] > 0) out.halts.newServed[d].push(i);
    out.halts.newServed[d + '_extra'] = state.extra.filter(e => e.dep[d] > 0).length;
  }
  out.extra = state.extra.map((e, j) => ({ ...e, klasse: KLASSE[cls.extra[j]] }));
  // lines: headway before / after
  const [n0, n1] = ctx.meta.nvz_sec;
  out.lines = Object.values(res.lines).map(l => {
    const rd = ctx.routeDirs[`${l.day}|${l.route}|${l.dir}`];
    const before = rd ? headway(rd.ref_secs, n0, n1, ctx.meta.min_dep_takt) : null;
    const after = rd ? headway(rd.ref_secs.concat(l.newSecsRef), n0, n1, ctx.meta.min_dep_takt) : null;
    return { ...l, newSecsRef: undefined, trips0: rd ? rd.n_trips : 0, trips1: (rd ? rd.n_trips : 0) + l.added, takt0: before, takt1: after };
  });
  out.state = state;
  out.baseFlags = B.cov; out.scenFlags = cov;
  return out;
}

// ---------------------------------------------------------------- costs
// All rates are user assumptions. A missing rate yields null (never 0 EUR).
export function costs(ctx, res, ev, p) {
  const days = p.days || {};
  const kmDay = {}, hDay = {};
  for (const d of DAYS) { kmDay[d] = res.km[d] * (1 + (Number(p.deadheadPct) || 0) / 100); hDay[d] = res.hours[d]; }
  const need = [];
  const useKm = p.model === 'km' || p.model === 'combined', useH = p.model === 'hour' || p.model === 'combined';
  const hasTrips = DAYS.some(d => res.addTrips[d] > 0);
  if (hasTrips && useKm && !(Number(p.eurPerKm) >= 0 && p.eurPerKm !== '' && p.eurPerKm != null)) need.push('eurPerKm');
  if (hasTrips && useH && !(Number(p.eurPerHour) >= 0 && p.eurPerHour !== '' && p.eurPerHour != null)) need.push('eurPerHour');
  for (const d of DAYS) if (res.addTrips[d] > 0 && !(Number(days[d]) >= 0 && days[d] !== '' && days[d] != null)) need.push(`days_${d}`);
  const perDay = {}, annualOp = {};
  let opAnnual = need.length ? null : 0;
  for (const d of DAYS) {
    if (need.length) { perDay[d] = null; annualOp[d] = null; continue; }
    const v = (useKm ? kmDay[d] * Number(p.eurPerKm || 0) : 0) + (useH ? hDay[d] * Number(p.eurPerHour || 0) : 0);
    perDay[d] = v; annualOp[d] = v * Number(days[d] || 0); opAnnual += annualOp[d];
  }
  const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? 0 : Number(v));
  const fixedAnnual = num(p.extraAnnual) + num(p.infraAnnual);
  const once = num(p.infraOnce);
  const annual = opAnnual == null ? null : opAnnual + fixedAnnual;
  // cost components that cannot be computed from the data: the result is a
  // known minimum, never a complete figure (and never "free")
  const unknown = [];
  if (useKm && res.kmUnknown > 0) unknown.push('km_unknown');
  if (res.stopService) unknown.push('stop_service');
  const complete = !need.length && !unknown.length;
  const per = (den) => (annual == null ? { v: null, reason: 'missing' } : unknown.length ? { v: null, reason: 'incomplete' }
    : den > 0 ? { v: annual / den } : { v: null, reason: 'zero' });
  const tripsYear = need.length ? null : DAYS.reduce((a, d) => a + res.addTrips[d] * Number(days[d] || 0), 0);
  const depYear = need.length ? null : DAYS.reduce((a, d) => a + res.addDep[d] * Number(days[d] || 0), 0);
  const day = p.focusDay || 'werktag';
  const kmTotal = DAYS.reduce((a, d) => a + res.km[d], 0);
  return {
    model: p.model, need, unknown, complete, kmDay, hDay, perDay, annualOp, annual, once, fixedAnnual,
    opAnnual,
    // km from straight lines between halts: an approximate lower bound of the route length
    lowerBound: useKm && kmTotal > 0,
    budget: p.budget === '' || p.budget == null ? null : Number(p.budget),
    perNewResident: per(ev[day].newly.ew), perNewAdequate: per(ev.adequate.newly.ew),
    perTrip: tripsYear == null ? { v: null, reason: 'missing' } : unknown.length ? { v: null, reason: 'incomplete' } : tripsYear > 0 ? { v: annual / tripsYear } : { v: null, reason: 'zero' },
    perDeparture: depYear == null ? { v: null, reason: 'missing' } : unknown.length ? { v: null, reason: 'incomplete' } : depYear > 0 ? { v: annual / depYear } : { v: null, reason: 'zero' },
  };
}

// ---------------------------------------------------------------- budget heuristic
// Greedy: repeatedly add the measure with the most additional residents per
// additional EUR. Gain AND cost are evaluated on the combined scenario (so
// overlaps of catchments and of trips are respected); costOf(ev) returns the
// annual operating cost of an evaluated scenario or null if it is unknown -
// measures with unknown cost are never selected. Scenario-wide fixed costs are
// handled by the caller (deducted once from the budget). A heuristic, not a
// guaranteed optimum. key: 'werktag' | 'samstag' | 'sonntag' | 'adequate'.
export function greedyBudget(ctx, measures, costOf, budget, key, opts = {}) {
  const chosen = [], log = [], unknown = new Set();
  let spent = 0;
  const remaining = measures.map((m, i) => i);
  let current = evaluate(ctx, { measures: [] }, opts);
  for (;;) {
    let best = null;
    for (const i of remaining) {
      const ev = evaluate(ctx, { measures: chosen.map(j => measures[j]).concat([measures[i]]) }, opts);
      const total = costOf(ev);
      if (total == null) { unknown.add(i); continue; }
      if (total > budget + 1e-9) continue;
      const inc = total - spent;
      const gain = ev[key].scen.ew - current[key].scen.ew;
      const score = inc > 0 ? gain / inc : (gain > 0 ? Infinity : 0);
      if (gain > 0 && (!best || score > best.score)) best = { i, gain, total, score, ev };
    }
    if (!best) break;
    chosen.push(best.i); spent = best.total; current = best.ev;
    remaining.splice(remaining.indexOf(best.i), 1);
    log.push({ measure: best.i, gain: best.gain, spent });
  }
  return { chosen, spent, log, result: current, unknown: [...unknown].filter(i => !chosen.includes(i)) };
}

// Location potential of hypothetical stops: residents in the catchment, of whom
// already covered (for the given flags) - independent of any assumed service.
export function stopPotential(ctx, state, flagsCovered, flagsAdequate, radii) {
  return state.extra.map(e => {
    const rc = e.radius || (e.rail ? radii.stadt_bahn : radii.stadt_bus), ru = e.radius || (e.rail ? radii.umland_bahn : radii.umland_bus);
    let inArea = 0, covered = 0, adequate = 0;
    cellsNear(ctx, e.x, e.y, Math.max(rc, ru), (i, d2) => {
      if (d2 <= (ctx.city[i] ? rc * rc : ru * ru)) { inArea += ctx.ew[i]; if (flagsCovered[i]) covered += ctx.ew[i]; if (flagsAdequate[i]) adequate += ctx.ew[i]; }
    });
    return { inArea, covered, notAdequate: inArea - adequate };
  });
}
