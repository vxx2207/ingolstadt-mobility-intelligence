// Screenshots and print examples of the Reporting Center (docs/reporting/img).
// Run: BASE=http://localhost:8000 node scripts/report_shots.mjs   (needs playwright)
// Screen views at 1920 x 1080 and 390 x 844, the print layout (print media, A4 width)
// and one PDF per report type via the browser's print engine.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8000';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'reporting', 'img');
fs.mkdirSync(OUT, { recursive: true });

const REPORTS = [
  ['management', '#/berichte?lang=de'],
  ['kreis', '#/berichte?typ=kreis&kreis=09185&tag=sonntag&lang=de'],
  ['gemeinde', '#/berichte?typ=gemeinde&gem=09186152&lang=de'],
];

const browser = await pw.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
await ctx.route('**/tile.openstreetmap.org/**', r => r.abort());
const page = await ctx.newPage();
const go = async (hash, w = 1920, h = 1080) => {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('about:blank');
  await page.goto(`${BASE}/index.html${hash}`);
  await page.waitForSelector('#rpSheet, .rp-empty', { timeout: 30000 });
  await page.waitForTimeout(400);
};
const out = [];
for (const [id, hash] of REPORTS) {
  await go(hash);
  await page.screenshot({ path: path.join(OUT, `report_${id}_1920.png`) });
  out.push(`report_${id}_1920.png`);
}
await go('#/berichte?typ=kreis&kreis=09185&lang=en');
await page.screenshot({ path: path.join(OUT, 'report_kreis_1920_en.png') }); out.push('report_kreis_1920_en.png');
await go('#/berichte?typ=gemeinde&gem=09186152&lang=de', 390, 844);
await page.screenshot({ path: path.join(OUT, 'report_gemeinde_390.png'), fullPage: false }); out.push('report_gemeinde_390.png');

// print layout: print media at A4 content width; first page height of the sheet
for (const [id, hash] of REPORTS) {
  await go(hash, 794, 1123);
  await page.emulateMedia({ media: 'print' });
  await page.screenshot({ path: path.join(OUT, `print_${id}_a4.png`), fullPage: true });
  await page.pdf({ path: path.join(OUT, `bericht_${id}.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true });
  await page.emulateMedia({ media: 'screen' });
  out.push(`print_${id}_a4.png`, `bericht_${id}.pdf`);
}
await browser.close();
console.log(out.join('\n'));
