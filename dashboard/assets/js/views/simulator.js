// Mobility Scenario Simulator: configure measures, compute their modelled
// effects in a Web Worker, compare scenarios. All effects come from the engine
// (assets/js/sim/engine.js); this file only renders and collects inputs.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, pp, locale, date } from '../core/i18n.js';
import { loadError } from '../core/ui.js';
import { D, loadSim, loadGeo, kreisShort, kreisName } from '../core/data.js';
import { card, pageHeader, dtype, chart, callout, tip, badge, openModal } from '../core/ui.js';
import { plot, ax, C, DAYC } from '../core/plot.js';
import { navId, isCurrent } from '../core/state.js';
import { createSimClient } from '../sim/client.js';
import { SimMaps, SIMC } from '../sim/simmap.js';
import { toUtm32 } from '../sim/utm.js';

const DAYS = ['werktag', 'samstag', 'sonntag'];
const DRAFT = 'ingobility-sim-draft', SAVED = 'ingobility-sim-saved';
let S = null;                  // view state (module scope, rebuilt on each render)

// ------------------------------------------------------------------ helpers
const hhmm = s => (s == null || s === '' ? '' : `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`);
function parseT(v) {
  const m = String(v || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  return h < 30 && mi < 60 ? h * 3600 + mi * 60 : null;
}
const eur = (v, d = 0) => (v == null || !Number.isFinite(v) ? null : new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR', maximumFractionDigits: d, minimumFractionDigits: d }).format(v));
const uid = () => Math.random().toString(36).slice(2, 9);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
const relPct = (b, s) => (b > 0 ? ((s - b) * 100) / b : null);

function pip(lon, lat, geo) {          // point in municipality polygon -> feature properties
  if (!geo) return null;
  const inRing = (ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (((yi > lat) !== (yj > lat)) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  for (const f of geo.features) {
    const g = f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) if (inRing(poly[0]) && !poly.slice(1).some(inRing)) return f.properties;
  }
  return null;
}

function defaultCost(meta) {
  const d = meta.operating_days;
  return { model: 'km', eurPerKm: '', eurPerHour: '', deadheadPct: '', extraAnnual: '', infraOnce: '', infraAnnual: '', budget: '',
    days: { werktag: d.werktag, samstag: d.samstag, sonntag: d.sonntag }, lowPct: 20, highPct: 20 };
}
function newScenario(meta) {
  return { name: t('sim.defaultName'), day: 'werktag', minDep: 1, radii: 'nvp', kreis: '', gem: '', measures: [], cost: defaultCost(meta), caseId: '' };
}

// UI measure -> engine measure
function toEngine(m) {
  if (m.type === 'stop') return { type: 'stop', active: m.active, x: m.x, y: m.y, inside: m.inside, city: m.city, mode: m.mode, name: m.name,
    dep: { werktag: +m.dep.werktag || 0, samstag: +m.dep.samstag || 0, sonntag: +m.dep.sonntag || 0 }, nvz: +m.nvz || 0, ndir: +m.ndir || 1, radius: m.radius === '' ? null : +m.radius, uid: m.uid };
  const base = { type: m.type, active: m.active && !m.invalid, day: m.day, uid: m.uid };
  const pats = m.type === 'weekend' && m.both && m.twin != null ? [m.pattern, m.twin] : [m.pattern];
  if (m.type === 'hours') return { ...base, patterns: pats, first: m.first, last: m.last, headway: +m.headway || 60 };
  return { ...base, patterns: pats, from: m.from, to: m.to, ...(m.mode === 'headway' ? { headway: +m.headway } : { trips: +m.trips }) };
}
function engineScenario(sc) { return { measures: sc.measures.map(toEngine) }; }
function payload(sc, extra = {}) {
  const k = sc.gem ? -1 : sc.kreis ? S.pkg.kreise.indexOf(sc.kreis) : -1;
  const g = sc.gem ? S.pkg.gemeinden.indexOf(sc.gem) : -1;
  return { scenario: engineScenario(sc), day: sc.day, minDep: sc.minDep, radii: sc.radii, scope: { k, g }, cost: { ...sc.cost }, ...extra };
}

// ------------------------------------------------------------------ patterns
function patternLabel(p) {
  const n = d => p.starts[d].length;
  return `→ ${p.headsign || '?'} · ${p.halts.length} ${t('sim.halts')} · ${t('dayShort.werktag')} ${n('werktag')} / ${t('dayShort.samstag')} ${n('samstag')} / ${t('dayShort.sonntag')} ${n('sonntag')}`;
}
// Lines on offer for the chosen area. With a municipality chosen, each line carries the number of its stops
// in that municipality (all directions and variants, each stop once) and the lines come in that order, so
// the line that serves the municipality most is offered first. Only the order and the label change.
function routeOptions(sc) {
  const pkg = S.pkg, h = pkg.halts;
  const kIdx = sc.kreis ? pkg.kreise.indexOf(sc.kreis) : -1, gIdx = sc.gem ? pkg.gemeinden.indexOf(sc.gem) : -1;
  const routes = new Map();
  for (const p of pkg.patterns) {
    if (p.rail) continue;
    if (kIdx >= 0 && !p.halts.some(i => h.k[i] === kIdx)) continue;
    if (gIdx >= 0 && !p.halts.some(i => h.g[i] === gIdx)) continue;
    if (!routes.has(p.route)) routes.set(p.route, { route: p.route, line: p.line, agency: p.agency, stops: new Set() });
    if (gIdx >= 0) p.halts.forEach(i => { if (h.g[i] === gIdx) routes.get(p.route).stops.add(i); });
  }
  const byLine = (a, b) => String(a.line).localeCompare(String(b.line), 'de', { numeric: true });
  return [...routes.values()].map(({ stops, ...r }) => (gIdx >= 0 ? { ...r, inGem: stops.size } : r))
    .sort((a, b) => (gIdx >= 0 ? b.inGem - a.inGem : 0) || byLine(a, b));
}
const routeLabel = r => `${esc(r.line)}${r.inGem != null ? ` · ${t(r.inGem === 1 ? 'sim.route.inGem1' : 'sim.route.inGem', { n: fmt(r.inGem) })}` : ''} · ${esc(r.agency || '')}`;
const patternsOf = route => S.pkg.patterns.filter(p => p.route === route && !p.rail);
function twinOf(p) {
  const c = S.pkg.patterns.filter(q => q.route === p.route && q.dir !== p.dir && !q.rail);
  return c.sort((a, b) => b.starts.werktag.length - a.starts.werktag.length || a.id - b.id)[0] || null;
}

// ------------------------------------------------------------------ stable references
// Measures reference route variants by a stable key (route, direction, stop
// sequence). Numeric ids are positions in one export and may change with new
// timetable data, so a saved scenario is never applied to another line.
function setPattern(m, id) { const p = S.pkg.patterns[id]; m.pattern = p ? p.id : null; m.patternKey = p ? p.key : null; if (p) m.route = p.route; delete m.invalid; }
function setTwin(m, p) { m.twin = p ? p.id : null; m.twinKey = p ? p.key : null; if (!p) m.both = false; }
function resolveScenario(sc, sameData) {
  for (const m of sc.measures) {
    if (m.type === 'stop') continue;
    delete m.invalid;
    for (const [idF, keyF] of [['pattern', 'patternKey'], ['twin', 'twinKey']]) {
      if (idF === 'twin' && !(m.type === 'weekend' && m.both)) continue;
      let p = m[keyF] ? S.byKey.get(m[keyF]) : null;
      if (!p && !m[keyF] && sameData && Number.isInteger(m[idF])) p = S.pkg.patterns[m[idF]] || null;   // legacy entry, same data
      if (p) { m[idF] = p.id; m[keyF] = p.key; if (idF === 'pattern') m.route = p.route; }
      else { m.invalid = 'pattern_missing'; m.active = false; }
    }
  }
  return sc;
}
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const MAXT = 30 * 3600 - 1;
function sanitizeCost(c) {
  if (!c || typeof c !== 'object' || !['km', 'hour', 'combined'].includes(c.model)) return null;
  const n = v => (v === '' || v == null ? '' : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : undefined);
  const out = { model: c.model, days: {}, lowPct: isNum(Number(c.lowPct), 0, 99) ? Number(c.lowPct) : 20, highPct: isNum(Number(c.highPct), 0, 500) ? Number(c.highPct) : 20 };
  for (const f of ['eurPerKm', 'eurPerHour', 'deadheadPct', 'extraAnnual', 'infraOnce', 'infraAnnual', 'budget']) { const v = n(c[f]); if (v === undefined) return null; out[f] = v; }
  for (const d of DAYS) { const v = n(c.days?.[d]); if (v === undefined || (v !== '' && v > 366)) return null; out.days[d] = v; }
  return out;
}
function sanitizeMeasure(m) {
  if (!m || typeof m !== 'object') return null;
  const base = { uid: uid(), active: m.active !== false };
  if (m.type === 'stop') {
    if (!isNum(m.lat, 47, 50) || !isNum(m.lon, 10, 13) || !['bus', 'rail'].includes(m.mode) || ![1, 2].includes(Number(m.ndir))) return null;
    const dep = {};
    for (const d of DAYS) { if (!Number.isInteger(m.dep?.[d]) || m.dep[d] < 0 || m.dep[d] > 2000) return null; dep[d] = m.dep[d]; }
    if (!Number.isInteger(m.nvz) || m.nvz < 0 || m.nvz > dep.werktag) return null;
    if (!(m.radius === '' || m.radius == null || isNum(Number(m.radius), 50, 3000))) return null;
    const x = { ...base, type: 'stop', name: String(m.name || '').slice(0, 60), mode: m.mode, radius: m.radius == null || m.radius === '' ? '' : Number(m.radius), dep, nvz: m.nvz, ndir: Number(m.ndir) };
    setStopPos(x, m.lat, m.lon);          // position, municipality and area type are recomputed, never taken from the file
    return x;
  }
  if (!['freq', 'weekend', 'hours'].includes(m.type)) return null;
  if (!(m.type === 'weekend' ? ['samstag', 'sonntag'] : DAYS).includes(m.day)) return null;
  const x = { ...base, type: m.type, day: m.day, patternKey: typeof m.patternKey === 'string' ? m.patternKey : null,
    pattern: Number.isInteger(m.pattern) ? m.pattern : null, route: typeof m.route === 'string' ? m.route : null };
  if (!x.patternKey && x.pattern == null) return null;
  if (m.type === 'hours') {
    const tt = v => (v == null || v === '' ? null : isNum(v, 0, MAXT) ? v : undefined);
    const first = tt(m.first), last = tt(m.last);
    if (first === undefined || last === undefined || (first == null && last == null) || !isNum(Number(m.headway), 5, 240)) return null;
    return { ...x, first, last, headway: Number(m.headway) };
  }
  if (!isNum(m.from, 0, MAXT) || !isNum(m.to, 0, MAXT) || m.to <= m.from) return null;
  const mode = m.mode === 'headway' ? 'headway' : 'trips';
  const trips = Number(m.trips ?? 0), headway = Number(m.headway ?? 30);
  if (mode === 'headway' ? !isNum(headway, 5, 240) : !(Number.isInteger(trips) && trips >= 0 && trips <= 200)) return null;
  const out = { ...x, from: m.from, to: m.to, mode, trips: Number.isInteger(trips) ? trips : 0, headway: isNum(headway, 5, 240) ? headway : 30 };
  if (m.type === 'weekend') { out.both = !!m.both; out.twinKey = typeof m.twinKey === 'string' ? m.twinKey : null; out.twin = Number.isInteger(m.twin) ? m.twin : null; }
  return out;
}
// imported or stored scenario -> clean copy, or null if anything is invalid or contradictory
function sanitizeEntry(e) {
  if (!e || typeof e !== 'object' || typeof e.name !== 'string' || !e.sc || typeof e.sc !== 'object') return null;
  const s = e.sc, pkg = S.pkg;
  if (!DAYS.includes(s.day) || ![1, 3, 6].includes(s.minDep) || !['nvp', 'mild'].includes(s.radii)) return null;
  if ((s.kreis && !pkg.kreise.includes(s.kreis)) || (s.gem && !pkg.gemeinden.includes(s.gem))) return null;
  if (s.gem && s.kreis && s.gem.slice(0, 5) !== s.kreis) return null;
  if (!Array.isArray(s.measures) || s.measures.length > 50) return null;
  const measures = [];
  for (const m of s.measures) { const x = sanitizeMeasure(m); if (!x) return null; measures.push(x); }
  const cost = sanitizeCost(s.cost);
  if (!cost) return null;
  return { name: e.name.slice(0, 120), savedAt: typeof e.savedAt === 'string' ? e.savedAt : new Date().toISOString(),
    model_version: String(e.model_version || ''), data_hash: String(e.data_hash || ''),
    sc: { name: String(s.name || e.name).slice(0, 120), day: s.day, minDep: s.minDep, radii: s.radii, kreis: s.kreis || '', gem: s.gem || '',
      measures, cost, caseId: (pkg.cases || []).some(c => c.id === s.caseId) ? s.caseId : '' } };
}

// ------------------------------------------------------------------ measure summary / defaults
function measureSummary(m) {
  if (m.invalid) return `<span class="neg">${t('sim.m.invalid')}</span>`;
  const p = m.pattern != null ? S.pkg.patterns[m.pattern] : null;
  const line = p ? `${t('col.line')} ${esc(p.line)} → ${esc(p.headsign || '')}` : '';
  if (m.type === 'stop') return `${esc(m.name || t('sim.stop.unnamed'))} · ${t(`sim.mode.${m.mode}`)} · ${t('dayShort.werktag')} ${m.dep.werktag}/${t('dayShort.samstag')} ${m.dep.samstag}/${t('dayShort.sonntag')} ${m.dep.sonntag}`;
  if (m.type === 'hours') return `${line} · ${t(`day.${m.day}`)} · ${m.first != null ? `${t('sim.hours.first')} ${hhmm(m.first)}` : ''} ${m.last != null ? `${t('sim.hours.last')} ${hhmm(m.last)}` : ''}`;
  const amt = m.mode === 'headway' ? t('sim.everyMin', { n: m.headway }) : t('sim.nTrips', { n: m.trips });
  return `${line}${m.type === 'weekend' && m.both ? ` (${t('sim.bothDirs')})` : ''} · ${t(`day.${m.day}`)} ${hhmm(m.from)}–${hhmm(m.to)} · ${amt}`;
}
function newMeasure(type) {
  const sc = S.sc;
  const r = routeOptions(sc)[0];
  const p = r ? patternsOf(r.route).sort((a, b) => b.starts.werktag.length - a.starts.werktag.length)[0] : null;
  const base = { uid: uid(), type, active: true, route: r?.route, pattern: p?.id ?? null, patternKey: p?.key ?? null };
  if (type === 'freq') return { ...base, day: 'werktag', from: 6 * 3600, to: 20 * 3600, mode: 'headway', headway: 30, trips: 4 };
  if (type === 'weekend') { const tw = p ? twinOf(p) : null; return { ...base, day: 'sonntag', from: 8 * 3600, to: 20 * 3600, mode: 'trips', trips: 6, headway: 120, both: !!tw, twin: tw?.id ?? null, twinKey: tw?.key ?? null }; }
  if (type === 'hours') return { ...base, day: 'werktag', first: null, last: 23 * 3600, headway: 60 };
  return { uid: uid(), type: 'stop', active: true, name: '', lat: null, lon: null, x: null, y: null, mode: 'bus', radius: '', dep: { werktag: 20, samstag: 0, sonntag: 0 }, nvz: 16, ndir: 2, inside: null, city: false };
}

// ------------------------------------------------------------------ render
export async function render(root) {
  root.innerHTML = `
    ${pageHeader({ title: t('sim.title'), sub: t('sim.sub'), right: `<button type="button" class="btn sm" id="simMethodBtn">${icon('book', 'sm')}${t('sim.method.open')}</button>` })}
    <div class="sim-banner-status" role="status">${icon('flask')}<b>${t('sim.status')}</b><span>${t('sim.statusX')}</span></div>
    <div id="simIntro"></div>
    <div class="sim-layout">
      <aside class="sim-config card" id="simConfig" aria-label="${esc(t('sim.config'))}"><div class="card-b">${'<div class="skel skel-line"></div>'.repeat(8)}</div></aside>
      <div class="sim-main stack">
        <div id="simToast" aria-live="polite"></div>
        <div id="simNotes"></div>
        <div class="kpis compact sim-kpis" id="simKpis" tabindex="-1">${'<article class="card kpi"><div class="skel skel-line"></div><div class="skel skel-line"></div></article>'.repeat(6)}</div>
        ${card({ title: t('sim.map.t'), sub: t('sim.map.s'), info: t('sim.map.tip'), fs: true, bodyCls: 'flush', badges: dtype('szen'), acts: `<div class="seg" role="group" id="simInd"></div>`,
          body: `<div class="sim-maps"><div class="sim-map-col"><div class="sim-map-h">${t('sim.map.base')}</div><div id="simMapA"><div class="map h440" role="img" aria-label="${esc(t('sim.map.aria.base'))}"></div></div></div>
            <div class="sim-map-col"><div class="sim-map-h">${t('sim.map.scen')} <span id="simPlaceHint" class="badge info" hidden>${t('sim.stop.placeHint')}</span></div><div id="simMapB"><div class="map h440" role="img" aria-label="${esc(t('sim.map.aria.scen'))}"></div></div></div></div>
            <div class="sim-legend" id="simLegend"></div>` })}
        <div class="card"><div class="tabs-bar" role="tablist" id="simTabs" aria-label="${esc(t('sim.tabs'))}"></div><div id="simTab" class="card-b"></div></div>
      </div>
    </div>`;
  document.getElementById('simMethodBtn').addEventListener('click', methodModal);
  const url = D.meta.simulator;
  if (!url) { root.querySelector('.sim-layout').innerHTML = callout(t('sim.err.noPackage'), 'warn', 'alert'); return; }
  const navAt = navId();   // an outdated simulator render must not replace the module state of the current one
  try {
    const [pkg, geo] = await Promise.all([loadSim(url), loadGeo()]);
    if (!isCurrent(navAt)) return;
    if (!pkg) { root.querySelector('.sim-layout').innerHTML = loadError(url); return; }
    const client = createSimClient(pkg);
    S = { pkg, geo, client, sc: null, sel: null, res: null, indicator: 'day', tab: 'impact', parts: null, cmp: {}, busy: false,
      byKey: new Map(pkg.patterns.map(p => [p.key, p])) };
    const draft = store.get(DRAFT, null);
    const clean = draft ? sanitizeEntry({ name: 'draft', data_hash: draft.version, sc: draft.sc }) : null;
    S.sc = clean ? resolveScenario(clean.sc, draft.version === pkg.meta.data_hash) : newScenario(pkg.meta);
    S.staleDraft = !!(clean && draft.version !== pkg.meta.data_hash);
    S.maps = new SimMaps(document.getElementById('simMapA'), document.getElementById('simMapB'), {
      pkg, geo, fit: fitView, scopeHalt: null,
      onPlace: (lat, lon) => { const m = S.sc.measures.find(x => x.uid === S.sel); if (m && m.type === 'stop') { setStopPos(m, lat, lon); S.placing = false; S.maps.setPlacing(false); renderConfig(); recalc(); } },
      onHalt: () => {},
    });
    await client.init();
    if (!isCurrent(navAt)) { client.terminate(); return; }
    renderConfig(); renderTabs(); recalc(true);
  } catch (e) {
    if (!isCurrent(navAt)) return;
    S?.client?.terminate();
    root.querySelector('.sim-layout').innerHTML = callout(`${t('sim.err.load')} (${esc(e.message)})`, 'warn', 'alert');
  }
}
export function destroy() { clearTimeout(timer); S?.client?.terminate(); S = null; }

function fitView() {
  const pkg = S.pkg, h = pkg.halts, sc = S.sc;
  const k = sc.kreis ? pkg.kreise.indexOf(sc.kreis) : -1, g = sc.gem ? pkg.gemeinden.indexOf(sc.gem) : -1;
  let idx = [...h.lat.keys()].filter(i => (g >= 0 ? h.g[i] === g : k >= 0 ? h.k[i] === k : true));
  if (!idx.length) idx = [...h.lat.keys()];
  const la = idx.map(i => h.lat[i]), lo = idx.map(i => h.lon[i]);
  const s = Math.min(...la), n = Math.max(...la), w = Math.min(...lo), e = Math.max(...lo);
  const el = document.querySelector('#simMapA .map');
  const W = el?.clientWidth || 600, H = el?.clientHeight || 440;
  const y = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const z = Math.log2(Math.min((W * 0.88) / (512 * Math.max(e - w, 0.01) / 360), (H * 0.86) / (512 * Math.max(y(n) - y(s), 0.004) / (2 * Math.PI))));
  return { center: { lat: (s + n) / 2, lon: (w + e) / 2 }, zoom: Math.max(7, Math.min(14, z)), rev: uid() };
}

function setStopPos(m, lat, lon) {
  m.lat = Math.round(lat * 1e6) / 1e6; m.lon = Math.round(lon * 1e6) / 1e6;
  const u = toUtm32(m.lat, m.lon); m.x = u.x; m.y = u.y;
  const f = pip(m.lon, m.lat, S.geo);
  m.inside = !!f; m.ags = f ? f.ags : null; m.city = !!f && f.kreis === S.pkg.meta.city_kreis;
}

// ------------------------------------------------------------------ config panel
function renderConfig() {
  const sc = S.sc, pkg = S.pkg;
  const el = document.getElementById('simConfig');
  if (!el) return;
  const kOpts = pkg.kreise.map(k => `<option value="${k}" ${sc.kreis === k ? 'selected' : ''}>${esc(kreisName(k))}</option>`).join('');
  const gems = (D.gemeinden || []).filter(g => !sc.kreis || g.kreis === sc.kreis).sort((a, b) => a.gemeinde.localeCompare(b.gemeinde, 'de'));
  const cases = pkg.cases || [];
  el.innerHTML = `<div class="card-b sim-cfg">
    <section><label class="sim-lbl" for="simName">${t('sim.name')}</label><input id="simName" class="input w100" value="${esc(sc.name)}" maxlength="80"></section>
    ${cases.length ? `<section><label class="sim-lbl" for="simCase">${t('sim.case.pick')} ${tip(t('sim.case.tip'))}</label><select id="simCase" class="select w100"><option value="">${t('sim.case.none')}</option>${cases.map(c => `<option value="${c.id}" ${sc.caseId === c.id ? 'selected' : ''}>${esc(t(`sim.case.${c.id}.t`, { gemeinde: c.gemeinde || '' }))}</option>`).join('')}</select></section>` : ''}
    <section class="sim-stack"><div><label class="sim-lbl" for="simKreis">${t('sim.scope')}</label><select id="simKreis" class="select w100"><option value="">${t('flt.allKreise')}</option>${kOpts}</select></div>
      <div><label class="sim-lbl" for="simGem">${t('col.gem')}</label><select id="simGem" class="select w100"><option value="">${t('hs.allGem')}</option>${gems.map(g => `<option value="${g.ags}" ${sc.gem === g.ags ? 'selected' : ''}>${esc(g.gemeinde)}</option>`).join('')}</select></div></section>
    <section><span class="sim-lbl">${t('sim.day')} ${tip(t('sim.day.tip'))}</span><div class="seg w100" role="group" id="simDay">${DAYS.map(d => `<button type="button" data-v="${d}" aria-pressed="${sc.day === d}">${t(`day.${d}`)}</button>`).join('')}</div></section>
    <section class="sim-row2"><div><label class="sim-lbl" for="simMinDep">${t('sim.indicator')} ${tip(t('sim.indicator.tip'))}</label><select id="simMinDep" class="select w100">${[1, 3, 6].map(v => `<option value="${v}" ${sc.minDep === v ? 'selected' : ''}>${t('sim.minDep', { n: v })}</option>`).join('')}</select></div>
      <div><label class="sim-lbl" for="simRadii">${t('sim.radii')} ${tip(t('sim.radii.tip'))}</label><select id="simRadii" class="select w100"><option value="nvp" ${sc.radii === 'nvp' ? 'selected' : ''}>${t('sim.radii.nvp')}</option><option value="mild" ${sc.radii === 'mild' ? 'selected' : ''}>${t('sim.radii.mild')}</option></select></div></section>
    <section><div class="sim-sec-h"><span>${t('sim.measures')} (${sc.measures.length})</span></div>
      <div class="sim-measures">${sc.measures.length ? sc.measures.map((m, i) => `<div class="sim-m ${m.uid === S.sel ? 'sel' : ''} ${m.active ? '' : 'off'}" data-uid="${m.uid}">
        <label class="sim-m-on" title="${esc(t('sim.m.active'))}"><input type="checkbox" data-act="toggle" ${m.active ? 'checked' : ''} aria-label="${esc(t('sim.m.active'))}"></label>
        <button type="button" class="sim-m-body" data-act="edit"><b>${i + 1}. ${t(`sim.type.${m.type}`)}</b><span>${measureSummary(m)}</span></button>
        <div class="sim-m-acts"><button type="button" class="btn icon sm ghost" data-act="dup" title="${esc(t('sim.m.dup'))}" aria-label="${esc(t('sim.m.dup'))}">${icon('layers', 'sm')}</button>
        <button type="button" class="btn icon sm ghost" data-act="del" title="${esc(t('sim.m.del'))}" aria-label="${esc(t('sim.m.del'))}">${icon('x', 'sm')}</button></div></div>`).join('') : `<p class="note">${t('sim.m.empty')}</p>`}</div>
      <div class="sim-add">${['freq', 'weekend', 'hours', 'stop'].map(ty => `<button type="button" class="btn sm" data-add="${ty}">${icon(ty === 'stop' ? 'pin' : ty === 'hours' ? 'clock' : ty === 'weekend' ? 'calendar' : 'route', 'sm')}${t(`sim.type.${ty}`)}</button>`).join('')}</div>
      <p class="note" id="simNoNewLine">${t('sim.noNewLine')}</p>
    </section>
    <section id="simEditor">${editorHtml()}</section>
    <section>${costHtml()}</section>
    <section class="sim-btns">
      <button type="button" class="btn primary" id="simRun">${icon('activity', 'sm')}${t('sim.run')}</button>
      <button type="button" class="btn" id="simReset">${icon('reset', 'sm')}${t('sim.reset')}</button>
      <button type="button" class="btn" id="simSave">${icon('download', 'sm')}${t('sim.save')}</button>
    </section>
  </div>`;
  bindConfig(el);
}

function editorHtml() {
  const m = S.sc.measures.find(x => x.uid === S.sel);
  if (!m) return '';
  const pkg = S.pkg;
  const head = `<div class="sim-sec-h"><span>${t('sim.edit')}: ${t(`sim.type.${m.type}`)}</span>${tip(t(`sim.type.${m.type}.tip`))}</div>`;
  if (m.type === 'stop') {
    return `${head}<div class="sim-form">
      <label>${t('sim.stop.name')}<input class="input" data-f="name" value="${esc(m.name)}" maxlength="60"></label>
      <div class="sim-row2"><label>${t('sim.stop.lat')}<input class="input" data-f="lat" inputmode="decimal" value="${m.lat ?? ''}"></label><label>${t('sim.stop.lon')}<input class="input" data-f="lon" inputmode="decimal" value="${m.lon ?? ''}"></label></div>
      <button type="button" class="btn sm ${S.placing ? 'primary' : ''}" data-act="place">${icon('pin', 'sm')}${S.placing ? t('sim.stop.placing') : t('sim.stop.place')}</button>
      ${m.lat != null ? `<p class="note">${m.inside ? `${t('sim.stop.in')}: <b>${esc((D.gemeinden || []).find(g => g.ags === m.ags)?.gemeinde || m.ags)}</b> · ${m.city ? t('sim.stop.city') : t('sim.stop.rural')}` : `<span class="neg">${t('sim.stop.outside')}</span>`}</p>` : ''}
      <div class="sim-row2"><label>${t('sim.stop.mode')}<select class="select" data-f="mode"><option value="bus" ${m.mode === 'bus' ? 'selected' : ''}>${t('sim.mode.bus')}</option><option value="rail" ${m.mode === 'rail' ? 'selected' : ''}>${t('sim.mode.rail')}</option></select></label>
        <label>${t('sim.stop.radius')} ${tip(t('sim.stop.radius.tip'))}<input class="input" data-f="radius" inputmode="numeric" placeholder="${t('sim.stop.radiusMethod')}" value="${esc(m.radius)}"></label></div>
      <div class="sim-sec-h"><span>${t('sim.stop.service')}</span>${tip(t('sim.stop.service.tip'))}</div>
      <div class="sim-row3">${DAYS.map(d => `<label>${t(`dayShort.${d}`)}<input class="input" data-f="dep.${d}" inputmode="numeric" value="${m.dep[d]}"></label>`).join('')}</div>
      <div class="sim-row2"><label>${t('sim.stop.nvz')}<input class="input" data-f="nvz" inputmode="numeric" value="${m.nvz}"></label><label>${t('sim.stop.ndir')}<select class="select" data-f="ndir"><option value="1" ${+m.ndir === 1 ? 'selected' : ''}>1</option><option value="2" ${+m.ndir === 2 ? 'selected' : ''}>2</option></select></label></div>
      ${callout(t('sim.stop.caveat'), 'neutral', 'info')}</div>`;
  }
  const routes = routeOptions(S.sc);
  if (m.route && !routes.some(r => r.route === m.route)) { const p0 = pkg.patterns[m.pattern]; if (p0) routes.unshift({ route: p0.route, line: p0.line, agency: p0.agency }); }
  const pats = m.route ? patternsOf(m.route) : [];
  const dayOpts = (m.type === 'weekend' ? ['samstag', 'sonntag'] : DAYS).map(d => `<option value="${d}" ${m.day === d ? 'selected' : ''}>${t(`day.${d}`)}</option>`).join('');
  const p = pkg.patterns[m.pattern];
  const tw = m.type === 'weekend' && p ? twinOf(p) : null;
  const timing = m.type === 'hours'
    ? `<div class="sim-row3"><label>${t('sim.hours.first')}<input class="input" data-f="first" placeholder="hh:mm" value="${hhmm(m.first)}"></label><label>${t('sim.hours.last')}<input class="input" data-f="last" placeholder="hh:mm" value="${hhmm(m.last)}"></label><label>${t('sim.headway')}<input class="input" data-f="headway" inputmode="numeric" value="${m.headway}"></label></div>
       ${p ? `<p class="note">${t('sim.hours.now', { first: hhmm(p.starts[m.day][0]), last: hhmm(p.starts[m.day][p.starts[m.day].length - 1]) })}</p>` : ''}`
    : `<div class="sim-row2"><label>${t('sim.from')}<input class="input" data-f="from" placeholder="hh:mm" value="${hhmm(m.from)}"></label><label>${t('sim.to')}<input class="input" data-f="to" placeholder="hh:mm" value="${hhmm(m.to)}"></label></div>
       <div class="seg w100" role="group" data-seg-f="mode"><button type="button" data-v="trips" aria-pressed="${m.mode !== 'headway'}">${t('sim.mode.trips')}</button><button type="button" data-v="headway" aria-pressed="${m.mode === 'headway'}">${t('sim.mode.headway')}</button></div>
       ${m.mode === 'headway'
    ? `<label>${t('sim.headway')}<select class="select" data-f="headwaySel">${[15, 20, 30, 60, 120].map(v => `<option value="${v}" ${+m.headway === v ? 'selected' : ''}>${v} min</option>`).join('')}<option value="custom" ${[15, 20, 30, 60, 120].includes(+m.headway) ? '' : 'selected'}>${t('sim.custom')}</option></select></label>
           ${[15, 20, 30, 60, 120].includes(+m.headway) ? '' : `<label>${t('sim.headwayCustom')}<input class="input" data-f="headway" inputmode="numeric" value="${m.headway}"></label>`}`
    : `<label>${t('sim.trips')}<input class="input" data-f="trips" inputmode="numeric" value="${m.trips}"></label>`}`;
  return `${head}<div class="sim-form">
    <label>${t('col.line')}${S.sc.gem ? ` ${tip(t('sim.route.order'))}` : ''}<select class="select" data-f="route">${routes.map(r => `<option value="${esc(r.route)}" ${m.route === r.route ? 'selected' : ''}>${routeLabel(r)}</option>`).join('')}</select></label>
    <label>${t('sim.pattern')} ${tip(t('sim.pattern.tip'))}<select class="select" data-f="pattern">${pats.map(q => `<option value="${q.id}" ${m.pattern === q.id ? 'selected' : ''}>${esc(patternLabel(q))}</option>`).join('')}</select></label>
    ${p ? `<p class="note">${t('sim.pattern.info', { km: fmt(p.km, 1), min: fmt(p.dur / 60) })}${p.km_complete ? '' : ` <span class="badge warn">${t('sim.kmLower')}</span>`}</p>` : ''}
    ${m.type === 'weekend' ? `<label class="check"><input type="checkbox" data-f="both" ${m.both ? 'checked' : ''} ${tw ? '' : 'disabled'}>${t('sim.bothDirs')}${tw ? ` (→ ${esc(tw.headsign || '')})` : ''}</label>` : ''}
    <label>${t('sim.day')}<select class="select" data-f="day">${dayOpts}</select></label>
    ${timing}
  </div>`;
}

function costHtml() {
  const c = S.sc.cost, d = S.pkg.meta.operating_days;
  const num = (f, v, ph = '') => `<input class="input" data-c="${f}" inputmode="decimal" value="${esc(v)}" placeholder="${esc(ph)}">`;
  return `<details class="sim-cost" ${S.costOpen ? 'open' : ''}><summary><span>${t('sim.cost.t')}</span>${dtype('ann')}</summary>
    <p class="note">${t('sim.cost.intro')}</p>
    <label>${t('sim.cost.model')} ${tip(t('sim.cost.model.tip'))}<select class="select" data-c="model">${['km', 'hour', 'combined'].map(v => `<option value="${v}" ${c.model === v ? 'selected' : ''}>${t(`sim.cost.model.${v}`)}</option>`).join('')}</select></label>
    <div class="sim-row2"><label>${t('sim.cost.perKm')}${num('eurPerKm', c.eurPerKm, t('sim.cost.enter'))}</label><label>${t('sim.cost.perHour')}${num('eurPerHour', c.eurPerHour, t('sim.cost.enter'))}</label></div>
    <div class="sim-sec-h"><span>${t('sim.cost.days')}</span>${tip(t('sim.cost.days.tip', { year: d.jahr, rule: d.regel }))}</div>
    <div class="sim-row3">${DAYS.map(x => `<label>${t(`dayShort.${x}`)}<input class="input" data-c="days.${x}" inputmode="numeric" value="${esc(c.days[x])}"></label>`).join('')}</div>
    <div class="sim-row2"><label>${t('sim.cost.deadhead')} ${tip(t('sim.cost.deadhead.tip'))}${num('deadheadPct', c.deadheadPct, '0')}</label><label>${t('sim.cost.extraAnnual')}${num('extraAnnual', c.extraAnnual, '0')}</label></div>
    <div class="sim-row2"><label>${t('sim.cost.infraOnce')}${num('infraOnce', c.infraOnce, '0')}</label><label>${t('sim.cost.infraAnnual')}${num('infraAnnual', c.infraAnnual, '0')}</label></div>
    <label>${t('sim.cost.budget')}${num('budget', c.budget, t('sim.cost.optional'))}</label>
    <p class="note">${t('sim.cost.excluded')}</p></details>`;
}

function bindConfig(el) {
  const sc = S.sc;
  const changed = (rerender = true, recompute = true) => { persist(); if (rerender) renderConfig(); if (recompute) recalc(); };
  el.querySelector('#simName').addEventListener('change', e => { sc.name = e.target.value.trim() || t('sim.defaultName'); persist(); });
  el.querySelector('#simCase')?.addEventListener('change', e => loadCase(e.target.value));
  el.querySelector('#simKreis').addEventListener('change', e => { sc.kreis = e.target.value; sc.gem = ''; S.maps.view = null; changed(); });
  el.querySelector('#simGem').addEventListener('change', e => { sc.gem = e.target.value; if (sc.gem) sc.kreis = sc.gem.slice(0, 5); S.maps.view = null; changed(); });
  el.querySelector('#simDay').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) { sc.day = b.dataset.v; changed(); } });
  el.querySelector('#simMinDep').addEventListener('change', e => { sc.minDep = +e.target.value; changed(false); });
  el.querySelector('#simRadii').addEventListener('change', e => { sc.radii = e.target.value; changed(false); });
  el.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
    const m = newMeasure(b.dataset.add);
    if (m.type !== 'stop' && m.pattern == null) { notify(t('sim.err.noPattern'), 'warn'); return; }
    sc.measures.push(m); S.sel = m.uid; if (m.type === 'stop') { S.placing = true; S.maps.setPlacing(true); }
    changed(true, m.type !== 'stop');
  }));
  el.querySelectorAll('.sim-m').forEach(row => {
    const m = sc.measures.find(x => x.uid === row.dataset.uid);
    row.addEventListener('click', e => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'toggle') { if (m.invalid) { notify(t('sim.m.invalid'), 'warn'); renderConfig(); return; } m.active = e.target.checked; changed(true); }
      else if (a === 'edit') { S.sel = S.sel === m.uid ? null : m.uid; renderConfig(); }
      else if (a === 'dup') { const c = JSON.parse(JSON.stringify(m)); c.uid = uid(); sc.measures.splice(sc.measures.indexOf(m) + 1, 0, c); S.sel = c.uid; changed(); }
      else if (a === 'del') { sc.measures.splice(sc.measures.indexOf(m), 1); if (S.sel === m.uid) S.sel = null; changed(); }
    });
  });
  const ed = el.querySelector('#simEditor');
  const m = sc.measures.find(x => x.uid === S.sel);
  if (m) {
    ed.querySelectorAll('[data-f]').forEach(inp => inp.addEventListener('change', () => {
      const f = inp.dataset.f, v = inp.type === 'checkbox' ? inp.checked : inp.value;
      let err = null;
      if (f === 'route') { const ps = patternsOf(v).sort((a, b) => b.starts.werktag.length - a.starts.werktag.length); setPattern(m, ps[0]?.id); m.route = v; const tw = ps[0] ? twinOf(ps[0]) : null; const both = m.both; setTwin(m, tw); m.both = both && !!tw; }
      else if (f === 'pattern') { setPattern(m, +v); const tw = twinOf(S.pkg.patterns[m.pattern]); const both = m.both; setTwin(m, tw); m.both = both && !!tw; }
      else if (f === 'both') m.both = v;
      else if (f === 'day') m.day = v;
      else if (f === 'from' || f === 'to' || f === 'first' || f === 'last') {
        const s = v === '' && (f === 'first' || f === 'last') ? null : parseT(v);
        if (v !== '' && s == null) err = t('sim.err.time'); else m[f] = s;
      } else if (f === 'trips') { const n = parseInt(v, 10); if (!(n >= 0 && n <= 200)) err = t('sim.err.trips'); else m.trips = n; }
      else if (f === 'headway') { const n = parseInt(v, 10); if (!(n >= 5 && n <= 240)) err = t('sim.err.headway'); else m.headway = n; }
      else if (f === 'headwaySel') { m.headway = v === 'custom' ? 45 : +v; }
      else if (f === 'name') m.name = v.trim();
      else if (f === 'lat' || f === 'lon') {
        const n = Number(String(v).replace(',', '.'));
        const lat = f === 'lat' ? n : m.lat, lon = f === 'lon' ? n : m.lon;
        if (!Number.isFinite(n)) err = t('sim.err.coord');
        else if (lat != null && lon != null) setStopPos(m, lat, lon); else m[f] = n;
      } else if (f === 'mode') m.mode = v;
      else if (f === 'radius') { const n = v === '' ? '' : parseInt(v, 10); if (n !== '' && !(n >= 50 && n <= 3000)) err = t('sim.err.radius'); else m.radius = n; }
      else if (f.startsWith('dep.')) { const n = parseInt(v, 10); if (!(n >= 0 && n <= 2000)) err = t('sim.err.dep'); else { m.dep[f.slice(4)] = n; if (f === 'dep.werktag' && m.nvz > n) m.nvz = n; } }
      else if (f === 'nvz') { const n = parseInt(v, 10); if (!(n >= 0 && n <= m.dep.werktag)) err = t('sim.err.nvz'); else m.nvz = n; }
      else if (f === 'ndir') m.ndir = +v;
      if (m.type !== 'stop' && m.from != null && m.to != null && m.to <= m.from) err = t('sim.err.window');
      if (err) { notify(err, 'warn'); inp.setAttribute('aria-invalid', 'true'); inp.focus(); return; }
      changed();
    }));
    ed.querySelector('[data-seg-f="mode"]')?.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) { m.mode = b.dataset.v; changed(); } });
    ed.querySelector('[data-act="place"]')?.addEventListener('click', () => { S.placing = !S.placing; S.maps.setPlacing(S.placing); document.getElementById('simPlaceHint').hidden = !S.placing; renderConfig(); });
  }
  el.querySelector('.sim-cost').addEventListener('toggle', e => { S.costOpen = e.target.open; });
  el.querySelectorAll('[data-c]').forEach(inp => inp.addEventListener('change', () => {
    const f = inp.dataset.c, v = inp.value.trim().replace(',', '.');
    if (f !== 'model' && v !== '' && !(Number(v) >= 0)) { notify(t('sim.err.cost'), 'warn'); inp.setAttribute('aria-invalid', 'true'); return; }
    if (f.startsWith('days.')) S.sc.cost.days[f.slice(5)] = v === '' ? '' : Math.round(Number(v));
    else S.sc.cost[f] = f === 'model' ? v : v === '' ? '' : Number(v);
    persist(); recalc();
  }));
  el.querySelector('#simRun').addEventListener('click', () => recalc(true));
  el.querySelector('#simReset').addEventListener('click', () => { S.sc = newScenario(S.pkg.meta); S.sel = null; S.placing = false; S.maps.view = null; persist(); renderConfig(); recalc(true); });
  el.querySelector('#simSave').addEventListener('click', saveScenario);
  document.getElementById('simPlaceHint').hidden = !S.placing;
}

