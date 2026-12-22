import { failedPackage, loadError } from '../core/ui.js';
// Data Quality Center (2.4): results of the rule-based quality engine
// (`ingomob dq`, dashboard/dq/dq.json). Tabs: overview, error explorer, map,
// rule catalogue, development over runs, local action management, and the
// previous test / reconciliation page. Only executed checks are shown as
// results; rules that could not run are "not executable", never "passed".
// There is deliberately no aggregated quality score.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, date, lang } from '../core/i18n.js';
import { S, href, setLocal, navId, isCurrent } from '../core/state.js';
import { D, loadDq, loadDqHistory, loadGeo, kreisShort } from '../core/data.js';
import { card, pageHeader, badge, callout, tip } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { loadPlotly, baseLayout, CONFIG, plot, ax } from '../core/plot.js';
import { renderTests } from './dq_tests.js';

const TABS = ['overview', 'explorer', 'map', 'catalog', 'trend', 'actions', 'tests'];
const SEV = ['critical', 'warning', 'info'];
const KINDS = ['error', 'anomaly', 'review', 'deficit'];
const CATS = ['master', 'timetable', 'pipeline', 'supply', 'realtime', 'change', 'access'];
const STATUS = ['passed', 'findings', 'not_executable', 'error'];
const KINDC = { error: '#DC2626', anomaly: '#D97706', review: '#0F6275', deficit: '#7C3AED' };
const ACT_KEY = 'ingobility-dq-actions';
const ACT_ST = ['open', 'review', 'done'];
const PRIO = ['high', 'medium', 'low'];
const OSM = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
let Q = null;          // { dq, hist, rules, res, byId }

// ------------------------------------------------------------------ helpers
const L = () => (lang() === 'en' ? 'en' : 'de');
const rt = (r, f) => r[L()][f];
const sevBadge = s => `<span class="badge ${s === 'critical' ? 'crit' : s === 'warning' ? 'warn' : 'info'}">${t(`dqx.sev.${s}`)}</span>`;
const kindBadge = k => `<span class="badge dqk dqk-${k}">${t(`dqx.kind.${k}`)}</span>`;
const stBadge = s => `<span class="badge ${{ passed: 'ok', findings: 'warn', not_executable: 'neutral', error: 'crit' }[s]}">${t(`dqx.st.${s}`)}</span>`;
const store = { get() { try { return JSON.parse(localStorage.getItem(ACT_KEY)) || {}; } catch (e) { return {}; } },
  set(v) { try { localStorage.setItem(ACT_KEY, JSON.stringify(v)); return true; } catch (e) { return false; } } };
const gemName = ags => (D.gemeinden || []).find(g => g.ags === ags)?.gemeinde || ags || '';

function fill(tpl, v) {
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined || v[k] === null ? '–' : (typeof v[k] === 'number' ? fmt(v[k], v[k] % 1 ? 1 : 0) : String(v[k]))));
}
// detail line of a finding from the rule's template and the issue texts
function detail(f) {
  const r = Q.rules[f.r];
  const v = { ...(f.v || {}), name: f.n, line: f.ln, agency: f.ag, value: f.v?.value ?? f.val, key: f.v?.key ?? f.k };
  if (v.step) v.step = Q.dq.steps[v.step]?.[L()] || v.step;
  const code = f.v?.issue_code;
  if (code && Q.dq.issues[code]) v.issue = fill(Q.dq.issues[code][L()], v);
  return fill(rt(r, 'detail'), v);
}
const objLabel = f => f.n || f.v?.key || f.k;

// ------------------------------------------------------------------ render
export async function render(root) {
  const navAt = navId();   // outdated after a newer navigation
  const [dq, hist] = await Promise.all([loadDq(), loadDqHistory()]);
  if (!isCurrent(navAt)) return;
  if (!dq) { root.innerHTML = failedPackage('dq/dq.json', 'dqTab', '<code>python -m ingomob.cli dq</code>'); return; }
  const tab = TABS.includes(S.p.tab) ? S.p.tab : 'overview';
  root.innerHTML = `
    ${pageHeader({ title: t('nav.datenqualitaet'), sub: t('dqx.sub'), right: dq ? `<span class="scope">${icon('clock', 'sm')}${t('dqx.lastRun')}: <b>${date(dq.meta.started)}</b></span>` : '' })}
    <div class="card"><div class="tabs-bar" role="tablist" id="dqTabs" aria-label="${esc(t('dqx.tabs'))}">${TABS.map(x => `<button type="button" role="tab" data-tab="${x}" aria-selected="${x === tab}">${t(`dqx.tab.${x}`)}</button>`).join('')}</div>
    <div id="dqTab" class="card-b"></div></div>`;
  Q = dq ? { dq, hist, rules: Object.fromEntries(dq.catalog.map(r => [r.id, r])), res: Object.fromEntries(dq.results.map(r => [r.id, r])),
    byId: new Map(dq.findings.map(f => [f.id, f])) } : null;
  document.getElementById('dqTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    document.querySelectorAll('#dqTabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    setLocal({ tab: b.dataset.tab === 'overview' ? '' : b.dataset.tab });
    show(b.dataset.tab);
  });
  show(tab);
}

