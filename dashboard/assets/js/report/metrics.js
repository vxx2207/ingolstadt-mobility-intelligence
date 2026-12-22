// Reporting Engine, layer 2: domain metrics.
// Pure functions over the plain export objects (oepnv.json, acc/acc.json,
// dq/dq.json). No DOM, no i18n, no globals: every function can be tested in
// Node with synthetic data. All shares are population-weighted from absolute
// counts; nothing here averages percentages.

export const DAYS = ['werktag', 'samstag', 'sonntag'];
export const CITY = '09161';

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = v => typeof v === 'boolean' ? v : null;
const stateOf = (known, n) => !n ? 'not_applicable' : !known ? 'unknown' : known < n ? 'partial' : 'complete';

// A total exists only for a complete population. Keep any subtotal with its coverage.
export function aggregate(rows, select, expected = rows.length) {
  let known = 0, value = 0;
  for (const row of rows) {
    const v = num(select(row));
    if (v !== null) { value += v; known++; }
  }
  // A dropped input row is just as unknown as a missing field. An empty
  // selection has no defined sum, even when the parent expected more rows.
  const n = Math.max(rows.length, expected);
  const state = stateOf(known, rows.length === 0 ? 0 : n);
  return {
    state, known, missing: n - known, total: state === 'complete' ? value : null,
    ...(state === 'partial' ? { subtotal: value } : {}),
  };
}
const sum = (rows, select) => aggregate(rows, select).total;
const below80 = gs => aggregate(gs, g => {
  const flag = bool(g.erschliessung_80pct_nvp);
  return flag === null ? null : flag ? 0 : 1;
});
const denominator = n => !Number.isFinite(n) || n < 0 ? 'unknown' : n === 0 ? 'not_applicable' : 'complete';
const quotientState = (part, base) => {
  if (part.state === 'not_applicable') return part.state;
  return denominator(base) === 'complete' ? part.state : denominator(base);
};
const byDay = fn => Object.fromEntries(DAYS.map(d => [d, fn(d)]));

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
  return pop !== null && pop > 0 && without !== null ? 100 - (without * 100) / pop : null;
}

// Stop classes of a set of stops (weekday rule of the 1998 Bavarian guideline).
export function stopClasses(halts) {
  const c = { erfuellt: 0, unter_grenzwert: 0, keine_abfahrt: 0, nur_bedarf: 0 };
  if (!halts.length || halts.some(h => !Object.hasOwn(c, h.klasse_key))) {
    return Object.fromEntries([...Object.keys(c), 'defizit'].map(k => [k, null]));
  }
  halts.forEach(h => { c[h.klasse_key]++; });
  return { ...c, defizit: c.unter_grenzwert + c.keine_abfahrt };
}

// Departures per day type summed over stops (timetable plan values, stop events).
const departureStats = (halts, expected) => byDay(d => aggregate(halts, h => h[`dep_${d}`], expected));
export function departures(halts) {
  const stats = departureStats(halts);
  return byDay(d => stats[d].total);
}

// Weekend supply relative to the weekday (stop departures, same stop set).
export function weekendRatio(dep) {
  return { samstag: share(dep.samstag, dep.werktag), sonntag: share(dep.sonntag, dep.werktag) };
}

// Line directions -> number of distinct lines (route_id) running on a day and
// serving at least one of the given stops. Mirrors the app's line counts.
export function linesServing(o, halts, day) {
  if (!Array.isArray(o.linien) || halts.some(h => !Array.isArray(h.linien))) return null;
  const ids = new Set();
  halts.forEach(h => h.linien.forEach(id => ids.add(id)));
  const routes = new Set();
  for (const l of o.linien) {
    if (!ids.has(l.id)) continue;
    if (!l.tage || l.route_id == null) return null;
    if (l.tage[day]) routes.add(l.route_id);
  }
  // The reporting universe is the published route table. Stop references to
  // directions outside that table cannot contribute an additional route.
  return routes.size;
}

// Walking accessibility from the accessibility batch (modelled OSM network paths).
// lower = confirmed within the time / all residents; upper = (confirmed + unresolved) / all.
// Never mixed with straight-line distance; returns null when the area is not in the export.
export function walkAccess(acc, { level, key = null, day = 'werktag', speed = '75', minutes = 10 }) {
  if (!acc || !Array.isArray(acc.areas)) return null;
  const a = acc.areas.find(x => x.level === level && x.day_type === day
    && (level === 'vgi' || (level === 'district' ? x.district === key : x.ags === key)));
  if (!a || !Number.isFinite(a.population) || a.population <= 0) return null;
  const ok = num(a[`ok_${speed}_${minutes}`]), unk = num(a[`unk_${speed}_${minutes}`]);
  if (ok === null || unk === null || ok < 0 || unk < 0 || ok + unk > a.population) return null;
  return {
    day, speed, minutes, population: a.population, confirmed: ok, unresolved: unk,
    notComputable: num(a.pop_not_computable), edgeCritical: num(a.pop_edge_critical), unreachable: num(a.pop_unreachable),
    lower: share(ok, a.population), upper: share(ok + unk, a.population), unresolvedShare: share(unk, a.population),
  };
}