function persist() { store.set(DRAFT, { version: S.pkg.meta.data_hash, sc: S.sc }); }
// short-lived messages (validation, import) have their own area, so a recalculation never hides them
function notify(msg, kind = '') { const n = document.getElementById('simToast'); if (n) { n.innerHTML = callout(esc(msg), kind, kind === 'warn' ? 'alert' : 'info'); setTimeout(() => { if (n.textContent.includes(msg)) n.innerHTML = ''; }, 6000); } }

function loadCase(id) {
  const c = (S.pkg.cases || []).find(x => x.id === id);
  if (!c) { S.sc.caseId = ''; persist(); renderConfig(); return; }
  const sc = newScenario(S.pkg.meta);
  sc.caseId = id; sc.name = t(`sim.case.${id}.t`, { gemeinde: c.gemeinde || '' }); sc.day = c.day;
  if (c.kreis) sc.kreis = c.kreis;
  if (c.ags) { sc.gem = c.ags; sc.kreis = c.ags.slice(0, 5); }
  const ms = c.measures;
  if (c.id === 'nd_sonntag' && ms.length) {
    const p = S.pkg.patterns[ms[0].pattern];
    const tw = ms[1] ? S.pkg.patterns[ms[1].pattern] : null;
    sc.measures.push({ uid: uid(), type: 'weekend', active: true, route: p.route, pattern: p.id, patternKey: p.key, twin: tw?.id ?? null, twinKey: tw?.key ?? null, both: !!tw, day: ms[0].day, from: ms[0].from, to: ms[0].to, mode: 'trips', trips: ms[0].trips, headway: 120 });
  } else {
    for (const x of ms) { const p = S.pkg.patterns[x.pattern]; sc.measures.push({ uid: uid(), type: 'freq', active: true, route: p.route, pattern: p.id, patternKey: p.key, day: x.day, from: x.from, to: x.to, mode: 'trips', trips: x.trips, headway: 30 }); }
  }
  S.indicator = c.day === 'werktag' ? 'adequate' : 'day';
  S.sc = sc; S.sel = null; S.maps.view = null; S.tab = 'case'; persist(); renderConfig(); renderTabs(); recalc(true);
}

