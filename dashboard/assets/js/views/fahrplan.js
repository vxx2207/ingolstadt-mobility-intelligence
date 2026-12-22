import { failedPackage, loadError } from '../core/ui.js';
// Timetable Change Intelligence (2.6): comparison of archived DELFI timetable editions and
// service days (`ingomob tt-export` -> dashboard/tt/tt.json). Calculation from the Codex pilot.
// Strict separation: a planned change within one delivery (aligned weekdays), a change of the data
// delivery (same service day, two editions), a possible delivery gap (review) and an uncertain
// identity. Operated service is never derivable from schedules: "not evidenced".
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, pp, date, lang } from '../core/i18n.js';
import { S, href, setLocal, navId, isCurrent } from '../core/state.js';
import { loadTt, loadDq, loadGeo, kreisShort } from '../core/data.js';
import { card, pageHeader, badge, callout, kpi, dtype, empty, chart, select } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { loadPlotly, baseLayout, CONFIG, plot, ax } from '../core/plot.js';

const TABS = ['overview', 'lines', 'stops', 'headways', 'areas', 'deliveries', 'quality'];
const CLASSES = ['planned', 'delivery', 'review', 'identity'];
const CLS_BADGE = { planned: 'info', delivery: 'neutral', review: 'warn', identity: 'warn' };
// map colours: no green (not an improvement scale); review/identity grey
const MAPC = { more: '#0F6275', entered: '#0B4F5E', fewer: '#E8913A', left: '#9A3412', review: '#94A3B8' };
const OSM = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
let T = null;          // { tt, dq, run, dt, rep }

const L = () => (lang() === 'en' ? 'en' : 'de');
const hhmm = s => (s == null ? '–' : `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`);
const mins = s => (s == null ? '–' : `${fmt(s / 60, s % 60 ? 1 : 0)} min`);
const delta = (a, b, d = 0) => (a == null || b == null ? '–' : `${b - a > 0 ? '+' : b - a < 0 ? '−' : '±'}${fmt(Math.abs(b - a), d)}`);
const clsBadge = c => badge(CLS_BADGE[c] || 'neutral', t(`tt.cls.${c}`));
const unpack = tbl => (tbl && tbl.cols ? tbl.rows.map(r => Object.fromEntries(tbl.cols.map((c, i) => [c, r[i]]))) : []);
const edLabel = e => (e && e.feed_version ? date(String(e.feed_version).slice(0, 10)) : '–');
const qBadge = q => (q === 'comparable_within_feed' ? badge('ok', t('tt.q.ok')) : badge('warn', t('tt.q.review')));
// CSV-only context columns: outside the app a number must never read as a confirmed service change
function ctxCols({ pair = true, rowClass = false } = {}) {
  const r = T.rep || {}, run = T.run;
  const dayQ = r.quality ? t(r.quality === 'comparable_within_feed' ? 'tt.q.ok' : 'tt.q.review') : '';
  const cols = [
    { label: t('tt.csvx.run'), value: () => t(`tt.run.${run.id}`) },
    { label: t('tt.csvx.kind'), value: () => t(`tt.kind.${run.kind}`) },
    { label: t('tt.csvx.analysis'), value: () => run.analysis_type },
  ];
  if (pair) cols.push({ label: t('tt.csvx.pair'), value: () => `${r.old_date || ''} -> ${r.new_date || ''}` },
    { label: t('tt.csvx.dayq'), value: () => `${dayQ} (${r.quality || ''})` },
    { label: t('tt.csvx.flags'), value: () => [...(r.flags || []), ...(r.agency_flags || []).map(a => a.agency)].join(', ') });
  if (rowClass) cols.push({ label: t('tt.csvx.class'), value: x => (x.class ? `${t(`tt.cls.${x.class}`)} (${x.class})` : '') });
  cols.push({ label: t('tt.csvx.evidence'), value: () => t('tt.csvx.evidence.v') });
  return cols;
}

