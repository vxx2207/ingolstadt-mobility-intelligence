// Unit tests of the Reporting Engine on synthetic, controlled data, plus
// integration checks on the real exports. Run: node tests/report/engine.test.mjs
// (also executed by tests/test_reporting.py). REPORT_DUMP=<file> writes the
// built reports for the independent Python cross-check. Exit code 1 on failure.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from '../../dashboard/assets/js/report/metrics.js';
import { evaluateRules, THRESHOLDS } from '../../dashboard/assets/js/report/rules.js';
import { normalizeConfig, REPORT_TYPES, liveTypes } from '../../dashboard/assets/js/report/config.js';
import { buildReport } from '../../dashboard/assets/js/report/build.js';
import { createFormat } from '../../dashboard/assets/js/report/format.js';
import { tableCsv, reportJson, workbookTables } from '../../dashboard/assets/js/report/export.js';
import { chartSvg } from '../../dashboard/assets/js/report/svg.js';

let fail = 0, pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log(`PASS ${name}`); } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); } };
const eq = (a, b, m = '') => { if (a !== b) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const near = (a, b, tol, m = '') => { if (a === null || b === null || Math.abs(a - b) > tol) throw new Error(`${m} expected ${b} ± ${tol}, got ${a}`); };
const ok = (c, m) => { if (!c) throw new Error(m); };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, 'dashboard', p), 'utf8'));
const I18N = { de: read('assets/i18n/de.json'), en: read('assets/i18n/en.json') };
const tr = lang => (k, vars) => {
  let s = I18N[lang][k];
  if (s === undefined) throw new Error(`missing i18n key ${k}`);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, n) => (vars[n] !== undefined ? vars[n] : m));
  return s;
};
const F = { de: createFormat({ lang: 'de', t: tr('de') }), en: createFormat({ lang: 'en', t: tr('en') }) };
const NOW = new Date('2026-12-12T08:00:00Z');

