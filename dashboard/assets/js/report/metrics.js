// Reporting Engine, layer 2: domain metrics.
// Pure functions over the plain export objects (oepnv.json, acc/acc.json,
// dq/dq.json). No DOM, no i18n, no globals: every function can be tested in
// Node with synthetic data. All shares are population-weighted from absolute
// counts; nothing here averages percentages.

export const DAYS = ['werktag', 'samstag', 'sonntag'];
export const CITY = '09161';

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const sum = (rows, f) => rows.reduce((a, r) => a + (num(f(r)) ?? 0), 0);

// part / whole in percent; null when the base is missing or zero (never 0 %)
export function share(part, whole) {
  const p = num(part), w = num(whole);
  return p === null || w === null || w <= 0 ? null : (p * 100) / w;
}
// departures per 1,000 residents; null without a population base
export function per1000(dep, pop) {
  const d = num(dep), p = num(pop);
  return d === null || p === null || p <= 0 ? null : (d * 1000) / p;
}
// difference in percentage points; null if either side is unknown
export const ppDiff = (a, b) => (num(a) === null || num(b) === null ? null : a - b);

// Population-weighted share of residents WITH an adequately served stop:
// 100 - sum(without) / sum(population). Used for every aggregate of municipalities.
export function weightedAdequate(rows) {
  const pop = sum(rows, r => r.einwohner_zensus);
  const without = sum(rows, r => r.ohne_ausreichende_haltestelle_nvp);
  return pop > 0 ? 100 - (without * 100) / pop : null;
}

// Stop classes of a set of stops (weekday rule of the 1998 Bavarian guideline).
export function stopClasses(halts) {
  const c = { erfuellt: 0, unter_grenzwert: 0, keine_abfahrt: 0, nur_bedarf: 0 };
  halts.forEach(h => { c[h.klasse_key] = (c[h.klasse_key] || 0) + 1; });
  return { ...c, defizit: c.unter_grenzwert + c.keine_abfahrt };
}

// Departures per day type summed over stops (timetable plan values, stop events).
export function departures(halts) {
  const r = {};
  DAYS.forEach(d => { r[d] = sum(halts, h => h[`dep_${d}`]); });
  return r;
}

// Weekend supply relative to the weekday (stop departures, same stop set).
export function weekendRatio(dep) {
  return { samstag: share(dep.samstag, dep.werktag), sonntag: share(dep.sonntag, dep.werktag) };
}

// Line directions -> number of distinct lines (route_id) running on a day and
// serving at least one of the given stops. Mirrors the app's line counts.
export function linesServing(o, halts, day) {
  const ids = new Set();
  halts.forEach(h => (h.linien || []).forEach(id => ids.add(id)));
  const routes = new Set();
  (o.linien || []).forEach(l => { if (ids.has(l.id) && l.tage && l.tage[day]) routes.add(l.route_id); });
  return routes.size;
}

// Walking accessibility from the accessibility batch (modelled OSM network paths).
// lower = confirmed within the time / all residents; upper = (confirmed + unresolved) / all.
// Never mixed with straight-line distance; returns null when the area is not in the export.
export function walkAccess(acc, { level, key = null, day = 'werktag', speed = '75', minutes = 10 }) {
  if (!acc || !Array.isArray(acc.areas)) return null;
  const a = acc.areas.find(x => x.level === level && x.day_type === day
    && (level === 'vgi' || (level === 'district' ? x.district === key : x.ags === key)));
  if (!a || !(a.population > 0)) return null;
  const ok = num(a[`ok_${speed}_${minutes}`]), unk = num(a[`unk_${speed}_${minutes}`]);
  if (ok === null || unk === null) return null;
  return {
    day, speed, minutes, population: a.population, confirmed: ok, unresolved: unk,
    notComputable: num(a.pop_not_computable) ?? 0, edgeCritical: num(a.pop_edge_critical) ?? 0, unreachable: num(a.pop_unreachable) ?? 0,
    lower: share(ok, a.population), upper: share(ok + unk, a.population), unresolvedShare: share(unk, a.population),
  };
}

