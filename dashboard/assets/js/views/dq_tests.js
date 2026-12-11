// Data Quality Center, tab "Tests & reconciliation": automated test report, browser-side
// consistency checks of the export, feed coverage, source age, timetable reconciliation
// and known limitations (the pre-2.4 Data Quality Center, kept unchanged).
import { navId, isCurrent } from '../core/state.js';
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, date } from '../core/i18n.js';
import { D, loadQa, stichtag } from '../core/data.js';
import { card, dtype, chart, badge, callout } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { plot, ax, C, DAYC } from '../core/plot.js';
import { feedGap, abgleichSummary } from './shared.js';
import { REPO, feedExportDate } from '../main.js';

const ST = { ok: ['ok', 'checkCircle'], hint: ['warn', 'warnCircle'], info: ['info', 'info'], fail: ['crit', 'xCircle'] };
const status = s => `<span class="badge ${ST[s][0]}">${icon(ST[s][1], 'sm')}${t(`dq.st.${s}`)}</span>`;

// Checks computed in the browser from the export (re-run on every page load).
function dataChecks() {
  const hs = D.haltestellen, k = D.kpis;
  const out = [];
  const add = (id, result, st, vars = {}) => out.push({ id, check: t(`dq.c.${id}`), rule: t(`dq.c.${id}.r`, vars), result, status: st });
  const noCoord = hs.filter(h => h.lat == null || h.lon == null || Number.isNaN(h.lat)).length;
  add('coords', `${fmt(hs.length - noCoord)} / ${fmt(hs.length)}`, noCoord ? 'fail' : 'ok');
  const noAgs = hs.filter(h => !h.ags).length;
  add('ags', `${fmt(hs.length - noAgs)} / ${fmt(hs.length)}`, noAgs ? 'hint' : 'ok');
  const mism = hs.filter(h => h.ags && h.ags.slice(0, 5) !== h.kreis).length;
  add('kreisgem', fmt(mism), mism ? 'info' : 'ok');
  const outside = hs.filter(h => !D.meta.gebiet[h.kreis]).length;
  add('area', `${fmt(outside)}`, outside ? 'fail' : 'ok');
  ['werktag', 'samstag', 'sonntag'].forEach(d => {
    const sum = D.kreise.reduce((a, x) => a + x[`dep_${d}`], 0);
    add(`sum_${d}`, `${fmt(sum)} = ${fmt(k[`dep_${d}`])}`, Math.round(sum) === k[`dep_${d}`] ? 'ok' : 'fail', { day: t(`day.${d}`) });
  });
  if (D.stunden) {
    const ok = ['werktag', 'samstag', 'sonntag'].every(d => Object.values(D.stunden).reduce((a, x) => a + (x[d] || []).reduce((p, q) => p + q, 0), 0) === k[`dep_${d}`]);
    add('hours', ok ? t('dq.equal') : t('dq.diff'), ok ? 'ok' : 'fail');
  }
  const none = hs.filter(h => h.klasse_key === 'keine_abfahrt').length;
  add('nodep', fmt(none), none ? 'hint' : 'ok');
  const lineIds = new Set(D.linien.map(l => l.id));
  const orphan = new Set(hs.flatMap(h => (h.linien || []).filter(id => !lineIds.has(id))));
  add('orphan', fmt(orphan.size), orphan.size ? 'info' : 'ok');
  const single = D.linien.filter(l => l.tage.werktag && l.tage.werktag.takt == null).length;
  add('single', fmt(single), 'info');
  const st = D.meta.stichtage || [];
  const okDays = st.every(s => s.n_candidates > 0);
  add('days', st.map(s => `${t(`dayShort.${s.day_type}`)} ${date(s.service_date)}`).join(' · '), okDays ? 'ok' : 'hint');
  if (D.einwohner) {
    const amtl = D.kreise.reduce((a, x) => a + x.einwohner, 0);
    const z = D.einwohner.einwohner_zensus;
    add('pop', `${fmt(z)} / ${fmt(amtl)} (${pct(((z - amtl) * 100) / amtl)})`, 'info');
  }
  return out;
}

function coverageChart(fg) {
  const all = D.datenlage || [];
  const grp = { werktag: r => [1, 2, 3, 4, 5].includes(r.dow), samstag: r => r.dow === 6, sonntag: r => r.dow === 0 || r.dow === 7 };
  const traces = Object.entries(grp).map(([d, f]) => {
    const rr = all.filter(f);
    return { type: 'scatter', mode: 'lines+markers', name: t(`day.${d}`), x: rr.map(r => r.datum), y: rr.map(r => r.n_routes), line: { color: DAYC[d], width: 1.6 }, marker: { size: 4 },
      hovertemplate: `%{x}: %{y} ${t('dq.lines')}<extra>${t(`day.${d}`)}</extra>` };
  });
  const shapes = ['werktag', 'samstag', 'sonntag'].map(d => ({ type: 'line', x0: stichtag(d).slice(0, 10), x1: stichtag(d).slice(0, 10), y0: 0, y1: 1, yref: 'paper', line: { color: DAYC[d], width: 1.5, dash: 'dot' } }));
  if (fg && fg.gapStart) shapes.push({ type: 'rect', x0: fg.gapStart, x1: (D.meta.feed_gueltigkeit || [])[1], y0: 0, y1: 1, yref: 'paper', fillcolor: 'rgba(217,119,6,.07)', line: { width: 0 } });
  plot(document.getElementById('dqCov'), traces, { margin: { l: 50, r: 10, t: 30, b: 40 }, yaxis: ax({ title: t('dq.linesY'), rangemode: 'tozero' }), xaxis: ax({ type: 'date' }), shapes,
    annotations: fg && fg.gapStart ? [{ x: fg.gapStart, y: 1, yref: 'paper', xanchor: 'left', yanchor: 'top', text: t('dq.gapAnn'), showarrow: false, font: { size: 11, color: C.warn } }] : [] });
}