// 4.0: without any measure 8 of 10 key figures would show only 0 or "–". The page then offers a start
// with two buttons instead: the example loads the existing case study nd_sonntag (only on click, never
// automatically; saved scenarios stay untouched), "own scenario" leads to the inputs.
const EXAMPLE = 'nd_sonntag';
const isEmpty = () => !S.sc.measures.length;
function renderIntro() {
  const el = document.getElementById('simIntro');
  if (!el) return;
  if (!isEmpty()) { el.innerHTML = ''; return; }
  const ex = (S.pkg.cases || []).find(c => c.id === EXAMPLE);
  el.innerHTML = `<section class="card sim-intro" aria-labelledby="simIntroH"><div class="card-b">
    <h2 id="simIntroH">${t('sim.intro.t')}</h2>
    <p>${ex ? t('sim.intro.x', { case: esc(t(`sim.case.${ex.id}.t`, { gemeinde: ex.gemeinde || '' })) }) : t('sim.intro.xOwn')}</p>
    <div class="sim-intro-acts">${ex ? `<button type="button" class="btn primary" id="simExample">${icon('play', 'sm')}${t('sim.intro.ex')}</button>` : ''}
      <button type="button" class="btn" id="simOwn">${icon('plus', 'sm')}${t('sim.intro.own')}</button></div>
    <p class="note">${t('sim.intro.keep')}</p></div></section>`;
  const exb = document.getElementById('simExample');
  if (exb) exb.addEventListener('click', () => { S.focusKpis = true; loadCase(EXAMPLE); });
  document.getElementById('simOwn').addEventListener('click', () => {
    const first = document.querySelector('#simConfig [data-add]') || document.getElementById('simName');
    if (!first) return;
    first.scrollIntoView({ block: 'center' });
    first.focus({ preventScroll: true });
  });
}