// Data-quality run summary: rule statuses and rules with findings by kind.
export function dqSummary(dq) {
  if (!dq || !Array.isArray(dq.results) || !Array.isArray(dq.catalog)) return null;
  const cat = new Map(dq.catalog.map(c => [c.id, c]));
  const counts = { passed: 0, findings: 0, not_executable: 0, error: 0 };
  dq.results.forEach(r => { counts[r.status] = (counts[r.status] || 0) + 1; });
  const withFindings = dq.results.filter(r => r.status === 'findings').map(r => {
    const c = cat.get(r.id) || {};
    return { id: r.id, kind: c.kind || null, severity: c.severity || null, category: c.category || null, findings: r.findings, title: { de: c.de && c.de.title, en: c.en && c.en.title } };
  });
  const sevRank = { critical: 0, warning: 1, info: 2 };
  withFindings.sort((a, b) => (sevRank[a.severity] ?? 3) - (sevRank[b.severity] ?? 3) || b.findings - a.findings);
  const byKind = {};
  withFindings.forEach(r => { byKind[r.kind] = (byKind[r.kind] || 0) + 1; });
  return {
    runId: dq.meta && dq.meta.run_id, started: dq.meta && dq.meta.started, catalogVersion: dq.meta && dq.meta.catalog_version,
    rules: dq.results.length, executed: dq.results.length - (counts.not_executable || 0), counts, byKind, withFindings,
    critical: withFindings.filter(r => r.severity === 'critical'),
  };
}

// Separate data stands of the inputs (never merged into one date).
export function dataStands(o, acc, dq) {
  const m = (o && o.meta) || {};
  const st = {};
  (m.stichtage || []).forEach(s => { st[s.day_type] = String(s.service_date || '').slice(0, 10); });
  const src = (m.quellen || []).find(q => /Export \d{2}\.\d{2}\.\d{4}/.test(q)) || '';
  const ex = src.match(/Export (\d{2})\.(\d{2})\.(\d{4})/);
  const kr = (o && o.kreise) || [];
  return {
    timetableExport: ex ? `${ex[3]}-${ex[2]}-${ex[1]}` : null,
    timetableValidity: m.feed_gueltigkeit || null,
    referenceDays: st,
    exportCreated: m.erzeugt || null,
    census: (o && o.einwohner && o.einwohner.stichtag) || null,
    officialPopulation: kr.length ? kr[0].stichtag || null : null,
    osm: (acc && acc.meta && acc.meta.osm_snapshot) || null,
    accessibilityRun: (acc && acc.meta && acc.meta.run && acc.meta.run.id) || null,
    dqRun: (dq && dq.meta && dq.meta.started) || null,
  };
}

// ---- scope metrics -------------------------------------------------------

function scopeBase(o, halts, popZensus, extra = {}) {
  const dep = departures(halts);
  const per = {};
  DAYS.forEach(d => { per[d] = per1000(dep[d], popZensus); });
  return {
    halts: halts.length, classes: stopClasses(halts), dep, ratio: weekendRatio(dep), per1000: per,
    noSunday: halts.filter(h => (h.dep_werktag || 0) > 0 && !h.dep_sonntag).length,
    lines: Object.fromEntries(DAYS.map(d => [d, linesServing(o, halts, d)])),
    popZensus, ...extra,
  };
}

// Whole VGI area: population and coverage from the population model (Zensus grid).
export function regionMetrics(o) {
  const e = o.einwohner || {};
  const gs = o.gemeinden || [];
  const base = scopeBase(o, o.haltestellen || [], num(e.einwohner_zensus));
  // weekday line count as published in the KPI table (identical to the executive dashboard)
  if (o.kpis && num(o.kpis.n_lines_werktag) !== null) base.lines.werktag = o.kpis.n_lines_werktag;
  return {
    ...base, level: 'region',
    popOfficial: sum(o.kreise || [], k => k.einwohner),
    adequate: num(e.anteil_ausreichend_pct_nvp), covered: num(e.anteil_erschlossen_pct_nvp),
    without: num(e.ohne_ausreichende_haltestelle_nvp), withoutMild: num(e.ohne_ausreichende_haltestelle_mild), adequateMild: num(e.anteil_ausreichend_pct_mild),
    served: Object.fromEntries(DAYS.map(d => [d, num(e[`anteil_bedient_pct_${d}`])])),
    municipalities: gs.length, below80: gs.filter(g => !g.erschliessung_80pct_nvp).length,
    adequateCheck: weightedAdequate(gs),
  };
}

