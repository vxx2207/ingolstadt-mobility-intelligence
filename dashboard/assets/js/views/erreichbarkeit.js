import { failedPackage, loadError } from '../core/ui.js';
// Accessibility Intelligence I (2.7): walking access to stops over the modelled OSM foot network
// (GitHub-Actions batch -> dashboard/acc/acc.json). Four strictly separated states per cell:
// routed, unreachable, not computable, edge critical. Unresolved residents stay in the base:
// lower bound = confirmed / all, upper bound = (confirmed + unresolved) / all. Modelled network
// paths, not walking times confirmed on site. OSM data (c) OpenStreetMap contributors, ODbL 1.0.
import { esc } from '../core/dom.js';
import { t, fmt, pct, date, lang } from '../core/i18n.js';
import { S, href, setLocal, navId, isCurrent } from '../core/state.js';
import { loadAcc, loadDq, loadGeo, kreisShort, D } from '../core/data.js';
import { card, pageHeader, badge, callout, kpi, dtype, empty, chart, seg, bindSeg } from '../core/ui.js';
import { answer } from './common.js';
import { icon } from '../core/icons.js';
import { DataTable } from '../core/table.js';
import { loadPlotly, baseLayout, CONFIG, plot, ax } from '../core/plot.js';

const TABS = ['overview', 'map', 'areas', 'speeds', 'problems', 'status', 'method', 'quality'];
const STATUS = ['routed', 'unreachable', 'not_computable', 'edge_critical'];
const STC = { routed: '#0F6275', unreachable: '#9A3412', not_computable: '#94A3B8', edge_critical: '#CBD5E1' };
// lower-bound share confirmed within 10 min (own classes); grey when more than half is unresolved
const QC = [[0, 50, '#9A3412'], [50, 70, '#E8913A'], [70, 80, '#F8D7A6'], [80, 90, '#9CCFDB'], [90, 100.01, '#0F6275']];
const OSM = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
// Which walking filters a tab uses: sel = selected speed and time; ref = fixed reference 10 min at 4.5 km/h;
// all = every speed and time at once; none = independent of speed and time (cell status, method, rules)
export const FILTER_USE = { overview: 'sel', areas: 'sel', map: 'ref', problems: 'ref', speeds: 'all', status: 'none', method: 'none', quality: 'none' };
// straight-line comparison: thresholds of 5/10/15 min at 4.5 km/h, independent of the selected speed
export const AIR_REF = { 5: 375, 10: 750, 15: 1125 };
let A = null;          // { acc, dq, day }

const L = () => (lang() === 'en' ? 'en' : 'de');
const sh = (a, b) => (b ? (100 * a) / b : null);
const gemName = ags => (D?.gemeinden || []).find(g => g.ags === ags)?.gemeinde || ags || '–';
const unpack = tbl => (tbl && tbl.cols ? tbl.rows.map(r => Object.fromEntries(tbl.cols.map((c, i) => [c, r[i]]))) : []);
const mins = m => `${fmt(m)} min`;
const speedLabel = sp => t(`acc.speed.${sp}`);