// ------------------------------------------------------------------ calculation
let timer = null;
function recalc(now = false) {
  clearTimeout(timer);
  timer = setTimeout(run, now ? 0 : 250);
}
async function run() {
  if (!S) return;
  const k = document.getElementById('simKpis');
  k?.classList.add('busy');
  try {
    const r = await S.client.request('evaluate', payload(S.sc));
    if (!r || !S) return;                      // superseded by a newer request
    S.res = r; S.parts = null;
    renderNotes(); renderIntro(); renderKpis(); renderMaps(); renderTab();
    if (S.focusKpis && !isEmpty()) {
      S.focusKpis = false;
      const kp = document.getElementById('simKpis');
      if (kp) { kp.scrollIntoView({ block: 'start' }); kp.focus({ preventScroll: true }); }
    }
  } catch (e) {
    notify(`${t('sim.err.calc')}: ${e.message}`, 'warn');
  } finally { k?.classList.remove('busy'); }
}

function renderNotes() {
  const r = S.res, n = [];
  if (S.staleDraft) n.push(callout(t('sim.note.stale'), 'warn', 'alert'));
  S.sc.measures.forEach((m, i) => { if (m.invalid) n.push(callout(t('sim.note.patternMissing', { n: i + 1 }), 'warn', 'alert')); });
  for (const e of r.res.errors) {
    if (e.errors.includes('duplicate')) n.push(callout(t('sim.note.duplicate', { n: e.measure + 1, of: e.of + 1 }), 'warn', 'alert'));
    else n.push(callout(t('sim.note.invalid', { n: e.measure + 1, err: e.errors.map(x => t(`sim.verr.${x}`)).join(', ') }), 'warn', 'alert'));
  }
  const trips = DAYS.reduce((a, d) => a + r.res.addTrips[d], 0);
  if (S.sc.kreis || S.sc.gem) n.push(callout(t('sim.note.scope', { scope: esc(scopeLabel(S.sc)) }), 'neutral', 'info'));
  if (trips > 0 && r.dayInd.newly === 0) n.push(callout(t('sim.note.noNew', { day: t(`day.${r.day}`) }), 'neutral', 'info'));
  if (r.res.kmUnknown > 0) n.push(callout(t('sim.note.kmUnknown', { n: r.res.kmUnknown }), 'warn', 'alert'));
  if (r.res.kmIncomplete) n.push(callout(t('sim.note.kmLower'), 'neutral', 'info'));
  if (r.extra.some(e => DAYS.every(d => !e.dep[d]))) n.push(callout(t('sim.note.potentialOnly'), 'neutral', 'info'));
  if (r.extra.some(e => DAYS.some(d => e.dep[d]))) n.push(callout(t('sim.note.stopCost'), 'neutral', 'info'));
  document.getElementById('simNotes').innerHTML = n.join('');
}

