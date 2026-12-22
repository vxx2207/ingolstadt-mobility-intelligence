// Multi-Source Validation Center (3.4): comparison of published planned timetables from several
// sources (DELFI in two editions, GTFS.de, VGI direct, MVV regional bus, AVV) for six service days
// around the timetable change of 13 Dec 2026. Data: dashboard/msv/msv.json (scripts/msv_export.py from
// the Multi-Source Validation pilot). The view renders; all numbers come from assets/js/msv/model.js.
// Planned timetables only: nothing here is a statement about operated service.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, date } from '../core/i18n.js';
import { S, setLocal, navId, isCurrent } from '../core/state.js';
import { revealDetail, card, pageHeader, badge, callout, kpi, dtype, empty, errorBox, select } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import * as model from '../msv/model.js';

const TABS = ['overview', 'sources', 'changes', 'neuburg', 'line664', 'protocol', 'method'];
const SEV_BADGE = { warning: 'warn', review: 'info', info: 'neutral' };
const CLS_BADGE = { secure: 'ok', exact: 'ok', operator: 'info', timing: 'info', line: 'info', gap: 'warn', unresolved: 'neutral', provenance: 'neutral' };
const DIM_BADGE = { available: 'ok', partial: 'warn', missing: 'neutral' };
let M = null;
let ROWS = null;

let msvPromise = null;
function loadMsv() {
  if (!msvPromise) {
    msvPromise = fetch('msv/msv.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`msv/msv.json: HTTP ${r.status}`); return r.json(); });
    msvPromise.catch(() => { msvPromise = null; });   // a failed request can be repeated
  }
  return msvPromise;
}

const src = id => (id ? t(`msv.src.${id}`) : '–');
const num = v => (model.isNum(v) ? fmt(v) : `<span class="muted">${t('msv.unknown')}</span>`);
const numTxt = v => (model.isNum(v) ? fmt(v) : t('msv.unknown'));
const pctOrUnknown = v => (model.isNum(v) ? pct(v * 100, 1) : t('msv.unknown'));
const sevBadge = s => (s ? badge(SEV_BADGE[s] || 'neutral', t(`msv.sev.${s}`)) : '');
const clsBadge = c => badge(CLS_BADGE[c] || 'neutral', t(`msv.cls.${c}`));
const pairTxt = r => (r.right ? `${src(r.left)} ↔ ${src(r.right)}` : src(r.left));
const dateTxt = (a, b) => (b && b !== a ? `${date(a)} → ${date(b)}` : date(a));
// every CSV carries the licence of the comparison data and the attribution of the sources
const licCols = () => {
  const l = M && M.meta.licence;
  if (!l) return [];
  return [
    { label: t('msv.csv.licence'), value: () => l.dataset },
    { label: t('msv.csv.attribution'), value: () => l.attributions.map(x => `${x.text} (${x.licence})`).join(' | ') },
  ];
};

export async function render(root) {
  const navAt = navId();
  root.innerHTML = `${pageHeader({ title: t('nav.quellenabgleich'), sub: t('msv.sub') })}<div id="msvBody"><div class="skel skel-line"></div></div>`;
  let data;
  try { data = await loadMsv(); } catch (err) {
    if (!isCurrent(navAt)) return;
    root.querySelector('#msvBody').innerHTML = errorBox(t('msv.err.load'), esc(err.message), true)
      + `<p class="note">${t('ui.diagnostics')} · <code>python -B scripts/msv_export.py</code></p>`;
    return;
  }
  if (!isCurrent(navAt)) return;
  const bad = model.validate(data);
  if (bad.length) { msvPromise = null; root.querySelector('#msvBody').innerHTML = errorBox(t('msv.err.contract'), esc(bad.join(', ')), true); return; }
  M = data;
  ROWS = model.protocolRows(M);
  const tab = TABS.includes(S.p.tab) ? S.p.tab : 'overview';
  root.querySelector('#msvBody').innerHTML = `
    <div class="tt-ctx">${callout(t('msv.ctx', { n: fmt(M.sources.length), first: date(M.meta.analysis_dates[0]), last: date(M.meta.analysis_dates.at(-1)), change: date(M.meta.change_date) }), 'info', 'info')}</div>
    <div class="card"><div class="tabs-bar" role="tablist" id="msvTabs" aria-label="${esc(t('msv.tabs'))}">${TABS.map(x => `<button type="button" role="tab" data-tab="${x}" aria-selected="${x === tab}">${t(`msv.tab.${x}`)}</button>`).join('')}</div>
    <div id="msvTab" class="card-b"></div></div>`;
  root.querySelector('#msvTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    root.querySelectorAll('#msvTabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    setLocal({ tab: b.dataset.tab === 'overview' ? '' : b.dataset.tab, sel: '' });
    show(b.dataset.tab);
  });
  show(tab);
}