function show(tab) {
  const el = document.getElementById('dqTab');
  if (!el) return;
  if (tab === 'tests') { renderTests(el); return; }
  if (!Q) { el.innerHTML = `<div class="empty"><b>${t('dqx.none')}</b><p><code>python -m ingomob.cli dq</code></p></div>`; return; }
  ({ overview, explorer, map: mapTab, catalog: catalogTab, trend, actions })[tab](el);
}

// ------------------------------------------------------------------ overview
function counts() {
  const fs = Q.dq.findings, rs = Q.dq.results;
  const byKind = k => fs.filter(f => Q.rules[f.r].kind === k).length;
  const exactKind = k => rs.filter(r => Q.rules[r.id].kind === k).reduce((a, r) => a + r.findings, 0);
  return {
    rules: rs.length, executed: rs.filter(r => r.status === 'passed' || r.status === 'findings').length,
    passed: rs.filter(r => r.status === 'passed').length, withF: rs.filter(r => r.status === 'findings').length,
    notExec: rs.filter(r => r.status === 'not_executable').length, errors: rs.filter(r => r.status === 'error').length,
    critical: rs.filter(r => Q.rules[r.id].severity === 'critical' && Q.rules[r.id].kind !== 'deficit').reduce((a, r) => a + r.findings, 0),
    warnings: rs.filter(r => Q.rules[r.id].severity === 'warning' && ['error', 'anomaly'].includes(Q.rules[r.id].kind)).reduce((a, r) => a + r.findings, 0),
    review: exactKind('review'), deficit: exactKind('deficit'), shown: { review: byKind('review') },
  };
}
function overview(el) {
  const c = counts(), m = Q.dq.meta, fa = Q.dq.facts;
  const kc = (ico, tone, label, value, ctx, info) => `<article class="card kpi"><div class="kpi-top"><span class="kpi-ico ${tone}">${icon(ico, 'sm')}</span><span class="lbl">${label}</span>${tip(info, 'left')}</div>
    <div class="kpi-value num">${value}</div><div class="kpi-ctx">${ctx}</div></article>`;
  const top = Q.dq.results.filter(r => r.findings > 0).sort((a, b) => KINDS.indexOf(Q.rules[a.id].kind) - KINDS.indexOf(Q.rules[b.id].kind)
    || SEV.indexOf(Q.rules[a.id].severity) - SEV.indexOf(Q.rules[b.id].severity) || b.findings - a.findings);
  el.innerHTML = `
    <div class="kpis k4 dq-kpis">
      ${kc('shield', '', t('dqx.k.rules'), `${fmt(c.executed)}<small>/ ${fmt(c.rules)}</small>`, t('dqx.k.rulesX', { p: c.passed, f: c.withF }), t('dqx.k.rules.tip'))}
      ${kc('xCircle', 'crit', t('dqx.k.critical'), fmt(c.critical), t('dqx.k.criticalX'), t('dqx.k.critical.tip'))}
      ${kc('warnCircle', 'warn', t('dqx.k.warnings'), fmt(c.warnings), t('dqx.k.warningsX'), t('dqx.k.warnings.tip'))}
      ${kc('info', '', t('dqx.k.review'), fmt(c.review), t('dqx.k.reviewX'), t('dqx.k.review.tip'))}
      ${kc('target', '', t('dqx.k.deficit'), fmt(c.deficit), t('dqx.k.deficitX'), t('dqx.k.deficit.tip'))}
      ${kc('minusCircle', '', t('dqx.k.notExec'), fmt(c.notExec), c.errors ? t('dqx.k.execErrors', { n: c.errors }) : t('dqx.k.notExecX'), t('dqx.k.notExec.tip'))}
      ${kc('calendar', fa.export_age_days > 14 || fa.validity_days_left < 30 ? 'warn' : '', t('dqx.k.fresh'), fa.export_age_days != null ? `${fmt(fa.export_age_days)}<small> ${t('dqx.days')}</small>` : '–',
    t('dqx.k.freshX', { exp: date(fa.export_date), end: date(fa.feed_end), left: fmt(fa.validity_days_left) }), t('dqx.k.fresh.tip'))}
      ${kc('clock', '', t('dqx.k.run'), date(m.started), t('dqx.k.runX', { s: fmt(m.duration_s, 1), v: m.data_version, c: m.catalog_version }), t('dqx.k.run.tip'))}
    </div>
    ${callout(t('dqx.noScore'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c7 x-c7">${card({ title: t('dqx.top.t'), sub: t('dqx.top.s'), bodyCls: 'flush', body: `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr>
        <th>${t('dqx.col.rule')}</th><th>${t('dqx.col.kind')}</th><th>${t('dqx.col.sev')}</th><th class="n">${t('dqx.col.findings')}</th><th class="n">${t('dqx.col.checked')}</th></tr></thead><tbody>
        ${top.map(r => `<tr class="click" data-rule="${r.id}"><td><span class="mono muted">${r.id}</span> ${esc(rt(Q.rules[r.id], 'title'))}</td><td>${kindBadge(Q.rules[r.id].kind)}</td>
          <td>${sevBadge(Q.rules[r.id].severity)}</td><td class="n"><b>${fmt(r.findings)}</b>${r.truncated ? ' *' : ''}</td><td class="n">${fmt(r.checked)}</td></tr>`).join('')}
        </tbody></table></div>`, foot: `<span>${t('dqx.top.f')}</span>` })}</div>
      <div class="c5 x-c5 stack">
        ${card({ title: t('dqx.mx.t'), sub: t('dqx.mx.s'), bodyCls: 'flush', body: `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('dqx.col.cat')}</th>
          ${STATUS.map(s => `<th class="n">${t(`dqx.st.${s}`)}</th>`).join('')}</tr></thead><tbody>
          ${CATS.map(cat => { const rs = Q.dq.results.filter(r => Q.rules[r.id].category === cat); return `<tr><td>${t(`dqx.cat.${cat}`)}</td>${STATUS.map(s => `<td class="n">${fmt(rs.filter(r => r.status === s).length)}</td>`).join('')}</tr>`; }).join('')}
          </tbody></table></div>` })}
        ${card({ title: t('dqx.steps.t'), sub: t('dqx.steps.s'), bodyCls: 'flush', body: `<ul class="dq-steps">${(fa.steps || []).map(s => `<li class="${s.ok ? 'ok' : 'bad'}">${icon(s.ok ? 'checkCircle' : 'xCircle', 'sm')}<b>${esc(Q.dq.steps[s.step]?.[L()] || s.step)}</b><span class="muted">${s.at ? date(s.at) : '–'}${s.detail ? ` · ${esc(s.detail)}` : ''}</span></li>`).join('')}</ul>` })}
      </div>
    </div>`;
  el.querySelectorAll('tr[data-rule]').forEach(tr => tr.addEventListener('click', () => openExplorer({ rule: tr.dataset.rule })));
}
function openExplorer(params) {
  setLocal({ tab: 'explorer', sev: '', kind: '', cat: '', rule: '', kr: '', gem: '', ln: '', ag: '', ...params });
  document.querySelectorAll('#dqTabs button').forEach(x => x.setAttribute('aria-selected', String(x.dataset.tab === 'explorer')));
  show('explorer');
}