const scopeLabel = sc => (sc.gem ? (D.gemeinden || []).find(g => g.ags === sc.gem)?.gemeinde || sc.gem : sc.kreis ? kreisName(sc.kreis) : t('scope.regionName'));
// How a modelled cost is shown. Never a bare 0 EUR when inputs or cost
// components are missing; "≥" when the figure is a known minimum.
function costView(c, kind = 'annual', d = 0) {
  if (!S.sc.measures.some(m => m.active && !m.invalid)) return { txt: '–', v: null, note: t('sim.cost.noMeasure') };
  if (kind === 'annual') {
    if (c.annual == null) return { txt: '–', v: null, note: t('sim.cost.missing') };
    if (c.unknown.length && !(c.annual > 0)) return { txt: t('sim.cost.unknownShort'), v: null, note: t('sim.cost.unknownNote') };
    const pre = c.unknown.length || c.lowerBound ? '≥ ' : '';
    return { txt: pre + eur(c.annual, d), v: c.annual, note: c.unknown.length ? t('sim.cost.incomplete') : c.lowerBound ? t('sim.kmLowerShort') : '' };
  }
  const x = c[kind];
  if (x.v == null) return { txt: '–', v: null, note: t({ zero: kind === 'perNewAdequate' ? 'sim.cost.noNewAdequate' : 'sim.cost.noNew', incomplete: 'sim.cost.incompleteShort', missing: 'sim.cost.missing' }[x.reason] || 'sim.cost.missing') };
  return { txt: (c.lowerBound ? '≥ ' : '') + eur(x.v, d), v: x.v, note: c.lowerBound ? t('sim.kmLowerShort') : '' };
}

// KPI card: baseline -> scenario, pp and relative change shown separately
function kcard({ ico, label, info, base, scen, kind = 'count', unit = '', dt = 'szen', note = '', txt = null }) {
  const f = v => (v == null ? '–' : kind === 'pct' ? pct(v) : kind === 'eur' ? (eur(v) ?? '–') : `${fmt(v, kind === 'km' ? 0 : 0)}${unit}`);
  const delta = base != null && scen != null ? scen - base : null;
  const good = delta != null && delta > 0;
  const dTxt = delta == null ? '' : kind === 'pct' ? `<span class="${good ? 'up' : delta < 0 ? 'down' : 'zero'}">${pp(delta)}</span>` : `<span class="${good ? 'up' : delta < 0 ? 'down' : 'zero'}">${delta > 0 ? '+' : ''}${kind === 'eur' ? eur(delta) : fmt(delta)}</span>`;
  const rel = kind === 'pct' && base ? relPct(base, scen) : null;
  return `<article class="card kpi sim-kpi"><div class="kpi-top"><span class="kpi-ico">${icon(ico, 'sm')}</span><span class="lbl">${label}</span>${tip(info, 'left')}</div>
    <div class="kpi-value num">${base != null && kind !== 'eur' ? `<small class="from">${f(base)} →</small> ` : ''}${txt ?? f(scen)}</div>
    <div class="kpi-ctx">${dTxt}${rel != null && delta ? ` <span class="rel">(${rel > 0 ? '+' : ''}${fmt(rel, 1)} % ${t('sim.relative')})</span>` : ''}${note ? ` <span class="note">${note}</span>` : ''}</div>
    <div class="kpi-foot"><span class="kpi-dt">${dtype(dt)}</span></div></article>`;
}
function renderKpis() {
  const r = S.res, tot = r.total || 1, day = r.day, c = r.costs;
  const sumD = o => DAYS.reduce((a, d) => a + (o[d] || 0), 0);
  const ind = t('sim.minDep', { n: r.minDep });
  const ca = costView(c, 'annual'), cr = costView(c, 'perNewResident', 2);
  const scoped = !!(S.sc.kreis || S.sc.gem);
  const kmSum = sumD(r.res.km);
  const cards = [
    kcard({ ico: 'users', label: t('sim.k.ersch', { day: t(`day.${day}`) }), info: t('sim.k.ersch.tip', { ind }), base: (r.dayInd.base * 100) / tot, scen: (r.dayInd.scen * 100) / tot, kind: 'pct', dt: 'mod' }),
    kcard({ ico: 'shield', label: t('sim.k.quote'), info: t('sim.k.quote.tip'), base: (r.adequate.base * 100) / tot, scen: (r.adequate.scen * 100) / tot, kind: 'pct', dt: 'mod' }),
    kcard({ ico: 'userX', label: t('sim.k.newly', { day: t(`dayShort.${day}`) }), info: t('sim.k.newly.tip'), base: null, scen: r.dayInd.newly }),
    kcard({ ico: 'checkCircle', label: t('sim.k.newlyAdequate'), info: t('sim.k.newlyAdequate.tip'), base: null, scen: r.adequate.newly }),
    kcard({ ico: 'pin', label: t('sim.k.halts', { day: t(`dayShort.${day}`) }), info: t('sim.k.halts.tip'), base: null, scen: r.halts.newServed.length + r.halts.newServedExtra }),
    kcard({ ico: 'bus', label: t('sim.k.tripsTile'), info: t('sim.k.trips.tip'), base: null, scen: sumD(r.res.addTrips), note: DAYS.filter(d => r.res.addTrips[d]).map(d => `${t(`dayShort.${d}`)} ${r.res.addTrips[d]}`).join(' · ') }),
    kcard({ ico: 'activity', label: t('sim.k.depTile'), info: t('sim.k.dep.tip'), base: null, scen: sumD(r.res.addDep) }),
    kcard({ ico: 'route', label: t('sim.k.km'), info: t('sim.k.km.tip'), base: null, scen: Math.round(kmSum), txt: kmSum > 0 ? `≥ ${fmt(Math.round(kmSum))} km` : null, unit: ' km',
      note: [kmSum > 0 ? t('sim.kmLowerShort') : '', r.res.kmUnknown ? t('sim.kmUnknownShort', { n: r.res.kmUnknown }) : '', scoped ? t('sim.allTrips') : ''].filter(Boolean).join(' · ') }),
    kcard({ ico: 'coins', label: t('sim.k.cost'), info: t('sim.k.cost.tip'), base: null, scen: ca.v, txt: ca.txt, kind: 'eur', dt: 'ann', note: [ca.note, scoped && ca.v != null ? t('sim.allTrips') : ''].filter(Boolean).join(' · ') }),
    kcard({ ico: 'coins', label: t('sim.k.perResident'), info: t('sim.k.perResident.tip'), base: null, scen: cr.v, txt: cr.txt, kind: 'eur', dt: 'ann',
      note: [cr.note, scoped && r.vgi ? t('sim.perVgi', { n: fmt(r.vgi.day) }) : ''].filter(Boolean).join(' · ') }),
  ];
  // empty scenario: only the two baseline figures; the start above replaces the eight empty ones
  document.getElementById('simKpis').innerHTML = (isEmpty() ? cards.slice(0, 2) : cards).join('');
}

function renderMaps() {
  const r = S.res;
  const seg = document.getElementById('simInd');
  seg.innerHTML = [['day', t('sim.map.indDay', { day: t(`dayShort.${r.day}`) })], ['adequate', t('sim.map.indAdequate')]]
    .map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${S.indicator === v}">${l}</button>`).join('');
  seg.onclick = e => { const b = e.target.closest('button[data-v]'); if (b) { S.indicator = b.dataset.v; renderMaps(); if (S.tab === 'impact') renderTab(); } };
  const meta = S.pkg.meta.radii[r.radii];
  const extras = r.extra.map(e => {
    const m = S.sc.measures[e.measure];
    return { ...e, lat: m?.lat, lon: m?.lon, radiusShown: e.radius || (e.rail ? (m?.city ? meta.stadt_bahn : meta.umland_bahn) : (m?.city ? meta.stadt_bus : meta.umland_bus)) };
  }).filter(e => e.lat != null);
  S.maps.render({ ...r, extra: extras }, S.indicator === 'adequate' ? 'adequate' : 'day', true);
  document.getElementById('simLegend').innerHTML = `
    <span><i class="sw" style="background:${SIMC.newly}"></i>${t('sim.map.newly')}</span>
    <span><i class="sw" style="background:${SIMC.remain};opacity:.6"></i>${S.indicator === 'adequate' ? t('sim.map.remainAdequate') : t('sim.map.remainDay', { day: t(`dayShort.${r.day}`) })}</span>
    <span><i class="sw" style="background:${SIMC.served}"></i>${t('sim.map.servedDay', { day: t(`dayShort.${r.day}`) })}</span>
    <span><i class="sw" style="background:${SIMC.unserved}"></i>${t('sim.map.unservedShort')}</span>
    <span><i class="sw" style="background:${SIMC.hypo}"></i>${t('sim.map.hypo')}</span>
    <span class="note">${t('sim.map.legendNote')}</span>`;
}

// ------------------------------------------------------------------ tabs
const TABS = ['impact', 'costs', 'compare', 'sensitivity', 'budget', 'case', 'method'];
function renderTabs() {
  const bar = document.getElementById('simTabs');
  if (!bar) return;
  const tabs = TABS.filter(x => x !== 'case' || S.sc.caseId);
  const have = [...bar.querySelectorAll('button[data-tab]')];
  // Same set of tabs: only switch the state, so the focused button stays in place (keyboard users keep their position).
  if (have.length === tabs.length && have.every((b, i) => b.dataset.tab === tabs[i])) {
    have.forEach(b => b.setAttribute('aria-selected', String(S.tab === b.dataset.tab)));
  } else {
    const hadFocus = bar.contains(document.activeElement);
    bar.innerHTML = tabs.map(x => `<button type="button" role="tab" aria-selected="${S.tab === x}" data-tab="${x}">${t(`sim.tab.${x}`)}</button>`).join('');
    if (hadFocus) bar.querySelector(`[data-tab="${S.tab}"]`)?.focus();
  }
  bar.onclick = e => { const b = e.target.closest('button[data-tab]'); if (b) { S.tab = b.dataset.tab; renderTabs(); renderTab(); } };
}
function renderTab() {
  const el = document.getElementById('simTab');
  if (!el || !S.res) return;
  if (S.tab === 'case' && !S.sc.caseId) S.tab = 'impact';
  ({ impact: tabImpact, costs: tabCosts, compare: tabCompare, sensitivity: tabSensitivity, budget: tabBudget, case: tabCase, method: tabMethod })[S.tab](el);
}