function show(tab) {
  const el = document.getElementById('msvTab');
  if (!el || !M) return;
  ({ overview, sources, changes, neuburg, line664, protocol, method })[tab](el);
}

// ------------------------------------------------------------------ overview
function overview(el) {
  const o = model.overview(M);
  const nb = model.neuburg(M);
  el.innerHTML = `
    <div class="kpis">
      ${kpi({ ico: 'database', label: t('msv.k.sources'), value: fmt(o.sources), ctx: M.sources.map(r => src(r.id)).join(' · '), dt: dtype('soll') })}
      ${kpi({ ico: 'diff', label: t('msv.k.pairs'), value: fmt(o.comparisons), ctx: t('msv.k.pairs.ctx', { same: fmt(o.sameDate), cut: fmt(o.cutover) }), info: t('msv.k.pairs.tip') })}
      ${kpi({ ico: 'calendar', label: t('msv.k.period'), value: `${date(o.firstDate)} – ${date(o.lastDate)}`, ctx: t('msv.k.period.ctx', { n: fmt(o.dates.length) }), info: t('msv.k.period.tip') })}
      ${kpi({ ico: 'checkCircle', label: t('msv.k.secure'), value: num(o.secure.sum), ctx: t('msv.k.secure.ctx', { n: fmt(o.bothWithin) }), info: t('msv.k.secure.tip'), dt: dtype('abg') })}
      ${kpi({ ico: 'warnCircle', tone: 'warn', label: t('msv.k.dev'), value: fmt(o.deviations), ctx: t('msv.k.dev.ctx'), info: t('msv.k.dev.tip'), dt: dtype('abg') })}
      ${kpi({ ico: 'help', label: t('msv.k.unres'), value: num(o.unresolvedIdentity), ctx: t('msv.k.unres.ctx'), info: t('msv.k.unres.tip'), dt: dtype('abg') })}
    </div>
    <div class="grid">
      <div class="c6 x-c6">${card({ title: t('msv.ov.find.t'), sub: t('msv.ov.find.s'), body: `<ul class="msv-list">
        ${nb ? `<li><b>${t('msv.ov.f1.t')}</b> ${t('msv.ov.f1', { parallel: numTxt(nb.parallel), first: numTxt(nb.first), cohort: fmt(nb.cohort), found: fmt(nb.found), open: fmt(nb.open), rate: pctOrUnknown(nb.rate) })}</li>` : ''}
        <li><b>${t('msv.ov.f2.t')}</b> ${t('msv.ov.f2')}</li>
        <li><b>${t('msv.ov.f3.t')}</b> ${t('msv.ov.f3', { n: fmt(o.unknownSide) })}</li>
        <li><b>${t('msv.ov.f4.t')}</b> ${t('msv.ov.f4')}</li></ul>` })}</div>
      <div class="c6 x-c6">${card({ title: t('msv.ov.src.t'), sub: t('msv.ov.src.s'), body: `<div id="msvSrcTbl"></div>` })}</div>
    </div>
    ${callout(t('msv.ov.note', { ran: fmt(o.tests.ran) }), 'neutral', 'info')}
    ${licenceNote()}`;
  new DataTable(el.querySelector('#msvSrcTbl'), [
    { key: 'id', label: t('msv.col.source'), render: r => esc(src(r.id)), value: r => src(r.id) },
    { key: 'feed_version', label: t('msv.col.version'), render: r => esc(r.feed_version || t('msv.unknown')) },
    { key: 'window', label: t('msv.col.window'), render: r => (r.window ? `${date(r.window[0])} – ${date(r.window[1])}` : t('msv.unknown')), value: r => (r.window || []).join(' – ') },
    { key: 'daysWithin', label: t('msv.col.daysWithin'), num: true, render: r => `${fmt(r.daysWithin)} / ${fmt(r.days)}` },
  ], { rows: model.sourceRows(M), search: false, dense: true, csv: 'ingobility_msv_quellen.csv', csvExtra: licCols() });
}

