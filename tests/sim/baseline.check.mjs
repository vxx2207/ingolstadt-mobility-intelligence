// Quick check: the engine reproduces the published 2.1 baseline from the package.
import fs from 'node:fs';
import * as E from '../../dashboard/assets/js/sim/engine.js';
const pkg = JSON.parse(fs.readFileSync(new URL('../../dashboard/sim/ingobility_sim.json', import.meta.url)));
const pay = JSON.parse(fs.readFileSync(new URL('../../dashboard/oepnv.json', import.meta.url)));
const t0 = performance.now();
const ctx = E.prepare(pkg); const t1 = performance.now();
const base = E.baselineState(ctx);
const cls = E.classify(ctx, base);
let mism = 0; for (let i = 0; i < ctx.nh; i++) if (E.KLASSE[cls.halts[i]] !== pkg.halts.klasse[i]) mism++;
const cov = E.coverage(ctx, base, { cls }); const t2 = performance.now();
const ad = E.aggregate(ctx, cov.adequate), w = E.aggregate(ctx, cov.werktag), sa = E.aggregate(ctx, cov.samstag), so = E.aggregate(ctx, cov.sonntag);
const e = pay.einwohner;
console.log('class mismatches', mism);
console.log('adequate', ad.ew, 'expected', e.einwohner_zensus - e.ohne_ausreichende_haltestelle_nvp);
console.log('pct', (ad.ew * 100 / ctx.total).toFixed(1), e.anteil_ausreichend_pct_nvp, '| bedient', (w.ew*100/ctx.total).toFixed(1), (sa.ew*100/ctx.total).toFixed(1), (so.ew*100/ctx.total).toFixed(1), e.anteil_bedient_pct_werktag, e.anteil_bedient_pct_samstag, e.anteil_bedient_pct_sonntag);
let gm = 0; for (const g of pay.gemeinden) { const gi = pkg.gemeinden.indexOf(g.ags); const tot = E.totals(ctx).g[gi]; if (tot - ad.g[gi] !== g.ohne_ausreichende_haltestelle_nvp) gm++; }
console.log('gemeinde mismatches', gm);
let cells = 0; for (let i = 0; i < ctx.n; i++) if (!cov.adequate[i]) cells++;
console.log('uncovered cells', cells, 'expected', pay.zellen_ohne.length);
const mild = E.coverage(ctx, base, { radii: pkg.meta.radii.mild, cls });
console.log('mild adequate ohne', ctx.total - E.aggregate(ctx, mild.adequate).ew, e.ohne_ausreichende_haltestelle_mild);
console.log(`prepare ${(t1-t0).toFixed(0)} ms, classify+coverage ${(t2-t1).toFixed(0)} ms`);
const t3 = performance.now(); const ev = E.evaluate(ctx, { measures: pkg.cases[0].measures }); const t4 = performance.now();
console.log('case1', ev.res.addTrips, ev.res.addDep.sonntag, 'new sunday ew', ev.sonntag.newly.ew, 'adequate delta', ev.adequate.newly.ew, `${(t4-t3).toFixed(0)} ms`);
const ev2 = E.evaluate(ctx, { measures: pkg.cases[1].measures });
console.log('case2', ev2.res.addTrips, 'new adequate', ev2.adequate.newly.ew, 'classUp', ev2.halts.classUp.length, ev2.lines.map(l => [l.line, l.takt0, l.takt1, l.trips0, l.trips1]));
const ev0 = E.evaluate(ctx, { measures: [] });
console.log('empty scenario deltas', ev0.adequate.newly.ew, ev0.werktag.newly.ew, ev0.sonntag.newly.ew, ev0.res.addDep);