// ------------------------------------------------------------------ explorer
const FILTERS = ['sev', 'kind', 'cat', 'rule', 'kr', 'gem', 'ln', 'ag'];
function filterRows(p) {
  return Q.dq.findings.filter(f => {
    const r = Q.rules[f.r];
    return (!p.sev || r.severity === p.sev) && (!p.kind || r.kind === p.kind) && (!p.cat || r.category === p.cat) && (!p.rule || f.r === p.rule)
      && (!p.kr || f.kr === p.kr) && (!p.gem || f.g === p.gem) && (!p.ln || f.ln === p.ln) && (!p.ag || f.ag === p.ag);
  });
}
function opts(values, sel, label) {
  return values.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
}
function explorer(el) {
  const p = Object.fromEntries(FILTERS.map(k => [k, S.p[k] || '']));
  const fs = Q.dq.findings;
  const uniq = (fn) => [...new Set(fs.map(fn).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'de', { numeric: true }));
  const sel = (k, label, values) => `<label class="dq-f"><span>${label}</span><select class="select" data-flt="${k}"><option value="">${t('dqx.all')}</option>${opts(values, p[k])}</select></label>`;
  el.innerHTML = `
    <div class="dq-filters">
      ${sel('sev', t('dqx.col.sev'), SEV.map(s => [s, t(`dqx.sev.${s}`)]))}
      ${sel('kind', t('dqx.col.kind'), KINDS.map(s => [s, t(`dqx.kind.${s}`)]))}
      ${sel('cat', t('dqx.col.cat'), CATS.map(s => [s, t(`dqx.cat.${s}`)]))}
      ${sel('rule', t('dqx.col.rule'), Q.dq.results.filter(r => r.findings).map(r => [r.id, `${r.id} ${rt(Q.rules[r.id], 'title')}`]))}
      ${sel('kr', t('col.kreis'), uniq(f => f.kr).map(k => [k, kreisShort(k)]))}
      ${sel('gem', t('col.gem'), uniq(f => f.g).map(a => [a, gemName(a)]).sort((a, b) => a[1].localeCompare(b[1], 'de')))}
      ${sel('ln', t('col.line'), uniq(f => f.ln).map(x => [x, x]))}
      ${sel('ag', t('dqx.col.agency'), uniq(f => f.ag).map(x => [x, x]))}
      <button type="button" class="btn sm" id="dqReset">${icon('reset', 'sm')}${t('flt.reset')}</button>
    </div>
    <div class="grid"><div class="c8 x-c8"><div id="dqTable"></div></div><div class="c4 x-c4"><div id="dqDetail" class="dq-detail">${callout(t('dqx.pick'), 'neutral', 'info')}</div></div></div>`;
  const rows = filterRows(p);
  const acts = store.get();
  new DataTable(document.getElementById('dqTable'), [
    { key: 'sev', label: t('dqx.col.sev'), value: f => SEV.indexOf(Q.rules[f.r].severity), render: f => sevBadge(Q.rules[f.r].severity), csvValue: f => t(`dqx.sev.${Q.rules[f.r].severity}`) },
    { key: 'kind', label: t('dqx.col.kind'), value: f => t(`dqx.kind.${Q.rules[f.r].kind}`), render: f => kindBadge(Q.rules[f.r].kind) },
    { key: 'r', label: t('dqx.col.rule'), value: f => f.r, render: f => `<span class="mono muted">${f.r}</span>`, csvValue: f => `${f.r} ${rt(Q.rules[f.r], 'title')}` },
    { key: 'obj', label: t('dqx.col.object'), value: f => objLabel(f), render: f => esc(objLabel(f)) },
    { key: 'detail', label: t('dqx.col.detail'), value: f => detail(f), render: f => `<span class="muted">${esc(detail(f))}</span>` },
    { key: 'kr', label: t('col.kreis'), value: f => (f.kr ? kreisShort(f.kr) : ''), render: f => (f.kr ? esc(kreisShort(f.kr)) : ''), cls: 'muted' },
    { key: 'ln', label: t('col.line'), value: f => f.ln || '', render: f => (f.ln ? `<span class="line-chip">${esc(f.ln)}</span>` : '') },
    { key: 'act', label: t('dqx.col.status'), value: f => (acts[f.id] ? t(`dqx.act.${acts[f.id].status}`) : ''), render: f => (acts[f.id] ? `<span class="badge neutral">${t(`dqx.act.${acts[f.id].status}`)}</span>` : '') },
  ], { rows, rowKey: 'id', onRow: id => showDetail(id), selected: S.p.sel || null, height: 'h640', pageSize: 150, csv: 'ingobility_dq_befunde.csv',
    q: S.p.q || '', onSearch: q => setLocal({ q }), placeholder: t('dqx.search'), searchKeys: ['k', 'n', 'ln', 'ag', 'r'] });
  el.querySelectorAll('[data-flt]').forEach(s => s.addEventListener('change', () => { setLocal({ [s.dataset.flt]: s.value, sel: '' }); explorer(el); }));
  el.querySelector('#dqReset').addEventListener('click', () => { setLocal(Object.fromEntries([...FILTERS, 'q', 'sel'].map(k => [k, '']))); explorer(el); });
  if (S.p.sel) showDetail(S.p.sel);
}

