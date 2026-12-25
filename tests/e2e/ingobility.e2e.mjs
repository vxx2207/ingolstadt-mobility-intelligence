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
    let f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');   // like GitHub Pages
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

const results = [];
let failures = 0;
async function check(name, fn) {
  if (process.env.E2E_ONLY && !new RegExp(process.env.E2E_ONLY).test(name)) return;   // focused runs
  const t0 = Date.now();
  try { await fn(); results.push(['PASS', name, Date.now() - t0]); }
  catch (e) { failures++; results.push(['FAIL', `${name}: ${e.message.split('\n')[0]}`, Date.now() - t0]); if (process.env.E2E_SHOTS && globalThis.__page) await globalThis.__page.screenshot({ path: path.join(process.env.E2E_SHOTS, `${results.length}.png`) }).catch(() => {}); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
// Playwright loads its own file (chrome://juggler/…) into every worker of a page in Firefox. When the page is left
// while the map library starts its workers, Firefox reports that file as aborted. Only this message is not an app error.
const driver = m => /NS_BINDING_ABORTED/.test(m.text()) && /file: "chrome:\/\/juggler\//.test(m.text());

// A goto that only changes the part after # returns before the app has handled it (seen in WebKit), and elements of the
// previous view still match. So wait until the router has replaced that view and the page has the language of the
// address. The wait never decides a check: if it runs out, the check itself looks at the page as it is.
function settled(p) {
  const goto = p.goto.bind(p);
  p.goto = async (url, o) => {
    const from = p.url();
    if (url === from || !url.includes('#') || url.split('#')[0] !== from.split('#')[0]) return goto(url, o);
    await p.evaluate(() => document.querySelectorAll('.view-host').forEach(h => { h.dataset.before = '1'; }));
    const r = await goto(url, o);
    const lang = (/[?&]lang=(de|en)\b/.exec(url) || [])[1] || '';
    await p.waitForFunction(l => !document.querySelector('.view-host[data-before]') && (!l || document.documentElement.lang === l), lang, { timeout: 5000 }).catch(() => {});
    return r;
  };
  return p;
}

async function suite(browserType, base, label = browserType.name(), opts = {}) {
  const browser = await browserType.launch(opts);
  const CR = browserType.name() === 'chromium', FF = browserType.name() === 'firefox', WK = browserType.name() === 'webkit';
  // German is the default whatever the machine's language; a context that sets its own locale keeps it.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o = {}) => {
    const c = await newContext({ locale: 'de-DE', ...o });
    const newPage = c.newPage.bind(c);
    c.newPage = async () => settled(await newPage());
    return c;
  };
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await ctx.route('**/tile.openstreetmap.org/**', r => r.abort());   // map service unavailable
  const page = await ctx.newPage();
  globalThis.__page = page;
  const errors = [];
  // Plotly rethrows tile-load failures as "Mapbox error." when the tile server is blocked (expected here)
  const styleErrors = [];
  page.on('pageerror', e => { if (/Style is not done loading/.test(e.message)) styleErrors.push(e.message); if (!/Mapbox error/i.test(e.message)) errors.push(e.message); });
  // blocked map tiles surface as "Failed to fetch" from the map library: expected in this test setup
  // Firefox reports the same tile as a blocked request plus a bare "Error", WebKit as "Error: Load failed" (both from the map library)
  const tileText = m => (FF && (/^\[JavaScript Error: "Cross-Origin Request Blocked: .* at https:\/\/tile\.openstreetmap\.org\//.test(m.text()) || (m.text() === 'Error' && /\/plotly-[\d.]+\.min\.js/.test(m.location().url))))
    || (WK && m.text() === 'Error: Load failed' && /\/plotly-[\d.]+\.min\.js/.test(m.location().url));
  page.on('console', m => { if (m.type() === 'error' && !/WebGL|GL Driver|Failed to load resource|Failed to fetch|Mapbox error/i.test(m.text()) && !tileText(m) && !driver(m)) errors.push(m.text()); });
  const B = label;
  const open = async (hash, wait = '.ph h1, .exh h1') => { await page.goto(`${base}/index.html${hash}`); await page.waitForSelector(wait, { timeout: 20000 }); };

  await check(`${B}: executive dashboard renders KPIs, map and charts`, async () => {
    await open('#/uebersicht');
    // 4.0 simpler overview: three key figures and four signposts at the top, the stop deficit and all further
    // blocks under "Mehr Details" (closed until opened; ?mehr=1 keeps it open)
    assert(await page.locator('.kpis.hero4 .kpi').count() === 3, 'expected 3 key figures at the top');
    assert(await page.locator('.ex5-go a').count() === 4, 'expected 4 signposts');
    assert(await page.locator('#exMore:not([open]) .kpi').count() === 1, 'stop deficit card not in the closed "Mehr Details"');
    await page.waitForSelector('#exMap .js-plotly-plot', { state: 'attached', timeout: 40000 });
    await page.locator('#exMore > summary').click();
    await page.waitForFunction(() => /[?&]mehr=1/.test(location.hash));
    await page.locator('#exService').scrollIntoViewIfNeeded();   // charts below the fold render when they become visible
    await page.waitForSelector('#exService.js-plotly-plot', { state: 'attached', timeout: 40000 });
    await page.waitForSelector('#exMap .map-legend .h', { timeout: 20000 });   // legend also without map tiles
    assert(await page.locator('.ins-item').count() >= 4, 'insights missing');
  });

  await check(`${B}: main navigation lists only implemented modules`, async () => {
    const tags = await page.locator('.sb-tag').count();
    assert(tags === 0, `found ${tags} "planned" tags in the sidebar`);
    for (const id of ['stammdaten', 'einnahmen']) assert(await page.locator(`.sb-link[data-id="${id}"]`).count() === 0, `${id} in sidebar`);
    assert(await page.locator('.sb-link[data-id="echtzeit"]').count() === 1, 'realtime monitoring (live since 2.3) missing in sidebar');
    assert(await page.locator('.sb-link[data-id="fahrplanaenderungen"]').count() === 1, 'timetable changes (live since 2.6) missing in sidebar');
    assert(await page.locator('.sb-link[data-id="erreichbarkeit"]').count() === 1, 'accessibility (live since 2.7) missing in sidebar');
    assert(await page.locator('.sb-link[data-id="szenario"]').count() === 1, 'scenario simulator (live since 2.2) missing in sidebar');
    assert(await page.locator('.sb-link[data-id="roadmap"]').count() === 1, 'roadmap link missing');
  });

  await check(`${B}: every sidebar module opens without errors`, async () => {
    const ids = await page.locator('.sb-link').evaluateAll(as => as.map(a => a.dataset.id));
    for (const id of ids) {
      const link = page.locator(`.sb-link[data-id="${id}"]`);
      // 4.0: the project pages sit in a disclosure below the subject modules; open it the way a user does
      if (!(await link.isVisible())) {
        await page.locator('#sbProj').click();
        assert(await page.locator('#sbProj').getAttribute('aria-expanded') === 'true', 'project group did not open');
      }
      await link.click();
      await page.waitForFunction(i => location.hash.startsWith(`#/${i}`) && document.querySelector(`.sb-link[data-id="${i}"][aria-current="page"]`)
        && document.title.length && document.querySelector('.ph h1, .exh h1, .nk h1'), id, { timeout: 15000 });
    }
    assert(errors.length === 0, `console errors: ${errors.join(' | ')}`);
  });

  await check(`${B}: planned module deep link shows the roadmap page`, async () => {
    await open('#/einnahmen', '.road-status');           // waits for the target page, not for the heading of the previous one
    assert(await page.locator('.road-status').count() === 1, 'status banner missing');
    assert(await page.locator('.sb-link[data-id="roadmap"][aria-current="page"]').count() === 1, 'roadmap not active');
    assert(await page.locator('.kpis').count() === 0, 'planned page must not show KPIs');
  });

  // ---------------------------------------------------------------- 2.2 scenario simulator
  // the simulator loads a 2 MB data package and starts a web worker: allow time on slow or busy machines
  const simOpen = async () => {
    await page.goto(`${base}/index.html#/szenario`);
    await page.waitForSelector('#simKpis .kpi .kpi-value', { timeout: 60000 });
    await page.evaluate(() => { localStorage.removeItem('ingobility-sim-draft'); localStorage.removeItem('ingobility-sim-saved'); });
    await page.reload(); await page.waitForSelector('#simKpis .kpi .kpi-value', { timeout: 60000 });
  };
  const kpiText = () => page.locator('#simKpis').innerText();

  await check(`${B}: simulator loads and an empty scenario reproduces the baseline`, async () => {
    await simOpen();
    assert(await page.locator('.sb-link[data-id="szenario"][aria-current="page"]').count() === 1, 'simulator not active in sidebar');
    assert((await page.locator('.sim-banner-status').innerText()).includes('SIMULATION'), 'simulation banner missing');
    const k = await kpiText();
    assert(/92,1 %\s*→\s*92,1 %/.test(k), `weekday coverage not 92.1 %: ${k.slice(0, 120)}`);
    assert(/86,6 %\s*→\s*86,6 %/.test(k), 'weekday service level not 86.6 %');
    assert(!/\d\s*€/.test(k), 'an amount in EUR is shown without any cost input');
    await page.waitForSelector('#simMapA .js-plotly-plot', { state: 'attached', timeout: 40000 });
    await page.waitForSelector('#simMapB .js-plotly-plot', { state: 'attached', timeout: 40000 });   // also without map tiles
  });

  await check(`${B}: simulator case study 1 (Sunday, Neuburg-Schrobenhausen) computes real effects`, async () => {
    await simOpen();
    await page.selectOption('#simCase', 'nd_sonntag');
    await page.waitForFunction(() => /35,4 %/.test(document.getElementById('simKpis').innerText), null, { timeout: 20000 });
    const k = await kpiText();
    assert(/19,7 %\s*→\s*35,4 %/.test(k), 'Sunday coverage 19.7 → 35.4 % expected');
    assert(/15\.275/.test(k), 'newly covered residents 15,275 expected');
    assert(/≥ [\d.]+ km/.test(k), 'kilometres must be marked as a lower bound');
    assert(/Bezugsraum/.test(await page.locator('#simNotes').innerText()), 'reference area of costs vs. effects not explained');
    assert(/83,2 %\s*→\s*83,2 %/.test(k), 'a Sunday measure must not change the weekday service level');
    assert(await page.locator('#simTabs [data-tab="case"][aria-selected="true"]').count() === 1, 'case study tab not opened');
    for (const h of ['Ausgangslage', 'Fragestellung', 'Annahmen', 'Modellierte Auswirkungen', 'Methodische Einschränkungen']) assert((await page.locator('#simTab').innerText()).toUpperCase().includes(h.toUpperCase()), `section ${h} missing`);    await page.waitForTimeout(1500);   // both maps re-render after the case study is loaded
    assert(styleErrors.length === 0, `map re-render raced the style load: ${styleErrors.length}x "Style is not done loading"`);
  });

  await check(`${B}: simulator costs stay empty until a rate is entered, then are calculated`, async () => {
    await page.locator('.sim-cost summary').click();
    assert(/Kostensatz fehlt/.test(await kpiText()), 'missing cost rate not flagged');
    await page.locator('[data-c="eurPerKm"]').fill('4');
    await page.locator('[data-c="eurPerKm"]').dispatchEvent('change');
    await page.waitForFunction(() => /\d\s*€/.test(document.getElementById('simKpis').innerText), null, { timeout: 15000 });
    await page.locator('#simTabs [data-tab="costs"]').click();
    assert(/Kilometerbasiert/.test(await page.locator('#simTab').innerText()), 'cost model table missing');
  });

  await check(`${B}: simulator counts an identical (duplicated) measure only once`, async () => {
    await simOpen();
    await page.selectOption('#simCase', 'gem_takt');
    await page.waitForFunction(() => /61,2 %/.test(document.getElementById('simKpis').innerText), null, { timeout: 20000 });
    const trips = async () => (await page.locator('#simKpis .kpi').nth(5).locator('.kpi-value').innerText()).trim();
    const before = await trips();
    await page.locator('.sim-m [data-act="dup"]').first().click();
    await page.waitForFunction(() => /identisch/.test(document.getElementById('simNotes').innerText), null, { timeout: 15000 });
    assert(await trips() === before, `vehicle trips changed by an identical copy: ${before} -> ${await trips()}`);
    assert(/Vereinfachte Projektregel/.test(await page.locator('#simTab').innerText()), 'case 2 must state the simplified rule in the case study');
  });

  await check(`${B}: simulator marks costs of a served hypothetical stop as incomplete`, async () => {
    await simOpen();
    await page.locator('.sim-cost summary').click();
    await page.locator('[data-c="eurPerKm"]').fill('4'); await page.locator('[data-c="eurPerKm"]').dispatchEvent('change');
    await page.locator('[data-add="stop"]').click();
    await page.locator('#simEditor [data-f="lat"]').fill('48.70'); await page.locator('#simEditor [data-f="lat"]').dispatchEvent('change');
    await page.locator('#simEditor [data-f="lon"]').fill('11.18'); await page.locator('#simEditor [data-f="lon"]').dispatchEvent('change');
    await page.waitForFunction(() => /unbekannt|unvollständig/.test(document.getElementById('simKpis').innerText), null, { timeout: 15000 });
    assert(!/\b0 €/.test(await kpiText()), 'a served stop must never be shown as 0 EUR');
  });

  await check(`${B}: simulator rejects invalid imports and never maps a stale scenario to another line`, async () => {
    await simOpen();
    await page.locator('#simTabs [data-tab="compare"]').click();
    const dir = fs.mkdtempSync(path.join(process.env.TEMP || process.env.TMPDIR || '.', 'ingo-'));
    const bad = path.join(dir, 'bad.json');
    fs.writeFileSync(bad, JSON.stringify({ format: 'ingobility-scenarios', scenarios: [{ name: 'x', sc: { day: 'montag', minDep: 1, radii: 'nvp', measures: [], cost: { model: 'km', days: {} } } }] }));
    await page.locator('#simImport').setInputFiles(bad);
    await page.waitForFunction(() => /kein gültiger/.test(document.getElementById('simToast').innerText), null, { timeout: 10000 });
    const stale = path.join(dir, 'stale.json');
    fs.writeFileSync(stale, JSON.stringify({ format: 'ingobility-scenarios', scenarios: [{ name: 'Alt', data_hash: 'old', sc: { name: 'Alt', day: 'werktag', minDep: 1, radii: 'nvp', kreis: '', gem: '',
      measures: [{ type: 'freq', active: true, day: 'werktag', pattern: 5, patternKey: 'does-not-exist', from: 21600, to: 72000, mode: 'trips', trips: 4 }],
      cost: { model: 'km', eurPerKm: '', eurPerHour: '', deadheadPct: '', extraAnnual: '', infraOnce: '', infraAnnual: '', budget: '', days: { werktag: 253, samstag: 50, sonntag: 62 } } } }] }));
    await page.locator('#simImport').setInputFiles(stale);
    await page.waitForSelector('[data-load]', { timeout: 10000 });
    await page.locator('[data-load]').first().click();
    await page.waitForFunction(() => /nicht mehr gibt/.test(document.getElementById('simNotes').innerText), null, { timeout: 15000 });
    assert(/92,1 %\s*→\s*92,1 %/.test(await kpiText()), 'a measure with an unknown variant must not be applied');
  });

  await check(`${B}: simulator validates input and rejects a reversed time window`, async () => {
    await simOpen();
    await page.locator('[data-add="freq"]').click();
    await page.locator('#simEditor [data-f="from"]').fill('20:00');
    await page.locator('#simEditor [data-f="to"]').fill('06:00');
    await page.locator('#simEditor [data-f="to"]').dispatchEvent('change');
    await page.waitForFunction(() => /Zeitfenster/.test(document.getElementById('simToast').innerText), null, { timeout: 8000 });
  });

  await check(`${B}: simulator places a hypothetical stop by map click; without service no new coverage`, async () => {
    await simOpen();
    await page.locator('[data-add="stop"]').click();
    for (const d of ['werktag', 'samstag', 'sonntag']) { await page.locator(`#simEditor [data-f="dep.${d}"]`).fill('0'); await page.locator(`#simEditor [data-f="dep.${d}"]`).dispatchEvent('change'); }
    const box = await page.locator('#simMapB .js-plotly-plot').boundingBox();
    await page.locator('#simMapB').scrollIntoViewIfNeeded();
    const b2 = await page.locator('#simMapB .js-plotly-plot').boundingBox();
    await page.mouse.click(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await page.waitForFunction(() => document.querySelector('#simEditor [data-f="lat"]')?.value !== '', null, { timeout: 10000 });
    assert(box, 'map missing');
    await page.waitForFunction(() => /Standortpotenzial|nur ein Standortpotenzial/.test(document.getElementById('simNotes').innerText + document.getElementById('simTab').innerText), null, { timeout: 15000 });
    const k = await kpiText();
    assert(/92,1 %\s*→\s*92,1 %/.test(k), 'a stop without service must not increase coverage');
    // now assume service: coverage may rise, residents are never counted twice
    await page.locator('#simEditor [data-f="dep.werktag"]').fill('30');
    await page.locator('#simEditor [data-f="dep.werktag"]').dispatchEvent('change');
    await page.waitForTimeout(1200);
    assert(await page.locator('#simTab').innerText().then(t => /Im Einzugsbereich/.test(t)), 'location potential table missing');
  });

  await check(`${B}: simulator saves, compares, exports and re-imports scenarios`, async () => {
    await simOpen();
    for (const id of ['nd_sonntag', 'gem_takt']) {
      await page.selectOption('#simCase', id);
      await page.waitForTimeout(1500);
      await page.locator('#simSave').click();
    }
    await page.locator('#simTabs [data-tab="compare"]').click();
    assert(await page.locator('[data-pick]').count() === 2, 'two saved scenarios expected');
    await page.locator('[data-pick]').nth(0).check(); await page.locator('[data-pick]').nth(1).check();
    await page.waitForSelector('#simCmpOut table', { timeout: 20000 });
    assert(/unterschiedliche Verkehrstage/.test(await page.locator('#simCmpOut').innerText()), 'incompatible-day warning missing');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#simExport').click()]);
    const file = await dl.path();
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    assert(data.format === 'ingobility-scenarios' && data.scenarios.length === 2 && data.scenarios[0].data_hash, 'export lacks version info');
    await page.locator('#simImport').setInputFiles(file);
    await page.waitForFunction(() => document.querySelectorAll('[data-pick]').length === 4, null, { timeout: 10000 });
  });

  await check(`${B}: simulator sensitivity and budget heuristic run`, async () => {
    await page.locator('#simTabs [data-tab="sensitivity"]').click();
    await page.locator('#simSensRun').click();
    await page.waitForSelector('#simSensOut .js-plotly-plot', { state: 'attached', timeout: 30000 });
    assert(/kein Konfidenzintervall/.test(await page.locator('#simTab').innerText()), 'sensitivity disclaimer missing');
    // budget: two measures with a cost rate; the greedy heuristic must stay within the budget
    await page.locator('.sim-cost summary').click();
    await page.locator('[data-c="eurPerKm"]').fill('4'); await page.locator('[data-c="eurPerKm"]').dispatchEvent('change');
    await page.locator('[data-add="weekend"]').click();
    await page.waitForTimeout(800);
    await page.locator('#simTabs [data-tab="budget"]').click();
    assert(/Heuristik/.test(await page.locator('#simTab').innerText()), 'heuristic disclaimer missing');
    await page.locator('#simBud').fill('200000');
    await page.selectOption('#simBudObj', 'adequate');
    await page.locator('#simBudRun').click();
    await page.waitForSelector('#simBudOut table', { timeout: 30000 });
    const spent = await page.locator('#simBudOut .mini .v').first().innerText();
    const eurNum = v => Number(v.replace(/[^\d,]/g, '').replace(',', '.'));
    assert(eurNum(spent) <= 200000, `budget exceeded: ${spent}`);
  });

  await check(`${B}: simulator switches to English`, async () => {
    await simOpen();
    await page.locator('#fLang button[data-v="en"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'en' && /Coverage/.test(document.getElementById('simKpis')?.innerText || ''), null, { timeout: 20000 });
    assert((await page.locator('.sim-banner-status').innerText()).includes('Modelled effects'), 'banner not English');
    await page.locator('#fLang button[data-v="de"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'de');
  });

  await check(`${B}: language switch to English persists`, async () => {
    await open('#/uebersicht');
    await page.locator('#fLang button[data-v="en"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    // 4.0: no hero banner; the first key figure and the context line of the page header must be English
    await page.waitForFunction(() => /Coverage rate \(Mon–Fri\)/.test(document.querySelector('.kpis.hero4 .kpi .lbl')?.innerText || '') && /municipalities/.test(document.querySelector('#content .ph p')?.innerText || ''), null, { timeout: 15000 })
      .catch(() => { throw new Error('dashboard not English'); });
    assert(/Executive dashboard/i.test(await page.title()), 'title not English');
    await page.reload(); await page.waitForSelector('#content .ph h1');
    assert(await page.evaluate(() => document.documentElement.lang) === 'en', 'language not persisted');
    await page.locator('#fLang button[data-v="de"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'de');
  });

  await check(`${B}: district filter scopes KPIs and shows the VGI total`, async () => {
    await open('#/uebersicht');
    await page.selectOption('#fKreis', '09185');
    await page.waitForFunction(() => location.hash.includes('kreis=09185'));
    await page.waitForFunction(() => /Neuburg-Schrobenhausen:/.test(document.getElementById('pageAnswer')?.textContent || ''));   // the answer names the district
    const glob = await page.locator('.kpi-foot .glob').first().innerText();
    assert(/VGI/.test(glob), 'VGI total missing in filtered KPI card');
  });

  await check(`${B}: weekend selection marks the coverage rate as a weekday value`, async () => {
    await open('#/uebersicht?tag=sonntag');
    const card = page.locator('.kpis.hero4 .kpi').nth(0);   // 4.0: coverage rate (Mo–Fr) leads the row
    assert(/Versorgungsquote \(Mo–Fr\)|Coverage rate \(Mon–Fri\)/.test(await card.locator('.lbl').innerText()), 'first card is not the weekday coverage rate');
    assert(await card.locator('.kpi-note').count() === 1, 'weekday note missing on Sunday');
    assert(await card.locator('.kpi-ref').count() === 1, 'weekday reference badge missing');
    assert(/86,6/.test(await card.locator('.kpi-value').innerText()), 'weekday coverage rate changed on Sunday');
    const day = page.locator('.kpis.hero4 .kpi').nth(1);    // catchment on the selected day
    assert(await day.locator('.mrow.sel').count() === 1, 'selected day row not highlighted');
    assert(/59,4/.test(await day.locator('.kpi-value').innerText()), 'Sunday catchment not shown for the selected day');
  });

  await check(`${B}: ranking row selects the municipality on the map`, async () => {
    await open('#/uebersicht');
    await page.locator('#exMore > summary').click();   // the ranking sits under "Mehr Details"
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

  // A failed tile rejects the render promise of the map library. The map must stay: only the background is missing.
  for (const [what, blocked] of [['every tile fails', () => true], ['a single tile fails', n => n === 1]]) {
    await check(`${B}: map data stays visible when ${what}`, async () => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      try {
        let n = 0;
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
        await c.route('**/tile.openstreetmap.org/**', t => (blocked(++n) ? t.abort() : t.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png })));
        const p = await c.newPage();
        const failed = p.waitForEvent('pageerror', { predicate: e => /Mapbox error/i.test(e.message), timeout: 30000 });   // proves that the failure reached the page
        await p.goto(`${base}/index.html#/abdeckung`);
        await failed;
        await p.waitForTimeout(1500);
        const m = await p.evaluate(() => {
          const el = document.querySelector('#abMap .js-plotly-plot'), map = el?._fullLayout?.mapbox?._subplot?.map;
          return { canvas: document.querySelectorAll('#abMap canvas').length, alert: document.querySelectorAll('#abMap [role=alert]').length,
            traces: map ? map.getStyle().layers.filter(l => l.id.startsWith('plotly-trace')).length : 0 };
        });
        assert(m.canvas > 0 && m.traces > 0 && m.alert === 0, `map replaced by an error message: ${JSON.stringify(m)}`);
      } finally { await c.close(); }
    });
  }

  await ctx.close();

  // failure scenarios in fresh contexts
  // 4.0.1: the legend shows the colours the areas really have, in both modes
  for (const scheme of ['light', 'dark']) await check(`${B}: coverage classes have the same colours in legend, list and map (${scheme})`, async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    try {
      await p.goto(`${base}/index.html#/abdeckung`);
      await p.waitForSelector('#abMap .map-legend .cls', { state: 'attached', timeout: 40000 });
      const r = await p.evaluate(() => {
        const rgb = v => { const e = document.createElement('i'); e.style.color = v; document.body.append(e); const x = getComputedStyle(e).color; e.remove(); return x; };
        const gem = document.querySelector('#abMap .js-plotly-plot').data.find(x => x.name === 'gem');
        const map = [...new Set(gem.colorscale.map(x => rgb(x[1])))].reverse();
        const legend = [...document.querySelectorAll('#abMap .map-legend .cls i')].map(e => getComputedStyle(e).backgroundColor);
        const list = [...new Set([...document.querySelectorAll('#abList .ab4-q i')].map(e => getComputedStyle(e).backgroundColor))];
        return { theme: document.documentElement.dataset.theme, map, legend, list };
      });
      assert(r.theme === scheme, `theme ${r.theme}`);
      assert(r.legend.length === 5 && JSON.stringify(r.legend) === JSON.stringify(r.map), `legend ${r.legend} / map ${r.map}`);
      assert(r.list.length > 1 && r.list.every(x => r.map.includes(x)), `list ${r.list} / map ${r.map}`);
    } finally { await c.close(); }
  });

  // 4.0.1: zoom buttons and the source link of every map are free, whether the layer list is open or closed
  for (const [w, h] of [[390, 844], [1440, 900]]) await check(`${B}: zoom buttons and source link are not covered on any map (${w} px)`, async () => {
    const c = await browser.newContext({ viewport: { width: w, height: h } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage(), bad = [];
    try {
      for (const [view, host] of [['uebersicht', '#exMap'], ['abdeckung', '#abMap'], ['luecken', '#luMap'], ['gemeinden', '#gmMap'], ['haltestellen', '#hsMap']]) {
        await p.goto(`${base}/index.html#/${view}`);
        await p.waitForSelector(`${host} .map-layers`, { state: 'attached', timeout: 20000 });
        await p.evaluate(s => { const e = document.querySelector(s); if (e.hidden) document.querySelector('[data-seg="abView"] button, #abView button')?.click(); e.scrollIntoView({ block: 'center' }); }, host);
        await p.waitForFunction(s => document.querySelectorAll(`${s} .modebar-btn`).length > 0, host, { timeout: 40000 });
        for (const open of [false, true]) {
          const now = await p.evaluate(s => !document.querySelector(`${s} .map-layers`).classList.contains('closed'), host);
          if (now !== open) await p.locator(`${host} .map-layers .h`).click();
          const r = await p.evaluate(s => {
            const free = e => { e.scrollIntoView({ block: 'center' }); const b = e.getClientRects()[0], x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!x && (e === x || e.contains(x)); };
            const bar = [...document.querySelectorAll(`${s} .modebar-btn`)], link = document.querySelector(`${s} .map-attr a`);
            return { n: bar.length, covered: bar.filter(e => !free(e)).map(e => e.dataset.title), link: free(link) };
          }, host);
          if (!r.n || r.covered.length || !r.link) bad.push(`${view} ${open ? 'open' : 'closed'}: ${JSON.stringify(r)}`);
        }
      }
      assert(!bad.length, bad.join(' | '));
    } finally { await c.close(); }
  });

  // 4.0.1: on a phone the overview answers first; the map library loads only when the map comes near
  await check(`${B}: overview on a phone shows answer and key figures before the map library loads`, async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage(); let lib = 0; p.on('request', r => { if (/plotly/.test(r.url())) lib++; });
    try {
      await p.goto(`${base}/index.html#/uebersicht`);
      await p.waitForSelector('.kpis.hero4 .kpi', { timeout: 20000 }); await p.waitForTimeout(1500);
      assert(lib === 0, 'map library loaded although the map is far below the visible area');
      await p.locator('#exMap').scrollIntoViewIfNeeded();
      await p.waitForSelector('#exMap .map-legend .lg-t', { timeout: 40000 });
      assert(lib === 1, `map library requested ${lib} times`);
    } finally { await c.close(); }
  });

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
    await p.goto(`${base}/index.html#/datenqualitaet?tab=tests`);
    await p.waitForSelector('#dqChecks tbody tr', { timeout: 20000 });
    assert(await p.locator('#dqTests').count() === 0, 'test table should be absent');
    await c.close();
  });

  await check(`${B}: missing quality run shows an empty state, not invented results`, async () => {
    const c = await browser.newContext();
    await c.route('**/dq/*.json*', r => r.fulfill({ status: 404, body: '' }));
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/datenqualitaet`);
    await p.waitForSelector('#dqTab .empty', { timeout: 20000 });
    assert(/ingomob.cli dq/.test(await p.locator('#dqTab').innerText()), 'hint to run the quality engine missing');
    await c.close();
  });

  // ---------------------------------------------------------------- 2.4 Data Quality Center
  const dctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await dctx.route('**/tile.openstreetmap.org/**', r => r.abort());
  const dp = await dctx.newPage();
  await check(`${B}: data quality overview separates errors, anomalies, hints and deficits`, async () => {
    await dp.goto(`${base}/index.html#/datenqualitaet`); await dp.waitForSelector('.dq-kpis .kpi', { timeout: 20000 });
    assert(await dp.locator('.dq-kpis .kpi').count() === 8, 'expected 8 KPI cards');
    const txt = await dp.locator('#dqTab').innerText();
    for (const w of ['Versorgungsdefizite', 'Nicht ausführbare Prüfungen', 'Bewusst kein Gesamtwert']) assert(txt.includes(w), `missing: ${w}`);
    const m = txt.match(/Echtzeit\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/);
    assert(m && +m[1] + +m[2] + +m[3] + +m[4] === 7 && +m[3] >= 1, 'realtime row: 7 rules, R07 not executable on demand');
  });

  await check(`${B}: data quality explorer filters, explains and stores a local action`, async () => {
    await dp.locator('tr[data-rule="DQ-F07"]').click();
    await dp.waitForSelector('#dqTable tbody tr', { timeout: 15000 });
    assert(/DQ-F07/.test(await dp.locator('[data-flt="rule"]').inputValue()), 'rule filter not applied');
    await dp.locator('#dqTable tbody tr').first().click();
    await dp.waitForSelector('#dqDetail .dq-d', { timeout: 5000 });
    assert(/Empfehlung/.test(await dp.locator('#dqDetail').innerText()), 'recommendation missing');
    await dp.selectOption('#dqDetail [data-a="status"]', 'review');
    await dp.locator('#dqDetail [data-a="note"]').fill('Koordinaten prüfen');
    await dp.locator('#dqDetail [data-save]').click();
    await dp.locator('#dqTabs [data-tab="actions"]').click();
    await dp.waitForSelector('#dqActs tbody tr', { timeout: 5000 });
    assert(/in Prüfung/.test(await dp.locator('#dqActs').innerText()), 'action not listed');
    const [dl] = await Promise.all([dp.waitForEvent('download'), dp.locator('#dqExp').click()]);
    const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf-8'));
    assert(data.format === 'ingobility-dq-actions' && Object.keys(data.actions).length === 1, 'action export invalid');
  });

  await check(`${B}: data quality map shows located findings only, also without map tiles`, async () => {
    await dp.locator('#dqTabs [data-tab="map"]').click();
    await dp.waitForSelector('#dqMap.js-plotly-plot', { state: 'attached', timeout: 30000 });
    const n = await dp.evaluate(() => document.getElementById('dqMap').data.reduce((a, d) => a + d.lat.length, 0));
    assert(n > 0, 'no findings on the map');
    assert(/keine Ersatzkoordinaten/.test(await dp.locator('#dqTab').innerText()), 'non-geographic findings not explained');
  });

  await check(`${B}: data quality catalogue, development and tests tabs`, async () => {
    await dp.locator('#dqTabs [data-tab="catalog"]').click();
    await dp.waitForSelector('#dqCat tbody tr', { timeout: 5000 });
    assert(/44 von 44/.test(await dp.locator('#dqCat').innerText()), 'catalogue incomplete');
    await dp.locator('#dqTabs [data-tab="trend"]').click();
    assert(await dp.locator('#dqTab').innerText().then(x => /Prüflauf-Protokoll/.test(x)), 'run log missing');
    await dp.locator('#dqTabs [data-tab="tests"]').click();
    await dp.waitForSelector('#dqChecks tbody tr', { timeout: 10000 });
  });
  await dctx.close();

  // ---------------------------------------------------------------- 2.3 realtime monitoring
  const rctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await rctx.route('**/tile.openstreetmap.org/**', r => r.abort());
  const rp = await rctx.newPage();
  const rerr = [];
  rp.on('pageerror', e => { if (!/Mapbox error/i.test(e.message)) rerr.push(e.message); });
  await check(`${B}: realtime overview separates predictions, status messages and schedule`, async () => {
    await rp.goto(`${base}/index.html#/echtzeit`); await rp.waitForSelector('#rtTab .kpi', { timeout: 20000 });
    assert(await rp.locator('#rtTab .kpi').count() === 6, 'expected 6 KPI cards');
    const txt = await rp.locator('#rtTab').innerText();
    for (const w of ['keine bestätigten Ist-Zeiten', 'nicht, dass eine Fahrt ausgefallen ist', 'rt-collect']) assert(txt.includes(w), `missing: ${w}`);
    assert(!/\blive\b/i.test(await rp.locator('.ph, .rt-bar').allInnerTexts().then(x => x.join(' '))), 'no live claim allowed');
    // a past snapshot is marked as historical; the feed age at retrieval is labelled as such
    const rt0 = await rp.evaluate(() => fetch('rt/rt.json').then(r => r.json()));
    const last = rt0.sources.find(s => (s.polls || {}).total).last_ok;
    if (Date.now() - new Date(last.feed_at).getTime() > 3.6e6) assert(await rp.locator('.rt-stale').count() === 1, 'historical snapshot banner missing');
    assert(/beim Abruf/.test(txt), 'feed age must be labelled as age at retrieval');
  });
  await check(`${B}: realtime tabs render delays, cancellations, sources, history, map and rules`, async () => {
    const rt = await rp.evaluate(() => fetch('rt/rt.json').then(r => r.json()));
    const src = rt.sources.find(s => (s.polls || {}).total);
    await rp.locator('#rtTabs [data-tab="delays"]').click();
    await rp.waitForSelector('#rtLines tbody tr', { timeout: 15000 });
    await rp.locator('#rtTabs [data-tab="cancel"]').click();
    assert(/Fahrten ohne Echtzeitmeldung sind nicht als ausgefallen/.test(await rp.locator('#rtTab').innerText()), 'cancellation caveat missing');
    await rp.locator('#rtTabs [data-tab="sources"]').click();
    assert(await rp.locator('.rt-cmp thead th').count() >= 2, 'source comparison table missing');
    await rp.locator('#rtTabs [data-tab="history"]').click();
    const days = src.days.length;
    if (days < 2) assert(await rp.locator('#rtTab .empty').count() === 2, 'history and patterns need empty states');
    else await rp.waitForSelector('#rtHist.js-plotly-plot', { state: 'attached', timeout: 20000 });
    await rp.locator('#rtTabs [data-tab="map"]').click();
    await rp.waitForSelector('#rtMap.js-plotly-plot', { state: 'attached', timeout: 30000 });       // also without map tiles
    await rp.locator('#rtTabs [data-tab="quality"]').click();
    const rows = await rp.locator('#rtTab tbody tr').count();
    assert(rows === 7, `expected 7 realtime rules, got ${rows}`);
    assert(rerr.length === 0, `page errors: ${rerr.join(' | ')}`);
  });
  await check(`${B}: realtime page switches to English`, async () => {
    await rp.goto(`${base}/index.html#/echtzeit?lang=en`);
    // a hash-only navigation re-renders asynchronously: wait for the English labels instead of reading at once
    await rp.waitForFunction(() => /Delay predictions/.test(document.querySelector('#rtTabs')?.innerText || ''), null, { timeout: 20000 })
      .catch(() => { throw new Error('English tab labels missing'); });
  });
  await rctx.close();

  await check(`${B}: missing realtime export shows an empty state with the collection commands`, async () => {
    const c = await browser.newContext();
    await c.route('**/rt/rt.json*', r => r.fulfill({ status: 404, body: '' }));
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/echtzeit`);
    await p.waitForSelector('#rtTab .empty', { timeout: 20000 });
    assert(/rt-collect/.test(await p.locator('#rtTab').innerText()), 'collection hint missing');
    await c.close();
  });

  // ---------------------------------------------------------------- 2.6 timetable change intelligence
  const tctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await tctx.route('**/tile.openstreetmap.org/**', r => r.abort());
  const tp = await tctx.newPage();
  const terr = [];
  tp.on('pageerror', e => { if (!/Mapbox error/i.test(e.message)) terr.push(e.message); });
  await check(`${B}: timetable changes overview separates planned changes, delivery changes and review cases`, async () => {
    await tp.goto(`${base}/index.html#/fahrplanaenderungen`); await tp.waitForSelector('#ttTab .kpi', { timeout: 20000 });
    assert(await tp.locator('#ttTab .kpi').count() === 6, 'expected 6 KPI cards');
    const txt = await tp.locator('#ttTab').innerText();
    for (const w of ['Geplante Änderung (Soll)', 'Änderung der Lieferung', 'Prüfen: mögliche Lieferlücke', 'Nicht belegt', 'Linien 22 und 60']) assert(txt.includes(w), `missing: ${w}`);
    // the weekday pair carries a delivery-gap warning and is not presented as a cut
    assert(/werden nicht als Angebotskürzung gewertet/.test(txt), 'weekday review warning missing');
    await tp.waitForSelector('#ttDays.js-plotly-plot', { state: 'attached', timeout: 20000 });
  });
  await check(`${B}: timetable changes tabs, revision comparison, map without tiles and rules`, async () => {
    for (const tab of ['lines', 'headways', 'areas', 'deliveries']) {
      await tp.locator(`#ttTabs [data-tab="${tab}"]`).click();
      await tp.waitForFunction(x => document.querySelector('#ttTab') && document.querySelector('#ttTab').innerText.length > 50, tab, { timeout: 10000 });
    }
    // downloaded tables keep comparison type and quality state (weekday pair with a delivery-gap warning)
    await tp.locator('#ttTabs [data-tab="areas"]').click();
    await tp.waitForSelector('#ttGem tbody tr', { timeout: 10000 });
    for (const id of ['#ttGem', '#ttDist']) {
      const [dl] = await Promise.all([tp.waitForEvent('download'), tp.locator(`${id} [data-csv]`).click()]);
      const csv = fs.readFileSync(await dl.path(), 'utf-8');
      for (const w of ['Vergleichsart', 'Qualität des Tagespaars', 'review_possible_data_gap', 'Prüfen: mögliche Lieferlücke', 'nicht betrieblich bestätigt'])
        assert(csv.includes(w), `${id} CSV misses ${w}`);
    }
    await tp.locator('#ttTabs [data-tab="lines"]').click();
    await tp.waitForSelector('#ttLines tbody tr', { timeout: 10000 });
    const [dl2] = await Promise.all([tp.waitForEvent('download'), tp.locator('#ttLines [data-csv]').click()]);
    const lcsv = fs.readFileSync(await dl2.path(), 'utf-8');
    assert(lcsv.includes('Einordnung') && /\((review|planned|identity)\)/.test(lcsv) && lcsv.includes('Vergleichsart'), 'line CSV misses the classification');
    await tp.locator('#ttTabs [data-tab="stops"]').click();
    await tp.waitForSelector('#ttMap.js-plotly-plot', { state: 'attached', timeout: 30000 });
    await tp.locator('#ttTabs [data-tab="quality"]').click();
    assert(await tp.locator('#ttTab tbody tr').count() === 4, 'expected 4 timetable rules');
    await tp.goto(`${base}/index.html#/fahrplanaenderungen?run=revision`);
    await tp.waitForFunction(() => /Änderung der Datenlieferung/.test(document.querySelector('.tt-ctx')?.innerText || ''), null, { timeout: 20000 })
      .catch(() => { throw new Error('revision context missing'); });
    assert(!/Geplante Angebotsänderung/.test(await tp.locator('.tt-ctx').innerText()), 'revision must not be called a planned change');
    await tp.goto(`${base}/index.html#/fahrplanaenderungen?tag=sonntag&lang=en`);
    await tp.waitForFunction(() => /Planned change \(schedule\)/.test(document.querySelector('#ttTab')?.innerText || ''), null, { timeout: 20000 })
      .catch(() => { throw new Error('English texts missing'); });
    assert(terr.length === 0, `page errors: ${terr.join(' | ')}`);
  });
  await tctx.close();

  await check(`${B}: missing timetable export shows an empty state with the export command`, async () => {
    const c = await browser.newContext();
    await c.route('**/tt/tt.json*', r => r.fulfill({ status: 404, body: '' }));
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/fahrplanaenderungen`);
    await p.waitForSelector('#ttTab .empty', { timeout: 20000 });
    assert(/tt-export/.test(await p.locator('#ttTab').innerText()), 'export hint missing');
    await c.close();
  });

  // ---------------------------------------------------------------- 2.7 accessibility intelligence I
  const actx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await actx.route('**/tile.openstreetmap.org/**', r => r.abort());
  const ap = await actx.newPage();
  const aerr = [];
  ap.on('pageerror', e => { if (!/Mapbox error/i.test(e.message)) aerr.push(e.message); });
  await check(`${B}: accessibility overview keeps routed, unreachable, not computable and edge critical apart`, async () => {
    await ap.goto(`${base}/index.html#/erreichbarkeit`); await ap.waitForSelector('#accTab .kpi', { timeout: 20000 });
    assert(await ap.locator('#accTab .kpi').count() === 6, 'expected 6 KPI cards');
    const acc = await ap.evaluate(() => fetch('acc/acc.json').then(r => r.json()));
    const bar = await ap.locator('.rt-bar').innerText();
    assert(acc.meta.scope === 'vgi' ? /Flächendeckend/.test(bar) : /Stichprobe/.test(bar), 'coverage claim must follow the validated scope');
    const txt = (await ap.locator('#accTab').innerText()).toLowerCase();
    for (const w of ['berechnet', 'nicht erreichbar', 'nicht berechenbar', 'randkritisch', 'keine vor ort bestätigten gehzeiten']) assert(txt.includes(w), `missing: ${w}`);
    await ap.waitForSelector('#accStatus.js-plotly-plot', { state: 'attached', timeout: 20000 });
  });
  await check(`${B}: accessibility tabs, map without tiles, CSV with model context and rules`, async () => {
    await ap.locator('#accTabs [data-tab="map"]').click();
    await ap.waitForSelector('#accMap.js-plotly-plot', { state: 'attached', timeout: 30000 });
    assert(/OpenStreetMap/.test(await ap.locator('.map-attr').innerText()), 'OSM attribution missing at the map');
    await ap.locator('#accTabs [data-tab="areas"]').click();
    await ap.waitForSelector('#accGem tbody tr', { timeout: 10000 });
    assert(await ap.locator('#accGem tbody tr').count() >= 60, 'municipality table incomplete');
    const [dl] = await Promise.all([ap.waitForEvent('download'), ap.locator('#accGem [data-csv]').click()]);
    const csv = fs.readFileSync(await dl.path(), 'utf-8');
    for (const w of ['Fußprofil', 'modellierte Netzwege', 'ODbL', 'Einwohner ungeklärt']) assert(csv.includes(w), `CSV misses ${w}`);
    for (const tab of ['speeds', 'problems', 'status', 'method']) {
      await ap.locator(`#accTabs [data-tab="${tab}"]`).click();
      await ap.waitForFunction(() => (document.querySelector('#accTab')?.innerText || '').length > 50, null, { timeout: 10000 });
    }
    assert(/ODbL/.test(await ap.locator('#accTab').innerText()), 'licence note missing');
    await ap.locator('#accTabs [data-tab="quality"]').click();
    assert(await ap.locator('#accTab tbody tr').count() === 4, 'expected 4 accessibility rules');
    await ap.goto(`${base}/index.html#/erreichbarkeit?tag=sonntag&lang=en`);
    await ap.waitForFunction(() => /Confirmed ≤ 10 min/.test(document.querySelector('#accTab')?.innerText || ''), null, { timeout: 20000 })
      .catch(() => { throw new Error('English texts missing'); });
    assert(aerr.length === 0, `page errors: ${aerr.join(' | ')}`);
  });
  await check(`${B}: accessibility filters only where they apply; CSV metadata follows the table, not the filter`, async () => {
    const dl = async sel => { const [d] = await Promise.all([ap.waitForEvent('download'), ap.locator(`${sel} [data-csv]`).click()]); return fs.readFileSync(await d.path(), 'utf-8'); };
    const hint = async () => ({ filters: await ap.locator('#accFilters').isVisible(), hint: (await ap.locator('#accFiltHint').isVisible()) ? await ap.locator('#accFiltHint').innerText() : '' });
    // slower speed and 5 min: the straight-line value stays the fixed 4.5 km/h reference and says so
    await ap.goto(`${base}/index.html#/erreichbarkeit?sp=60&m=5&lang=de`);
    await ap.waitForFunction(() => /375 m/.test(document.querySelector('#accTab')?.innerText || ''), null, { timeout: 20000 });
    const ov = await ap.locator('#accTab').innerText();
    assert(ov.includes('Luftlinie ≤ 375 m (Referenz 4,5 km/h)'), 'air KPI must name its 4.5 km/h reference');
    assert(ov.includes('nicht für 3,6 km/h'), 'air KPI must say it does not follow 3.6 km/h');
    assert(/Modell-Obergrenze/.test(ov) && /keine Prognose/.test(ov), 'upper bound must be labelled as conservative model bound');
    let h = await hint(); assert(h.filters && !h.hint, 'overview uses the selected filters');
    await ap.locator('#accTabs [data-tab="areas"]').click(); await ap.waitForSelector('#accGem tbody tr', { timeout: 10000 });
    assert((await ap.locator('#accGem thead').innerText()).includes('Luftlinie ≤ 375 m (Ref. 4,5 km/h)'), 'air column must name its reference');
    let csv = await dl('#accGem');
    for (const w of ['Luftlinie ≤ 375 m (Ref. 4,5 km/h)', 'unabhängig von der gewählten Gehgeschwindigkeit', 'keine Prognose', '3,6 km/h']) assert(csv.includes(w), `area CSV misses ${w}`);
    // fixed-reference tables: filters hidden, CSV states 10 min at 4.5 km/h, never the selected 3.6 km/h / 5 min
    for (const [tab, sel] of [['problems', '#accWorst'], ['problems', '#accHot']]) {
      await ap.locator(`#accTabs [data-tab="${tab}"]`).click(); await ap.waitForSelector(`${sel} tbody tr`, { timeout: 10000 });
      h = await hint(); assert(!h.filters && /Feste Referenz/.test(h.hint), `${tab}: filters must be hidden with a fixed-reference note`);
      csv = await dl(sel);
      assert(csv.includes('4,5 km/h (feste Referenz dieser Tabelle') && !csv.includes('3,6 km/h'), `${sel} CSV must carry the fixed reference, not the filter`);
    }
    await ap.locator('#accTabs [data-tab="map"]').click(); await ap.waitForSelector('#accMap.js-plotly-plot', { state: 'attached', timeout: 30000 });
    h = await hint(); assert(!h.filters && /Feste Referenz/.test(h.hint), 'map: filters must be hidden with a fixed-reference note');
    await ap.locator('#accTabs [data-tab="speeds"]').click(); await ap.waitForSelector('#accSpeeds.js-plotly-plot', { state: 'attached', timeout: 20000 });
    h = await hint(); assert(!h.filters && /alle Gehgeschwindigkeiten/.test(h.hint), 'speeds: shows all speeds');
    await ap.locator('#accTabs [data-tab="status"]').click(); await ap.waitForSelector('#accReasons tbody tr', { timeout: 10000 });
    h = await hint(); assert(!h.filters && /Unabhängig/.test(h.hint), 'status: independent of speed and time');
    csv = await dl('#accReasons');
    assert(csv.includes('nicht anwendbar') && !csv.includes('3,6 km/h'), 'reasons CSV must not claim the selected speed');
    // back on a tab that uses the filters, they reappear with the chosen values
    await ap.locator('#accTabs [data-tab="overview"]').click(); await ap.waitForSelector('#accTab .kpi', { timeout: 10000 });
    h = await hint(); assert(h.filters && !h.hint, 'filters must reappear on the overview');
    assert(aerr.length === 0, `page errors: ${aerr.join(' | ')}`);
  });
  await actx.close();

  await check(`${B}: missing accessibility export shows an empty state`, async () => {
    const c = await browser.newContext();
    await c.route('**/acc/acc.json*', r => r.fulfill({ status: 404, body: '' }));
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/erreichbarkeit`);
    await p.waitForSelector('#accTab .empty', { timeout: 20000 });
    assert(/GitHub-Runner/.test(await p.locator('#accTab').innerText()), 'runner hint missing');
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

  // ---------------------------------------------------------------- 3.0 shell, entry page, demo
  const xctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await xctx.route('**/tile.openstreetmap.org/**', r => r.abort());
  const xp = await xctx.newPage();
  const xopen = async (hash, wait = '.ph h1, .exh h1') => { await xp.goto(`${base}/index.html${hash}`); await xp.waitForSelector(wait, { timeout: 20000 }); };
  await check(`${B}: skip link focuses the main region and keeps the route`, async () => {
    await xopen('#/linien?tag=samstag');
    // Safari leaves links out of the Tab order by default (a browser setting), so WebKit focuses the link directly
    if (WK) await xp.locator('#skip').focus(); else await xp.keyboard.press('Tab');
    assert(await xp.evaluate(() => document.activeElement.id) === 'skip', 'skip link is not the first tab stop');
    await xp.keyboard.press('Enter');
    await xp.waitForFunction(() => document.activeElement && document.activeElement.id === 'content', null, { timeout: 5000 });
    const h = await xp.evaluate(() => location.hash);
    assert(h.startsWith('#/linien') && h.includes('tag=samstag'), `route changed: ${h}`);
  });

  await check(`${B}: tab rows follow the ARIA tabs pattern (arrows, Home, End, roving tabindex)`, async () => {
    await xopen('#/erreichbarkeit', '#accTabs [role="tab"]');
    await xp.locator('#accTabs [role="tab"][aria-selected="true"]').focus();
    await xp.keyboard.press('ArrowRight');
    await xp.waitForFunction(() => document.activeElement?.dataset.tab === 'map' && document.activeElement.getAttribute('aria-selected') === 'true', null, { timeout: 5000 });
    await xp.keyboard.press('End');
    await xp.waitForFunction(() => document.activeElement?.dataset.tab === 'quality', null, { timeout: 5000 });
    await xp.keyboard.press('Home');
    await xp.waitForFunction(() => document.activeElement?.dataset.tab === 'overview', null, { timeout: 5000 });
    const ti = await xp.locator('#accTabs [role="tab"]').evaluateAll(xs => xs.map(x => x.tabIndex));
    assert(ti.filter(x => x === 0).length === 1, `roving tabindex broken: ${ti}`);
    assert(await xp.locator('#accTab[role="tabpanel"][aria-labelledby]').count() === 1, 'tab panel not labelled');
  });

  // Keyboard fixes from the accessibility review (H1, H2, H3, M1), on desktop and phone width
  for (const [vw, vh] of [[1366, 768], [390, 844]]) {
    const kctx = await browser.newContext({ viewport: { width: vw, height: vh } });
    await kctx.route('**/tile.openstreetmap.org/**', r => r.abort());
    const kp = await kctx.newPage();
    const kopen = async (hash, wait) => { await kp.goto(`${base}/index.html${hash}`); await kp.waitForSelector(wait, { timeout: 30000 }); };
    const activeTab = () => kp.evaluate(() => document.activeElement?.closest('[role="tablist"]') ? [document.activeElement.dataset.tab, document.activeElement.getAttribute('aria-selected')] : null);

    await check(`${B}: scenario tabs keep the keyboard focus when switching (H1, ${vw} px)`, async () => {
      await kopen('#/szenario', '#simTabs [role="tab"]');
      const order = await kp.locator('#simTabs [role="tab"]').evaluateAll(xs => xs.map(x => x.dataset.tab));
      await kp.locator('#simTabs [role="tab"][aria-selected="true"]').focus();
      const start = order.indexOf(await kp.evaluate(() => document.activeElement.dataset.tab));
      for (const [key, want] of [['ArrowRight', order[start + 1]], ['ArrowRight', order[start + 2]], ['ArrowLeft', order[start + 1]], ['End', order.at(-1)], ['Home', order[0]]]) {
        await kp.keyboard.press(key);
        await kp.waitForFunction(w => document.activeElement?.closest('#simTabs') && document.activeElement.dataset.tab === w
          && document.activeElement.getAttribute('aria-selected') === 'true', want, { timeout: 5000 })
          .catch(async () => { throw new Error(`${key}: focus ${JSON.stringify(await activeTab())}, expected ${want}`); });
      }
      const ti = await kp.locator('#simTabs [role="tab"]').evaluateAll(xs => xs.map(x => x.tabIndex));
      assert(ti.filter(x => x === 0).length === 1, `roving tabindex broken: ${ti}`);
    });

    await check(`${B}: a clickable table is one tab stop, arrows move the row, Escape returns from the detail (H2, ${vw} px)`, async () => {
      await kopen('#/haltestellen', '#hsTable tbody tr[data-k]');
      const stops = () => kp.locator('#hsTable tbody tr').evaluateAll(xs => xs.filter(x => x.tabIndex === 0).length);
      const at = () => kp.evaluate(() => [...document.querySelectorAll('#hsTable tbody tr')].indexOf(document.activeElement));
      assert(await kp.locator('#hsTable tbody tr[data-k]').count() >= 100, 'stop table incomplete');
      assert(await stops() === 1, `expected one tab stop in the table body, got ${await stops()}`);
      await kp.locator('#hsTable tbody tr[tabindex="0"]').focus();
      assert(await at() === 0, 'tab stop is not the first row');
      await kp.keyboard.press('ArrowDown'); await kp.keyboard.press('ArrowDown'); await kp.keyboard.press('ArrowUp'); await kp.keyboard.press('ArrowDown');
      assert(await at() === 2, `arrow keys moved to row ${await at()}, expected 2`);
      assert(await stops() === 1, 'arrow keys left more than one tab stop');
      await kp.keyboard.press('End');
      const last = await kp.locator('#hsTable tbody tr').count() - 1;
      assert(await at() === last, 'End does not reach the last row');
      await kp.keyboard.press('Home');
      assert(await at() === 0, 'Home does not reach the first row');
      await kp.keyboard.press('ArrowDown'); await kp.keyboard.press('ArrowDown');
      await kp.keyboard.press('Enter');
      await kp.waitForFunction(() => document.activeElement?.id === 'hsDetail', null, { timeout: 5000 });
      const sel = await kp.locator('#hsTable tbody tr[aria-selected="true"]').evaluateAll(xs => xs.map(x => [...x.parentNode.children].indexOf(x)));
      assert(sel.length === 1 && sel[0] === 2, `aria-selected must mark the opened row: ${sel}`);
      await kp.keyboard.press('Escape');
      await kp.waitForFunction(() => [...document.querySelectorAll('#hsTable tbody tr')].indexOf(document.activeElement) === 2, null, { timeout: 5000 });
      assert(await stops() === 1, 'return from the detail left more than one tab stop');
      await kp.keyboard.press('Tab');
      assert(!(await kp.evaluate(() => document.querySelector('#hsTable tbody').contains(document.activeElement))), 'Tab from a row stays in the table body');
      // search, sort and "show more" keep exactly one tab stop
      await kp.fill('#hsTable input[type="search"]', 'a');
      await kp.waitForFunction(() => document.querySelectorAll('#hsTable tbody tr[data-k]').length > 1, null, { timeout: 5000 });
      assert(await stops() === 1, `after search: ${await stops()} tab stops`);
      await kp.fill('#hsTable input[type="search"]', '');
      await kp.locator('#hsTable th[data-sort]').nth(1).click();
      assert(await stops() === 1, `after sort: ${await stops()} tab stops`);
      if (await kp.locator('#hsTable [data-more]').isVisible()) {
        const before = await kp.locator('#hsTable tbody tr').count();
        await kp.locator('#hsTable [data-more]').click();
        assert(await kp.locator('#hsTable tbody tr').count() > before, '"show more" loaded no rows');
        assert(await stops() === 1, `after "show more": ${await stops()} tab stops`);
      }
      // a table whose rows hold links: one link is the tab stop, arrows move to the link in the next row
      await kopen('#/luecken', '#luTable tbody a');
      const links = () => kp.locator('#luTable tbody a').evaluateAll(xs => xs.filter(x => x.tabIndex === 0).length);
      assert(await kp.locator('#luTable tbody a').count() > 20 && await links() === 1, `link table: ${await links()} tab stops`);
      await kp.locator('#luTable tbody a[tabindex="0"]').focus();
      await kp.keyboard.press('ArrowDown');
      assert(await kp.evaluate(() => document.activeElement === document.querySelectorAll('#luTable tbody a')[1]), 'ArrowDown does not reach the link in the next row');
      assert(await links() === 1, 'link table left more than one tab stop');
    });

    await check(`${B}: network coverage list is one tab stop, Enter and mouse open the municipality profile (${vw} px)`, async () => {
      await kopen('#/abdeckung?vm=list', '#abListT tbody tr[data-k]');
      const stops = () => kp.locator('#abListT tbody').evaluate(b => [...b.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].filter(x => x.tabIndex >= 0 && !x.disabled).length);
      assert(await kp.locator('#abListT tbody tr[data-k]').count() >= 60, 'municipality list incomplete');
      assert(await stops() === 1, `expected one tab stop in the municipality list, got ${await stops()}`);
      await kp.locator('#abListT tbody tr[tabindex="0"]').focus();
      await kp.keyboard.press('ArrowDown');
      assert(await stops() === 1, 'arrow keys left more than one tab stop');
      const ags = await kp.evaluate(() => document.activeElement.dataset.k);
      await kp.keyboard.press('Enter');
      await kp.waitForFunction(a => location.hash.startsWith('#/gemeinden') && location.hash.includes(`sel=${a}`), ags, { timeout: 5000 })
        .catch(async () => { throw new Error(`Enter did not open the profile of ${ags}: ${await kp.evaluate(() => location.hash)}`); });
      await kopen('#/abdeckung?vm=list', '#abListT tbody tr[data-k]');
      const first = await kp.locator('#abListT tbody tr[data-k]').first().getAttribute('data-k');
      await kp.locator('#abListT tbody tr[data-k]').first().locator('a').click();
      await kp.waitForFunction(a => location.hash.startsWith('#/gemeinden') && location.hash.includes(`sel=${a}`), first, { timeout: 5000 })
        .catch(async () => { throw new Error(`mouse click did not open the profile of ${first}: ${await kp.evaluate(() => location.hash)}`); });
    });

    await check(`${B}: the focused tab is fully visible in an overflowing tab row (H3, ${vw} px)`, async () => {
      await kopen('#/erreichbarkeit', '#accTabs [role="tab"]');
      const n = await kp.locator('#accTabs [role="tab"]').count();
      await kp.locator('#accTabs [role="tab"][aria-selected="true"]').focus();
      for (let i = 0; i < n; i++) {
        await kp.keyboard.press('ArrowRight');
        await kp.waitForFunction(() => {
          const a = document.activeElement, list = a?.closest('#accTabs');
          if (!list || a.getAttribute('aria-selected') !== 'true') return false;
          const r = a.getBoundingClientRect(), l = list.getBoundingClientRect();
          const cue = list.classList.contains('scrolls') ? 28 : 0;   // sticky "›" cue at the right edge
          return r.left >= l.left - 0.5 && r.right <= l.right - cue + 0.5;
        }, null, { timeout: 3000 }).catch(async () => {
          const box = await kp.evaluate(() => { const a = document.activeElement, l = a.closest('[role="tablist"]'); const r = a.getBoundingClientRect(), b = l.getBoundingClientRect(); return `${a.dataset.tab}: ${Math.round(r.left - b.left)}..${Math.round(r.right - b.left)} of ${Math.round(b.width)}`; });
          throw new Error(`focused tab not fully visible (${box})`);
        });
      }
    });

    await check(`${B}: overflowing tables and code blocks without controls are named, focusable regions (M1, ${vw} px)`, async () => {
      const scan = () => kp.evaluate(() => [...document.querySelectorAll('#content .tbl-scroll, #content .code')]
        .filter(x => x.getClientRects().length && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1))
        .map(x => ({ cls: x.className, controls: [...x.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].some(c => c.tabIndex >= 0),
          tab: x.tabIndex, role: x.getAttribute('role'), name: x.getAttribute('aria-label') || '' })));
      let regions = 0;
      for (const [hash, wait] of [['#/methodik', '#content .code'], ['#/berichte', '.rp-tbl table']]) {
        await kopen(hash, wait);
        await kp.waitForTimeout(400);
        for (const x of await scan()) {
          if (x.controls) continue;
          assert(x.tab === 0 && x.role === 'region' && x.name.trim(), `${hash}: ${x.cls} overflows without keyboard access (${JSON.stringify(x)})`);
          regions++;
        }
      }
      assert(regions >= 1, 'no overflowing region found to check');
      // the region scrolls with the arrow keys
      await kopen('#/methodik', '#content .code');
      const code = kp.locator('#content .code').first();
      if (await code.evaluate(x => x.scrollWidth > x.clientWidth + 1)) {
        await code.focus();
        await kp.keyboard.press('ArrowRight'); await kp.keyboard.press('ArrowRight');
        await kp.waitForFunction(() => document.querySelector('#content .code').scrollLeft > 0, null, { timeout: 3000 });
      }
    });
    await kctx.close();
  }

  // Remaining findings from the accessibility review (N1, N2, N3, N4, N8, N9)
  await check(`${B}: context bar, table headers, headings, map and tab names, demo buttons (N1–N4, N8, N9; DE and EN)`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    const go = async (hash, wait) => { await p.goto(`${base}/index.html${hash}`); await p.waitForSelector(wait, { timeout: 30000 }); };
    for (const lang of ['de', 'en']) {
      // N1: the context bar is a named region
      await go(`#/abdeckung?lang=${lang}`, '#ctxbar:not([hidden])');
      const ctx = await p.evaluate(() => { const b = document.getElementById('ctxbar'); return [b.getAttribute('role'), b.getAttribute('aria-label')]; });
      assert(ctx[0] === 'region' && ctx[1] && ctx[1] === (lang === 'de' ? 'Filter dieser Ansicht' : 'Filters for this view'), `${lang}: context bar not a named region: ${ctx}`);
      // N2: no empty column headers in the radii, operator and method tables
      const emptyTh = () => p.evaluate(() => [...document.querySelectorAll('#content th')].filter(th => !th.textContent.trim()).length);
      assert(await emptyTh() === 0, `${lang}: abdeckung has ${await emptyTh()} empty table headers`);
      await go(`#/methodik?lang=${lang}`, '#content .ph h1');
      assert(await emptyTh() === 0, `${lang}: methodik has empty table headers`);
      await go(`#/fahrplanaenderungen?lang=${lang}`, '#ttTabs [role="tab"]');
      assert(await emptyTh() === 0, `${lang}: fahrplanaenderungen has empty table headers`);
      // N3: headings do not skip a level
      for (const h of ['uebersicht', 'pipeline']) {
        await go(`#/${h}?lang=${lang}`, '#content h1');
        await p.waitForTimeout(500);
        const skip = await p.evaluate(() => { let prev = 0; for (const x of document.querySelectorAll('#content h1, #content h2, #content h3, #content h4, #content h5, #content h6')) { const n = +x.tagName[1]; if (prev && n > prev + 1) return `${x.tagName} "${x.textContent.trim().slice(0, 40)}" after h${prev}`; prev = n; } return ''; });
        assert(!skip, `${lang}: ${h}: heading level skipped: ${skip}`);
      }
      // N8: every tab row has its own name, not the page title
      for (const [h, id] of [['erreichbarkeit', 'accTabs'], ['echtzeit', 'rtTabs'], ['fahrplanaenderungen', 'ttTabs'], ['datenqualitaet', 'dqTabs'], ['szenario', 'simTabs']]) {
        await go(`#/${h}?lang=${lang}`, `#${id} [role="tab"]`);
        const [name, title] = await p.evaluate(i => [document.getElementById(i).getAttribute('aria-label') || '', document.title.split(' · ')[0]], id);
        assert(name && name !== title, `${lang}: ${id} named after the page title: ${name}`);
      }
      // N4: both scenario maps have distinct names in the page language, none is "Map"
      await go(`#/szenario?lang=${lang}`, '#simMapB .map');
      await p.waitForFunction(() => { const cs = document.querySelectorAll('#simMapA canvas[aria-label], #simMapB canvas[aria-label]'); return cs.length >= 2 && [...cs].every(x => x.getAttribute('aria-label') !== 'Map'); }, null, { timeout: 40000 })
        .catch(() => {});   // the assertions below name what is still wrong
      const names = await p.evaluate(() => ['#simMapA', '#simMapB'].map(s => [...document.querySelectorAll(`${s} .map[aria-label], ${s} canvas[aria-label]`)].map(x => x.getAttribute('aria-label'))));
      const flat = names.flat();
      assert(!flat.some(x => /^map$/i.test(x.trim())), `${lang}: a scenario map is still called "Map": ${JSON.stringify(names)}`);
      assert(names[0].every(a => !names[1].includes(a)), `${lang}: the two scenario maps share a name: ${JSON.stringify(names)}`);
    }
    // N9: only one button is called "Demo beenden"; the close icon is "Schließen"
    await go('#/uebersicht?demo=1&lang=de', '#demo h2');
    const ends = await p.locator('#demo button').evaluateAll(xs => xs.map(x => (x.getAttribute('aria-label') || x.textContent).trim()));
    assert(ends.filter(x => x === 'Demo beenden').length === 1 && ends.includes('Schließen'), `demo buttons: ${JSON.stringify(ends)}`);
    await c.close();
  });

  await check(`${B}: closed mobile navigation is out of the tab order, Escape closes it`, async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/uebersicht`); await p.waitForSelector('#content .ph h1', { timeout: 20000 });
    assert(await p.evaluate(() => document.getElementById('sidebar').inert === true), 'closed drawer is not inert');
    for (let i = 0; i < 8; i++) {
      await p.keyboard.press('Tab');
      assert(!(await p.evaluate(() => !!document.activeElement.closest('#sidebar'))), 'focus entered the closed drawer');
    }
    await p.click('#tbMenu');
    assert(await p.getAttribute('#tbMenu', 'aria-expanded') === 'true', 'menu button state not announced');
    await p.waitForFunction(() => document.activeElement?.closest('#sidebar'), null, { timeout: 3000 });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.activeElement?.id === 'tbMenu' && document.getElementById('sidebar').inert, null, { timeout: 3000 });
    await c.close();
  });

  await check(`${B}: loading state is announced, sidebar labels have AA contrast`, async () => {
    const c = await browser.newContext();
    await c.route('**/oepnv.json*', async r => { await new Promise(res => setTimeout(res, 800)); await r.continue(); });
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/uebersicht?lang=en`);
    const msg = await p.locator('#boot #bootMsg').innerText().catch(() => '');
    assert(/Loading|geladen/.test(msg), `loading message missing: "${msg}"`);
    await p.waitForSelector('#content .ph h1', { timeout: 20000 });
    const ratio = await p.evaluate(() => {
      const rgb = c => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const fg = lum(rgb(getComputedStyle(document.querySelector('.sb-group > div')).color));
      const bg = lum(rgb(getComputedStyle(document.getElementById('sidebar')).backgroundColor));   // 4.0: flat navigation surface, measured
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    assert(ratio >= 4.5, `sidebar group label contrast ${ratio.toFixed(2)}`);
    await c.close();
  });

  await check(`${B}: entry page works without JavaScript and loads no Plotly`, async () => {
    const c = await browser.newContext({ javaScriptEnabled: false });
    const p = await c.newPage();
    const urls = [];
    p.on('request', r => urls.push(r.url()));
    await p.goto(`${base}/start/`, { waitUntil: 'load' });
    const txt = await p.locator('body').innerText();
    for (const w of ['Ein Werktag, 4.522 Fahrten.', '493.986', '68', '1.635', '191', '22.649', '72.095', 'Was würden 14 Fahrten mehr ändern?', 'Unabhängiges Analyseprojekt']) assert(txt.includes(w), `entry page misses ${w}`);
    assert(!urls.some(u => /plotly|oepnv\.json|sim\//.test(u)), 'entry page loads app data or Plotly');
    assert(await p.locator('a[href*="index.html#/uebersicht"]').count() >= 1, 'no link into the platform');
    await p.goto(`${base}/start/en.html`);
    assert((await p.locator('h1').innerText()).includes('A weekday'), 'English entry page missing');
    await c.close();
  });

  await check(`${B}: bare URL opens the entry page, deep links stay in the app`, async () => {
    const c = await browser.newContext({ locale: 'de-DE' });
    const p = await c.newPage();
    await p.goto(`${base}/index.html`);
    await p.waitForURL(/start\/?(index\.html)?$/, { timeout: 10000 });
    await p.goto(`${base}/index.html#/gemeinden?sel=09185125`);
    await p.waitForSelector('#gmDetail h3', { timeout: 20000 });
    await c.close();
  });

  await check(`${B}: guided demo steps through real results and can be left at any time`, async () => {
    await xopen('#/uebersicht');
    await xp.locator('[data-demo]').click();
    await xp.waitForSelector('#demo h2', { timeout: 10000 });
    assert((await xp.locator('#demo').innerText()).includes('493.986'), 'demo step 1 without real figures');
    for (const v of ['angebot', 'luecken', 'erreichbarkeit', 'szenario', 'datenqualitaet']) {
      await xp.locator('#demo [data-demo-act="next"]').click();
      await xp.waitForFunction(x => location.hash.startsWith(`#/${x}`), v, { timeout: 10000 });
      if (v === 'szenario') assert(/19,7 %.*35,4 %/s.test(await xp.locator('#demo').innerText()), 'case study figures missing in step 5');
    }
    await xp.keyboard.press('Escape');
    assert(await xp.locator('#demo').count() === 0, 'demo did not close on Escape');
  });
  // 4.0 Sonntagsweg: "How does the service change on Sunday?" leads from insight 01 on the entry page
  // to the Sunday report in at most three clicks, in German and English, on desktop and smartphone.
  // Every station shows 59.4 % next to 92.1 %, 86.6 % keeps its weekday (Mon–Fri) label, and one
  // sentence explains why the accessibility module shows 47.5 % for Sunday.
  const sundayFacts = async (p, L) => p.evaluate(L => {
    const txt = (document.querySelector('#content') || document.querySelector('main') || document.body).innerText;
    const n = v => (L === 'de' ? `${v.replace('.', ',')} %` : `${v}%`);
    // every visible 86.6 % sits in an element (or under a table column) that names the weekday
    const unlabelled = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let x = walker.nextNode(); x; x = walker.nextNode()) {
      if (!/86[,.]6\s?%/.test(x.textContent) || !x.parentElement.getClientRects().length) continue;
      const td = x.parentElement.closest('td');
      const ctx = td ? (td.closest('table').querySelectorAll('thead th')[td.cellIndex] || td).textContent
        : (x.parentElement.closest('li, p, figure, .rp-kpi, .kpi, .callout, .mini, dd, .demo-x') || x.parentElement).textContent;
      if (!/Mo–Fr|Mon–Fri|Werktag|werktags|weekday/i.test(ctx)) unlabelled.push(ctx.trim().slice(0, 80));
    }
    return { so: txt.includes(n('59.4')), w: txt.includes(n('92.1')), unlabelled, overflow: document.documentElement.scrollWidth - window.innerWidth };
  }, L);
  for (const [L, entry] of [['de', '/start/'], ['en', '/start/en.html']]) {
    for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      await check(`${B}: Sunday path from insight 01 to the Sunday report (${L.toUpperCase()}, ${vp.width} px)`, async () => {
        const c = await browser.newContext({ viewport: vp, locale: L === 'de' ? 'de-DE' : 'en-GB' });
        await c.route('**/tile.openstreetmap.org/**', r => r.abort());
        const p = await c.newPage();
        const station = async name => {
          const f = await sundayFacts(p, L);
          assert(f.so && f.w, `${name}: 59.4 % (${f.so}) and 92.1 % (${f.w}) must both be visible`);
          assert(!f.unlabelled.length, `${name}: 86.6 % without weekday label: ${f.unlabelled[0]}`);
          assert(f.overflow <= 1, `${name}: ${f.overflow}px horizontal overflow`);
        };
        let clicks = 0;
        // station 1: entry page, insight 01
        await p.goto(`${base}${entry}`);
        const ins = p.locator('.ins li').first();
        await station('entry page');
        const go = ins.locator('a.ins-go');
        assert(await go.count() === 1, 'insight 01 has no link');
        await go.scrollIntoViewIfNeeded();
        assert(await go.isVisible(), 'insight 01 link not visible');
        await go.click(); clicks++;
        // station 2: service supply on Sunday
        await p.waitForSelector('#agSun', { timeout: 20000 });
        const h2 = await p.evaluate(() => location.hash);
        assert(h2.startsWith('#/angebot') && h2.includes('tag=sonntag'), `insight link opened ${h2}`);
        assert(await p.evaluate(() => document.documentElement.lang) === L, `app language is not ${L}`);
        await p.waitForFunction(() => /47[,.]5\s?%/.test(document.getElementById('agSunWhy')?.textContent || ''), null, { timeout: 20000 });
        const why = await p.locator('#agSunWhy').innerText();
        assert(/59[,.]4\s?%/.test(why) && /47[,.]5\s?%/.test(why) && why.trim().split(/[.!?](\s|$)/).filter(s => s && s.trim().length > 3).length === 2, `explanation is not two sentences about 59.4 % and 47.5 %: ${why}`);
        await station('service supply');
        const rep = p.locator('#agReport');
        await rep.scrollIntoViewIfNeeded();
        await rep.click(); clicks++;
        // station 3: management report for Sunday
        await p.waitForSelector('#rpSheet', { timeout: 30000 });
        const h3 = await p.evaluate(() => location.hash);
        assert(h3.startsWith('#/berichte') && h3.includes('tag=sonntag'), `report link opened ${h3}`);
        assert(/Sonntag|Sunday/.test(await p.locator('.rp-scope').innerText()), 'report is not the Sunday report');
        assert(await p.locator('[data-seg="rpDay"] [aria-pressed="true"], [data-seg="rpDay"] [aria-checked="true"]').first().getAttribute('data-v') === 'sonntag', 'Sunday not selected in the report configuration');
        await station('report');
        assert(clicks <= 3, `${clicks} clicks from insight 01 to the report`);
        await c.close();
      });
    }
  }

  await check(`${B}: guided demo ends in the Sunday report`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'de-DE' });
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/uebersicht?demo=1&lang=de`);
    await p.waitForSelector('#demo h2', { timeout: 20000 });
    for (let i = 0; i < 6; i++) await p.locator('#demo [data-demo-act="next"]').click();
    await p.waitForFunction(() => location.hash.startsWith('#/berichte') && location.hash.includes('tag=sonntag'), null, { timeout: 10000 });
    await p.waitForSelector('#rpSheet', { timeout: 30000 });
    const d = await p.locator('#demo').innerText();
    assert(/Schritt 7 von 7/.test(d) && d.includes('59,4 %') && d.includes('92,1 %') && /86,6 %[^.]*Mo–Fr/.test(d), `last demo step without the Sunday comparison: ${d}`);
    await p.locator('#demo [data-demo-act="end"]').last().click();
    assert(await p.locator('#demo').count() === 0, 'demo did not close on the last step');
    await c.close();
  });

  await check(`${B}: reporting center announces only selections the report really ignores`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'de-DE' });
    const p = await c.newPage();
    const notes = async (hash, ready) => {
      await p.goto(`${base}/index.html${hash}`);
      await p.waitForSelector(ready, { timeout: 30000 });
      return p.locator('#ctxbar:not([hidden]) .chip.inherited').allInnerTexts();
    };
    // management report: the day is used (report configuration), the district is not
    let n = await notes('#/berichte?tag=sonntag&lang=de', '#rpSheet');
    assert(n.length === 0, `day used by the report announced as not applied: ${n}`);
    assert(/Sonntag/.test(await p.locator('.rp-scope').innerText()), 'management report does not use the day');
    n = await notes('#/berichte?tag=sonntag&kreis=09186&lang=de', '#rpSheet');
    assert(n.length === 1 && /Pfaffenhofen/.test(n[0]) && /nicht angewendet/.test(n[0]), `management report must announce only the unused district: ${n}`);
    // district report: day and district are both used
    n = await notes('#/berichte?typ=kreis&tag=sonntag&kreis=09186&lang=de', '#rpSheet');
    assert(n.length === 0, `district report announces a used selection: ${n}`);
    // municipality profile: the area comes from the municipality, the global district is not used
    n = await notes('#/berichte?typ=gemeinde&gem=09185125&tag=sonntag&kreis=09186&lang=de', '#rpSheet');
    assert(n.length === 1 && /Pfaffenhofen/.test(n[0]), `municipality profile must announce only the unused district: ${n}`);
    // a module that really ignores the day keeps the note
    n = await notes('#/methodik?tag=sonntag&lang=de', '.ph h1');
    assert(n.length === 1 && /Sonntag/.test(n[0]), `note missing where the day is not applied: ${n}`);
    await c.close();
  });

  // ---- 4.0 UX polish (thread E) -----------------------------------------------
  // 0: follow-ups of the Sunday path: help dialog counts seven demo steps, the report has a jump button on phones
  await check(`${B}: help dialog names seven demo steps (DE and EN)`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    for (const [L, words] of [['de', 'Sieben kurze Schritte'], ['en', 'Seven short steps']]) {
      await p.goto(`${base}/index.html#/uebersicht?lang=${L}`);
      await p.waitForSelector('.kpis .kpi', { timeout: 30000 });
      await p.locator('#tbInfo').click();
      const txt = await p.locator('dialog#modal').innerText();
      assert(txt.includes(words), `${L}: help dialog does not name seven steps: ${txt.slice(-160)}`);
      assert(!/Sechs|Six/.test(txt), `${L}: help dialog still names six steps`);
      await p.keyboard.press('Escape');
    }
    await c.close();
  });

  await check(`${B}: report has a "Go to report" button on phones that moves view and focus to the sheet`, async () => {
    for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
      const c = await browser.newContext({ viewport: vp, locale: 'de-DE' });
      const p = await c.newPage();
      await p.goto(`${base}/index.html#/berichte?tag=sonntag&lang=de`);
      await p.waitForSelector('#rpSheet', { timeout: 30000 });
      const jump = p.locator('#rpJump');
      if (vp.width >= 1200) { assert(!(await jump.isVisible()), 'jump button shown next to the report on desktop'); await c.close(); continue; }
      const box = await jump.boundingBox();
      assert(box && box.y >= 0 && box.y + box.height <= vp.height, `"Zum Bericht" not visible without scrolling: ${JSON.stringify(box)}`);
      assert((await jump.innerText()).trim() === 'Zum Bericht', `button text: ${await jump.innerText()}`);
      // keyboard: focus the button and press Enter
      await jump.focus();
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'rpSheet', null, { timeout: 5000 });
      const top = await p.evaluate(() => document.getElementById('rpSheet').getBoundingClientRect().top);
      assert(top >= 0 && top < 200, `report sheet not at the top after the jump: ${top}px`);
      await c.close();
    }
  });

  // 1: answer first. One everyday sentence above the key figures answers the selection, from loaded values only.
  const answerOf = async (p, hash) => {
    await p.goto('about:blank');                       // a fresh load: never reads the previous view
    await p.goto(`${base}/index.html${hash}`);
    await p.waitForSelector('#pageAnswer', { timeout: 30000 });
    return p.evaluate(() => {
      const a = document.getElementById('pageAnswer');
      const next = a.nextElementSibling;
      return { text: a.innerText.trim(), n: document.querySelectorAll('.answer').length, bottom: a.getBoundingClientRect().bottom, scrollY: window.scrollY,
        beforeTiles: !!next && (next.matches('.kpis, .minis')) };
    });
  };
  await check(`${B}: answer sentence above the key figures on six modules follows day and district (DE and EN)`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    const expect = {
      uebersicht: ['59,4 %', '92,1 %'], angebot: ['59,4 %', '92,1 %'], abdeckung: ['59,4 %', '92,1 %'],
      erreichbarkeit: ['47,5 %', 'bestätigten Fußweg'], luecken: ['66.426', 'Mo–Fr'], gemeinden: ['24 von 68', 'Sonntag'],
    };
    for (const [m, want] of Object.entries(expect)) {
      const a = await answerOf(p, `#/${m}?tag=sonntag&lang=de`);
      assert(a.n === 1, `${m}: ${a.n} answer sentences`);
      assert(a.beforeTiles, `${m}: answer sentence is not directly above the key figures`);
      for (const w of want) assert(a.text.includes(w), `${m}: "${w}" missing in "${a.text}"`);
      assert(a.text.split(/[.!?](\s|$)/).filter(x => x && x.trim().length > 3).length === 1, `${m}: not one sentence: ${a.text}`);
      // the confirmed walk is never mixed with the 59.4 % of the catchment model
      if (m === 'erreichbarkeit') assert(!a.text.includes('59,4'), `accessibility answer mixes 59.4 % into the walking value: ${a.text}`);
      // the strict coverage rate keeps its weekday label wherever it appears
      if (/86,6/.test(a.text)) assert(/Mo–Fr/.test(a.text), `${m}: 86.6 % without Mo–Fr`);
      // model and planned timetable stay recognisable
      if (['uebersicht', 'angebot', 'abdeckung'].includes(m)) assert(/im Modell/.test(a.text) && /geplante/.test(a.text), `${m}: model or plan not named: ${a.text}`);
    }
    // weekday: coverage page names the coverage rate with its weekday label
    let a = await answerOf(p, '#/abdeckung?lang=de');
    assert(a.text.includes('92,1 %') && a.text.includes('86,6 %') && a.text.includes('Mo–Fr'), `coverage page, weekday: ${a.text}`);
    a = await answerOf(p, '#/uebersicht?lang=de');
    assert(a.text.startsWith('Werktags') && a.text.includes('92,1 %') && a.text.includes('59,4 %'), `dashboard, weekday: ${a.text}`);
    // district: the district leads and its own values are used
    a = await answerOf(p, '#/uebersicht?tag=sonntag&kreis=09185&lang=de');
    assert(a.text.startsWith('Landkreis Neuburg-Schrobenhausen:') && a.text.includes('19,7 %') && a.text.includes('90,0 %'), `dashboard, district: ${a.text}`);
    a = await answerOf(p, '#/gemeinden?tag=samstag&kreis=09185&lang=de');
    assert(/hat 1 von 18 Gemeinden/.test(a.text), `municipalities, Saturday, district: ${a.text}`);
    // the accessibility module has no district filter: no district lead there
    a = await answerOf(p, '#/erreichbarkeit?tag=sonntag&kreis=09185&lang=de');
    assert(!a.text.includes('Neuburg'), `accessibility answer names a district it does not use: ${a.text}`);
    // English
    a = await answerOf(p, '#/uebersicht?tag=sonntag&lang=en');
    assert(a.text.includes('59.4%') && a.text.includes('92.1%') && /^On Sunday/.test(a.text), `dashboard EN: ${a.text}`);
    a = await answerOf(p, '#/erreichbarkeit?tag=sonntag&lang=en');
    assert(a.text.includes('47.5%') && !a.text.includes('59.4'), `accessibility EN: ${a.text}`);
    await c.close();
  });

  await check(`${B}: note on trips listed more than once: values, link to methodology, silent where it changes nothing`, async () => {
    const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'stadt/wiederholungen.json'), 'utf8'));
    const de = n => n.toLocaleString('de-DE');
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'de-DE' });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    const open = async (hash, sel) => { await p.goto('about:blank'); await p.goto(`${base}/index.html${hash}`); await p.waitForSelector(sel, { timeout: 30000 }); };
    const note = async () => (await p.locator('.dup-note').allInnerTexts()).join(' | ');
    for (const [hash, sel, pair] of [['#/angebot?lang=de', '#agDays', W.abfahrten[0]], ['#/angebot?kreis=09185&lang=de', '#agDays', W.kreise['09185'].abfahrten[0]],
      ['#/gemeinden?sel=09185149&lang=de', '#gmCmpBtn', W.gemeinden['09185149'][0]]]) {
      await open(hash, sel);
      const x = await note();
      assert(x.includes(`${de(pair[1])} statt ${de(pair[0])}`), `${hash}: ${x || 'no note'}`);
    }
    // nothing to say where the repeats do not change the picture
    for (const [hash, sel] of [['#/angebot?kreis=09161&lang=de', '#agDays'], ['#/gemeinden?sel=09186152&lang=de', '#gmCmpBtn']]) {
      await open(hash, sel);
      assert(await note() === '', `${hash}: unexpected note`);
    }
    await open('#/angebot?lang=de', '.dup-note a');
    await p.locator('.dup-note a').click();
    await p.waitForSelector('#meRepeat', { timeout: 30000 });
    const tbl = await p.locator('#meRepeat').innerText();
    for (const [a, b] of [W.abfahrten[0], W.kreise['09185'].abfahrten[0], W.gemeinden['09185149'][0], W.nicht_versorgt]) assert(tbl.includes(de(a)) && tbl.includes(de(b)), `table lacks ${a} / ${b}`);
    await p.waitForFunction(() => { const r = document.getElementById('zu-mehrfach').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; }, null, { timeout: 5000 });
    // opened with the address of the section (link on the start page): same place
    await open('#/methodik?zu=mehrfach&lang=en', '#meRepeat');
    await p.waitForFunction(() => { const r = document.getElementById('zu-mehrfach').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; }, null, { timeout: 5000 });
    // the table of contents never lies over the text, beside it or stacked above it
    for (const w of [1366, 1024, 390]) {
      await p.setViewportSize({ width: w, height: 844 });
      await open('#/methodik?zu=mehrfach&lang=de', '#meRepeat');
      const over = await p.evaluate(() => { const a = document.querySelector('.toc').getBoundingClientRect(), b = document.getElementById('zu-mehrfach').getBoundingClientRect();
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1; });
      assert(!over, `${w} px: table of contents over the text`);
      const cut = await p.evaluate(() => { const b = document.getElementById('meRepeat').parentElement; return b.scrollWidth - b.clientWidth; });
      assert(cut <= 1, `${w} px: comparison table cut off by ${cut} px`);
    }
    await p.setViewportSize({ width: 1366, height: 900 });
    // without the data file the app starts and the note stays general
    await c.route('**/stadt/wiederholungen.json', r => r.fulfill({ status: 404, body: '' }));
    await open('#/angebot?lang=de', '.dup-note');
    const g = await note();
    assert(/mehrfach/.test(g) && !/\d/.test(g), `general note: ${g}`);
    await open('#/methodik?zu=mehrfach&lang=de', '#zu-mehrfach');
    assert(await p.locator('#meRepeat').count() === 0, 'table without data');
    await c.close();
  });

  await check(`${B}: no answer sentence when its value is missing`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    await c.route('**/oepnv.json', async r => {
      const res = await r.fetch();
      const j = await res.json();
      delete j.einwohner.anteil_bedient_pct_sonntag;
      await r.fulfill({ response: res, body: JSON.stringify(j) });
    });
    const p = await c.newPage();
    for (const m of ['uebersicht', 'angebot', 'abdeckung']) {
      await p.goto(`${base}/index.html#/${m}?tag=sonntag&lang=de`);
      await p.waitForSelector('.ph h1', { timeout: 30000 });
      await p.waitForTimeout(300);
      assert(await p.locator('.answer').count() === 0, `${m}: sentence shown although the Sunday value is missing`);
    }
    await c.close();
  });

  await check(`${B}: at 390 x 844 the Sunday answer with 59.4 % is visible without scrolling`, async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    const a = await answerOf(p, '#/uebersicht?tag=sonntag&lang=de');
    assert(a.scrollY === 0 && a.text.includes('59,4 %') && a.bottom <= 844, `answer ends at ${a.bottom}px (scrollY ${a.scrollY}): ${a.text}`);
    await c.close();
  });

  // 2: below 720 px the context bar says the day only once (selector); reset stays, also by keyboard
  await check(`${B}: phone filter bar names the day once, stays at most 110 px high and resets by keyboard`, async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    const bar = () => p.evaluate(() => {
      const cb = document.getElementById('ctxbar');
      const vis = e => !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 2;
      const txt = [];
      const w = document.createTreeWalker(cb, NodeFilter.SHOW_TEXT);
      for (let x = w.nextNode(); x; x = w.nextNode()) if (x.textContent.trim() && vis(x.parentElement)) txt.push(x.textContent.trim());
      return { h: cb.getBoundingClientRect().height, sunday: txt.filter(x => /Sonntag/.test(x)).length, kreis: txt.filter(x => /Neuburg/.test(x)).length,
        chips: [...cb.querySelectorAll('.chip:not(.inherited)')].filter(vis).length, reset: vis(document.getElementById('fReset')),
        resetName: document.getElementById('fReset')?.innerText.trim() || '', overflow: document.documentElement.scrollWidth - innerWidth };
    });
    for (const hash of ['#/uebersicht?tag=sonntag&lang=de', '#/uebersicht?tag=sonntag&kreis=09185&lang=de', '#/angebot?tag=sonntag&lang=de']) {
      await p.goto(`${base}/index.html${hash}`);
      await p.waitForSelector('#pageAnswer', { timeout: 30000 });
      const b = await bar();
      assert(b.h <= 110, `${hash}: filter bar ${b.h}px high`);
      assert(b.sunday === 1, `${hash}: "Sonntag" shown ${b.sunday} times in the filter bar`);
      assert(b.kreis <= 1, `${hash}: district shown ${b.kreis} times in the filter bar`);
      assert(b.chips === 0 && b.reset && /zurücksetzen/.test(b.resetName), `${hash}: chips ${b.chips}, reset ${b.reset} "${b.resetName}"`);
      assert(b.overflow <= 1, `${hash}: ${b.overflow}px horizontal overflow`);
    }
    // reset by keyboard: Tab order reaches it after the district list, Enter resets day and district
    await p.goto(`${base}/index.html#/uebersicht?tag=sonntag&kreis=09185&lang=de`);
    await p.waitForSelector('#pageAnswer', { timeout: 30000 });
    await p.locator('#fKreis').focus();
    await p.keyboard.press('Tab');
    assert(await p.evaluate(() => document.activeElement.id) === 'fReset', 'Tab from the district list does not reach the reset button');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => !/tag=|kreis=/.test(location.hash) && !document.querySelector('#fReset'), null, { timeout: 10000 });
    const f = await p.evaluate(() => document.activeElement.closest('#fDay, #fKreis')?.id || document.activeElement.outerHTML.slice(0, 60));
    assert(f === 'fDay' || f === 'fKreis', `focus after reset left the filter group: ${f}`);
    // a selection that does not apply here is still announced
    await p.goto(`${base}/index.html#/methodik?tag=sonntag&lang=de`);
    await p.waitForSelector('.ph h1', { timeout: 30000 });
    assert(await p.locator('#ctxbar .chip.inherited').isVisible(), 'note on a selection that is not applied hidden on the phone');
    await c.close();
    // 4.0: the desktop, too, names the day once (no chip beside the selector) and keeps the named reset
    const d = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'de-DE' });
    const q = await d.newPage();
    await q.goto(`${base}/index.html#/uebersicht?tag=sonntag&lang=de`);
    await q.waitForSelector('#pageAnswer', { timeout: 30000 });
    const once = await q.evaluate(() => [...document.querySelectorAll('#ctxbar *')].filter(e => e.children.length === 0 && /Sonntag/.test(e.textContent) && e.getClientRects().length).length);
    assert(once === 1 && await q.locator('#ctxbar .chip:not(.inherited)').count() === 0, `desktop names the day ${once} times or shows a chip`);
    assert(await q.locator('#fReset').isVisible() && /Verkehrstag zurücksetzen/.test(await q.locator('#fReset').innerText()), 'desktop lost the reset label');
    await d.close();
  });

  // 3: an empty simulator offers "View example" (case study nd_sonntag, only on click) and "Own scenario"
  await check(`${B}: empty simulator offers an example and an own scenario instead of empty tiles`, async () => {
    for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
      const c = await browser.newContext({ viewport: vp, locale: 'de-DE' });
      await c.route('**/tile.openstreetmap.org/**', r => r.abort());
      const saved = [{ name: 'Mein Szenario', data_hash: 'x', sc: { name: 'Mein Szenario', measures: [] } }];
      await c.addInitScript(v => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('ingobility-sim-saved', v); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(saved));
      const p = await c.newPage();
      await p.goto(`${base}/index.html#/szenario?lang=de`);
      await p.waitForSelector('#simExample', { timeout: 60000 });
      // nothing loaded automatically: no case study, no measure, only the two baseline figures
      assert(await p.locator('#simCase').inputValue() === '', 'a case study was loaded automatically');
      assert(await p.locator('#simKpis .kpi').count() === 2, `empty scenario shows ${await p.locator('#simKpis .kpi').count()} tiles`);
      assert(/92,1 %\s*→\s*92,1 %/.test(await p.locator('#simKpis').innerText()), 'baseline figure missing in the empty scenario');
      const ex = await p.locator('#simExample').boundingBox();
      assert(ex && ex.y + ex.height <= vp.height, `"Beispiel ansehen" not visible without scrolling (${vp.width} px): ${JSON.stringify(ex)}`);
      assert((await p.locator('#simExample').innerText()).trim() === 'Beispiel ansehen' && (await p.locator('#simOwn').innerText()).trim() === 'Eigenes Szenario', 'button labels');
      // own scenario leads to the inputs
      await p.locator('#simOwn').click();
      assert(await p.evaluate(() => !!document.activeElement.closest('#simConfig')), 'own scenario does not lead to the inputs');
      // example: loads the case study and shows its figures
      await p.locator('#simExample').focus();
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => /35,4 %/.test(document.getElementById('simKpis').innerText), null, { timeout: 20000 });
      const k = await p.locator('#simKpis').innerText();
      const trips = (await p.locator('#simKpis .kpi').nth(5).locator('.kpi-value').innerText()).trim();
      assert(trips === '14' && /15\.275/.test(k) && /19,7 %\s*→\s*35,4 %/.test(k), `example figures: trips ${trips}, ${k.slice(0, 200)}`);
      assert(await p.locator('#simKpis .kpi').count() === 10, 'example does not show all key figures');
      assert(await p.locator('#simIntro .sim-intro').count() === 0, 'start panel still shown after loading the example');
      assert(await p.locator('#simCase').inputValue() === 'nd_sonntag', 'case study not selected');
      assert(await p.evaluate(() => document.activeElement.id) === 'simKpis', 'focus not moved to the results');
      const kept = await p.evaluate(() => localStorage.getItem('ingobility-sim-saved'));
      assert(kept === JSON.stringify(saved), `saved scenarios were changed: ${kept}`);
      await c.close();
    }
  });

  // 4: plain German page names (English, addresses and module ids unchanged); no word broken inside a key figure label
  await check(`${B}: German page names are plain, English names and addresses stay`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    const names = { uebersicht: ['Übersicht', 'Executive dashboard'], berichte: ['Berichte', 'Reporting Center'], datenqualitaet: ['Datenqualität', 'Data Quality Center'], szenario: ['Szenario-Simulator', 'Scenario simulator'] };
    for (const [L, i] of [['de', 0], ['en', 1]]) {
      for (const [id, n] of Object.entries(names)) {
        await p.goto('about:blank');                   // a fresh load: never reads the previous language
        await p.goto(`${base}/index.html#/${id}?lang=${L}`);
        await p.waitForSelector('.ph h1, .exh h1', { timeout: 60000 });
        const link = (await p.locator(`.sb-link[data-id="${id}"] .lbl`).innerText()).trim();
        assert(link === n[i], `${L} ${id}: sidebar shows "${link}", expected "${n[i]}"`);
        assert((await p.title()).startsWith(n[i]), `${L} ${id}: title ${await p.title()}`);
        assert((await p.evaluate(() => location.hash)).startsWith(`#/${id}`), `${id}: address changed`);
      }
    }
    await p.goto('about:blank');
    await p.goto(`${base}/index.html#/szenario?lang=de`);
    await p.waitForSelector('.ph h1', { timeout: 60000 });
    assert((await p.locator('.ph h1').innerText()).trim() === 'Szenario-Simulator', 'simulator heading not renamed');
    await c.close();
  });

  await check(`${B}: key figure labels never break inside a word (320, 390, 768, 1366 px; DE and EN)`, async () => {
    const mods = ['uebersicht', 'abdeckung', 'linien', 'haltestellen', 'gemeinden', 'angebot', 'erreichbarkeit', 'luecken', 'echtzeit', 'fahrplanaenderungen', 'quellenabgleich', 'datenqualitaet', 'szenario'];
    const runs = [['de', 320], ['de', 390], ['de', 768], ['de', 1366], ['en', 390], ['en', 1366]];
    const problems = [];
    for (const [L, w] of runs) {
      const c = await browser.newContext({ viewport: { width: w, height: 900 } });
      await c.route('**/tile.openstreetmap.org/**', r => r.abort());
      const p = await c.newPage();
      for (const m of mods) {
        await p.goto(`${base}/index.html#/${m}?lang=${L}`);
        await p.waitForSelector('.kpi .lbl, .mini .l', { timeout: 60000 });
        if (m === 'szenario') { await p.locator('#simExample').click(); await p.waitForFunction(() => document.querySelectorAll('#simKpis .kpi').length === 10, null, { timeout: 20000 }); }
        const bad = await p.evaluate(() => {
          const out = [];
          for (const el of document.querySelectorAll('.kpi .lbl, .mini .l')) {
            if (!el.getClientRects().length) continue;
            const cs = getComputedStyle(el);
            if (el.matches('.kpi .lbl') && cs.hyphens === 'auto') out.push(`automatic hyphenation on "${el.textContent.trim()}"`);
            if (el.scrollWidth > el.clientWidth + 1) out.push(`"${el.textContent.trim()}" wider than its tile`);
            const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let x = tw.nextNode(); x; x = tw.nextNode()) {
              const re = /[^\s\-–/]+/g;   // a break after a hyphen, dash or slash is allowed
              for (let mm = re.exec(x.textContent); mm; mm = re.exec(x.textContent)) {
                const r = document.createRange(); r.setStart(x, mm.index); r.setEnd(x, mm.index + mm[0].length);
                if (new Set([...r.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))).size > 1) out.push(`"${mm[0]}" broken in "${el.textContent.trim()}"`);
              }
            }
          }
          return out;
        });
        bad.forEach(b => problems.push(`${L} ${w}px ${m}: ${b}`));
      }
      await c.close();
    }
    assert(!problems.length, `${problems.length} problems, first: ${problems.slice(0, 3).join(' | ')}`);
  });

  // 0–4 together: nothing overflows sideways on the changed pages, light and dark, German and English
  await check(`${B}: changed pages have no horizontal overflow at 320, 390, 768 and 1366 px (light/dark, DE/EN)`, async () => {
    const pages = ['uebersicht?tag=sonntag', 'angebot?tag=sonntag&kreis=09185', 'abdeckung', 'erreichbarkeit?tag=sonntag', 'luecken?kreis=09186', 'gemeinden?tag=sonntag', 'szenario', 'berichte?tag=sonntag'];
    const problems = [];
    for (const scheme of ['light', 'dark']) for (const L of ['de', 'en']) for (const w of [320, 390, 768, 1366]) {
      const c = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme });
      await c.route('**/tile.openstreetmap.org/**', r => r.abort());
      const p = await c.newPage();
      for (const pg of pages) {
        await p.goto(`${base}/index.html#/${pg}&lang=${L}`.replace(/#\/(\w+)&/, '#/$1?'));
        await p.waitForSelector(pg.startsWith('szenario') ? '#simExample' : pg.startsWith('berichte') ? '#rpSheet' : '#pageAnswer', { timeout: 60000 });
        const r = await p.evaluate(() => ({ theme: document.documentElement.dataset.theme, over: document.documentElement.scrollWidth - window.innerWidth }));
        if (r.theme !== scheme) problems.push(`${pg} ${L} ${w}: theme ${r.theme}`);
        if (r.over > 1) problems.push(`${pg} ${L} ${w} ${scheme}: ${r.over}px`);
      }
      await c.close();
    }
    assert(!problems.length, problems.slice(0, 5).join(' | '));
  });

  await check(`${B}: stop KPI shows met, below threshold and no weekday departure consistently`, async () => {
    await xp.goto(`${base}/index.html#/uebersicht?lang=de`);
    // wait and read in one step, so a re-render between two calls cannot interfere
    const k = await (await xp.waitForFunction(() => {
      // 4.0: the card shows the weekday deficit itself; its categories are listed in the legend
      const c = [...document.querySelectorAll('.kpis.hero4 .kpi, #exMore .kpi')].find(x => x.querySelectorAll('.kleg b').length >= 2 && /Versorgungsdefizit|service deficit/.test(x.querySelector('.lbl')?.textContent || ''));
      if (!c) return false;
      const n = el => Number(((el?.textContent || '').match(/[\d.,]+/) || ['0'])[0].replace(/\D/g, ''));
      return { deficit: n(c.querySelector('.kpi-value')), total: n(c.querySelector('.kpi-ctx')), parts: [...c.querySelectorAll('.kleg b')].map(n), leg: c.querySelector('.kleg').textContent };
    }, null, { timeout: 20000 })).jsonValue();
    assert(k, 'stop deficit KPI card not found');
    assert(k.parts.length >= 2, `expected below threshold and no weekday departure, got ${k.parts.length}`);
    assert(k.parts.reduce((a, b) => a + b, 0) === k.deficit, `categories ${k.parts} do not add up to the deficit ${k.deficit}`);
    assert(/unter Grenzwert/.test(k.leg) && /ohne Werktagsabfahrt/.test(k.leg), 'deficit categories missing');
    assert(k.deficit === 329 && k.total === 1635, `deficit ${k.deficit} of ${k.total} stops differs from the published 329 of 1.635`);
  });

  await check(`${B}: lazily loaded charts all appear while scrolling`, async () => {
    for (const r of ['uebersicht?mehr=1', 'angebot', 'abdeckung', 'linien', 'gemeinden', 'luecken', 'erreichbarkeit', 'erreichbarkeit?tab=speeds', 'echtzeit', 'fahrplanaenderungen', 'datenqualitaet']) {
      await xp.goto(`${base}/index.html#/${r}`); await xp.waitForSelector('.ph h1, .exh h1', { timeout: 20000 });
      await xp.waitForTimeout(600);
      const h = await xp.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y <= h; y += 500) { await xp.evaluate(v => window.scrollTo(0, v), y); await xp.waitForTimeout(120); }
      await xp.waitForFunction(() => [...document.querySelectorAll('#content .chart')].filter(c => c.offsetParent !== null)
        .every(c => c.classList.contains('js-plotly-plot') || c.querySelector('.js-plotly-plot, .empty, .errbox')), null, { timeout: 25000 })
        .catch(async () => { const miss = await xp.evaluate(() => [...document.querySelectorAll('#content .chart')].filter(c => c.offsetParent !== null && !c.classList.contains('js-plotly-plot') && !c.querySelector('.js-plotly-plot, .empty, .errbox')).map(c => c.id)); throw new Error(`${r}: charts not drawn: ${miss.join(', ')}`); });
    }
  });

  // P1 (release audit): text over the title photo, measured on the pixels under the glyphs
  await check(`${B}: text over the title photo meets WCAG contrast (entry page and dashboard, DE/EN, 4 widths)`, async () => {
    const SEL = {
      '/start/': ['.kopf nav a', '.kopf-r a', '#szene-1 .days button', '#szene-1 h1', '#szene-1 p', '.photo-credit'],
      '/start/en.html': ['.kopf nav a', '#szene-1 h1', '#szene-1 p', '.photo-credit'],
      // 4.0: the dashboard has no title photo; its text contrast follows the role tokens (ACCESSIBILITY-REPORT.md)
    };
    const bad = [];
    for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 800], [390, 844]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h } });
      await c.route('**/tile.openstreetmap.org/**', r => r.abort());
      const p = await c.newPage();
      for (const [url, sels] of Object.entries(SEL)) {
        await p.goto('about:blank');
        await p.goto(`${base}${url}`);
        await p.waitForSelector(url.includes('start') ? '#szene-1 h1' : '.exh-title', { timeout: 20000 });
        await p.waitForTimeout(700);   // photo decoded
        const items = await p.evaluate(ss => ss.flatMap(sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent !== null).slice(0, 4).map(e => {
          // the glyph area only: text range box, without padding, borders or icons of the element
          const rg = document.createRange(); rg.selectNodeContents(e);
          const r = rg.getBoundingClientRect(), cs = getComputedStyle(e);
          return { sel, x: r.x, y: r.y, w: r.width, h: r.height, color: cs.color, size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight, 10) };
        })), sels);
        await p.addStyleTag({ content: '.p *, .kopf *, .hell *, .exh * { color: transparent !important; text-shadow: none !important; -webkit-text-stroke: 0 !important; border-color: transparent !important; } .exh svg, .kopf svg, .p svg { visibility: hidden !important; }' });
        await p.waitForTimeout(150);
        const png = (await p.screenshot()).toString('base64');
        const res = await p.evaluate(async ({ png, items }) => {
          const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
          const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
          const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
          const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
          const L = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
          return items.map(it => {
            const x0 = Math.max(0, Math.floor(it.x)), y0 = Math.max(0, Math.floor(it.y));
            const w = Math.min(img.width - x0, Math.ceil(it.w)), hh = Math.min(img.height - y0, Math.ceil(it.h));
            if (w <= 0 || hh <= 0) return null;
            const d = g.getImageData(x0, y0, w, hh).data, ls = [];
            for (let i = 0; i < d.length; i += 4) ls.push(L(d[i], d[i + 1], d[i + 2]));
            ls.sort((a, b) => a - b);
            const bg = ls[Math.floor(ls.length * 0.99)];          // brightest area under the text (99th percentile)
            const [r, gg, b] = it.color.match(/\d+(\.\d+)?/g).map(Number);
            const fg = L(r, gg, b);
            const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
            const large = it.size >= 24 || (it.size >= 18.66 && it.weight >= 700);
            return { sel: it.sel, ratio: Math.round(ratio * 100) / 100, need: large ? 3 : 4.5 };
          }).filter(Boolean);
        }, { png, items });
        res.filter(r => r.ratio < r.need).forEach(r => bad.push(`${w}px ${url} ${r.sel}: ${r.ratio}:1 < ${r.need}:1`));
      }
      await c.close();
    }
    assert(bad.length === 0, `contrast below WCAG over the photo: ${bad.join(' ; ')}`);
  });

  // ---- language switching: latest request wins (release fix after the 3.0 retest) ----------
  {
    const L = {
      de: { angebot: 'Verkehrsangebot', quellen: 'Datenquellen', abdeckung: 'Netzabdeckung', feed: '05.12.2026' },
      en: { angebot: 'Service supply', quellen: 'Data sources', abdeckung: 'Network coverage', feed: '5 Dec 2026' },
    };
    // full language state of the page; every element must agree with `want`
    const langIssues = async (p, want, view, hashRe) => {
      await p.waitForFunction(([h]) => document.querySelector('#content .ph h1')?.textContent.trim() === h && !document.querySelector('#content').getAttribute('aria-busy'),
        [L[want][view]], { timeout: 15000 }).catch(() => {});
      const s = await p.evaluate(() => ({
        lang: document.documentElement.lang, pressed: document.querySelector('#fLang [aria-pressed="true"]')?.dataset.v,
        title: document.title, h1: document.querySelector('#content .ph h1')?.textContent.trim(),
        sb: document.querySelector('.sb-link[data-id="angebot"]')?.textContent.trim(), nav: document.querySelector('.sb-link[aria-current="page"]')?.dataset.id,
        feed: document.querySelector('.topbar .st b')?.textContent.trim(), stored: localStorage.getItem('ingobility-lang'),
        busy: document.querySelector('#content').getAttribute('aria-busy'), hosts: document.querySelectorAll('#content > .view-host').length, hash: location.hash,
      }));
      const x = L[want], bad = [];
      if (s.lang !== want) bad.push(`html[lang]=${s.lang}`);
      if (s.pressed !== want) bad.push(`button=${s.pressed}`);
      if (s.stored !== want) bad.push(`stored=${s.stored}`);
      if (s.h1 !== x[view]) bad.push(`h1=${s.h1}`);
      if (!s.title.startsWith(x[view])) bad.push(`title=${s.title}`);
      if (s.sb !== x.angebot) bad.push(`sidebar=${s.sb}`);
      if (s.nav !== view) bad.push(`nav=${s.nav}`);
      if (s.feed !== x.feed) bad.push(`date=${s.feed}`);
      if (s.busy) bad.push('busy'); if (s.hosts !== 1) bad.push(`hosts=${s.hosts}`);
      if (hashRe && !hashRe.test(s.hash)) bad.push(`hash=${s.hash}`);
      return bad;
    };
    const fresh = async () => {
      const c = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
      await c.route('**/tile.openstreetmap.org/**', r => r.abort());
      const p = await c.newPage();
      const perr = [];
      p.on('pageerror', e => { if (!/Mapbox error/i.test(e.message)) perr.push(e.message); });
      return { c, p, perr };
    };
    // hold the next response for a dictionary until released
    const hold = async (c, file) => {
      let release, seen;
      const gate = new Promise(r => { release = r; }), started = new Promise(r => { seen = r; });
      await c.route(`**/assets/i18n/${file}`, async r => { seen(); await gate; await r.continue(); });
      return { release, started: Promise.race([started, new Promise((_, f) => setTimeout(() => f(new Error(`no request for ${file}`)), 8000))]) };
    };
    const lopen = async (p, hash) => { await p.goto(`${base}/index.html${hash}`); await p.waitForSelector('#content .ph h1', { timeout: 20000 }); };
    const deliver = async (p, h, file = 'en.json') => { const a = p.waitForResponse(`**/assets/i18n/${file}`); h.release(); await a; await p.waitForTimeout(500); };

    for (let run = 1; run <= 3; run++) {
      await check(`${B}: language race, retest sequence run ${run}: late EN answer after EN → DE with day and district filters`, async () => {
        const { c, p, perr } = await fresh();
        try {
          await lopen(p, '#/angebot?lang=de');
          const h = await hold(c, 'en.json');
          await p.locator('#fLang [data-v=en]').click();
          await h.started;
          await p.locator('#fLang [data-v=de]').click();
          // the filters follow each other without waiting for the re-render (fixed with the filter release fix)
          await p.locator('#fDay [data-v=sonntag]').click();
          await p.locator('#fKreis').selectOption('09186');
          await p.waitForFunction(() => /tag=sonntag/.test(location.hash) && /kreis=09186/.test(location.hash));
          await deliver(p, h);
          let bad = await langIssues(p, 'de', 'angebot', /tag=sonntag.*kreis=09186|kreis=09186.*tag=sonntag/);
          assert(bad.length === 0, `after the late EN answer: ${bad.join(', ')}`);
          await p.evaluate(() => { location.hash = '#/quellen?lang=de'; });
          bad = await langIssues(p, 'de', 'quellen');
          assert(bad.length === 0, `next view: ${bad.join(', ')}`);
          assert(perr.length === 0, perr.join(' | '));
        } finally { await c.close(); }
      });
    }

    await check(`${B}: language race: deep links with ?lang overtake a pending request`, async () => {
      const { c, p } = await fresh();
      try {
        await lopen(p, '#/quellen?lang=de');
        const h = await hold(c, 'en.json');
        await p.evaluate(() => { location.hash = '#/uebersicht?lang=en'; });
        await h.started;
        await p.evaluate(() => { location.hash = '#/angebot?lang=de'; });
        await p.waitForFunction(() => document.querySelector('#content .ph h1')?.textContent.trim() === 'Verkehrsangebot', null, { timeout: 15000 });
        await deliver(p, h);
        let bad = await langIssues(p, 'de', 'angebot');
        assert(bad.length === 0, `late EN after DE deep link: ${bad.join(', ')}`);
        await p.evaluate(() => { location.hash = '#/abdeckung?lang=de'; });
        bad = await langIssues(p, 'de', 'abdeckung');
        assert(bad.length === 0, `next deep link: ${bad.join(', ')}`);
        await p.evaluate(() => { location.hash = '#/quellen?lang=en'; });
        bad = await langIssues(p, 'en', 'quellen');
        assert(bad.length === 0, `explicit EN deep link: ${bad.join(', ')}`);
        // a button click updates the ?lang of the deep link (it would otherwise switch back)
        await p.locator('#fLang [data-v=de]').click();
        bad = await langIssues(p, 'de', 'quellen');
        assert(bad.length === 0 && /lang=de/.test(p.url()) && !/lang=en/.test(p.url()), `button after EN deep link: ${bad.join(', ')} ${p.url()}`);
      } finally { await c.close(); }
    });

    await check(`${B}: language race: many fast switches end with the last choice, also after all late answers`, async () => {
      const { c, p } = await fresh();
      try {
        await lopen(p, '#/angebot?lang=de');
        const h = await hold(c, 'en.json');
        await p.locator('#fLang [data-v=en]').click();
        await h.started;
        for (const v of ['de', 'en', 'de', 'en']) await p.locator(`#fLang [data-v=${v}]`).click();
        await deliver(p, h);
        let bad = await langIssues(p, 'en', 'angebot');
        assert(bad.length === 0, `last choice EN: ${bad.join(', ')}`);
        // EN → DE → EN without delays (DE is the always-loaded fallback dictionary, so a delayed
        // DE answer cannot occur after start-up; the sequence is checked without a delay)
        for (const v of ['de', 'en']) await p.locator(`#fLang [data-v=${v}]`).click();
        bad = await langIssues(p, 'en', 'angebot');
        assert(bad.length === 0, `EN → DE → EN: ${bad.join(', ')}`);
      } finally { await c.close(); }
    });

    await check(`${B}: language race: re-selecting the shown language cancels a pending one`, async () => {
      const { c, p } = await fresh();
      try {
        await lopen(p, '#/quellen?lang=de');
        const h = await hold(c, 'en.json');
        await p.locator('#fLang [data-v=en]').click();
        await h.started;
        await p.locator('#fLang [data-v=de]').click();   // DE is already shown
        await deliver(p, h);
        const bad = await langIssues(p, 'de', 'quellen');
        assert(bad.length === 0, bad.join(', '));
      } finally { await c.close(); }
    });

    await check(`${B}: language race: switch together with a module change`, async () => {
      const { c, p } = await fresh();
      try {
        await lopen(p, '#/angebot?lang=de');
        const h = await hold(c, 'en.json');
        await p.locator('#fLang [data-v=en]').click();
        await h.started;
        // 4.0: Datenquellen is in the project group; opening it does not navigate
        if (!(await p.locator('.sb-link[data-id="quellen"]').isVisible())) await p.locator('#sbProj').click();
        await p.locator('.sb-link[data-id="quellen"]').click();
        await p.waitForFunction(() => document.querySelector('#content .ph h1')?.textContent.trim() === 'Datenquellen', null, { timeout: 15000 });
        await deliver(p, h);
        const bad = await langIssues(p, 'en', 'quellen', /#\/quellen/);
        assert(bad.length === 0, `EN after module change: ${bad.join(', ')}`);
      } finally { await c.close(); }
    });

    await check(`${B}: language: back/forward and reload keep the chosen language`, async () => {
      const { c, p } = await fresh();
      try {
        await lopen(p, '#/quellen?lang=de');
        await p.locator('#fLang [data-v=en]').click();
        let bad = await langIssues(p, 'en', 'quellen');
        assert(bad.length === 0, `switch: ${bad.join(', ')}`);
        await p.locator('.sb-link[data-id="angebot"]').click();
        bad = await langIssues(p, 'en', 'angebot');
        assert(bad.length === 0, `module: ${bad.join(', ')}`);
        await p.goBack();
        bad = await langIssues(p, 'en', 'quellen');
        assert(bad.length === 0, `back: ${bad.join(', ')}`);
        await p.goForward();
        bad = await langIssues(p, 'en', 'angebot');
        assert(bad.length === 0, `forward: ${bad.join(', ')}`);
        await p.reload();
        await p.waitForSelector('#content .ph h1');
        bad = await langIssues(p, 'en', 'angebot');
        assert(bad.length === 0, `reload: ${bad.join(', ')}`);
      } finally { await c.close(); }
    });

    await check(`${B}: language: a failed dictionary request changes nothing and can be retried`, async () => {
      const { c, p } = await fresh();
      try {
        await lopen(p, '#/angebot?lang=de');
        let fail = true;
        await c.route('**/assets/i18n/en.json', r => (fail ? r.fulfill({ status: 503, body: '' }) : r.continue()));
        await p.locator('#fLang [data-v=en]').click();
        await p.waitForTimeout(800);
        let bad = await langIssues(p, 'de', 'angebot');
        assert(bad.length === 0, `after the failure: ${bad.join(', ')}`);
        fail = false;
        await p.locator('#fLang [data-v=en]').click();
        bad = await langIssues(p, 'en', 'angebot');
        assert(bad.length === 0, `retry: ${bad.join(', ')}`);
      } finally { await c.close(); }
    });
  }

  // ---- global filters: fast inputs keep both filters (release fix after the 3.0 decision) ------
  {
    const FILTER_LOG = [];
    const O = JSON.parse(fs.readFileSync(path.join(ROOT, 'oepnv.json'), 'utf8'));
    const nf = new Intl.NumberFormat('de-DE');
    const sunDep = k => nf.format(O.haltestellen.filter(h => !k || h.kreis === k).reduce((a, h) => a + h.dep_sonntag, 0));
    const DAYDE = { werktag: 'Werktag', samstag: 'Samstag', sonntag: 'Sonntag' };
    const KREISDE = { '': '', '09185': 'Landkreis Neuburg-Schrobenhausen', '09186': 'Landkreis Pfaffenhofen a.d.Ilm' };
    const fctx = async (cpu = 1) => {
      const c = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
      await c.route('**/tile.openstreetmap.org/**', r => r.abort());
      const p = await c.newPage();
      // record the two filter inputs: trusted flag and order (both must really be accepted)
      await p.addInitScript(() => {
        window.fEvents = [];
        document.addEventListener('click', e => { const b = e.target.closest('#fDay button[data-v]'); if (b) window.fEvents.push({ k: 'day', v: b.dataset.v, trusted: e.isTrusted }); }, true);
        document.addEventListener('change', e => { if (e.target.id === 'fKreis') window.fEvents.push({ k: 'kreis', v: e.target.value, trusted: e.isTrusted }); }, true);
      });
      if (cpu > 1) { const cdp = await c.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu }); }
      return { c, p };
    };
    const ready = async (p, hash) => {
      await p.goto('about:blank');
      await p.goto(`${base}/index.html${hash}`);
      await p.waitForFunction(() => document.querySelector('#content .ph h1') && !document.querySelector('#content').getAttribute('aria-busy') && document.querySelector('#fDay'), null, { timeout: 20000 });
      await p.evaluate(() => { window.fEvents = []; });
    };
    // URL, active filters, visible filter labels and the displayed data must agree with (day, kreis)
    const filterIssues = async (p, day, kreis, view = 'angebot') => {
      const want = (day !== 'werktag' ? `tag=${day}` : '') + (kreis ? `${day !== 'werktag' ? '&' : ''}kreis=${kreis}` : '');
      await p.waitForFunction(w => location.hash === w && !document.querySelector('#content').getAttribute('aria-busy') && document.querySelector('#content .ph h1'),
        `#/${view}${want ? '?' + want : ''}`, { timeout: 15000 }).catch(() => {});
      await p.waitForTimeout(150);
      const s = await p.evaluate(() => ({
        hash: location.hash, day: document.querySelector('#fDay [aria-pressed="true"]')?.dataset.v, dayLabel: document.querySelector('#fDay [aria-pressed="true"]')?.textContent.trim(),
        kreis: document.querySelector('#fKreis')?.value, kreisLabel: document.querySelector('#fKreis')?.selectedOptions[0]?.textContent.trim(),
        // the answer sentence names the district once (no district chip in the page header any more)
        scope: (document.querySelector('#pageAnswer')?.textContent.match(/^([^:]+):/) || [])[1]?.trim(), subs: [...document.querySelectorAll('#content .card-h .sub')].map(x => x.textContent).join(' | '),
        minis: [...document.querySelectorAll('#content .minis .mini .v')].map(x => x.textContent.trim()), busy: document.querySelector('#content').getAttribute('aria-busy'),
        events: window.fEvents,
      }));
      const bad = [];
      if (s.hash !== `#/${view}${want ? '?' + want : ''}`) bad.push(`hash=${s.hash}`);
      if (s.day !== day || s.dayLabel !== DAYDE[day]) bad.push(`day=${s.day}/${s.dayLabel}`);
      if (s.kreis !== kreis) bad.push(`kreis=${s.kreis}`);
      if (kreis && s.kreisLabel !== KREISDE[kreis]) bad.push(`kreisLabel=${s.kreisLabel}`);
      if (view === 'angebot') {
        if (kreis ? s.scope !== KREISDE[kreis] : s.scope === KREISDE['09186']) bad.push(`scope=${s.scope}`);
        if (!s.subs.includes(`Takt · ${DAYDE[day]}`)) bad.push('day not shown in the headway chart');
        if (s.minis[2] !== sunDep(kreis)) bad.push(`Sunday departures shown ${s.minis[2]}, expected ${sunDep(kreis)}`);
      }
      if (s.busy) bad.push('busy');
      return { bad, s };
    };
    const accepted = (s, n = 2) => s.events.filter(e => e.trusted).length >= n;

    // fast keyboard and mouse sequences, normal and with 4x CPU throttling; inputs that did not both
    // reach the page are counted as "not usable" and never as passed
    const seqs = {
      'day → district (keyboard: Space, Tab, End)': async p => { await p.locator('#fDay [data-v=sonntag]').focus(); for (const k of ['Space', 'Tab', 'End']) await p.keyboard.press(k); },
      'district → day (keyboard: End, Shift+Tab, Space)': async p => { await p.locator('#fKreis').focus(); for (const k of ['End', 'Shift+Tab', 'Space']) await p.keyboard.press(k); },
      'day → district (mouse click, then End on the list)': async p => { const b = await p.locator('#fDay [data-v=sonntag]').boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.locator('#fKreis').press('End'); },
      'district → day (End on the list, then mouse click)': async p => { const b = await p.locator('#fDay [data-v=sonntag]').boundingBox(); await p.locator('#fKreis').press('End'); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); },
    };
    for (const cpu of CR ? [1, 4] : [1]) {               // CPU throttling exists only in Chromium
      for (const [name, run] of Object.entries(seqs)) {
        // up to 12 attempts until 3 usable runs (both trusted inputs reached the page). Attempts in which the
        // redrawn top bar dropped the second input (focus or click on the replaced control) are counted
        // separately as "not usable" and never as passed; at least one usable run per series and three
        // per sequence and browser (both CPU profiles) are required.
        await check(`${B}: fast filter input keeps both filters, ${name}, CPU ${cpu}x`, async () => {
          const { c, p } = await fctx(cpu);
          const fails = []; let usable = 0, notUsable = 0, attempts = 0;
          try {
            while (usable < 3 && attempts < 12) {
              attempts++;
              await ready(p, '#/angebot');
              await run(p);
              const { bad, s } = await filterIssues(p, 'sonntag', '09186');
              const row = { browser: B, sequence: name, cpu, attempt: attempts, usable: accepted(s), preserved: bad.length === 0, issues: bad, hash: s.hash, events: s.events };
              FILTER_LOG.push(row);
              if (!row.usable) { notUsable++; continue; }
              usable++;
              if (bad.length) fails.push(`#${attempts}: ${bad.join(', ')}`);
            }
          } finally { await c.close(); }
          assert(fails.length === 0, `${fails.length}/${usable} usable runs lost a filter: ${fails.join(' ; ')}`);
          assert(usable >= 1, `no usable run in ${attempts} attempts (${notUsable} not usable)`);
        });
      }
    }

    await check(`${B}: several filter changes before the first hashchange are merged (same task)`, async () => {
      const { c, p } = await fctx();
      try {
        const change = async steps => p.evaluate(st => {
          for (const [k, v] of st) {
            if (k === 'day') document.querySelector(`#fDay [data-v=${v}]`).click();
            else { const s = document.querySelector('#fKreis'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }
          }
        }, steps);
        for (const [steps, day, kreis] of [
          [[['day', 'sonntag'], ['kreis', '09186']], 'sonntag', '09186'],
          [[['kreis', '09186'], ['day', 'sonntag']], 'sonntag', '09186'],
          [[['day', 'sonntag'], ['kreis', '09186'], ['day', 'samstag']], 'samstag', '09186'],
          [[['day', 'sonntag'], ['day', 'samstag']], 'samstag', ''],                     // same filter: last input wins
          [[['kreis', '09186'], ['kreis', '09185'], ['day', 'sonntag']], 'sonntag', '09185'],
        ]) {
          await ready(p, '#/angebot');
          await change(steps);
          const { bad } = await filterIssues(p, day, kreis);
          assert(bad.length === 0, `${JSON.stringify(steps)}: ${bad.join(', ')}`);
        }
      } finally { await c.close(); }
    });

    await check(`${B}: resetting single filters, explicit defaults, deep links, reload, back and forward`, async () => {
      const { c, p } = await fctx();
      try {
        await ready(p, '#/angebot?tag=sonntag&kreis=09186');                  // direct deep link
        let r = await filterIssues(p, 'sonntag', '09186'); assert(r.bad.length === 0, `deep link: ${r.bad.join(', ')}`);
        await p.reload(); await p.waitForSelector('#content .ph h1');
        r = await filterIssues(p, 'sonntag', '09186'); assert(r.bad.length === 0, `reload: ${r.bad.join(', ')}`);
        await p.locator('#fKreis').selectOption('');                           // reset only the district
        r = await filterIssues(p, 'sonntag', ''); assert(r.bad.length === 0, `district reset: ${r.bad.join(', ')}`);
        await p.locator('#fKreis').selectOption('09185');
        r = await filterIssues(p, 'sonntag', '09185'); assert(r.bad.length === 0, `district set: ${r.bad.join(', ')}`);
        await p.locator('#fDay [data-v=werktag]').click();                     // reset only the day
        r = await filterIssues(p, 'werktag', '09185'); assert(r.bad.length === 0, `day reset: ${r.bad.join(', ')}`);
        await p.goBack(); r = await filterIssues(p, 'sonntag', '09185'); assert(r.bad.length === 0, `back: ${r.bad.join(', ')}`);
        await p.goBack(); r = await filterIssues(p, 'sonntag', ''); assert(r.bad.length === 0, `back 2: ${r.bad.join(', ')}`);
        await p.goForward(); r = await filterIssues(p, 'sonntag', '09185'); assert(r.bad.length === 0, `forward: ${r.bad.join(', ')}`);
        await p.locator('#fReset').click();                                    // reset both
        r = await filterIssues(p, 'werktag', ''); assert(r.bad.length === 0, `reset all: ${r.bad.join(', ')}`);
        await ready(p, '#/angebot?tag=werktag');                               // explicit default value
        r = await p.evaluate(() => document.querySelector('#fDay [aria-pressed="true"]')?.dataset.v);
        assert(r === 'werktag', `explicit default: ${r}`);
        await p.locator('#fKreis').selectOption('09186');
        r = await filterIssues(p, 'werktag', '09186'); assert(r.bad.length === 0, `after explicit default: ${r.bad.join(', ')}`);
      } finally { await c.close(); }
    });

    await check(`${B}: combined language, filter and module change stays consistent`, async () => {
      const { c, p } = await fctx();
      try {
        await ready(p, '#/angebot?lang=de');
        let release; const gate = new Promise(r => { release = r; });
        await c.route('**/assets/i18n/en.json', async r => { await gate; await r.continue(); });
        await p.locator('#fLang [data-v=en]').click();
        // language pending, then day, district and module without waiting for any re-render
        await p.locator('#fDay [data-v=sonntag]').click();
        await p.locator('#fKreis').selectOption('09186');
        await p.locator('.sb-link[data-id="gemeinden"]').click();
        const arriving = p.waitForResponse('**/assets/i18n/en.json'); release(); await arriving;
        await p.waitForFunction(() => document.querySelector('#content .ph h1')?.textContent.trim() === 'Municipality comparison' && !document.querySelector('#content').getAttribute('aria-busy'), null, { timeout: 15000 })
          .catch(() => {});
        const s = await p.evaluate(() => ({ hash: location.hash, lang: document.documentElement.lang, h1: document.querySelector('#content .ph h1')?.textContent.trim(),
          day: document.querySelector('#fDay [aria-pressed="true"]')?.dataset.v, kreis: document.querySelector('#fKreis')?.value,
          rows: document.querySelectorAll('#gmTable tbody tr[data-k]').length, depHead: [...document.querySelectorAll('#gmTable th')].map(x => x.textContent).join('|') }));
        const n = O.gemeinden.filter(g => g.kreis === '09186').length;
        assert(s.lang === 'en' && s.h1 === 'Municipality comparison', `language/module: ${JSON.stringify(s)}`);
        assert(/#\/gemeinden\?(tag=sonntag&kreis=09186|kreis=09186&tag=sonntag)/.test(s.hash) && s.day === 'sonntag' && s.kreis === '09186', `filters: ${JSON.stringify(s)}`);
        assert(s.rows === n && /Sun/.test(s.depHead), `data: ${s.rows} rows (expected ${n}), headers ${s.depHead}`);
      } finally { await c.close(); }
    });
    await check(`${B}: fast filter input: at least three usable runs per sequence, none lost a filter`, async () => {
      const mine = FILTER_LOG.filter(r => r.browser === B);
      const bad = [];
      for (const name of Object.keys(seqs)) {
        const rows = mine.filter(r => r.sequence === name);
        const usable = rows.filter(r => r.usable);
        if (usable.length < 3) bad.push(`${name}: ${usable.length} usable of ${rows.length}`);
        if (usable.some(r => !r.preserved)) bad.push(`${name}: filter lost`);
      }
      assert(bad.length === 0, bad.join(' ; '));
    });
    if (process.env.FILTER_LOG) {
      const f = process.env.FILTER_LOG;
      const prev = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
      fs.writeFileSync(f, JSON.stringify([...prev, ...FILTER_LOG], null, 1));
    }
  }
  // ---- Reporting Center (3.1) ------------------------------------------------
  {
    const rc = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const rp = await rc.newPage();
    const rerr = [];
    rp.on('pageerror', e => rerr.push(e.message));
    rp.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text()) && !driver(m)) rerr.push(m.text()); });
    const ropen = async hash => { await rp.goto('about:blank'); await rp.goto(`${base}/index.html${hash}`); await rp.waitForSelector('#rpCfg .rp-type', { timeout: 20000 }); };
    const kpiText = async id => rp.evaluate(i => { const c = [...document.querySelectorAll('.rp-kpi')].find(k => k.querySelector('.rp-kpi-l span').textContent === i); return c ? c.querySelector('.rp-kpi-v').textContent : null; }, id);

    await check(`${B}: reporting center offers exactly the three implemented report types`, async () => {
      await ropen('#/berichte');
      await rp.waitForSelector('#rpSheet', { timeout: 20000 });
      const types = await rp.locator('.rp-type').evaluateAll(b => b.map(x => x.dataset.typ));
      assert(types.join() === 'management,kreis,gemeinde', `types ${types}`);
      assert(await rp.locator('#rpTitle').textContent() === 'Managementbericht', 'management report title');
      for (const s of ['.rp-summary li', '.rp-kpi', '.rp-fig svg', '.rp-table', '.rp-rec', '.rp-sources li', '.rp-limits li', '.rp-stands > div'])
        assert(await rp.locator(`#rpSheet ${s}`).count() > 0, `missing ${s}`);
      assert(/unabhängiges Analyse/.test(await rp.locator('.rp-foot').innerText()), 'independence note');
      assert(await rp.locator('.sb-link[data-id="berichte"][aria-current="page"], .sb-link.active[data-id="berichte"]').count() === 1, 'sidebar entry');
    });

    await check(`${B}: area selection builds district and municipality reports`, async () => {
      await rp.locator('.rp-type[data-typ="kreis"]').click();
      await rp.waitForSelector('.rp-empty', { timeout: 10000 });   // no silent default area
      await rp.selectOption('#rpKreis', '09185');
      await rp.waitForFunction(() => document.querySelector('#rpTitle')?.textContent === 'Landkreisbericht' && /Neuburg/.test(document.querySelector('.rp-scope')?.textContent || ''), null, { timeout: 15000 });
      assert(/[#&?]kreis=09185/.test(rp.url()) && /typ=kreis/.test(rp.url()), `url ${rp.url()}`);
      assert(await rp.locator('[data-table="ranking"] tbody tr').count() === 18, 'ranking of 18 municipalities');
      await rp.locator('.rp-type[data-typ="gemeinde"]').click();
      await rp.waitForSelector('#rpGem', { timeout: 10000 });
      await rp.selectOption('#rpGem', '09186152');
      await rp.waitForFunction(() => /Schweitenkirchen/.test(document.querySelector('.rp-scope')?.textContent || ''), null, { timeout: 15000 });
      assert(await kpiText('Versorgungsquote (Mo–Fr)') === '20,2 %', 'municipality coverage rate');
      assert((await kpiText('Fußweg ≤ 10 min (bestätigt–ungeschärfte Obergrenze)')).includes('–'), 'walking range');
    });

    await check(`${B}: day type changes daily figures but keeps the weekday coverage rate`, async () => {
      await ropen('#/berichte');
      await rp.waitForSelector('#rpSheet');
      const q = await kpiText('Versorgungsquote (Mo–Fr)'), d = await kpiText('Haltestellenabfahrten');
      await rp.locator('[data-seg="rpDay"] button[data-v="sonntag"]').click();
      await rp.waitForFunction(() => /Sonntag/.test(document.querySelector('.rp-scope')?.textContent || ''), null, { timeout: 15000 });
      assert(await kpiText('Versorgungsquote (Mo–Fr)') === q, 'coverage rate must stay the weekday value');
      assert(await kpiText('Haltestellenabfahrten') === '15.760' && d === '72.095', `departures ${d} -> ${await kpiText('Haltestellenabfahrten')}`);
      assert(/tag=sonntag/.test(rp.url()), 'day in the URL');
    });

    await check(`${B}: report configuration keeps fast consecutive inputs and keyboard focus`, async () => {
      for (let i = 1; i <= 3; i++) {
        await ropen('#/berichte?typ=kreis');
        await rp.waitForSelector('#rpKreis');
        // area and day type directly after each other, without waiting for the re-render
        await rp.locator('#rpKreis').selectOption('09186');
        await rp.locator('[data-seg="rpDay"] button[data-v="sonntag"]').click();
        await rp.waitForFunction(() => /Pfaffenhofen/.test(document.querySelector('.rp-scope')?.textContent || '') && /Sonntag/.test(document.querySelector('.rp-scope')?.textContent || ''), null, { timeout: 15000 })
          .catch(() => {});
        const st = await rp.evaluate(() => ({ hash: location.hash, scope: document.querySelector('.rp-scope')?.textContent }));
        assert(/kreis=09186/.test(st.hash) && /tag=sonntag/.test(st.hash) && /typ=kreis/.test(st.hash), `run ${i}: ${JSON.stringify(st)}`);
      }
      // keyboard: the district list keeps focus after the report is rebuilt
      await ropen('#/berichte?typ=kreis&kreis=09161');
      await rp.locator('#rpKreis').focus();
      await rp.keyboard.press('End');
      await rp.waitForFunction(() => /kreis=09186/.test(location.hash) && /Pfaffenhofen/.test(document.querySelector('.rp-scope')?.textContent || ''), null, { timeout: 15000 });
      assert(await rp.evaluate(() => document.activeElement?.id) === 'rpKreis', 'focus lost after the area change');
    });

    await check(`${B}: report CSV and JSON exports carry context and configuration`, async () => {
      await ropen('#/berichte?typ=kreis&kreis=09185');
      await rp.waitForSelector('[data-csv="ranking"]');
      const [dl] = await Promise.all([rp.waitForEvent('download'), rp.locator('[data-csv="ranking"]').click()]);
      assert(dl.suggestedFilename() === 'ingobility_bericht_kreis_ranking.csv', dl.suggestedFilename());
      const csv = fs.readFileSync(await dl.path(), 'utf8').replace(/^\uFEFF/, '').split('\r\n');
      assert(csv.length === 19, `rows ${csv.length}`);
      for (const h of ['Gemeinde', 'Fahrplanstand', 'Bevölkerungsstand', 'Hinweis']) assert(csv[0].includes(h), `CSV header lacks ${h}`);
      const [dj] = await Promise.all([rp.waitForEvent('download'), rp.locator('#rpJson').click()]);
      const j = JSON.parse(fs.readFileSync(await dj.path(), 'utf8'));
      assert(j.format === 'ingobility-report' && j.config.kreis === '09185' && j.tables.length === 3 && j.stands.census === '2022-05-15', 'report JSON');
      const [dt] = await Promise.all([rp.waitForEvent('download'), rp.locator('#rpTables').click()]);
      const w = JSON.parse(fs.readFileSync(await dt.path(), 'utf8'));
      assert(w.format === 'ingobility-report-tables' && w.sheets.length === 3 && w.sheets.every(s => s.columns.length && s.rows.length), 'table interface');
    });

    await check(`${B}: print layout shows only the A4 report`, async () => {
      await ropen('#/berichte?typ=gemeinde&gem=09186152');
      await rp.waitForSelector('#rpSheet');
      await rp.emulateMedia({ media: 'print' });
      for (const s of ['.sidebar', '.topbar', '.rp-config', '.rp-csv', '.ph'])
        assert(!(await rp.locator(s).first().isVisible()), `${s} visible in print`);
      assert(await rp.locator('#rpSheet').isVisible(), 'report hidden in print');
      // the report logo owns its gradient (the sidebar logo is hidden in print)
      assert(await rp.locator('.rp-brand svg #lg-rp').count() === 1, 'report logo gradient');
      await rp.emulateMedia({ media: 'screen' });
    });

    await check(`${B}: reporting center in English`, async () => {
      await ropen('#/berichte?typ=kreis&kreis=09161&lang=en');
      await rp.waitForFunction(() => document.querySelector('#rpTitle')?.textContent === 'Independent city report', null, { timeout: 15000 });
      const txt = await rp.locator('#rpSheet').innerText();
      assert(/Executive summary/.test(txt) && /Review recommendations/.test(txt) && /2022 census/.test(txt), 'English sections');
      assert(!/Versorgungsquote|Einwohner \(/.test(txt.replace(/Fahrplandaten:.*|Einwohner:.*|Einwohner im Gitter:.*|Grenzwerte:.*|Fußwegnetz:.*|Datenqualität:.*/g, '')), 'German text left in the English report');
    });

    // state contract (3.0 release fix): a report input after a newer module change does not pull the user
    // back into the report; configuration changes keep an explicit ?lang= and the global filters
    await check(`${B}: report configuration follows the desired state (module change wins, lang kept)`, async () => {
      await ropen('#/berichte?typ=kreis&kreis=09185&lang=de');
      await rp.waitForSelector('#rpSheet');
      await rp.evaluate(() => { document.querySelector('.sb-link[data-id="gemeinden"]').click(); document.querySelector('[data-seg="rpDay"] button[data-v="sonntag"]').click(); });
      await rp.waitForFunction(() => document.querySelector('#content .ph h1')?.textContent.trim() === 'Gemeindevergleich' && !document.querySelector('#content').getAttribute('aria-busy'), null, { timeout: 15000 });
      await rp.waitForTimeout(300);
      let h = await rp.evaluate(() => location.hash);
      assert(/^#\/gemeinden\?/.test(h) && /kreis=09185/.test(h) && /lang=de/.test(h) && !/typ=/.test(h), `module change lost: ${h}`);
      await ropen('#/berichte?typ=kreis&kreis=09185&lang=de');
      await rp.locator('[data-seg="rpDay"] button[data-v="samstag"]').click();
      await rp.waitForFunction(() => /Samstag/.test(document.querySelector('.rp-scope')?.textContent || ''), null, { timeout: 15000 });
      h = await rp.evaluate(() => location.hash);
      assert(/typ=kreis/.test(h) && /kreis=09185/.test(h) && /tag=samstag/.test(h) && /lang=de/.test(h), `report configuration: ${h}`);
    });

    await check(`${B}: invalid report links show an error instead of another report`, async () => {
      await ropen('#/berichte?typ=linien');
      await rp.waitForSelector('#rpPreview .errbox', { timeout: 10000 });
      assert(await rp.locator('#rpSheet').count() === 0, 'a report was built for a planned type');
      await ropen('#/berichte?typ=gemeinde&gem=99999999');
      await rp.waitForSelector('#rpPreview .errbox', { timeout: 10000 });
      assert(await rp.locator('#rpSheet').count() === 0, 'a report was built for an unknown municipality');
    });
    assert(rerr.length === 0, `reporting page errors: ${rerr.join(' | ')}`);
    await rc.close();
  }

  await check(`${B}: missing walking results are reported, not shown as zero`, async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await c.route('**/acc/acc.json*', r => r.fulfill({ status: 404, body: '' }));
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/berichte?typ=gemeinde&gem=09186152`);
    await p.waitForSelector('#rpSheet', { timeout: 20000 });
    const txt = await p.locator('#rpSheet').innerText();
    assert(/acc\/acc\.json/.test(txt) && /Keine Fußwegergebnisse verfügbar/.test(txt), 'missing-data notice');
    assert(!/Fußweg ≤ 10 min \(bestätigt–ungeschärfte Obergrenze\)\s*\n\s*0/.test(txt), 'walking shown as zero');
    await c.close();
  });

  // ---- Multi-Source Validation Center (3.4) ----------------------------------------------------
  {
    const mc = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'de-DE' });
    await mc.route('**/tile.openstreetmap.org/**', r => r.abort());
    const mp = await mc.newPage();
    const merr = [];
    mp.on('pageerror', e => merr.push(e.message));
    mp.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text()) && !driver(m)) merr.push(m.text()); });
    const mopen = async hash => { await mp.goto('about:blank'); await mp.goto(`${base}/index.html${hash}`); await mp.waitForSelector('#msvTab', { timeout: 20000 }); await mp.waitForFunction(() => !document.querySelector('#content').getAttribute('aria-busy')); };
    const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/modules.json'))).version;
    const target = JSON.parse(fs.readFileSync(path.join(ROOT, '../tests/foundation/msv-versions.json')))[version];
    const direct = version === '4.0.0-rc.2';
    const total = target.findings.toLocaleString('de-DE');
    const tabText = async () => mp.locator('#msvTab').innerText();

    await check(`${B}: source validation overview shows the pilot figures without a score`, async () => {
      await mopen('#/quellenabgleich');
      assert(await mp.locator('#msvTabs [role="tab"]').count() === 7, 'seven sections');
      const txt = await tabText();
      for (const s of [String(target.comparisons), '06.12.2026 – 19.12.2026', target.unresolved.toLocaleString('de-DE')]) assert(txt.includes(s), `overview lacks ${s}`);
      const labels = await mp.locator('#msvTab .kpi .lbl').allInnerTexts();
      assert(labels.length === 6 && !labels.some(l => /score|quote|ampel/i.test(l)), `no score tile: ${labels.join(' | ')}`);
      assert(await mp.locator('#fDay, #fKreis').count() === 0, 'global filters do not apply to the six analysis days');
      assert(await mp.locator('.sb-link[data-id="quellenabgleich"][aria-current="page"]').count() === 1, 'sidebar entry');
    });

    await check(`${B}: source validation case studies (Neuburg-Schrobenhausen, line 664) in German and English`, async () => {
      await mopen('#/quellenabgleich?tab=neuburg');
      let txt = await tabText();
      for (const s of ['155', '121', '34', '78,1 %', 'Omnibus2', 'Was er nicht belegt']) assert(txt.includes(s), `Neuburg lacks ${s}`);
      await mopen('#/quellenabgleich?tab=line664');
      txt = await tabText();
      assert(await mp.locator('#msv664 tbody tr').count() === 8, '664 rows');
      assert(/unbekannt/.test(txt) && /mvv-19-664-2_3/.test(txt), 'unknown departures and route id change');
      await mopen('#/quellenabgleich?tab=neuburg&lang=en');
      await mp.waitForFunction(() => document.documentElement.lang === 'en' && /Recovery rate/.test(document.querySelector('#msvTab')?.innerText || ''), null, { timeout: 15000 });
      txt = await tabText();
      assert(txt.includes('78.1%') && /What it does not evidence/.test(txt), 'English case study');
    });

    await check(`${B}: source validation review log filters, drilldown and CSV/JSON export`, async () => {
      await mopen('#/quellenabgleich?tab=protocol&lang=de');
      await mp.locator('#msvRule').selectOption('AGENCY_ID_MIGRATION_SUSPECTED');
      await mp.waitForFunction(() => /rule=AGENCY_ID_MIGRATION_SUSPECTED/.test(location.hash) && document.querySelectorAll('#msvProt tbody tr[data-k]').length === 2, null, { timeout: 10000 });
      assert(/lang=de/.test(await mp.evaluate(() => location.hash)), 'explicit language kept in the URL');
      assert((await tabText()).includes('2 von ' + total), 'count of represented findings');
      await mp.locator('#msvProt tbody tr[data-k]').first().click();
      await mp.waitForFunction(() => /sel=f\d+/.test(location.hash) && /denominator/.test(document.querySelector('#msvDet')?.innerText || ''), null, { timeout: 10000 });
      const [dc] = await Promise.all([mp.waitForEvent('download'), mp.locator('#msvProt [data-csv]').click()]);
      assert(dc.suggestedFilename() === 'ingobility_msv_pruefprotokoll.csv', dc.suggestedFilename());
      const csv = fs.readFileSync(await dc.path(), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
      assert(csv.length === 3 && /Evidenz/.test(csv[0]) && /rule_id/.test(csv[0]), `CSV ${csv.length}: ${csv[0]}`);
      const [dj] = await Promise.all([mp.waitForEvent('download'), mp.locator('#msvJson').click()]);
      const j = JSON.parse(fs.readFileSync(await dj.path(), 'utf8'));
      assert(j.format === 'ingobility-msv-protocol/1' && j.findings_represented === 2 && j.filters.rule === 'AGENCY_ID_MIGRATION_SUSPECTED', 'JSON export');
    });

    await check(`${B}: source validation keeps the state contract (deep link, module change, language, back)`, async () => {
      await mopen('#/quellenabgleich?tab=protocol&rule=CALENDAR_CUTOFF&lang=en');
      await mp.waitForFunction(n => document.documentElement.lang === 'en' && document.querySelectorAll('#msvProt tbody tr[data-k]').length === n, target.calendar, { timeout: 15000 });
      assert(await mp.locator('#msvTabs [data-tab="protocol"][aria-selected="true"]').count() === 1, 'deep-linked tab');
      // a filter change and a module link before the first hashchange: the module wins, local params stay behind
      await mp.evaluate(() => { const s = document.querySelector('#msvSrc'); s.value = 'avv'; s.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.sb-link[data-id="quellen"]').click(); });
      await mp.waitForFunction(() => document.querySelector('#content .ph h1')?.textContent.trim() === 'Data sources' && !document.querySelector('#content').getAttribute('aria-busy'), null, { timeout: 15000 });
      const h = await mp.evaluate(() => location.hash);
      assert(/^#\/quellen\?lang=en$/.test(h), `module change: ${h}`);
      await mp.goBack();
      await mp.waitForSelector('#msvProt', { timeout: 15000 });
      const back = await mp.evaluate(() => location.hash);
      assert(/tab=protocol/.test(back) && /lang=en/.test(back), `back: ${back}`);
    });

    await check(`${B}: source validation tabs follow the keyboard (arrows) and the URL`, async () => {
      await mopen('#/quellenabgleich');
      await mp.locator('#msvTabs [data-tab="overview"]').focus();
      await mp.keyboard.press('ArrowRight');
      await mp.waitForFunction(() => /tab=sources/.test(location.hash) && document.querySelector('#msvMx tbody tr'), null, { timeout: 10000 });
      assert(await mp.evaluate(() => document.activeElement?.dataset.tab) === 'sources', 'focus on the selected tab');
      assert(await mp.locator('#msvMx tbody tr').count() === target.comparisons, 'comparison pairs');
    });

    await check(`${B}: source validation licence card, attribution links and licence metadata in exports (DE, EN, mobile)`, async () => {
      await mopen('#/quellenabgleich?tab=method&lang=de');
      let card = await mp.locator('#msvTab .card').first().innerText();
      for (const s of ['Lizenz und Namensnennung', target.license, 'Nicht monetarisiertes', ...(direct ? ['Offene Lizenzfrage', 'INVG'] : []), 'DELFI e.V.', 'gtfs.de', 'Münchner Verkehrs- und Tarifverbund', 'Augsburger Verkehrs- und Tarifverbund'])
        assert(card.includes(s), `licence card DE lacks ${s}`);
      const links = await mp.locator('#msvTab .card').first().locator('a[href^="https://"]').evaluateAll(a => a.map(x => [x.getAttribute('href'), x.target, x.rel]));
      assert(links.some(([h]) => h === 'https://www.vgi.de/Nutzungsbedingungen_GTFS') === direct && links.length >= 10, `licence links ${links.length}`);
      assert(links.every(([, tg, rel]) => tg === '_blank' && /noopener/.test(rel)), 'external links open safely');
      assert((await mp.locator('#msvTab').innerText()).includes(target.license), 'licence visible');
      const [dc] = await Promise.all([mp.waitForEvent('download'), mp.locator('#msvReg [data-csv]').click()]);
      const csv = fs.readFileSync(await dc.path(), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
      assert(csv.length === target.sources + 1 && /Lizenz der Vergleichsdaten/.test(csv[0]) && /Namensnennung/.test(csv[0]) && csv.slice(1).every(l => l.includes(target.license)), `register CSV: ${csv[0]}`);
      await mopen('#/quellenabgleich?tab=protocol&lang=de');
      assert((await tabText()).includes(total + ' von ' + total), 'all findings represented');
      const [dj] = await Promise.all([mp.waitForEvent('download'), mp.locator('#msvJson').click()]);
      const j = JSON.parse(fs.readFileSync(await dj.path(), 'utf8'));
      assert(j.findings_represented === target.findings && j.licence && j.licence.dataset === target.license && j.licence.attributions.length === target.sources && j.licence.attributions.some(a => a.source === 'vgi') === direct && /keine Einnahmen/.test(j.licence.not_monetised), 'JSON licence metadata');
      await mopen('#/quellenabgleich?tab=method&lang=en');
      await mp.waitForFunction(() => document.documentElement.lang === 'en' && /Licence and attribution/.test(document.querySelector('#msvTab')?.innerText || ''), null, { timeout: 15000 });
      card = await mp.locator('#msvTab .card').first().innerText();
      for (const s of ['Licence and attribution', 'Non-monetised', direct ? 'Open licensing question' : target.license, 'licence and terms']) assert(card.includes(s), `licence card EN lacks ${s}`);
      await mp.setViewportSize({ width: 390, height: 844 });
      await mopen('#/quellenabgleich?tab=method&lang=de');
      const w = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(w <= 1 && await mp.locator('#msvTab .card').first().isVisible(), `mobile overflow ${w}px`);
      await mp.setViewportSize({ width: 1440, height: 900 });
    });

    await check(`${B}: missing source validation export shows an error with the export command`, async () => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await c.route('**/msv/msv.json*', r => r.fulfill({ status: 404, body: '' }));
      const p = await c.newPage();
      await p.goto(`${base}/index.html#/quellenabgleich`);
      await p.waitForSelector('#msvBody .errbox', { timeout: 20000 });
      assert(/msv_export\.py/.test(await p.locator('#msvBody').innerText()), 'export command');
      await c.close();
    });
    assert(merr.length === 0, `source validation page errors: ${merr.join(' | ')}`);
    await mc.close();
  }

  // ---- state consistency: desired state (URL) against rendered state (release fix after the filter retest) ----
  // P1-A: a module link used right after a filter change lost the filter (link built from the rendered state).
  // P1-B: a filter change while an EN deep link loaded dropped ?lang=, and the late dictionary was applied
  // without a re-render (dictionary EN, page DE). Every check compares URL, active filters, requested and
  // active language, visible texts and the displayed data. Inputs that did not reach the page as trusted
  // events are counted as not usable and never as passed.
  {
    const STATE_LOG = [];
    const O = JSON.parse(fs.readFileSync(path.join(ROOT, 'oepnv.json'), 'utf8'));
    const nGem = k => O.gemeinden.filter(g => !k || g.kreis === k).length;
    const H1 = { de: { angebot: 'Verkehrsangebot', gemeinden: 'Gemeindevergleich' }, en: { angebot: 'Service supply', gemeinden: 'Municipality comparison' } };
    const sctx = async (cpu = 1) => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'de-DE' });
      await c.route('**/tile.openstreetmap.org/**', r => r.abort());
      const p = await c.newPage();
      const perr = [];
      p.on('pageerror', e => { if (!/Mapbox error/i.test(e.message)) perr.push(e.message); });
      await p.addInitScript(() => {
        window.inputs = [];
        const log = (k, v, e) => window.inputs.push({ k, v, trusted: e.isTrusted, hash: location.hash, t: Math.round(performance.now()) });
        document.addEventListener('click', e => {
          const b = e.target.closest && e.target.closest('#fDay button[data-v], #fLang button[data-v], [data-seg=svc] button[data-v], a.sb-link, #fReset');
          if (!b) return;
          const k = b.closest('#fDay') ? 'day' : b.closest('#fLang') ? 'lang' : b.closest('[data-seg]') ? 'svc' : b.id === 'fReset' ? 'reset' : 'module';
          log(k, b.dataset.v || b.dataset.id || '', e);
        }, true);
        document.addEventListener('change', e => { if (e.target.id === 'fKreis') log('kreis', e.target.value, e); }, true);
      });
      if (cpu > 1) { const cdp = await c.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu }); }
      return { c, p, perr };
    };
    // every attempt starts like a fresh German browser context (no stored language choice)
    const sready = async (p, hash) => {
      await p.goto(`${base}/assets/modules.json`);
      await p.evaluate(() => localStorage.clear());
      await p.goto(`${base}/index.html${hash}`);
      await p.waitForFunction(() => document.querySelector('#content .ph h1') && !document.querySelector('#content').getAttribute('aria-busy') && document.querySelector('#fDay'), null, { timeout: 20000 });
      await p.evaluate(() => { window.inputs = []; });
    };
    // hold the next responses for a file until released
    const shold = async (c, glob) => {
      let release, seen;
      const gate = new Promise(r => { release = r; }), started = new Promise(r => { seen = r; });
      await c.route(glob, async r => { seen(); await gate; await r.continue(); });
      const st = Promise.race([started, new Promise((_, f) => setTimeout(() => f(new Error(`no request for ${glob}`)), 8000))]);
      st.catch(() => {});                // reported where awaited, never as an unhandled rejection
      return { release, started: st };
    };
    const center = async (p, sel) => { const b = await p.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    // want: { view, day, kreis, lang, explicit (true: URL carries lang=<lang>, false: no lang), svc }
    const stateIssues = async (p, want) => {
      await p.waitForFunction(w => {
        const h1 = document.querySelector('#content .ph h1')?.textContent.trim();
        return location.hash.startsWith(`#/${w.view}`) && h1 === w.h1 && !document.querySelector('#content').getAttribute('aria-busy') && document.documentElement.lang === w.lang;
      }, { ...want, h1: H1[want.lang][want.view] }, { timeout: 15000 }).catch(() => {});
      await p.waitForTimeout(200);
      const s = await p.evaluate(async w => {
        const i18n = await import(new URL('assets/js/core/i18n.js', location.href));
        const q = x => document.querySelector(x);
        return {
          hash: location.hash, dict: i18n.lang(), requested: i18n.requestedLang(), html: document.documentElement.lang,
          stored: localStorage.getItem('ingobility-lang'), pressedLang: q('#fLang [aria-pressed="true"]')?.dataset.v,
          day: q('#fDay [aria-pressed="true"]')?.dataset.v, kreis: q('#fKreis')?.value, nav: q('.sb-link[aria-current="page"]')?.dataset.id,
          navLabel: q('.sb-link[aria-current="page"] .lbl')?.textContent.trim(), expectedNav: i18n.t(`nav.${w.view}`),
          title: document.title, h1: q('#content .ph h1')?.textContent.trim(), skip: q('#skip')?.textContent.trim(), expectedSkip: i18n.t('nav.skip'),
          busy: q('#content').getAttribute('aria-busy'), hosts: document.querySelectorAll('#content > .view-host').length,
          rows: document.querySelectorAll('#gmTable tbody tr[data-k]').length, heads: [...document.querySelectorAll('#gmTable thead th')].map(x => x.textContent.trim()),
          dayShort: ['werktag', 'samstag', 'sonntag'].map(d => i18n.t(`dayShort.${d}`)),
          subs: [...document.querySelectorAll('#content .card-h .sub')].map(x => x.textContent).join(' | '), caption: i18n.t('ag.takt.s', { day: i18n.t(`day.${w.day}`) }),
          svc: q('[data-seg=svc] [aria-pressed="true"]')?.dataset.v, inputs: window.inputs,
        };
      }, want);
      const u = new URLSearchParams(s.hash.split('?')[1] || '');
      const bad = [];
      if (!s.hash.startsWith(`#/${want.view}`)) bad.push(`view in URL ${s.hash}`);
      if ((u.get('tag') || 'werktag') !== want.day || (u.get('kreis') || '') !== want.kreis) bad.push(`filters in URL ${s.hash}`);
      if (want.explicit === true && u.get('lang') !== want.lang) bad.push(`lang in URL ${s.hash}`);
      if (want.explicit === false && u.has('lang')) bad.push(`unexpected lang in URL ${s.hash}`);
      if (want.svc !== undefined && (u.get('svc') || '') !== want.svc) bad.push(`svc in URL ${s.hash}`);
      if (s.day !== want.day) bad.push(`day button ${s.day}`);
      if (s.kreis !== want.kreis) bad.push(`district list ${s.kreis}`);
      for (const k of ['dict', 'requested', 'html', 'stored', 'pressedLang']) if (s[k] !== want.lang) bad.push(`${k}=${s[k]}`);
      if (s.nav !== want.view || s.navLabel !== s.expectedNav) bad.push(`navigation ${s.nav}/${s.navLabel}`);
      if (s.h1 !== H1[want.lang][want.view] || !s.title.startsWith(H1[want.lang][want.view])) bad.push(`h1/title ${s.h1}/${s.title}`);
      if (s.skip !== s.expectedSkip) bad.push(`skip link ${s.skip}`);
      if (s.busy || s.hosts !== 1) bad.push(`busy=${s.busy} hosts=${s.hosts}`);
      if (want.view === 'gemeinden') {
        if (s.rows !== nGem(want.kreis)) bad.push(`${s.rows} municipalities, expected ${nGem(want.kreis)}`);
        // columns that follow the day filter (the weekday-only columns carry the day in brackets)
        const di = ['werktag', 'samstag', 'sonntag'].indexOf(want.day);
        const dayCols = s.heads.filter(h => !/\(.*\)/.test(h) && s.dayShort.some(d => h.includes(d)));
        if (dayCols.length < 2 || dayCols.some(h => !h.includes(s.dayShort[di]))) bad.push(`day columns ${dayCols.join('|')}`);
      }
      if (want.view === 'angebot' && !s.subs.includes(s.caption)) bad.push(`headway caption without "${s.caption}"`);
      if (want.svc !== undefined && (s.svc || 'per1000') !== (want.svc || 'per1000')) bad.push(`svc button ${s.svc}`);
      return { bad, s };
    };
    const trusted = (s, n) => s.inputs.filter(e => e.trusted).length >= n;
    // repeat a real-input sequence until `need` usable runs; every usable run must keep the full state
    const series = async (name, { cpu = 1, start = '#/angebot', need = 2, max = 6, inputs = 2, setup, run, want, after }) => {
      const { c, p, perr } = await sctx(cpu);
      const fails = []; let usable = 0, attempts = 0;
      try {
        while (usable < need && attempts < max) {
          attempts++;
          if (setup) await setup(c, p, 'before');
          await sready(p, start);
          const ctl = setup ? await setup(c, p, 'ready') : {};
          await run(p, ctl || {});
          const { bad, s } = await stateIssues(p, want);
          const ok = trusted(s, inputs);
          STATE_LOG.push({ browser: B, name, cpu, attempt: attempts, usable: ok, preserved: bad.length === 0, issues: bad, hash: s.hash, inputs: s.inputs });
          if (!ok) continue;
          usable++;
          if (bad.length) fails.push(`#${attempts}: ${bad.join(', ')}`);
          else if (after) { const more = await after(p); if (more.length) fails.push(`#${attempts} afterwards: ${more.join(', ')}`); }
          if (setup) await setup(c, p, 'after');
        }
      } finally { await c.close(); }
      assert(fails.length === 0, `${fails.length}/${usable} usable runs inconsistent: ${fails.join(' ; ')}`);
      assert(usable >= 1, `no usable run in ${attempts} attempts`);
      assert(perr.length === 0, `page errors: ${perr.join(' | ')}`);
    };
    // delayed EN dictionary for one attempt (routes are removed again after the attempt)
    const enHeld = async (c, p, phase) => {
      if (phase === 'before') { await c.unrouteAll({ behavior: 'ignoreErrors' }); await c.route('**/tile.openstreetmap.org/**', r => r.abort()); return; }
      if (phase === 'ready') return shold(c, '**/assets/i18n/en.json');
    };
    // release the held dictionary; if the language input never reached the page there is no request, the
    // attempt then counts as not usable (trusted inputs) instead of failing here
    const releaseEN = async (p, ctl) => {
      const asked = await ctl.started.then(() => true, () => false);
      const a = asked ? p.waitForResponse('**/assets/i18n/en.json') : null;
      ctl.release(); if (a) await a;
    };

    // P1-A, exact retest procedure: pointer already on "Gemeindevergleich", Space on Sunday / End on the
    // district list, then the click. Also back, forward and reload afterwards.
    for (const cpu of CR ? [1, 4] : [1]) {               // CPU throttling exists only in Chromium
      for (const [kind, focus, key, want] of [
        ['day', '#fDay [data-v=sonntag]', 'Space', { view: 'gemeinden', day: 'sonntag', kreis: '', lang: 'de', explicit: false }],
        ['district', '#fKreis', 'End', { view: 'gemeinden', day: 'werktag', kreis: '09186', lang: 'de', explicit: false }],
      ]) {
        await check(`${B}: state: module link right after a ${kind} change keeps the filter (pointer on the link), CPU ${cpu}x`, () => series(`P1-A ${kind}`, {
          cpu, need: 3,
          run: async p => { const [x, y] = await center(p, '.sb-link[data-id="gemeinden"]'); await p.mouse.move(x, y); await p.locator(focus).focus(); await p.keyboard.press(key); await p.mouse.click(x, y); },
          want,
          after: async p => {
            const bad = [];
            await p.goBack();
            let r = await stateIssues(p, { ...want, view: 'angebot' }); if (r.bad.length) bad.push(`back: ${r.bad.join(', ')}`);
            await p.goForward();
            r = await stateIssues(p, want); if (r.bad.length) bad.push(`forward: ${r.bad.join(', ')}`);
            await p.reload();
            r = await stateIssues(p, want); if (r.bad.length) bad.push(`reload: ${r.bad.join(', ')}`);
            return bad;
          },
        }));
      }
    }

    // P1-B, exact retest procedure: EN deep link in the open app while en.json is held, Sunday clicked,
    // then the dictionary released. The shared URL must still open in English in a fresh German context.
    await check(`${B}: state: filter change while an EN deep link loads ends fully in English, link keeps lang=en`, async () => {
      const want = { view: 'gemeinden', day: 'sonntag', kreis: '09186', lang: 'en', explicit: true };
      await series('P1-B', {
        need: 3, inputs: 1, setup: enHeld,
        run: async (p, ctl) => {
          await p.evaluate(() => { location.hash = '#/gemeinden?lang=en&kreis=09186'; });
          await ctl.started;
          await p.locator('#fDay [data-v=sonntag]').click();
          await releaseEN(p, ctl);
        },
        want,
        after: async p => {
          const link = p.url();
          const { c, p: q } = await sctx();
          try {
            await q.goto(link);
            const r = await stateIssues(q, want);
            return r.bad.map(b => `shared link: ${b}`);
          } finally { await c.close(); }
        },
      });
    });

    // the eleven combinations of the state matrix with real mouse and keyboard input
    const click = async (p, sel) => { const [x, y] = await center(p, sel); await p.mouse.click(x, y); };
    const MATRIX = [
      ['day → district', { run: async p => { await p.locator('#fDay [data-v=sonntag]').focus(); for (const k of ['Space', 'Tab', 'End']) await p.keyboard.press(k); },
        want: { view: 'angebot', day: 'sonntag', kreis: '09186', lang: 'de', explicit: false } }],
      ['district → day', { run: async p => { await p.locator('#fKreis').focus(); for (const k of ['End', 'Shift+Tab', 'Space']) await p.keyboard.press(k); },
        want: { view: 'angebot', day: 'sonntag', kreis: '09186', lang: 'de', explicit: false } }],
      ['day → module', { run: async p => { const l = await center(p, '.sb-link[data-id="gemeinden"]'); await click(p, '#fDay [data-v=samstag]'); await p.mouse.click(...l); },
        want: { view: 'gemeinden', day: 'samstag', kreis: '', lang: 'de', explicit: false } }],
      ['district → module', { run: async p => { const l = await center(p, '.sb-link[data-id="gemeinden"]'); await p.locator('#fKreis').focus(); await p.keyboard.press('End'); await p.mouse.click(...l); },
        want: { view: 'gemeinden', day: 'werktag', kreis: '09186', lang: 'de', explicit: false } }],
      ['module → global filter', { run: async p => { const d = await center(p, '#fDay [data-v=sonntag]'); await click(p, '.sb-link[data-id="gemeinden"]'); await p.mouse.click(...d); },
        want: { view: 'gemeinden', day: 'sonntag', kreis: '', lang: 'de', explicit: false } }],
      ['global filter → local parameter', { run: async p => { const v = await center(p, '[data-seg=svc] button[data-v=abs]'); await click(p, '#fDay [data-v=sonntag]'); await p.mouse.click(...v); },
        want: { view: 'angebot', day: 'sonntag', kreis: '', lang: 'de', explicit: false, svc: 'abs' } }],
      ['local parameter → global filter', { run: async p => { const d = await center(p, '#fDay [data-v=sonntag]'); await click(p, '[data-seg=svc] button[data-v=abs]'); await p.mouse.click(...d); },
        want: { view: 'angebot', day: 'sonntag', kreis: '', lang: 'de', explicit: false, svc: 'abs' } }],
      ['language → global filter', { start: '#/angebot?lang=de', setup: enHeld, inputs: 2,
        run: async (p, ctl) => { await click(p, '#fLang [data-v=en]'); await ctl.started; await click(p, '#fDay [data-v=sonntag]'); await releaseEN(p, ctl); },
        want: { view: 'angebot', day: 'sonntag', kreis: '', lang: 'en', explicit: true } }],
      ['global filter → language', { setup: enHeld,
        run: async (p, ctl) => { const e = await center(p, '#fLang [data-v=en]'); await click(p, '#fDay [data-v=sonntag]'); await p.mouse.click(...e); await releaseEN(p, ctl); },
        want: { view: 'angebot', day: 'sonntag', kreis: '', lang: 'en', explicit: false } }],
      ['language → module', { setup: enHeld,
        run: async (p, ctl) => { const l = await center(p, '.sb-link[data-id="gemeinden"]'); await click(p, '#fLang [data-v=en]'); await p.mouse.click(...l); await releaseEN(p, ctl); },
        want: { view: 'gemeinden', day: 'werktag', kreis: '', lang: 'en', explicit: false } }],
      ['module → language', { start: '#/angebot?lang=de&kreis=09186', setup: enHeld,
        run: async (p, ctl) => { const e = await center(p, '#fLang [data-v=en]'); await click(p, '.sb-link[data-id="gemeinden"]'); await p.mouse.click(...e); await releaseEN(p, ctl); },
        want: { view: 'gemeinden', day: 'werktag', kreis: '09186', lang: 'en', explicit: true } }],
    ];
    for (const [name, spec] of MATRIX) await check(`${B}: state matrix: ${name}`, () => series(name, spec));

    // several actions inside one task, i.e. certainly before the first hashchange (links and go())
    await check(`${B}: state: several actions before the first hashchange (filters, link, go(), language)`, async () => {
      const { c, p, perr } = await sctx();
      try {
        const cases = [
          [async () => p.evaluate(() => { document.querySelector('#fDay [data-v=sonntag]').click(); const s = document.querySelector('#fKreis'); s.value = '09186'; s.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.sb-link[data-id="gemeinden"]').click(); }),
            { view: 'gemeinden', day: 'sonntag', kreis: '09186', lang: 'de', explicit: false }],
          [async () => p.evaluate(async () => { const st = await import(new URL('assets/js/core/state.js', location.href)); st.setGlobal({ day: 'samstag' }); st.setGlobal({ day: 'sonntag' }); st.go('gemeinden'); }),
            { view: 'gemeinden', day: 'sonntag', kreis: '', lang: 'de', explicit: false }],
          // Firefox follows a scripted link click in its own task: there the filter comes right after that task
          [async () => p.evaluate(async ff => {
            document.querySelector('.sb-link[data-id="gemeinden"]').click();
            for (let i = 0; ff && i < 200 && !location.hash.startsWith('#/gemeinden'); i++) await new Promise(r => setTimeout(r));
            document.querySelector('#fDay [data-v=sonntag]').click();
          }, FF),
            { view: 'gemeinden', day: 'sonntag', kreis: '', lang: 'de', explicit: false }],
          [async () => p.evaluate(async () => { const st = await import(new URL('assets/js/core/state.js', location.href)); st.setGlobal({ kreis: '09186' }); st.setGlobal({ kreis: '' }); document.querySelector('.sb-link[data-id="gemeinden"]').click(); }),
            { view: 'gemeinden', day: 'werktag', kreis: '', lang: 'de', explicit: false }],
        ];
        for (const [i, [act, want]] of cases.entries()) {
          await sready(p, '#/angebot');
          await act();
          const { bad } = await stateIssues(p, want);
          assert(bad.length === 0, `case ${i + 1}: ${bad.join(', ')}`);
        }
        // language, filter and module in one task with a held dictionary
        const h = await shold(c, '**/assets/i18n/en.json');
        await sready(p, '#/angebot?lang=de');
        await p.evaluate(() => { document.querySelector('#fLang [data-v=en]').click(); document.querySelector('#fDay [data-v=sonntag]').click(); document.querySelector('.sb-link[data-id="gemeinden"]').click(); });
        await releaseEN(p, h);
        const { bad } = await stateIssues(p, { view: 'gemeinden', day: 'sonntag', kreis: '', lang: 'en', explicit: true });
        assert(bad.length === 0, `language case: ${bad.join(', ')}`);
        assert(perr.length === 0, perr.join(' | '));
      } finally { await c.close(); }
    });

    // native link functions: modified click opens the newest state in a new tab; context menu, middle
    // click, focus and hover expose it before the hashchange; the visible page is not changed by them
    await check(`${B}: state: new tab, context menu, middle click and focus use the newest filters`, async () => {
      const { c, p } = await sctx();
      try {
        await sready(p, '#/angebot');
        const l = await center(p, '.sb-link[data-id="gemeinden"]');
        await p.mouse.move(...l);
        await p.locator('#fDay [data-v=sonntag]').focus();
        const opened = c.waitForEvent('page');
        await p.keyboard.press('Space');
        await p.keyboard.down('Control'); await p.mouse.click(...l); await p.keyboard.up('Control');
        const tab = await opened;
        await tab.waitForURL(/#\/gemeinden/, { timeout: 10000 }).catch(() => {});
        assert(/#\/gemeinden\?tag=sonntag$/.test(tab.url()), `new tab: ${tab.url()}`);
        await tab.close();
        await p.waitForFunction(() => location.hash === '#/angebot?tag=sonntag');
        const seen = await p.evaluate(wk => {
          const a = document.querySelector('.sb-link[data-id="linien"]'), out = {};
          if (wk) a.addEventListener('auxclick', e => e.preventDefault(), { once: true });   // WebKit follows even a scripted middle click
          for (const [ev, v] of [['contextmenu', 'samstag'], ['auxclick', 'sonntag'], ['focusin', 'samstag']]) {
            document.querySelector(`#fDay [data-v=${v}]`).click();              // URL changed, router not yet run
            a.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, button: ev === 'auxclick' ? 1 : 2 }));
            out[ev] = a.getAttribute('href');
          }
          return out;
        }, WK);
        assert(seen.contextmenu === '#/linien?tag=samstag' && seen.auxclick === '#/linien?tag=sonntag' && seen.focusin === '#/linien?tag=samstag', JSON.stringify(seen));
        const { bad } = await stateIssues(p, { view: 'angebot', day: 'samstag', kreis: '', lang: 'de', explicit: false });
        assert(bad.length === 0, bad.join(', '));
      } finally { await c.close(); }
    });

    // a delayed data response of the target view and a failed dictionary request
    await check(`${B}: state: delayed view data and a failed dictionary keep filters and language consistent`, async () => {
      const { c, p, perr } = await sctx();
      try {
        await c.route('**/gemeinden.geojson*', async r => { await new Promise(res => setTimeout(res, 1500)); await r.continue(); });
        await sready(p, '#/angebot');
        const l = await center(p, '.sb-link[data-id="gemeinden"]');
        await p.mouse.move(...l);
        await p.locator('#fKreis').focus();
        await p.keyboard.press('End');
        await p.mouse.click(...l);
        await p.waitForTimeout(1800);
        let r = await stateIssues(p, { view: 'gemeinden', day: 'werktag', kreis: '09186', lang: 'de', explicit: false });
        assert(r.bad.length === 0, `delayed data: ${r.bad.join(', ')}`);
        let fail = true;
        await c.route('**/assets/i18n/en.json', rt => (fail ? rt.fulfill({ status: 503, body: '' }) : rt.continue()));
        await sready(p, '#/angebot?lang=de');
        await click(p, '#fLang [data-v=en]');
        await click(p, '#fDay [data-v=sonntag]');
        await p.waitForTimeout(800);
        r = await stateIssues(p, { view: 'angebot', day: 'sonntag', kreis: '', lang: 'de', explicit: true });
        assert(r.bad.length === 0, `after the failed request: ${r.bad.join(', ')}`);
        fail = false;
        await click(p, '#fLang [data-v=en]');
        r = await stateIssues(p, { view: 'angebot', day: 'sonntag', kreis: '', lang: 'en', explicit: true });
        assert(r.bad.length === 0, `retry: ${r.bad.join(', ')}`);
        assert(perr.length === 0, perr.join(' | '));
      } finally { await c.close(); }
    });

    // full reset by keyboard keeps the focus in the filter group (P2) and a module change right after it
    // opens the target without the old filters
    await check(`${B}: state: full reset keeps focus in the filter group, module change afterwards is unfiltered`, async () => {
      const { c, p } = await sctx();
      try {
        await sready(p, '#/angebot?tag=sonntag&kreis=09186');
        await p.locator('#fReset').focus();
        await p.keyboard.press('Space');
        await p.waitForFunction(() => location.hash === '#/angebot' && !document.querySelector('#fReset') && !document.querySelector('#content').getAttribute('aria-busy'));
        const f = await p.evaluate(() => ({ id: document.activeElement.closest('[id]')?.id, v: document.activeElement.dataset.v }));
        assert(f.id === 'fDay' && f.v === 'werktag', `focus after reset: ${JSON.stringify(f)}`);
        await p.keyboard.press('Tab');
        const next = await p.evaluate(() => document.activeElement.closest('#fDay, #fKreis') ? document.activeElement.dataset.v || document.activeElement.id : document.activeElement.outerHTML.slice(0, 60));
        assert(next === 'samstag', `Tab after reset leaves the filter group: ${next}`);
        await sready(p, '#/angebot?tag=sonntag&kreis=09186');
        const l = await center(p, '.sb-link[data-id="gemeinden"]');
        await p.mouse.move(...l);
        await p.locator('#fReset').focus();
        await p.keyboard.press('Space');
        await p.mouse.click(...l);
        const { bad } = await stateIssues(p, { view: 'gemeinden', day: 'werktag', kreis: '', lang: 'de', explicit: false });
        assert(bad.length === 0, bad.join(', '));
      } finally { await c.close(); }
    });

    // focus: a module change moves focus to the content once its view is shown, also when it was
    // overtaken; a re-render for a new language keeps the focus on the language buttons, and takes
    // over a module change it overtook (found by the Codex probe route-stress "original-sequence")
    await check(`${B}: state: focus follows module changes, not language re-renders`, async () => {
      const { c, p } = await sctx();
      try {
        // neither intermediate view may finish: its data / its module is held
        let held = await shold(c, '**/acc/acc.json*');
        const heldView = await shold(c, '**/views/angebot.js');
        await p.goto(`${base}/index.html#/quellen`);
        await p.waitForFunction(() => document.querySelector('#content .ph h1') && !document.querySelector('#content').getAttribute('aria-busy'), null, { timeout: 20000 });
        await p.evaluate(() => { location.hash = '#/erreichbarkeit?tag=sonntag'; });
        await held.started;
        await p.evaluate(() => { location.hash = '#/angebot?tag=samstag&kreis=09186'; });
        await p.locator('.sb-link[data-id=angebot][aria-current=page]').waitFor();
        await heldView.started;
        await p.evaluate(() => { location.hash = '#/quellen'; });
        await p.waitForFunction(() => location.hash === '#/quellen' && document.querySelector('#content .ph h1')?.textContent.trim() === 'Datenquellen' && !document.querySelector('#content').getAttribute('aria-busy'));
        let f = await p.evaluate(() => document.activeElement.id);
        held.release(); heldView.release();
        assert(f === 'content', `back on the first module after overtaken changes: focus on ${f}`);
        await c.unroute('**/acc/acc.json*'); await c.unroute('**/views/angebot.js');
        await sready(p, '#/angebot');
        // Safari does not focus a button on a mouse click; there the keyboard switches the language
        if (WK) await p.locator('#fLang [data-v=en]').press('Enter'); else await p.locator('#fLang [data-v=en]').click();
        let r = await stateIssues(p, { view: 'angebot', day: 'werktag', kreis: '', lang: 'en', explicit: false });
        f = await p.evaluate(() => ({ id: document.activeElement.closest('[id]')?.id, v: document.activeElement.dataset.v, y: scrollY }));
        assert(r.bad.length === 0 && f.id === 'fLang' && f.v === 'en', `language switch: ${r.bad.join(', ')} focus ${JSON.stringify(f)}`);
        held = await shold(c, '**/assets/i18n/en.json');
        await sready(p, '#/angebot?lang=de');
        await p.evaluate(() => { location.hash = '#/gemeinden?lang=en'; });
        await held.started;
        const a = p.waitForResponse('**/assets/i18n/en.json'); held.release(); await a;
        r = await stateIssues(p, { view: 'gemeinden', day: 'werktag', kreis: '', lang: 'en', explicit: true });
        f = await p.evaluate(() => document.activeElement.id);
        assert(r.bad.length === 0 && f === 'content', `module change with a new language: ${r.bad.join(', ')} focus on ${f}`);
      } finally { await c.close(); }
    });

    if (process.env.STATE_LOG) {
      const f = process.env.STATE_LOG;
      const prev = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
      fs.writeFileSync(f, JSON.stringify([...prev, ...STATE_LOG], null, 1));
    }
  }

  await check(`${B}: no horizontal overflow at 320 CSS px (entry page, dashboard, all modules and tabs)`, async () => {
    const c = await browser.newContext({ viewport: { width: 320, height: 640 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    const p = await c.newPage();
    const routes = ['/start/', '/start/en.html', ...['uebersicht', 'abdeckung', 'linien', 'haltestellen', 'gemeinden', 'angebot', 'erreichbarkeit', 'erreichbarkeit?tab=areas', 'erreichbarkeit?tab=method',
      'erreichbarkeit?tab=quality', 'luecken', 'szenario', 'echtzeit', 'echtzeit?tab=quality', 'fahrplanaenderungen', 'fahrplanaenderungen?tab=quality', 'datenqualitaet', 'datenqualitaet?tab=catalog',
      'datenqualitaet?tab=actions', 'pipeline', 'methodik', 'quellen', 'architektur', 'roadmap', 'projekt', 'berichte', 'berichte?typ=kreis&kreis=09185', 'berichte?typ=gemeinde&gem=09186152', 'quellenabgleich', 'quellenabgleich?tab=sources', 'quellenabgleich?tab=protocol', 'quellenabgleich?tab=neuburg', 'quellenabgleich?tab=line664', 'quellenabgleich?tab=method'].map(r => `/index.html#/${r}`)];
    const over = [];
    // innermost visible-overflow containers that are wider than their box (diagnostics only)
    const culprits = () => [...document.querySelectorAll('body *')].filter(e => getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)
      .slice(-3).map(e => `${e.tagName.toLowerCase()}.${typeof e.className === 'string' ? e.className.split(' ')[0] : ''} ${e.scrollWidth}/${e.clientWidth}`).join(', ');
    for (const r of routes) {
      await p.goto('about:blank');
      await p.goto(`${base}${r}`);
      await p.waitForSelector(r.startsWith('/start') ? '#szene-1 h1' : '.ph h1, .exh h1', { timeout: 20000 });
      await p.waitForTimeout(500);
      const wv = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wv > 1) over.push(`${r}: +${wv}px [${await p.evaluate(culprits)}]`);
    }
    // 200 % zoom equivalent of 1440 x 900
    await p.setViewportSize({ width: 720, height: 450 });
    for (const r of ['/start/', '/index.html#/uebersicht', '/index.html#/erreichbarkeit?tab=areas', '/index.html#/szenario', '/index.html#/berichte?typ=kreis&kreis=09185']) {
      await p.goto('about:blank'); await p.goto(`${base}${r}`); await p.waitForTimeout(800);
      const wv = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wv > 1) over.push(`720px ${r}: +${wv}px [${await p.evaluate(culprits)}]`);
    }
    assert(over.length === 0, `horizontal page overflow: ${over.join(' ; ')}`);
    await c.close();
  });

  await check(`${B}: without JavaScript the project address offers both entry pages`, async () => {
    const c = await browser.newContext({ javaScriptEnabled: false });
    const p = await c.newPage();
    await p.goto(`${base}/index.html`);
    const de = p.locator('a[href="start/index.html"]'), en = p.locator('a[href="start/en.html"]');
    assert(await de.isVisible() && await en.isVisible(), 'entry links not visible without JavaScript');
    for (const href of ['daten/gemeinden.csv', 'daten/haltestellen.csv']) {
      const res = await p.request.get(`${base}/${href}`);
      assert(res.ok(), `${href} not reachable`);
    }
    await de.click(); await p.waitForURL(/start\/index\.html$/);
    assert((await p.locator('h1').innerText()).includes('Ein Werktag'), 'German entry page not reached');
    await p.goto(`${base}/index.html`); await en.click(); await p.waitForURL(/start\/en\.html$/);
    assert((await p.locator('h1').innerText()).includes('A weekday'), 'English entry page not reached');
    await c.close();
  });

  // P0 (release audit): a delayed response of an outdated view must never replace the current one
  const consistent = async (p, id) => p.evaluate(i => {
    const hosts = document.querySelectorAll('#content > .view-host');
    const link = document.querySelector('.sb-link[aria-current="page"]');
    const h1 = document.querySelector('#content h1');
    return { hash: location.hash, hosts: hosts.length, active: link && link.dataset.id, title: document.title,
      h1: h1 ? h1.textContent : '', navLabel: link ? link.textContent.trim() : '', busy: document.getElementById('content').getAttribute('aria-busy'), want: i };
  }, id);
  await check(`${B}: fast module switches with a delayed data response keep URL, navigation and content in sync`, async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    await c.route('**/acc/acc.json*', async r => { await new Promise(res => setTimeout(res, 2500)); await r.continue(); });
    await c.route('**/tt/tt.json*', async r => { await new Promise(res => setTimeout(res, 1800)); await r.continue(); });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', e => { if (!/Mapbox error/i.test(e.message)) errs.push(e.message); });
    await p.goto(`${base}/index.html#/uebersicht?lang=de`); await p.waitForSelector('#content .ph h1', { timeout: 20000 });
    for (const [seq, final] of [
      [['#/erreichbarkeit?tag=sonntag', '#/angebot?tag=samstag&kreis=09186', '#/quellen'], 'quellen'],
      [['#/fahrplanaenderungen', '#/erreichbarkeit', '#/linien?tag=sonntag'], 'linien'],
      [['#/quellen', '#/erreichbarkeit?tag=samstag', '#/fahrplanaenderungen?tag=sonntag', '#/methodik'], 'methodik'],
    ]) {
      for (const h of seq) { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(120); }
      await p.waitForTimeout(3200);   // let every delayed response arrive
      const st = await consistent(p, final);
      assert(st.hash.startsWith(`#/${final}`), `URL ${st.hash} != ${final}`);
      assert(st.active === final, `sidebar shows ${st.active}, URL ${final}`);
      assert(st.hosts === 1, `${st.hosts} view hosts in the content area`);
      assert(st.title.startsWith(st.navLabel), `title "${st.title}" does not match the active module "${st.navLabel}"`);
      assert(st.h1 && !['Erreichbarkeit', 'Verkehrsangebot', 'Fahrplanänderungen'].includes(st.h1.trim()), `h1 "${st.h1}" belongs to an outdated view`);
      assert(st.busy === null, `content still marked busy after ${final}`);
      const view = await p.evaluate(() => document.querySelector('#content .view-host').innerHTML);
      if (final === 'quellen' || final === 'methodik' || final === 'linien') {
        assert(!/id="accTab"|id="ttTab"|id="angebot/.test(view), `${final}: content of an outdated view rendered: ${view.slice(0, 120)}`);
      }
    }
    // the delayed view itself still renders correctly once it is the current one
    await p.evaluate(() => { location.hash = '#/erreichbarkeit?tag=sonntag'; });
    await p.waitForSelector('#accTab .kpi', { timeout: 20000 });
    assert((await p.locator('.tt-ctx').innerText()).includes('Sonntag'), 'accessibility view did not finish after the delay');
    assert(errs.length === 0, `page errors: ${errs.join(' | ')}`);
    await c.close();
  });

  await check(`${B}: rapid filter changes on a delayed view end with the last selection`, async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await c.route('**/tile.openstreetmap.org/**', r => r.abort());
    let n = 0;
    await c.route('**/acc/acc.json*', async r => { n += 1; await new Promise(res => setTimeout(res, n === 1 ? 2000 : 0)); await r.continue(); });
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/erreichbarkeit?tag=werktag&lang=de`);
    await p.waitForTimeout(150);
    for (const d of ['samstag', 'sonntag']) { await p.evaluate(x => { location.hash = `#/erreichbarkeit?tag=${x}`; }, d); await p.waitForTimeout(100); }
    await p.waitForSelector('#accTab .kpi', { timeout: 20000 });
    await p.waitForTimeout(2600);
    const ctx = await p.locator('.tt-ctx').innerText();
    assert(ctx.includes('Sonntag') && !ctx.includes('Werktag)'), `outdated day shown: ${ctx}`);
    assert(await p.locator('#fDay button[aria-pressed="true"]').innerText() === 'Sonntag', 'day filter does not match');
    assert(await p.locator('#content > .view-host').count() === 1, 'more than one view host');
    await c.close();
  });

  await xctx.close();

  // ---- Erstbesuch (first-visit findings) ----------------------------------------
  // Finding 2: a column labelled "(Mo–Fr)" must show the same values on every day type; a column whose
  // value follows the selected day must name that day. Guards every table with fixed weekday columns.
  await check(`${B}: weekday-labelled table columns keep their values on Saturday and Sunday`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    const grab = async (hash, sel) => {
      await p.goto(`${base}/index.html#/${hash}`);
      await p.waitForSelector(`${sel} tbody tr[data-k]`, { timeout: 30000 });
      return p.evaluate(s => {
        const heads = [...document.querySelectorAll(`${s} thead th`)].map(x => x.textContent.replace(/[▲▼]/g, '').trim());
        const rows = {};
        document.querySelectorAll(`${s} tbody tr[data-k]`).forEach(tr => { rows[tr.dataset.k] = [...tr.cells].map(td => td.textContent.trim()); });
        return { heads, rows };
      }, sel);
    };
    const bad = [];
    let compared = 0;
    for (const [view, sel] of [['gemeinden', '#gmTable'], ['uebersicht?mehr=1&', '#exRank'], ['luecken', '#luTable'], ['haltestellen', '#hsTable']]) {
      const q = view.endsWith('&') ? view : `${view}?`;   // the overview ranking sits under "Mehr Details" (opened)
      const base_ = await grab(`${q}tag=werktag`, sel);
      const fixed = base_.heads.filter(h => h.includes('(Mo–Fr)'));
      for (const day of ['samstag', 'sonntag']) {
        const x = await grab(`${q}tag=${day}`, sel);
        for (const h of fixed) {
          const i = base_.heads.indexOf(h), j = x.heads.indexOf(h);
          if (j < 0) continue;   // header changed with the day: a day column, checked by name below
          compared++;
          const keys = Object.keys(x.rows).filter(k => base_.rows[k]);
          if (!keys.length) bad.push(`${view}/${day}: no common rows`);
          const diff = keys.filter(k => base_.rows[k][i] !== x.rows[k][j]);
          if (diff.length) bad.push(`${view}/${day}: "${h}" changes with the day (${diff.length} rows, e.g. ${diff[0]}: ${base_.rows[diff[0]][i]} → ${x.rows[diff[0]][j]})`);
        }
      }
    }
    if (compared < 8) bad.push(`only ${compared} weekday columns compared`);
    // the per-1,000 column of the municipality ranking follows the day: its header names the day, its values match
    const O = JSON.parse(fs.readFileSync(path.join(ROOT, 'oepnv.json'), 'utf8'));
    for (const [day, short] of [['werktag', 'Mo–Fr'], ['samstag', 'Sa'], ['sonntag', 'So']]) {
      const x = await grab(`gemeinden?tag=${day}`, '#gmTable');
      const i = x.heads.findIndex(h => h.startsWith('Abf. je 1.000 EW'));
      if (i < 0 || x.heads[i] !== `Abf. je 1.000 EW (${short})`) { bad.push(`${day}: per-1,000 header ${x.heads[i]}`); continue; }
      for (const g of O.gemeinden) {
        const shown = x.rows[g.ags] && x.rows[g.ags][i];
        const want = ((g[`abfahrten_${day}`] * 1000) / g.einwohner_zensus).toFixed(1).replace('.', ',');
        if (shown !== undefined && shown.replace(/\./g, '') !== want) { bad.push(`${day}: ${g.gemeinde} per 1,000 ${shown}, expected ${want}`); break; }
      }
    }
    assert(bad.length === 0, bad.join(' ; '));
    await c.close();
  });

  // Finding 3: on Saturday and Sunday the ranking leads with the columns of that day and is sorted by its
  // catchment; a sort chosen by the user survives a change of the day; a link opens the Sunday gap table.
  await check(`${B}: weekend ranking sorts by the day's catchment and keeps the user's own sort`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
    const p = await c.newPage();
    const heads = () => p.$$eval('#gmTable thead th', a => a.map(x => x.textContent.replace(/[▲▼]/g, '').trim()));
    const csvHead = async () => {
      const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#gmTable [data-csv]').click()]);
      return fs.readFileSync(await dl.path(), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)[0];
    };
    await p.goto(`${base}/index.html#/gemeinden`);
    await p.waitForSelector('#gmTable tbody tr[data-k]', { timeout: 30000 });
    const wk = await heads();
    assert(wk[0] === 'Gemeinde' && wk[1] === 'Kreis', `weekday order changed: ${wk.join('|')}`);
    assert(await p.locator('.answer-more').count() === 0, 'gap link shown on weekdays');
    const csvW = await csvHead();
    await p.goto(`${base}/index.html#/gemeinden?tag=sonntag`);
    await p.waitForSelector('#gmTable tbody tr[data-k]', { timeout: 30000 });
    const so = await heads();
    assert(so.slice(0, 4).join('|') === 'Gemeinde|Erschließung So|Abfahrten So|Abf. je 1.000 EW (So)', `Sunday columns not in front: ${so.join('|')}`);
    assert(await p.locator('#gmTable th[aria-sort="ascending"]').innerText().then(x => x.startsWith('Erschließung So')), 'not sorted by Sunday catchment');
    const O = JSON.parse(fs.readFileSync(path.join(ROOT, 'oepnv.json'), 'utf8'));
    const first = await p.locator('#gmTable tbody tr[data-k]').first().getAttribute('data-k');
    const zero = O.gemeinden.filter(g => g.anteil_bedient_pct_sonntag === Math.min(...O.gemeinden.map(x => x.anteil_bedient_pct_sonntag)));
    const top = zero.sort((a, b) => b.einwohner_zensus - a.einwohner_zensus)[0];
    assert(first === top.ags, `first row ${first}, expected ${top.gemeinde}`);
    // CSV keeps one column order whatever the day
    const csvS = await csvHead();
    const norm = h => h.replace(/Mo–Fr|So/g, 'D');
    assert(norm(csvS) === norm(csvW), `CSV order differs: ${csvW} / ${csvS}`);
    // own sort: by residents, kept after switching to Saturday
    await p.locator('#gmTable th[data-sort]', { hasText: 'Einwohner' }).click();
    await p.waitForFunction(() => /sort=einwohner_zensus\.desc/.test(location.hash));
    await p.locator('#fDay [data-v=samstag]').click();
    await p.waitForFunction(() => /tag=samstag/.test(location.hash) && /Sa$/.test(document.querySelectorAll('#gmTable thead th')[1]?.textContent.replace(/[▲▼]/g, '').trim() || ''), null, { timeout: 15000 });
    assert(/^Einwohner/.test(await p.locator('#gmTable th[aria-sort]').innerText()) && /sort=einwohner_zensus\.desc/.test(await p.evaluate(() => location.hash)), 'own sort lost after changing the day');
    const sa = await heads();
    assert(sa[1] === 'Erschließung Sa', `Saturday columns not in front: ${sa.join('|')}`);
    // link to the table of municipalities without a Sunday departure
    await p.locator('.answer-more a').click();
    await p.waitForFunction(() => document.activeElement?.id === 'zu-luecken', null, { timeout: 15000 });
    assert(/#\/angebot/.test(await p.evaluate(() => location.hash)), 'link does not open the supply page');
    const top2 = await p.evaluate(() => ({ top: document.getElementById('zu-luecken').getBoundingClientRect().top, h: innerHeight, y: scrollY }));
    // last section of the page: charts above it push it down by up to 100 px while they load; WebKit is read after that
    assert(top2.y > 0 && top2.top >= 0 && top2.top < top2.h * (WK ? 0.6 : 0.5), `gap table not scrolled into view (${JSON.stringify(top2)})`);
    await c.close();
  });

  // Finding 1: overview and report explain the two headline shares in one sentence, with loaded values;
  // the ≥ 80 % column says that it counts stops with at least one departure.
  await check(`${B}: overview and report explain catchment and coverage rate in one sentence (DE and EN)`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    const O = JSON.parse(fs.readFileSync(path.join(ROOT, 'oepnv.json'), 'utf8'));
    const de = v => `${v.toFixed(1).replace('.', ',')} %`, en = v => `${v.toFixed(1)}%`;
    const k = O.kreise.find(x => x.kreis === '09185');
    for (const [hash, e, q] of [['', O.einwohner.anteil_bedient_pct_werktag, O.einwohner.anteil_ausreichend_pct_nvp], ['&kreis=09185', k.bev_anteil_bedient_pct_werktag, k.bev_anteil_ausreichend_pct_nvp]]) {
      for (const [L, f, words] of [['de', de, ['mindestens einer geplanten Abfahrt', 'strengere Versorgungsquote', 'nur Mo–Fr']], ['en', en, ['at least one scheduled departure', 'stricter coverage rate', 'Mon–Fri only']]]) {
        await p.goto('about:blank');                   // a fresh load: never reads the previous language
        await p.goto(`${base}/index.html#/uebersicht?tag=sonntag&lang=${L}${hash}&mehr=1`);   // under "Mehr Details"
        await p.waitForSelector('#twoRates', { timeout: 30000 });
        const txt = (await p.locator('#twoRates').innerText()).replace(/\u00a0/g, ' ');
        assert(txt.startsWith(f(e)) && txt.includes(f(q)) && words.every(w => txt.includes(w)), `${L}${hash}: ${txt}`);
      }
    }
    await p.goto(`${base}/index.html#/berichte?lang=de`);
    await p.waitForSelector('#rpSheet', { timeout: 30000 });
    const first = await p.evaluate(() => document.querySelector('#rpSheet .rp-sec')?.firstElementChild.nextElementSibling?.id);
    assert(first === 'rpTwoRates', `report summary does not start with the sentence (${first})`);
    const rp = (await p.locator('#rpTwoRates').innerText()).replace(/\u00a0/g, ' ');
    assert(rp.startsWith(de(O.einwohner.anteil_bedient_pct_werktag)) && rp.includes(de(O.einwohner.anteil_ausreichend_pct_nvp)), `report: ${rp}`);
    await p.goto(`${base}/index.html#/gemeinden?lang=de`);
    await p.waitForSelector('#gmTable tbody tr[data-k]', { timeout: 30000 });
    assert((await p.locator('#gmTable thead th').allInnerTexts()).some(h => h.includes('≥ 80 % erschlossen (mind. 1 Abfahrt)')), 'gemeinden: 80 % column not marked');
    await c.close();
  });

  // Finding 4: with a municipality chosen, every line names its stops there and the lines come in that
  // order; the simulator says that new lines cannot be modelled.
  await check(`${B}: simulator orders lines by their stops in the chosen municipality`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/szenario?lang=de`);
    await p.waitForSelector('#simKpis .kpi .kpi-value', { timeout: 60000 });
    await p.evaluate(() => { localStorage.removeItem('ingobility-sim-draft'); localStorage.removeItem('ingobility-sim-saved'); });
    await p.reload(); await p.waitForSelector('#simKpis .kpi .kpi-value', { timeout: 60000 });
    assert((await p.locator('#simNoNewLine').innerText()).includes('Neue Linien sind nicht abbildbar'), 'no-new-line sentence missing');
    await p.locator('#simKreis').selectOption('09186');
    await p.locator('#simGem').selectOption('09186152');
    await p.locator('[data-add="weekend"]').click();
    await p.waitForSelector('#simEditor [data-f="route"] option', { state: 'attached' });
    const opts = await p.$$eval('#simEditor [data-f="route"] option', a => a.map(o => ({ t: o.textContent, sel: o.selected })));
    const n = opts.map(o => Number((/^\S+ · (\d+) Haltestellen? in der Gemeinde · /.exec(o.t) || [])[1]));
    assert(n.every(Number.isFinite), `stop count missing: ${opts.map(o => o.t).join(' | ')}`);
    assert(n.every((v, i) => i === 0 || n[i - 1] >= v), `lines not sorted by stops: ${n.join(',')}`);
    // count from the simulation package: distinct stops of each line in Schweitenkirchen
    const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'sim', 'ingobility_sim.json'), 'utf8'));
    const gi = P.gemeinden.indexOf('09186152');
    const stops = new Map();
    P.patterns.filter(q => !q.rail).forEach(q => q.halts.forEach(i => { if (P.halts.g[i] === gi) { if (!stops.has(q.line)) stops.set(q.line, new Set()); stops.get(q.line).add(i); } }));
    const best = [...stops].sort((a, b) => b[1].size - a[1].size)[0];
    assert(opts[0].sel && opts[0].t.startsWith(`${best[0]} ·`) && n[0] === best[1].size, `first line ${opts[0].t}, expected ${best[0]} with ${best[1].size} stops`);
    await p.goto(`${base}/index.html#/szenario?lang=en`);
    await p.waitForSelector('#simNoNewLine', { timeout: 60000 });
    assert((await p.locator('#simNoNewLine').innerText()).includes('New lines cannot be modelled'), 'English sentence missing');
    await c.close();
  });

  // Finding 6: German heading "Zusammenfassung"; page 1 of the management report stands alone in print;
  // the printed overview shows a pointer to the report instead of an empty map.
  await check(`${B}: print: management report page 1 stands alone, overview points to the report`, async () => {
    // A4 portrait minus the report's page margins (13 mm left/right, 14 + 16 mm top/bottom), 96 px per inch
    const mm = v => (v * 96) / 25.4;
    const c = await browser.newContext({ viewport: { width: Math.floor(mm(210 - 26)), height: 900 } });
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/berichte?lang=de`);
    await p.waitForSelector('#rpSheet', { timeout: 30000 });
    assert(await p.locator('.rp-sumsec h2').innerText() === 'Zusammenfassung', 'German summary heading missing');
    assert(!/Executive Summary/.test(await p.locator('#rpSheet').innerText()), '"Executive Summary" still in the German report');
    assert(!(await p.locator('#rpP1Note').isVisible()), 'page-1 note shown on screen');
    await p.emulateMedia({ media: 'print' });
    const r = await p.evaluate(() => {
      const n = document.getElementById('rpP1Note'), sheet = document.getElementById('rpSheet');
      return { brk: getComputedStyle(n).breakAfter, bottom: n.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top, vis: getComputedStyle(n).display,
        afterKpis: n.previousElementSibling?.classList.contains('rp-kpisec'), kpis: sheet.querySelectorAll('.rp-kpisec .rp-kpi').length };
    });
    assert(r.vis === 'block' && r.brk === 'page' && r.afterKpis && r.kpis === 6, `page-1 break: ${JSON.stringify(r)}`);
    assert(r.bottom <= mm(297 - 30), `page 1 does not fit on A4: ${Math.round(r.bottom)} px > ${Math.round(mm(267))} px`);
    await p.emulateMedia({ media: 'screen' });
    await p.goto(`${base}/index.html#/berichte?typ=kreis&kreis=09185&lang=de`);
    await p.waitForSelector('#rpSheet', { timeout: 30000 });
    assert(await p.locator('#rpP1Note').count() === 0, 'district report got the management page break');
    await p.goto(`${base}/index.html#/uebersicht?lang=en`);
    await p.waitForSelector('#exMap', { timeout: 30000 });
    assert(!(await p.locator('#exPrintHint').isVisible()), 'print hint shown on screen');
    await p.emulateMedia({ media: 'print' });
    assert(await p.locator('#exPrintHint').isVisible() && !(await p.locator('#exMap').isVisible()), 'overview print still shows the map card or no hint');
    assert((await p.locator('#exPrintHint').innerText()).includes('management report'), 'English print hint missing');
    await c.close();
  });

  // Finding 7: "About the project" carries the AI note of the entry page word for word, next to the author.
  await check(`${B}: about page names AI assistance next to the author, as on the entry page (DE and EN)`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    for (const [L, file] of [['de', 'index.html'], ['en', 'en.html']]) {
      const entry = fs.readFileSync(path.join(ROOT, 'start', file), 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      await p.goto('about:blank');                     // a fresh load: never reads the previous language
      await p.goto(`${base}/index.html#/projekt?lang=${L}`);
      await p.waitForSelector('#prAi', { timeout: 30000 });
      const ai = (await p.locator('#prAi').innerText()).trim();
      assert(ai.length > 40 && entry.includes(ai), `${L}: AI note differs from the entry page: ${ai}`);
      const dts = await p.locator('#prAi').evaluate(dd => [...dd.parentElement.querySelectorAll('dt')].map(x => x.textContent));
      assert(dts[0] === (L === 'de' ? 'Autor' : 'Author') && dts.includes(L === 'de' ? 'KI-Unterstützung' : 'AI assistance'), `${L}: not next to the author: ${dts.join('|')}`);
    }
    await c.close();
  });

  // Finding 8: roadmap and "About the project" name the same implementation state, read from the modules.
  await check(`${B}: roadmap and about page name the implemented phases of the module registry`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'modules.json'), 'utf8')).groups.flatMap(g => g.items);
    const live = [...new Set([1, ...M.filter(m => m.status === 'live' && m.phase > 1).map(m => m.phase)])].sort((a, b) => a - b);
    const planned = [...new Set(M.filter(m => m.status === 'planned' && !live.includes(m.phase)).map(m => m.phase))].sort((a, b) => a - b);
    const de = ns => ns.length > 1 ? `${ns.slice(0, -1).join(', ')} und ${ns.at(-1)}` : String(ns[0]);
    await p.goto(`${base}/index.html#/roadmap?lang=de`);
    await p.waitForSelector('#roNote', { timeout: 30000 });
    const head = await p.locator('.ph-right').innerText(), note = await p.locator('#roNote').innerText();
    assert(head.includes(`Phasen ${de(live)} umgesetzt`), `roadmap badge: ${head}`);
    assert(note.includes(`Umgesetzt sind die Phasen ${de(live)}`) && note.includes(`Phasen ${de(planned)} sind in der Architektur vorbereitet`), `roadmap note: ${note}`);
    assert(!/Phasen 2 bis 7/.test(note), 'old roadmap note still shown');
    for (const m of M.filter(x => x.status === 'live' && x.phase > 1)) assert(await p.locator(`.sb-link[data-id="${m.id}"]`).count() === 1, `${m.id} (phase ${m.phase}) not in navigation`);
    await p.goto(`${base}/index.html#/projekt?lang=de`);
    await p.waitForSelector('#prPhases', { timeout: 30000 });
    const sub = await p.locator('#prPhases').evaluate(x => x.closest('.card').querySelector('.sub').textContent);
    assert(sub.includes(`Umgesetzt: Phasen ${de(live)}`) && sub.includes(`Phasen ${de(planned)}`), `about page: ${sub}`);
    const rows = await p.$$eval('#prPhases .phase', a => a.map(x => ({ p: x.querySelector('.p').textContent, done: !!x.querySelector('.badge.ok') })));
    const doneShown = rows.filter(r => r.done).map(r => Number(r.p.replace(/\D/g, ''))), planShown = rows.filter(r => !r.done).map(r => Number(r.p.replace(/\D/g, '')));
    assert(doneShown.join() === live.join() && planShown.join() === planned.join(), `about page phases: done ${doneShown} planned ${planShown}`);
    await c.close();
  });

  // Finding 9: the reference-day table explains why it counts more weekday lines than the overview, with
  // the loaded values; the on-demand sentence only states what the data prove.
  await check(`${B}: method page explains the weekday line count of the reference-day table (DE and EN)`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    const O = JSON.parse(fs.readFileSync(path.join(ROOT, 'oepnv.json'), 'utf8'));
    const wk = O.meta.stichtage.find(x => x.day_type === 'werktag');
    const bed = O.haltestellen.filter(h => h.dep_bedarf_werktag > 0);
    const nBed = bed.reduce((a, h) => a + h.dep_bedarf_werktag, 0);
    // on-demand lines: lines at the stops that are not in the line table; together with the regular lines
    // they must give exactly the line count of the reference-day table
    const known = new Set(O.linien.map(l => l.route_id));
    const bedLines = new Set(bed.flatMap(h => h.linien.map(x => x.split('|')[0]).filter(r => !known.has(r))));
    const nL = O.kpis.n_lines_werktag, nR = wk.n_routes, nB = bedLines.size;
    assert(nR !== nL && nBed > 0 && nB > 0, 'test data no longer show the difference');
    assert(nL + nB === nR, `regular ${nL} + on-demand ${nB} lines do not give ${nR}`);
    assert([...bedLines].every(r => /_715$/.test(r)), `a line outside the line table is no on-demand line (GTFS 715): ${[...bedLines]}`);
    for (const [L, words] of [['de', [`Die ${nR} Linien`, `Die ${nL} Linien`, 'Bedarfsverkehre', `${nB} Bedarfslinien`, `${nBed} Bedarfsabfahrten an ${bed.length} Haltestellen`, `${nL} + ${nB} = ${nR}`]],
      ['en', [`The ${nR} lines`, `The ${nL} lines`, 'on-demand services', `${nB} on-demand lines`, `${nBed} on-demand departures at ${bed.length} stops`, `${nL} + ${nB} = ${nR}`]]]) {
      await p.goto(`${base}/index.html#/methodik?lang=${L}`);
      await p.waitForSelector('#meDaysFn', { timeout: 30000 });
      const txt = await p.locator('#meDaysFn').innerText();
      for (const w of words) assert(txt.includes(w), `${L}: footnote misses "${w}": ${txt}`);
      const marks = await p.$$eval('#m-days tbody tr', rs => rs.map(r => !!r.querySelector('sup')));
      assert(marks.join() === 'true,false,false', `${L}: footnote mark only on the weekday row: ${marks}`);
    }
    // the entry page shows the same weekday line count as the overview
    assert(new RegExp(`<b class="kv">${O.kpis.n_lines_werktag}</b>\\s*<span class="kl">Linien am Werktag`).test(fs.readFileSync(path.join(ROOT, 'start', 'index.html'), 'utf8')), 'entry page line count');
    await c.close();
  });

  // Finding 10: help dialog explains eight terms, its legend lists SZENARIO and ANNAHME; critical
  // data-quality findings are described as anomalies of the delivered data, not calculation errors.
  await check(`${B}: help dialog explains eight terms and all data-type marks (DE and EN)`, async () => {
    const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await c.newPage();
    const want = { de: ['VGI', 'Sollfahrplan', 'Stichtag', 'Erschließung', 'Versorgungsquote', 'ungeklärt', 'GTFS', 'DELFI'], en: ['VGI', 'Planned timetable', 'Reference day', 'Catchment', 'Coverage rate', 'unresolved', 'GTFS', 'DELFI'] };
    for (const L of ['de', 'en']) {
      await p.goto(`${base}/index.html#/uebersicht?lang=${L}`);
      await p.waitForSelector('.kpis .kpi', { timeout: 30000 });
      await p.locator('#tbInfo').click();
      await p.waitForSelector('#infoTerms');
      const terms = await p.$$eval('#infoTerms dt', a => a.map(x => x.textContent.trim()));
      const texts = await p.$$eval('#infoTerms dd', a => a.map(x => x.textContent.trim()));
      assert(terms.join('|') === want[L].join('|'), `${L}: terms ${terms.join('|')}`);
      assert(texts.every(x => x.length > 40), `${L}: a term has no explanation`);
      const marks = await p.$$eval('#infoDt dt .badge', a => a.map(x => x.className));
      for (const k of ['soll', 'mess', 'mod', 'abg', 'sim', 'szen', 'ann']) assert(marks.some(m => m.includes(`dt-${k}`)), `${L}: legend misses ${k}`);
      await p.keyboard.press('Escape');
      await p.goto(`${base}/index.html#/datenqualitaet?lang=${L}`);
      await p.waitForFunction(() => /Kritische Befunde|Critical findings/.test(document.querySelector('#content').innerText), null, { timeout: 30000 });
      const txt = await p.locator('#content').innerText();
      assert(L === 'de' ? txt.includes('Auffälligkeiten in den gelieferten Daten, Schwere kritisch. Keine Fehler der Berechnung.') : txt.includes('anomalies in the delivered data, critical severity. Not errors of the calculation.'), `${L}: critical findings not explained`);
    }
    await c.close();
  });

  await check(`${B}: smartphone layout has no horizontal scrolling`, async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await c.newPage();
    for (const r of ['uebersicht', 'linien', 'gemeinden', 'datenqualitaet', 'datenqualitaet?tab=explorer', 'roadmap', 'szenario', 'echtzeit', 'echtzeit?tab=sources', 'fahrplanaenderungen', 'fahrplanaenderungen?tab=areas', 'erreichbarkeit', 'erreichbarkeit?tab=areas']) {
      await p.goto(`${base}/index.html#/${r}`);
      await p.waitForSelector('.ph h1, .exh h1', { timeout: 15000 });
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
