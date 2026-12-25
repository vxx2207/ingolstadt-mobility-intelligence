// Browser tests for the entry page "Ein Tag im Netz" (dashboard/start/).
//
// Run:   node tests/e2e/startseite.e2e.mjs
// Needs: the `playwright` npm package (NODE_PATH or PLAYWRIGHT_MODULE) with Chromium. WebGL2 comes
//        from software rendering (SwiftShader), so the frame rate is low: tests of the animated view
//        pass ?fps=0 (no frame-rate fallback) and, for exact frames, ?p=<scene>&t=<hour>.
// Covers: all six scenes (DE/EN), scrolling, day switch, clock and timeline, fallback view (no
// JavaScript, no WebGL2, reduced motion, low frame rate), keyboard and focus, resting in the
// background, no text on other text at nine window sizes, requests and transfer size, and the
// Pages sub-path. The script serves dashboard/ itself on a free local port.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dashboard');
const SUB = '/ingolstadt-mobility-intelligence';      // GitHub Pages project path
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.txt': 'text/plain' };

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

// expected texts come from the generated pages themselves (no figures written into the test)
const html = L => fs.readFileSync(path.join(ROOT, 'start', L === 'de' ? 'index.html' : 'en.html'), 'utf-8');
const strip = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const headings = L => [...html(L).matchAll(/<section class="p" id="szene-\d">(.*?)<\/section>/gs)].map(m => strip((m[1].match(/<h[12][^>]*>(.*?)<\/h[12]>/s) || [])[1] || ''));
const ENTRY = { de: '/start/', en: '/start/en.html' };
const HOURS = [7.4, 7.4, 7.4, 7.4, 13.5, 13.5];
const VIEWPORTS = [[1134, 631], [1000, 560], [1366, 768], [1440, 900], [1920, 1080], [768, 1024], [390, 844], [320, 568], [844, 390]];
const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const ready = p => p.waitForFunction(() => ['bereit', 'ersatz'].includes(document.documentElement.dataset.netz), null, { timeout: 90000 });
const state = p => p.evaluate(() => ({ an: document.documentElement.classList.contains('an'), netz: document.documentElement.dataset.netz, grund: document.documentElement.dataset.grund, szene: document.documentElement.dataset.szene, run: window.__netz ? window.__netz() : null }));
// the panel that is visible, and which panels can take focus
const panels = p => p.evaluate(() => [...document.querySelectorAll('.p')].map(e => ({ id: e.id, op: +getComputedStyle(e).opacity, vis: getComputedStyle(e).visibility, inert: e.inert })));
async function toScene(p, i) {
  await p.evaluate(i => scrollTo(0, Math.round(i * 1.2 * innerHeight)), i);
  await p.waitForFunction(i => { const s = window.__netz && window.__netz(); return s && Math.abs(s.p - i) < 0.002 && document.documentElement.dataset.szene === String(i); }, i, { timeout: 60000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  // clock, timeline and scroll hint fade for 0.4 s; on a busy computer the scene is reached before they are gone
  await p.evaluate(() => Promise.allSettled([...document.querySelectorAll('.z')].flatMap(e => e.getAnimations()).map(a => a.finished)));
}
// visible text boxes (glyph band of each line), and pairs of different text nodes that overlap
const overlaps = p => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, boxes = [];
  const eff = e => { let o = 1; for (let x = e; x && x.nodeType === 1; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none') return 0; o *= +cs.opacity; } return o; };
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.textContent.trim() ? 1 : 2) });
  let id = 0;
  for (let n = tw.nextNode(); n; n = tw.nextNode(), id++) {
    const e = n.parentElement;
    if (e.closest('noscript,script,style,.sr-only,.skip')) continue;
    if (document.documentElement.classList.contains('an') && e.closest('.namen')) continue;   // visually hidden list for screen readers
    if (getComputedStyle(e).visibility !== 'visible' || eff(e) < 0.05) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) {
      if (b.width < 1 || b.height < 1 || b.right < 0 || b.bottom < 0 || b.left > W || b.top > H) continue;
      const k = b.height * 0.2;   // glyph band without the empty part of the line box
      boxes.push({ id, t: n.textContent.trim().slice(0, 28), x0: b.left, x1: b.right, y0: b.top + k, y1: b.bottom - k, out: b.left < -1 || b.right > W + 1 || b.top < -1 || b.bottom > H + 1, panel: !!e.closest('.an .p') });
    }
  }
  const hits = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.id === b.id) continue;
    if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1) hits.push(`"${a.t}" / "${b.t}"`);
  }
  return { hits, cut: boxes.filter(b => b.out && b.panel).map(b => b.t), n: boxes.length };
});