export async function render(root) {
  const navAt = navId();   // outdated after a newer navigation
  const [acc, dq] = await Promise.all([loadAcc(), loadDq()]);
  if (!isCurrent(navAt)) return;
  if (!acc) { root.innerHTML = failedPackage('acc/acc.json', 'accTab', t('ui.accBuild')); return; }
  A = { acc, dq, day: S.day, sp: ['75', '60', '50'].includes(S.p.sp) ? S.p.sp : '75', m: ['5', '10', '15'].includes(S.p.m) ? +S.p.m : 10 };
  const tab = TABS.includes(S.p.tab) ? S.p.tab : 'overview';
  const full = acc?.meta?.scope === 'vgi';
  const dl = acc ? `<a class="btn sm" href="acc/acc.json" download>${icon('download', 'sm')}JSON</a>
    <a class="btn sm" href="acc/acc_gebiete.csv" download>${icon('download', 'sm')}${t('acc.csv.areas')}</a>
    <a class="btn sm" href="acc/acc_gruende.csv" download>${icon('download', 'sm')}${t('acc.csv.reasons')}</a>` : '';
  root.innerHTML = `
    ${pageHeader({ title: t('nav.erreichbarkeit'), sub: t('acc.sub'), right: dl })}
    ${acc ? `<div class="rt-bar">
      <span class="grp">${badge(full ? 'info' : 'warn', full ? t('acc.scope.full') : t('acc.scope.sample'))}${dtype('mod')}
        ${badge('neutral', t('acc.osm', { d: acc.meta.osm_snapshot || '–' }))}</span>
      <span class="grp" id="accFilters"><label class="grp"><span>${t('acc.speed')}</span>${seg('accSp', ['75', '60', '50'].map(s => [s, speedLabel(s)]), A.sp, t('acc.speed'))}</label>
      <label class="grp"><span>${t('acc.minutes')}</span>${seg('accM', [5, 10, 15].map(m => [m, mins(m)]), A.m, t('acc.minutes'))}</label></span>
      <span class="grp" id="accFiltHint" hidden>${badge('neutral', '')}</span>
    </div>
    <div class="tt-ctx">${callout(t('acc.ctx', { d: date(acc.meta.stichtage?.[A.day] || ''), day: t(`day.${A.day}`) }), 'neutral', 'info')}</div>` : ''}
    <div class="card"><div class="tabs-bar" role="tablist" id="accTabs" aria-label="${esc(t('acc.tabs'))}">${TABS.map(x => `<button type="button" role="tab" data-tab="${x}" aria-selected="${x === tab}">${t(`acc.tab.${x}`)}</button>`).join('')}</div>
    <div id="accTab" class="card-b"></div></div>`;
  document.getElementById('accTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    document.querySelectorAll('#accTabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    setLocal({ tab: b.dataset.tab === 'overview' ? '' : b.dataset.tab });
    show(b.dataset.tab);
  });
  // Both controls affect only the selected panel. Preserve focus and the tab list.
  bindSeg(root, 'accSp', v => { setLocal({ sp: v }); A.sp = v; show(TABS.includes(S.p.tab) ? S.p.tab : 'overview'); });
  bindSeg(root, 'accM', v => { setLocal({ m: v }); A.m = +v; show(TABS.includes(S.p.tab) ? S.p.tab : 'overview'); });
  show(tab);
}

// Hide the speed and time filters where a tab does not use them, and say what the tab uses instead.
function filterState(tab) {
  const use = FILTER_USE[tab] || 'sel', f = document.getElementById('accFilters'), h = document.getElementById('accFiltHint');
  if (!f || !h) return;
  f.hidden = use !== 'sel';
  h.hidden = use === 'sel';
  h.dataset.use = use;
  if (use !== 'sel') h.innerHTML = badge('neutral', t(`acc.filt.${use}`));
}

function show(tab) {
  const el = document.getElementById('accTab');
  if (!el) return;
  filterState(tab);
  if (!A.acc.areas.length) {
    el.innerHTML = empty(t('ui.noRecords'));
    return;
  }
  ({ overview, map: mapTab, areas, speeds, problems, status, method, quality })[tab](el);
}

const areasOf = level => A.acc.areas.filter(r => r.level === level && r.day_type === A.day);
const vgi = () => areasOf('vgi')[0];
const okKey = () => `ok_${A.sp}_${A.m}`;
const unkKey = () => `unk_${A.sp}_${A.m}`;
const bounds = r => (r ? { lo: sh(r[okKey()], r.population), hi: sh(r[okKey()] + r[unkKey()], r.population), unk: sh(r[unkKey()], r.population) } : {});