// ------------------------------------------------------------------ source comparison
function sources(el) {
  const dims = model.DIMENSIONS;
  const cmp = S.p.cmp === 'cutover' ? 'cutover' : S.p.cmp === 'same_date' ? 'same_date' : '';
  el.innerHTML = `
    ${card({ title: t('msv.dim.t'), sub: t('msv.dim.s'), body: `<div class="tbl-scroll auto"><table class="tbl dense"><caption class="sr-only">${t('msv.dim.t')}</caption>
      <thead><tr><th scope="col">${t('msv.dim.col.dim')}</th><th scope="col">${t('msv.dim.col.status')}</th><th scope="col">${t('msv.dim.col.basis')}</th></tr></thead>
      <tbody>${dims.map(([d, s]) => `<tr><th scope="row">${t(`msv.dim.${d}`)}</th><td>${badge(DIM_BADGE[s], t(`msv.dimst.${s}`))}</td><td>${t(`msv.dim.${d}.b`)}</td></tr>`).join('')}</tbody></table></div>` })}
    <div class="rt-bar"><label class="grp"><span>${t('msv.f.cmp')}</span>${select('msvCmp', [['', t('msv.f.all')], ['same_date', t('msv.cmp.same_date')], ['cutover', t('msv.cmp.cutover')]], cmp, { label: t('msv.f.cmp') })}</label></div>
    ${card({ title: t('msv.mx.t'), sub: t('msv.mx.s'), body: '<div id="msvMx"></div>' })}`;
  const rows = M.comparisons.filter(r => !cmp || r.comparison === cmp).map((r, i) => ({ k: String(i), ...r }));
  new DataTable(el.querySelector('#msvMx'), [
    { key: 'left_source', label: t('msv.col.pair'), render: r => esc(`${src(r.left_source)} ↔ ${src(r.right_source)}`), value: r => `${src(r.left_source)} - ${src(r.right_source)}` },
    { key: 'left_date', label: t('msv.col.days'), render: r => dateTxt(r.left_date, r.right_date), value: r => `${r.left_date} ${r.right_date}` },
    { key: 'comparison', label: t('msv.col.cmp'), render: r => t(`msv.cmp.${r.comparison}`) },
    { key: 'availability', label: t('msv.col.avail'), render: r => (r.availability === 'both_within_window' ? badge('ok', t('msv.av.both')) : badge('warn', t('msv.av.unknown'))), value: r => r.availability },
    { key: 'scope_comparison', label: t('msv.col.scope'), render: r => t(`msv.scope.${r.scope_comparison}`) },
    { key: 'left_trips', label: t('msv.col.trips'), num: true, render: r => `${num(r.left_trips)} / ${num(r.right_trips)}`, value: r => r.left_trips },
    { key: 'trip_secure', label: t('msv.col.secure'), num: true, render: r => num(r.trip_secure) },
    { key: 'trip_probable', label: t('msv.col.probable'), num: true, render: r => num(r.trip_probable) },
    { key: 'trip_ambiguous', label: t('msv.col.ambiguous'), num: true, render: r => num(r.trip_ambiguous) },
    { key: 'left_trip_match_share', label: t('msv.col.share'), num: true, render: r => (model.isNum(r.left_trip_match_share) ? pct(r.left_trip_match_share * 100, 1) : t('msv.unknown')) },
    { key: 'matched_stations', label: t('msv.col.stations'), num: true, render: r => num(r.matched_stations) },
    { key: 'matched_routes', label: t('msv.col.routes'), num: true, render: r => num(r.matched_routes) },
  ], { rows, rowKey: 'k', height: 'h640', dense: true, csv: 'ingobility_msv_vergleichspaare.csv', csvExtra: licCols(), placeholder: t('msv.search') });
  el.querySelector('#msvCmp').addEventListener('change', e => { setLocal({ cmp: e.target.value }); sources(el); });
}