function tabImpact(el) {
  const r = S.res, pkg = S.pkg, day = r.day;
  const kreise = pkg.kreise;
  const gems = r.byGem.day.map((v, i) => ({ i, ags: pkg.gemeinden[i], newly: v.scen - v.base, newlyA: r.byGem.adequate[i].scen - r.byGem.adequate[i].base }))
    .filter(x => x.newly > 0 || x.newlyA > 0).sort((a, b) => b.newly - a.newly || b.newlyA - a.newlyA).slice(0, 12);
  const gName = ags => (D.gemeinden || []).find(g => g.ags === ags)?.gemeinde || ags;
  el.innerHTML = `<div class="grid sim-tg">
    <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.ch.hourly')} ${tip(t('sim.ch.hourly.tip'))}</h3>${chart('simHourly', 'h260')}</div>
    <div class="c6 x-c6"><h3 class="sim-h3">${S.indicator === 'adequate' ? t('sim.ch.kreisAdequate') : t('sim.ch.kreis', { day: t(`day.${day}`) })}</h3>${chart('simChKreis', 'h260')}</div>
    <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.ch.gem')}</h3>${gems.length ? chart('simChGem', 'h300') : `<p class="note">${t('sim.ch.gemNone')}</p>`}</div>
    <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.lines.t')} ${tip(t('sim.lines.tip'))}</h3>${linesTable()}
      <h3 class="sim-h3" style="margin-top:14px">${t('sim.parts.t')} ${tip(t('sim.parts.tip'))}</h3><div id="simParts">${S.sc.measures.filter(m => m.active).length > 1 ? `<button type="button" class="btn sm" id="simPartsBtn">${t('sim.parts.run')}</button>` : `<p class="note">${t('sim.parts.one')}</p>`}</div>
      ${r.extra.length ? `<h3 class="sim-h3" style="margin-top:14px">${t('sim.pot.t')} ${tip(t('sim.pot.tip'))}</h3>${potentialTable()}` : ''}
      <h3 class="sim-h3" style="margin-top:14px">${t('sim.remaining.t')}</h3><p class="note">${t('sim.remaining.x', { day: t(`day.${day}`), n: fmt(r.total - r.dayInd.scen), a: fmt(r.total - r.adequate.scen) })}</p></div>
  </div>`;
  const hours = [...Array(30).keys()].map(h => (h < 24 ? String(h).padStart(2, '0') : `${String(h - 24).padStart(2, '0')}⁺`));
  plot(document.getElementById('simHourly'), DAYS.filter(d => r.res.addDep[d] > 0).map(d => ({ type: 'bar', name: t(`day.${d}`), x: hours, y: r.res.hourly[d], marker: { color: DAYC[d] } })),
    { barmode: 'group', margin: { l: 44, r: 8, t: 28, b: 36 }, xaxis: ax({ type: 'category', dtick: 2 }), yaxis: ax({ title: t('sim.ch.depAdded') }),
      annotations: DAYS.some(d => r.res.addDep[d] > 0) ? [] : [{ text: t('sim.ch.noAdded'), showarrow: false, x: 0.5, y: 0.5, xref: 'paper', yref: 'paper', font: { color: C.muted } }] });
  const kx = kreise.map(k => t(`kreisChart.${k}`));
  const kb = S.indicator === 'adequate' ? r.byKreis.adequate : r.byKreis.day;
  plot(document.getElementById('simChKreis'), [
    { type: 'bar', name: t('sim.base'), x: kx, y: kb.map(v => (v.base * 100) / v.total), marker: { color: '#94A3B8' }, hovertemplate: `%{x}: %{y:.1f} %<extra>${t('sim.base')}</extra>` },
    { type: 'bar', name: t('sim.scen'), x: kx, y: kb.map(v => (v.scen * 100) / v.total), marker: { color: kb.map(v => (v.scen > v.base ? SIMC.newly : C.navy)) }, hovertemplate: `%{x}: %{y:.1f} %<extra>${t('sim.scen')}</extra>` },
  ], { barmode: 'group', margin: { l: 44, r: 8, t: 28, b: 40 }, yaxis: ax({ range: [0, 100], ticksuffix: ' %' }), xaxis: ax({ tickangle: 0, tickfont: { size: 10.5 } }) });
  if (gems.length) plot(document.getElementById('simChGem'), [
    { type: 'bar', orientation: 'h', name: t('sim.k.newly', { day: t(`dayShort.${day}`) }), y: gems.map(x => gName(x.ags)), x: gems.map(x => x.newly), marker: { color: SIMC.newly } },
    { type: 'bar', orientation: 'h', name: t('sim.k.newlyAdequate'), y: gems.map(x => gName(x.ags)), x: gems.map(x => x.newlyA), marker: { color: '#6EE7B7' } },
  ], { barmode: 'group', margin: { l: 10, r: 10, t: 28, b: 36 }, yaxis: ax({ autorange: 'reversed' }), xaxis: ax({ title: t('col.ew') }) });
  document.getElementById('simPartsBtn')?.addEventListener('click', runParts);
  if (S.parts) drawParts();
}
function potentialTable() {
  const r = S.res;
  return `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('sim.stop.name')}</th><th class="n">${t('sim.pot.inArea')}</th><th class="n">${t('sim.pot.covered', { day: t(`dayShort.${r.day}`) })}</th><th class="n">${t('sim.pot.notAdequate')}</th><th>${t('sim.pot.service')}</th></tr></thead><tbody>
    ${r.extra.map(e => `<tr><td>${esc(e.name || t('sim.stop.unnamed'))}</td><td class="n">${fmt(e.potential.inArea)}</td><td class="n">${fmt(e.potential.covered)}</td><td class="n">${fmt(e.potential.notAdequate)}</td>
      <td>${DAYS.every(d => !e.dep[d]) ? badge('warn', t('sim.pot.none')) : DAYS.filter(d => e.dep[d]).map(d => `${t(`dayShort.${d}`)} ${e.dep[d]}`).join(' · ')}</td></tr>`).join('')}
  </tbody></table></div><p class="note">${t('sim.pot.note')}</p>`;
}
function linesTable() {
  const r = S.res;
  if (!r.lines.length) return `<p class="note">${t('sim.lines.none')}</p>`;
  const f = v => (v == null ? `<span class="muted">${t('flag.einzel')}</span>` : `${fmt(v, v % 1 ? 1 : 0)} min`);
  return `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('col.line')}</th><th>${t('col.dir')}</th><th>${t('sim.day')}</th><th class="n">${t('col.trips')}</th><th class="n">${t('col.takt')}</th></tr></thead><tbody>
    ${r.lines.map(l => { const p = S.pkg.patterns.find(q => q.route === l.route && q.dir === l.dir); return `<tr><td><span class="line-chip">${esc(l.line)}</span></td><td>${esc(p?.headsign || '')}</td><td>${t(`dayShort.${l.day}`)}</td><td class="n">${l.trips0} → <b>${l.trips1}</b></td><td class="n">${f(l.takt0)} → <b>${f(l.takt1)}</b></td></tr>`; }).join('')}
  </tbody></table></div>`;
}
async function runParts() {
  const el = document.getElementById('simParts');
  el.innerHTML = '<div class="skel skel-line"></div>';
  const r = await S.client.request('parts', payload(S.sc));
  if (!r) return;
  S.parts = r; drawParts();
}
function drawParts() {
  const el = document.getElementById('simParts');
  if (!el || !S.parts) return;
  el.innerHTML = `<div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('sim.parts.m')}</th><th class="n">${t('sim.parts.iso')}</th><th class="n">${t('sim.parts.marg')}</th><th class="n">${t('sim.parts.isoA')}</th><th class="n">${t('sim.parts.margA')}</th></tr></thead><tbody>
    ${S.parts.rows.map(x => `<tr><td>${x.i + 1}. ${t(`sim.type.${S.sc.measures[x.i].type}`)}</td><td class="n">${fmt(x.iso)}</td><td class="n">${fmt(x.marginal)}</td><td class="n">${fmt(x.isoAdequate)}</td><td class="n">${fmt(x.marginalAdequate)}</td></tr>`).join('')}
    <tr><td><b>${t('sim.parts.total')}</b></td><td class="n"><b>${fmt(S.parts.total.day)}</b></td><td></td><td class="n"><b>${fmt(S.parts.total.adequate)}</b></td><td></td></tr></tbody></table></div>
    <p class="note">${t('sim.parts.note')}</p>`;
}

function tabCosts(el) {
  const r = S.res, c = r.costs;
  const row = (l, v, extra = '') => `<tr><td>${l}</td><td class="n">${v}</td><td class="muted">${extra}</td></tr>`;
  const missing = c.need.map(x => t(`sim.need.${x.startsWith('days_') ? 'days' : x}`, { day: x.startsWith('days_') ? t(`day.${x.slice(5)}`) : '' }));
  const ca = costView(c, 'annual');
  const pv = (k, d = 2) => { const v = costView(c, k, d); return [v.txt, v.note]; };
  el.innerHTML = `<div class="grid sim-tg"><div class="c6 x-c6">
    <h3 class="sim-h3">${t('sim.res.t')}</h3>
    <table class="tbl dense"><thead><tr><th></th>${DAYS.map(d => `<th class="n">${t(`dayShort.${d}`)}</th>`).join('')}</tr></thead><tbody>
      <tr><td>${t('sim.k.trips')}</td>${DAYS.map(d => `<td class="n">${fmt(r.res.addTrips[d])}</td>`).join('')}</tr>
      <tr><td>${t('sim.k.dep')}</td>${DAYS.map(d => `<td class="n">${fmt(r.res.addDep[d])}</td>`).join('')}</tr>
      <tr><td>${t('sim.res.km')} *</td>${DAYS.map(d => `<td class="n">${c.kmDay[d] > 0 ? '≥ ' : ''}${fmt(c.kmDay[d], 1)}</td>`).join('')}</tr>
      <tr><td>${t('sim.res.hours')}</td>${DAYS.map(d => `<td class="n">${fmt(c.hDay[d], 1)}</td>`).join('')}</tr>
      <tr><td>${t('sim.res.costDay')}</td>${DAYS.map(d => `<td class="n">${c.perDay[d] == null ? '–' : c.unknown.length && !r.res.addTrips[d] && r.res.addDep[d] > 0 ? t('sim.cost.unknownShort') : (c.perDay[d] > 0 && (c.unknown.length || c.lowerBound) ? '≥ ' : '') + eur(c.perDay[d])}</td>`).join('')}</tr>
    </tbody></table>
    <p class="note">* ${t('sim.res.kmNote')}${r.res.kmIncomplete ? ` ${t('sim.note.kmLower')}` : ''}${r.res.kmUnknown ? ` ${t('sim.kmUnknownShort', { n: r.res.kmUnknown })}.` : ''}</p>
    ${S.sc.kreis || S.sc.gem ? `<p class="note">${t('sim.res.scope', { scope: esc(scopeLabel(S.sc)) })}</p>` : ''}
    <p class="note">${t('sim.res.note')}</p></div>
    <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.costs.t')} ${dtype('ann')}</h3>
    ${missing.length ? callout(t('sim.cost.missingList', { list: missing.join(', ') }), 'warn', 'alert') : ''}
    ${c.unknown.length ? callout(t('sim.cost.unknownList', { list: c.unknown.map(x => t(`sim.unknown.${x}`)).join(', ') }), 'warn', 'alert') : ''}
    <table class="tbl dense"><tbody>
      ${row(t('sim.costs.model'), t(`sim.cost.model.${c.model}`))}
      ${row(t('sim.costs.opAnnual'), c.opAnnual == null ? '–' : (c.unknown.length || c.lowerBound ? '≥ ' : '') + eur(c.opAnnual), c.unknown.length ? t('sim.cost.incomplete') : c.lowerBound ? t('sim.kmLowerShort') : '')}
      ${row(t('sim.costs.fixedAnnual'), eur(c.fixedAnnual))}
      ${row(`<b>${t('sim.costs.annual')}</b>`, `<b>${ca.txt}</b>`, ca.note)}
      ${row(t('sim.costs.once'), eur(c.once))}
      ${row(t('sim.costs.perResident', { day: t(`dayShort.${r.day}`) }), ...pv('perNewResident'))}
      ${row(t('sim.costs.perAdequate'), ...pv('perNewAdequate'))}
      ${row(t('sim.costs.perTrip'), ...pv('perTrip'))}
      ${row(t('sim.costs.perDep'), ...pv('perDeparture'))}
      ${c.budget != null ? row(t('sim.costs.budget'), eur(c.budget), c.annual == null || c.unknown.length ? t('sim.cost.budgetOpen') : `${t('sim.costs.budgetDiff')}: ${(c.lowerBound ? '≤ ' : '') + eur(c.budget - c.annual)}`) : ''}
    </tbody></table>
    <p class="note">${t('sim.costs.note')}</p></div></div>`;
}