function showDetail(id, host) {
  const f = Q.byId.get(id);
  const el = host || document.getElementById('dqDetail');
  if (!f || !el) return;
  if (!host) setLocal({ sel: id });
  const r = Q.rules[f.r];
  const acts = store.get();
  const a = acts[id] || { status: 'open', prio: 'medium', note: '' };
  const links = [];
  if (f.e === 'halt' || f.e === 'halt_pair') links.push(`<a class="btn sm" href="${href('haltestellen', { sel: f.v?.key || f.k.split('|')[0] })}">${icon('pin', 'sm')}${t('dqx.toHalt')}</a>`);
  if (f.g) links.push(`<a class="btn sm" href="${href('gemeinden', { sel: f.g })}">${icon('building', 'sm')}${esc(gemName(f.g))}</a>`);
  el.innerHTML = `<div class="dq-d">
    <div class="dq-d-h">${sevBadge(r.severity)} ${kindBadge(r.kind)} <span class="mono muted">${r.id}</span></div>
    <h3>${esc(rt(r, 'title'))}</h3>
    <p class="dq-d-obj"><b>${esc(objLabel(f))}</b>${f.kr ? ` · ${esc(kreisShort(f.kr))}` : ''}${f.g ? ` · ${esc(gemName(f.g))}` : ''}${f.ag ? ` · ${esc(f.ag)}` : ''}</p>
    <p>${esc(detail(f))}</p>
    <dl class="dq-dl">
      <dt>${t('dqx.f.explain')}</dt><dd>${esc(rt(r, 'description'))}</dd>
      <dt>${t('dqx.f.action')}</dt><dd>${esc(rt(r, 'action'))}</dd>
      <dt>${t('dqx.f.limits')}</dt><dd>${esc(rt(r, 'limits'))}</dd>
      <dt>${t('dqx.f.source')}</dt><dd>${esc(r.source)}${r.reference ? ` · ${esc(r.reference)}` : ''}</dd>
      <dt>${t('dqx.f.id')}</dt><dd class="mono">${esc(f.id)} · ${esc(f.k)}</dd>
    </dl>
    ${links.length ? `<div class="dq-links">${links.join('')}</div>` : ''}
    <div class="dq-act"><div class="sim-sec-h"><span>${t('dqx.act.t')}</span>${tip(t('dqx.act.local'))}</div>
      <div class="sim-row2"><label>${t('dqx.act.status')}<select class="select" data-a="status">${ACT_ST.map(s => `<option value="${s}" ${a.status === s ? 'selected' : ''}>${t(`dqx.act.${s}`)}</option>`).join('')}</select></label>
      <label>${t('dqx.act.prio')}<select class="select" data-a="prio">${PRIO.map(s => `<option value="${s}" ${a.prio === s ? 'selected' : ''}>${t(`dqx.prio.${s}`)}</option>`).join('')}</select></label></div>
      <label>${t('dqx.act.note')}<textarea class="input" rows="3" data-a="note" maxlength="2000">${esc(a.note || '')}</textarea></label>
      <div class="dq-act-b"><button type="button" class="btn sm primary" data-save>${t('dqx.act.save')}</button>${acts[id] ? `<button type="button" class="btn sm ghost" data-del>${t('dqx.act.remove')}</button>` : ''}<span class="note">${t('dqx.act.localShort')}</span></div>
    </div></div>`;
  el.querySelector('[data-save]').addEventListener('click', () => {
    const v = store.get();
    v[id] = { status: el.querySelector('[data-a="status"]').value, prio: el.querySelector('[data-a="prio"]').value,
      note: el.querySelector('[data-a="note"]').value.slice(0, 2000), rule: f.r, object: objLabel(f), updated: new Date().toISOString() };
    if (!store.set(v)) return;
    showDetail(id, host);
    const msg = el.querySelector('.dq-act-b .note'); if (msg) msg.textContent = t('dqx.act.saved');
  });
  el.querySelector('[data-del]')?.addEventListener('click', () => { const v = store.get(); delete v[id]; store.set(v); showDetail(id, host); });
}

