import { failedPackage, loadError } from '../core/ui.js';
// Realtime monitoring (2.3): aggregates of the on-demand GTFS-Realtime collection
// (`ingomob rt-collect`, `ingomob rt-export` -> dashboard/rt/rt.json).
// Every time value is a prediction, never a confirmed actual time. A trip without a
// realtime message is "not observed", not cancelled: only explicit CANCELED/DELETED
// messages count as reported cancellations. Views without enough history show an
// empty state instead of a trend.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, date, lang } from '../core/i18n.js';
import { S, href, setLocal, navId, isCurrent } from '../core/state.js';
import { loadRt, loadDq, loadGeo } from '../core/data.js';
import { card, pageHeader, badge, callout, tip, kpi, dtype, empty, chart } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { loadPlotly, baseLayout, CONFIG, plot, ax } from '../core/plot.js';

const TABS = ['overview', 'delays', 'cancel', 'sources', 'history', 'map', 'quality'];
const MODES = ['bus', 'rail'];
const MODEC = { bus: '#0B4F5E', rail: '#0F6275' };
const OSM = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
// delay classes of the stop map (median prediction per stop, minutes); no green: not an improvement scale
const DCLS = [[-Infinity, -1, '#0F6275'], [-1, 1, '#9CCFDB'], [1, 3, '#F8D7A6'], [3, 5, '#E8913A'], [5, Infinity, '#9A3412']];
const SMALL_N = 10;
const MAP_MIN = 3;     // stops need at least this many trips with a prediction to be drawn
let R = null;          // { rt, dq, src, day }

const L = () => (lang() === 'en' ? 'en' : 'de');
const mins = s => (s == null ? '–' : `${fmt(s / 60, 1)}\u00a0min`);
const time = s => (s ? new Date(s).toLocaleString(lang() === 'en' ? 'en-GB' : 'de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '–');
const modeName = m => t(`rt.mode.${m}`);
const sum = (xs, f) => xs.reduce((a, x) => a + (f(x) || 0), 0);
const progBadge = () => dtype('prog');
const STALE_H = 1;     // a snapshot older than this is shown as historical, never as current
// age of a past time relative to now (today's age of a snapshot, not the feed age at retrieval)
function ago(iso) {
  if (!iso) return '–';
  const m = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 90) return t('rt.ago.min', { n: fmt(m) });
  if (m < 48 * 60) return t('rt.ago.h', { n: fmt(m / 60) });
  return t('rt.ago.d', { n: fmt(m / 1440) });
}
const ageHours = iso => (iso ? (Date.now() - new Date(iso).getTime()) / 3.6e6 : null);

// ------------------------------------------------------------------ render
export async function render(root) {
  const navAt = navId();   // outdated after a newer navigation
  const [rt, dq] = await Promise.all([loadRt(), loadDq()]);
  if (!isCurrent(navAt)) return;
  if (!rt) { root.innerHTML = failedPackage('rt/rt.json', 'rtTab', ' <code>python -m ingomob.cli rt-collect</code> · <code>python -m ingomob.cli rt-export</code>'); return; }
  const withData = (rt?.sources || []).filter(s => (s.polls || {}).total);
  const srcId = withData.find(s => s.id === S.p.src)?.id || withData[0]?.id || '';
  const src = withData.find(s => s.id === srcId) || null;
  const days = (src?.days || []).map(d => d.service_day);
  const day = days.includes(S.p.day) ? S.p.day : days[days.length - 1] || '';
  R = { rt, dq, src, day, withData };
  const tab = TABS.includes(S.p.tab) ? S.p.tab : 'overview';
  const dl = rt ? `<a class="btn sm" href="rt/rt.json" download>${icon('download', 'sm')}JSON</a>
      <a class="btn sm" href="rt/rt_linien.csv" download>${icon('download', 'sm')}${t('rt.csvLines')}</a>
      <a class="btn sm" href="rt/rt_ausfaelle.csv" download>${icon('download', 'sm')}${t('rt.csvCancel')}</a>` : '';
  root.innerHTML = `
    ${pageHeader({ title: t('nav.echtzeit'), sub: t('rt.sub'), right: dl })}
    ${rt ? `<div class="rt-bar">
      <label class="grp"><span>${t('rt.source')}</span><select class="input sm" id="rtSrc">${(rt.sources || []).map(s => `<option value="${s.id}" ${s.id === srcId ? 'selected' : ''} ${(s.polls || {}).total ? '' : 'disabled'}>${esc(s.label)}${(s.polls || {}).total ? '' : ` (${t('rt.noHistory')})`}</option>`).join('')}</select></label>
      <label class="grp"><span>${t('rt.day')}</span><select class="input sm" id="rtDay" ${days.length ? '' : 'disabled'}>${days.map(d => `<option value="${d}" ${d === day ? 'selected' : ''}>${date(d)}</option>`).join('') || '<option>–</option>'}</select></label>
      <span class="grp">${badge('neutral', `${icon('clock', 'sm')}${t('rt.recorded')}`)}${progBadge()}${dtype('stat')}${dtype('soll')}</span>
    </div>` : ''}
    ${src && src.last_ok && ageHours(src.last_ok.feed_at) > STALE_H ? `<div class="rt-stale" role="status">${callout(t('rt.stale', { time: time(src.last_ok.feed_at), ago: ago(src.last_ok.feed_at) }), 'warn', 'clock')}</div>` : ''}
    <div class="card"><div class="tabs-bar" role="tablist" id="rtTabs" aria-label="${esc(t('rt.tabs'))}">${TABS.map(x => `<button type="button" role="tab" data-tab="${x}" aria-selected="${x === tab}">${t(`rt.tab.${x}`)}</button>`).join('')}</div>
    <div id="rtTab" class="card-b"></div></div>`;
  document.getElementById('rtTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    document.querySelectorAll('#rtTabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    setLocal({ tab: b.dataset.tab === 'overview' ? '' : b.dataset.tab });
    show(b.dataset.tab);
  });
  document.getElementById('rtSrc')?.addEventListener('change', e => { setLocal({ src: e.target.value, day: '' }); render(root); });
  document.getElementById('rtDay')?.addEventListener('change', e => { setLocal({ day: e.target.value }); render(root); });
  show(tab);
}