// ------------------------------------------------------------------ overview
function overview(el) {
  const v = vgi();
  if (!v) { el.innerHTML = empty(t('acc.noDay'), '', 'calendar'); return; }
  const b = bounds(v), d = AIR_REF[A.m];
  const full = A.acc.meta.scope === 'vgi';
  el.innerHTML = `
    ${full ? '' : callout(t('acc.sampleNote'), 'warn', 'alert')}
    ${b.lo == null ? '' : answer(t('ans.acc', { when: t(`ans.when.${A.day}`), lo: pct(b.lo, 1), m: A.m }), { scoped: false })}
    <div class="kpis">
      ${kpi({ ico: 'target', label: t('acc.k.lower', { m: A.m }), value: pct(b.lo, 1), ctx: t('acc.k.lowerX', { n: fmt(v[okKey()]), p: fmt(v.population), s: speedLabel(A.sp) }), info: t('acc.k.lower.tip'), dt: dtype('mod') })}
      ${kpi({ ico: 'target', label: t('acc.k.upper', { m: A.m }), value: pct(b.hi, 1), ctx: t('acc.k.upperX', { u: pct(b.unk, 1) }), info: t('acc.k.upper.tip'), dt: dtype('mod') })}
      ${kpi({ ico: 'route', label: t('acc.k.air', { d: fmt(d) }), value: pct(sh(v[`air_${d}`], v.population), 1),
        ctx: `${t('acc.k.airX', { n: fmt(v[`airnotwalk_${d}`]) })}${A.sp === '75' ? '' : ` · ${t('acc.k.airRef', { m: A.m, s: speedLabel(A.sp) })}`}`, info: t('acc.k.air.tip'), dt: dtype('abg') })}
      ${kpi({ ico: 'xCircle', label: t('acc.k.unreach'), value: fmt(v.pop_unreachable), ctx: t('acc.k.unreachX', { c: fmt(v.cells_unreachable) }), info: t('acc.k.unreach.tip'), dt: dtype('mod') })}
      ${kpi({ ico: 'minusCircle', label: t('acc.k.unknown'), value: fmt(v.pop_not_computable + v.pop_edge_critical), ctx: t('acc.k.unknownX', { nc: fmt(v.pop_not_computable), ec: fmt(v.pop_edge_critical) }), info: t('acc.k.unknown.tip'), dt: dtype('mod') })}
      ${kpi({ ico: 'activity', label: t('acc.k.detour'), value: v.detour_median == null ? '–' : `${fmt(v.detour_median, 2)}×`, ctx: t('acc.k.detourX'), info: t('acc.k.detour.tip'), dt: dtype('abg') })}
    </div>
    <div id="accWhy">${callout(t('ersch.why', { ersch: pct(D.einwohner[`anteil_bedient_pct_${A.day}`], 1), lo: pct(b.lo, 1), m: A.m, u: pct(b.unk, 1), day: t(`day.${A.day}`) }), 'neutral', 'info')}</div>
    ${callout(t('acc.disclaimer'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c7 x-c7">${card({ title: t('acc.status.t'), sub: t('acc.status.s'), info: t('acc.status.tip'), badges: dtype('mod'), body: chart('accStatus', 'h300') })}</div>
      <div class="c5 x-c5">${card({ title: t('acc.states.t'), body: `<div class="tt-classes">${STATUS.map(s => `<div>${badge(s === 'routed' ? 'info' : s === 'unreachable' ? 'crit' : 'neutral', t(`acc.st.${s}`))}<p>${t(`acc.st.${s}.x`)}</p></div>`).join('')}</div>` })}</div>
    </div>`;
  const days = ['werktag', 'samstag', 'sonntag'].filter(dd => A.acc.areas.some(r => r.level === 'vgi' && r.day_type === dd));
  const rows = days.map(dd => A.acc.areas.find(r => r.level === 'vgi' && r.day_type === dd));
  plot(document.getElementById('accStatus'), [
    { type: 'bar', name: t('acc.bar.ok', { m: A.m }), x: days.map(dd => t(`day.${dd}`)), y: rows.map(r => r[okKey()]), marker: { color: '#0F6275' } },
    { type: 'bar', name: t('acc.bar.no', { m: A.m }), x: days.map(dd => t(`day.${dd}`)), y: rows.map(r => r.population - r[okKey()] - r[unkKey()]), marker: { color: '#E8913A' } },
    { type: 'bar', name: t('acc.bar.unk'), x: days.map(dd => t(`day.${dd}`)), y: rows.map(r => r[unkKey()]), marker: { color: '#94A3B8' } },
  ], { barmode: 'stack', yaxis: ax({ title: t('acc.bar.y'), tickformat: ',d' }), legend: { orientation: 'h', y: 1.14 } });
}