export async function render(root) {
  const navAt = navId();   // outdated after a newer navigation
  const [tt, dq] = await Promise.all([loadTt(), loadDq()]);
  if (!isCurrent(navAt)) return;
  if (!tt) { root.innerHTML = failedPackage('tt/tt.json', 'ttTab', '<code>python -m ingomob.cli tt-export</code>'); return; }
  const runs = tt?.runs || [];
  const run = runs.find(r => r.id === S.p.run) || runs[0] || null;
  const dt = S.day;
  T = { tt, dq, run, dt, rep: run ? run.by_dt[dt] || null : null };
  const tab = TABS.includes(S.p.tab) ? S.p.tab : 'overview';
  const dl = run ? `<a class="btn sm" href="tt/tt.json" download>${icon('download', 'sm')}JSON</a>
    ${['routes', 'coverage', 'window_changes', 'days'].map(n => `<a class="btn sm" href="tt/${run.id}_${n}.csv" download>${icon('download', 'sm')}${t(`tt.csv.${n}`)}</a>`).join('')}` : '';
  root.innerHTML = `
    ${pageHeader({ title: t('nav.fahrplanaenderungen'), sub: t('tt.sub'), right: dl })}
    ${run ? `<div class="rt-bar">
      <label class="grp"><span>${t('tt.run')}</span>${select('ttRun', runs.map(r => [r.id, t(`tt.run.${r.id}`)]), run.id, { label: t('tt.run') })}</label>
      <span class="grp">${badge(run.kind === 'delivery_revision' ? 'neutral' : 'info', t(`tt.kind.${run.kind}`))}${dtype('soll')}</span>
    </div>
    <div class="tt-ctx">${callout(context(run), run.kind === 'delivery_revision' ? 'neutral' : 'info', 'info')}</div>` : ''}
    <div class="card"><div class="tabs-bar" role="tablist" id="ttTabs" aria-label="${esc(t('tt.tabs'))}">${TABS.map(x => `<button type="button" role="tab" data-tab="${x}" aria-selected="${x === tab}">${t(`tt.tab.${x}`)}</button>`).join('')}</div>
    <div id="ttTab" class="card-b"></div></div>`;
  document.getElementById('ttTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    document.querySelectorAll('#ttTabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    setLocal({ tab: b.dataset.tab === 'overview' ? '' : b.dataset.tab });
    show(b.dataset.tab);
  });
  document.getElementById('ttRun')?.addEventListener('change', e => { setLocal({ run: e.target.value }); render(root); });
  show(tab);
}

function context(run) {
  const r = T.rep;
  const pair = r ? { o: date(r.old_date), n: date(r.new_date) } : { o: '–', n: '–' };
  return run.kind === 'delivery_revision'
    ? t('tt.ctx.revision', { old: edLabel(run.old), neu: edLabel(run.new), ...pair })
    : t('tt.ctx.planned', { ed: edLabel(run.new), ...pair, change: date(T.tt.meta.change_date) });
}

function show(tab) {
  const el = document.getElementById('ttTab');
  if (!el) return;
  if (!T.tt || !T.run) {
    el.innerHTML = empty(t('ui.noRecords'));
    return;
  }
  if (!T.rep && tab !== 'deliveries' && tab !== 'quality') { el.innerHTML = empty(t('tt.noDay'), '', 'calendar'); return; }
  ({ overview, lines, stops: stopsTab, headways, areas, deliveries, quality })[tab](el);
}

