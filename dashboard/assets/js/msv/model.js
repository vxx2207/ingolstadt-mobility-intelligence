// Multi-Source Validation (3.4): pure calculation layer. No DOM, fetch or storage access.
// Input is dashboard/msv/msv.json (scripts/msv_export.py, copied and counted from the pilot results).
// Every value is a copy or a count/sum over that file; unknown values stay null (never 0).

export const FORMAT = 'ingobility-msv/1';

// Change classes of the module, in display order. A class is a reading aid for review, not a cause.
//  secure      pair-level identity "secure" (stable trip id, same route pair, complete ordered stops,
//              times at all stops, at most 60 min apart). NOT "exactly identical".
//  exact       matching line, ordered station families and departure seconds in the district:
//              tested only in the agency case (strict test of the pilot).
//  operator    agency listing for review (rule AGENCY_ID_MIGRATION_SUSPECTED)
//  timing      changed timings (rule SOURCE_DEPARTURE_TIME_DEVIATION, secure pairs on the same day)
//  line        changed line attributes (route id of the same public line, selected case lines only)
//  gap         possible delivery or coverage gap (missing route/stop, calendar cut-off)
//  unresolved  deviation without a determined cause (unresolved identity, trip count, duplicates)
//  provenance  provenance and calendar structure (checksum label, redundant calendar additions)
export const CLASSES = ['secure', 'exact', 'operator', 'timing', 'line', 'gap', 'unresolved', 'provenance'];

export const isNum = v => typeof v === 'number' && Number.isFinite(v);
export const rate = (a, b) => (isNum(a) && isNum(b) && b > 0 ? a / b : null);

// Sum that keeps unknown values apart: { sum, known, unknown }. sum is null if nothing is known.
export function sumKnown(rows, key) {
  let sum = 0, known = 0, unknown = 0;
  for (const r of rows) {
    if (isNum(r[key])) { sum += r[key]; known++; } else unknown++;
  }
  return { sum: known ? sum : null, known, unknown };
}

export function validate(M) {
  const errors = [];
  if (!M || M.format !== FORMAT) errors.push('format');
  for (const k of ['sources', 'source_day', 'comparisons', 'migration', 'case_lines', 'rules', 'findings', 'unresolved_groups']) {
    if (!M || !Array.isArray(M[k])) errors.push(k);
  }
  if (!errors.length) {
    const counted = M.findings.length + M.unresolved_groups.reduce((a, g) => a + g.count, 0);
    if (counted !== M.meta.findings_total) errors.push('findings_total');
    if (M.comparisons.length !== M.meta.comparisons) errors.push('comparisons');
  }
  return errors;
}

export const ruleHits = (M, id) => (M.rules.find(r => r.id === id) || {}).findings ?? null;

// ---- executive overview -----------------------------------------------------
export function overview(M) {
  const c = M.comparisons;
  const both = c.filter(r => r.availability === 'both_within_window');
  const unresolvedIdentity = ruleHits(M, 'UNRESOLVED_MATCH');
  const deviationRules = M.rules.filter(r => ['operator', 'timing', 'gap'].includes(r.change_class));
  return {
    sources: M.sources.length,
    dates: M.meta.analysis_dates,
    firstDate: M.meta.analysis_dates[0],
    lastDate: M.meta.analysis_dates[M.meta.analysis_dates.length - 1],
    comparisons: c.length,
    sameDate: c.filter(r => r.comparison === 'same_date').length,
    cutover: c.filter(r => r.comparison === 'cutover').length,
    bothWithin: both.length,
    unknownSide: c.length - both.length,
    // pair-level counts summed over the comparisons with coverage on both sides (a trip can appear in
    // several pairs: this is a count of pairings, not of distinct trips)
    secure: sumKnown(both, 'trip_secure'),
    probable: sumKnown(both, 'trip_probable'),
    ambiguous: sumKnown(both, 'trip_ambiguous'),
    findings: M.meta.findings_total,
    deviations: deviationRules.reduce((a, r) => a + r.findings, 0),
    unresolvedIdentity,
    tests: M.meta.tests,
  };
}