// ------------------------------------------------------------------ map (1 km squares)
async function mapTab(el) {
  const sq = unpack((A.acc.squares || {})[A.day]);
  const layer = S.p.layer === 'barrier' ? 'barrier' : 'access';
  el.innerHTML = `${callout(t('acc.map.note'), 'neutral', 'info')}
    <div class="dq-filters" style="margin-top:10px">${seg('accLayer', [['access', t('acc.map.access')], ['barrier', t('acc.map.barrier')]], layer, t('acc.map.layer'))}</div>
    <div class="grid" style="margin-top:10px"><div class="c8 x-c8"><div class="map h640" id="accMap"><div class="skel"></div></div><div class="map-attr">© OpenStreetMap-Mitwirkende (ODbL) · ${t('map.attrBkg')}</div></div>
    <div class="c4 x-c4">${card({ title: t(`acc.map.${layer}`), badges: dtype('mod'), body: `<div class="rt-legend" style="flex-direction:column">
      ${layer === 'access' ? QC.map(([a, b, c]) => `<span><i style="background:${c}"></i>${b > 100 ? `≥ ${a} %` : `${a}–${b} %`}</span>`).join('') + `<span><i style="background:#64748B"></i>${t('acc.map.mostlyUnknown')}</span>`
        : `<span><i style="background:#9A3412"></i>${t('acc.map.barrierLegend')}</span>`}</div>
      <p class="note" style="margin:10px 0 0">${t(`acc.map.${layer}X`, { n: fmt(sq.length) })}</p>` })}</div></div>`;
  bindSeg(el, 'accLayer', v => { setLocal({ layer: v === 'access' ? '' : v }); mapTab(el); });
  if (!sq.length) { document.getElementById('accMap').innerHTML = empty(t('acc.noDay'), '', 'pin'); return; }
  const navAt = navId();   // outdated after a newer navigation
  const host = document.getElementById('accMap');
  const [Plotly, geo] = await Promise.all([loadPlotly(), loadGeo()]);
  if (!isCurrent(navAt)) return;
  if (!host?.isConnected) return;
  host.querySelector('.skel')?.remove();
  let traces;
  if (layer === 'access') {
    const cls = r => (r.unk / r.population > 0.5 ? '#64748B' : (QC.find(([a, b]) => sh(r.ok10, r.population) >= a && sh(r.ok10, r.population) < b) || QC[0])[2]);
    const groups = {};
    sq.forEach(r => { (groups[cls(r)] = groups[cls(r)] || []).push(r); });
    traces = Object.entries(groups).map(([c, xs]) => ({ type: 'scattermapbox', mode: 'markers', lat: xs.map(r => r.lat), lon: xs.map(r => r.lon), showlegend: false,
      marker: { size: xs.map(r => Math.min(13, 4 + Math.sqrt(r.population) / 4)), color: c, opacity: 0.85 },
      text: xs.map(r => `<b>${esc(gemName(r.ags))}</b><br>${t('acc.col.pop')}: ${fmt(r.population)}<br>${t('acc.map.okHover')}: ${pct(sh(r.ok10, r.population), 0)} · ${t('acc.map.unkHover')}: ${pct(sh(r.unk, r.population), 0)}`),
      hovertemplate: '%{text}<extra></extra>' }));
  } else {
    const xs = sq.filter(r => r.barrier > 0);
    traces = [{ type: 'scattermapbox', mode: 'markers', lat: xs.map(r => r.lat), lon: xs.map(r => r.lon), showlegend: false,
      marker: { size: xs.map(r => Math.min(18, 5 + Math.sqrt(r.barrier) / 2)), color: '#9A3412', opacity: 0.8 },
      text: xs.map(r => `<b>${esc(gemName(r.ags))}</b><br>${t('acc.map.barrierHover', { n: fmt(r.barrier) })}<br>${t('acc.col.detour')}: ${r.detour == null ? '–' : fmt(r.detour, 2) + '×'}`),
      hovertemplate: '%{text}<extra></extra>' }];
  }
  const layers = [{ sourcetype: 'raster', source: OSM, below: 'traces', opacity: 0.4 }];
  if (geo) layers.push({ sourcetype: 'geojson', source: geo, type: 'line', color: '#94A3B8', line: { width: 0.7 }, below: 'traces' });
  Plotly.react(host, traces, baseLayout({ margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, uirevision: 'acc',
    mapbox: { style: 'white-bg', layers, center: { lat: 48.72, lon: 11.35 }, zoom: 8.3 } }), { ...CONFIG, scrollZoom: true }).catch(() => {});
}