function show(tab) {
  const el = document.getElementById('rtTab');
  if (!el) return;
  if (!R.src && tab !== 'sources' && tab !== 'quality') {
    el.innerHTML = empty(t('rt.noPolls'), t('rt.noPollsX'), 'radio');
    return;
  }
  ({ overview, delays, cancel, sources, history, map: mapTab, quality })[tab](el);
}

const dayRec = () => (R.src.days || []).find(d => d.service_day === R.day) || null;
const ofDay = xs => (xs || []).filter(x => !x.service_day || x.service_day === R.day);

// ------------------------------------------------------------------ overview
function overview(el) {
  const s = R.src, d = dayRec() || { modes: {}, snapshots: 0 }, m = d.modes || {};
  const snaps = ofDay(s.snapshots);
  const lastAt = (s.last_ok || {}).at, feedAt = (s.last_ok || {}).feed_at;
  const ageH = ageHours(feedAt);
  const noPlan = !d.version_match;
  const run = sum(snaps, x => x.running), obsRun = sum(snaps, x => x.observed_running);
  const obs = sum(MODES, k => m[k]?.observed), planned = sum(MODES, k => m[k]?.planned);
  const canc = sum(MODES, k => (m[k]?.canceled || 0) + (m[k]?.deleted || 0));
  const bus = m.bus || {};
  el.innerHTML = `
    <div class="kpis">
      ${kpi({ ico: 'clock', tone: ageH != null && ageH > STALE_H ? 'warn' : '', label: t('rt.k.last'), value: feedAt ? ago(feedAt) : '–',
    ctx: t('rt.k.lastX', { time: time(feedAt), age: fmt((s.last_ok || {}).age_s || 0), fr: t(`rt.fresh.${(s.last_ok || {}).freshness || 'none'}`) }), info: t('rt.k.last.tip'), dt: dtype('stat') })}
      ${kpi({ ico: 'database', label: t('rt.k.polls'), value: fmt(s.polls.ok), unit: `/ ${fmt(s.polls.total)}`,
    ctx: t('rt.k.pollsX', { days: fmt((s.days || []).length), snaps: fmt(s.polls.distinct_snapshots) }) + (s.polls.replay ? ` · ${t('rt.k.replays', { n: fmt(s.polls.replay) })}` : ''), info: t('rt.k.polls.tip') })}
      ${kpi({ ico: 'route', label: t('rt.k.trips'), value: fmt(obs), ctx: t('rt.k.tripsX', { bus: fmt(m.bus?.observed || 0), rail: fmt(m.rail?.observed || 0), planned: noPlan ? '–' : fmt(planned) }), info: t('rt.k.trips.tip'), dt: dtype('stat') })}
      ${kpi({ ico: 'target', label: t('rt.k.cov'), value: run ? pct(100 * obsRun / run) : '–', ctx: run ? t('rt.k.covX', { o: fmt(obsRun), r: fmt(run) }) : t('rt.k.covNone'), info: t('rt.k.cov.tip'), dt: dtype('abg') })}
      ${kpi({ ico: 'activity', label: t('rt.k.delay'), value: mins(bus.p50), ctx: t('rt.k.delayX', { p90: mins(bus.p90), n: fmt(bus.with_forecast || 0) }), info: t('rt.k.delay.tip'), dt: progBadge() })}
      ${kpi({ ico: 'xCircle', label: t('rt.k.cancel'), value: fmt(canc), ctx: t('rt.k.cancelX', { sk: fmt(d.skipped_stops || 0) }), info: t('rt.k.cancel.tip'), dt: dtype('stat') })}
    </div>
    ${callout(t('rt.disclaimer'), 'neutral', 'info')}
    ${noPlan ? `<div style="margin-top:8px">${callout(t('rt.versionMismatch', { v: esc((d.static_versions || []).map(v => String(v).slice(0, 12)).join(', ')) }), 'warn', 'alert')}</div>` : ''}
    <div class="grid" style="margin-top:12px">
      <div class="c7 x-c7 stack">
        ${card({ title: t('rt.kinds.t'), sub: t('rt.kinds.s'), body: `<div class="rt-kinds">
          <div>${dtype('soll')}<b>${t('rt.kinds.soll')}</b><p>${t('rt.kinds.sollX')}</p></div>
          <div>${progBadge()}<b>${t('rt.kinds.prog')}</b><p>${t('rt.kinds.progX')}</p></div>
          <div>${dtype('stat')}<b>${t('rt.kinds.stat')}</b><p>${t('rt.kinds.statX')}</p></div></div>
          <p class="note" style="margin:10px 0 0">${t('rt.kinds.noIst')}</p>` })}
        ${card({ title: t('rt.modes.t'), sub: t('rt.modes.s', { d: date(R.day) }), bodyCls: 'flush', body: `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr>
          <th>${t('rt.col.mode')}</th><th class="n">${t('rt.col.planned')}</th><th class="n">${t('rt.col.observed')}</th><th class="n">${t('rt.col.running')}</th><th class="n">${t('rt.col.forecast')}</th><th class="n">P50</th><th class="n">P90</th><th class="n">${t('rt.col.cancel')}</th></tr></thead><tbody>
          ${MODES.filter(k => m[k]).map(k => { const sn = snaps.filter(x => x.mode === k); const r = sum(sn, x => x.running), o = sum(sn, x => x.observed_running);
    return `<tr><td>${modeName(k)}</td><td class="n">${m[k].planned == null ? '–' : fmt(m[k].planned)}</td><td class="n">${fmt(m[k].observed || 0)}</td><td class="n">${r ? `${fmt(o)} / ${fmt(r)}` : '–'}</td>
            <td class="n">${fmt(m[k].with_forecast || 0)}</td><td class="n">${mins(m[k].p50)}</td><td class="n">${mins(m[k].p90)}</td><td class="n">${fmt((m[k].canceled || 0) + (m[k].deleted || 0))}</td></tr>`; }).join('')}
          </tbody></table></div>`, foot: `<span>${t('rt.modes.f')}</span>` })}
      </div>
      <div class="c5 x-c5 stack">
        ${card({ title: t('rt.log.t'), sub: t('rt.log.s'), bodyCls: 'flush', body: `<div class="tbl-scroll auto h360"><table class="tbl dense"><thead><tr><th>${t('rt.col.at')}</th><th>${t('rt.col.outcome')}</th><th class="n">HTTP</th><th class="n">${t('rt.col.age')}${tip(t('rt.col.age.tip'))}</th><th class="n">${t('rt.col.match')}</th></tr></thead><tbody>
          ${(s.poll_log || []).slice().reverse().map(p => `<tr><td class="nw">${time(p.at)}${p.is_replay ? ` ${badge('neutral', t('rt.replay'))}` : ''}</td><td>${badge(p.outcome === 'ok' && p.freshness === 'fresh' ? 'ok' : 'warn', esc(p.outcome || '–'))}</td>
            <td class="n">${p.http_status ?? '–'}</td><td class="n">${p.age_s != null ? `${fmt(p.age_s)} s` : '–'}</td><td class="n">${p.regional_candidates ? `${fmt(p.regional_exact)} / ${fmt(p.regional_candidates)}` : '–'}</td></tr>`).join('')}
          </tbody></table></div>` })}
        ${card({ title: t('rt.collect.t'), body: `<p class="note" style="margin:0">${t('rt.collect.x')}</p><div class="rt-cmd">python -m ingomob.cli rt-collect --source ${esc(s.id)}\npython -m ingomob.cli rt-export\npython -m ingomob.cli dq</div>` })}
      </div>
    </div>`;
}

