// Ingobility 4.0: houses of the night map ("Nachtkarte", dashboard/stadt/haeuser.json).
//
// One house per inhabited 100 m cell of the simulator package. Its light says whether a stop with at
// least one planned departure lies within walking distance on the given day. The flags come from the
// browser simulation engine (dashboard/assets/js/sim/engine.js) on the committed package, with the same
// radii and minimum departures as the published coverage per day type; nothing is copied from a
// published rate. Format, compact and without whitespace:
//   { "version", "engine", "ags": [AGS of the municipalities, package order],
//     "h": [lon, lat, inhabitants, municipality index, flags, ...] }   flags: 1 Mo–Fr, 2 Saturday, 4 Sunday
//
//   node scripts/build_stadt.mjs           write dashboard/stadt/haeuser.json
//   node scripts/build_stadt.mjs --check   exit 1 if the committed file differs (used by tests)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../dashboard/assets/js/sim/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'dashboard');
const rd = f => JSON.parse(fs.readFileSync(path.join(DASH, f), 'utf-8'));
const SIM = rd('sim/ingobility_sim.json');
const MODS = rd('assets/modules.json');

const ctx = E.prepare(SIM);
const base = E.baselineState(ctx);
const cls = E.classify(ctx, base);
const cov = E.coverage(ctx, base, { radii: ctx.meta.radii.nvp, minDep: 1, cls });

const c = SIM.cells, h = [];
for (let i = 0; i < ctx.n; i++) {
  const f = (cov.werktag[i] ? 1 : 0) | (cov.samstag[i] ? 2 : 0) | (cov.sonntag[i] ? 4 : 0);
  h.push(c.lon[i], c.lat[i], c.ew[i], c.g[i], f);
}
const txt = JSON.stringify({ version: MODS.version, engine: E.ENGINE_VERSION, ags: SIM.gemeinden, h }) + '\n';

const rel = 'stadt/haeuser.json', f = path.join(DASH, rel);
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf-8').replace(/\r\n/g, '\n') : null;
  if (cur !== txt) { console.log(`stale: dashboard/${rel}`); process.exit(1); }
  process.exit(0);
}
fs.mkdirSync(path.dirname(f), { recursive: true });
fs.writeFileSync(f, txt);
const pct = d => (100 * E.aggregate(ctx, cov[d]).ew / ctx.total).toFixed(1);
console.log(`wrote dashboard/${rel} (${(txt.length / 1024).toFixed(1)} KB), houses ${ctx.n}, lit ${E.DAYS.map(pct).join(' / ')} %`);