// ------------------------------------------------------------------ municipalities and districts
function areaRows(level) {
  const d = AIR_REF[A.m];
  return areasOf(level).map(r => ({ ...r, key: `${level}${r.ags || r.district || ''}`,
    label: level === 'vgi' ? t('tt.vgi') : level === 'district' ? kreisShort(r.district) : gemName(r.ags),
    lo: sh(r[okKey()], r.population), hi: sh(r[okKey()] + r[unkKey()], r.population), unk: sh(r[unkKey()], r.population),
    air: sh(r[`air_${d}`], r.population), unr: sh(r.pop_unreachable, r.population) }));
}
// CSV context; use = what the table really uses (see FILTER_USE), never just the current filter state
export function csvWalk(use, sp, m) {
  if (use === 'ref') return { speed: `${t('acc.speed.75')} (${t('acc.csvx.fixedRef')})`, minutes: `10 (${t('acc.csvx.fixedRef')})` };
  if (use === 'none') return { speed: t('acc.csvx.na'), minutes: t('acc.csvx.na') };
  return { speed: t(`acc.speed.${sp}`), minutes: String(m) };
}
function ctxCsv(use = 'sel') {
  const w = csvWalk(use, A.sp, A.m);
  return [
    { label: t('acc.csvx.day'), value: () => `${A.day} (${A.acc.meta.stichtage?.[A.day] || ''})` },
    { label: t('acc.csvx.speed'), value: () => w.speed }, { label: t('acc.csvx.minutes'), value: () => w.minutes },
    { label: t('acc.csvx.scope'), value: () => A.acc.meta.coverage_claim },
    { label: t('acc.csvx.model'), value: () => A.acc.meta.profile }, { label: t('acc.csvx.evidence'), value: () => t('acc.csvx.evidence.v') },
    { label: t('acc.csvx.osm'), value: () => `${A.acc.meta.osm_snapshot} · © OpenStreetMap-Mitwirkende, ODbL 1.0` },
  ];
}
function areas(el) {
  el.innerHTML = `${callout(t('acc.areas.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c12">${card({ title: t('acc.areas.district'), bodyCls: 'flush', badges: dtype('mod'), body: '<div id="accDist"></div>' })}</div>
      <div class="c12">${card({ title: t('acc.areas.gem'), bodyCls: 'flush', badges: dtype('mod'), body: '<div id="accGem"></div>' })}</div>
    </div>`;
  const cols = [
    { key: 'label', label: t('acc.col.area'), render: r => `<b>${esc(r.label)}</b>` },
    { key: 'population', label: t('acc.col.pop'), num: true, render: r => fmt(r.population) },
    { key: 'lo', label: t('acc.col.lo', { m: A.m }), num: true, render: r => pct(r.lo, 1), tip: t('acc.k.lower.tip') },
    { key: 'hi', label: t('acc.col.hi', { m: A.m }), num: true, render: r => pct(r.hi, 1), tip: t('acc.k.upper.tip') },
    { key: 'unk', label: t('acc.col.unk'), num: true, render: r => pct(r.unk, 1) },
    { key: 'air', label: t('acc.col.air', { d: fmt(AIR_REF[A.m]) }), num: true, render: r => pct(r.air, 1), tip: t('acc.k.air.tip') },
    { key: 'unr', label: t('acc.col.unr'), num: true, render: r => pct(r.unr, 1) },
    { key: 'detour_median', label: t('acc.col.detour'), num: true, render: r => (r.detour_median == null ? '–' : `${fmt(r.detour_median, 2)}×`) },
  ];
  const extra = [{ label: 'ags', value: r => r.ags || '' }, { label: 'kreis', value: r => r.district || '' },
    { label: t('acc.csvx.confirmed'), value: r => r[okKey()] }, { label: t('acc.csvx.unknown'), value: r => r[unkKey()] },
    ...STATUS.map(s => ({ label: `${t('acc.csvx.status')} ${s}`, value: r => r[`pop_${s}`] })),
    { label: t('acc.csvx.upper'), value: () => t('acc.csvx.upper.v') },
    { label: t('acc.csvx.air'), value: () => t('acc.csvx.air.v', { d: AIR_REF[A.m], m: A.m }) }, ...ctxCsv('sel')];
  new DataTable(document.getElementById('accDist'), cols, { rows: [...areaRows('vgi'), ...areaRows('district')], rowKey: 'key', search: false, dense: true,
    csv: `ingobility_erreichbarkeit_kreise_${A.day}_${A.sp}_${A.m}.csv`, csvExtra: extra });
  new DataTable(document.getElementById('accGem'), cols, { rows: areaRows('municipality'), rowKey: 'key', sort: { key: 'lo', dir: 1 }, dense: true, height: 'h640',
    searchKeys: ['label'], csv: `ingobility_erreichbarkeit_gemeinden_${A.day}_${A.sp}_${A.m}.csv`, csvExtra: extra });
}

