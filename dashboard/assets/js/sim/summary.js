// Compact, serialisable result of one evaluation for the UI (scope = whole
// area, one district or one municipality).
import * as E from './engine.js';

export function summarize(ctx, ev, p) {
  const day = p.day || 'werktag';
  const sk = p.scope?.k ?? -1, sg = p.scope?.g ?? -1;
  const inScope = i => (sg >= 0 ? ctx.cg[i] === sg : sk >= 0 ? ctx.ck[i] === sk : true);
  const pick = (agg) => (sg >= 0 ? agg.g[sg] : sk >= 0 ? agg.k[sk] : agg.ew);
  const total = pick(ev.total);
  const ind = (b) => ({ base: pick(b.base), scen: pick(b.scen), newly: pick(b.newly) });
  // cells for the maps (indices into the package arrays), limited to the scope
  const mapCells = (key) => {
    const newly = [], remainBase = [], remainScen = [];
    const flagsB = key === 'adequate' ? ev.baseFlags.adequate : ev.baseFlags[key];
    const flagsS = key === 'adequate' ? ev.scenFlags.adequate : ev.scenFlags[key];
    for (let i = 0; i < ctx.n; i++) {
      if (!inScope(i)) continue;
      if (!flagsB[i]) remainBase.push(i);
      if (!flagsS[i]) remainScen.push(i);
      if (flagsS[i] && !flagsB[i]) newly.push(i);
    }
    return { newly, remainBase, remainScen };
  };
  const costs = E.costs(ctx, ev.res, ev, { ...(p.cost || {}), focusDay: day });
  const potential = E.stopPotential(ctx, ev.state, ev.baseFlags[day], ev.baseFlags.adequate, ctx.meta.radii[ev.radii]);
  const byK = (b) => Array.from(b.scen.k, (v, i) => ({ base: b.base.k[i], scen: v, total: ev.total.k[i] }));
  const byG = (b) => Array.from(b.scen.g, (v, i) => ({ base: b.base.g[i], scen: v, total: ev.total.g[i] }));
  return {
    day, radii: ev.radii, minDep: ev.minDep, total,
    dayInd: ind(ev[day]), adequate: ind(ev.adequate),
    byKreis: { day: byK(ev[day]), adequate: byK(ev.adequate) },
    // whole VGI area: the reference of costs per newly covered resident (costs are for complete trips)
    vgi: { day: ev[day].newly.ew, adequate: ev.adequate.newly.ew },
    byGem: { day: byG(ev[day]), adequate: byG(ev.adequate) },
    cells: { day: mapCells(day), adequate: mapCells('adequate') },
    halts: { newServed: ev.halts.newServed[day], newServedExtra: ev.halts.newServed[`${day}_extra`], classUp: ev.halts.classUp,
      newServedAll: Object.fromEntries(E.DAYS.map(d => [d, ev.halts.newServed[d].length + ev.halts.newServed[`${d}_extra`]])) },
    extra: ev.extra.map((e, j) => ({ name: e.name, x: e.x, y: e.y, rail: e.rail, radius: e.radius, klasse: e.klasse, dep: e.dep, measure: e.measure, potential: potential[j] })),
    lines: ev.lines,
    res: { addTrips: ev.res.addTrips, addDep: ev.res.addDep, km: ev.res.km, hours: ev.res.hours, hourly: ev.res.hourly,
      kmIncomplete: ev.res.kmIncomplete, errors: ev.res.errors, dupSkipped: ev.res.dupSkipped, trips: ev.res.trips },
    costs,
  };
}