export async function renderTests(root) {
  const fg = feedGap();
  const ab = abgleichSummary();
  const checks = dataChecks();
  const navAt = navId();   // outdated after a newer navigation
  const qa = await loadQa();
  if (!isCurrent(navAt)) return;
  const okC = checks.filter(c => c.status === 'ok').length;
  const age = (s) => Math.round((new Date(String(D.meta.erzeugt).slice(0, 10)) - new Date(String(s).slice(0, 10))) / 86400000);
  const sources = [
    ['DELFI-GTFS', 'soll', feedExportDate(), `${date(D.meta.feed_gueltigkeit[0])} – ${date(D.meta.feed_gueltigkeit[1])}`],
    [t('dq.src.zensus'), 'mess', D.einwohner ? D.einwohner.stichtag : null, t('dq.src.zensusV')],
    [t('dq.src.lfstat'), 'mess', (D.kreise[0] || {}).stichtag, t('dq.src.lfstatV')],
    [t('dq.src.vg250'), 'mess', '2022-05-15', t('dq.src.vg250V')],
    [t('dq.src.abgleich'), 'soll', '2026-12-09', t('dq.src.abgleichV')],
  ];
  root.innerHTML = `
    <div class="kpis k4">
      <article class="card kpi"><div class="kpi-top"><span class="kpi-ico">${icon('flask')}</span><span class="lbl">${t('dq.k.tests')}</span></div>
        <div class="kpi-value num">${qa ? `${fmt(qa.passed)}<small>/ ${fmt(qa.total)}</small>` : '–'}</div>
        <div class="kpi-ctx">${qa ? t('dq.k.testsX', { failed: qa.failed, skipped: qa.skipped, date: date(qa.generated) }) : t('dq.k.testsNone')}</div></article>
      <article class="card kpi"><div class="kpi-top"><span class="kpi-ico">${icon('shield')}</span><span class="lbl">${t('dq.k.checks')}</span></div>
        <div class="kpi-value num">${fmt(okC)}<small>/ ${fmt(checks.length)}</small></div><div class="kpi-ctx">${t('dq.k.checksX', { hint: checks.filter(c => c.status === 'hint').length, info: checks.filter(c => c.status === 'info').length, fail: checks.filter(c => c.status === 'fail').length })}</div></article>
      <article class="card kpi"><div class="kpi-top"><span class="kpi-ico ${fg && fg.gapStart ? 'warn' : ''}">${icon('calendar')}</span><span class="lbl">${t('dq.k.feed')}</span></div>
        <div class="kpi-value num">${fg ? `${fmt(fg.complete)}<small>/ ${fmt(fg.total)}</small>` : '–'}</div><div class="kpi-ctx">${fg && fg.gapStart ? t('dq.k.feedX', { date: date(fg.gapStart) }) : ''}</div></article>
      <article class="card kpi"><div class="kpi-top"><span class="kpi-ico">${icon('diff')}</span><span class="lbl">${t('dq.k.recon')}</span></div>
        <div class="kpi-value num">${fmt(ab.equal)}<small>/ ${fmt(ab.n)}</small></div><div class="kpi-ctx">${t('dq.k.reconX', { max: ab.maxAbs })}</div></article>
    </div>
    <div style="margin-bottom:16px">${callout(t('dq.note'), 'neutral', 'info')}</div>
    <div class="grid">
      <div class="c7 x-c7">${card({ title: t('dq.chk.t'), sub: t('dq.chk.s'), info: t('dq.chk.tip'), bodyCls: 'flush', badges: dtype('abg'), body: '<div id="dqChecks"></div>' })}</div>
      <div class="c5 x-c5">${card({ title: t('dq.tests.t'), sub: qa ? t('dq.tests.s', { date: date(qa.generated), py: qa.python, commit: qa.commit || '–', dur: fmt(qa.duration_s, 1) }) : '', info: t('dq.tests.tip'), bodyCls: 'flush',
        body: qa ? '<div id="dqTests"></div>' : `<div class="empty"><b>${t('dq.k.testsNone')}</b><p><code>python scripts/qa_snapshot.py</code></p></div>`,
        foot: `<span>${t('dq.tests.f')}</span><a href="${REPO}/actions" target="_blank" rel="noopener">GitHub Actions ${icon('external', 'sm')}</a>` })}</div>
      <div class="c8 x-c8">${card({ title: t('dq.cov.t'), sub: t('dq.cov.s'), info: t('dq.cov.tip'), fs: true, badges: dtype('soll'), body: chart('dqCov', 'h300') })}</div>
      <div class="c4 x-c4">${card({ title: t('dq.age.t'), sub: t('dq.age.s'), bodyCls: 'flush', body: `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('dq.age.ds')}</th><th>${t('dq.age.stand')}</th><th class="n">${t('dq.age.days')}</th></tr></thead><tbody>
        ${sources.map(([n, dt_, s, v]) => `<tr><td>${esc(n)} ${dtype(dt_)}<div class="note">${esc(v)}</div></td><td class="num">${date(s)}</td><td class="n">${s ? fmt(age(s)) : '–'}</td></tr>`).join('')}</tbody></table></div>` })}</div>
      <div class="c7 x-c7">${card({ title: t('dq.rec.t'), sub: t('dq.rec.s'), info: t('dq.rec.tip'), bodyCls: 'flush', body: '<div id="dqRecon"></div>', foot: `<span>${ab.weekendEqual ? t('dq.rec.fWe') : ''}</span><a href="${REPO}/blob/main/docs/abgleich_fahrplaene.md" target="_blank" rel="noopener">${t('dq.rec.doc')} ${icon('external', 'sm')}</a>` })}</div>
      <div class="c5 x-c5">${card({ title: t('dq.known.t'), sub: t('dq.known.s'), bodyCls: 'flush', body: `<div class="ins">${['gap', 'flexi', 'census', 'radius', 'border', 'plan'].map(k => `<div class="ins-item"><div class="ico">${icon(k === 'gap' ? 'calendar' : k === 'flexi' ? 'bus' : k === 'census' ? 'users' : k === 'radius' ? 'target' : k === 'border' ? 'map' : 'clock')}</div><div><h4>${t(`dq.known.${k}`)}</h4><p>${t(`dq.known.${k}.x`)}</p></div></div>`).join('')}</div>`,
        foot: `<a href="${REPO}/blob/main/docs/limitations.md" target="_blank" rel="noopener">${t('dq.known.doc')} ${icon('external', 'sm')}</a>` })}</div>
    </div>`;
  new DataTable(document.getElementById('dqChecks'), [
    { key: 'check', label: t('dq.col.check'), cls: 'strong' },
    { key: 'rule', label: t('dq.col.rule'), cls: 'muted' },
    { key: 'result', label: t('dq.col.result'), cls: 'num' },
    { key: 'status', label: t('dq.col.status'), render: r => status(r.status), value: r => ['fail', 'hint', 'info', 'ok'].indexOf(r.status) },
  ], { rows: checks, search: false, height: 'auto', csv: 'ingobility_datenpruefungen.csv' });
  if (qa) {
    new DataTable(document.getElementById('dqTests'), [
      { key: 'file', label: t('dq.col.file'), render: r => `<span class="mono">${esc(r.file)}</span>` },
      { key: 'area', label: t('dq.col.area'), value: r => t(`dq.area.${r.file.replace('.py', '')}`), render: r => esc(t(`dq.area.${r.file.replace('.py', '')}`)), cls: 'muted' },
      { key: 'tests', label: t('dq.col.tests'), num: true },
      { key: 'passed', label: t('dq.col.passed'), num: true },
      { key: 'failed', label: t('dq.col.failed'), num: true, render: r => (r.failed ? `<b style="color:var(--crit)">${r.failed}</b>` : '0') },
      { key: 'skipped', label: t('dq.col.skipped'), num: true },
    ], { rows: qa.files, search: false, height: 'h360', sort: { key: 'tests', dir: -1 } });
  }
  new DataTable(document.getElementById('dqRecon'), [
    { key: 'linie', label: t('col.line'), render: r => `<span class="line-chip">${esc(r.linie)}</span>`, value: r => String(r.linie) },
    { key: 'haltestelle', label: t('col.halt') },
    { key: 'tag', label: t('dq.col.day'), cls: 'muted' },
    { key: 'richtung', label: t('col.dir'), cls: 'muted' },
    { key: 'vgi_pdf', label: t('dq.col.pdf'), num: true },
    { key: 'delfi', label: t('dq.col.gtfs'), num: true },
    { key: 'diff', label: t('dq.col.diff'), num: true, value: r => r.delfi - r.vgi_pdf, render: r => { const d = r.delfi - r.vgi_pdf; return d === 0 ? badge('ok', '0') : badge('warn', `${d > 0 ? '+' : ''}${d}`); } },
    { key: 'bewertung', label: t('dq.col.note'), cls: 'muted' },
  ], { rows: D.abgleich || [], search: false, height: 'auto', csv: 'ingobility_fahrplanabgleich.csv' });
  coverageChart(fg);
}