// ------------------------------------------------------------------ walking speeds
function speeds(el) {
  const v = vgi();
  if (!v) { el.innerHTML = empty(t('acc.noDay'), '', 'calendar'); return; }
  el.innerHTML = `${callout(t('acc.speeds.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px"><div class="c12">${card({ title: t('acc.speeds.t'), sub: t('acc.speeds.s'), badges: dtype('mod'), body: chart('accSpeeds', 'h340') })}</div></div>`;
  // bars: lower bound; whisker up to the upper bound (unresolved residents), one per bar
  const tr = ['75', '60', '50'].map((sp, i) => {
    const lo = [5, 10, 15].map(m => sh(v[`ok_${sp}_${m}`], v.population));
    const hi = [5, 10, 15].map(m => sh(v[`ok_${sp}_${m}`] + v[`unk_${sp}_${m}`], v.population));
    return { type: 'bar', name: speedLabel(sp), x: [5, 10, 15].map(mins), y: lo, marker: { color: ['#0B4F5E', '#0F6275', '#9CCFDB'][i] },
      error_y: { type: 'data', symmetric: false, array: hi.map((h, k) => h - lo[k]), arrayminus: lo.map(() => 0), color: '#475569', thickness: 1.5, width: 6 },
      customdata: hi, hovertemplate: `${speedLabel(sp)} · %{x}<br>${t('acc.lower')}: %{y:.1f} %<br>${t('acc.upper')}: %{customdata:.1f} %<extra></extra>` };
  });
  plot(document.getElementById('accSpeeds'), tr, { barmode: 'group', yaxis: ax({ title: t('acc.speeds.y'), range: [0, 100], ticksuffix: ' %' }), legend: { orientation: 'h', y: 1.18 } });
}