// ------------------------------------------------------------------ delays
function delays(el) {
  const lines = ofDay(R.src.lines), ags = ofDay(R.src.agencies), hours = ofDay(R.src.hours);
  el.innerHTML = `
    ${callout(t('rt.delays.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px">
      <div class="c7 x-c7">${card({ title: t('rt.hours.t'), sub: t('rt.hours.s'), info: t('rt.hours.tip'), badges: progBadge(), fs: true, body: chart('rtHours', 'h300'),
    foot: `<span>${t('rt.hours.small', { n: fmt(hours.filter(x => x.journeys < SMALL_N).length), min: SMALL_N })}</span>` })}</div>
      <div class="c5 x-c5">${card({ title: t('rt.ag.t'), sub: t('rt.ag.s'), bodyCls: 'flush', badges: progBadge(), body: '<div id="rtAg"></div>' })}</div>
      <div class="c12">${card({ title: t('rt.lines.t'), sub: t('rt.lines.s'), bodyCls: 'flush', badges: progBadge(), body: '<div id="rtLines"></div>' })}</div>
    </div>`;
  const small = hours.filter(x => x.journeys < SMALL_N);
  const tr = MODES.map(k => {
    const h = hours.filter(x => x.mode === k && x.journeys >= SMALL_N);
    return { type: 'bar', name: modeName(k), x: h.map(x => x.hour), y: h.map(x => x.p50 / 60), customdata: h.map(x => [x.journeys, x.p90 / 60, x.stop_values]),
      marker: { color: MODEC[k] },
      hovertemplate: `${modeName(k)} %{x}:00<br>P50 %{y:.1f} min · P90 %{customdata[1]:.1f} min<br>${t('rt.col.journeys')}: %{customdata[0]}<extra></extra>` };
  });
  if (hours.length > small.length) {
    plot(document.getElementById('rtHours'), tr, { barmode: 'group', xaxis: ax({ title: t('rt.hours.x'), dtick: 2 }), yaxis: ax({ title: t('rt.hours.y'), zeroline: true }),
      legend: { orientation: 'h', y: 1.12 } });
  } else document.getElementById('rtHours').innerHTML = empty(t('rt.emptyDay'), '', 'activity');
  new DataTable(document.getElementById('rtAg'), [
    { key: 'agency_name', label: t('rt.col.agency') },
    { key: 'mode', label: t('rt.col.mode'), render: r => modeName(r.mode), value: r => modeName(r.mode) },
    { key: 'observed', label: t('rt.col.observed'), num: true, render: r => fmt(r.observed) },
    { key: 'with_forecast', label: t('rt.col.forecast'), num: true, render: r => fmt(r.with_forecast) },
    { key: 'p50', label: 'P50', num: true, render: r => mins(r.p50) },
    { key: 'p90', label: 'P90', num: true, render: r => mins(r.p90) },
  ], { rows: ags, rowKey: 'agency_name', search: false, sort: { key: 'observed', dir: -1 }, dense: true, height: 'h300', csv: `ingobility_rt_unternehmen_${R.day}.csv` });
  new DataTable(document.getElementById('rtLines'), [
    { key: 'line', label: t('rt.col.line'), render: r => `<b>${esc(r.line || '–')}</b>` },
    { key: 'agency_name', label: t('rt.col.agency'), cls: 'muted' },
    { key: 'mode', label: t('rt.col.mode'), render: r => modeName(r.mode), value: r => modeName(r.mode) },
    { key: 'planned', label: t('rt.col.planned'), num: true, render: r => (r.planned == null ? '–' : fmt(r.planned)), tip: t('rt.col.planned.tip') },
    { key: 'observed', label: t('rt.col.observed'), num: true, render: r => fmt(r.observed) },
    { key: 'with_forecast', label: t('rt.col.forecast'), num: true, render: r => fmt(r.with_forecast || 0) },
    { key: 'p50', label: 'P50', num: true, render: r => mins(r.p50) },
    { key: 'p90', label: 'P90', num: true, render: r => mins(r.p90) },
    { key: 'max_journey_delay', label: t('rt.col.max'), num: true, render: r => mins(r.max_journey_delay) },
    { key: 'reported_canceled', label: t('rt.col.cancel'), num: true, render: r => fmt(r.reported_canceled) },
  ], { rows: lines, rowKey: 'route_id', sort: { key: 'observed', dir: -1 }, height: 'h640', dense: true, placeholder: t('rt.lines.search'),
    searchKeys: ['line', 'agency_name'], csv: `ingobility_rt_linien_${R.day}.csv` });
}