// ------------------------------------------------------------------ overview
function counts(rows, key = 'class') {
  const c = Object.fromEntries(CLASSES.map(k => [k, 0]));
  rows.forEach(r => { c[r[key]] = (c[r[key]] || 0) + 1; });
  return c;
}
function covRow(min, level = 'vgi', ags = null, district = null) {
  return unpack(T.rep.coverage).find(r => r.level === level && r.min === min && (level !== 'municipality' || r.ags === ags) && (level !== 'district' || r.district === district));
}
function overview(el) {
  const run = T.run, r = T.rep, kind = run.kind;
  const day = run.days.find(d => d.old_date === r.old_date && d.new_date === r.new_date) || {};
  const ls = unpack(r.lines), lc = counts(ls);
  const wins = run.windows.filter(w => w.type === 'route'), wc = counts(wins);
  const c1 = covRow(1), c12 = covRow(T.tt.meta.depth);
  const reviewed = r.quality !== 'comparable_within_feed';
  const vq = reviewed ? `<span class="kpi-dt">${badge('warn', t('tt.q.review'))}</span>` : '';
  const sum = c => `${fmt(c.planned + c.delivery)} · ${t('tt.k.held', { r: fmt(c.review), i: fmt(c.identity) })}`;
  el.innerHTML = `
    <div class="kpis">
      ${kpi({ ico: 'route', tone: reviewed ? 'warn' : '', label: t('tt.k.trips'), value: `${fmt(day.old_scheduled_trips)} → ${fmt(day.new_scheduled_trips)}`, ctx: `${delta(day.old_scheduled_trips, day.new_scheduled_trips)} · ${date(r.old_date)} → ${date(r.new_date)}`, info: t('tt.k.trips.tip'), dt: dtype('soll'), note: vq })}
      ${kpi({ ico: 'clock', tone: reviewed ? 'warn' : '', label: t('tt.k.dep'), value: `${fmt(day.old_departures)} → ${fmt(day.new_departures)}`, ctx: `${delta(day.old_departures, day.new_departures)} · ${t(`tt.pickup.${run.pickup_policy}`)}`, info: t('tt.k.dep.tip'), dt: dtype('soll') })}
      ${kpi({ ico: 'diff', label: t(`tt.k.lines.${kind}`), value: fmt(lc.planned + lc.delivery), ctx: t('tt.k.held', { r: fmt(lc.review), i: fmt(lc.identity) }), info: t('tt.k.lines.tip'), dt: dtype('abg') })}
      ${kpi({ ico: 'calendar', label: t('tt.k.window'), value: `${fmt(wins.filter(w => w.change === 'only_new_window' && ['planned', 'delivery'].includes(w.class)).length)} / ${fmt(wins.filter(w => w.change === 'only_old_window' && ['planned', 'delivery'].includes(w.class)).length)}`, ctx: t('tt.k.windowX', { s: sum(wc) }), info: t('tt.k.window.tip'), dt: dtype('abg') })}
      ${kpi({ ico: 'target', tone: reviewed ? 'warn' : '', label: t('tt.k.cov1'), value: c1 ? pp(c1.new_pct - c1.old_pct, 2) : '–', ctx: c1 ? t('tt.k.covX', { o: pct(c1.old_pct, 2), n: pct(c1.new_pct, 2), plus: fmt(c1.newly), minus: fmt(c1.no_longer) }) : '', info: t('tt.k.cov1.tip'), dt: dtype('mod'), note: vq })}
      ${kpi({ ico: 'target', tone: reviewed ? 'warn' : '', label: t('tt.k.cov12', { n: T.tt.meta.depth }), value: c12 ? pp(c12.new_pct - c12.old_pct, 2) : '–', ctx: c12 ? t('tt.k.covX', { o: pct(c12.old_pct, 2), n: pct(c12.new_pct, 2), plus: fmt(c12.newly), minus: fmt(c12.no_longer) }) : '', info: t('tt.k.cov12.tip'), dt: dtype('mod'), note: vq })}
    </div>
    ${reviewed ? callout(t('tt.reviewDay', { flags: esc([...r.flags.map(f => t(`tt.flag.${f}`) || f), ...r.agency_flags.map(a => a.agency)].join(', ')) }), 'warn', 'alert') : callout(t('tt.okDay'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c7 x-c7 stack">
        ${card({ title: t('tt.days.t'), sub: t(`tt.days.s.${kind}`), info: t('tt.days.tip'), badges: dtype('soll'), body: chart('ttDays', 'h300') })}
        ${card({ title: t('tt.alldays.t'), bodyCls: 'flush', body: `<div class="tbl-scroll auto h360"><table class="tbl dense"><thead><tr><th>${t('tt.col.old')}</th><th>${t('tt.col.new')}</th><th>${t('tt.col.dt')}</th>
          <th class="n">${t('tt.col.trips')}</th><th class="n">${t('tt.col.dep')}</th><th>${t('tt.col.quality')}</th></tr></thead><tbody>
          ${run.days.map(d => `<tr><td class="nw">${date(d.old_date)}</td><td class="nw">${date(d.new_date)}</td><td>${t(`day.${d.day_type}`)}</td>
            <td class="n">${fmt(d.old_scheduled_trips)} → ${fmt(d.new_scheduled_trips)}</td><td class="n">${fmt(d.old_departures)} → ${fmt(d.new_departures)}</td><td>${qBadge(d.quality)}</td></tr>`).join('')}
          </tbody></table></div>` })}
      </div>
      <div class="c5 x-c5 stack">
        ${card({ title: t('tt.classes.t'), sub: t('tt.classes.s'), body: `<div class="tt-classes">
          ${['planned', 'delivery', 'review', 'identity'].map(c => `<div>${clsBadge(c)}<p>${t(`tt.cls.${c}.x`)}</p></div>`).join('')}
          <div>${badge('neutral', t('tt.cls.operated'))}<p>${t('tt.cls.operated.x')}</p></div></div>` })}
        ${notesCard()}
        ${card({ title: t('tt.ag.t'), sub: t('tt.ag.s', { o: date(r.old_date), n: date(r.new_date) }), bodyCls: 'flush', body: `<div class="tbl-scroll auto h360"><table class="tbl dense"><thead><tr><th>${t('tt.col.agency')}</th><th class="n">${t('tt.col.trips')}</th><th><span class="sr-only">${t('tt.ag.flag')}</span></th></tr></thead><tbody>
          ${r.agencies.slice().sort((a, b) => Math.max(b.old, b.new) - Math.max(a.old, a.new)).map(a => `<tr><td>${esc(a.agency)}</td><td class="n">${fmt(a.old)} → ${fmt(a.new)}</td><td>${a.flag ? badge('warn', t('tt.q.gap')) : ''}</td></tr>`).join('')}
          </tbody></table></div>`, foot: `<span>${t('tt.ag.f')}</span>` })}
      </div>
    </div>`;
  const types = run.by_day_type;
  plot(document.getElementById('ttDays'), [
    { type: 'bar', name: t(`tt.side.old.${kind}`), x: types.map(x => t(`day.${x.day_type}`)), y: types.map(x => x.mean_old_trips), marker: { color: '#9CCFDB' } },
    { type: 'bar', name: t(`tt.side.new.${kind}`), x: types.map(x => t(`day.${x.day_type}`)), y: types.map(x => x.mean_new_trips), marker: { color: '#0B4F5E' },
      customdata: types.map(x => [x.flagged_days, x.compared_days]), hovertemplate: `%{x}: %{y:,.0f}<br>${t('tt.days.flagged')}: %{customdata[0]} / %{customdata[1]}<extra></extra>` },
  ], { barmode: 'group', yaxis: ax({ title: t('tt.days.y'), tickformat: ',d' }), legend: { orientation: 'h', y: 1.14 },
    annotations: types.map(x => ({ x: t(`day.${x.day_type}`), y: Math.max(x.mean_old_trips, x.mean_new_trips), yshift: 14, showarrow: false,
      text: x.flagged_days ? `⚠ ${x.flagged_days}/${x.compared_days}` : '', font: { size: 11, color: '#B45309' } })) });
}

