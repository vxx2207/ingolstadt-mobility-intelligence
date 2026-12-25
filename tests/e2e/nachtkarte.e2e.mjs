// Browser tests for the night map ("Nachtkarte", #/nachtkarte, dashboard/assets/js/views/nachtkarte.js).
//
// Run:   node tests/e2e/nachtkarte.e2e.mjs
// Needs: the `playwright` npm package (NODE_PATH or PLAYWRIGHT_MODULE) with Chromium. WebGL2 comes from
//        software rendering (SwiftShader): tests of the map pass ?fps=0 (no frame-rate fallback) and ?still
//        (camera at its target, no rotation) for exact frames; the frame-rate test runs without them.
// Covers: region, municipality and landmark (DE/EN), lines (search, timeline, address, day), the municipality view
//        (timeline of Neuburg, line under the pointer, places without a departure, services outside the timetable,
//        line numbers of merged doubles), day type, search,
//        the three questions, tour, tiles that
//        load only up close, links from the entry page and the municipality profile, the fallback view (no
//        WebGL2, reduced motion, low frame rate), no instanced drawing, frame rate, no text on other text at
//        eleven window sizes, sources, and the Pages sub-path.
// NK_ROOT=<dir> serves another copy of dashboard/ (e.g. the rebuilt Pages artefact).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = path.resolve(process.env.NK_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dashboard'));
const SUB = '/ingolstadt-mobility-intelligence';      // GitHub Pages project path
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.bin': 'application/octet-stream' };

function serve(prefix = '') {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (prefix) { if (!p.startsWith(prefix + '/')) { res.writeHead(404); res.end(); return; } p = p.slice(prefix.length); }
    let f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

const results = [];
let failures = 0;
async function check(name, fn) {
  if (process.env.E2E_ONLY && !new RegExp(process.env.E2E_ONLY).test(name)) return;
  const t0 = Date.now();
  try { await fn(); results.push(['PASS', name, Date.now() - t0]); }
  catch (e) { failures++; results.push(['FAIL', `${name}: ${e.message.split('\n')[0]}`, Date.now() - t0]); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

const VIEWPORTS = [[1134, 631], [1000, 560], [1366, 768], [1440, 900], [1920, 1080], [586, 666], [768, 1024], [390, 844], [360, 640], [320, 568], [844, 390]];
const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'oepnv.json'), 'utf-8'));
const WZ = JSON.parse(fs.readFileSync(path.join(ROOT, 'stadt', 'wahrzeichen.json'), 'utf-8')).wahrzeichen;
const I18N = { de: JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/i18n/de.json'), 'utf-8')), en: JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/i18n/en.json'), 'utf-8')) };
const NEUBURG = DATA.gemeinden.find(g => g.gemeinde === 'Neuburg a.d. Donau').ags;
const SCHLOSS = WZ.findIndex(w => w.n === 'Schloss Neuburg' && w.g === NEUBURG);
const plain = s => s.replace(/<[^>]+>/g, '').replace(/\{\w+\}/g, '').trim();
const LIN = JSON.parse(fs.readFileSync(path.join(ROOT, 'stadt', 'linien.json'), 'utf-8')).linien;
const INGOLSTADT = DATA.gemeinden.find(g => g.gemeinde === 'Ingolstadt').ags;
const TEN = LIN.find(l => l.n === '10' && l.gem.includes(INGOLSTADT)).id, TENQ = encodeURIComponent(TEN);
const ORTE = JSON.parse(fs.readFileSync(path.join(ROOT, 'stadt', 'orte.json'), 'utf-8'));
const SCHROB = DATA.gemeinden.find(g => g.gemeinde === 'Schrobenhausen').ags;
// rows of the timeline shown before "show all lines" (nachtkarte.js: more than 12 lines show 9 first)
const shown = n => (n > 12 ? 9 : n);
// lines load after the map: wait until the view knows them (and, with a line in the address, shows it)
const lines = (p, id = '') => p.waitForFunction(i => { const s = window.__nachtkarte && window.__nachtkarte(); return s && s.linien > 0 && (!i || s.linie === i); }, id, { timeout: 60000 })
  .catch(async e => { const s = await p.evaluate(() => ({ s: window.__nachtkarte && window.__nachtkarte(), h: location.hash })).catch(() => null); throw new Error(`lines(${id}): ${e.message.split('\n')[0]} ${JSON.stringify(s)}`); });

// state of the view: map ready, fallback and reason, numbers of the running map
const state = p => p.evaluate(() => ({ nk: document.documentElement.dataset.nachtkarte || '', grund: document.documentElement.dataset.nachtkarteGrund || '', run: window.__nachtkarte ? window.__nachtkarte() : null, hash: location.hash }));
const ready = p => p.waitForFunction(() => ['bereit', 'ersatz'].includes(document.documentElement.dataset.nachtkarte), null, { timeout: 120000 });
// resting frame: still mode, loop stopped (camera at target, tiles loaded)
const settled = p => p.waitForFunction(() => { const s = window.__nachtkarte && window.__nachtkarte(); return document.documentElement.dataset.nachtkarte === 'ersatz' || (document.documentElement.dataset.nachtkarte === 'bereit' && s && !s.laeuft && !s.loading); }, null, { timeout: 120000 });
const go = async (p, hash) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForTimeout(150); await ready(p); };