// ---- change detection -------------------------------------------------------
// Route id changes of the same public line within one source across the analysed dates. Only for the
// selected case lines of the pilot; no statement about all lines.
export function lineAttributeChanges(caseLines) {
  const by = new Map();
  for (const r of caseLines) {
    const k = `${r.source}|${r.line}`;
    if (!by.has(k)) by.set(k, { source: r.source, line: r.line, routeIds: new Set(), dates: [] });
    const e = by.get(k);
    if (r.route_id) e.routeIds.add(r.route_id);
    e.dates.push(r.date);
  }
  return [...by.values()].filter(e => e.routeIds.size > 1)
    .map(e => ({ source: e.source, line: e.line, routeIds: [...e.routeIds], dates: [...new Set(e.dates)].sort() }));
}

export function changeDetection(M) {
  const ov = overview(M);
  const byClass = cls => M.rules.filter(r => r.change_class === cls);
  const nb = neuburg(M);
  const lines = lineAttributeChanges(M.case_lines);
  const out = {
    secure: { count: ov.secure.sum, unit: 'pairings', pairs: ov.bothWithin, rules: [] },
    exact: { count: nb ? nb.found : null, unit: 'trips', scope: 'agency_case', rules: [] },
    line: { count: lines.length, unit: 'case_lines', items: lines, rules: [] },
  };
  for (const cls of ['operator', 'timing', 'gap', 'unresolved', 'provenance']) {
    const rules = byClass(cls);
    out[cls] = { count: rules.reduce((a, r) => a + r.findings, 0), unit: 'findings', rules: rules.map(r => ({ id: r.id, findings: r.findings, executed: r.executed })) };
  }
  return CLASSES.map(cls => ({ cls, ...out[cls] }));
}

// ---- case study: county agency 13086 Neuburg-Schrobenhausen -> Omnibus2 -------------------------
export function neuburg(M) {
  const cut = M.migration.filter(r => r.comparison === 'cutover' && r.left_cohort > 0);
  const mon = cut.filter(r => r.left_date === '2026-12-07' && r.right_date === '2026-12-14');
  const sat = cut.filter(r => r.left_date === '2026-12-12' && r.right_date === '2026-12-19');
  if (!mon.length) return null;
  const m = mon[0];
  const breakdown = r => ({
    parallel: r.parallel ?? null, first: r.first_observed ?? null,
    unmatched: r.no_target ?? null, short: r.insufficient ?? null,
  });
  const comparable = ['left_cohort', 'exact_omnibus2', 'no_unique_match', 'parallel',
    'first_observed', 'no_target', 'insufficient'];
  const same = M.migration.find(r => r.comparison === 'same_date' && r.left_date === '2026-12-07' && r.left_source === m.left_source)
    || M.migration.find(r => r.comparison === 'same_date' && r.left_date === '2026-12-07');
  const after = M.migration.find(r => r.comparison === 'same_date' && r.left_date === '2026-12-14');
  return {
    ...breakdown(m),
    cohort: m.left_cohort,
    found: m.exact_omnibus2,
    open: m.no_unique_match,
    rate: rate(m.exact_omnibus2, m.left_cohort),
    target: (m.target_agencies || [])[0] || null,
    editions: mon.map(r => ({ source: r.left_source, ...breakdown(r), priorId: r.target_id_preexisting ?? null, cohort: r.left_cohort, found: r.exact_omnibus2, open: r.no_unique_match })),
    consistent: mon.length === 2 && new Set(mon.map(r => r.left_source)).size === 2
      && mon.every(r => comparable.every(k => Number.isInteger(r[k]) && r[k] === m[k])),
    oldLines: m.old_lines.length,
    saturday: sat.length ? { cohort: sat[0].left_cohort, found: sat[0].exact_omnibus2, open: sat[0].no_unique_match, rate: rate(sat[0].exact_omnibus2, sat[0].left_cohort) } : null,
    omnibus2InDistrict: { before: same ? same.new_omnibus2_in_district : null, after: after ? after.new_omnibus2_in_district : null },
    examples: m.examples || [],
  };
}