// ------------------------------------------------------------------ worst areas and barriers
function problems(el) {
  const w = (A.acc.worst || {})[A.day] || [], h = (A.acc.hotspots || {})[A.day] || [];
  el.innerHTML = `${callout(t('acc.problems.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c6 x-c6">${card({ title: t('acc.worst.t'), sub: t('acc.worst.s'), bodyCls: 'flush', badges: dtype('mod'), body: '<div id="accWorst"></div>' })}</div>
      <div class="c6 x-c6">${card({ title: t('acc.hot.t'), sub: t('acc.hot.s'), bodyCls: 'flush', badges: dtype('abg'), body: '<div id="accHot"></div>' })}</div>
    </div>`;
  new DataTable(document.getElementById('accWorst'), [
    { key: 'gem', label: t('acc.col.area'), value: r => gemName(r[0]), render: r => esc(gemName(r[0])) },
    { key: 'pop', label: t('acc.col.pop'), num: true, value: r => r[3], render: r => fmt(r[3]) },
    { key: 'no', label: t('acc.col.no10'), num: true, value: r => r[4], render: r => fmt(r[4]) },
    { key: 'unk', label: t('acc.col.unkN'), num: true, value: r => r[5], render: r => fmt(r[5]) },
    { key: 'walk', label: t('acc.col.walk'), num: true, value: r => r[6], render: r => (r[6] == null ? '–' : `${fmt(r[6])} m`) },
  ], { rows: w.map((r, i) => Object.assign([...r], { k: i })), rowKey: 'k', sort: { key: 'no', dir: -1 }, dense: true, height: 'h640', search: false,
    csv: `ingobility_erreichbarkeit_problemgebiete_${A.day}.csv`, csvExtra: [{ label: 'lat', value: r => r[1] }, { label: 'lon', value: r => r[2] }, ...ctxCsv('ref')] });
  new DataTable(document.getElementById('accHot'), [
    { key: 'gem', label: t('acc.col.area'), value: r => gemName(r[0]), render: r => esc(gemName(r[0])) },
    { key: 'pop', label: t('acc.col.pop'), num: true, value: r => r[3], render: r => fmt(r[3]) },
    { key: 'bar', label: t('acc.col.barrier'), num: true, value: r => r[4], render: r => fmt(r[4]) },
    { key: 'det', label: t('acc.col.detour'), num: true, value: r => r[5], render: r => (r[5] == null ? '–' : `${fmt(r[5], 2)}×`) },
  ], { rows: h.map((r, i) => Object.assign([...r], { k: i })), rowKey: 'k', sort: { key: 'bar', dir: -1 }, dense: true, height: 'h640', search: false,
    csv: `ingobility_erreichbarkeit_barrieren_${A.day}.csv`, csvExtra: [{ label: 'lat', value: r => r[1] }, { label: 'lon', value: r => r[2] }, ...ctxCsv('ref')] });
}

// ------------------------------------------------------------------ status and reasons
function status(el) {
  const rs = A.acc.reasons.filter(r => r.day_type === A.day);
  el.innerHTML = `${callout(t('acc.reasons.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px"><div class="c12">${card({ title: t('acc.reasons.t'), bodyCls: 'flush', badges: dtype('mod'), body: '<div id="accReasons"></div>' })}</div></div>`;
  new DataTable(document.getElementById('accReasons'), [
    { key: 'status', label: t('acc.col.status'), value: r => t(`acc.st.${r.status}`), render: r => badge(r.status === 'routed' ? 'info' : r.status === 'unreachable' ? 'crit' : 'neutral', t(`acc.st.${r.status}`)) },
    { key: 'reason', label: t('acc.col.reason'), value: r => t(`acc.reason.${r.reason}`), render: r => `${esc(t(`acc.reason.${r.reason}`))} <span class="mono muted">${esc(r.reason)}</span>` },
    { key: 'cells', label: t('acc.col.cells'), num: true, render: r => fmt(r.cells) },
    { key: 'population', label: t('acc.col.pop'), num: true, render: r => fmt(r.population) },
  ], { rows: rs, rowKey: 'reason', sort: { key: 'population', dir: -1 }, dense: true, search: false, csv: `ingobility_erreichbarkeit_gruende_${A.day}.csv`, csvExtra: ctxCsv('none') });
}