// ------------------------------------------------------------------ cancellations
function cancel(el) {
  const cs = ofDay(R.src.cancellations), sk = ofDay(R.src.skips_by_line);
  const hhmm = s => (s == null ? '–' : `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`);
  el.innerHTML = `
    ${callout(t('rt.cancel.note'), 'warn', 'alert')}
    <div class="grid" style="margin-top:12px">
      <div class="c7 x-c7">${card({ title: t('rt.cancel.t'), sub: t('rt.cancel.s', { d: date(R.day) }), bodyCls: cs.length ? 'flush' : '', badges: dtype('stat'),
    body: cs.length ? '<div id="rtCancel"></div>' : empty(t('rt.cancel.none'), t('rt.cancel.noneX'), 'checkCircle') })}</div>
      <div class="c5 x-c5">${card({ title: t('rt.skip.t'), sub: t('rt.skip.s'), bodyCls: sk.length ? 'flush' : '', badges: dtype('stat'),
    body: sk.length ? `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('rt.col.line')}</th><th>${t('rt.col.mode')}</th><th class="n">${t('rt.col.trips')}</th><th class="n">${t('rt.col.skipped')}</th></tr></thead><tbody>
      ${sk.map(x => `<tr><td><b>${esc(x.line || '–')}</b></td><td>${modeName(x.mode)}</td><td class="n">${fmt(x.trips)}</td><td class="n">${fmt(x.skipped_stops)}</td></tr>`).join('')}</tbody></table></div>`
      : empty(t('rt.skip.none'), '', 'checkCircle') })}</div>
    </div>`;
  if (cs.length) {
    new DataTable(document.getElementById('rtCancel'), [
      { key: 'line', label: t('rt.col.line'), render: r => `<b>${esc(r.line || '–')}</b>` },
      { key: 'agency_name', label: t('rt.col.agency'), cls: 'muted' },
      { key: 'mode', label: t('rt.col.mode'), render: r => modeName(r.mode), value: r => modeName(r.mode) },
      { key: 'first_departure_seconds', label: t('rt.col.dep'), render: r => hhmm(r.first_departure_seconds), cls: 'num' },
      { key: 'status', label: t('rt.col.status'), value: r => (r.canceled ? 'CANCELED' : 'DELETED'), render: r => badge('warn', r.canceled ? 'CANCELED' : 'DELETED') },
      { key: 'snapshots', label: t('rt.col.snaps'), num: true },
      { key: 'trip_id', label: t('rt.col.trip'), cls: 'muted mono' },
    ], { rows: cs, rowKey: 'trip_id', sort: { key: 'first_departure_seconds', dir: 1 }, dense: true, height: 'h360', csv: `ingobility_rt_ausfaelle_${R.day}.csv` });
  }
}

