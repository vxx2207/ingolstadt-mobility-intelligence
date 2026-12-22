// Data access layer: loads the export once and offers derived, cached
// selectors. Every number shown in the UI comes from these structures.
import { t } from './i18n.js';

export let D = null;
// How far the published figures would move without the trips the timetable lists more than once
// (scripts/linien/wiederholungen.py). Only for notes, no figure is changed. null: file missing, the notes stay general.
export let R = null;
const IDX = {};

export async function loadData() {
  let lastErr = null;
  for (const f of ['oepnv.json', 'oepnv_simuliert.json']) {
    try {
      const r = await fetch(f, { cache: 'no-cache' });
      if (r.ok) { D = await r.json(); buildIndex(); return D; }
      lastErr = new Error(`${f}: HTTP ${r.status}`);
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('no data');
}

// Session-only, in-flight deduplication. Never retain failed promises as valid empty data.
const resources = new Map();
const failures = new Map();
export const failureFor = path => failures.get(path);

export function fetchJson(url, ms = 8000, valid = data => data != null) {
  if (resources.has(url)) return resources.get(url);
  const controller = new AbortController();
  const tm = setTimeout(() => controller.abort(), ms);
  const request = Promise.resolve().then(async () => {
    const response = await fetch(url, { cache: 'no-cache', signal: controller.signal });
    if (!response.ok) throw Object.assign(new Error('HTTP ' + response.status), { status: response.status });
    const value = await response.json();
    if (!valid(value)) throw new SyntaxError('Invalid data shape');
    failures.delete(url);
    return value;
  }).catch(error => {
    resources.delete(url);
    failures.set(url, error.status === 404 ? 'ui.missing' : error instanceof SyntaxError ? 'ui.invalid' : 'ui.unavailable');
    return null;
  }).finally(() => clearTimeout(tm));
  resources.set(url, request);
  return request;
}

export const loadGeo = () => D?.meta.gemeindegrenzen
  ? fetchJson(D.meta.gemeindegrenzen, 15000, x => Array.isArray(x?.features)) : Promise.resolve(null);
export const loadDq = () => fetchJson('dq/dq.json', 15000,
  x => x?.meta && ['catalog', 'results', 'findings'].every(k => Array.isArray(x[k])));
export const loadDqHistory = () => fetchJson('dq/history.json', 10000, x => Array.isArray(x?.runs));
export const loadRt = () => fetchJson('rt/rt.json', 15000, x => Array.isArray(x?.sources));
export const loadTt = () => fetchJson('tt/tt.json', 20000, x => Array.isArray(x?.runs));
export const loadAcc = () => fetchJson('acc/acc.json', 20000, x => x?.meta && Array.isArray(x.areas));
export const loadFacts = () => fetchJson('start/facts.json');
export const loadRepeats = () => fetchJson('stadt/wiederholungen.json', 3000,
  x => ['abfahrten', 'quote', 'wiederholt'].every(k => Array.isArray(x?.[k])) && x.kreise && x.gemeinden).then(x => { R = x; });
export const loadQa = () => fetchJson('qa.json');
export const loadSim = url => fetchJson(url, 30000, x => x?.meta && Array.isArray(x.patterns));

function buildIndex() {
  IDX.line = new Map(D.linien.map(l => [l.id, l]));
  IDX.halt = new Map(D.haltestellen.map(h => [h.halt_id, h]));
  IDX.gem = new Map((D.gemeinden || []).map(g => [g.ags, g]));
  IDX.kreis = new Map(D.kreise.map(k => [k.kreis, k]));
  // line direction -> set of districts / municipalities it serves
  IDX.lineKreise = new Map();
  IDX.lineGem = new Map();
  IDX.lineHalts = new Map();
  for (const h of D.haltestellen) {
    for (const id of h.linien || []) {
      if (!IDX.line.has(id)) continue;               // on-demand services are not in "linien"
      if (!IDX.lineKreise.has(id)) { IDX.lineKreise.set(id, new Set()); IDX.lineGem.set(id, new Set()); IDX.lineHalts.set(id, []); }
      IDX.lineKreise.get(id).add(h.kreis);
      if (h.ags) IDX.lineGem.get(id).add(h.ags);
      IDX.lineHalts.get(id).push(h.halt_id);
    }
  }
}

export const line = id => IDX.line.get(id);
export const halt = id => IDX.halt.get(id);
export const gem = ags => IDX.gem.get(ags);
export const kreis = k => IDX.kreis.get(k);
export const lineHalts = id => (IDX.lineHalts.get(id) || []).map(halt).filter(Boolean);
export const lineServesKreis = (id, k) => !k || (IDX.lineKreise.get(id) || new Set()).has(k);
export const lineServesGem = (id, ags) => (IDX.lineGem.get(id) || new Set()).has(ags);

export const kreisName = k => t(`kreis.${k}`);
export const kreisShort = k => t(`kreisShort.${k}`);
export const kreisTiny = k => t(`kreisTiny.${k}`);
export const stichtag = day => ((D.meta.stichtage || []).find(s => s.day_type === day) || {}).service_date || '';
export const isRailLine = l => l.verkehrsmittel === 'Bahn';
const SEV = /^(RE|RB|S|IC|ICE)\d/;

export const halts = (k = '') => D.haltestellen.filter(h => !k || h.kreis === k);
export const gemeinden = (k = '') => (D.gemeinden || []).filter(g => !k || g.kreis === k);
export const linesOn = (day, k = '') => D.linien.filter(l => l.tage[day] && lineServesKreis(l.id, k));

// City bus line directions with a regular headway (no rail-replacement buses):
// basis of the "15-minute headway" KPI, identical to the report.
export const cityLines = day => D.linien.filter(l => l.ref_kreis === '09161' && l.verkehrsmittel === 'Bus'
  && !SEV.test(String(l.line)) && l.tage[day] && l.tage[day].takt != null);

export function scopeKpis(k = '', day = 'werktag') {
  const hs = halts(k);
  const routes = new Set(linesOn(day, k).map(l => l.route_id));
  const base = {
    halts: hs.length,
    lines: k ? routes.size : (day === 'werktag' ? D.kpis.n_lines_werktag : routes.size),
    dep: hs.reduce((a, h) => a + (h[`dep_${day}`] || 0), 0),
    depW: hs.reduce((a, h) => a + (h.dep_werktag || 0), 0),
    depSa: hs.reduce((a, h) => a + (h.dep_samstag || 0), 0),
    depSo: hs.reduce((a, h) => a + (h.dep_sonntag || 0), 0),
    under: hs.filter(h => h.klasse_key !== 'erfuellt').length,
    classes: { erfuellt: 0, unter_grenzwert: 0, keine_abfahrt: 0, nur_bedarf: 0 },
    noSunday: hs.filter(h => h.dep_werktag > 0 && !h.dep_sonntag).length,
  };
  hs.forEach(h => { base.classes[h.klasse_key] = (base.classes[h.klasse_key] || 0) + 1; });
  if (!k && D.einwohner) {
    const e = D.einwohner;
    Object.assign(base, { ew: e.einwohner_zensus, quote: e.anteil_ausreichend_pct_nvp, quoteMild: e.anteil_ausreichend_pct_mild,
      ersch: e.anteil_erschlossen_pct_nvp, ohne: e.ohne_ausreichende_haltestelle_nvp, ohneMild: e.ohne_ausreichende_haltestelle_mild,
      bedient: { werktag: e.anteil_bedient_pct_werktag, samstag: e.anteil_bedient_pct_samstag, sonntag: e.anteil_bedient_pct_sonntag } });
  } else if (k) {
    const r = kreis(k) || {};
    Object.assign(base, { ew: r.bev_einwohner_zensus, quote: r.bev_anteil_ausreichend_pct_nvp, quoteMild: r.bev_anteil_ausreichend_pct_mild,
      ersch: r.bev_anteil_erschlossen_pct_nvp, ohne: r.bev_ohne_ausreichende_haltestelle_nvp, ohneMild: r.bev_ohne_ausreichende_haltestelle_mild,
      ewAmtlich: r.einwohner,
      bedient: { werktag: r.bev_anteil_bedient_pct_werktag, samstag: r.bev_anteil_bedient_pct_samstag, sonntag: r.bev_anteil_bedient_pct_sonntag } });
  }
  return base;
}

// Sunday supply as a share of the weekday supply, per district.
export function sundayShare() {
  const r = {};
  D.kreise.forEach(k => { r[k.kreis] = k.dep_werktag ? (k.dep_sonntag * 100) / k.dep_werktag : null; });
  return r;
}

// Review flags for a line direction on a day (derived, not a verdict).
export function lineFlags(l, day = 'werktag') {
  const x = l.tage[day];
  const f = [];
  if (!x) return f;
  const city = l.ref_kreis === '09161';
  const lim = city ? D.meta.schwellen.stadt_grenzwert_min : D.meta.schwellen.umland_verdichtet_grenzwert_min;
  if (x.takt == null) f.push('einzel');
  else if (x.takt > lim) f.push(city ? 'takt40' : 'takt120');
  // a 2-hour gap is only notable on an otherwise regular line (headway <= 60 min)
  if (x.takt != null && x.takt <= 60 && x.luecke != null && x.luecke > 120) f.push('luecke');
  if (!l.tage.sonntag) f.push('keinSonntag');
  return f;
}

export function regionAvgQuote() { return D.einwohner ? D.einwohner.anteil_ausreichend_pct_nvp : null; }