const NOTES = ['l2260', 'dec1', 'rb17', 'mvv', 'pickup', 'scope', 'depth'];
function notesCard() {
  return card({ title: t('tt.notes.t'), sub: t('tt.notes.s'), info: t('tt.notes.tip'), body: `<ul class="road-list">${NOTES.map(n => `<li>${t(`tt.notes.${n}`)}</li>`).join('')}</ul>` });
}

// ------------------------------------------------------------------ lines
function classFilter(id, value) {
  return select(id, CLASSES.map(c => [c, t(`tt.cls.${c}`)]), value || '', { label: t('tt.col.class'), all: t('tt.allClasses') });
}
function lines(el) {
  const rows = unpack(T.rep.lines);
  const c = S.p.cls || '';
  el.innerHTML = `
    ${callout(t('tt.lines.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c12">${card({ title: t('tt.lines.t'), sub: t('tt.lines.s', { o: date(T.rep.old_date), n: date(T.rep.new_date) }), bodyCls: 'flush', badges: dtype('soll'), body: '<div id="ttLines"></div>' })}</div>
      <div class="c12">${card({ title: t('tt.win.t'), sub: t('tt.win.s', { n: T.run.pairs.length }), bodyCls: 'flush', badges: dtype('soll'), body: '<div id="ttWin"></div>' })}</div>
    </div>`;
  const tools = classFilter('ttCls', c);
  const tbl = new DataTable(document.getElementById('ttLines'), [
    { key: 'line', label: t('tt.col.line'), render: r => `<b>${esc(r.line || '–')}</b>${r.old_line && r.new_line && r.old_line !== r.new_line ? ` <span class="muted">(${esc(r.old_line)})</span>` : ''}` },
    { key: 'agency', label: t('tt.col.agency'), cls: 'muted' },
    { key: 'trips', label: t('tt.col.trips'), num: true, value: r => (r.new_trips ?? 0) - (r.old_trips ?? 0), render: r => `${fmt(r.old_trips ?? 0)} → ${fmt(r.new_trips ?? 0)}` },
    { key: 'dep', label: t('tt.col.dep'), num: true, value: r => (r.new_departures ?? 0) - (r.old_departures ?? 0), render: r => `${fmt(r.old_departures ?? 0)} → ${fmt(r.new_departures ?? 0)}` },
    { key: 'first', label: t('tt.col.first'), value: r => r.new_first_sec, render: r => `${hhmm(r.old_first_sec)} → ${hhmm(r.new_first_sec)}`, cls: 'num nw' },
    { key: 'last', label: t('tt.col.last'), value: r => r.new_last_sec, render: r => `${hhmm(r.old_last_sec)} → ${hhmm(r.new_last_sec)}`, cls: 'num nw' },
    { key: 'status', label: t('tt.col.status'), value: r => t(`tt.st.${r.status}`), render: r => esc(t(`tt.st.${r.status}`)) },
    { key: 'class', label: t('tt.col.class'), value: r => t(`tt.cls.${r.class}`), render: r => clsBadge(r.class) },
  ], { rows: rows.filter(r => !c || r.class === c), rowKey: 'key', sort: { key: 'dep', dir: 1 }, height: 'h640', dense: true, tools,
    placeholder: t('tt.lines.search'), searchKeys: ['line', 'agency'], csv: `ingobility_fahrplan_linien_${T.run.id}_${T.dt}.csv`, csvExtra: ctxCols({ rowClass: true }) });
  document.getElementById('ttCls')?.addEventListener('change', e => { setLocal({ cls: e.target.value }); lines(el); });
  void tbl;
  new DataTable(document.getElementById('ttWin'), [
    { key: 'type', label: t('tt.col.type'), value: r => t(`tt.type.${r.type}`), render: r => t(`tt.type.${r.type}`) },
    { key: 'label', label: t('tt.col.name'), value: r => r.new_label || r.old_label, render: r => `<b>${esc(r.new_label || r.old_label || '–')}</b>` },
    { key: 'change', label: t('tt.col.window'), value: r => t(`tt.win.${r.change}`), render: r => esc(t(`tt.win.${r.change}`)) },
    { key: 'days', label: t('tt.col.days'), num: true, value: r => r.old_days + r.new_days, render: r => `${fmt(r.old_days)} → ${fmt(r.new_days)}` },
    { key: 'class', label: t('tt.col.class'), value: r => t(`tt.cls.${r.class}`), render: r => clsBadge(r.class) },
  ], { rows: T.run.windows, rowKey: 'key', sort: { key: 'class', dir: 1 }, height: 'h360', dense: true, csv: `ingobility_fahrplan_fenster_${T.run.id}.csv`,
    csvExtra: [...ctxCols({ pair: false, rowClass: true }), { label: t('tt.csvx.window'), value: () => `${T.run.pairs[0][0]} / ${T.run.pairs[0][1]} (+${T.run.pairs.length - 1})` }] });
}