// Data-quality run summary: rule statuses and rules with findings by kind.
export function dqSummary(dq) {
  if (!dq || !Array.isArray(dq.results) || !dq.results.length || !Array.isArray(dq.catalog)) return null;
  const cat = new Map(dq.catalog.map(c => [c.id, c]));
  const counts = { passed: 0, findings: 0, not_executable: 0, error: 0 };
  if (dq.results.some(r => !Object.hasOwn(counts, r.status))) return null;
  dq.results.forEach(r => { counts[r.status]++; });
  const withFindings = dq.results.filter(r => r.status === 'findings').map(r => {
    const c = cat.get(r.id) || {};
    return { id: r.id, kind: c.kind || null, severity: c.severity || null, category: c.category || null, findings: num(r.findings), title: { de: c.de && c.de.title, en: c.en && c.en.title } };
  });
  const sevRank = { critical: 0, warning: 1, info: 2 };
  withFindings.sort((a, b) => (sevRank[a.severity] ?? 3) - (sevRank[b.severity] ?? 3) || (b.findings ?? -1) - (a.findings ?? -1));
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

function scopeBase(o, halts, popZensus, record) {
  const expected = num(record?.n_halts) ?? num(record?.haltestellen) ?? halts.length;
  const stats = departureStats(halts, expected);
  // A municipality explicitly reporting zero stops AND zero events supplies real zeros.
  // Never infer that from missing rows alone.
  if (!halts.length && record?.haltestellen === 0) {
    for (const d of DAYS) {
      if (record[`abfahrten_${d}`] === 0) stats[d] = aggregate([0], x => x);
    }
  }
  const dep = byDay(d => stats[d].total);
  const noSunday = aggregate(halts, h => {
    if (num(h.dep_werktag) === null || num(h.dep_sonntag) === null) return null;
    return h.dep_werktag > 0 && h.dep_sonntag === 0 ? 1 : 0;
  }, expected);
  const status = {
    departures: stats, noSunday, population: denominator(popZensus),
    per1000: byDay(d => quotientState(stats[d], popZensus)),
    ratio: Object.fromEntries(['samstag', 'sonntag'].map(d => [d, quotientState(stats[d], dep.werktag)])),
  };
  return {
    halts: halts.length, classes: stopClasses(dep.werktag === null ? [] : halts), dep, ratio: weekendRatio(dep),
    per1000: byDay(d => per1000(dep[d], popZensus)), noSunday: noSunday.total, status,
    lines: byDay(d => dep[d] === null ? null : linesServing(o, halts, d)), popZensus,
  };
}

function groupMetrics(gs) {
  const flags = below80(gs);
  const pairs = gs.filter(g => num(g.einwohner_zensus) !== null && num(g.ohne_ausreichende_haltestelle_nvp) !== null);
  const adequateCheck = weightedAdequate(gs);
  const state = pairs.length && pairs.length === gs.length && adequateCheck === null
    ? 'not_applicable' : stateOf(pairs.length, gs.length);
  return {
    municipalities: gs.length, below80: flags.total, adequateCheck,
    groupStatus: { below80: flags, adequateCheck: { state, known: pairs.length, missing: gs.length - pairs.length } },
  };
}

// Whole VGI area: population and coverage from the population model (Zensus grid).
export function regionMetrics(o) {
  const e = o.einwohner || {};
  const gs = o.gemeinden || [];
  const base = scopeBase(o, o.haltestellen || [], num(e.einwohner_zensus), o.kpis);
  // weekday line count as published in the KPI table (identical to the executive dashboard)
  if (base.dep.werktag !== null && o.kpis && num(o.kpis.n_lines_werktag) !== null) base.lines.werktag = o.kpis.n_lines_werktag;
  return {
    ...base, level: 'region',
    popOfficial: sum(o.kreise || [], k => k.einwohner),
    adequate: num(e.anteil_ausreichend_pct_nvp), covered: num(e.anteil_erschlossen_pct_nvp),
    without: num(e.ohne_ausreichende_haltestelle_nvp), withoutMild: num(e.ohne_ausreichende_haltestelle_mild), adequateMild: num(e.anteil_ausreichend_pct_mild),
    served: Object.fromEntries(DAYS.map(d => [d, num(e[`anteil_bedient_pct_${d}`])])),
    ...groupMetrics(gs),
  };
}

export function districtMetrics(o, k) {
  const r = (o.kreise || []).find(x => x.kreis === k);
  if (!r) return null;
  const gs = (o.gemeinden || []).filter(g => g.kreis === k);
  const hs = (o.haltestellen || []).filter(h => h.kreis === k);
  const base = scopeBase(o, hs, num(r.bev_einwohner_zensus), r);
  return {
    ...base, level: 'district', key: k, name: r.name,
    popOfficial: num(r.einwohner), popOfficialDate: r.stichtag || null,
    adequate: num(r.bev_anteil_ausreichend_pct_nvp), covered: num(r.bev_anteil_erschlossen_pct_nvp),
    without: num(r.bev_ohne_ausreichende_haltestelle_nvp), withoutMild: num(r.bev_ohne_ausreichende_haltestelle_mild), adequateMild: num(r.bev_anteil_ausreichend_pct_mild),
    served: Object.fromEntries(DAYS.map(d => [d, num(r[`bev_anteil_bedient_pct_${d}`])])),
    ...groupMetrics(gs),
    // municipalities are assigned by area (polygon), district stop totals by stop id;
    // the small difference is reported, not hidden
    municipalSum: { halts: sum(gs, g => g.haltestellen), dep: Object.fromEntries(DAYS.map(d => [d, sum(gs, g => g[`abfahrten_${d}`])])) },
  };
}

export function municipalityMetrics(o, ags) {
  const g = (o.gemeinden || []).find(x => x.ags === ags);
  if (!g) return null;
  const hs = (o.haltestellen || []).filter(h => h.ags === ags);
  const base = scopeBase(o, hs, num(g.einwohner_zensus), g);
  return {
    ...base, level: 'municipality', key: ags, name: g.gemeinde, kreis: g.kreis,
    adequate: num(g.anteil_ausreichend_pct_nvp), covered: num(g.anteil_erschlossen_pct_nvp),
    without: num(g.ohne_ausreichende_haltestelle_nvp), withoutMild: num(g.ohne_ausreichende_haltestelle_mild), adequateMild: num(g.anteil_ausreichend_pct_mild),
    served: Object.fromEntries(DAYS.map(d => [d, num(g[`anteil_bedient_pct_${d}`])])),
    meets80: bool(g.erschliessung_80pct_nvp),
    // the stop table of the export: counted by area, departures as in the municipality record
    record: { halts: num(g.haltestellen), served: num(g.haltestellen_bedient), under: num(g.haltestellen_unter_grenzwert), noSunday: num(g.haltestellen_ohne_sonntag) },
  };
}

// Municipality ranking inside a district (or the whole area), sorted by adequate share.
export function municipalityRanking(o, k = '', day = 'werktag') {
  const avg = num((o.einwohner || {}).anteil_ausreichend_pct_nvp);
  return (o.gemeinden || []).filter(g => !k || g.kreis === k).map(g => ({
    ags: g.ags, gemeinde: g.gemeinde, kreis: g.kreis, einwohner: num(g.einwohner_zensus),
    adequate: num(g.anteil_ausreichend_pct_nvp), without: num(g.ohne_ausreichende_haltestelle_nvp),
    deltaRegion: ppDiff(g.anteil_ausreichend_pct_nvp, avg), served: num(g[`anteil_bedient_pct_${day}`]),
    dep: num(g[`abfahrten_${day}`]), per1000: per1000(g[`abfahrten_${day}`], g.einwohner_zensus), meets80: bool(g.erschliessung_80pct_nvp),
  })).sort((a, b) => (a.adequate ?? 101) - (b.adequate ?? 101) || a.gemeinde.localeCompare(b.gemeinde, 'de'));
}

// Weakest served stops (weekday departures > 0), for municipality profiles.
export function weakestStops(o, ags, n = 5) {
  return (o.haltestellen || []).filter(h => h.ags === ags && Number.isFinite(h.dep_werktag) && h.dep_werktag > 0)
    .sort((a, b) => a.dep_werktag - b.dep_werktag || a.halt_name.localeCompare(b.halt_name, 'de')).slice(0, n)
    .map(h => ({ id: h.halt_id, name: h.halt_name, klasse: h.klasse_key, werktag: h.dep_werktag, samstag: num(h.dep_samstag), sonntag: num(h.dep_sonntag) }));
}