// ------------------------------------------------------------------ compare & storage
function savedList() { return store.get(SAVED, []); }
function saveScenario() {
  const list = savedList();
  const entry = { id: uid(), name: S.sc.name, savedAt: new Date().toISOString(), model_version: S.pkg.meta.model_version, data_hash: S.pkg.meta.data_hash, sc: JSON.parse(JSON.stringify(S.sc)) };
  list.push(entry);
  if (!store.set(SAVED, list)) { notify(t('sim.err.storage'), 'warn'); return; }
  notify(t('sim.saved', { name: S.sc.name }));
  if (S.tab === 'compare') renderTab();
}
function exportJson(entries) {
  const blob = new Blob([JSON.stringify({ format: 'ingobility-scenarios', version: 1, exported: new Date().toISOString(), scenarios: entries }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ingobility_szenarien.json'; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
async function tabCompare(el) {
  const list = savedList();
  el.innerHTML = `<div class="sim-cmp-tools">
      <button type="button" class="btn sm" id="simSave2">${icon('download', 'sm')}${t('sim.save')}</button>
      <button type="button" class="btn sm" id="simExport" ${list.length ? '' : 'disabled'}>${icon('file', 'sm')}${t('sim.export')}</button>
      <label class="btn sm">${icon('external', 'sm')}${t('sim.import')}<input type="file" accept="application/json,.json" id="simImport" hidden></label>
      <span class="note">${t('sim.cmp.hint')}</span></div>
    ${list.length ? `<div class="tbl-scroll auto"><table class="tbl dense" id="simSavedTbl"><thead><tr><th></th><th>${t('sim.name')}</th><th>${t('sim.cmp.saved')}</th><th>${t('sim.cmp.version')}</th><th></th></tr></thead><tbody>
      ${list.map(e => `<tr><td><input type="checkbox" data-pick="${e.id}" ${S.cmpPick?.includes(e.id) ? 'checked' : ''} aria-label="${esc(e.name)}"></td><td><b>${esc(e.name)}</b></td><td class="muted">${date(e.savedAt)}</td>
        <td>${e.data_hash === S.pkg.meta.data_hash && e.model_version === S.pkg.meta.model_version ? badge('ok', t('sim.cmp.current')) : badge('warn', t('sim.cmp.outdated'))}</td>
        <td class="nw"><button type="button" class="btn sm ghost" data-load="${e.id}">${t('sim.cmp.load')}</button><button type="button" class="btn sm ghost" data-delsaved="${e.id}" aria-label="${esc(t('sim.m.del'))}">${icon('x', 'sm')}</button></td></tr>`).join('')}
    </tbody></table></div><div id="simCmpOut"></div>` : `<p class="note">${t('sim.cmp.empty')}</p>`}`;
  el.querySelector('#simSave2').addEventListener('click', saveScenario);
  el.querySelector('#simExport')?.addEventListener('click', () => exportJson(list));
  el.querySelector('#simImport').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const raw = data && data.format === 'ingobility-scenarios' && Array.isArray(data.scenarios) ? data.scenarios : [data];
      if (raw.length > 100) throw new Error('size');
      const entries = raw.map(sanitizeEntry).filter(Boolean);
      if (!entries.length) throw new Error('format');
      const cur = savedList();
      for (const x of entries) cur.push({ ...x, id: uid() });
      if (!store.set(SAVED, cur)) { notify(t('sim.err.storage'), 'warn'); return; }
      notify(t(raw.length > entries.length ? 'sim.importedPartly' : 'sim.imported', { n: entries.length, x: raw.length - entries.length })); renderTab();
    } catch (err) { notify(t('sim.err.import'), 'warn'); }
  });
  el.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => {
    const e = sanitizeEntry(list.find(x => x.id === b.dataset.load));
    if (!e) { notify(t('sim.err.import'), 'warn'); return; }
    const same = e.data_hash === S.pkg.meta.data_hash;
    S.sc = resolveScenario(e.sc, same); S.sel = null; S.maps.view = null;
    S.staleDraft = !same;
    persist(); renderConfig(); renderTabs(); recalc(true);
  }));
  el.querySelectorAll('[data-delsaved]').forEach(b => b.addEventListener('click', () => { store.set(SAVED, list.filter(x => x.id !== b.dataset.delsaved)); renderTab(); }));
  el.querySelectorAll('[data-pick]').forEach(cb => cb.addEventListener('change', () => {
    S.cmpPick = [...el.querySelectorAll('[data-pick]:checked')].map(x => x.dataset.pick).slice(0, 4);
    compare(list.filter(x => S.cmpPick.includes(x.id)));
  }));
  if (S.cmpPick?.length) compare(list.filter(x => S.cmpPick.includes(x.id)));
}
async function compare(entries) {
  const out = document.getElementById('simCmpOut');
  if (!out) return;
  if (entries.length < 2) { out.innerHTML = `<p class="note">${t('sim.cmp.pick2')}</p>`; return; }
  out.innerHTML = '<div class="skel skel-line"></div>';
  const res = [];
  const invalid = [];
  for (const e0 of entries) {
    const e = sanitizeEntry(e0);
    if (!e) { res.push(null); invalid.push(e0.name); continue; }
    resolveScenario(e.sc, e.data_hash === S.pkg.meta.data_hash);
    if (e.sc.measures.some(m => m.invalid)) invalid.push(e.name);
    // the worker handles "cmp_*" like evaluate
    res.push(await S.client.request(`cmp_${e0.id}`, payload(e.sc)) || null);
    if (!out.isConnected) return;
  }
  const sameDay = new Set(entries.map(e => `${e.sc.day}|${e.sc.minDep}|${e.sc.radii}`)).size === 1;
  const sameScope = new Set(entries.map(e => `${e.sc.kreis}|${e.sc.gem}`)).size === 1;
  const cell = (fn) => res.map((r, i) => `<td class="n">${r ? fn(r, entries[i]) : '–'}</td>`).join('');
  const scopeName = e => (e.sc.gem ? (D.gemeinden || []).find(g => g.ags === e.sc.gem)?.gemeinde : e.sc.kreis ? kreisShort(e.sc.kreis) : t('scope.regionName'));
  out.innerHTML = `<h3 class="sim-h3" style="margin-top:14px">${t('sim.cmp.t')}</h3>
    ${invalid.length ? callout(t('sim.cmp.invalid', { list: invalid.map(esc).join(', ') }), 'warn', 'alert') : ''}
    ${!sameDay ? callout(t('sim.cmp.diffDay'), 'warn', 'alert') : ''}${!sameScope ? callout(t('sim.cmp.diffScope'), 'neutral', 'info') : ''}
    <div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th></th>${entries.map(e => `<th class="n">${esc(e.name)}</th>`).join('')}</tr></thead><tbody>
    <tr><td>${t('sim.scope')}</td>${entries.map(e => `<td class="n">${esc(scopeName(e))}</td>`).join('')}</tr>
    <tr><td>${t('sim.day')} · ${t('sim.indicator')}</td>${entries.map(e => `<td class="n">${t(`day.${e.sc.day}`)} · ${t('sim.minDep', { n: e.sc.minDep })}</td>`).join('')}</tr>
    <tr><td>${t('sim.measures')}</td>${entries.map(e => `<td class="n">${e.sc.measures.filter(m => m.active).map(m => t(`sim.type.${m.type}`)).join(', ') || '–'}</td>`).join('')}</tr>
    <tr><td>${t('sim.k.quote')} (${t('sim.base')} → ${t('sim.scen')})</td>${cell(r => `${pct((r.adequate.base * 100) / r.total)} → <b>${pct((r.adequate.scen * 100) / r.total)}</b>`)}</tr>
    <tr><td>${t('sim.k.newlyAdequate')}</td>${cell(r => fmt(r.adequate.newly))}</tr>
    <tr><td>${t('sim.cmp.ersch')}</td>${cell((r, e) => `${pct((r.dayInd.base * 100) / r.total)} → <b>${pct((r.dayInd.scen * 100) / r.total)}</b> <span class="muted">(${t(`dayShort.${e.sc.day}`)})</span>`)}</tr>
    <tr><td>${t('sim.cmp.newlyDay')}</td>${cell((r, e) => `${fmt(r.dayInd.newly)} <span class="muted">(${t(`dayShort.${e.sc.day}`)})</span>`)}</tr>
    <tr><td>${t('sim.cmp.kmYear')}</td>${cell((r, e) => { const d = e.sc.cost.days; const v = DAYS.reduce((a, x) => a + r.costs.kmDay[x] * (Number(d[x]) || 0), 0); return `${fmt(v)}${r.res.kmIncomplete ? ' *' : ''}`; })}</tr>
    <tr><td>${t('sim.costs.annual')}</td>${cell(r => cmpCost(r.costs, 'annual'))}</tr>
    <tr><td>${t('sim.costs.budgetDiff')}</td>${cell(r => (r.costs.budget == null || r.costs.annual == null || r.costs.unknown.length ? '–' : (r.costs.lowerBound ? '≤ ' : '') + eur(r.costs.budget - r.costs.annual)))}</tr>
    <tr><td>${t('sim.costs.perResident', { day: '' })} ${t('sim.vgiShort')}</td>${cell(r => cmpCost(r.costs, 'perNewResident'))}</tr>
    </tbody></table></div><p class="note">${t('sim.cmp.note')}</p>`;
}

function cmpCost(c, k) {
  if (k === 'annual') {
    if (c.annual == null) return t('sim.cost.missing');
    if (c.unknown.length && !(c.annual > 0)) return t('sim.cost.unknownShort');
    return (c.unknown.length || c.lowerBound ? '≥ ' : '') + eur(c.annual) + (c.unknown.length ? ` <span class="muted">(${t('sim.cost.incompleteShort')})</span>` : '');
  }
  const x = c[k];
  return x.v == null ? `– <span class="muted">${t({ zero: 'sim.cost.noNew', incomplete: 'sim.cost.incompleteShort' }[x.reason] || 'sim.cost.missing')}</span>` : (c.lowerBound ? '≥ ' : '') + eur(x.v, 2);
}