// ------------------------------------------------------------------ stops and map
function stopRows() {
  return T.rep.stops.map(([i, od, nd, ol, nl, status, cls]) => {
    const p = T.run.places[i] || [];
    return { i, name: p[0], lat: p[1], lon: p[2], ags: p[3], district: p[4], old: od || 0, new: nd || 0, old_lines: ol || 0, new_lines: nl || 0, status, class: cls };
  });
}
function mapColor(r) {
  if (r.class === 'review' || r.class === 'identity') return 'review';
  if (r.old === 0 && r.new > 0) return 'entered';
  if (r.new === 0 && r.old > 0) return 'left';
  return r.new > r.old ? 'more' : 'fewer';
}
async function stopsTab(el) {
  const rows = stopRows();
  el.innerHTML = `${callout(t('tt.map.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px"><div class="c8 x-c8"><div class="map h640" id="ttMap"><div class="skel"></div></div><div class="map-attr">© OpenStreetMap · ${t('map.attrBkg')}</div></div>
    <div class="c4 x-c4 stack">${card({ title: t('tt.map.legend'), badges: dtype('soll'), body: `<div class="rt-legend" style="flex-direction:column">
      ${Object.entries(MAPC).map(([k, c]) => `<span><i style="background:${c}"></i>${t(`tt.map.${k}`)} (${fmt(rows.filter(r => mapColor(r) === k).length)})</span>`).join('')}</div>
      <p class="note" style="margin:10px 0 0">${t('tt.map.legendX', { o: date(T.rep.old_date), n: date(T.rep.new_date) })}</p>` })}
      ${card({ title: t('tt.stops.t'), bodyCls: 'flush', body: '<div id="ttStops"></div>' })}</div></div>`;
  new DataTable(document.getElementById('ttStops'), [
    { key: 'name', label: t('tt.col.stop'), render: r => esc(r.name || '–') },
    { key: 'dep', label: t('tt.col.dep'), num: true, value: r => r.new - r.old, render: r => `${fmt(r.old)} → ${fmt(r.new)}` },
    { key: 'class', label: t('tt.col.class'), value: r => t(`tt.cls.${r.class}`), render: r => clsBadge(r.class) },
  ], { rows, rowKey: 'i', sort: { key: 'dep', dir: 1 }, height: 'h360', dense: true, searchKeys: ['name'], csv: `ingobility_fahrplan_haltestellen_${T.run.id}_${T.dt}.csv`, csvExtra: ctxCols({ rowClass: true }) });
  const geoRows = rows.filter(r => r.lat != null);
  if (!geoRows.length) { document.getElementById('ttMap').innerHTML = empty(t('tt.map.none'), '', 'pin'); return; }
  const navAt = navId();   // outdated after a newer navigation
  const host = document.getElementById('ttMap');
  const [Plotly, geo] = await Promise.all([loadPlotly(), loadGeo()]);
  if (!isCurrent(navAt)) return;
  if (!host?.isConnected) return;
  host.querySelector('.skel')?.remove();
  const traces = Object.entries(MAPC).map(([k, c]) => {
    const xs = geoRows.filter(r => mapColor(r) === k);
    return { type: 'scattermapbox', mode: 'markers', lat: xs.map(r => r.lat), lon: xs.map(r => r.lon), showlegend: false,
      marker: { size: xs.map(r => Math.min(16, 5 + Math.sqrt(Math.abs(r.new - r.old)) * 1.2)), color: c, opacity: k === 'review' ? 0.55 : 0.9 },
      text: xs.map(r => `<b>${esc(r.name || '')}</b><br>${t('tt.col.dep')}: ${fmt(r.old)} → ${fmt(r.new)}<br>${t(`tt.cls.${r.class}`)}`), hovertemplate: '%{text}<extra></extra>' };
  });
  const layers = [{ sourcetype: 'raster', source: OSM, below: 'traces', opacity: 0.4 }];
  if (geo) layers.push({ sourcetype: 'geojson', source: geo, type: 'line', color: '#94A3B8', line: { width: 0.7 }, below: 'traces' });
  // blocked map tiles may reject the promise; markers still work
  Plotly.react(host, traces, baseLayout({ margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, uirevision: 'tt',
    mapbox: { style: 'white-bg', layers, center: { lat: 48.72, lon: 11.35 }, zoom: 8.3 } }), { ...CONFIG, scrollZoom: true }).catch(() => {});
}