// ---- case study: MVV regional bus 664 ------------------------------------------------------------
export function line664(M) {
  const rows = M.case_lines.filter(r => r.line === '664')
    .map(r => ({ source: r.source, date: r.date, route_id: r.route_id, agency: r.agency, trips: r.trips,
      departures: isNum(r.regular_departures) ? r.regular_departures : null, events: r.timed_nonterminal_events }))
    .sort((a, b) => (a.source === b.source ? a.date.localeCompare(b.date) : a.source.localeCompare(b.source)));
  const by = s => rows.filter(r => r.source === s);
  const mon = (s, d) => by(s).find(r => r.date === d) || null;
  const pair = s => {
    const a = mon(s, '2026-12-07'), b = mon(s, '2026-12-14');
    return a && b ? { source: s, before: a.trips, after: b.trips, depBefore: a.departures, depAfter: b.departures, routeChanged: a.route_id !== b.route_id } : null;
  };
  const sources = [...new Set(rows.map(r => r.source))];
  return {
    rows,
    sources,
    pairs: sources.map(pair).filter(Boolean),
    // sources without a row on a Monday after the change: export coverage, not a statement on service
    missingAfter: sources.filter(s => !mon(s, '2026-12-14')),
    routeIdChange: lineAttributeChanges(M.case_lines.filter(r => r.line === '664')),
  };
}

// ---- protocol ---------------------------------------------------------------
const CLS_OF = M => Object.fromEntries(M.rules.map(r => [r.id, r.change_class]));

export function protocolRows(M) {
  const cls = CLS_OF(M);
  const rows = M.findings.map(f => ({
    key: `f${f.n}`, rule: f.rule, cls: cls[f.rule], severity: f.severity, category: f.category,
    left: f.left_source || f.source || null, right: f.right_source || null,
    leftDate: f.left_date || f.date || null, rightDate: f.right_date || null,
    comparison: f.comparison || null, entity: f.entity || (f.route || f.left_route ? 'route' : null),
    object: f.left_id || f.left_route || f.route || f.left_trip || f.detail || null,
    count: isNum(f.count) ? f.count : 1, grouped: false, raw: f,
  }));
  M.unresolved_groups.forEach((g, i) => rows.push({
    key: `u${i + 1}`, rule: g.rule, cls: cls[g.rule], severity: g.severity, category: g.category,
    left: g.left_source, right: g.right_source, leftDate: g.left_date, rightDate: g.right_date,
    comparison: g.comparison, entity: g.entity, object: null, count: g.count, grouped: true, raw: g,
  }));
  return rows;
}

export function filterRows(rows, { rule = '', cls = '', src = '' } = {}) {
  return rows.filter(r => (!rule || r.rule === rule) && (!cls || r.cls === cls) && (!src || r.left === src || r.right === src));
}

// Number of findings represented by rows (a grouped row stands for `count` findings).
export const findingsIn = rows => rows.reduce((a, r) => a + (r.grouped ? r.count : 1), 0);

// ---- source comparison ------------------------------------------------------
// Comparison dimensions of the task and their availability in the pilot data.
export const DIMENSIONS = [
  ['region', 'available'], ['day', 'available'], ['lines', 'available'], ['stops', 'available'],
  ['trips', 'available'], ['operator', 'partial'], ['calendar', 'available'], ['pickup', 'partial'],
  ['stopattrs', 'missing'], ['shapes', 'missing'], ['fares', 'missing'], ['realtime', 'missing'],
];

export function sourceRows(M) {
  return M.sources.map(s => {
    const days = M.source_day.filter(d => d.source === s.id);
    const within = days.filter(d => d.status === 'published_window');
    return { ...s, days: days.length, daysWithin: within.length, trips: sumKnown(within, 'trips') };
  });
}

// ---- export -----------------------------------------------------------------
// Do not coerce absent cohort data on unrelated rows to zero.
export function m1Columns() {
  return ['parallel', 'first_observed', 'no_target', 'insufficient', 'target_id_preexisting',
    'from_agency', 'to_agency', 'region_manifest_sha256'].map(label =>
    ({ label, value: r => r.raw[label] ?? '' }));
}

export function exportJson(M, rows, filters) {
  return {
    format: 'ingobility-msv-protocol/1',
    filters,
    evidence: M.meta.evidence,
    analysis_dates: M.meta.analysis_dates,
    input_sha256: M.meta.input_sha256,
    licence: M.meta.licence || null,
    findings_represented: findingsIn(rows),
    rows: rows.map(r => r.raw),
  };
}