// ------------------------------------------------------------------ map
async function mapTab(el) {
  const geoF = Q.dq.findings.filter(f => f.la != null);
  const non = Q.dq.findings.length - geoF.length;
  const sel = new Set((S.p.mk || 'error,anomaly,review').split(',').filter(Boolean));
  el.innerHTML = `<div class="dq-filters">${KINDS.map(k => `<label class="check"><input type="checkbox" data-mk="${k}" ${sel.has(k) ? 'checked' : ''}><i class="sw" style="background:${KINDC[k]}"></i>${t(`dqx.kind.${k}`)} (${fmt(geoF.filter(f => Q.rules[f.r].kind === k).length)})</label>`).join('')}
      <span class="note">${t('dqx.map.non', { n: fmt(non) })}</span></div>
    <div class="grid"><div class="c8 x-c8"><div class="map h640" id="dqMap"><div class="skel"></div></div><div class="map-attr">© OpenStreetMap · ${t('map.attrBkg')}</div></div>
    <div class="c4 x-c4"><div id="dqMapDetail" class="dq-detail">${callout(t('dqx.map.pick'), 'neutral', 'info')}</div></div></div>`;
  let draw = () => {};
  el.querySelectorAll('[data-mk]').forEach(cb => cb.addEventListener('change', () => {
    const v = [...el.querySelectorAll('[data-mk]:checked')].map(x => x.dataset.mk);
    setLocal({ mk: v.join(',') || 'none' }); draw(v);
  }));
  const navAt = navId();   // outdated after a newer navigation
  const host = document.getElementById('dqMap');
  const [Plotly, geo] = await Promise.all([loadPlotly(), loadGeo()]);
  if (!isCurrent(navAt)) return;
  if (!host?.isConnected) return;
  host.querySelector('.skel')?.remove();
  let bound = false;
  draw = (kinds) => {
    const traces = KINDS.filter(k => kinds.includes(k)).map(k => {
      const fs = geoF.filter(f => Q.rules[f.r].kind === k);
      return { type: 'scattermapbox', mode: 'markers', name: t(`dqx.kind.${k}`), lat: fs.map(f => f.la), lon: fs.map(f => f.lo),
        marker: { size: 8, color: KINDC[k], opacity: 0.85 }, customdata: fs.map(f => f.id),
        text: fs.map(f => `<b>${esc(rt(Q.rules[f.r], 'title'))}</b><br>${esc(objLabel(f))}<br>${esc(detail(f)).slice(0, 140)}`), hovertemplate: '%{text}<extra></extra>' };
    });
    const layers = [{ sourcetype: 'raster', source: OSM, below: 'traces', opacity: 0.4 }];
    if (geo) layers.push({ sourcetype: 'geojson', source: geo, type: 'line', color: '#94A3B8', line: { width: 0.7 }, below: 'traces' });
    const lay = baseLayout({ margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, uirevision: 'dq',
      mapbox: { style: 'white-bg', layers, center: { lat: 48.72, lon: 11.35 }, zoom: 8.3 } });
    // blocked map tiles may reject the promise; markers and clicks still work
    Plotly.react(host, traces, lay, { ...CONFIG, scrollZoom: true }).catch(() => {}).finally(() => {
      if (bound || !host.on) return;
      bound = true;
      host.on('plotly_click', ev => { const id = ev.points?.[0]?.customdata; if (id) showDetail(id, document.getElementById('dqMapDetail')); });
    });
  };
  draw([...sel]);
}