export function districtMetrics(o, k) {
  const r = (o.kreise || []).find(x => x.kreis === k);
  if (!r) return null;
  const gs = (o.gemeinden || []).filter(g => g.kreis === k);
  const hs = (o.haltestellen || []).filter(h => h.kreis === k);
  const base = scopeBase(o, hs, num(r.bev_einwohner_zensus));
  return {
    ...base, level: 'district', key: k, name: r.name,
    popOfficial: num(r.einwohner), popOfficialDate: r.stichtag || null,
    adequate: num(r.bev_anteil_ausreichend_pct_nvp), covered: num(r.bev_anteil_erschlossen_pct_nvp),
    without: num(r.bev_ohne_ausreichende_haltestelle_nvp), withoutMild: num(r.bev_ohne_ausreichende_haltestelle_mild), adequateMild: num(r.bev_anteil_ausreichend_pct_mild),
    served: Object.fromEntries(DAYS.map(d => [d, num(r[`bev_anteil_bedient_pct_${d}`])])),
    municipalities: gs.length, below80: gs.filter(g => !g.erschliessung_80pct_nvp).length,
    adequateCheck: weightedAdequate(gs),
    // municipalities are assigned by area (polygon), district stop totals by stop id;
    // the small difference is reported, not hidden
    municipalSum: { halts: sum(gs, g => g.haltestellen), dep: Object.fromEntries(DAYS.map(d => [d, sum(gs, g => g[`abfahrten_${d}`])])) },
  };
}

export function municipalityMetrics(o, ags) {
  const g = (o.gemeinden || []).find(x => x.ags === ags);
  if (!g) return null;
  const hs = (o.haltestellen || []).filter(h => h.ags === ags);
  const base = scopeBase(o, hs, num(g.einwohner_zensus));
  return {
    ...base, level: 'municipality', key: ags, name: g.gemeinde, kreis: g.kreis,
    adequate: num(g.anteil_ausreichend_pct_nvp), covered: num(g.anteil_erschlossen_pct_nvp),
    without: num(g.ohne_ausreichende_haltestelle_nvp), withoutMild: num(g.ohne_ausreichende_haltestelle_mild), adequateMild: num(g.anteil_ausreichend_pct_mild),
    served: Object.fromEntries(DAYS.map(d => [d, num(g[`anteil_bedient_pct_${d}`])])),
    meets80: !!g.erschliessung_80pct_nvp,
    // the stop table of the export: counted by area, departures as in the municipality record
    record: { halts: num(g.haltestellen), served: num(g.haltestellen_bedient), under: num(g.haltestellen_unter_grenzwert), noSunday: num(g.haltestellen_ohne_sonntag) },
  };
}

// Municipality ranking inside a district (or the whole area), sorted by adequate share.
export function municipalityRanking(o, k = '', day = 'werktag') {
  const avg = num((o.einwohner || {}).anteil_ausreichend_pct_nvp);
  return (o.gemeinden || []).filter(g => !k || g.kreis === k).map(g => ({
    ags: g.ags, gemeinde: g.gemeinde, kreis: g.kreis, einwohner: g.einwohner_zensus,
    adequate: num(g.anteil_ausreichend_pct_nvp), without: num(g.ohne_ausreichende_haltestelle_nvp),
    deltaRegion: ppDiff(g.anteil_ausreichend_pct_nvp, avg), served: num(g[`anteil_bedient_pct_${day}`]),
    dep: num(g[`abfahrten_${day}`]), per1000: per1000(g[`abfahrten_${day}`], g.einwohner_zensus), meets80: !!g.erschliessung_80pct_nvp,
  })).sort((a, b) => (a.adequate ?? 101) - (b.adequate ?? 101) || a.gemeinde.localeCompare(b.gemeinde, 'de'));
}

// Weakest served stops (weekday departures > 0), for municipality profiles.
export function weakestStops(o, ags, n = 5) {
  return (o.haltestellen || []).filter(h => h.ags === ags && h.dep_werktag > 0)
    .sort((a, b) => a.dep_werktag - b.dep_werktag || a.halt_name.localeCompare(b.halt_name, 'de')).slice(0, n)
    .map(h => ({ id: h.halt_id, name: h.halt_name, klasse: h.klasse_key, werktag: h.dep_werktag, samstag: h.dep_samstag, sonntag: h.dep_sonntag }));
}