// ------------------------------------------------------------------ sensitivity
async function tabSensitivity(el) {
  const c = S.sc.cost;
  el.innerHTML = `<p class="note">${t('sim.sens.intro')}</p>
    <div class="sim-row3 sim-sens-in"><label>${t('sim.sens.low')}<input class="input" id="simLow" inputmode="numeric" value="${c.lowPct}"></label><label>${t('sim.sens.high')}<input class="input" id="simHigh" inputmode="numeric" value="${c.highPct}"></label>
      <button type="button" class="btn sm primary" id="simSensRun">${t('sim.sens.run')}</button></div><div id="simSensOut"></div>`;
  el.querySelector('#simSensRun').addEventListener('click', async () => {
    const lo = Number(el.querySelector('#simLow').value), hi = Number(el.querySelector('#simHigh').value);
    if (!(lo >= 0 && lo < 100 && hi >= 0 && hi <= 500)) { notify(t('sim.err.pct'), 'warn'); return; }
    S.sc.cost.lowPct = lo; S.sc.cost.highPct = hi; persist();
    const out = el.querySelector('#simSensOut'); out.innerHTML = '<div class="skel skel-line"></div>';
    const r = await S.client.request('sensitivity', payload(S.sc, { costFactors: [1 - lo / 100, 1, 1 + hi / 100] }));
    if (!r) return;
    out.innerHTML = `<div class="grid sim-tg">
      <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.sens.radii')} ${tip(t('sim.sens.radii.tip'))}</h3>${chart('simSensR', 'h260')}</div>
      <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.sens.trips')} ${tip(t('sim.sens.trips.tip'))}</h3>${chart('simSensT', 'h260')}</div>
      <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.sens.cost')}</h3>${r.cost[1].annual == null ? `<p class="note">${t('sim.cost.missing')}</p>` : chart('simSensC', 'h260')}</div>
      <div class="c6 x-c6"><h3 class="sim-h3">${t('sim.sens.days')}</h3>${r.days[1].annual == null ? `<p class="note">${t('sim.cost.missing')}</p>` : chart('simSensD', 'h260')}</div></div>
      <p class="note">${t('sim.sens.note')}${r.cost[1].complete === false ? ` ${t('sim.sens.incomplete')}` : ''}</p>`;
    const day = S.sc.day;
    plot(document.getElementById('simSensR'), [
      { type: 'bar', name: t('sim.k.newly', { day: t(`dayShort.${day}`) }), x: [t('sim.radii.nvp'), t('sim.radii.mild')], y: [r.radii.nvp.day, r.radii.mild.day], marker: { color: SIMC.newly } },
      { type: 'bar', name: t('sim.k.newlyAdequate'), x: [t('sim.radii.nvp'), t('sim.radii.mild')], y: [r.radii.nvp.adequate, r.radii.mild.adequate], marker: { color: '#6EE7B7' } }],
    { barmode: 'group', margin: { l: 56, r: 8, t: 28, b: 36 }, yaxis: ax({ title: t('col.ew') }) });
    plot(document.getElementById('simSensT'), [
      { type: 'bar', name: t('sim.k.newly', { day: t(`dayShort.${day}`) }), x: r.trips.map(x => `× ${fmt(x.f, 1)}`), y: r.trips.map(x => x.day), marker: { color: SIMC.newly } },
      { type: 'scatter', mode: 'lines+markers', name: t('sim.k.trips'), x: r.trips.map(x => `× ${fmt(x.f, 1)}`), y: r.trips.map(x => x.trips), yaxis: 'y2', line: { color: C.navy } }],
    { margin: { l: 56, r: 50, t: 28, b: 36 }, yaxis: ax({ title: t('col.ew') }), yaxis2: ax({ overlaying: 'y', side: 'right', showgrid: false, title: t('col.trips') }) });
    const lab = [t('sim.sens.lowL', { p: lo }), t('sim.sens.midL'), t('sim.sens.highL', { p: hi })];
    if (r.cost[1].annual != null) plot(document.getElementById('simSensC'), [{ type: 'bar', x: lab, y: r.cost.map(x => x.annual), marker: { color: ['#94A3B8', C.navy, '#94A3B8'] }, hovertemplate: '%{x}: %{y:,.0f} €<extra></extra>' }],
      { margin: { l: 70, r: 8, t: 12, b: 36 }, yaxis: ax({ title: t('sim.costs.annual'), tickformat: ',.0f' }) });
    if (r.days[1].annual != null) plot(document.getElementById('simSensD'), [{ type: 'bar', x: ['−10 %', t('sim.sens.midL'), '+10 %'], y: r.days.map(x => x.annual), marker: { color: ['#94A3B8', C.navy, '#94A3B8'] }, hovertemplate: '%{x}: %{y:,.0f} €<extra></extra>' }],
      { margin: { l: 70, r: 8, t: 12, b: 36 }, yaxis: ax({ title: t('sim.costs.annual'), tickformat: ',.0f' }) });
  });
}

// ------------------------------------------------------------------ budget
async function tabBudget(el) {
  const c = S.sc.cost;
  const act = S.sc.measures.filter(m => m.active);
  el.innerHTML = `<p class="note">${t('sim.bud.intro')}</p>
    <div class="sim-row3 sim-sens-in"><label>${t('sim.cost.budget')}<input class="input" id="simBud" inputmode="numeric" value="${esc(c.budget)}" placeholder="${t('sim.cost.enter')}"></label>
    <label>${t('sim.bud.obj')}<select class="select" id="simBudObj"><option value="day">${t('sim.k.newly', { day: t(`dayShort.${S.sc.day}`) })}</option><option value="adequate">${t('sim.k.newlyAdequate')}</option></select></label>
    <button type="button" class="btn sm primary" id="simBudRun" ${act.length ? '' : 'disabled'}>${t('sim.bud.run')}</button></div>
    ${act.length ? '' : `<p class="note">${t('sim.bud.none')}</p>`}<div id="simBudOut"></div>
    ${callout(t('sim.bud.caveat'), 'neutral', 'info')}`;
  el.querySelector('#simBudRun')?.addEventListener('click', async () => {
    const b = Number(String(el.querySelector('#simBud').value).replace(',', '.'));
    if (!(b > 0)) { notify(t('sim.err.budget'), 'warn'); return; }
    S.sc.cost.budget = b; persist();
    const out = el.querySelector('#simBudOut'); out.innerHTML = '<div class="skel skel-line"></div>';
    const objective = el.querySelector('#simBudObj').value;
    const r = await S.client.request('budget', payload(S.sc, { budget: b, objective }));
    if (!r) return;
    if (r.iso.length && r.iso.every(x => x.need.length)) { out.innerHTML = callout(t('sim.bud.missing'), 'warn', 'alert'); return; }
    const parts = await S.client.request('parts', payload(S.sc));
    if (!parts || !out.isConnected) return;
    const day = S.sc.day;
    const eng = S.sc.measures.filter(m => m.active && !m.invalid);      // same order as the engine's active measures
    const pre = r.lowerBound ? '≥ ' : '';
    const costCell = x => (x.cost != null ? pre + eur(x.cost) : x.need.length ? t('sim.cost.missing') : t('sim.cost.unknownShort'));
    out.innerHTML = `${r.fixedExceeds ? callout(t('sim.bud.fixedExceeds', { fixed: eur(r.fixed) }), 'warn', 'alert') : ''}
    <div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th>${t('sim.parts.m')}</th><th class="n">${t('sim.bud.opIso')}</th><th class="n">${t('sim.bud.isoObj')}</th><th class="n">${t('sim.bud.perEw')}</th><th>${t('sim.bud.sel')}</th></tr></thead><tbody>
      ${eng.map((m, i) => { const mi = S.sc.measures.indexOf(m); const x = parts?.rows.find(q => q.i === mi); const iso = x ? (objective === 'adequate' ? x.isoAdequate : x.iso) : null; const ci = r.iso[i] || { cost: null, need: [] };
        const sel = r.chosen.includes(i) ? badge('ok', `${t('sim.bud.step')} ${r.chosen.indexOf(i) + 1}`) : ci.cost == null ? badge('warn', t('sim.bud.unknown')) : badge('neutral', t('sim.bud.not'));
        return `<tr><td>${mi + 1}. ${t(`sim.type.${m.type}`)} <span class="muted">${measureSummary(m)}</span></td><td class="n">${costCell(ci)}</td><td class="n">${iso == null ? '–' : fmt(iso)}</td><td class="n">${iso > 0 && ci.cost != null ? pre + eur(ci.cost / iso, 2) : '–'}</td><td>${sel}</td></tr>`; }).join('')}
    </tbody></table></div>
    <div class="minis" style="margin-top:10px">
      <div class="mini"><div class="v">${pre}${eur(r.opSpent)}</div><div class="l">${t('sim.bud.opSpent')}</div></div>
      <div class="mini"><div class="v">${eur(r.fixed)}</div><div class="l">${t('sim.bud.fixed')}</div></div>
      <div class="mini"><div class="v">${r.lowerBound ? '≤ ' : ''}${eur(r.budget - r.spent)}</div><div class="l">${t('sim.bud.left')}</div></div>
      <div class="mini"><div class="v">${fmt(r.gain)}</div><div class="l">${objective === 'adequate' ? t('sim.k.newlyAdequate') : t('sim.k.newly', { day: t(`dayShort.${day}`) })} ${t('sim.vgiShort')}</div></div></div>
    <p class="note">${t('sim.bud.note')} ${t('sim.bud.combined')}</p>`;
  });
}

// ------------------------------------------------------------------ case study & method
function tabCase(el) {
  const c = (S.pkg.cases || []).find(x => x.id === S.sc.caseId);
  if (!c) { el.innerHTML = ''; return; }
  const r = S.res, k = c.kreis || c.ags?.slice(0, 5);
  const p = S.pkg.patterns[c.measures[0].pattern];
  const v = { line: p.line, headsign: p.headsign || '', gemeinde: c.gemeinde || '', kreis: kreisName(k), trips: c.measures[0].trips, from: hhmm(c.measures[0].from), to: hhmm(c.measures[0].to),
    base: pct((r.dayInd.base * 100) / r.total), scen: pct((r.dayInd.scen * 100) / r.total), newly: fmt(r.dayInd.newly), newlyA: fmt(r.adequate.newly),
    qb: pct((r.adequate.base * 100) / r.total), qs: pct((r.adequate.scen * 100) / r.total), addTrips: fmt(DAYS.reduce((a, d) => a + r.res.addTrips[d], 0)),
    addDep: fmt(DAYS.reduce((a, d) => a + r.res.addDep[d], 0)), km: fmt(DAYS.reduce((a, d) => a + r.res.km[d], 0), 1), up: r.halts.classUp.length,
    newHalts: r.halts.newServed.length, share: pct(((D.kreise.find(x => x.kreis === k)?.dep_sonntag || 0) * 100) / (D.kreise.find(x => x.kreis === k)?.dep_werktag || 1), 0) };
  const caveat = c.id === 'gem_takt' ? callout(t('sim.case.gem_takt.caveat'), 'warn', 'alert') : '';
  const sec = (h, body) => `<div class="sim-case-sec"><div class="lab">${t(h)}</div><p>${body}</p></div>`;
  el.innerHTML = `<div class="sim-case"><h3 class="sim-h3">${t(`sim.case.${c.id}.t`, { gemeinde: c.gemeinde || '' })}</h3>${caveat}
    ${sec('sim.case.h.situation', t(`sim.case.${c.id}.situation`, v))}
    ${sec('sim.case.h.question', t(`sim.case.${c.id}.question`, v))}
    ${sec('sim.case.h.why', t(`sim.case.${c.id}.why`, v))}
    ${sec('sim.case.h.assumptions', t(`sim.case.${c.id}.assumptions`, v))}
    ${sec('sim.case.h.results', t(`sim.case.${c.id}.results`, v))}
    ${sec('sim.case.h.limits', t(`sim.case.${c.id}.limits`, v))}
    ${sec('sim.case.h.checks', t('sim.case.checks'))}</div>`;
}
function methodHtml() {
  const m = S.pkg.meta, d = m.operating_days;
  return `<div class="prose doc">
    <h3>${t('sim.method.data')}</h3><p>${t('sim.method.dataX', { feed: date(m.generated), days: Object.entries(m.stichtage).map(([k, v]) => `${t(`dayShort.${k}`)} ${date(v)}`).join(' · '), model: m.model_version, hash: m.data_hash })}</p>
    <h3>${t('sim.method.logic')}</h3><ul>${['cells', 'class', 'trips', 'dedup', 'stop', 'combine', 'cost'].map(k => `<li>${t(`sim.method.l.${k}`)}</li>`).join('')}</ul>
    <h3>${t('sim.method.assumptions')}</h3><ul>${['template', 'start', 'ref', 'days', 'km', 'hours'].map(k => `<li>${t(`sim.method.a.${k}`, { year: d.jahr, w: d.werktag, sa: d.samstag, so: d.sonntag })}</li>`).join('')}</ul>
    <h3>${t('sim.method.limits')}</h3><ul>${['demand', 'walk', 'ops', 'stop', 'cost', 'onDemand', 'outside'].map(k => `<li>${t(`sim.method.x.${k}`)}</li>`).join('')}</ul>
    <h3>${t('sim.method.read')}</h3><p>${t('sim.method.readX')}</p>
    <h3>${t('nav.quellen')}</h3><ul>${m.licences.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
}
function tabMethod(el) { el.innerHTML = methodHtml(); }
function methodModal() { if (S) openModal(t('sim.method.open'), methodHtml()); }
