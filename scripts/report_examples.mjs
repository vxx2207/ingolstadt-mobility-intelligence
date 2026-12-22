// Example reports of the Reporting Center (docs/reporting/beispiele/<slug>/).
// Run: node scripts/report_examples.mjs   (PDF and screenshot need the `playwright` package)
// The data artefacts (JSON, table interface, CSV) come from the same Reporting Engine the
// browser uses, so they are identical to the downloads in the app; the PDF is printed by
// Chromium from the app itself (print stylesheet, A4). Nothing is computed here.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { normalizeConfig } from '../dashboard/assets/js/report/config.js';
import { buildReport } from '../dashboard/assets/js/report/build.js';
import { createFormat } from '../dashboard/assets/js/report/format.js';
import { tableCsv, reportJson, workbookTables } from '../dashboard/assets/js/report/export.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'dashboard');
const OUT = path.join(ROOT, 'docs', 'reporting', 'beispiele');
const read = p => JSON.parse(fs.readFileSync(path.join(DASH, p), 'utf8'));
const DE = read('assets/i18n/de.json');
const t = (k, vars) => { let s = DE[k] ?? k; if (vars) s = s.replace(/\{(\w+)\}/g, (m, n) => (vars[n] !== undefined ? vars[n] : m)); return s; };
const F = createFormat({ lang: 'de', t });
const src = { o: read('oepnv.json'), acc: read('acc/acc.json'), dq: read('dq/dq.json') };
const NOW = new Date(process.env.REPORT_DATE || Date.now());

export const EXAMPLES = [
  { slug: '01-vgi-gesamt', title: 'Gesamtes VGI-Gebiet', raw: { type: 'management', day: 'werktag' }, hash: '#/berichte?lang=de',
    why: 'Managementüberblick über alle 68 Gemeinden: Versorgung, Verkehrstage, regionale Unterschiede und Datenqualität.' },
  { slug: '02-stadt-ingolstadt', title: 'Stadt Ingolstadt', raw: { type: 'kreis', kreis: '09161', day: 'werktag' }, hash: '#/berichte?typ=kreis&kreis=09161&lang=de',
    why: 'Oberzentrum mit dem dichtesten Angebot; Vergleich mit dem Gesamtgebiet und Gemeindeebene (eine Gemeinde).' },
  { slug: '03-landkreis-neuburg-schrobenhausen', title: 'Landkreis Neuburg-Schrobenhausen', raw: { type: 'kreis', kreis: '09185', day: 'sonntag' }, hash: '#/berichte?typ=kreis&kreis=09185&tag=sonntag&lang=de',
    why: 'Geringstes Sonntagsangebot im VGI-Gebiet (3,2 % des Werktags); Bericht mit Verkehrstag Sonntag, Werktagskennzahlen bleiben gekennzeichnet.' },
  { slug: '04-gemeinde-schweitenkirchen', title: 'Gemeinde Schweitenkirchen', raw: { type: 'gemeinde', ags: '09186152', day: 'werktag' }, hash: '#/berichte?typ=gemeinde&gem=09186152&lang=de',
    why: 'Niedrigste Versorgungsquote aller Gemeinden (20,2 %) bei hoher Fußweg-Untergrenze: zeigt den Unterschied zwischen Radius-Modell, Bedienungsgrenzwert und Fußwegmodell. Historischer Stand: Werktag-Stichtag 01.12.2026, also vor der Verlängerung der MVV-Linie 664 zum Fahrplanwechsel am 13.12.2026; der Bericht zeigt nicht das Angebot danach.' },
];