// ---- synthetic export ---------------------------------------------------------
// two districts, three municipalities; B is large with a low share, A and C are
// small with high shares, so the unweighted mean differs clearly from the weighted one
function synth() {
  const halt = (id, kreis, ags, w, sa, so, klasse, linien = ['L1|0']) => ({ halt_id: id, halt_name: id, kreis, ags, dep_werktag: w, dep_samstag: sa, dep_sonntag: so, klasse_key: klasse, linien });
  return {
    meta: { quellen: ['Fahrplandaten: Test, Export 05.12.2026', 'Kartenhintergrund: Test'], stichtage: [{ day_type: 'werktag', service_date: '2026-12-01T00:00:00' }], feed_gueltigkeit: ['2026-11-21', '2027-03-31'] },
    kpis: { n_lines_werktag: 1 },
    einwohner: { stichtag: '2022-05-15', einwohner_zensus: 1100, anteil_ausreichend_pct_nvp: 100 - (10 + 500) * 100 / 1100, anteil_erschlossen_pct_nvp: 60, ohne_ausreichende_haltestelle_nvp: 510,
      anteil_bedient_pct_werktag: 60, anteil_bedient_pct_samstag: 40, anteil_bedient_pct_sonntag: 10 },
    kreise: [
      { kreis: 'K1', name: 'Kreis 1', einwohner: 120, stichtag: '2025-12-31', bev_einwohner_zensus: 100, bev_anteil_ausreichend_pct_nvp: 90, bev_anteil_erschlossen_pct_nvp: 95, bev_ohne_ausreichende_haltestelle_nvp: 10,
        bev_anteil_bedient_pct_werktag: 95, bev_anteil_bedient_pct_samstag: 90, bev_anteil_bedient_pct_sonntag: 80 },
      { kreis: 'K2', name: 'Kreis 2', einwohner: 1050, stichtag: '2025-12-31', bev_einwohner_zensus: 1000, bev_anteil_ausreichend_pct_nvp: 50, bev_anteil_erschlossen_pct_nvp: 50, bev_ohne_ausreichende_haltestelle_nvp: 500,
        bev_anteil_bedient_pct_werktag: 50, bev_anteil_bedient_pct_samstag: 30, bev_anteil_bedient_pct_sonntag: 0 },
    ],
    gemeinden: [
      { ags: 'A', gemeinde: 'Aheim', kreis: 'K1', einwohner_zensus: 100, anteil_ausreichend_pct_nvp: 90, anteil_erschlossen_pct_nvp: 95, ohne_ausreichende_haltestelle_nvp: 10, erschliessung_80pct_nvp: true,
        anteil_bedient_pct_werktag: 95, anteil_bedient_pct_samstag: 90, anteil_bedient_pct_sonntag: 80, abfahrten_werktag: 100, abfahrten_samstag: 50, abfahrten_sonntag: 40, haltestellen: 2 },
      { ags: 'B', gemeinde: 'Bdorf', kreis: 'K2', einwohner_zensus: 900, anteil_ausreichend_pct_nvp: 400 / 9, anteil_erschlossen_pct_nvp: 50, ohne_ausreichende_haltestelle_nvp: 500, erschliessung_80pct_nvp: false,
        anteil_bedient_pct_werktag: 50, anteil_bedient_pct_samstag: 30, anteil_bedient_pct_sonntag: 0, abfahrten_werktag: 20, abfahrten_samstag: 0, abfahrten_sonntag: 0, haltestellen: 2 },
      { ags: 'C', gemeinde: 'Cstadt', kreis: 'K2', einwohner_zensus: 100, anteil_ausreichend_pct_nvp: 100, anteil_erschlossen_pct_nvp: 100, ohne_ausreichende_haltestelle_nvp: 0, erschliessung_80pct_nvp: true,
        anteil_bedient_pct_werktag: 0, anteil_bedient_pct_samstag: 0, anteil_bedient_pct_sonntag: 0, abfahrten_werktag: 0, abfahrten_samstag: 0, abfahrten_sonntag: 0, haltestellen: 0 },
    ],
    haltestellen: [
      halt('h1', 'K1', 'A', 60, 30, 20, 'erfuellt'), halt('h2', 'K1', 'A', 40, 20, 20, 'erfuellt'),
      halt('h3', 'K2', 'B', 20, 0, 0, 'unter_grenzwert'), halt('h4', 'K2', 'B', 0, 0, 0, 'keine_abfahrt', []),
    ],
    linien: [{ id: 'L1|0', route_id: 'L1', tage: { werktag: { fahrten: 10 }, samstag: { fahrten: 5 }, sonntag: { fahrten: 4 } } }],
  };
}