// ------------------------------------------------------------------ headways and operating times
function headways(el) {
  const hs = T.rep.headways;
  const ops = unpack(T.rep.lines).filter(r => r.old_first_sec != null && r.new_first_sec != null && (r.old_first_sec !== r.new_first_sec || r.old_last_sec !== r.new_last_sec));
  el.innerHTML = `${callout(t('tt.hw.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c6 x-c6">${card({ title: t('tt.hw.t'), sub: t('tt.hw.s'), bodyCls: hs.length ? 'flush' : '', badges: dtype('soll'), body: hs.length ? '<div id="ttHw"></div>' : empty(t('tt.hw.none'), t('tt.hw.noneX'), 'activity') })}</div>
      <div class="c6 x-c6">${card({ title: t('tt.op.t'), sub: t('tt.op.s'), bodyCls: ops.length ? 'flush' : '', badges: dtype('soll'), body: ops.length ? '<div id="ttOp"></div>' : empty(t('tt.op.none'), '', 'clock') })}</div>
    </div>`;
  if (hs.length) {
    new DataTable(document.getElementById('ttHw'), [
      { key: 'line', label: t('tt.col.line'), render: r => `<b>${esc(r.line || '–')}</b>` },
      { key: 'gap', label: t('tt.col.gap'), num: true, value: r => r.delta_s, render: r => `${mins(r.old_gap_s)} → ${mins(r.new_gap_s)}` },
      { key: 'n', label: t('tt.col.n'), num: true, value: r => r.new_n, render: r => `${fmt(r.old_n)} → ${fmt(r.new_n)}` },
      { key: 'status', label: t('tt.col.status'), value: r => t(`tt.hst.${r.status}`), render: r => esc(t(`tt.hst.${r.status}`)) },
      { key: 'class', label: t('tt.col.class'), value: r => t(`tt.cls.${r.class}`), render: r => clsBadge(r.class) },
    ], { rows: hs, rowKey: 'key', sort: { key: 'gap', dir: -1 }, height: 'h360', dense: true, search: false, csv: `ingobility_fahrplan_takt_${T.run.id}_${T.dt}.csv`, csvExtra: ctxCols({ rowClass: true }) });
  }
  if (ops.length) {
    new DataTable(document.getElementById('ttOp'), [
      { key: 'line', label: t('tt.col.line'), render: r => `<b>${esc(r.line || '–')}</b>` },
      { key: 'first', label: t('tt.col.first'), value: r => r.new_first_sec - r.old_first_sec, render: r => `${hhmm(r.old_first_sec)} → ${hhmm(r.new_first_sec)}`, cls: 'num nw' },
      { key: 'last', label: t('tt.col.last'), value: r => r.new_last_sec - r.old_last_sec, render: r => `${hhmm(r.old_last_sec)} → ${hhmm(r.new_last_sec)}`, cls: 'num nw' },
      { key: 'span', label: t('tt.col.span'), num: true, value: r => r.new_span_s - r.old_span_s, render: r => delta(r.old_span_s / 60, r.new_span_s / 60) + ' min' },
      { key: 'class', label: t('tt.col.class'), value: r => t(`tt.cls.${r.class}`), render: r => clsBadge(r.class) },
    ], { rows: ops, rowKey: 'key', sort: { key: 'span', dir: 1 }, height: 'h360', dense: true, searchKeys: ['line'], csv: `ingobility_fahrplan_betriebszeiten_${T.run.id}_${T.dt}.csv`, csvExtra: ctxCols({ rowClass: true }) });
  }
}

