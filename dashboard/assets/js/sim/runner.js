// Request handlers shared by the Web Worker and the in-page fallback.
import * as E from './engine.js';
import { summarize } from './summary.js';

const caches = new WeakMap();

export function run(kind, p, c) {
  if (!caches.has(c)) caches.set(c, {});
  const opts = { radii: p.radii || 'nvp', minDep: p.minDep || 1, cache: caches.get(c) };
  if (kind === 'evaluate' || kind.startsWith('cmp_')) {
    const ev = E.evaluate(c, p.scenario, opts);
    return summarize(c, ev, p);
  }
  if (kind === 'parts') {                    // isolated and marginal effect per measure
    const all = (p.scenario.measures || []).map((m, i) => ({ m, i })).filter(x => x.m.active !== false);
    const full = E.evaluate(c, p.scenario, opts);
    const rows = all.map(({ m, i }) => {
      const iso = E.evaluate(c, { measures: [m] }, opts);
      const without = E.evaluate(c, { measures: p.scenario.measures.filter((_, j) => j !== i) }, opts);
      const cost = E.costs(c, iso.res, iso, { ...p.cost, focusDay: p.day });
      return { i, iso: iso[p.day].newly.ew, isoAdequate: iso.adequate.newly.ew,
        marginal: full[p.day].scen.ew - without[p.day].scen.ew, marginalAdequate: full.adequate.scen.ew - without.adequate.scen.ew,
        cost: cost.annual, once: cost.once, km: E.DAYS.reduce((a, d) => a + iso.res.km[d], 0), trips: E.DAYS.reduce((a, d) => a + iso.res.addTrips[d], 0) };
    });
    // whole VGI area, like the rows (the KPI cards may be scoped to a district/municipality)
    return { rows, total: { day: full[p.day].newly.ew, adequate: full.adequate.newly.ew } };
  }
  if (kind === 'sensitivity') {
    const base = E.evaluate(c, p.scenario, opts);
    const out = { radii: {}, trips: [], days: [], cost: [] };
    for (const r of ['nvp', 'mild']) {
      const ev = E.evaluate(c, p.scenario, { ...opts, radii: r });
      out.radii[r] = { day: ev[p.day].newly.ew, adequate: ev.adequate.newly.ew, baseDay: ev[p.day].base.ew, baseAdequate: ev.adequate.base.ew };
    }
    for (const f of [0.5, 1, 2]) {
      const sc = { measures: p.scenario.measures.map(m => scaleMeasure(m, f)) };
      const ev = E.evaluate(c, sc, opts);
      const cost = E.costs(c, ev.res, ev, { ...p.cost, focusDay: p.day });
      out.trips.push({ f, day: ev[p.day].newly.ew, adequate: ev.adequate.newly.ew, trips: E.DAYS.reduce((a, d) => a + ev.res.addTrips[d], 0), cost: cost.annual });
    }
    for (const f of p.costFactors || [0.8, 1, 1.2]) {
      const q = { ...p.cost, eurPerKm: scale(p.cost.eurPerKm, f), eurPerHour: scale(p.cost.eurPerHour, f) };
      const cost = E.costs(c, base.res, base, { ...q, focusDay: p.day });
      out.cost.push({ f, annual: cost.annual, perResident: cost.perNewResident.v, complete: cost.complete, lowerBound: cost.lowerBound });
    }
    for (const f of [0.9, 1, 1.1]) {
      const days = {};
      for (const d of E.DAYS) days[d] = p.cost.days?.[d] == null || p.cost.days[d] === '' ? p.cost.days?.[d] : Math.round(Number(p.cost.days[d]) * f);
      const cost = E.costs(c, base.res, base, { ...p.cost, days, focusDay: p.day });
      out.days.push({ f, annual: cost.annual });
    }
    return out;
  }
  if (kind === 'budget') {
    // indices refer to the active measures in their order
    const ms = (p.scenario.measures || []).filter(m => m.active !== false);
    // operating cost only; scenario-wide fixed and infrastructure costs are counted once below
    const opParams = { ...p.cost, extraAnnual: '', infraAnnual: '', infraOnce: '', focusDay: p.day };
    const opCost = ev => { const k = E.costs(c, ev.res, ev, opParams); return k.complete ? k.opAnnual : null; };
    const iso = ms.map(m => { const ev = E.evaluate(c, { measures: [m] }, opts); const k = E.costs(c, ev.res, ev, opParams);
      return { cost: k.complete ? k.opAnnual : null, need: k.need, unknown: k.unknown, lowerBound: k.lowerBound }; });
    const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? 0 : Number(v));
    const fixed = num(p.cost.extraAnnual) + num(p.cost.infraAnnual);
    const budget = Number(p.budget);
    // objective: newly covered residents on the selected day, or newly adequately served (weekday)
    const obj = p.objective === 'adequate' ? 'adequate' : p.day;
    const r = budget - fixed >= 0 ? E.greedyBudget(c, ms, opCost, budget - fixed, obj, opts) : { chosen: [], spent: 0, log: [], result: E.evaluate(c, { measures: [] }, opts), unknown: [] };
    const sel = E.evaluate(c, { measures: r.chosen.map(i => ms[i]) }, opts);
    const selCost = E.costs(c, sel.res, sel, { ...p.cost, focusDay: p.day });
    return { chosen: r.chosen, opSpent: r.spent, fixed, spent: r.spent + fixed, budget, fixedExceeds: budget - fixed < 0,
      log: r.log, gain: r.result[obj].newly.ew, objective: obj, iso, unknown: r.unknown,
      lowerBound: selCost.lowerBound, measures: ms.map(m => m.uid) };
  }
  throw new Error(`unknown request ${kind}`);
}
const scale = (v, f) => (v === '' || v == null ? v : Number(v) * f);
function scaleMeasure(m, f) {
  if (m.type === 'stop' || m.active === false) return m;
  if (m.headway) return { ...m, headway: Math.max(5, Math.round(m.headway / f)) };
  if (m.trips != null) return { ...m, trips: Math.max(0, Math.round(m.trips * f)) };
  return m;
}
