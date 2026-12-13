// Ingobility 3.0 visual review: screenshots of the entry page, executive dashboard, navigation
// and smartphone view in the four review viewports (docs/review/3.0/<viewport>/).
//   BASE=http://localhost:8000 node scripts/review_shots.mjs
// Uses one Chromium instance, sequentially. OSM tiles are blocked so the screenshots are
// reproducible offline; the map attribution stays visible.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');   // resolves via NODE_PATH

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'review', '3.0');
const BASE = process.env.BASE || 'http://localhost:8000';
const VIEWPORTS = [[1920, 1080], [1440, 900], [1280, 800], [390, 844]];
const SHOTS = [
  ['01-einstieg', '/start/'],
  ['02-einstieg-ganz', '/start/', { full: true }],
  ['03-executive-dashboard', '/index.html#/uebersicht'],
  ['04-executive-dashboard-ganz', '/index.html#/uebersicht', { full: true }],
  ['05-executive-dashboard-en', '/index.html#/uebersicht?lang=en'],
  ['06-erreichbarkeit', '/index.html#/erreichbarkeit?lang=de'],
  ['07-szenario-simulator', '/index.html#/szenario'],
  ['08-data-quality-center', '/index.html#/datenqualitaet'],
  ['09-demo-schritt-1', '/index.html#/uebersicht?demo=1', { demo: true }],
];

const browser = await chromium.launch(process.env.UX_CHROMIUM ? { executablePath: process.env.UX_CHROMIUM } : {});
const report = [];
for (const [w, h] of VIEWPORTS) {
  const dir = path.join(OUT, `${w}x${h}`);
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'de-DE', isMobile: w < 600, hasTouch: w < 600 });
  await ctx.route('**/tile.openstreetmap.org/**', r => r.abort());
  const page = await ctx.newPage();
  const shots = [...SHOTS];
  // detail modules (final review): laptop and smartphone
  if (w === 1440 || w < 600) {
    ['abdeckung', 'linien', 'haltestellen', 'gemeinden', 'angebot', 'luecken', 'echtzeit', 'fahrplanaenderungen', 'pipeline', 'methodik', 'quellen', 'architektur', 'roadmap', 'projekt']
      .forEach((m, i) => shots.push([`${String(20 + i)}-modul-${m}`, `/index.html#/${m}`]));
  }
  if (w < 600) shots.push(['10-navigation-mobil-offen', '/index.html#/uebersicht', { nav: true }]);   // last: the drawer stays open
  for (const [name, url, o = {}] of shots) {
    await page.goto(BASE + url, { waitUntil: 'load' });
    if (url.includes('#/')) await page.waitForSelector('#content .card, #content .exh, #content .ph', { timeout: 20000 });
    await page.waitForTimeout(url.includes('uebersicht') || url.includes('erreichbarkeit') || url.includes('szenario') ? 3500 : 1200);
    if (o.demo) await page.waitForSelector('#demo', { timeout: 10000 });
    if (o.nav) { await page.click('#tbMenu'); await page.waitForTimeout(400); }
    const file = path.join(dir, `${name}.png`);
    await page.screenshot({ path: file, fullPage: !!o.full });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    report.push({ viewport: `${w}x${h}`, shot: name, overflow_px: overflow });
    if (o.demo) await page.evaluate(() => document.getElementById('demo')?.remove());
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify({ base: BASE, generated: new Date().toISOString(), shots: report }, null, 1) + '\n');
console.log(report.map(r => `${r.viewport} ${r.shot} overflow=${r.overflow_px}`).join('\n'));