// ------------------------------------------------------------------ municipalities and districts
function areas(el) {
  const geo = unpack(T.rep.geo), cov = unpack(T.rep.coverage), depth = T.tt.meta.depth;
  const c = (lvl, min, key) => cov.find(r => r.level === lvl && r.min === min && (lvl === 'district' ? r.district === key : lvl === 'municipality' ? r.ags === key : true));
  // base: coverage rows (every census municipality); supply figures from the geography rows if served
  const areaRows = lvl => cov.filter(x => x.level === lvl && x.min === 1).map(a => {
    const k = lvl === 'district' ? a.district : a.ags;
    const g = geo.find(x => x.level === lvl && (lvl === 'district' ? x.district === k : lvl === 'municipality' ? x.ags === k : true)) || {};
    const b = c(lvl, depth, k) || {};
    return { ...g, key: `${lvl}${k || ''}`, label: lvl === 'district' ? kreisShort(a.district) : lvl === 'vgi' ? t('tt.vgi') : a.name, residents: a.residents,
      c1o: a.old_pct, c1n: a.new_pct, c12o: b.old_pct, c12n: b.new_pct, plus: a.newly, minus: a.no_longer };
  });
  const reviewed = T.rep.quality !== 'comparable_within_feed';
  el.innerHTML = `${reviewed ? callout(t('tt.areas.review'), 'warn', 'alert') : ''}${callout(t('tt.areas.note', { n: depth }), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c12">${card({ title: t('tt.areas.district.t'), sub: t('tt.areas.s', { o: date(T.rep.old_date), n: date(T.rep.new_date) }), bodyCls: 'flush', badges: dtype('mod'), body: '<div id="ttDist"></div>' })}</div>
      <div class="c12">${card({ title: t('tt.areas.gem.t'), bodyCls: 'flush', badges: dtype('mod'), body: '<div id="ttGem"></div>' })}</div>
    </div>`;
  const cols = [
    { key: 'label', label: t('tt.col.area'), render: r => `<b>${esc(r.label || '–')}</b>` },
    { key: 'trips', label: t('tt.col.trips'), csv: false, num: true, value: r => (r.new_trips ?? 0) - (r.old_trips ?? 0), render: r => `${fmt(r.old_trips ?? 0)} → ${fmt(r.new_trips ?? 0)}` },
    { key: 'dep', label: t('tt.col.dep'), csv: false, num: true, value: r => (r.new_departures ?? 0) - (r.old_departures ?? 0), render: r => `${fmt(r.old_departures ?? 0)} → ${fmt(r.new_departures ?? 0)}` },
    { key: 'c1', label: t('tt.col.cov1'), csv: false, num: true, value: r => (r.c1n ?? 0) - (r.c1o ?? 0), render: r => (r.c1o == null ? '–' : `${pct(r.c1o, 1)} → ${pct(r.c1n, 1)}`), tip: t('tt.k.cov1.tip') },
    { key: 'c12', label: t('tt.col.cov12', { n: depth }), csv: false, num: true, value: r => (r.c12n ?? 0) - (r.c12o ?? 0), render: r => (r.c12o == null ? '–' : `${pct(r.c12o, 1)} → ${pct(r.c12n, 1)}`), tip: t('tt.k.cov12.tip') },
    { key: 'pm', label: t('tt.col.pm'), csv: false, num: true, value: r => (r.plus ?? 0) - (r.minus ?? 0), render: r => (r.plus == null ? '–' : `+${fmt(r.plus)} / −${fmt(r.minus)}`) },
  ];
  // raw before/after values instead of the sort deltas, plus comparison and quality context
  const raw = (lbl, f) => ({ label: lbl, value: f });
  const areaCsv = [
    raw(t('tt.csvx.residents'), r => r.residents),
    raw(`${t('tt.col.trips')} ${t('tt.col.old')}`, r => r.old_trips ?? 0), raw(`${t('tt.col.trips')} ${t('tt.col.new')}`, r => r.new_trips ?? 0),
    raw(`${t('tt.col.dep')} ${t('tt.col.old')}`, r => r.old_departures ?? 0), raw(`${t('tt.col.dep')} ${t('tt.col.new')}`, r => r.new_departures ?? 0),
    raw(`${t('tt.col.cov1')} % ${t('tt.col.old')}`, r => r.c1o), raw(`${t('tt.col.cov1')} % ${t('tt.col.new')}`, r => r.c1n),
    raw(`${t('tt.col.cov12', { n: depth })} % ${t('tt.col.old')}`, r => r.c12o), raw(`${t('tt.col.cov12', { n: depth })} % ${t('tt.col.new')}`, r => r.c12n),
    raw(t('tt.csvx.newly'), r => r.plus), raw(t('tt.csvx.nolonger'), r => r.minus),
    raw(t('tt.csvx.class'), () => { const c = T.rep.quality === 'comparable_within_feed' ? (T.run.kind === 'delivery_revision' ? 'delivery' : 'planned') : 'review'; return `${t(`tt.cls.${c}`)} (${c})`; }),
    raw(t('tt.csvx.indicator'), () => t('tt.csvx.indicator.v', { n: depth })),
    ...ctxCols(),
  ];
  new DataTable(document.getElementById('ttDist'), cols, { rows: [...areaRows('vgi'), ...areaRows('district')], rowKey: 'key', search: false, dense: true, csv: `ingobility_fahrplan_kreise_${T.run.id}_${T.dt}.csv`, csvExtra: areaCsv });
  new DataTable(document.getElementById('ttGem'), cols, { rows: areaRows('municipality'), rowKey: 'key', sort: { key: 'c12', dir: 1 }, dense: true, height: 'h640', searchKeys: ['label'], csv: `ingobility_fahrplan_gemeinden_${T.run.id}_${T.dt}.csv`, csvExtra: areaCsv });
}