function csvText(header, rows) {
  const q = v => { const s = v === null || v === undefined ? '' : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [header.map(q).join(';'), ...rows.map(r => r.map(q).join(';'))].join('\n');
}

function readme(ex, m) {
  const s = m.stands;
  const L = [];
  L.push(`# Beispielbericht: ${ex.title}`, '', ex.why, '');
  if (process.env.NO_BROWSER) L.push('> **Druck und Screenshot zurückgestellt.** Vorhandene PDF- und PNG-Dateien stammen aus einem älteren Stand. Bis zur erneuten visuellen Prüfung nicht versenden.', '');
  L.push('## Konfiguration', '', '| Einstellung | Wert |', '|---|---|',
    `| Berichtstyp | ${t(m.titleKey)} |`, `| Gebiet | ${F.label(m.scope.name)} |`, `| Verkehrstag | ${t(`day.${m.config.day}`)} |`,
    `| Link in der Anwendung | \`index.html${ex.hash}\` |`, `| Erstellt | ${m.created} |`, '');
  L.push('## Datenstände', '', '| Eingang | Stand |', '|---|---|',
    `| Fahrplan (DELFI-GTFS, Sollfahrplan) | Export ${F.date(s.timetableExport)}, gültig ${F.date(s.timetableValidity && s.timetableValidity[0])} bis ${F.date(s.timetableValidity && s.timetableValidity[1])} |`,
    `| Stichtage | Mo–Fr ${F.date(s.referenceDays.werktag)}, Sa ${F.date(s.referenceDays.samstag)}, So ${F.date(s.referenceDays.sonntag)} |`,
    `| Bevölkerung (Zensus-Gitter) | ${F.date(s.census)} |`, `| Amtliche Einwohnerzahl | ${F.date(s.officialPopulation)} |`,
    `| Wegenetz (OpenStreetMap) | ${F.date(s.osm)} |`, ...(m.type === 'management' ? [`| Datenqualitätsprüfung | ${s.dqRun} |`] : []), '');
  L.push('## Zentrale Kennzahlen und Herkunft', '', '| Kennzahl | Wert | Wertart | Definition |', '|---|---|---|---|');
  m.kpis.forEach(k => L.push(`| ${t(`rep.kpi.${k.id}`)} | ${F.value(k.value)} | ${k.dt.map(d => t(`dt.${d}`)).join(', ')} | ${t(`rep.def.${k.id}`)} |`));
  L.push('', '## Zusammenfassung', '');
  m.summary.forEach(x => L.push(`- ${F.text(x.key, x.vars)}`));
  L.push('', '## Prüfempfehlungen (regelbasiert)', '');
  if (!m.recommendations.length) L.push('Keine Regel hat angeschlagen.');
  m.recommendations.forEach(r => L.push(`- **${r.id} ${t(`rep.rule.${r.id}.t`)}** (${t(`rep.basis.${r.basis}`)}): ${F.text(`rep.rule.${r.id}.f${r.variant ? '.' + r.variant : ''}`, r.facts)}`));
  L.push('', '## Dateien', '', '| Datei | Inhalt |', '|---|---|',
    '| `bericht.pdf` | Druckfassung A4, erzeugt mit der Druckfunktion von Chromium aus der Anwendung |',
    '| `bericht.png` | Bildschirmansicht 1920 × 1080 |',
    '| `bericht.json` | Berichtsmodell mit Konfiguration, Datenständen, Kennzahlen, Tabellen, Quellen (Format `ingobility-report` 1.0.0) |',
    '| `tabellen.json` | Tabellen-Schnittstelle für Excel/BI (Format `ingobility-report-tables` 1.0.0) |',
    ...m.tables.map(tb => `| \`${tb.id}.csv\` | ${t(tb.title)}; mit Kontextspalten (Fahrplanstand, Bevölkerungsstand, Hinweis) |`), '');
  L.push('## Methodische Grenzen', '');
  m.limits.forEach(l => L.push(`- ${t(l)}`));
  L.push('', '## Quellen', '');
  for (const q of m.sources) L.push('- ' + (typeof q === 'string' ? q : F.text(q.key, q.vars)));
  L.push('', 'Ingobility ist ein unabhängiges Analyse- und Portfolio-Projekt und kein offizielles Produkt des VGI.', '');
  return L.join('\n');
}

// ---- data artefacts (Node, same engine as the browser) ---------------------------
const built = [];
for (const ex of EXAMPLES) {
  const { config, errors, complete } = normalizeConfig(ex.raw, src.o);
  if (!complete || errors.length) throw new Error(`${ex.slug}: ${JSON.stringify(errors)}`);
  const m = buildReport(config, src, { now: NOW });
  const dir = path.join(OUT, ex.slug);
  // A data-only refresh must preserve the previous print samples until the browser run.
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'bericht.json'), JSON.stringify(reportJson(m), null, 1));
  fs.writeFileSync(path.join(dir, 'tabellen.json'), JSON.stringify(workbookTables(m, F), null, 1));
  for (const tb of m.tables) { const c = tableCsv(m, tb.id, F); fs.writeFileSync(path.join(dir, `${tb.id}.csv`), csvText(c.header, c.rows)); }
  if (process.env.NO_BROWSER) fs.writeFileSync(path.join(dir, 'README.md'), readme(ex, m));
  built.push({ ex, m, dir });
  console.log(`${ex.slug}: ${m.tables.length} tables, ${m.recommendations.length} recommendations`);
}

// ---- PDF and screenshot (browser print engine) ------------------------------------
if (!process.env.NO_BROWSER) {
  const require = createRequire(import.meta.url);
  const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.geojson': 'application/json', '.webp': 'image/webp' };
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(DASH, p === '/' ? 'index.html' : p);
    if (!f.startsWith(DASH) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await pw.chromium.launch(process.env.UX_CHROMIUM ? { executablePath: process.env.UX_CHROMIUM } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    await ctx.route('**/tile.openstreetmap.org/**', r => r.abort());
    const page = await ctx.newPage();
    for (const { ex, m, dir } of built) {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto('about:blank');
      await page.goto(`${base}/index.html${ex.hash}`);
      await page.waitForSelector('#rpSheet', { timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(dir, 'bericht.png') });
      await page.emulateMedia({ media: 'print' });
      await page.pdf({ path: path.join(dir, 'bericht.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
      await page.emulateMedia({ media: 'screen' });
      fs.writeFileSync(path.join(dir, 'README.md'), readme(ex, m));
      console.log(`${ex.slug}: pdf, png`);
    }
  } finally { await browser.close(); srv.close(); }
}