// visible text boxes (glyph band of each line) and pairs of different text nodes that overlap. Text under the
// sticky top bar or the fixed side bar (page scrolled) is hidden by them and not counted.
const overlaps = p => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, boxes = [];
  const eff = e => { let o = 1; for (let x = e; x && x.nodeType === 1; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none') return 0; o *= +cs.opacity; } return o; };
  const covers = [...document.querySelectorAll('body *')].filter(e => { const cs = getComputedStyle(e); return (cs.position === 'sticky' || cs.position === 'fixed') && cs.display !== 'none' && cs.visibility === 'visible' && !e.closest('[aria-hidden="true"]'); })
    .map(e => ({ e, r: e.getBoundingClientRect() })).filter(c => c.r.width > 0 && c.r.height > 0);
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.textContent.trim() ? 1 : 2) });
  let id = 0;
  for (let n = tw.nextNode(); n; n = tw.nextNode(), id++) {
    const e = n.parentElement;
    if (e.closest('noscript,script,style,.sr-only,.skip,[hidden],[inert]')) continue;
    if (getComputedStyle(e).visibility !== 'visible' || eff(e) < 0.05) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) {
      if (b.width < 1 || b.height < 1 || b.right < 0 || b.bottom < 0 || b.left > W || b.top > H) continue;
      const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
      if (covers.some(c => !c.e.contains(e) && cx > c.r.left && cx < c.r.right && cy > c.r.top && cy < c.r.bottom)) continue;
      const k = b.height * 0.2;
      boxes.push({ id, t: n.textContent.trim().slice(0, 28), x0: b.left, x1: b.right, y0: b.top + k, y1: b.bottom - k });
    }
  }
  const hits = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.id === b.id) continue;
    if (a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5) hits.push(`"${a.t}" / "${b.t}"`);
  }
  return { hits, n: boxes.length, over: document.documentElement.scrollWidth - innerWidth };
});
async function noOverlapWhileScrolling(p, label, bad) {
  const total = await p.evaluate(() => document.documentElement.scrollHeight), h = await p.evaluate(() => innerHeight);
  for (let y = 0; y < total; y += Math.round(h * 0.7)) {
    await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(60);
    const r = await overlaps(p);
    if (r.hits.length) bad.push(`${label} at ${y}px: ${r.hits.slice(0, 3).join(', ')}`);
    if (r.over > 1) { bad.push(`${label}: ${r.over}px horizontal overflow`); break; }
  }
  await p.evaluate(() => scrollTo(0, 0));
}