// ------------------------------------------------------------------ source comparison
function sources(el) {
  const g = (R.rt.sources || []).find(s => s.id === 'gtfsde'), dSrc = (R.rt.sources || []).find(s => s.id === 'delfi-tu');
  const pr = R.rt.delfi_proof;
  const gd = g && (g.days || []).length ? g.days[g.days.length - 1] : null;
  const col = (label, at, age, modes, matching, hist, note) => ({ label, at, age, modes: modes || {}, matching, hist, note });
  const cols = [];
  if (gd) cols.push(col(g.label, gd.last_at, (g.last_ok || {}).age_s, gd.modes, t('rt.cmp.matchG'), t('rt.cmp.histN', { n: fmt(g.polls.total), d: fmt(g.days.length) }), t('rt.cmp.noteG')));
  if (pr) cols.push(col(`${dSrc ? dSrc.label : 'DELFI'}`, pr.feed_at, pr.age_s, pr.modes, t('rt.cmp.matchD', { e: fmt(pr.trip_ids_national_exact), n: fmt(pr.trip_ids_total) }),
    dSrc && (dSrc.polls || {}).total ? t('rt.cmp.histN', { n: fmt(dSrc.polls.total), d: fmt(dSrc.days.length) }) : t('rt.cmp.histNone'), t('rt.cmp.noteD')));
  const row = (label, f, tipTxt = '') => `<tr><td>${label}${tip(tipTxt)}</td>${cols.map(c => `<td class="n">${f(c)}</td>`).join('')}</tr>`;
  const share = (c, k) => (c.modes[k]?.planned ? pct(100 * (c.modes[k].observed || 0) / c.modes[k].planned) : '–');
  el.innerHTML = `
    ${callout(t('rt.cmp.note'), 'warn', 'alert')}
    <div class="grid" style="margin-top:12px">
      <div class="c8 x-c8">${card({ title: t('rt.cmp.t'), sub: t('rt.cmp.s'), bodyCls: 'flush', body: cols.length ? `<div class="tbl-scroll auto"><table class="tbl dense rt-cmp"><thead><tr><th></th>${cols.map(c => `<th class="n">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>
        ${row(t('rt.cmp.kind'), c => esc(c.note))}
        ${row(t('rt.cmp.at'), c => time(c.at))}
        ${row(t('rt.cmp.age'), c => (c.age != null ? `${fmt(c.age)} s` : '–'), t('rt.cmp.age.tip'))}
        ${row(t('rt.cmp.ageNow'), c => ago(c.at), t('rt.cmp.ageNow.tip'))}
        ${MODES.map(k => row(t('rt.cmp.obs', { m: modeName(k) }), c => `<b>${fmt(c.modes[k]?.observed || 0)}</b>`)).join('')}
        ${MODES.map(k => row(t('rt.cmp.planned', { m: modeName(k) }), c => fmt(c.modes[k]?.planned || 0), t('rt.cmp.planned.tip'))).join('')}
        ${MODES.map(k => row(t('rt.cmp.share', { m: modeName(k) }), c => share(c, k), t('rt.cmp.share.tip'))).join('')}
        ${row(t('rt.cmp.cancel'), c => fmt(sum(MODES, k => (c.modes[k]?.canceled || 0) + (c.modes[k]?.deleted || 0))))}
        ${row(t('rt.cmp.match'), c => esc(c.matching))}
        ${row(t('rt.cmp.hist'), c => esc(c.hist))}
        </tbody></table></div>` : empty(t('rt.noPolls'), '', 'radio') })}</div>
      <div class="c4 x-c4 stack">
        ${card({ title: t('rt.lic.t'), body: `<ul class="road-list">${(R.rt.meta.licence?.attribution || []).map(a => `<li>${esc(a)}</li>`).join('')}</ul>
          <p class="note" style="margin:8px 0 0">${t('rt.lic.x', { l: esc(R.rt.meta.licence?.export || '') })}</p><p class="note" style="margin:6px 0 0">${esc(R.rt.meta.licence?.changes || '')}</p>
          <p style="margin:8px 0 0"><a href="rt/LIZENZ.txt">${t('rt.lic.file')}</a></p>` })}
        ${card({ title: t('rt.cmp.why.t'), body: `<p class="note" style="margin:0">${t('rt.cmp.why.x')}</p>` })}
      </div>
    </div>`;
}

// ------------------------------------------------------------------ history and patterns
function history(el) {
  const ds = R.src.days || [], need = 2, pat = R.src.patterns || { status: 'insufficient', days: ds.length, min_days: 3, items: [] };
  el.innerHTML = `
    <div class="grid">
      <div class="c7 x-c7">${card({ title: t('rt.hist.t'), sub: t('rt.hist.s'), badges: progBadge(), fs: ds.length >= need, body: ds.length >= need ? chart('rtHist', 'h300')
    : empty(t('rt.hist.empty'), t('rt.hist.emptyX', { n: fmt(ds.length), need }), 'calendar') })}</div>
      <div class="c5 x-c5">${card({ title: t('rt.pat.t'), sub: t('rt.pat.s', { m: fmt((pat.threshold_s || 180) / 60), d: pat.min_days }), bodyCls: pat.items.length ? 'flush' : '', badges: progBadge(),
    body: pat.status !== 'ok' ? empty(t('rt.pat.empty'), t('rt.pat.emptyX', { n: fmt(pat.days), need: pat.min_days }), 'activity')
      : pat.items.length ? `<div class="tbl-scroll auto h360"><table class="tbl dense"><thead><tr><th>${t('rt.col.line')}</th><th>${t('rt.col.mode')}</th><th class="n">${t('rt.col.hour')}</th><th class="n">${t('rt.col.delayedDays')}</th><th class="n">${t('rt.col.medP50')}</th></tr></thead><tbody>
        ${pat.items.map(p => `<tr><td><b>${esc(p.line)}</b></td><td>${modeName(p.mode)}</td><td class="n">${p.hour}:00</td><td class="n">${fmt(p.delayed_days)} / ${fmt(p.days)}</td><td class="n">${mins(p.median_of_daily_p50)}</td></tr>`).join('')}</tbody></table></div>`
        : empty(t('rt.pat.none'), '', 'checkCircle') })}</div>
    </div>`;
  if (ds.length >= need) {
    const x = ds.map(d => d.service_day);
    const tr = MODES.flatMap(k => [
      { type: 'scatter', mode: 'lines+markers', name: `${modeName(k)} P50`, x, y: ds.map(d => (d.modes[k]?.p50 ?? null) / 60), line: { color: MODEC[k] } },
      { type: 'scatter', mode: 'lines', name: `${modeName(k)} P90`, x, y: ds.map(d => (d.modes[k]?.p90 ?? null) / 60), line: { color: MODEC[k], dash: 'dot' } }]);
    plot(document.getElementById('rtHist'), tr, { xaxis: ax({ type: 'date' }), yaxis: ax({ title: t('rt.hours.y') }), legend: { orientation: 'h', y: 1.12 } });
  }
}

// ------------------------------------------------------------------ map
async function mapTab(el) {
  const all = R.src.stops || [], st = all.filter(s => s.journeys >= MAP_MIN);
  el.innerHTML = `${callout(t('rt.map.note'), 'neutral', 'info')}
    <div class="grid" style="margin-top:12px"><div class="c8 x-c8"><div class="map h640" id="rtMap"><div class="skel"></div></div><div class="map-attr">© OpenStreetMap · ${t('map.attrBkg')}</div></div>
    <div class="c4 x-c4">${card({ title: t('rt.map.legend'), badges: progBadge(), body: `<div class="rt-legend" style="flex-direction:column">${DCLS.map(([a, b, c]) => `<span><i style="background:${c}"></i>${a === -Infinity ? `< ${fmt(b)} min` : b === Infinity ? `≥ ${fmt(a)} min` : `${fmt(a)} ${t('rt.map.to')} ${fmt(b)} min`}</span>`).join('')}</div>
      <p class="note" style="margin:10px 0 0">${t('rt.map.legendX', { n: fmt(st.length), min: MAP_MIN, m: fmt(all.length - st.length) })}</p>` })}</div></div>`;
  if (!st.length) { document.getElementById('rtMap').innerHTML = empty(t('rt.emptyDay'), '', 'pin'); return; }
  const navAt = navId();   // outdated after a newer navigation
  const host = document.getElementById('rtMap');
  const [Plotly, geo] = await Promise.all([loadPlotly(), loadGeo()]);
  if (!isCurrent(navAt)) return;
  if (!host?.isConnected) return;
  host.querySelector('.skel')?.remove();
  const cls = v => DCLS.find(([a, b]) => v / 60 >= a && v / 60 < b) || DCLS[1];
  const traces = DCLS.map(([a, b, c]) => {
    const xs = st.filter(s => cls(s.p50)[2] === c);
    return { type: 'scattermapbox', mode: 'markers', lat: xs.map(s => s.lat), lon: xs.map(s => s.lon), showlegend: false,
      marker: { size: xs.map(s => Math.min(14, 5 + Math.sqrt(s.journeys) * 1.6)), color: c, opacity: 0.85 },
      text: xs.map(s => `<b>${esc(s.name)}</b><br>${t('rt.map.hoverP50')}: ${mins(s.p50)} · P90 ${mins(s.p90)}<br>${t('rt.col.journeys')}: ${s.journeys}`), hovertemplate: '%{text}<extra></extra>' };
  });
  const layers = [{ sourcetype: 'raster', source: OSM, below: 'traces', opacity: 0.4 }];
  if (geo) layers.push({ sourcetype: 'geojson', source: geo, type: 'line', color: '#94A3B8', line: { width: 0.7 }, below: 'traces' });
  // blocked map tiles may reject the promise; markers still work
  Plotly.react(host, traces, baseLayout({ margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, uirevision: 'rt',
    mapbox: { style: 'white-bg', layers, center: { lat: 48.72, lon: 11.35 }, zoom: 8.3 } }), { ...CONFIG, scrollZoom: true }).catch(() => {});
}

// ------------------------------------------------------------------ quality rules (DQ-R01..R07)
function quality(el) {
  const dq = R.dq;
  if (!dq) { el.innerHTML = loadError('dq/dq.json'); return; }
  const rules = dq.catalog.filter(r => r.category === 'realtime'), res = Object.fromEntries(dq.results.map(r => [r.id, r]));
  const st = s => badge({ passed: 'ok', findings: 'warn', not_executable: 'neutral', error: 'crit' }[s] || 'neutral', t(`dqx.st.${s}`));
  el.innerHTML = `${callout(t('rt.q.note', { run: date(dq.meta.started) }), 'neutral', 'info')}
    <div class="tbl-scroll auto" style="margin-top:12px"><table class="tbl dense"><thead><tr><th>${t('dqx.col.rule')}</th><th>${t('rt.q.status')}</th><th class="n">${t('dqx.col.checked')}</th><th class="n">${t('dqx.col.findings')}</th><th>${t('rt.q.logic')}</th><th></th></tr></thead><tbody>
    ${rules.map(r => { const x = res[r.id] || {}; return `<tr><td><span class="mono muted">${r.id}</span> <b>${esc(r[L()].title)}</b><div class="note">${esc(r[L()].threshold)}</div></td><td>${st(x.status)}${x.reason ? `<div class="note">${esc(x.reason[L()])}</div>` : ''}</td>
      <td class="n">${x.checked == null ? '–' : fmt(x.checked)}</td><td class="n"><b>${fmt(x.findings || 0)}</b></td><td class="note">${esc(r[L()].logic)}</td>
      <td>${x.findings ? `<a class="btn sm" href="${href('datenqualitaet', { tab: 'explorer', rule: r.id })}">${t('rt.q.open')}</a>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