// ------------------------------------------------------------------ catalogue
function catalogTab(el) {
  el.innerHTML = `<p class="note">${t('dqx.cat.intro', { v: Q.dq.meta.catalog_version, n: Q.dq.catalog.length })}</p>
    <div class="grid"><div class="c7 x-c7"><div id="dqCat"></div></div><div class="c5 x-c5"><div id="dqRule" class="dq-detail">${callout(t('dqx.cat.pick'), 'neutral', 'info')}</div></div></div>`;
  const rows = Q.dq.catalog.map(r => ({ ...r, ...Q.res[r.id], title: rt(r, 'title') }));
  new DataTable(document.getElementById('dqCat'), [
    { key: 'id', label: 'ID', render: r => `<span class="mono">${r.id}</span>` },
    { key: 'title', label: t('dqx.col.rule') },
    { key: 'category', label: t('dqx.col.cat'), value: r => t(`dqx.cat.${r.category}`) },
    { key: 'kind', label: t('dqx.col.kind'), value: r => t(`dqx.kind.${r.kind}`), render: r => kindBadge(r.kind) },
    { key: 'severity', label: t('dqx.col.sev'), value: r => SEV.indexOf(r.severity), render: r => sevBadge(r.severity), csvValue: r => r.severity },
    { key: 'status', label: t('dqx.col.result'), value: r => STATUS.indexOf(r.status), render: r => stBadge(r.status), csvValue: r => r.status },
    { key: 'findings', label: t('dqx.col.findings'), num: true },
    { key: 'checked', label: t('dqx.col.checked'), num: true, render: r => (r.checked == null ? '–' : fmt(r.checked)) },
  ], { rows, rowKey: 'id', onRow: id => ruleDetail(id), height: 'h640', pageSize: 100, csv: 'ingobility_dq_regelkatalog.csv', search: true, searchKeys: ['id', 'title'] });
}
function ruleDetail(id) {
  const r = Q.rules[id], res = Q.res[id];
  const el = document.getElementById('dqRule');
  el.innerHTML = `<div class="dq-d"><div class="dq-d-h">${sevBadge(r.severity)} ${kindBadge(r.kind)} ${stBadge(res.status)}</div>
    <h3><span class="mono muted">${r.id}</span> ${esc(rt(r, 'title'))}</h3>
    <dl class="dq-dl">
      <dt>${t('dqx.f.cat')}</dt><dd>${t(`dqx.cat.${r.category}`)}</dd>
      <dt>${t('dqx.f.explain')}</dt><dd>${esc(rt(r, 'description'))}</dd>
      <dt>${t('dqx.f.logic')}</dt><dd>${esc(rt(r, 'logic'))}</dd>
      <dt>${t('dqx.f.threshold')}</dt><dd>${esc(rt(r, 'threshold'))}</dd>
      <dt>${t('dqx.f.source')}</dt><dd>${esc(r.source)}${r.reference ? `<br><span class="muted">${esc(r.reference)}</span>` : ''}</dd>
      <dt>${t('dqx.f.action')}</dt><dd>${esc(rt(r, 'action'))}</dd>
      <dt>${t('dqx.f.limits')}</dt><dd>${esc(rt(r, 'limits'))}</dd>
      <dt>${t('dqx.f.result')}</dt><dd>${t('dqx.f.resultX', { f: fmt(res.findings), c: res.checked == null ? '–' : fmt(res.checked), ms: fmt(res.ms), at: date(Q.dq.meta.started) })}${res.truncated ? ` ${t('dqx.truncated', { n: fmt(Q.dq.meta.max_findings_per_rule) })}` : ''}</dd>
      ${res.reason ? `<dt>${t('dqx.f.reason')}</dt><dd>${esc(res.reason[L()])}</dd>` : ''}
    </dl>
    ${res.findings ? `<button type="button" class="btn sm" data-x>${icon('search', 'sm')}${t('dqx.toExplorer')}</button>` : ''}</div>`;
  el.querySelector('[data-x]')?.addEventListener('click', () => openExplorer({ rule: id }));
}