// ------------------------------------------------------------------ change detection
function changes(el) {
  const cd = model.changeDetection(M);
  const lines = cd.find(c => c.cls === 'line').items;
  el.innerHTML = `
    ${callout(t('msv.ch.note'), 'neutral', 'info')}
    <div class="tbl-scroll auto"><table class="tbl"><caption class="sr-only">${t('msv.tab.changes')}</caption>
      <thead><tr><th scope="col">${t('msv.ch.col.cls')}</th><th scope="col" class="n">${t('msv.ch.col.n')}</th><th scope="col">${t('msv.ch.col.basis')}</th><th scope="col">${t('msv.ch.col.reading')}</th></tr></thead>
      <tbody>${cd.map(c => `<tr><th scope="row">${clsBadge(c.cls)}</th><td class="n">${num(c.count)}<div class="muted">${t(`msv.unit.${c.unit}`)}</div></td>
        <td>${c.rules.length ? c.rules.map(r => `<code>${r.id}</code> ${fmt(r.findings)}${r.findings === 0 ? ` <span class="muted">(${t('msv.ch.noHit')})</span>` : ''}`).join('<br>') : t(`msv.ch.basis.${c.cls}`)}</td>
        <td>${t(`msv.ch.read.${c.cls}`)}</td></tr>`).join('')}</tbody></table></div>
    ${card({ title: t('msv.ch.lines.t'), sub: t('msv.ch.lines.s'), body: lines.length ? `<ul class="msv-list">${lines.map(l => `<li><b>${esc(src(l.source))} · ${t('msv.line')} ${esc(l.line)}</b>: ${l.routeIds.map(x => `<code>${esc(x)}</code>`).join(' → ')}</li>`).join('')}</ul>` : empty(t('msv.ch.lines.none')) })}`;
}

// ------------------------------------------------------------------ case study Neuburg-Schrobenhausen
function bar(part, whole, label, tone) {
  const w = model.isNum(part) && model.isNum(whole) && whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
  return `<div class="msv-bar"><span class="msv-bar-l">${label}</span><span class="msv-bar-t" aria-hidden="true"><i class="${tone}" style="width:${w}%"></i></span><span class="num">${num(part)}</span></div>`;
}
function neuburg(el) {
  const nb = model.neuburg(M);
  if (!nb) { el.innerHTML = empty(t('msv.nb.none')); return; }
  el.innerHTML = `
    <div class="kpis">
      ${kpi({ ico: 'route', label: t('msv.nb.k.cohort'), value: fmt(nb.cohort), ctx: t('msv.nb.k.cohort.ctx'), dt: dtype('soll') })}
      ${kpi({ ico: 'checkCircle', label: t('msv.nb.k.found'), value: fmt(nb.found), ctx: t('msv.nb.k.found.ctx'), dt: dtype('abg') })}
      ${kpi({ ico: 'help', tone: 'warn', label: t('msv.nb.k.open'), value: fmt(nb.open), ctx: t('msv.nb.k.open.ctx'), dt: dtype('abg') })}
      ${kpi({ ico: 'pie', label: t('msv.nb.k.rate'), value: pctOrUnknown(nb.rate), ctx: t('msv.nb.k.rate.ctx', { found: fmt(nb.found), cohort: fmt(nb.cohort) }), dt: dtype('abg') })}
    </div>
    <div class="grid">
      <div class="c6 x-c6">${card({ title: t('msv.nb.fig.t'), sub: t('msv.nb.fig.s'), body: `<div class="msv-bars" role="img" aria-label="${esc(t('msv.nb.fig.aria', { cohort: nb.cohort, found: nb.found, open: nb.open }))}">
        ${bar(nb.cohort, nb.cohort, t('msv.nb.bar.cohort'), 'b-all')}${bar(nb.found, nb.cohort, t('msv.nb.bar.found'), 'b-ok')}${bar(nb.open, nb.cohort, t('msv.nb.bar.open'), 'b-open')}</div>
        <p class="muted">${t('msv.nb.editions', { n: fmt(nb.editions.length), same: nb.consistent ? t('msv.nb.same') : t('msv.nb.diff') })}</p>
        ${nb.editions.map(e => `<p><b>${esc(src(e.source))}</b> · ${t('msv.nb.split', {
          parallel: numTxt(e.parallel), first: numTxt(e.first), missing: numTxt(e.unmatched),
          short: numTxt(e.short), prior: numTxt(e.priorId), found: fmt(e.found), cohort: fmt(e.cohort),
        })}</p>`).join('')}
        ${nb.saturday ? `<p>${t('msv.nb.sat', { cohort: fmt(nb.saturday.cohort), found: fmt(nb.saturday.found), open: fmt(nb.saturday.open) })}</p>` : ''}
        <p>${t('msv.nb.container', { before: numTxt(nb.omnibus2InDistrict.before), after: numTxt(nb.omnibus2InDistrict.after) })}</p>` })}</div>
      <div class="c6 x-c6">${card({ title: t('msv.nb.crit.t'), body: `<ol class="msv-list"><li>${t('msv.nb.crit.1')}</li><li>${t('msv.nb.crit.2')}</li><li>${t('msv.nb.crit.3')}</li><li>${t('msv.nb.crit.4')}</li></ol>
        <h3 class="msv-h3">${t('msv.nb.means.t')}</h3><p>${t('msv.nb.means')}</p>
        <h3 class="msv-h3">${t('msv.nb.notmeans.t')}</h3><p>${t('msv.nb.notmeans')}</p>
        <h3 class="msv-h3">${t('msv.nb.uncert.t')}</h3><p>${t('msv.nb.uncert')}</p>` })}</div>
    </div>
    ${card({ title: t('msv.nb.ex.t'), sub: t('msv.nb.ex.s', { n: fmt(nb.examples.length), found: fmt(nb.found) }), body: '<div id="msvNbEx"></div>' })}`;
  new DataTable(el.querySelector('#msvNbEx'), [
    { key: 'line', label: t('msv.line') },
    { key: 'left_trip', label: t('msv.nb.col.old') },
    { key: 'right_trip', label: t('msv.nb.col.new') },
    { key: 'agency', label: t('msv.nb.col.agency') },
    { key: 'edition', label: t('msv.col.source'), render: r => esc(src(r.edition)) },
    { key: 'prior_listing', label: t('msv.nb.prior'), render: r => esc(t('msv.nb.' + r.prior_listing)) },
    { key: 'old_direction_id', label: t('msv.nb.col.dir'), render: r => `${esc(r.old_direction_id)} → ${esc(r.new_direction_id)}` },
  ], { rows: nb.examples, search: false, dense: true, csv: 'ingobility_msv_neuburg_beispiele.csv', csvExtra: licCols() });
}

