// Preview image for link sharing (dashboard/og.png, 1200 x 630), modelled on the entry page "Ein Tag im Netz".
// Run: node scripts/og_image.mjs   (needs the `playwright` package and its Chromium)
// Figures come from the committed exports (oepnv.json, start/netz.json, modules.json); nothing is computed here.
// The picture is the committed still of scene 1 (dashboard/start/bild/szene-1-1600.jpg, scripts/landing_stills.mjs).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'dashboard');
const OUT = path.join(DASH, 'og.png');
const rd = f => JSON.parse(fs.readFileSync(path.join(DASH, f), 'utf-8'));
const D = rd('oepnv.json');
const NETZ = rd('start/netz.json');
const MODS = rd('assets/modules.json');
const EW = D.einwohner;
const num = v => new Intl.NumberFormat('de-DE').format(v);
const pct = v => `${new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v)} %`;

const html = `<!doctype html><html lang="de"><head><meta charset="utf-8">
<style>
  @font-face { font-family: Barlow; font-weight: 400; src: url(/start/schrift/barlow-400.woff2) format("woff2"); }
  @font-face { font-family: Barlow; font-weight: 600; src: url(/start/schrift/barlow-600.woff2) format("woff2"); }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { font: 400 16px/1.4 Barlow, sans-serif; color: #f5f0e4; -webkit-font-smoothing: antialiased; }
  .og { position: relative; width: 1200px; height: 630px; overflow: hidden; isolation: isolate; background: #0b161c; }
  .netz { position: absolute; left: 311px; top: -59px; width: 1184px; z-index: -1; }
  .top { position: absolute; left: 56px; right: 48px; top: 40px; display: flex; align-items: center; }
  .top b { font: 600 30px/1 Barlow; letter-spacing: -.01em; }
  .ver { margin-left: auto; font: 400 15px/1 Barlow; letter-spacing: .04em; color: #c3cfd1; padding: 9px 15px;
    border-radius: 999px; border: 1px solid #2a434c; background: rgba(11,22,28,.7); }
  .eyebrow { position: absolute; left: 56px; top: 132px; font: 400 15px/1 Barlow; letter-spacing: .18em; text-transform: uppercase; color: #97aab0; }
  h1 { position: absolute; left: 52px; top: 158px; margin: 0; font: 600 74px/1.02 Barlow; letter-spacing: -.015em; }
  .sub { position: absolute; left: 56px; top: 330px; width: 520px; margin: 0; font-size: 22px; line-height: 1.35; color: #c3cfd1; }
  .zahlen { position: absolute; left: 56px; top: 432px; display: flex; gap: 34px; }
  .zahlen b { display: block; font: 600 36px/1 Barlow; color: #ffc66e; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .zahlen span { display: block; margin-top: 8px; max-width: 270px; font-size: 16px; line-height: 1.3; color: #c3cfd1; }
  .foot { position: absolute; left: 56px; right: 48px; bottom: 24px; font-size: 12.5px; line-height: 1.45; color: #97aab0; }
</style></head><body><div class="og">
  <img class="netz" src="/start/bild/szene-1-1600.jpg" alt="">
  <div class="top"><b>Ingobility</b><span class="ver">Version ${MODS.version}</span></div>
  <div class="eyebrow">Öffentlicher Nahverkehr · Region Ingolstadt</div>
  <h1>Ein Werktag,<br>${num(NETZ.fahrten[0])} Fahrten.</h1>
  <p class="sub">Jeder Lichtpunkt ist eine geplante Fahrt, zur Minute genau nach Fahrplan.</p>
  <div class="zahlen">
    <div><b>${pct(EW.anteil_bedient_pct_werktag)} → ${pct(EW.anteil_bedient_pct_sonntag)}</b><span>der Menschen haben eine Abfahrt in Gehweite, Werktag und Sonntag (Modell)</span></div>
    <div style="width: 215px"><b>${NETZ.dunkel.length} Gemeinden</b><span>ohne eine einzige Abfahrt am Sonntag</span></div>
  </div>
  <div class="foot">Unabhängiges Portfolio-Projekt, kein Angebot des VGI · Sollfahrplan und Zensus 2022<br>
    Gebäude: Bayerische Vermessungsverwaltung, CC BY 4.0, verändert · Wahrzeichen: © OpenStreetMap-Mitwirkende (ODbL)</div>
</div></body></html>`;

const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/og.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); return; }
  const f = path.join(DASH, p);
  if (!f.startsWith(DASH) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await pw.chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${srv.address().port}/og.html`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  await page.screenshot({ path: OUT });
  console.log(`${path.relative(ROOT, OUT)}: 1200 x 630, version ${MODS.version}`);
} finally { await browser.close(); srv.close(); }