// ------------------------------------------------------------------ method, licence, run
function method(el) {
  const m = A.acc.meta, a = m.assumptions || {}, res = m.resources || {};
  el.innerHTML = `<div class="grid">
    <div class="c7 x-c7 stack">${card({ title: t('acc.method.t'), body: `<ul class="road-list">${Object.entries(a).map(([k, v]) => `<li><b>${t(`acc.ass.${k}`)}:</b> ${esc(typeof v === 'object' ? Object.values(v).join(' · ') : v)}</li>`).join('')}</ul>` })}
      ${card({ title: t('acc.licence.t'), body: `<ul class="road-list">${(m.attribution || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="note">${t('acc.licence.x')}</p><p><a href="acc/ATTRIBUTION.txt">ATTRIBUTION.txt</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">openstreetmap.org/copyright</a></p>` })}</div>
    <div class="c5 x-c5">${card({ title: t('acc.run.t'), bodyCls: 'flush', body: `<table class="tbl dense"><tbody>
      ${[[t('acc.run.scope'), m.coverage_claim], [t('acc.run.cells'), fmt(m.cells)], [t('acc.run.pop'), fmt(m.population)], [t('acc.run.tiles'), fmt(m.tiles)],
        [t('acc.run.osm'), m.osm_snapshot], [t('acc.run.delfi'), m.delfi_version], [t('acc.run.census'), m.census_date],
        [t('acc.run.wall'), res.wall_s != null ? `${fmt(res.wall_s / 60, 1)} min` : '–'], [t('acc.run.rss'), res.max_rss_mib != null ? `${fmt(res.max_rss_mib)} MiB` : '–'],
        [t('acc.run.runner'), `${res.runner || ''} ${res.runner_arch || ''}`], [t('acc.run.id'), m.run?.id || '–']]
        .map(([k, v]) => `<tr><td>${k}</td><td class="n">${esc(String(v ?? '–'))}</td></tr>`).join('')}</tbody></table>` })}</div></div>`;
}

// ------------------------------------------------------------------ quality rules (DQ-A01..A04)
function quality(el) {
  const dq = A.dq;
  if (!dq) { el.innerHTML = loadError('dq/dq.json'); return; }
  const rules = dq.catalog.filter(r => r.category === 'access'), res = Object.fromEntries(dq.results.map(r => [r.id, r]));
  const st = s => badge({ passed: 'ok', findings: 'warn', not_executable: 'neutral', error: 'crit' }[s] || 'neutral', t(`dqx.st.${s}`));
  el.innerHTML = `${callout(t('acc.q.note', { run: date(dq.meta.started) }), 'neutral', 'info')}
    <div class="tbl-scroll auto" style="margin-top:12px"><table class="tbl dense"><thead><tr><th>${t('dqx.col.rule')}</th><th>${t('rt.q.status')}</th><th class="n">${t('dqx.col.checked')}</th><th class="n">${t('dqx.col.findings')}</th><th>${t('rt.q.logic')}</th><th></th></tr></thead><tbody>
    ${rules.map(r => { const x = res[r.id] || {}; return `<tr><td><span class="mono muted">${r.id}</span> <b>${esc(r[L()].title)}</b><div class="note">${esc(r[L()].threshold)}</div></td><td>${st(x.status)}${x.reason ? `<div class="note">${esc(x.reason[L()])}</div>` : ''}</td>
      <td class="n">${x.checked == null ? '–' : fmt(x.checked)}</td><td class="n"><b>${fmt(x.findings || 0)}</b></td><td class="note">${esc(r[L()].logic)}</td>
      <td>${x.findings ? `<a class="btn sm" href="${href('datenqualitaet', { tab: 'explorer', rule: r.id })}">${t('rt.q.open')}</a>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
