// End-to-end browser tests for the Ingobility web app (dashboard/).
//
// Run:   node tests/e2e/ingobility.e2e.mjs
// Needs: the `playwright` npm package (resolved via NODE_PATH or PLAYWRIGHT_MODULE)
//        and its browsers. Chromium is required; Firefox and WebKit are tested
//        when installed and reported as "not available" otherwise.
// The script serves dashboard/ itself on a free local port (no network needed;
// map tiles from OpenStreetMap are blocked on purpose to test that case).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dashboard');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.geojson': 'application/json', '.csv': 'text/csv' };

function serve() {
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

const results = [];
let failures = 0;
async function check(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push(['PASS', name, Date.now() - t0]); }
  catch (e) { failures++; results.push(['FAIL', `${name}: ${e.message.split('\n')[0]}`, Date.now() - t0]); if (process.env.E2E_SHOTS && globalThis.__page) await globalThis.__page.screenshot({ path: path.join(process.env.E2E_SHOTS, `${results.length}.png`) }).catch(() => {}); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

async function suite(browserType, base, label = browserType.name(), opts = {}) {
  const browser = await browserType.launch(opts);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await ctx.route('**/tile.openstreetmap.org/**', r => r.abort());   // map service unavailable
  const page = await ctx.newPage();
  globalThis.__page = page;
  const errors = [];
  // Plotly rethrows tile-load failures as "Mapbox error." when the tile server is blocked (expected here)
  page.on('pageerror', e => { if (!/Mapbox error/i.test(e.message)) errors.push(e.message); });
  // blocked map tiles surface as "Failed to fetch" from the map library: expected in this test setup
  page.on('console', m => { if (m.type() === 'error' && !/WebGL|GL Driver|Failed to load resource|Failed to fetch|Mapbox error/i.test(m.text())) errors.push(m.text()); });
  const B = label;
  const open = async (hash, wait = '.ph h1') => { await page.goto(`${base}/index.html${hash}`); await page.waitForSelector(wait, { timeout: 20000 }); };

  await check(`${B}: executive dashboard renders KPIs, map and charts`, async () => {
    await open('#/uebersicht');
    assert(await page.locator('.kpis .kpi').count() === 6, 'expected 6 KPI cards');
    await page.waitForSelector('#exMap .js-plotly-plot', { state: 'attached', timeout: 40000 });
    await page.waitForSelector('#exService.js-plotly-plot', { state: 'attached', timeout: 40000 });
    await page.waitForSelector('#exMap .map-legend .h', { timeout: 20000 });   // legend also without map tiles
    assert(await page.locator('.ins-item').count() >= 4, 'insights missing');
  });

  await check(`${B}: main navigation lists only implemented modules`, async () => {
    const tags = await page.locator('.sb-tag').count();
    assert(tags === 0, `found ${tags} "planned" tags in the sidebar`);
    for (const id of ['szenario', 'echtzeit', 'einnahmen']) assert(await page.locator(`.sb-link[data-id="${id}"]`).count() === 0, `${id} in sidebar`);
    assert(await page.locator('.sb-link[data-id="roadmap"]').count() === 1, 'roadmap link missing');
  });

  await check(`${B}: every sidebar module opens without errors`, async () => {
    const ids = await page.locator('.sb-link').evaluateAll(as => as.map(a => a.dataset.id));
    for (const id of ids) {
      await page.locator(`.sb-link[data-id="${id}"]`).click();
      await page.waitForFunction(i => location.hash.startsWith(`#/${i}`) && document.querySelector(`.sb-link[data-id="${i}"][aria-current="page"]`)
        && document.title.length && document.querySelector('.ph h1'), id, { timeout: 15000 });
    }
    assert(errors.length === 0, `console errors: ${errors.join(' | ')}`);
  });

  await check(`${B}: planned module deep link shows the roadmap page`, async () => {
    await open('#/szenario');
    assert(await page.locator('.road-status').count() === 1, 'status banner missing');
    assert(await page.locator('.sb-link[data-id="roadmap"][aria-current="page"]').count() === 1, 'roadmap not active');
    assert(await page.locator('.kpis').count() === 0, 'planned page must not show KPIs');
  });

  await check(`${B}: language switch to English persists`, async () => {
    await open('#/uebersicht');
    await page.locator('#fLang button[data-v="en"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert((await page.locator('.ph h1').innerText()).includes('Executive Overview'), 'title not English');
    await page.reload(); await page.waitForSelector('.ph h1');
    assert(await page.evaluate(() => document.documentElement.lang) === 'en', 'language not persisted');
    await page.locator('#fLang button[data-v="de"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'de');
  });

  await check(`${B}: district filter scopes KPIs and shows the VGI total`, async () => {
    await open('#/uebersicht');
    await page.selectOption('#fKreis', '09185');
    await page.waitForFunction(() => location.hash.includes('kreis=09185'));
    await page.waitForSelector('.scope.filtered');
    const glob = await page.locator('.kpi-foot .glob').first().innerText();
    assert(/VGI/.test(glob), 'VGI total missing in filtered KPI card');
  });

  await check(`${B}: weekend selection marks the coverage rate as a weekday value`, async () => {
    await open('#/uebersicht?tag=sonntag');
    const card = page.locator('.kpi').first();
    assert(await card.locator('.kpi-note').count() === 1, 'weekday note missing on Sunday');
    assert(await card.locator('.kpi-ref').count() === 1, 'weekday reference badge missing');
    assert(await card.locator('.mrow.sel').count() === 1, 'selected day row not highlighted');
  });

  await check(`${B}: ranking row selects the municipality on the map`, async () => {
    await open('#/uebersicht');
    await page.waitForSelector('#exRank tbody tr[data-k]');
    await page.locator('#exRank tbody tr[data-k]').first().click();
    await page.waitForSelector('#exSel:not([hidden])');
    assert(/sel=0/.test(await page.evaluate(() => location.hash)), 'selection not in URL');
  });

  await check(`${B}: deep link and legacy link open the municipality profile`, async () => {
    await open('#/gemeinden?sel=09185125', '#gmDetail h3');
    assert((await page.locator('#gmDetail h3').innerText()).includes('Burgheim'), 'wrong profile');
    await page.goto(`${base}/index.html#tag=sonntag&kreis=09185&gem=09185125`);
    await page.waitForFunction(() => location.hash.startsWith('#/gemeinden'), null, { timeout: 15000 });
    const h = await page.evaluate(() => location.hash);
    assert(h.includes('tag=sonntag') && h.includes('sel=09185125'), `legacy redirect wrong: ${h}`);
  });

  await check(`${B}: tables sort, search and export CSV`, async () => {
    await open('#/haltestellen', '#hsTable tbody tr');
    const th = page.locator('#hsTable th[data-sort]').first();
    await th.click();
    assert(await th.getAttribute('aria-sort'), 'aria-sort not set');
    await page.fill('#hsTable input[type=search]', 'Rathausplatz');
    await page.waitForFunction(() => document.querySelectorAll('#hsTable tbody tr[data-k]').length < 10);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#hsTable [data-csv]').click()]);
    assert(/\.csv$/.test(dl.suggestedFilename()), 'no CSV download');
    const txt = fs.readFileSync(await dl.path(), 'utf8');
    assert(txt.includes('Rathausplatz') && txt.split('\n').length >= 2, 'CSV content unexpected');
  });

  await check(`${B}: line detail shows the daily profile`, async () => {
    await open('#/linien', '#lnTable tbody tr[data-k]');
    await page.locator('#lnTable tbody tr[data-k]').first().click();
    await page.waitForSelector('#lnProfile.js-plotly-plot', { state: 'attached', timeout: 40000 });
  });

  await check(`${B}: page works without map tiles (OSM blocked)`, async () => {
    errors.length = 0;
    await open('#/abdeckung');
    await page.waitForSelector('#abMap .js-plotly-plot', { state: 'attached', timeout: 40000 });
    assert(errors.length === 0, `errors without tiles: ${errors.join(' | ')}`);
  });

  await ctx.close();

  // failure scenarios in fresh contexts
  await check(`${B}: missing municipal boundaries are reported in the legend`, async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await c.route('**/gemeinden.geojson', r => r.fulfill({ status: 404, body: '' }));
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/abdeckung`);
    await p.waitForSelector('#abMap .js-plotly-plot', { state: 'attached', timeout: 40000 });
    await p.waitForFunction(() => /Gemeindegrenzen|boundaries/.test(document.querySelector('.map-legend').innerText));
    await c.close();
  });

  await check(`${B}: missing test report keeps the Data Quality Center usable`, async () => {
    const c = await browser.newContext();
    await c.route('**/qa.json*', r => r.fulfill({ status: 404, body: '' }));
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/datenqualitaet`);
    await p.waitForSelector('#dqChecks tbody tr', { timeout: 20000 });
    assert(await p.locator('#dqTests').count() === 0, 'test table should be absent');
    await c.close();
  });

  await check(`${B}: missing data file shows an error state`, async () => {
    const c = await browser.newContext();
    await c.route(/oepnv(_simuliert)?\.json/, r => r.fulfill({ status: 404, body: '' }));
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/uebersicht`);
    await p.waitForSelector('.errbox', { timeout: 15000 });
    await c.close();
  });

  await check(`${B}: smartphone layout has no horizontal scrolling`, async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await c.newPage();
    for (const r of ['uebersicht', 'linien', 'gemeinden', 'datenqualitaet', 'roadmap']) {
      await p.goto(`${base}/index.html#/${r}`);
      await p.waitForSelector('.ph h1', { timeout: 15000 });
      await p.waitForTimeout(400);
      const w = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(w <= 1, `${r}: ${w}px overflow`);
    }
    await c.close();
  });

  await browser.close();
}

const srv = await serve();
const base = `http://127.0.0.1:${srv.address().port}`;
const report = [];
// Chromium (Playwright build) is required; the installed Microsoft Edge, Firefox and
// WebKit (Safari engine) are optional and reported when not available.
const RUNS = [['chromium', 'chromium', {}], ['edge', 'chromium', { channel: 'msedge' }], ['firefox', 'firefox', {}], ['webkit', 'webkit', {}]];
for (const [label, type, opts] of RUNS) {
  try { await suite(pw[type], base, label, opts); report.push(`${label}: tested`); }
  catch (e) {
    const missing = /Executable doesn't exist|is not found|browserType.launch|not installed|distribution/i.test(e.message);
    if (label === 'chromium' || !missing) { failures++; results.push(['FAIL', `${label}: ${e.message.split('\n')[0]}`, 0]); }
    report.push(`${label}: ${missing ? 'not available (browser not installed)' : 'error'}`);
  }
}
srv.close();
for (const [s, n, ms] of results) console.log(`${s}  ${n}  (${ms} ms)`);
console.log(`\n${results.filter(r => r[0] === 'PASS').length} passed, ${failures} failed`);
console.log(report.join('\n'));
process.exit(failures ? 1 : 0);