t('share and per1000 return null without a base (never 0 %)', () => {
  eq(M.share(5, 0), null); eq(M.share(null, 10), null); eq(M.share(5, 10), 50);
  eq(M.per1000(10, 0), null); eq(M.per1000(10, null), null); eq(M.per1000(10, 2000), 5);
  eq(M.ppDiff(null, 3), null); eq(M.ppDiff(5, 3), 2);
});
t('aggregated coverage is population-weighted, not a mean of rates', () => {
  const o = synth();
  const ws = M.weightedAdequate(o.gemeinden);
  const mean = o.gemeinden.reduce((a, g) => a + g.anteil_ausreichend_pct_nvp, 0) / o.gemeinden.length;
  near(ws, 100 - (510 * 100) / 1100, 1e-9, 'weighted');
  ok(Math.abs(ws - mean) > 5, 'synthetic case must separate weighted and unweighted mean');
});
t('population is counted once: municipalities add up to districts and region', () => {
  const o = synth();
  const pop = o.gemeinden.reduce((a, g) => a + g.einwohner_zensus, 0);
  eq(pop, o.einwohner.einwohner_zensus);
  eq(M.regionMetrics(o).without, 510);
  eq(o.gemeinden.filter(g => g.kreis === 'K2').reduce((a, g) => a + g.ohne_ausreichende_haltestelle_nvp, 0), M.districtMetrics(o, 'K2').without);
});
t('stop classes, departures, weekend ratio and lines per scope', () => {
  const m = M.districtMetrics(synth(), 'K2');
  eq(m.halts, 2); eq(m.classes.unter_grenzwert, 1); eq(m.classes.keine_abfahrt, 1); eq(m.classes.defizit, 2);
  eq(m.dep.werktag, 20); eq(m.ratio.sonntag, 0); eq(m.per1000.werktag, 20); eq(m.lines.werktag, 1);
  const g = M.municipalityMetrics(synth(), 'C');
  eq(g.dep.werktag, 0); eq(g.ratio.sonntag, null, 'no weekday supply -> no ratio'); eq(g.lines.werktag, 0);
});
t('unknown areas return null instead of zero metrics', () => {
  eq(M.districtMetrics(synth(), 'XX'), null); eq(M.municipalityMetrics(synth(), 'XX'), null);
});
t('walking access: lower <= upper, missing area -> null, no straight-line keys used', () => {
  const acc = { areas: [{ level: 'municipality', ags: 'A', day_type: 'werktag', population: 100, ok_75_10: 60, unk_75_10: 30, air_750: 99, pop_not_computable: 30 }] };
  const w = M.walkAccess(acc, { level: 'municipality', key: 'A' });
  eq(w.lower, 60); eq(w.upper, 90); eq(w.unresolvedShare, 30);
  eq(M.walkAccess(acc, { level: 'municipality', key: 'B' }), null);
  eq(M.walkAccess(null, { level: 'vgi' }), null);
  eq(M.walkAccess(acc, { level: 'municipality', key: 'A', day: 'sonntag' }), null);
  const src = fs.readFileSync(path.join(ROOT, 'dashboard/assets/js/report/metrics.js'), 'utf8');
  ok(!/air_\d|airnotwalk/.test(src), 'metrics must not read straight-line fields');
});
t('rules fire only on observed facts and carry their basis', () => {
  const o = synth();
  const m = M.municipalityMetrics(o, 'B');
  const parent = { ...M.districtMetrics(o, 'K2') };
  const ids = evaluateRules({ m, parent: { ...parent, adequate: 60 }, walk: null }).map(r => r.id);
  ok(ids.includes('PR-01') && ids.includes('PR-02') && ids.includes('PR-03') && ids.includes('PR-04') && ids.includes('PR-05'), ids.join());
  const a = M.municipalityMetrics(o, 'A');
  const r = evaluateRules({ m: a, parent: M.districtMetrics(o, 'K1'), walk: { unresolvedShare: 5, unresolved: 5 } });
  eq(r.length, 0, 'well served municipality: no recommendation');
  const r2 = evaluateRules({ m: a, parent: null, walk: { unresolvedShare: THRESHOLDS.unresolvedWalk.value + 1, unresolved: 11 } });
  eq(r2.map(x => x.id).join(), 'PR-06');
  ok(evaluateRules({ m: { ...M.regionMetrics(o), level: 'region' }, ranking: [], dq: { critical: [] } }).every(x => x.id !== 'PR-07'), 'PR-07 without critical findings');
  ok(['leitlinie', 'projekt', 'dq'].every(b => I18N.de[`rep.basis.${b}`]), 'basis labels');
});
t('recommendation texts are review recommendations and never claim economic benefit', () => {
  for (const lang of ['de', 'en']) {
    for (const [k, v] of Object.entries(I18N[lang])) {
      if (!/^rep\.rule\.PR-\d+\.(r|n)$/.test(k)) continue;
      ok(!/(lohnt sich|ist wirtschaftlich\b|rentabel|is profitable|pays off)/i.test(v), `${lang} ${k}`);
    }
  }
  ok(/Nachfrage/.test(I18N.de['rep.rule.PR-03.n']) && /Kosten/.test(I18N.de['rep.rule.PR-03.n']), 'Sunday rule names demand and cost data');
  ok(/Verdacht/.test(I18N.de['rep.rule.PR-07.r']) && /keine bestätigten/.test(I18N.de['rep.rule.PR-07.r']), 'supply gaps stay suspicions');
});
t('configuration: validation without silent fallback', () => {
  const o = synth();
  eq(normalizeConfig({ type: 'kreis', kreis: 'K2' }, o).complete, true);
  eq(normalizeConfig({ type: 'kreis', kreis: 'K9' }, o).complete, false);
  eq(normalizeConfig({ type: 'kreis' }, o).errors[0].code, 'kreis.missing');
  const g = normalizeConfig({ type: 'gemeinde', ags: 'B' }, o);
  eq(g.config.kreis, 'K2'); eq(g.complete, true);
  const p = normalizeConfig({ type: 'linien' }, o);
  eq(p.complete, false); eq(p.errors[0].code, 'type.planned');
  eq(normalizeConfig({ type: 'xyz' }, o).errors[0].code, 'type.unknown');
  const d = normalizeConfig({ type: 'management', day: 'feiertag' }, o);
  eq(d.config.day, 'werktag'); eq(d.complete, true); eq(d.errors[0].code, 'day.unknown');
  eq(liveTypes().map(x => x.id).join(), 'management,kreis,gemeinde');
  ok(REPORT_TYPES.filter(x => x.status === 'planned').length === 5, 'five prepared types');
});
t('missing optional inputs are reported, not shown as zero', () => {
  const o = synth();
  const r = buildReport({ type: 'gemeinde', ags: 'A', kreis: 'K1', day: 'werktag' }, { o, acc: null, dq: null }, { now: NOW });
  eq(r.missing.join(), 'acc');
  const w = r.kpis.find(k => k.id === 'walk');
  eq(F.de.value(w.value), '–');
  const mg = buildReport({ type: 'management', day: 'werktag' }, { o, acc: null, dq: null }, { now: NOW });
  eq(mg.missing.join(), 'acc,dq'); ok(!mg.tables.some(x => x.id === 'dq'), 'no dq table without a dq run');
  let threw = false; try { buildReport({ type: 'management', day: 'werktag' }, { o: null }); } catch (e) { threw = true; }
  ok(threw, 'no report without the timetable export');
  threw = false; try { buildReport({ type: 'linien', day: 'werktag' }, { o }); } catch (e) { threw = true; }
  ok(threw, 'planned type cannot be built');
});
t('formatting: German and English differ only in presentation', () => {
  eq(F.de.value({ v: 1234.5, f: 'n1' }), '1.234,5'); eq(F.en.value({ v: 1234.5, f: 'n1' }), '1,234.5');
  eq(F.de.value({ v: 86.6, f: 'pct' }), '86,6 %'); eq(F.en.value({ v: 86.6, f: 'pct' }), '86.6%');
  eq(F.de.value({ v: -3.4, f: 'pp' }), '−3,4 Pp.'); eq(F.de.value({ v: null, f: 'pct' }), '–');
  eq(F.de.value({ v: [47.45, 96.647], f: 'pctRange' }), '47,5–96,6 %');
  eq(F.de.value({ v: '2022-05-15', f: 'date' }), '15.05.2022'); eq(F.en.value({ v: '2022-05-15', f: 'date' }), '15 May 2022');
});
t('charts: inline SVG with an accessible title; unknown kinds fail loudly', () => {
  const s = chartSvg({ kind: 'hbars', title: 'rep.ch.servedDays', unit: 'pct', max: 100, items: [{ label: { t: 'day', v: 'werktag' }, value: 92.1, day: 'werktag' }] }, F.de);
  ok(s.startsWith('<svg') && /role="img"/.test(s) && /Werktag/.test(s) && /92,1 %/.test(s), s.slice(0, 200));
  const g = chartSvg({ kind: 'groupedBars', title: 'rep.ch.districtDays', unit: 'n', series: ['werktag', 'sonntag'], groups: [{ label: { t: 'text', v: 'X' }, values: [10, 0] }] }, F.en);
  ok(/Weekday/.test(g) && /<rect/.test(g), 'grouped bars');
  let threw = false; try { chartSvg({ kind: 'pie' }, F.de); } catch (e) { threw = true; }
  ok(threw, 'unknown chart kind');
});

