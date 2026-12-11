// Ingobility 3.0: cold-start measurement of the static entry page under the same lab conditions as the
// Codex UX audit (390 x 844, 4x CPU slowdown, 150 ms latency, 200 kB/s down, 90 kB/s up; desktop 1440 x 900).
// A local gzip static server mirrors compressed delivery. Writes docs/review/3.0/perf-landing.json.
//   node scripts/measure_landing.mjs            (3 cold starts per device)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');   // resolves via NODE_PATH

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'dashboard');
const REPS = Number(process.env.UX_REPS || 3);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

const srv = http.createServer((req, res) => {
  let f = path.join(DASH, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(DASH) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(f), body = fs.readFileSync(f);
  const gz = ext !== '.woff2' && ext !== '.png';
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
  res.end(gz ? zlib.gzipSync(body) : body);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${srv.address().port}`;

function observe() {
  window.__lcp = []; window.__lt = [];
  new PerformanceObserver(l => window.__lcp.push(...l.getEntries())).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(l => window.__lt.push(...l.getEntries())).observe({ type: 'longtask', buffered: true });
}
const browser = await chromium.launch();
const samples = [];
for (const mobile of [false, true]) {
  for (let i = 0; i < REPS; i++) {
    const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'de-DE' } : { viewport: { width: 1440, height: 900 }, locale: 'de-DE' });
    const page = await ctx.newPage();
    const requests = [];
    page.on('request', r => requests.push(new URL(r.url()).pathname));
    if (mobile) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 90000, connectionType: 'cellular4g' });
    }
    await page.addInitScript(observe);
    await page.goto(`${origin}/start/`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      const lcp = window.__lcp.at(-1);
      return { fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null, lcp: lcp?.startTime ?? null, lcpTarget: lcp?.element?.tagName ?? null,
        load: nav.loadEventEnd, payloadBytes: nav.encodedBodySize + res.reduce((a, e) => a + e.encodedBodySize, 0),
        decodedBytes: nav.decodedBodySize + res.reduce((a, e) => a + e.decodedBodySize, 0), requests: res.length + 1,
        blocking: window.__lt.reduce((a, e) => a + Math.max(0, e.duration - 50), 0) };
    });
    m.plotly = requests.some(u => /plotly/.test(u));
    m.appData = requests.some(u => /oepnv\.json|\/sim\/|acc\.json/.test(u));
    samples.push({ device: mobile ? 'mobil' : 'desktop', rep: i + 1, ...m });
    console.log(mobile ? 'mobil' : 'desktop', i + 1, Math.round(m.lcp), m.lcpTarget, m.payloadBytes, 'plotly', m.plotly);
    await ctx.close();
  }
}
await browser.close();
srv.close();
const out = path.join(ROOT, 'docs', 'review', '3.0', 'messprotokolle', 'performance-einstieg.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ page: '/start/', conditions: 'Chromium; desktop 1440x900; mobile 390x844, 4x CPU, 150 ms, 200 kB/s down, 90 kB/s up; gzip except woff2', generated: new Date().toISOString(), samples }, null, 1) + '\n');