// ------------------------------------------------------------------ case study 664
function line664(el) {
  const c = model.line664(M);
  el.innerHTML = `
    ${callout(t('msv.l664.lead'), 'info', 'info')}
    <div class="grid">
      <div class="c6 x-c6">${card({ title: t('msv.l664.sep.t'), body: `<dl class="msv-dl">
        <dt>${t('msv.l664.sep.plan.t')}</dt><dd>${t('msv.l664.sep.plan', { pairs: c.pairs.map(p => `${src(p.source)}: ${fmt(p.before)} → ${fmt(p.after)}`).join('; ') })}</dd>
        <dt>${t('msv.l664.sep.cov.t')}</dt><dd>${t('msv.l664.sep.cov', { list: c.missingAfter.map(src).join(', ') || '–' })}</dd>
        <dt>${t('msv.l664.sep.sup.t')}</dt><dd>${t('msv.l664.sep.sup', { ids: c.routeIdChange.map(x => x.routeIds.map(id => `<code>${esc(id)}</code>`).join(' → ')).join('; ') || '–' })}</dd>
        <dt>${t('msv.l664.sep.cmp.t')}</dt><dd>${t('msv.l664.sep.cmp')}</dd></dl>` })}</div>
      <div class="c6 x-c6">${card({ title: t('msv.l664.not.t'), body: `<p>${t('msv.l664.not')}</p>` })}</div>
    </div>
    ${card({ title: t('msv.l664.tbl.t'), sub: t('msv.l664.tbl.s'), body: '<div id="msv664"></div>' })}`;
  new DataTable(el.querySelector('#msv664'), [
    { key: 'source', label: t('msv.col.source'), render: r => esc(src(r.source)), value: r => src(r.source) },
    { key: 'date', label: t('msv.col.day'), render: r => date(r.date) },
    { key: 'route_id', label: t('msv.col.routeId'), render: r => `<code>${esc(r.route_id)}</code>` },
    { key: 'agency', label: t('msv.nb.col.agency') },
    { key: 'trips', label: t('msv.col.tripsOne'), num: true, render: r => num(r.trips) },
    { key: 'departures', label: t('msv.col.dep'), num: true, render: r => num(r.departures), tip: t('msv.col.dep.tip') },
  ], { rows: c.rows, search: false, dense: true, csv: 'ingobility_msv_linie_664.csv', csvExtra: licCols() });
}