// ---- integration on the real exports -------------------------------------------
const real = { o: read('oepnv.json'), acc: read('acc/acc.json'), dq: read('dq/dq.json') };
const builds = {};
for (const [name, raw] of Object.entries({
  management: { type: 'management', day: 'werktag' }, managementSo: { type: 'management', day: 'sonntag' },
  kreis09185: { type: 'kreis', kreis: '09185', day: 'werktag' }, kreis09161So: { type: 'kreis', kreis: '09161', day: 'sonntag' },
  gemeinde09186152: { type: 'gemeinde', ags: '09186152', day: 'werktag' }, gemeinde09161000Sa: { type: 'gemeinde', ags: '09161000', day: 'samstag' },
})) {
  const { config } = normalizeConfig(raw, real.o);
  builds[name] = buildReport(config, real, { now: NOW });
}
const kv = (r, id) => r.kpis.find(k => k.id === id).value.v;

t('real data: region totals equal the published KPIs', () => {
  const r = M.regionMetrics(real.o);
  eq(r.dep.werktag, real.o.kpis.dep_werktag); eq(r.dep.samstag, real.o.kpis.dep_samstag); eq(r.dep.sonntag, real.o.kpis.dep_sonntag);
  eq(r.halts, real.o.kpis.n_halts); eq(r.classes.defizit, real.o.kpis.n_underserved_halts); eq(r.lines.werktag, real.o.kpis.n_lines_werktag);
  eq(r.popZensus, real.o.kpis.einwohner_zensus); eq(r.without, real.o.kpis.ohne_ausreichende_haltestelle_nvp);
  near(r.adequateCheck, r.adequate, 0.05, 'weighted municipalities reproduce the region rate');
});
t('real data: every district equals the population-weighted sum of its municipalities', () => {
  let pop = 0;
  for (const k of real.o.kreise) {
    const m = M.districtMetrics(real.o, k.kreis);
    const gs = real.o.gemeinden.filter(g => g.kreis === k.kreis);
    eq(gs.reduce((a, g) => a + g.einwohner_zensus, 0), m.popZensus, k.kreis);
    eq(gs.reduce((a, g) => a + g.ohne_ausreichende_haltestelle_nvp, 0), m.without, k.kreis);
    near(m.adequateCheck, m.adequate, 0.05, k.kreis);
    pop += m.popZensus;
  }
  eq(pop, real.o.einwohner.einwohner_zensus, 'districts add up to the region (no double count)');
});
t('real data: the day filter changes daily figures only, weekday rates stay', () => {
  const w = builds.management, s = builds.managementSo;
  eq(kv(w, 'adequate'), kv(s, 'adequate')); eq(kv(w, 'without'), kv(s, 'without'));
  eq(kv(w, 'depDay'), real.o.kpis.dep_werktag); eq(kv(s, 'depDay'), real.o.kpis.dep_sonntag);
  ok(kv(w, 'walk')[0] > kv(s, 'walk')[0], 'Sunday walking lower bound is lower');
  // day-dependent columns follow the day type (district with municipalities)
  const ks = buildReport(normalizeConfig({ type: 'kreis', kreis: '09185', day: 'sonntag' }, real.o).config, real, { now: NOW });
  eq(ks.tables.find(x => x.id === 'ranking').columns.find(c => c.key === 'dep').day, 'sonntag');
});
t('real data: known reference values (validated earlier releases)', () => {
  near(kv(builds.management, 'adequate'), 86.6, 1e-9); eq(kv(builds.management, 'without'), 66426);
  near(M.districtMetrics(real.o, '09185').ratio.sonntag, 3.25, 0.01, 'Neuburg-Schrobenhausen Sunday share');
  near(M.districtMetrics(real.o, '09185').served.sonntag, 19.7, 1e-9);
  near(kv(builds.gemeinde09186152, 'adequate'), 20.2, 1e-9, 'Schweitenkirchen');
  near(kv(builds.managementSo, 'walk')[1], 96.6, 0.05, 'Sunday model upper bound');
});
t('real data: per-1000 values use one population basis (census grid)', () => {
  const m = M.districtMetrics(real.o, '09161');
  near(m.per1000.werktag, (m.dep.werktag * 1000) / m.popZensus, 1e-9);
  ok(Math.abs(m.per1000.werktag - real.o.kreise.find(k => k.kreis === '09161').abfahrten_werktag_je_1000_ew) > 0.5, 'the export field uses the official population; the report must not mix bases');
});
t('real data: every report has summary, KPIs, charts, tables, sources, limits and stands', () => {
  for (const [n, r] of Object.entries(builds)) {
    ok(r.summary.length >= 3 && r.kpis.length >= 5 && r.charts.length >= 2 && r.tables.length >= 2, n);
    ok(r.sources.length >= 4 && r.limits.length >= 5, `${n} sources/limits`);
    ok(!r.sources.some(s => typeof s === 'string' && /^Kartenhintergrund/.test(s)), `${n} lists a map-tile credit without a map`);
    ok(r.stands.timetableExport === '2026-12-05' && r.stands.census === '2022-05-15' && r.stands.officialPopulation === '2025-12-31', `${n} stands`);
    for (const tb of r.tables) for (const row of tb.rows) for (const c of tb.columns) ok(c.key in row, `${n}.${tb.id}.${c.key}`);
    for (const lang of ['de', 'en']) {
      r.summary.forEach(s => ok(!/\{\w+\}/.test(F[lang].text(s.key, s.vars)), `${n} ${lang} ${s.key} unresolved placeholder`));
      r.kpis.forEach(k => { tr(lang)(`rep.kpi.${k.id}`); tr(lang)(`rep.def.${k.id}`); if (k.ctx) ok(!/\{\w+\}/.test(F[lang].text(k.ctx.key, k.ctx.vars || {})), `${n} ${k.id}`); });
      r.recommendations.forEach(x => { for (const p of ['t', 'r', 'n']) tr(lang)(`rep.rule.${x.id}.${p}`); ok(!/\{\w+\}/.test(F[lang].text(`rep.rule.${x.id}.f${x.variant ? '.' + x.variant : ''}`, x.facts)), `${n} ${x.id}`); });
      r.charts.forEach(c => chartSvg(c, F[lang]));
    }
  }
});
t('real data: management report flags the supply-gap suspicion, not a service cut', () => {
  const ids = builds.management.recommendations.map(r => r.id);
  ok(ids.includes('PR-07'), ids.join());
  ok(builds.management.tables.find(x => x.id === 'dq').rows.some(r => r.id === 'DQ-F11'), 'DQ-F11 in the table');
});
t('exports: CSV keeps context columns and raw numbers; JSON round-trips; table interface is complete', () => {
  const r = builds.kreis09185;
  for (const tb of r.tables) {
    const c = tableCsv(r, tb.id, F.de);
    ok(c.rows.every(x => x.length === c.header.length), `${tb.id} ragged rows`);
    ok(c.header.includes('Fahrplanstand') && c.header.includes('Bevölkerungsstand') && c.header.includes('Hinweis'), `${tb.id} context`);
  }
  const rk = tableCsv(r, 'ranking', F.en);
  const iPop = rk.header.indexOf('Residents (2022 census)');
  ok(typeof rk.rows[0][iPop] === 'number', 'raw numeric population');
  const j = JSON.parse(JSON.stringify(reportJson(r)));
  eq(j.format, 'ingobility-report'); eq(j.config.kreis, '09185'); eq(j.tables.length, r.tables.length);
  const wb = workbookTables(r, F.de);
  eq(wb.format, 'ingobility-report-tables'); eq(wb.sheets.length, r.tables.length);
  ok(wb.sheets.every(s => s.rows.every(x => x.length === s.columns.length)), 'sheet rows');
  let threw = false; try { tableCsv(r, 'nope', F.de); } catch (e) { threw = true; }
  ok(threw, 'unknown table');
});
t('real data: district table carries both per-1000 bases; the official one equals the dashboard chart', () => {
  const rows = builds.management.tables.find(x => x.id === 'districts').rows;
  for (const k of real.o.kreise) {
    const r = rows.find(x => x.kreis === k.kreis);
    near(r.per1000WOfficial, (k.dep_werktag * 1000) / k.einwohner, 1e-9, `${k.kreis} official basis`);
    near(r.per1000W, (r.depW * 1000) / r.popZensus, 1e-9, `${k.kreis} census basis`);
  }
  near(rows.find(x => x.kreis === '09161').per1000WOfficial, 236.9, 0.05, 'Ingolstadt as in the export');
  ok(builds.management.notes.some(n => n.key === 'rep.mg.basisNote'), 'basis note');
});
t('sources: own entries are translated, export citations keep their wording', () => {
  const own = builds.management.sources.filter(x => typeof x === 'object');
  eq(own.map(x => x.key).join(), 'rep.src.osm,rep.src.dq');
  ok(/^Path network/.test(F.en.text(own[0].key, own[0].vars)) && /^Fußwegnetz/.test(F.de.text(own[0].key, own[0].vars)), 'translated');
  const wb = workbookTables(builds.management, F.en);
  ok(wb.sources.every(x => typeof x === 'string') && wb.sources.some(x => /^Data quality/.test(x)), 'table interface sources are text');
});
t('real data: the independent city gets a city report without a one-row municipality ranking', () => {
  const r = builds.kreis09161So;
  eq(r.titleKey, 'rep.type.kreis.city');
  ok(!r.tables.some(x => x.id === 'ranking' || x.id === 'gaps') && r.tables.some(x => x.id === 'stops'), r.tables.map(x => x.id).join());
  ok(r.summary.every(x => !/1 Gemeinden|1 municipalities/.test(F.de.text(x.key, x.vars) + F.en.text(x.key, x.vars))), 'no "1 Gemeinden"');
  eq(builds.kreis09185.titleKey, 'rep.type.kreis.t');
  ok(builds.kreis09185.tables.some(x => x.id === 'ranking'), 'districts keep the ranking');
});
t('reproducible: same configuration and data give an identical report', () => {
  const { config } = normalizeConfig({ type: 'kreis', kreis: '09186' }, real.o);
  eq(JSON.stringify(buildReport(config, real, { now: NOW })), JSON.stringify(buildReport(config, real, { now: NOW })));
});
t('engine is pure: no DOM, fetch or storage access in the pure layers', () => {
  for (const f of ['metrics', 'rules', 'config', 'build', 'format', 'export', 'svg']) {
    const s = fs.readFileSync(path.join(ROOT, `dashboard/assets/js/report/${f}.js`), 'utf8');
    ok(!/\b(document|window|fetch|localStorage|XMLHttpRequest)\b/.test(s.replace(/\/\/.*$/gm, '')), `${f}.js`);
  }
});