(async () => {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await pw.chromium.launch({ args: GL_ARGS });
  // every page counts instanced draw calls and their instances, and never stores a language choice
  const ctxOf = async (o = {}) => {
    const c = await browser.newContext({ locale: 'de-DE', ...o });
    await c.addInitScript(() => {
      window.__inst = [];
      const P = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
      if (P) for (const f of ['drawArraysInstanced', 'drawElementsInstanced']) { const o2 = P[f]; P[f] = function (...a) { window.__inst.push([f, f === 'drawArraysInstanced' ? a[3] : a[4]]); return o2.apply(this, a); }; }
    });
    return c;
  };
  const errorsOf = p => { const e = []; p.on('pageerror', x => e.push(x.message)); p.on('console', m => { if (m.type() === 'error') e.push(m.text()); }); return e; };

  // ---------- map: region, municipality, landmark ----------
  for (const L of ['de', 'en']) {
    await check(`map (${L.toUpperCase()}): region, municipality, landmark, texts from the dictionary`, async () => {
      const c = await ctxOf({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); const errs = errorsOf(p);
      await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&lang=${L}`); await ready(p);
      let s = await state(p);
      assert(s.nk === 'bereit' && s.run && s.run.n === WZ.length, `map not running: ${JSON.stringify(s)}`);
      const T = I18N[L];
      assert((await p.locator('#nkN').innerText()) === T['nk.region'], 'region heading');
      assert((await p.locator('.topbar .cur').innerText()) === T['nav.nachtkarte'], 'top bar names the view');
      assert(await p.locator('#nkL svg').count() === 10, 'ten figures');
      assert(await p.locator('#nkT > span').count() === 6, 'three day types');
      const reg = await p.locator('#nkZ').innerText();
      assert(reg.startsWith(plain(T['nk.when.werktag'])), `sentence: ${reg}`);
      await settled(p);
      assert((await state(p)).run.kacheln === 0, 'buildings loaded on the overview');
      const labels = await p.locator('.nk-ov span').evaluateAll(es => es.filter(e => +getComputedStyle(e).opacity > 0.5).map(e => e.textContent));
      assert(labels.length >= 5 && labels.includes('Ingolstadt'), `place names on the overview: ${labels.join(', ')}`);
      // municipality from the address
      await go(p, `#/nachtkarte?fps=0&still&lang=${L}&g=${NEUBURG}`);
      assert((await p.locator('#nkN').innerText()) === 'Neuburg a.d. Donau', 'municipality heading');
      const own = await p.locator('#nkOrte button').allInnerTexts();
      assert(own.length === WZ.filter(w => w.g === NEUBURG).length && own.includes('Schloss Neuburg'), `landmarks of Neuburg: ${own}`);
      // fly to a landmark: tiles load only now
      await p.locator('#nkOrte button', { hasText: 'Schloss Neuburg' }).click();
      await p.waitForFunction(i => location.hash.includes(`w=${i}`), SCHLOSS);
      assert((await p.locator('#nkN').innerText()) === 'Schloss Neuburg', 'landmark heading');
      await settled(p);
      s = await state(p);
      assert(s.run.kacheln > 0 && s.run.fehler === 0, `tiles near the landmark: ${JSON.stringify(s.run)}`);
      assert(/\d/.test(await p.locator('#nkZ .nk-klein').innerText()), 'nearest stop and height');
      // back with Escape: municipality, then region
      await p.locator('body').press('Escape'); await p.waitForTimeout(150);
      assert((await p.locator('#nkN').innerText()) === 'Neuburg a.d. Donau', 'Escape returns to the municipality');
      await p.locator('body').press('Escape'); await p.waitForTimeout(150);
      assert((await p.locator('#nkN').innerText()) === T['nk.region'], 'Escape returns to the region');
      assert(!(await p.evaluate(() => window.__inst.some(x => x[1] >= 1000))), 'instanced drawing');
      assert(!errs.length, `errors: ${errs[0]}`);
      await c.close();
    });
  }

  // ---------- lines ----------
  for (const L of ['de', 'en']) {
    await check(`lines (${L.toUpperCase()}): timeline "who runs here", line panel, address, Escape, search`, async () => {
      const c = await ctxOf({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); const errs = errorsOf(p); const T = I18N[L];
      await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&lang=${L}&g=${INGOLSTADT}`); await ready(p); await lines(p);
      const here = LIN.filter(l => l.gem.includes(INGOLSTADT)), rows = await p.locator('#nkZeit .nk-zr .nk-zn').allInnerTexts();
      assert((await p.locator('#nkZeit > b').innerText()) === T['nk.zeit.t'], 'heading of the timeline');
      assert(rows.length === shown(here.length) && rows.every(n => here.some(l => l.n === n)), `timeline: ${rows}`);
      if (here.length > rows.length) await p.locator('#nkZeit .nk-zm').click();
      const all = await p.locator('#nkZeit .nk-zr').evaluateAll(es => es.map(e => e.dataset.l));
      assert(all.length === here.length && here.every(l => all.includes(l.id)), `all lines of the municipality: ${all.length} of ${here.length}`);
      const ten = LIN.find(l => l.id === TEN);
      await p.locator(`#nkZeit .nk-zr[data-l="${TEN}"]`).click();
      await lines(p, TEN); await settled(p);
      assert((await p.locator('#nkN').innerText()) === T['nk.line.title.bus'].replace('{n}', '10'), 'line heading');
      const z = await p.locator('#nkZ').innerText();
      assert(z.startsWith(plain(T['nk.when.werktag'])) && z.includes(ten.fahrten[0].toLocaleString(L === 'de' ? 'de-DE' : 'en-GB')), `line sentence: ${z}`);
      assert(await p.locator('#nkStd .nk-std-b i').count() === 20, 'departures per hour, 5 to 24');
      assert((await p.locator('#nkOrte button').allInnerTexts()).includes('Ingolstadt'), 'municipalities of the line');
      assert((await p.locator('#nkA a').getAttribute('href')).includes('linien'), 'link to the line controlling');
      await p.locator('body').press('Escape'); await p.waitForTimeout(150);
      assert((await p.locator('#nkN').innerText()) === 'Ingolstadt' && !(await p.evaluate(() => location.hash.includes('l='))), 'Escape leaves the line');
      // search: a number finds the line, with the town where the name is not unique
      await p.locator('#nkS').fill(L === 'de' ? 'Linie 2' : 'line 2');
      const opts = await p.locator('#nkTreffer [role=option]').allInnerTexts();
      assert(opts[0].startsWith(T['nk.hit.line'].replace('{n}', '2').split(' ·')[0]), `first hit: ${opts[0]}`);
      const twos = LIN.filter(l => l.n === '2');
      if (twos.length > 1) assert(twos.every(l => opts.some(o => o.includes(l.ort))), `towns of line 2: ${opts}`);
      // Enter takes the first hit: of the lines with exactly this number, the one with the most trips on a weekday
      await p.locator('#nkS').press('Enter'); await lines(p, twos.slice().sort((x, y) => y.fahrten[0] - x.fahrten[0])[0].id);
      assert(!(await p.evaluate(() => window.__inst.some(x => x[1] >= 1000))), 'instanced drawing');
      assert(!errs.length, `errors: ${errs[0]}`);
      await c.close();
    });
  }
  await check('lines: a line without trips on the selected day says so; rail lines; address after reload', async () => {
    const c = await ctxOf({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage();
    const none = LIN.find(l => l.art === 'bus' && l.fahrten[0] > 0 && !l.fahrten[2]);
    await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&tag=sonntag&l=${encodeURIComponent(none.id)}`); await ready(p); await lines(p, none.id);
    const z = await p.locator('#nkZ').innerText();
    assert(z.startsWith(plain(I18N.de['nk.when.sonntag'])) && z.includes('nicht'), `no Sunday trip: ${z}`);
    assert(await p.locator('#nkStd').isHidden() && !(await p.locator('#nkUhr').count()), 'no hours and no clock without trips');
    const rail = LIN.find(l => l.art === 'bahn' && l.fahrten[0] > 0);
    await go(p, `#/nachtkarte?fps=0&still&l=${encodeURIComponent(rail.id)}`); await lines(p, rail.id);
    assert((await p.locator('#nkN').innerText()) === I18N.de['nk.line.title.bahn'].replace('{n}', rail.n), 'rail heading');
    await p.reload(); await ready(p); await lines(p, rail.id);
    assert((await p.locator('#nkN').innerText()).startsWith(rail.n), 'line kept after reload');
    await c.close();
  });

  await check('municipality: timeline of Neuburg with city bus 1 to 5, line under the pointer, places, services, 401 finds line 1', async () => {
    const c = await ctxOf({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); const errs = errorsOf(p); const T = I18N.de;
    await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&g=${NEUBURG}`); await ready(p); await lines(p);
    await p.waitForFunction(() => window.__nachtkarte().orte && !document.getElementById('nkOhne').hidden, null, { timeout: 60000 });
    const here = LIN.filter(l => l.gem.includes(NEUBURG));
    // first group: lines only within Neuburg (the city bus); all lines after "show all"
    assert((await p.locator('#nkZeit .nk-zg').first().innerText()) === T['nk.zeit.in'].replace('{g}', 'Neuburg'), 'first group');
    if (here.length > shown(here.length)) await p.locator('#nkZeit .nk-zm').click();
    const nums = await p.locator('#nkZeit .nk-zr .nk-zn').allInnerTexts();
    assert(nums.length === here.length && ['1', '2', '3', '4', '5'].every(n => nums.includes(n)) && !nums.some(n => /^40[1-5]$/.test(n)), `lines: ${nums}`);
    // one bar per line, one tick per trip of the day; trips and headway in words
    for (const n of ['1', '2', '3', '4', '5']) {
      const l = here.find(x => x.n === n), r = p.locator(`#nkZeit .nk-zr[data-l="${l.id}"]`);
      assert(await r.locator('.nk-zt').count() === l.fahrten[0] && await r.locator('.nk-zs').count() === 1, `ticks of line ${n}`);
      assert((await r.locator('.nk-zf').innerText()).startsWith(T['nk.zeit.f'].replace('{f}', l.fahrten[0].toLocaleString('de-DE'))), `trips of line ${n}`);
    }
    // pointing at a row lights that line on the map and marks the row
    const one = here.find(x => x.n === '1');
    await p.locator(`#nkZeit .nk-zr[data-l="${one.id}"]`).hover();
    await p.waitForFunction(id => window.__nachtkarte().hl === id, one.id, { timeout: 30000 });
    assert(await p.locator(`#nkZeit .nk-zr.an[data-l="${one.id}"]`).count() === 1, 'row marked');
    await p.mouse.move(400, 400); await p.waitForFunction(() => window.__nachtkarte().hl === '', null, { timeout: 30000 });
    // places without a departure within walking distance (orte.json), largest first; a click flies there and names it
    const dark = ORTE.gemeinden[NEUBURG].orte.filter(o => o[4] > 0 && !o[5]).sort((a, b) => b[4] - a[4]).map(o => o[0]);
    const ohne = await p.locator('#nkOhne button').allInnerTexts();
    assert(dark.length > 0 && ohne.length === (dark.length > 10 ? 8 : dark.length) && ohne.every((x, i) => x.startsWith(`${dark[i]} · `)), `places: ${ohne}`);
    await p.locator('#nkOhne button').first().click(); await settled(p);
    assert((await state(p)).run.ortnamen.includes(dark[0]), `name of ${dark[0]} on the map: ${(await state(p)).run.ortnamen}`);
    // the number of a merged double finds the line that runs its trips, and the line says so
    await p.locator('#nkS').fill('401');
    const hit = await p.locator('#nkTreffer [role=option]').first().innerText();
    assert(hit.startsWith(T['nk.hit.alias'].replace('{a}', '401').replace('{n}', '1')), `hit: ${hit}`);
    await p.locator('#nkS').press('Enter'); await lines(p, one.id);
    assert((await p.locator('#nkZ').innerText()).includes(T['nk.line.alias'].replace('{n}', '401')), 'note of line 1');
    await go(p, `#/nachtkarte?fps=0&still&l=401`); await lines(p, one.id);
    // services outside the timetable with their source: Schrobenhausen
    const W = ORTE.weitere.filter(w => w.gem.includes(SCHROB));
    await go(p, `#/nachtkarte?fps=0&still&g=${SCHROB}`);
    await p.waitForFunction(() => !document.getElementById('nkMehr').hidden, null, { timeout: 60000 });
    const mw = await p.locator('#nkMehr .nk-mw b').allInnerTexts();
    assert(W.length > 0 && mw.length === W.length && W.every(w => mw.includes(w.n)), `services: ${mw}`);
    assert((await p.locator('#nkMehr .nk-mw a').evaluateAll(es => es.map(e => e.getAttribute('href')))).every((h, i) => h === W[i].q), 'sources');
    assert(!(await p.evaluate(() => window.__inst.some(x => x[1] >= 1000))), 'instanced drawing');
    assert(!errs.length, `errors: ${errs[0]}`);
    await c.close();
  });

  // 4.0.1: the lists lie below the map there, so a choice brings the map back into view
  await check('phone: choosing a line or a place below the map shows it on the map; the drawing rests while the map is out of view', async () => {
    const c = await ctxOf({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const p = await c.newPage(); const errs = errorsOf(p);
    await p.goto(`${base}/index.html#/nachtkarte?fps=0&g=${NEUBURG}`); await ready(p); await lines(p);
    await p.waitForFunction(() => window.__nachtkarte().orte && !document.getElementById('nkOhne').hidden, null, { timeout: 60000 });
    const share = () => p.evaluate(() => { const r = document.getElementById('nkMap').getBoundingClientRect(); return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height; });
    const inView = () => p.waitForFunction(() => { const r = document.getElementById('nkMap').getBoundingClientRect(), top = document.querySelector('.topbar, header')?.getBoundingClientRect().bottom || 0; return r.top >= top - 1 && r.bottom <= innerHeight; }, null, { timeout: 30000 });
    const down = async s => { await p.locator(s).first().evaluate(e => scrollTo(0, scrollY + e.getBoundingClientRect().top - 200)); await p.waitForFunction(() => !window.__nachtkarte().laeuft, null, { timeout: 30000 }); };
    const one = LIN.find(l => l.n === '1' && l.gem.includes(NEUBURG));
    await down('#nkOhne button'); assert(await share() < .3, `map still visible: ${await share()}`);
    await p.locator('#nkOhne button').first().tap(); await inView();
    await p.waitForFunction(() => window.__nachtkarte().laeuft, null, { timeout: 30000 });
    await down('#nkOhne button');
    await p.locator(`#nkZeit .nk-zr[data-l="${one.id}"]`).tap(); await lines(p, one.id); await inView();
    await p.waitForFunction(() => window.__nachtkarte().laeuft, null, { timeout: 30000 });
    assert(!errs.length, errs.join(' | ')); await c.close();
  });

  // 4.0.1: measuring a name while drawing makes the browser lay out the whole page again
  await check('municipality and line: drawing measures no text', async () => {
    const c = await ctxOf({ viewport: { width: 390, height: 844 } }); const p = await c.newPage();
    await c.addInitScript(() => { const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'); window.__mess = 0; Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { ...d, get() { if (this.closest('.nk-ov')) window.__mess++; return d.get.call(this); } }); });
    await p.goto(`${base}/index.html#/nachtkarte?fps=0&g=${NEUBURG}`); await ready(p); await lines(p);
    await p.waitForFunction(() => window.__nachtkarte().ortnamen.length > 0, null, { timeout: 60000 }); await p.waitForTimeout(2500);
    const count = () => p.evaluate(() => new Promise(r => { const a = window.__mess; let n = 0; const f = () => (++n < 12 ? requestAnimationFrame(f) : r(window.__mess - a)); requestAnimationFrame(f); }));
    const a = await count(); assert(a <= 2, `municipality: ${a} measurements in 12 frames`);
    const one = LIN.find(l => l.n === '1' && l.gem.includes(NEUBURG));
    await go(p, `#/nachtkarte?fps=0&l=${encodeURIComponent(one.id)}`); await lines(p, one.id); await p.waitForTimeout(1500);
    const b = await count(); assert(b <= 2, `line: ${b} measurements in 12 frames`); await c.close();
  });

  await check('day type of the app: lights, sentence and bars follow the day, the address keeps it', async () => {
    const c = await ctxOf({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage();
    await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&g=${NEUBURG}`); await ready(p);
    const g = DATA.gemeinden.find(x => x.ags === NEUBURG);
    for (const [d, pct] of [['sonntag', g.anteil_bedient_pct_sonntag], ['samstag', g.anteil_bedient_pct_samstag], ['werktag', g.anteil_bedient_pct_werktag]]) {
      await p.locator(`#fDay button[data-v="${d}"]`).click();
      await p.waitForFunction(w => document.getElementById('nkZ')?.textContent.startsWith(w), plain(I18N.de[`nk.when.${d}`]), { timeout: 60000 });
      await p.waitForFunction(d => (d === 'werktag' ? !location.hash.includes('tag=') : location.hash.includes(`tag=${d}`)), d);
      assert((await p.locator('#nkN').innerText()) === 'Neuburg a.d. Donau', `selection lost on ${d}`);
      const z = await p.locator('#nkZ').innerText();
      assert(z.startsWith(plain(I18N.de[`nk.when.${d}`])), `${d}: ${z}`);
      const bar = await p.locator('#nkT .an + i + span').innerText();
      assert(bar === `${pct.toLocaleString('de-DE', { minimumFractionDigits: 1 })} %`, `${d}: bar ${bar}, expected ${pct}`);
    }
    assert((await state(p)).run.n === WZ.length, 'map rebuilt instead of reused');
    await c.close();
  });

  await check('search, the three questions and the tour', async () => {
    const c = await ctxOf({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
    await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&tag=sonntag`); await ready(p);
    await p.locator('#nkS').fill('schrob'); await p.locator('#nkS').press('Enter');
    await p.waitForFunction(() => document.getElementById('nkN').textContent === 'Schrobenhausen');
    assert((await p.locator('#nkS').getAttribute('aria-expanded')) === 'false', 'list stays open');
    await p.locator('#nkS').fill('xyzxyz');
    assert((await p.locator('#nkTreffer').innerText()).includes(I18N.de['nk.noHit']), 'no hint for an unknown name');
    await p.locator('#nkS').press('Escape');
    // nothing runs on Sunday: red outlines, count from oepnv.json
    await p.locator('[data-q="nichts"]').click();
    const dark = DATA.gemeinden.filter(g => g.abfahrten_sonntag === 0).length;
    const z = await p.locator('#nkZ').innerText();
    assert(z.includes(`${dark} von ${DATA.gemeinden.length}`), `question "nichts": ${z}`);
    assert((await p.locator('[data-q="nichts"]').getAttribute('aria-pressed')) === 'true', 'question not marked');
    await p.locator('#nkDurch').click();
    const first = DATA.gemeinden.filter(g => g.abfahrten_sonntag === 0).sort((a, b) => b.einwohner_zensus - a.einwohner_zensus)[0];
    assert((await p.locator('#nkN').innerText()) === first.gemeinde, 'first municipality without Sunday departure');
    await p.locator('#nkNach').click();
    assert((await p.locator('#nkN').innerText()) !== first.gemeinde, 'next municipality');
    // most people affected: biggest number of inhabitants without a departure
    await p.locator('[data-q="viele"]').click();
    const top = DATA.gemeinden.map(g => [g.gemeinde, g.einwohner_zensus * (100 - g.anteil_bedient_pct_sonntag)]).sort((a, b) => b[1] - a[1])[0][0];
    assert((await p.locator('#nkN').innerText()) === top, `"viele" starts with ${top}`);
    await p.locator('[data-q="gut"]').click();
    assert(/q=gut/.test((await state(p)).hash), 'question in the address');
    // tour from the region view
    await p.locator('#nkHeim').click();
    await p.locator('#nkRund').click();
    await p.waitForFunction(() => /[?&]w=\d+/.test(location.hash));
    const name = await p.locator('#nkN').innerText();
    assert(WZ.some(w => w.n === name), `tour shows a landmark: ${name}`);
    await p.locator('.nk-gl').click({ position: { x: 30, y: 300 } });   // any click on the map stops the tour
    await p.waitForTimeout(800);
    const h1 = (await state(p)).hash;
    await p.waitForTimeout(9500);
    assert((await state(p)).hash === h1, 'tour continues after a click');
    await c.close();
  });

  await check('links: entry page "Gemeinden" (DE/EN) and the municipality profile lead to the night map', async () => {
    for (const f of ['index.html', 'en.html']) {
      const h = fs.readFileSync(path.join(ROOT, 'start', f), 'utf-8');
      const nav = h.match(/<nav aria-label="[^"]+">(.*?)<\/nav>/s)[1];
      assert(/href="\.\.\/index\.html#\/nachtkarte(\?[^"]*)?">(Gemeinden|Municipalities)</.test(nav), `${f}: header link`);
      assert(/<li><a href="\.\.\/index\.html#\/nachtkarte(\?[^"]*)?">(Gemeinden|Municipalities)<small>/.test(h), `${f}: scene 6 link`);
    }
    const c = await ctxOf({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage();
    await p.goto(`${base}/index.html#/gemeinden?sel=${NEUBURG}`);
    await p.waitForSelector('#gmNight', { timeout: 60000 });
    await p.locator('#gmNight').click(); await ready(p);
    assert((await p.locator('#nkN').innerText()) === 'Neuburg a.d. Donau', 'profile link opens the municipality');
    assert((await p.locator('#sidebar .sb-link[aria-current="page"]').getAttribute('data-id')) === 'nachtkarte', 'navigation marks the night map');
    // the night map has its own entry, first in "Netz und Verkehrsangebot", and is no module of its own (counts unchanged)
    assert((await p.locator('#sidebar .sb-group:has(.sb-link[data-id="nachtkarte"]) .sb-link').first().getAttribute('data-id')) === 'nachtkarte', 'night map first in its group');
    await p.goto(`${base}/start/?fps=0`);
    await p.locator('.kopf nav a', { hasText: 'Gemeinden' }).click(); await ready(p);
    assert((await state(p)).hash.startsWith('#/nachtkarte'), 'entry page header link');
    await c.close();
  });

  await check('sources are visible on the night map (DE/EN) and on the entry page', async () => {
    const c = await ctxOf({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
    for (const [L, a, b] of [['de', 'Gebäude: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, verändert', 'Wahrzeichen: © OpenStreetMap-Mitwirkende (ODbL)'], ['en', 'Buildings: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0, modified', 'Landmarks: © OpenStreetMap contributors (ODbL)']]) {
      for (const extra of ['fps=0&still', 'ersatz']) {
        await p.goto(`${base}/index.html#/nachtkarte?${extra}&lang=${L}`); await ready(p);
        const q = p.locator('#nkQuelle'); const txt = await q.innerText();
        assert(txt.includes(a) && txt.includes(b), `${L} ${extra}: ${txt}`);
        await q.scrollIntoViewIfNeeded();
        const top = await q.evaluate(e => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + 20, (r.top + r.bottom) / 2); return !!x && e.contains(x); });
        assert(await q.isVisible() && top, `${L} ${extra}: source line hidden`);
      }
      const start = (await (await fetch(`${base}/start/${L === 'de' ? '' : 'en.html'}`)).text()).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
      assert(start.includes(a) && start.includes(b), `entry page ${L}`);
    }
    await c.close();
  });

  // ---------- fallback ----------
  await check('fallback without WebGL2: sentence, ten figures, day types and landmarks of the municipality, no map', async () => {
    const c = await ctxOf({ viewport: { width: 1366, height: 768 } });
    await c.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a); }; });
    const p = await c.newPage();
    await p.goto(`${base}/index.html#/nachtkarte?g=${NEUBURG}`); await ready(p);
    const s = await state(p);
    assert(s.nk === 'ersatz' && s.grund === 'webgl', `state ${JSON.stringify(s)}`);
    assert(await p.locator('canvas').count() === 0, 'canvas in the fallback');
    assert(await p.locator('#nkL svg').count() === 10 && (await p.locator('#nkZ').innerText()).length > 20, 'figures and sentence');
    assert(await p.locator('#nkT > span').count() === 6, 'day types');
    const list = await p.locator('#nkOrte li').allInnerTexts();
    assert(list.length === WZ.filter(w => w.g === NEUBURG).length && list.includes('Schloss Neuburg'), `landmarks ${list}`);
    await p.waitForFunction(() => document.querySelectorAll('#nkZeit .nk-zr').length > 0 && !document.getElementById('nkOhne').hidden, null, { timeout: 60000 });
    const dark = ORTE.gemeinden[NEUBURG].orte.filter(o => o[4] > 0 && !o[5]).map(o => o[0]);
    assert((await p.locator('#nkOhne li').allInnerTexts()).every(x => dark.includes(x.split(' · ')[0])), 'places without a departure in the fallback');
    assert((await p.locator('.nk-hinweis').innerText()).length > 20, 'no note why the map is missing');
    await p.locator('#nkS').fill('Eichst'); await p.locator('#nkS').press('Enter');
    assert((await p.locator('#nkN').innerText()) === 'Eichstätt', 'search in the fallback');
    await p.locator('#fDay button[data-v="sonntag"]').click();
    await p.waitForFunction(() => document.getElementById('nkZ')?.textContent.startsWith('Am Sonntag'), null, { timeout: 60000 }).catch(() => {});
    assert((await p.locator('#nkZ').innerText()).startsWith('Am Sonntag'), 'day type in the fallback');
    await c.close();
  });
  await check('fallback with reduced motion', async () => {
    const c = await ctxOf({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' }); const p = await c.newPage();
    await p.goto(`${base}/index.html#/nachtkarte`); await ready(p);
    const s = await state(p);
    assert(s.nk === 'ersatz' && s.grund === 'bewegung', `state ${JSON.stringify(s)}`);
    await c.close();
  });
  await check('frame rate: at least 30 frames per second on this machine, otherwise the fallback', async () => {
    const c = await ctxOf({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage();
    await p.goto(`${base}/index.html#/nachtkarte`); await ready(p);
    const fps = await p.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
    // the map lowers its resolution first and gives up only after three seconds below the limit at the lowest one,
    // so wait until it either runs at 30 frames per second for a while or has switched to the fallback
    await p.waitForFunction(() => {
      if (document.documentElement.dataset.nachtkarte === 'ersatz') return true;
      const s = window.__nachtkarte && window.__nachtkarte(); if (!s) return false;
      window.__gut = s.ms <= 1000 / 30 ? (window.__gut || performance.now()) : 0;
      return window.__gut && performance.now() - window.__gut > 5000;
    }, null, { timeout: 90000, polling: 250 }).catch(() => {});
    const s = await state(p);
    const ok = s.nk === 'ersatz' ? s.grund === 'bildrate' : s.run && s.run.ms <= 1000 / 30;
    results.push(['INFO', `frame rate: ${fps.toFixed(1)} rAF/s, map ${s.nk === 'ersatz' ? `replaced by the fallback (${s.grund})` : `${(1000 / s.run.ms).toFixed(1)} frames/s at resolution ${s.run.cap}`}`, 0]);
    assert(ok, `below 30 frames per second without fallback: ${JSON.stringify(s)}`);
    if (s.nk === 'ersatz') assert(await p.locator('canvas').count() === 0 && (await p.locator('.nk-hinweis').innerText()).length > 20, 'fallback after low frame rate incomplete');
    await c.close();
  });
  await check('no instanced drawing: every draw call uses indexed triangles', async () => {
    const c = await ctxOf({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage();
    await p.addInitScript(() => { window.__draw = 0; const P = WebGL2RenderingContext.prototype, o = P.drawElements; P.drawElements = function (...a) { window.__draw++; return o.apply(this, a); }; });
    await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&w=${SCHLOSS}`); await settled(p);
    await go(p, `#/nachtkarte?fps=0&still&l=${TENQ}`); await lines(p, TEN); await settled(p);
    const r = await p.evaluate(() => ({ inst: window.__inst, draw: window.__draw }));
    assert(!r.inst.length, `instanced draw calls: ${JSON.stringify(r.inst.slice(0, 3))}`);
    assert(r.draw > 0, 'no indexed draw calls');
    await c.close();
  });

  // ---------- no text on other text ----------
  for (const L of ['de', 'en']) {
    await check(`no text lies on other text, map, eleven window sizes, region, municipality, landmark (${L.toUpperCase()})`, async () => {
      const bad = [];
      for (const [w, h] of VIEWPORTS) {
        const c = await ctxOf({ viewport: { width: w, height: h } }); const p = await c.newPage();
        await p.goto(`${base}/index.html#/nachtkarte?fps=0&still&lang=${L}`); await ready(p); await p.evaluate(() => document.fonts.ready);
        for (const [name, extra] of [['region', ''], ['municipality', `&g=${NEUBURG}`], ['landmark', `&w=${SCHLOSS}`], ['question', '&tag=sonntag&q=nichts'], ['line', `&l=${TENQ}&uhr=480`], ['municipality with lines', `&g=${INGOLSTADT}`], ['municipality with lines, Sunday, services', `&g=${SCHROB}&tag=sonntag`]]) {
          if (extra) await go(p, `#/nachtkarte?fps=0&still&lang=${L}${extra}`);
          if (name.includes('line')) await lines(p, name === 'line' ? TEN : '');
          await settled(p);
          await noOverlapWhileScrolling(p, `${w}×${h} ${name}`, bad);
        }
        await c.close();
      }
      assert(!bad.length, bad.slice(0, 6).join(' ; '));
    });
    await check(`no text lies on other text, fallback, eleven window sizes (${L.toUpperCase()})`, async () => {
      const bad = [];
      for (const [w, h] of VIEWPORTS) {
        const c = await ctxOf({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }); const p = await c.newPage();
        await p.goto(`${base}/index.html#/nachtkarte?lang=${L}&g=${NEUBURG}`); await ready(p); await p.evaluate(() => document.fonts.ready);
        await noOverlapWhileScrolling(p, `${w}×${h}`, bad);
        await c.close();
      }
      assert(!bad.length, bad.slice(0, 6).join(' ; '));
    });
  }

  // ---------- Pages sub-path ----------
  await check('Pages sub-path: night map, tiles and fallback load under the project path, only local requests', async () => {
    const sub = await serve(SUB), b2 = `http://127.0.0.1:${sub.address().port}${SUB}`;
    for (const [o, mode] of [[{}, 'bereit'], [{ reducedMotion: 'reduce' }, 'ersatz']]) {
      const c = await ctxOf({ viewport: { width: 1440, height: 900 }, ...o }); const p = await c.newPage();
      const bad = [], foreign = []; p.on('response', r => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); }); p.on('pageerror', e => bad.push(e.message));
      p.on('request', r => { if (!r.url().startsWith(b2) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) foreign.push(r.url()); });
      await p.goto(`${b2}/index.html#/nachtkarte?fps=0&still&w=${SCHLOSS}`); await ready(p);
      const s = await state(p);
      assert(s.nk === mode, `${mode}: ${JSON.stringify(s)}`);
      if (mode === 'bereit') { await settled(p); const r = (await state(p)).run; assert(r.kacheln > 0 && r.fehler === 0, `tiles under the sub-path: ${JSON.stringify(r)}`); }
      await p.goto(`${b2}/start/?fps=0`); await p.locator('.kopf nav a').nth(1).click(); await ready(p);
      assert(!bad.length, `sub-path: ${bad[0]}`);
      assert(!foreign.length, `foreign request: ${foreign[0]}`);
      await c.close();
    }
    sub.close();
  });

  await browser.close();
  srv.close();
  for (const [s, n, ms] of results) console.log(`${s}  ${n}${ms ? `  (${(ms / 1000).toFixed(1)} s)` : ''}`);
  const n = results.filter(r => r[0] !== 'INFO').length;
  console.log(`\n${n - failures}/${n} passed`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