// ------------------------------------------------------------------ deliveries (editions, revisions, identities)
function deliveries(el) {
  const runs = T.tt.runs, rev = runs.find(r => r.kind === 'delivery_revision');
  const eds = [...new Map(runs.flatMap(r => [r.old, r.new]).map(e => [e.static_version, e])).values()];
  const ORDER = { ambiguous: 0, only_old: 1, only_new: 2 };
  const unres = runs.flatMap(r => ['route_crosswalk', 'stop_crosswalk'].flatMap(tb => ((r.crosswalk.unresolved || {})[tb] || []).map(u => ({ ...u, run: r.id, tb }))))
    .sort((a, b) => (ORDER[a.match_status] ?? 3) - (ORDER[b.match_status] ?? 3));
  el.innerHTML = `${callout(t('tt.del.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c6 x-c6 stack">${card({ title: t('tt.del.eds.t'), bodyCls: 'flush', body: `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('tt.col.feed')}</th><th>${t('tt.col.published')}</th><th>${t('tt.col.downloaded')}</th><th>${t('tt.col.window')}</th><th>${t('tt.col.pickup')}</th></tr></thead><tbody>
        ${eds.map(e => `<tr><td class="nw">${edLabel(e)} <span class="mono muted">${esc(String(e.static_version || '').slice(0, 8))}</span></td><td class="nw">${e.published_at ? date(String(e.published_at).slice(0, 10)) : '–'}</td><td class="nw">${e.downloaded_at ? date(e.downloaded_at) : '–'}</td>
          <td class="nw">${(e.planned_window || []).map(x => date(x)).join(' – ')}</td><td>${e.native_pickup ? t('tt.yes') : t('tt.no')}</td></tr>`).join('')}</tbody></table></div>` })}
        ${card({ title: t('tt.del.id.t'), sub: t('tt.del.id.s'), bodyCls: unres.length ? 'flush' : '', body: unres.length ? `<div class="tbl-scroll auto h360"><table class="tbl dense"><thead><tr><th>${t('tt.col.run')}</th><th>${t('tt.col.type')}</th><th>${t('tt.col.name')}</th><th>${t('tt.col.match')}</th></tr></thead><tbody>
          ${unres.map(u => `<tr><td>${t(`tt.run.${u.run}`)}</td><td>${t(`tt.type.${u.tb === 'route_crosswalk' ? 'route' : 'stop'}`)}</td><td>${esc(u.old_line || u.new_line || u.old_name || u.new_name || '–')}</td><td>${badge(u.match_status === 'ambiguous' ? 'warn' : 'neutral', t(`tt.match.${u.match_status}`))}</td></tr>`).join('')}</tbody></table></div>` : empty(t('tt.del.id.none'), '', 'checkCircle') })}</div>
      <div class="c6 x-c6">${card({ title: t('tt.del.rev.t'), sub: rev ? t('tt.del.rev.s', { old: edLabel(rev.old), neu: edLabel(rev.new) }) : '', bodyCls: rev ? 'flush' : '', body: rev ? `<div class="tbl-scroll auto h640"><table class="tbl dense"><thead><tr><th>${t('tt.col.day')}</th><th class="n">${t('tt.col.trips')}</th><th class="n">${t('tt.col.diff')}</th><th>${t('tt.col.quality')}</th></tr></thead><tbody>
        ${rev.days.map(d => `<tr><td class="nw">${date(d.new_date)} · ${t(`day.${d.day_type}`)}</td><td class="n">${fmt(d.old_scheduled_trips)} → ${fmt(d.new_scheduled_trips)}</td><td class="n"><b>${delta(d.old_scheduled_trips, d.new_scheduled_trips)}</b></td><td>${qBadge(d.quality)}</td></tr>`).join('')}</tbody></table></div>`
        : empty(t('tt.del.rev.none'), '', 'diff') })}</div>
    </div>`;
}

// ------------------------------------------------------------------ quality rules (DQ-C01..C04)
function quality(el) {
  const dq = T.dq;
  if (!dq) { el.innerHTML = loadError('dq/dq.json'); return; }
  const rules = dq.catalog.filter(r => r.category === 'change'), res = Object.fromEntries(dq.results.map(r => [r.id, r]));
  const st = s => badge({ passed: 'ok', findings: 'warn', not_executable: 'neutral', error: 'crit' }[s] || 'neutral', t(`dqx.st.${s}`));
  el.innerHTML = `${callout(t('tt.q.note', { run: date(dq.meta.started) }), 'neutral', 'info')}
    <div class="tbl-scroll auto" style="margin-top:12px"><table class="tbl dense"><thead><tr><th>${t('dqx.col.rule')}</th><th>${t('rt.q.status')}</th><th class="n">${t('dqx.col.checked')}</th><th class="n">${t('dqx.col.findings')}</th><th>${t('rt.q.logic')}</th><th></th></tr></thead><tbody>
    ${rules.map(r => { const x = res[r.id] || {}; return `<tr><td><span class="mono muted">${r.id}</span> <b>${esc(r[L()].title)}</b><div class="note">${esc(r[L()].threshold)}</div></td><td>${st(x.status)}${x.reason ? `<div class="note">${esc(x.reason[L()])}</div>` : ''}</td>
      <td class="n">${x.checked == null ? '–' : fmt(x.checked)}</td><td class="n"><b>${fmt(x.findings || 0)}</b></td><td class="note">${esc(r[L()].logic)}</td>
      <td>${x.findings ? `<a class="btn sm" href="${href('datenqualitaet', { tab: 'explorer', rule: r.id })}">${t('rt.q.open')}</a>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