// Reporting 3.1 correction: semantic controls separate from the frozen audit suite.
t('four aggregate states preserve zero and reject implicit conversions', () => {
  const stat = a => M.aggregate(a, v => v);
  eq(stat([]).state, 'not_applicable');
  eq(stat([false, '0', undefined, Infinity, NaN]).state, 'unknown');
  eq(stat([0]).state, 'complete'); eq(stat([0]).total, 0);
  eq(stat([null, 0]).state, 'partial'); eq(stat([null, 0]).subtotal, 0);
  eq(stat([null, 0]).total, null);
  eq(M.weightedAdequate([{ einwohner_zensus: 100 }]), null);
  eq(M.weightedAdequate([{ einwohner_zensus: 100, ohne_ausreichende_haltestelle_nvp: 0 }, { ohne_ausreichende_haltestelle_nvp: 3 }]), null);
});
const reportOf = (o, cfg) => buildReport(normalizeConfig(cfg, o).config, { ...real, o }, { now: NOW });
const nd = { type: 'kreis', kreis: '09185', day: 'sonntag' };
t('missing positive event has only a labelled subtotal and no Sunday recommendation', () => {
  const o = structuredClone(real.o);
  delete o.haltestellen.find(h => h.halt_id === 'de:09185:1541').dep_sonntag;
  const r = reportOf(o, nd), m = reportJson(r).metrics.scope;
  const part = m.status.departures.sonntag;
  eq(part.state, 'partial'); eq(part.subtotal, 436); eq(part.known, 413); eq(part.missing, 1);
  eq(m.dep.sonntag, null); eq(m.noSunday, null); eq(m.per1000.sonntag, null);
  ok(!r.recommendations.some(x => x.id === 'PR-03'), 'no inferred shortage');
  for (const lang of ['de','en']) {
    const f = F[lang], c = tableCsv(r, 'compare', f);
    const note = r.notes.find(n => n.key === 'rep.state.partial');
    const text = f.text(note.key, note.vars);
    ok(['436','413','414'].every(n => text.includes(n)) && !text.includes('{'), text);
    ok(c.rows.every(row => row.at(-1).includes(text)), 'subtotal with coverage');
  }
});
t('missing district rows stop regional aggregation and comparisons', () => {
  const o = structuredClone(real.o);
  o.haltestellen = o.haltestellen.filter(h => h.kreis !== nd.kreis);
  const r = reportOf(o, { type: 'management', day: 'sonntag' });
  eq(r.metrics.scope.status.departures.sonntag.missing, 414);
  eq(r.metrics.scope.dep.sonntag, null); eq(r.metrics.scope.classes.defizit, null);
  ok(!r.summary.some(x => x.key === 'rep.mg.s3'), 'incomplete comparison');
  eq(reportOf(o, nd).metrics.scope.status.departures.sonntag.state, 'not_applicable');
});
t('unknown flags and numeric display never turn into false or zero', () => {
  const o = structuredClone(real.o);
  const g = o.gemeinden.find(x => x.kreis === nd.kreis);
  delete g.erschliessung_80pct_nvp;
  const r = reportOf(o, nd);
  ok(!r.recommendations.some(x => x.id === 'PR-01'), 'no false classification');
  for (const lang of ['de', 'en']) {
    const f = F[lang], table = r.tables.find(x => x.id === 'ranking');
    const row = table.rows.findIndex(x => x.ags === g.ags), col = table.columns.findIndex(x => x.key === 'meets80');
    eq(tableCsv(r, 'ranking', f).rows[row][col], '');
    eq(workbookTables(r, f).sheets.find(x => x.name === 'ranking').rows[row][col], null);
    eq(f.cell(table.columns[col], null), '–'); eq(f.num(false), '–'); eq(f.pct(''), '–');
    eq(f.pp('0'), '–'); eq(f.value({ f: 'pctRange', v: [10,null] }), '–');
  }
});
t('translated CSV context, VG250 provenance and historical qualification', () => {
  const r = reportOf(real.o, { type: 'gemeinde', ags: '09186152', day: 'sonntag' });
  eq(r.metrics.scope.dep.sonntag, 0);
  for (const lang of ['de','en']) {
    const f = F[lang], csv = tableCsv(r, 'compare', f);
    eq(csv.header.at(-6), lang === 'de' ? 'Berichtsgebiet' : 'Report area');
    eq(new Set(csv.header).size, csv.header.length);
    ok(csv.rows[0].at(-1).includes('GeoBasis-DE / BKG (2026) (Daten verändert)'), 'source');
    ok(f.text(r.summary[0].key).includes('664'), 'historical note');
  }
});
t('missing walking statuses, numbers and SVG bars do not become zero', () => {
  const acc = structuredClone(real.acc);
  const a = acc.areas.find(x => x.level === 'vgi' && x.day_type === 'werktag');
  delete a.pop_edge_critical;
  eq(M.walkAccess(acc,{level:'vgi'}).edgeCritical, null);
  a.population = '100';
  eq(M.walkAccess(acc,{level:'vgi'}), null);
  const ch = { kind: 'hbars', title: 'rep.ch.days', items: [{label:{t:'text',v:'A'},value:null}] };
  const svg = chartSvg(ch, F.de);
  ok(!svg.includes('<rect') && svg.includes('–') && !svg.includes('NaN'), 'absent bars');
});

if (process.env.REPORT_DUMP) {
  fs.writeFileSync(process.env.REPORT_DUMP, JSON.stringify(Object.fromEntries(Object.entries(builds).map(([k, r]) => [k, reportJson(r)]))));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
