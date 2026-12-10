// Unit tests of the simulation engine on synthetic, controlled data, plus
// integration checks on the real package. Run: node tests/sim/engine.test.mjs
// (also executed by tests/test_scenario.py). Exit code 1 on failure.
import fs from 'node:fs';
import * as E from '../../dashboard/assets/js/sim/engine.js';
import { run } from '../../dashboard/assets/js/sim/runner.js';

let fail = 0, pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log(`PASS ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); } };
const eq = (a, b, m = '') => { if (a !== b) throw new Error(`${m} expected ${b}, got ${a}`); };
const ok = (c, m) => { if (!c) throw new Error(m); };

// ---- synthetic package -------------------------------------------------
// cells on a line at y=0 every 100 m; kreis 0 = city, 1 = elsewhere
function synth({ cityCells = 0 } = {}) {
  const n = 40;
  const cells = { x: [], y: [], lat: [], lon: [], ew: [], g: [], k: [] };
  for (let i = 0; i < n; i++) { cells.x.push(i * 100); cells.y.push(0); cells.lat.push(0); cells.lon.push(0); cells.ew.push(10); cells.g.push(i < 20 ? 0 : 1); cells.k.push(i < cityCells ? 0 : 1); }
  const halts = { id: ['A', 'B', 'C'], name: ['A', 'B', 'C'], lat: [0, 0, 0], lon: [0, 0, 0], x: [0, 1000, 3000], y: [300, 300, 300], k: [1, 1, 1], g: [0, 0, 1], rail: [false, false, false],
    dep_werktag: [10, 2, 0], dep_samstag: [4, 0, 0], dep_sonntag: [0, 0, 0], dep_nvz: [10, 2, 0], dir_mask: [1, 1, 0], bedarf: [0, 0, 0], klasse: ['erfuellt', 'unter_grenzwert', 'keine_abfahrt'] };
  const patterns = [{ id: 0, route: 'R1', line: '1', dir: 0, rail: false, halts: [0, 1, 2], offs: [0, 300, 900], dur: 1200, km: 3.1, km_complete: true, starts: { werktag: [7 * 3600, 9 * 3600], samstag: [8 * 3600], sonntag: [] } },
    { id: 1, route: 'R2', line: '2', dir: 1, rail: false, halts: [2], offs: [0], dur: 600, km: 2, km_complete: false, starts: { werktag: [], samstag: [], sonntag: [] } }];
  return {
    meta: { city_kreis: 'C', radii: { nvp: { stadt_bus: 300, stadt_bahn: 600, umland_bus: 500, umland_bahn: 800 }, mild: { stadt_bus: 800, stadt_bahn: 1200, umland_bus: 1000, umland_bahn: 1800 } },
      thresholds: { stadt_grenzwert_min: 40, umland_min_abfahrten_werktag: 6 }, nvz_sec: [21600, 75600], min_dep_takt: 6 },
    kreise: ['C', 'U'], gemeinden: ['G0', 'G1'], cells, halts, patterns,
    route_dirs: [{ day: 'werktag', route: 'R1', dir: 0, ref: 0, n_trips: 2, median_gap: 120, ref_secs: [25200, 32400] }],
  };
}
const ctxOf = (o) => E.prepare(synth(o));

t('unchanged scenario reproduces the baseline (zero deltas)', () => {
  const ctx = ctxOf(); const ev = E.evaluate(ctx, { measures: [] });
  for (const d of E.DAYS) eq(ev[d].newly.ew, 0, d);
  eq(ev.adequate.newly.ew, 0); eq(ev.res.addDep.werktag, 0);
});
t('zero additional trips produce zero change', () => {
  const ctx = ctxOf(); const ev = E.evaluate(ctx, { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 0 }] });
  eq(ev.res.addTrips.werktag, 0); eq(ev.adequate.newly.ew, 0);
});
t('umland radius 500 m from halt at y=300: cells within 400 m in x', () => {
  const ctx = ctxOf(); const ev = E.evaluate(ctx, { measures: [] });
  // halt A at (0,300): cells x=0..400 -> distance <= 500 -> 5 cells x 10
  // halt B at (1000,300): x=600..1400 -> 9 cells; A is erfuellt (10 >= 6), B below
  eq(ev.adequate.base.ew, 50, 'adequate'); eq(ev.werktag.base.ew, 140, 'werktag served');
});
t('city cells use the city radius (300 m) instead of 500 m', () => {
  const ctx = ctxOf({ cityCells: 40 });
  const ev = E.evaluate(ctx, { measures: [] });
  eq(ev.werktag.base.ew, 20, 'only x=0 and x=1000 are within 300 m');   // A: x=0; B: x=1000
});
t('rail halts use the rail radius', () => {
  const p = synth(); p.halts.rail = [true, false, false];
  const ev = E.evaluate(E.prepare(p), { measures: [] });
  eq(ev.adequate.base.ew, 80, 'rail 800 m: x=0..700');
});
t('more trips at an already adequate halt add no residents', () => {
  const p = synth(); p.halts.dep_werktag = [10, 0, 0]; p.halts.dep_nvz = [10, 0, 0]; p.patterns[0].halts = [0]; p.patterns[0].offs = [0];
  const ev = E.evaluate(E.prepare(p), { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 5 }] });
  eq(ev.res.addTrips.werktag, 5); eq(ev.adequate.newly.ew, 0); eq(ev.werktag.newly.ew, 0);
});
t('trips lift a halt above the threshold and add residents once', () => {
  const ctx = ctxOf();
  const ev = E.evaluate(ctx, { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 4 }] });
  eq(ev.res.addTrips.werktag, 4, 'trips'); eq(ev.res.addDep.werktag, 12, 'departures = trips x halts');
  ok(ev.halts.classUp.includes(1), 'B goes above threshold (2+4 = 6)');
  // newly adequate: cells near B (9) and C (C now 4 departures < 6 -> not adequate) => 90
  eq(ev.adequate.newly.ew, 90, 'newly adequate');
});
t('vehicle trips are not confused with stop departures', () => {
  const ev = E.evaluate(ctxOf(), { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 2 }] });
  eq(ev.res.addTrips.werktag, 2); eq(ev.res.addDep.werktag, 6);
});
t('catchments across municipal borders count for the municipality of the cell', () => {
  // stop at x=1950 in G0; its 500 m radius reaches cells x=1500..2400, i.e. G0 (x<2000) and G1
  const ev = E.evaluate(ctxOf(), { measures: [{ type: 'stop', x: 1950, y: 0, inside: true, city: false, mode: 'bus', dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 }] });
  eq(ev.werktag.newly.g[0], 50, 'G0 cells x=1500..1900'); eq(ev.werktag.newly.g[1], 50, 'G1 cells x=2000..2400');
  eq(ev.werktag.newly.ew, 100, 'total = sum over municipalities, no double count');
});
// ---- 2.2 review: combined measures must not double count vehicle trips ----
const tm = (o = {}) => ({ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 3, ...o });
t('identical measures are flagged as duplicate and counted once', () => {
  const ctx = ctxOf();
  const one = E.evaluate(ctx, { measures: [tm()] }), two = E.evaluate(ctx, { measures: [tm(), tm()] });
  eq(two.res.addTrips.werktag, one.res.addTrips.werktag, 'vehicle trips');
  eq(two.res.km.werktag, one.res.km.werktag, 'km'); eq(two.res.hours.werktag, one.res.hours.werktag, 'hours');
  eq(two.res.addDep.werktag, one.res.addDep.werktag, 'departures');
  ok(two.res.errors.some(e => e.measure === 1 && e.errors.includes('duplicate')), 'second measure flagged as duplicate');
});
t('separate measures on the same line plan distinct trips (no shared start times)', () => {
  const ctx = ctxOf();
  const ev = E.evaluate(ctx, { measures: [tm({ trips: 3 }), tm({ trips: 2, from: 8 * 3600, to: 12 * 3600 })] });
  eq(ev.res.addTrips.werktag, 5, 'trips of both measures');
  const st = ev.res.trips.map(x => x.start).sort((a, b) => a - b);
  for (let i = 1; i < st.length; i++) ok(st[i] - st[i - 1] >= 60, `starts too close: ${st[i - 1]} ${st[i]}`);
  eq(ev.res.dupSkipped, 0, 'no departure event dropped');
  eq(ev.res.addDep.werktag, 5 * 3, 'departures = trips x halts');
  eq(Math.round(ev.res.km.werktag * 10) / 10, 5 * 3.1, 'km = trips x length');
});
t('a target headway already reached by an earlier measure adds no further trips', () => {
  const ctx = ctxOf();
  const h = { trips: undefined, headway: 30 };
  const one = E.evaluate(ctx, { measures: [tm(h)] });
  const two = E.evaluate(ctx, { measures: [tm(h), tm({ ...h, from: 7 * 3600, to: 19 * 3600 })] });
  eq(two.res.addTrips.werktag, one.res.addTrips.werktag, 'second headway measure is already fulfilled');
});
t('new trips do not collide with existing departures of another variant of the same line', () => {
  const p = synth();
  // variant 2 of line R1, direction 0, starts at halt B; the existing 07:00 trip passes B at 07:05
  p.patterns.push({ id: 2, route: 'R1', line: '1', dir: 0, rail: false, halts: [1, 2], offs: [0, 600], dur: 600, km: 2, km_complete: true, starts: { werktag: [], samstag: [], sonntag: [] } });
  const ctx = E.prepare(p);
  const plan = E.planTrips(ctx, { type: 'trips', pattern: 2, day: 'werktag', from: 25440, to: 25560, trips: 1 });
  ok(!plan.starts.includes(25500), 'a trip at 07:05 on variant 2 would duplicate the existing event at B');
  for (const T of plan.starts) ok(Math.abs(T - 25500) >= 60, `collision at ${T}`);
});
// ---- 2.2 review: costs, budget, route lengths ----
const COST = { model: 'km', eurPerKm: 5, eurPerHour: '', deadheadPct: '', extraAnnual: '', infraOnce: '', infraAnnual: '', budget: '', days: { werktag: 250, samstag: 50, sonntag: 65 } };
t('service at a hypothetical stop makes the cost incomplete, never free', () => {
  const ctx = ctxOf();
  const ev = E.evaluate(ctx, { measures: [{ type: 'stop', x: 2000, y: 0, inside: true, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 }] });
  const k = E.costs(ctx, ev.res, ev, COST);
  ok(!k.complete && k.unknown.includes('stop_service'), 'stop service flagged as unknown cost');
  eq(k.perNewResident.v, null); eq(k.perNewResident.reason, 'incomplete');
});
t('an unknown route length is not counted as 0 km', () => {
  const p = synth(); p.patterns[0].km = null;
  const ctx = E.prepare(p);
  const ev = E.evaluate(ctx, { measures: [tm({ trips: 2 })] });
  eq(ev.res.km.werktag, 0, 'no km summed'); eq(ev.res.kmUnknown, 2, 'two trips with unknown length');
  const k = E.costs(ctx, ev.res, ev, COST);
  ok(!k.complete && k.unknown.includes('km_unknown'), 'km-based cost incomplete');
  const kh = E.costs(ctx, ev.res, ev, { ...COST, model: 'hour', eurPerHour: 80 });
  ok(kh.complete, 'hour-based cost does not need the length');
});
t('km-based costs are flagged as an approximate lower bound', () => {
  const ctx = ctxOf(); const ev = E.evaluate(ctx, { measures: [tm({ trips: 1 })] });
  ok(E.costs(ctx, ev.res, ev, COST).lowerBound, 'straight-line km must be marked as lower bound');
  ok(!E.costs(ctx, ev.res, ev, { ...COST, model: 'hour', eurPerHour: 80 }).lowerBound, 'hour model is not a km bound');
});
t('budget: fixed costs counted once, spent from the combined scenario', () => {
  const ctx = ctxOf();
  const ms = [tm({ trips: 2 }), tm({ trips: 2, from: 14 * 3600, to: 18 * 3600 })];
  const base = { scenario: { measures: ms }, day: 'werktag', minDep: 1, radii: 'nvp', scope: { k: -1, g: -1 } };
  const op = 2 * 3.1 * 5 * 250;                                    // per measure and year
  const r = run('budget', { ...base, cost: { ...COST, infraAnnual: 1000 }, budget: 2 * op + 1000, objective: 'adequate' }, ctx);
  eq(r.fixed, 1000, 'fixed'); ok(Math.abs(r.spent - (r.opSpent + 1000)) < 1e-6, 'fixed added once');
  ok(r.spent <= 2 * op + 1000 + 1e-6, 'within budget');
  const tight = run('budget', { ...base, cost: { ...COST, infraAnnual: 1000 }, budget: 2 * op + 500, objective: 'adequate' }, ctx);
  ok(tight.chosen.length <= 1, 'fixed costs reduce the money available for measures');
});
t('budget never selects measures with unknown cost', () => {
  const ctx = ctxOf();
  const ms = [{ type: 'stop', x: 2000, y: 0, inside: true, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 }];
  const r = run('budget', { scenario: { measures: ms }, day: 'werktag', minDep: 1, radii: 'nvp', scope: { k: -1, g: -1 }, cost: COST, budget: 1e9, objective: 'day' }, ctx);
  eq(r.chosen.length, 0, 'not chosen'); ok(r.unknown.includes(0), 'reported as unknown cost'); eq(r.iso[0].cost, null);
});
t('sunday measures do not change the weekday coverage rate', () => {
  const ev = E.evaluate(ctxOf(), { measures: [{ type: 'trips', pattern: 0, day: 'sonntag', from: 8 * 3600, to: 18 * 3600, trips: 3 }] });
  eq(ev.adequate.newly.ew, 0); ok(ev.sonntag.newly.ew > 0, 'sunday catchment grows');
});
t('new stop without service does not increase catchment', () => {
  const ev = E.evaluate(ctxOf(), { measures: [{ type: 'stop', x: 2000, y: 0, dep: { werktag: 0, samstag: 0, sonntag: 0 }, nvz: 0, ndir: 1 }] });
  for (const d of E.DAYS) eq(ev[d].newly.ew, 0, d); eq(ev.adequate.newly.ew, 0);
});
t('new stop with service counts overlapping residents only once', () => {
  const ev = E.evaluate(ctxOf(), { measures: [
    { type: 'stop', x: 2000, y: 0, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 },
    { type: 'stop', x: 2100, y: 0, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 }] });
  // union x=1500..2600 -> 12 cells; x=1500..1600? B covers up to 1400 -> no overlap with existing
  eq(ev.werktag.newly.ew, 120, 'union of both catchments');
  eq(ev.adequate.newly.ew, 120);
});
t('combined effect is not the sum of isolated effects', () => {
  const ctx = ctxOf();
  const a = { type: 'stop', x: 2000, y: 0, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 };
  const b = { type: 'stop', x: 2100, y: 0, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 };
  const ea = E.evaluate(ctx, { measures: [a] }).werktag.newly.ew, eb = E.evaluate(ctx, { measures: [b] }).werktag.newly.ew;
  const ab = E.evaluate(ctx, { measures: [a, b] }).werktag.newly.ew;
  ok(ab < ea + eb, `combined ${ab} < ${ea} + ${eb}`);
});
t('inactive measures are ignored', () => {
  const ev = E.evaluate(ctxOf(), { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 4, active: false }] });
  eq(ev.res.addTrips.werktag, 0);
});
t('times after midnight are accepted and binned', () => {
  const ev = E.evaluate(ctxOf(), { measures: [{ type: 'hours', pattern: 0, day: 'werktag', last: 25 * 3600, headway: 60 }] });
  ok(ev.res.addTrips.werktag >= 1, 'trips added'); ok(ev.res.hourly.werktag[24] + ev.res.hourly.werktag[25] > 0, 'events after 24h');
});
t('invalid inputs are rejected', () => {
  const r1 = E.planTrips(ctxOf(), { type: 'trips', pattern: 0, day: 'werktag', from: 10, to: 5, trips: 2 });
  ok(r1.errors.includes('window'), 'window');
  const ev = E.evaluate(ctxOf(), { measures: [{ type: 'stop', x: NaN, y: 0, dep: { werktag: 1 } }, { type: 'trips', pattern: 99, day: 'werktag', from: 0, to: 100 }] });
  eq(ev.res.errors.length, 2); eq(ev.res.addTrips.werktag, 0);
});
t('new trips keep a distance to existing starts (no duplicate events)', () => {
  const ctx = ctxOf();
  const plan = E.planTrips(ctx, { type: 'trips', pattern: 0, day: 'werktag', from: 7 * 3600, to: 9 * 3600, headway: 60 });
  ok(plan.starts.every(s => Math.abs(s - 7 * 3600) >= 60 && Math.abs(s - 9 * 3600) >= 60), 'no collision with 07:00 / 09:00');
  eq(plan.starts.length, 1, 'one trip at 08:00 for a 60-min headway');
});
t('headway mode fills the window to the target interval', () => {
  const plan = E.planTrips(ctxOf(), { type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 10 * 3600, headway: 30 });
  // existing 07:00, 09:00 -> 06:30, 06:00, 09:30, 10:00, 07:30, 08:00, 08:30
  eq(plan.starts.length, 7);
});
t('missing cost parameters are not treated as zero', () => {
  const ctx = ctxOf(); const ev = E.evaluate(ctx, { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 2 }] });
  const c = E.costs(ctx, ev.res, ev, { model: 'km', days: { werktag: 250 } });
  eq(c.annual, null); ok(c.need.includes('eurPerKm'), 'need eurPerKm');
});
t('km and hour components are kept separate (no double counting)', () => {
  const ctx = ctxOf(); const ev = E.evaluate(ctx, { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 2 }] });
  const km = E.costs(ctx, ev.res, ev, { model: 'km', eurPerKm: 2, days: { werktag: 100 } }).annual;
  const h = E.costs(ctx, ev.res, ev, { model: 'hour', eurPerHour: 60, days: { werktag: 100 } }).annual;
  const both = E.costs(ctx, ev.res, ev, { model: 'combined', eurPerKm: 2, eurPerHour: 60, days: { werktag: 100 } }).annual;
  ok(Math.abs(km - 2 * 3.1 * 2 * 100) < 1e-9, `km ${km}`); ok(Math.abs(h - 2 * (1200 / 3600) * 60 * 100) < 1e-9, `hour ${h}`);
  ok(Math.abs(both - (km + h)) < 1e-9, 'combined = km part + hour part');
});
t('cost per new resident is null when nobody is newly covered', () => {
  const p = synth(); p.halts.dep_werktag = [10, 0, 0]; p.halts.dep_nvz = [10, 0, 0]; p.patterns[0].halts = [0]; p.patterns[0].offs = [0];
  const ctx = E.prepare(p);
  const ev = E.evaluate(ctx, { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 2 }] });
  const c = E.costs(ctx, ev.res, ev, { model: 'km', eurPerKm: 3, days: { werktag: 250 } });
  eq(c.perNewResident.v, null); eq(c.perNewResident.reason, 'zero');
});
t('incomplete route length is flagged as a lower bound', () => {
  const ctx = ctxOf(); const ev = E.evaluate(ctx, { measures: [{ type: 'trips', pattern: 1, day: 'werktag', from: 6 * 3600, to: 8 * 3600, trips: 1 }] });
  ok(ev.res.kmIncomplete, 'flag'); ok(E.costs(ctx, ev.res, ev, { model: 'km', eurPerKm: 1, days: { werktag: 1 } }).lowerBound, 'lower bound');
});
t('scenarios are reproducible', () => {
  const ctx = ctxOf(); const sc = { measures: [{ type: 'trips', pattern: 0, day: 'werktag', from: 6 * 3600, to: 20 * 3600, trips: 3 }] };
  const a = E.evaluate(ctx, sc), b = E.evaluate(ctx, sc);
  eq(JSON.stringify([a.res.trips, a.adequate.newly.ew]), JSON.stringify([b.res.trips, b.adequate.newly.ew]));
});
t('kursintervall rounding follows DuckDB ROUND(x, 1)', () => {
  eq(E.round1(40.05), 40.1); eq(E.round1(40.04), 40);
  eq(E.classOf(true, 50, 45, 2, 0, { stadt_grenzwert_min: 40, umland_min_abfahrten_werktag: 6 }), 0, '900*2/45 = 40.0 -> erfuellt');
  eq(E.classOf(true, 50, 44, 2, 0, { stadt_grenzwert_min: 40, umland_min_abfahrten_werktag: 6 }), 1, '40.9 -> unter');
});
t('greedy budget respects the budget and overlaps', () => {
  const ctx = ctxOf();
  const ms = [{ type: 'stop', x: 2000, y: 0, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 },
    { type: 'stop', x: 2100, y: 0, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 },
    { type: 'stop', x: 3500, y: 0, dep: { werktag: 10, samstag: 0, sonntag: 0 }, nvz: 10, ndir: 1 }];
  const r = E.greedyBudget(ctx, ms, ev => ev.res.extraIdx.length * 100, 200, 'werktag');
  eq(r.chosen.length, 2); ok(r.spent <= 200, 'budget');
  ok(!(r.chosen.includes(0) && r.chosen.includes(1)), 'overlapping stops are not both chosen first');
});

// ---- integration on the real package ----------------------------------
const pkgUrl = new URL('../../dashboard/sim/ingobility_sim.json', import.meta.url);
if (fs.existsSync(pkgUrl)) {
  const pkg = JSON.parse(fs.readFileSync(pkgUrl));
  const pay = JSON.parse(fs.readFileSync(new URL('../../dashboard/oepnv.json', import.meta.url)));
  const ctx = E.prepare(pkg);
  t('real data: weekday classes reproduce the export for every halt', () => {
    const c = E.classify(ctx, E.baselineState(ctx));
    for (let i = 0; i < ctx.nh; i++) eq(E.KLASSE[c.halts[i]], pkg.halts.klasse[i], pkg.halts.id[i]);
  });
  t('real data: baseline coverage reproduces the published values', () => {
    const ev = E.evaluate(ctx, { measures: [] }), e = pay.einwohner;
    eq(ev.adequate.base.ew, e.einwohner_zensus - e.ohne_ausreichende_haltestelle_nvp, 'adequate');
    for (const d of E.DAYS) eq(Math.round(ev[d].base.ew * 1000 / ctx.total) / 10, e[`anteil_bedient_pct_${d}`], d);
    for (const g of pay.gemeinden) {
      const gi = pkg.gemeinden.indexOf(g.ags);
      eq(ev.total.g[gi] - ev.adequate.base.g[gi], g.ohne_ausreichende_haltestelle_nvp, g.gemeinde);
    }
  });
  t('real data: maximum radii reproduce the sensitivity value', () => {
    const ev = E.evaluate(ctx, { measures: [] }, { radii: 'mild' });
    eq(ctx.total - ev.adequate.base.ew, pay.einwohner.ohne_ausreichende_haltestelle_mild);
  });
  t('real data: case studies compute without errors', () => {
    for (const c of pkg.cases) { const ev = E.evaluate(ctx, { measures: c.measures }); eq(ev.res.errors.length, 0, c.id); ok(ev.res.trips.length > 0, c.id); }
  });
  // dump for the Python cross-check
  if (process.env.SIM_DUMP) {
    const out = pkg.cases.map(c => { const ev = E.evaluate(ctx, { measures: c.measures });
      return { id: c.id, trips: ev.res.trips, adequate: ev.adequate.scen.ew, werktag: ev.werktag.scen.ew, samstag: ev.samstag.scen.ew, sonntag: ev.sonntag.scen.ew }; });
    fs.writeFileSync(process.env.SIM_DUMP, JSON.stringify(out));
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