// ------------------------------------------------------------------ protocol, drilldown and export
function protocol(el) {
  const f = { rule: M.rules.some(r => r.id === S.p.rule) ? S.p.rule : '', cls: model.CLASSES.includes(S.p.cls) ? S.p.cls : '', src: M.sources.some(s => s.id === S.p.src) ? S.p.src : '' };
  const rows = model.filterRows(ROWS, f);
  const sel = rows.find(r => r.key === S.p.sel) || null;
  el.innerHTML = `
    <div class="rt-bar">
      <label class="grp"><span>${t('msv.f.rule')}</span>${select('msvRule', [['', t('msv.f.all')], ...M.rules.map(r => [r.id, `${r.id} (${fmt(r.findings)})`])], f.rule, { label: t('msv.f.rule') })}</label>
      <label class="grp"><span>${t('msv.f.cls')}</span>${select('msvCls', [['', t('msv.f.all')], ...model.CLASSES.filter(c => !['secure', 'exact', 'line'].includes(c)).map(c => [c, t(`msv.cls.${c}`)])], f.cls, { label: t('msv.f.cls') })}</label>
      <label class="grp"><span>${t('msv.f.src')}</span>${select('msvSrc', [['', t('msv.f.all')], ...M.sources.map(s => [s.id, src(s.id)])], f.src, { label: t('msv.f.src') })}</label>
      <span class="grp muted" id="msvCount" aria-live="polite">${t('msv.p.count', { rows: fmt(rows.length), n: fmt(model.findingsIn(rows)), total: fmt(M.meta.findings_total) })}</span>
      <button type="button" class="btn sm" id="msvJson">${icon('download', 'sm')}JSON</button>
    </div>
    <div class="grid">
      <div class="c7 x-c7">${card({ title: t('msv.p.t'), sub: t('msv.p.s'), body: '<div id="msvProt"></div>' })}</div>
      <div class="c5 x-c5">${card({ title: t('msv.p.det.t'), body: `<div id="msvDet">${sel ? detail(sel) : `<p class="muted">${t('msv.p.det.pick')}</p>`}</div>` })}</div>
    </div>`;
  const table = new DataTable(el.querySelector('#msvProt'), [
    { key: 'rule', label: t('msv.col.rule'), render: r => `<code>${r.rule}</code>` },
    { key: 'cls', label: t('msv.col.cls'), render: r => clsBadge(r.cls), value: r => t(`msv.cls.${r.cls}`) },
    { key: 'severity', label: t('msv.col.sev'), render: r => sevBadge(r.severity), value: r => r.severity },
    { key: 'left', label: t('msv.col.pair'), render: r => esc(pairTxt(r)), value: r => pairTxt(r) },
    { key: 'leftDate', label: t('msv.col.days'), render: r => dateTxt(r.leftDate, r.rightDate), value: r => `${r.leftDate || ''} ${r.rightDate || ''}` },
    { key: 'entity', label: t('msv.col.entity'), csvLabel: t('msv.csv.entity'), render: r => (r.entity ? t(`msv.ent.${r.entity}`) : '–'), value: r => r.entity || '' },
    { key: 'count', label: t('msv.col.count'), num: true, render: r => `${fmt(r.count)}${r.grouped ? ` <span class="muted">${t('msv.p.grouped')}</span>` : ''}` },
  ], {
    rows, rowKey: 'key', height: 'h640', dense: true, selected: sel ? sel.key : null, placeholder: t('msv.search'),
    q: S.p.q || '',
    onSearch: q => {
      setLocal({ q, sel: '' });
      table.setSelected(null);
      el.querySelector('#msvDet').textContent = t('msv.p.det.pick');
      updateCount();
    },
    onRow: k => {
      const row = table.view.find(r => r.key === k);
      if (!row) return;
      setLocal({ sel: k });
      table.setSelected(k);
      el.querySelector('#msvDet').innerHTML = detail(row);
      revealDetail('msvDet');
    },
    csv: 'ingobility_msv_pruefprotokoll.csv',
    csvExtra: [
      { label: 'rule_id', value: r => r.rule },
      { label: 'object', value: r => r.object || '' },
      { label: 'grouped', value: r => (r.grouped ? 'yes' : 'no') },
      { label: t('msv.csv.evidence'), value: () => t('msv.csv.evidence.v') },
      ...model.m1Columns(),
      ...licCols(),
    ],
  });
  function updateCount() {
    el.querySelector('#msvCount').textContent = t('msv.p.count', {
      rows: fmt(table.view.length), n: fmt(model.findingsIn(table.view)), total: fmt(M.meta.findings_total),
    });
  }
  updateCount();
  const re = () => {
    const id = document.activeElement?.id;
    protocol(el);
    if (id) document.getElementById(id)?.focus({ preventScroll: true });
  };
  el.querySelector('#msvRule').addEventListener('change', e => { setLocal({ rule: e.target.value, sel: '' }); re(); });
  el.querySelector('#msvCls').addEventListener('change', e => { setLocal({ cls: e.target.value, sel: '' }); re(); });
  el.querySelector('#msvSrc').addEventListener('change', e => { setLocal({ src: e.target.value, sel: '' }); re(); });
  el.querySelector('#msvJson').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(model.exportJson(M, table.view, table.q ? { ...f, q: table.q } : f), null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ingobility_msv_pruefprotokoll.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  });
}