// ------------------------------------------------------------------ development over runs
function trend(el) {
  if (!Q.hist) { el.innerHTML = loadError('dq/history.json'); return; }
  const runs = (Q.hist && Q.hist.runs) || [];
  const versions = [...new Set(runs.map(r => r.data_version))];
  const last = runs[runs.length - 1], prev = runs[runs.length - 2];
  const tot = r => Object.values(r.counts || {}).reduce((a, b) => a + b, 0);
  let cmp = '';
  if (last && prev && last.ids && prev.ids) {
    const a = new Set(prev.ids), b = new Set(last.ids);
    const nw = last.ids.filter(x => !a.has(x)), gone = prev.ids.filter(x => !b.has(x));
    cmp = card({ title: t('dqx.tr.cmp', { a: prev.run_id, b: last.run_id }), sub: prev.data_version === last.data_version ? t('dqx.tr.same') : t('dqx.tr.diff', { a: prev.data_version, b: last.data_version }),
      body: `<div class="minis"><div class="mini"><div class="v">${fmt(nw.length)}</div><div class="l">${t('dqx.tr.new')}</div></div><div class="mini"><div class="v">${fmt(gone.length)}</div><div class="l">${t('dqx.tr.gone')}</div></div>
        <div class="mini"><div class="v">${fmt(last.ids.length - nw.length)}</div><div class="l">${t('dqx.tr.kept')}</div></div></div>
        ${nw.length ? `<p class="note" style="margin-top:8px">${t('dqx.tr.newList')}: ${nw.slice(0, 30).map(id => { const f = Q.byId.get(id); return f ? `${f.r} ${esc(objLabel(f))}` : id; }).join(' · ')}</p>` : ''}` });
  }
  el.innerHTML = `${versions.length < 2 ? `<div class="empty"><b>${t('dqx.tr.emptyT')}</b><p>${t('dqx.tr.empty', { n: fmt(runs.length), v: versions[0] || '–' })}</p></div>` : `<div id="dqTrend" class="chart h300"></div>`}
    ${cmp}
    <h3 class="sim-h3" style="margin-top:14px">${t('dqx.tr.log')}</h3>
    <div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('dqx.tr.run')}</th><th>${t('dqx.tr.date')}</th><th>${t('dqx.tr.version')}</th><th>${t('dqx.tr.catalog')}</th>
      <th class="n">${t('dqx.st.passed')}</th><th class="n">${t('dqx.st.findings')}</th><th class="n">${t('dqx.st.not_executable')}</th><th class="n">${t('dqx.col.findings')}</th></tr></thead><tbody>
      ${runs.slice().reverse().map(r => { const st = Object.values(r.status || {}); return `<tr><td class="mono">${esc(r.run_id)}</td><td>${date(r.finished)}</td><td class="mono">${esc(r.data_version || '–')}</td><td>${esc(r.catalog_version)}</td>
        <td class="n">${st.filter(s => s === 'passed').length}</td><td class="n">${st.filter(s => s === 'findings').length}</td><td class="n">${st.filter(s => s === 'not_executable').length}</td><td class="n">${fmt(tot(r))}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  if (versions.length >= 2) {
    const per = versions.map(v => runs.filter(r => r.data_version === v).pop());
    plot(document.getElementById('dqTrend'), CATS.filter(c => !['realtime', 'change', 'access'].includes(c)).map(c => ({ type: 'bar', name: t(`dqx.cat.${c}`), x: per.map(r => r.data_version),
      y: per.map(r => Object.entries(r.counts).filter(([id]) => Q.rules[id]?.category === c).reduce((a, [, n]) => a + n, 0)) })),
    { barmode: 'stack', margin: { l: 50, r: 10, t: 24, b: 40 }, yaxis: ax({ title: t('dqx.col.findings') }) });
  }
}

