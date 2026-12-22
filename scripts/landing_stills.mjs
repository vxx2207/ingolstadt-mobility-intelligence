// Ingobility 4.0: still images of the six scenes of the entry page "Ein Tag im Netz" for the
// fallback view (no JavaScript, no WebGL2, reduced motion, too few frames per second).
//
// Renders dashboard/start/ with the real netz.js and netz.json in Chromium (WebGL2, software
// rendering is fine) as a resting frame (?p=<scene>&t=<hour>&bild) without text panels, and writes
// dashboard/start/bild/szene-<1..6>-{960,1600}.jpg. Run after a change to netz.json or netz.js:
//
//   node scripts/landing_stills.mjs          (needs the `playwright` package, PLAYWRIGHT_MODULE)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'dashboard');
const OUT = path.join(DASH, 'start', 'bild');
// scene index, hour of day (as in the template: weekday morning, then midday for the simulation)
const SCENES = [[0, 7.4], [1, 7.4], [2, 7.4], [3, 7.4], [4, 13.5], [5, 13.5]];
const SIZES = [[1600, 1000], [960, 600]];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
  const f = path.join(DASH, path.normalize(rel));
  if (!f.startsWith(DASH) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/start/`;
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
fs.mkdirSync(OUT, { recursive: true });
try {
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    for (const [i, hour] of SCENES) {
      await page.goto(`${base}?p=${i}&t=${hour}&bild&fps=0`);
      await page.waitForFunction(() => document.documentElement.dataset.netz === 'bereit', null, { timeout: 120000 });
      if (!(await page.evaluate(() => document.documentElement.classList.contains('an')))) throw new Error('no WebGL2 in this browser: still images need the animated view');
      await page.addStyleTag({ content: '.kopf,.kopf *,.ui,.ui *,.cue,.hell,.skip{visibility:hidden!important}' });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));   // labels placed without text panels
      await page.waitForTimeout(400);
      const file = path.join(OUT, `szene-${i + 1}-${w}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: w > 1000 ? 78 : 80 });
      console.log(`wrote ${path.relative(ROOT, file)} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