async function main() {
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await pw.chromium.launch({ args: GL_ARGS });
  const ctxOf = (o = {}) => browser.newContext({ locale: 'de-DE', viewport: { width: 1440, height: 900 }, ...o });

  await check('entry page has WebGL2 in this test browser (precondition)', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.goto(`${base}/start/?p=0&t=7.4&fps=0`); await ready(p);
    const s = await state(p);
    assert(s.an && s.netz === 'bereit', `animated view not running: ${JSON.stringify(s)}`);
    await c.close();
  });

  for (const L of ['de', 'en']) {
    await check(`all six scenes (${L.toUpperCase()}, 1440 px): one visible panel, its heading, a drawn frame`, async () => {
      const want = headings(L);
      assert(want.length === 6 && want.every(Boolean), `page has ${want.length} scenes with headings`);
      const c = await ctxOf(); const p = await c.newPage();
      const errors = []; p.on('pageerror', e => errors.push(e.message));
      for (let i = 0; i < 6; i++) {
        await p.goto(`${base}${ENTRY[L]}?p=${i}&t=${HOURS[i]}&fps=0`); await ready(p);
        const s = await state(p);
        assert(s.an && s.szene === String(i), `scene ${i + 1}: state ${JSON.stringify(s)}`);
        const ps = await panels(p);
        ps.forEach((x, j) => {
          if (j === i) assert(x.op > 0.98 && x.vis === 'visible' && !x.inert, `scene ${i + 1} panel not visible: ${JSON.stringify(x)}`);
          else assert(x.op < 0.02 && x.vis === 'hidden' && x.inert, `scene ${j + 1} visible or focusable in scene ${i + 1}: ${JSON.stringify(x)}`);
        });
        const h = await p.locator(`#szene-${i + 1} :is(h1,h2)`).first().innerText();
        assert(h.replace(/\s+/g, ' ').trim() === want[i] || i === 0, `scene ${i + 1} heading "${h}" != "${want[i]}"`);
        // the canvas shows the network: enough bright pixels (preserveDrawingBuffer in resting mode)
        const lit = await p.evaluate(() => { const c = document.getElementById('gl'), o = document.createElement('canvas'); o.width = 240; o.height = 150; const g = o.getContext('2d'); g.drawImage(c, 0, 0, 240, 150); const d = g.getImageData(0, 0, 240, 150).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] + d[k + 1] + d[k + 2] > 180) n++; return n; });
        assert(lit > 150, `scene ${i + 1}: canvas almost empty (${lit} bright pixels)`);
      }
      assert(!errors.length, `page errors: ${errors[0]}`);
      await c.close();
    });
  }

  await check('scrolling walks through the six scenes and hands over to the light section', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.goto(`${base}/start/?fps=0`); await ready(p);
    for (let i = 0; i < 6; i++) {
      await toScene(p, i);
      const ps = await panels(p);
      assert(ps[i].op > 0.98 && ps.filter((x, j) => j !== i).every(x => x.inert && x.vis === 'hidden'), `scene ${i + 1} after scrolling: ${JSON.stringify(ps.map(x => x.op.toFixed(2)))}`);
      const clock = await p.locator('.clock').evaluate(e => getComputedStyle(e).visibility);
      assert((i <= 2) === (clock === 'visible'), `clock visibility ${clock} in scene ${i + 1}`);
    }
    // the light section covers the stage: drawing stops, and starts again when scrolling back
    await p.locator('#projekt').evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY + 10));
    await p.waitForFunction(() => !window.__netz().laeuft, null, { timeout: 10000 });
    await toScene(p, 5);
    assert((await state(p)).run.laeuft, 'animation did not restart after scrolling back');
    await c.close();
  });

  await check('day switch: buttons, keyboard and the automatic Sunday in scene 3', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.goto(`${base}/start/?fps=0`); await ready(p);
    const html1 = JSON.parse(await p.locator('#h').getAttribute('data-t'));
    const pressed = () => p.locator('.days [aria-pressed="true"]').evaluate(e => +e.dataset.d);
    assert(await p.locator('h1').innerText() === html1[0] && await pressed() === 0, 'weekday is not the start');
    await p.locator('.days [data-d="1"]').click();
    assert(await p.locator('h1').innerText() === html1[1] && await pressed() === 1, 'Saturday not selected by click');
    await p.locator('.days [data-d="2"]').focus(); await p.keyboard.press('Enter');
    assert(await p.locator('h1').innerText() === html1[2] && await pressed() === 2, 'Sunday not selected by keyboard');
    await p.locator('.days [data-d="0"]').focus(); await p.keyboard.press('Space');
    assert(await p.locator('h1').innerText() === html1[0], 'weekday not selected by Space');
    await toScene(p, 2);
    assert(await pressed() === 2 && await p.locator('#szene-3 .num').innerText() === (await p.locator('#z').getAttribute('data-n').then(JSON.parse)).at(2).toLocaleString('de-DE'), 'scene 3 does not show Sunday');
    assert(await p.locator('h1').count() === 1, 'more than one h1');
    await c.close();
  });

  await check('clock can be stopped, timeline moves with the arrow keys', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.goto(`${base}/start/?fps=0`); await ready(p);
    const t1 = await p.locator('#c').innerText(); await p.waitForTimeout(1500);
    assert(await p.locator('#c').innerText() !== t1, 'clock does not run');
    await p.locator('#play').click();
    assert(/Abspielen/.test(await p.locator('#play').innerText()), 'play button label not switched');
    const t2 = await p.locator('#c').innerText(); await p.waitForTimeout(1500);
    assert(await p.locator('#c').innerText() === t2, 'clock runs after stopping');
    await p.locator('#tl').focus(); await p.keyboard.press('Home');
    await p.waitForFunction(() => document.getElementById('tl').getAttribute('aria-valuetext') === '04:00');
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    await p.waitForFunction(() => document.getElementById('tl').getAttribute('aria-valuetext') === '04:20');
    await p.keyboard.press('PageUp');
    await p.waitForFunction(() => document.getElementById('c').textContent === '05:20');
    await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(() => document.getElementById('tl').getAttribute('aria-valuenow') === '310');
    await p.locator('#play').press('Enter');
    assert(/Anhalten/.test(await p.locator('#play').innerText()), 'clock does not start again by keyboard');
    await c.close();
  });

  await check('keyboard: every focus stop is visible, has a focus ring and lies outside hidden scenes', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.goto(`${base}/start/?fps=0`); await ready(p);
    const stops = [];
    for (let k = 0; k < 40; k++) {
      await p.keyboard.press('Tab');
      const f = await p.evaluate(() => {
        const e = document.activeElement; if (!e || e === document.body) return null;
        let o = 1; for (let x = e; x && x.nodeType === 1; x = x.parentElement) o *= +getComputedStyle(x).opacity;
        const cs = getComputedStyle(e), r = e.getBoundingClientRect();
        return { t: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30), o, vis: cs.visibility, ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2, inScene: e.closest('.p')?.id || null, inert: !!e.closest('[inert]'), w: r.width, h: r.height };
      });
      if (!f) break;
      stops.push(f);
    }
    assert(stops.length >= 10, `only ${stops.length} focus stops`);
    for (const f of stops) {
      assert(!f.inert && f.vis === 'visible' && f.w > 0 && f.h > 0, `focus on a hidden element: ${JSON.stringify(f)}`);
      assert(f.o > 0.9 || f.t === '', `focus on an element with opacity ${f.o.toFixed(2)}: ${f.t}`);
      assert(f.ring, `no visible focus ring on "${f.t}"`);
      assert(!f.inScene || f.inScene === 'szene-1', `focus reaches hidden ${f.inScene}: ${f.t}`);
    }
    for (const want of ['Übersicht', 'Gemeinden', 'Erreichbarkeit', 'Szenario-Simulator', 'Berichte', 'Methodik', 'Geführte Demo', 'Repository auf GitHub', 'English', 'Sonntag im Detail ansehen'])
      assert(stops.some(f => f.t === want), `"${want}" not reachable with the keyboard`);
    await c.close();
  });

  await check('animation rests while the page is in the background', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.goto(`${base}/start/?fps=0`); await ready(p);
    assert((await state(p)).run.laeuft, 'animation not running');
    await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForFunction(() => !window.__netz().laeuft, null, { timeout: 10000 });
    const t = await p.locator('#c').innerText(); await p.waitForTimeout(1200);
    assert(await p.locator('#c').innerText() === t, 'clock moved in the background');
    await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForFunction(() => window.__netz().laeuft, null, { timeout: 10000 });
    await c.close();
  });

  // ---------- fallback view ----------
  const fallbackFacts = async (p, L) => {
    const txt = await p.locator('main').innerText();
    for (const h of headings(L)) assert(txt.replace(/\s+/g, ' ').includes(h.replace(/\s+/g, ' ')), `fallback misses scene heading "${h}"`);
    const ps = await panels(p);
    assert(ps.every(x => x.op > 0.98 && x.vis === 'visible' && !x.inert), 'fallback: a scene is hidden');
    assert(!(await p.evaluate(() => document.documentElement.classList.contains('an'))), 'fallback still in animated mode');
  };
  for (const L of ['de', 'en']) {
    await check(`fallback without JavaScript (${L.toUpperCase()}): all six scenes with still images`, async () => {
      const c = await ctxOf({ javaScriptEnabled: false }); const p = await c.newPage();
      const urls = []; p.on('request', r => urls.push(r.url()));
      await p.goto(`${base}${ENTRY[L]}`);
      await fallbackFacts(p, L);
      const imgs = await p.locator('.still img').evaluateAll(a => a.map(i => ({ alt: i.alt, src: i.getAttribute('src'), lazy: i.loading })));
      assert(imgs.length === 6 && imgs.every(i => i.alt.length > 20 && i.lazy === 'lazy' && /bild\/szene-\d-960\.jpg$/.test(i.src)), `still images: ${JSON.stringify(imgs)}`);
      await p.locator('#szene-6').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
      const ok = await p.locator('.still img').evaluateAll(a => a.filter(i => i.complete && i.naturalWidth > 0).length);
      assert(ok === 6, `${ok} of 6 still images loaded`);
      assert(!urls.some(u => /netz\.(js|json)/.test(u)), 'scripts or data loaded without JavaScript');
      await c.close();
    });
  }
  await check('fallback with reduced motion: nothing runs, stills load only now', async () => {
    const c = await ctxOf({ reducedMotion: 'reduce' }); const p = await c.newPage();
    const urls = []; p.on('request', r => urls.push(r.url()));
    await p.goto(`${base}/start/`); await ready(p);
    await fallbackFacts(p, 'de');
    assert(await p.evaluate(() => typeof window.__netz) === 'undefined', 'animation started with reduced motion');
    assert(!urls.some(u => /netz\.json/.test(u)), 'animation data loaded with reduced motion');
    await p.waitForFunction(() => document.querySelectorAll('.still img').length === 6);
    await c.close();
  });
  await check('fallback without WebGL2', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; });
    await p.goto(`${base}/start/en.html`); await ready(p);
    await fallbackFacts(p, 'en');
    await c.close();
  });
  // 4.0.1: the animation is built in small steps, so the page stays usable; the fallback may take over in between
  await check('building the animation leaves pauses, and a loss of the graphics context in between leads to the fallback for good', async () => {
    const steps = () => { const M = window.MessageChannel; window.__schritte = 0; window.MessageChannel = function () { window.__schritte++; if (window.__abbruch === window.__schritte) document.getElementById('gl').dispatchEvent(new Event('webglcontextlost', { cancelable: true })); return new M(); }; };
    const c = await ctxOf(); const p = await c.newPage(); await p.addInitScript(steps);
    await p.goto(`${base}/start/?fps=0`); await ready(p);
    const n = await p.evaluate(() => window.__schritte); assert(n >= 12, `only ${n} steps`); await c.close();
    const c2 = await ctxOf(); const q = await c2.newPage(); const errs = []; q.on('pageerror', e => errs.push(e.message)); q.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await q.addInitScript(steps); await q.addInitScript(() => { window.__abbruch = 10; });
    await q.goto(`${base}/start/`); await ready(q); await q.waitForTimeout(1500);
    const s = await state(q); assert(s.netz === 'ersatz' || (await q.evaluate(() => document.documentElement.dataset.netz)) === 'ersatz', 'animation started after the fallback');
    assert(s.grund === 'webgl', `reason ${s.grund}`); await fallbackFacts(q, 'de'); assert(!errs.length, errs.join(' | '));
    await c2.close();
  });
  await check('fallback when the frame rate stays below the limit, at the current scene', async () => {
    const c = await ctxOf({ viewport: { width: 1000, height: 560 } }); const p = await c.newPage();
    await p.goto(`${base}/start/?fps=1000`); await ready(p);
    await p.evaluate(() => scrollTo(0, 3 * 1.2 * innerHeight));
    await p.waitForFunction(() => document.documentElement.dataset.netz === 'ersatz', null, { timeout: 60000 });
    const s = await state(p);
    assert(s.grund === 'bildrate', `fallback reason ${s.grund}`);
    await fallbackFacts(p, 'de');
    assert((await p.locator('.ersatz-hinweis').innerText()).length > 20, 'no note that the animation is off');
    const top = await p.locator('#szene-4').evaluate(e => Math.round(e.getBoundingClientRect().top));
    assert(Math.abs(top) <= 2, `fallback does not open at scene 4 (top ${top})`);
    await c.close();
  });

  // ---------- no text on other text ----------
  for (const L of ['de', 'en']) {
    await check(`no text lies on other text, animated view, nine window sizes (${L.toUpperCase()})`, async () => {
      const bad = [];
      for (const [w, h] of VIEWPORTS) {
        const c = await ctxOf({ viewport: { width: w, height: h } }); const p = await c.newPage();
        await p.goto(`${base}${ENTRY[L]}?fps=0`); await ready(p);
        await p.evaluate(() => document.fonts.ready);
        await p.locator('#play').click();          // resting clock: stable text
        for (let i = 0; i < 6; i++) {
          await toScene(p, i);
          const r = await overlaps(p);
          if (r.hits.length) bad.push(`${w}×${h} scene ${i + 1}: ${r.hits.slice(0, 3).join(', ')}`);
          if (r.cut.length) bad.push(`${w}×${h} scene ${i + 1}: text outside the window: ${r.cut.slice(0, 2).join(', ')}`);
        }
        await c.close();
      }
      assert(!bad.length, bad.slice(0, 6).join(' ; '));
    });
    await check(`no text lies on other text, fallback view, nine window sizes (${L.toUpperCase()})`, async () => {
      const bad = [];
      for (const [w, h] of VIEWPORTS) {
        const c = await ctxOf({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }); const p = await c.newPage();
        await p.goto(`${base}${ENTRY[L]}`); await ready(p); await p.evaluate(() => document.fonts.ready);
        const total = await p.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < total; y += Math.round(h * 0.8)) {
          await p.evaluate(y => scrollTo(0, y), y);
          const r = await overlaps(p);
          if (r.hits.length) bad.push(`${w}×${h} at ${y}px: ${r.hits.slice(0, 3).join(', ')}`);
        }
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 1) bad.push(`${w}×${h}: ${over}px horizontal overflow`);
        await c.close();
      }
      assert(!bad.length, bad.slice(0, 6).join(' ; '));
    });
  }

  // ---------- requests, size, sub-path ----------
  for (const L of ['de', 'en']) {
    await check(`entry page (${L.toUpperCase()}) loads only local files, at most 1.5 MB, no still images`, async () => {
      const c = await ctxOf(); const p = await c.newPage();
      const reqs = []; p.on('requestfinished', async r => { const s = await r.sizes().catch(() => null); reqs.push({ u: r.url(), b: s ? s.responseBodySize + s.responseHeadersSize : 0 }); });
      await p.goto(`${base}${ENTRY[L]}?fps=0`); await ready(p); await p.waitForTimeout(1000);
      const foreign = reqs.filter(r => !r.u.startsWith(base) && !r.u.startsWith('data:'));
      assert(!foreign.length, `foreign request: ${foreign[0]?.u}`);
      assert(!reqs.some(r => /\/bild\//.test(r.u)), 'still images loaded in the animated view');
      const total = reqs.reduce((a, r) => a + r.b, 0);
      assert(total > 0 && total <= 1.5e6, `transferred ${total} bytes`);
      const scripts = await p.evaluate(() => [...document.scripts].map(s => s.getAttribute('src')));
      assert(scripts.length === 1 && scripts[0] === 'netz.js', `scripts: ${JSON.stringify(scripts)}`);
      await c.close();
    });
  }
  await check('rebuilt Pages artefact: entry page runs under the project sub-path', async () => {
    const sub = await serve(SUB), b2 = `http://127.0.0.1:${sub.address().port}${SUB}`;
    for (const [o, mode] of [[{}, 'bereit'], [{ reducedMotion: 'reduce' }, 'ersatz'], [{ javaScriptEnabled: false }, null]]) {
      const c = await ctxOf(o); const p = await c.newPage();
      const bad = []; p.on('response', r => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); }); p.on('pageerror', e => bad.push(e.message));
      for (const u of ['/start/', '/start/en.html']) {
        await p.goto(`${b2}${u}${mode === 'bereit' ? '?fps=0' : ''}`);
        if (mode) { await ready(p); assert((await state(p)).netz === mode, `${u}: ${JSON.stringify(await state(p))}`); }
        await p.locator('#szene-6').scrollIntoViewIfNeeded().catch(() => {});
        await p.waitForTimeout(400);
        await p.evaluate(() => document.fonts.ready);
        assert(await p.evaluate(() => document.fonts.check('600 20px Barlow')), `${u}: font not loaded under the sub-path`);
      }
      assert(!bad.length, `sub-path: ${bad[0]}`);
      await c.close();
    }
    sub.close();
  });

  await check('typeface Barlow: three weights loaded, umlauts and ß from Barlow, figures of equal width', async () => {
    const c = await ctxOf(); const p = await c.newPage();
    await p.goto(`${base}/start/?p=0&t=7.4&fps=0`); await ready(p); await p.evaluate(() => document.fonts.ready);
    const r = await p.evaluate(async () => {
      await Promise.all([300, 400, 600].map(w => document.fonts.load(`${w} 40px Barlow`, 'Ää')));
      const m = document.createElement('span'); m.style.cssText = 'position:absolute;white-space:pre;font-size:40px'; document.body.append(m);
      const wd = (font, t, tab) => { m.style.fontFamily = font; m.style.fontVariantNumeric = tab ? 'tabular-nums' : 'normal'; m.textContent = t; return m.getBoundingClientRect().width; };
      const glyphs = [...'ÄÖÜäöüß€„“–'].filter(ch => wd('Barlow, monospace', ch.repeat(6)) === wd('monospace', ch.repeat(6)));
      const tab = [...'0123456789'].map(d => wd('Barlow', d.repeat(8), true)), prop = [...'0123456789'].map(d => wd('Barlow', d.repeat(8), false));
      return { loaded: [300, 400, 600].map(w => document.fonts.check(`${w} 40px Barlow`)), glyphs, tabEqual: Math.max(...tab) - Math.min(...tab) < 0.5, propDiffers: Math.max(...prop) - Math.min(...prop) > 2, used: getComputedStyle(document.getElementById('c')).fontVariantNumeric };
    });
    assert(r.loaded.every(Boolean), `weights not loaded: ${r.loaded}`);
    assert(!r.glyphs.length, `glyphs missing in Barlow: ${r.glyphs.join(' ')}`);
    assert(r.tabEqual && r.propDiffers, `tabular figures not available: ${JSON.stringify(r)}`);
    assert(r.used.includes('tabular-nums'), 'clock does not use tabular figures');
    await c.close();
  });

  await check('German and English pages are in step', async () => {
    const shape = L => { const s = html(L); return { scenes: (s.match(/<section class="p"/g) || []).length, links: (s.match(/<a /g) || []).length, imgs: (s.match(/<img /g) || []).length, h1: (s.match(/<h1/g) || []).length, notes: (s.match(/<li>/g) || []).length }; };
    const de = shape('de'), en = shape('en');
    assert(JSON.stringify(de) === JSON.stringify(en), `DE ${JSON.stringify(de)} / EN ${JSON.stringify(en)}`);
  });

  await browser.close();
  srv.close();
  for (const [s, n, ms] of results) console.log(`${s}  ${n}  (${(ms / 1000).toFixed(1)} s)`);
  console.log(`\n${results.length - failures}/${results.length} passed`);
  process.exit(failures ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