// ------------------------------------------------------------------ local action management
function actions(el) {
  const acts = store.get();
  const ids = Object.keys(acts);
  const rows = ids.map(id => ({ id, ...acts[id], present: Q.byId.has(id) }));
  el.innerHTML = `${callout(t('dqx.act.disclaimer'), 'warn', 'alert')}
    <div class="sim-cmp-tools" style="margin-top:10px"><button type="button" class="btn sm" id="dqExp" ${ids.length ? '' : 'disabled'}>${icon('download', 'sm')}${t('dqx.act.export')}</button>
      <label class="btn sm">${icon('external', 'sm')}${t('dqx.act.import')}<input type="file" accept="application/json,.json" id="dqImp" hidden></label><span class="note" id="dqActMsg"></span></div>
    ${ids.length ? '<div id="dqActs"></div>' : `<div class="empty"><b>${t('dqx.act.emptyT')}</b><p>${t('dqx.act.empty')}</p></div>`}
    <div id="dqActDetail" class="dq-detail" style="margin-top:12px"></div>`;
  if (ids.length) {
    new DataTable(document.getElementById('dqActs'), [
      { key: 'prio', label: t('dqx.act.prio'), value: r => PRIO.indexOf(r.prio), render: r => t(`dqx.prio.${r.prio}`), csvValue: r => r.prio },
      { key: 'status', label: t('dqx.act.status'), value: r => ACT_ST.indexOf(r.status), render: r => `<span class="badge neutral">${t(`dqx.act.${r.status}`)}</span>`, csvValue: r => r.status },
      { key: 'rule', label: t('dqx.col.rule'), render: r => `<span class="mono muted">${esc(r.rule || '')}</span>` },
      { key: 'object', label: t('dqx.col.object') },
      { key: 'note', label: t('dqx.act.note'), cls: 'muted' },
      { key: 'present', label: t('dqx.act.present'), value: r => (r.present ? 1 : 0), render: r => (r.present ? badge('warn', t('dqx.act.still')) : badge('ok', t('dqx.act.goneNow'))), csvValue: r => r.present },
      { key: 'updated', label: t('dqx.act.updated'), render: r => date(r.updated) },
    ], { rows, rowKey: 'id', onRow: id => Q.byId.has(id) && showDetail(id, document.getElementById('dqActDetail')), height: 'h360', csv: 'ingobility_dq_massnahmen.csv', sort: { key: 'prio', dir: 1 } });
  }
  el.querySelector('#dqExp')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ format: 'ingobility-dq-actions', version: 1, exported: new Date().toISOString(), data_version: Q.dq.meta.data_version, actions: store.get() }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ingobility_dq_massnahmen.json'; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  });
  el.querySelector('#dqImp').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const msg = el.querySelector('#dqActMsg');
    try {
      const d = JSON.parse(await f.text());
      if (d.format !== 'ingobility-dq-actions' || typeof d.actions !== 'object') throw new Error('format');
      const cur = store.get();
      let n = 0, bad = 0;
      for (const [id, a] of Object.entries(d.actions)) {
        if (/^[0-9a-f]{12}$/.test(id) && ACT_ST.includes(a.status) && PRIO.includes(a.prio)) {
          cur[id] = { status: a.status, prio: a.prio, note: String(a.note || '').slice(0, 2000), rule: String(a.rule || '').slice(0, 20), object: String(a.object || '').slice(0, 200), updated: String(a.updated || '') };
          n++;
        } else bad++;
      }
      store.set(cur); actions(el);
      el.querySelector('#dqActMsg').textContent = t('dqx.act.imported', { n: fmt(n), x: fmt(bad) });
    } catch (err) { msg.textContent = t('dqx.act.importErr'); }
  });
}