function detail(r) {
  const fields = Object.entries(r.raw).filter(([k]) => k !== 'examples' && k !== 'n');
  const val = v => (v === null || v === undefined ? `<span class="muted">${t('msv.unknown')}</span>` : Array.isArray(v) ? esc(v.join(', ')) : typeof v === 'object' ? `<code>${esc(JSON.stringify(v))}</code>` : esc(String(v)));
  return `<div tabindex="-1">
    <p>${clsBadge(r.cls)} ${sevBadge(r.severity)} <code>${r.rule}</code></p>
    <p>${t(`msv.rule.${r.rule}`)}</p>
    <dl class="msv-dl">${fields.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${val(v)}</dd>`).join('')}</dl>
    ${r.grouped ? `<p class="muted">${t('msv.p.det.group', { n: fmt(r.count) })}</p><ul class="msv-list">${(r.raw.examples || []).map(x => `<li><code>${esc(x.left_id)}</code> · ${t('msv.p.det.options', { n: fmt(x.options) })}</li>`).join('')}</ul>` : ''}
    <p class="muted">${t('msv.p.det.note')}</p></div>`;
}

// ------------------------------------------------------------------ sources and method
function method(el) {
  el.innerHTML = `
    ${licenceCard()}
    ${card({ title: t('msv.m.src.t'), sub: t('msv.m.src.s'), body: '<div id="msvReg"></div>' })}
    <div class="grid">
      <div class="c6 x-c6">${card({ title: t('msv.m.match.t'), body: `<dl class="msv-dl"><dt>${t('msv.m.match.secure.t')}</dt><dd>${t('msv.m.match.secure')}</dd><dt>${t('msv.m.match.probable.t')}</dt><dd>${t('msv.m.match.probable')}</dd><dt>${t('msv.m.match.unres.t')}</dt><dd>${t('msv.m.match.unres')}</dd><dt>${t('msv.m.match.exact.t')}</dt><dd>${t('msv.m.match.exact')}</dd></dl>` })}</div>
      <div class="c6 x-c6">${card({ title: t('msv.m.lim.t'), body: `<ul class="msv-list">${[1, 2, 3, 4, 5, 6].map(i => `<li>${t(i === 4 && !M.sources.some(s => s.id === 'vgi') ? 'msv.m.noVgi' : `msv.m.lim.${i}`)}</li>`).join('')}</ul>` })}</div>
    </div>
    ${card({ title: t('msv.m.rules.t'), sub: t('msv.m.rules.s'), body: '<div id="msvRules"></div>' })}
    <p class="muted">${t('msv.m.repro', { ran: fmt(M.meta.tests.ran) })} <a class="btn sm" href="msv/msv.json" download>${icon('download', 'sm')}msv.json</a></p>`;
  new DataTable(el.querySelector('#msvReg'), [
    { key: 'id', label: t('msv.col.source'), render: r => esc(src(r.id)), value: r => src(r.id) },
    { key: 'publisher', label: t('msv.col.publisher'), render: r => esc(r.publisher || t('msv.unknown')) },
    { key: 'scope', label: t('msv.col.scopeSrc'), render: r => t(`msv.sc.${r.scope}`) },
    { key: 'window', label: t('msv.col.window'), render: r => (r.window ? `${date(r.window[0])} – ${date(r.window[1])}` : t('msv.unknown')), value: r => (r.window || []).join(' – ') },
    { key: 'pickup_available', label: t('msv.col.pickup'), render: r => (r.pickup_available ? t('msv.yes') : t('msv.no')) },
    { key: 'licence', label: t('msv.col.licence'), render: r => esc((r.register && r.register.lizenz) || t('msv.unknown')), value: r => (r.register && r.register.lizenz) || '' },
    { key: 'sha', label: 'SHA-256', render: r => `<code title="${esc(r.archive_sha256 || (r.register && r.register.sha256) || '')}">${esc(String(r.archive_sha256 || (r.register && r.register.sha256) || '–').slice(0, 12))}…</code>`, value: r => r.archive_sha256 || (r.register && r.register.sha256) || '' },
  ], { rows: M.sources, search: false, dense: true, csv: 'ingobility_msv_quellenregister.csv', csvExtra: licCols() });
  new DataTable(el.querySelector('#msvRules'), [
    { key: 'id', label: t('msv.col.rule'), render: r => `<code>${r.id}</code>` },
    { key: 'change_class', label: t('msv.col.cls'), render: r => clsBadge(r.change_class), value: r => r.change_class },
    { key: 'text', label: t('msv.col.logic'), render: r => t(`msv.rule.${r.id}`), value: r => t(`msv.rule.${r.id}`), sortable: false },
    { key: 'findings', label: t('msv.col.count'), num: true, render: r => `${fmt(r.findings)}${r.findings === 0 ? ` <span class="muted">(${t('msv.ch.noHit')})</span>` : ''}` },
  ], { rows: M.rules, search: false, dense: true });
}

// ------------------------------------------------------------------ licence and attribution
function licenceNote() {
  const l = M.meta.licence;
  if (!l) return '';
  const ex = (M.meta.excluded_sources || []).map(src).join(', ');
  return `<p class="muted msv-lic">${t('msv.lic.short', { lic: esc(l.dataset) })} ${t('msv.lic.money.short')}${ex ? ` ${t('msv.lic.excluded', { list: esc(ex), pairs: fmt(M.meta.pilot_totals.comparisons), findings: fmt(M.meta.pilot_totals.findings) })}` : ''}</p>`;
}
function licenceCard() {
  const l = M.meta.licence;
  if (!l) return '';
  return card({ title: t('msv.lic.t'), sub: t('msv.lic.s', { lic: esc(l.dataset) }), body: `
    <ul class="msv-list">${l.attributions.map(a => {
      const reg = (M.sources.find(x => x.id === a.source) || {}).register || {};
      const links = [[reg.anbieter_seite, t('msv.lic.link.source')], [reg.lizenz_url, t('msv.lic.link.terms')]]
        .filter(([u]) => u && /^https:\/\//.test(u))
        .map(([u, lbl]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${lbl}</a>`).join(' · ');
      return `<li><b>${esc(src(a.source))}:</b> ${esc(a.text)} · ${esc(a.licence)}${links ? ` · ${links}` : ''}</li>`;
    }).join('')}</ul>
    ${l.non_commercial ? `<p>${t('msv.lic.nc')}</p>` : ''}
    <p>${t('msv.lic.money')}</p>
    ${l.uncertainty ? `<p>${t('msv.lic.unc')}</p>` : ''}
    ${l.minimised.length ? `<p>${t('msv.lic.min', { list: t('msv.lic.min.list') })}</p>` : ''}
    <p class="muted">${t('msv.lic.endorse')}</p>` });
}

export function destroy() { M = null; ROWS = null; }

