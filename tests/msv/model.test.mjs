// Unit and integration tests for the Multi-Source Validation calculation layer (dashboard/assets/js/msv/model.js).
// Run: node tests/msv/model.test.mjs   (no browser, no network)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const m = await import(pathToFileURL(path.join(ROOT, 'dashboard/assets/js/msv/model.js')).href);
const REAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'dashboard/msv/msv.json'), 'utf8'));
const clone = o => JSON.parse(JSON.stringify(o));

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`PASS ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); }
}

// small synthetic data set with known answers
function synth() {
  return {
    format: m.FORMAT,
    meta: { analysis_dates: ['2026-12-07', '2026-12-14'], change_date: '2026-12-13', comparisons: 3, findings_total: 7, tests: { ran: 20, ok: true, failed: 0 }, evidence: 'planned_timetable', input_sha256: {} },
    sources: [{ id: 'a', scope: 'broad' }, { id: 'b', scope: 'broad' }],
    source_day: [{ source: 'a', date: '2026-12-07', status: 'published_window', trips: 10 }, { source: 'b', date: '2026-12-07', status: 'outside_source_window', trips: null }],
    comparisons: [
      { left_source: 'a', right_source: 'b', left_date: '2026-12-07', right_date: '2026-12-07', comparison: 'same_date', availability: 'both_within_window', trip_secure: 5, trip_probable: 2, trip_ambiguous: 0 },
      { left_source: 'a', right_source: 'b', left_date: '2026-12-14', right_date: '2026-12-14', comparison: 'same_date', availability: 'both_within_window', trip_secure: null, trip_probable: 1, trip_ambiguous: 1 },
      { left_source: 'a', right_source: 'a', left_date: '2026-12-07', right_date: '2026-12-14', comparison: 'cutover', availability: 'unknown_on_at_least_one_side', trip_secure: 99, trip_probable: 0, trip_ambiguous: 0 },
    ],
    migration: [
      { left_source: 'a', right_source: 'a', left_date: '2026-12-07', right_date: '2026-12-07', comparison: 'same_date', left_cohort: 20, new_omnibus2_in_district: 100, old_lines: [], examples: [] },
      { left_source: 'a', right_source: 'a', left_date: '2026-12-14', right_date: '2026-12-14', comparison: 'same_date', left_cohort: 0, new_omnibus2_in_district: 60, old_lines: [], examples: [] },
      { left_source: 'a', right_source: 'a', left_date: '2026-12-07', right_date: '2026-12-14', comparison: 'cutover', left_cohort: 20, exact_omnibus2: 15, no_unique_match: 5, target_agencies: [{ agency_id: 'x', agency: 'X', trips: 15 }], old_lines: [['L1', 20]], examples: [{ line: 'L1' }] },
    ],
    case_lines: [
      { source: 'a', line: '9', date: '2026-12-07', route_id: 'r1', trips: 3, regular_departures: 10 },
      { source: 'a', line: '9', date: '2026-12-14', route_id: 'r2', trips: 8, regular_departures: null },
      { source: 'b', line: '9', date: '2026-12-07', route_id: 'r1', trips: 3, regular_departures: null },
    ],
    rules: [
      { id: 'AGENCY_ID_MIGRATION_SUSPECTED', change_class: 'operator', executed: true, findings: 1 },
      { id: 'SOURCE_DEPARTURE_TIME_DEVIATION', change_class: 'timing', executed: true, findings: 0 },
      { id: 'SOURCE_MISSING_STOP', change_class: 'gap', executed: true, findings: 2 },
      { id: 'UNRESOLVED_MATCH', change_class: 'unresolved', executed: true, findings: 4 },
    ],
    findings: [
      { n: 1, rule: 'AGENCY_ID_MIGRATION_SUSPECTED', severity: 'review', category: 'x', left_source: 'a', right_source: 'a', count: 15 },
      { n: 2, rule: 'SOURCE_MISSING_STOP', severity: 'warning', category: 'y', left_source: 'a', right_source: 'b', entity: 'station', left_id: 's1' },
      { n: 3, rule: 'SOURCE_MISSING_STOP', severity: 'warning', category: 'y', left_source: 'b', right_source: 'a', entity: 'station', left_id: 's2' },
    ],
    unresolved_groups: [{ rule: 'UNRESOLVED_MATCH', severity: 'review', category: 'z', left_source: 'a', right_source: 'b', entity: 'route', count: 4, examples: [] }],
  };
}

test('contract: real export is valid, synthetic broken data is rejected', () => {
  assert.deepEqual(m.validate(REAL), []);
  assert.deepEqual(m.validate(synth()), []);
  const s = synth(); s.meta.findings_total = 8;
  assert.ok(m.validate(s).includes('findings_total'));
  assert.ok(m.validate({ format: 'other' }).includes('format'));
});

test('unknown is not zero: sums keep unknown values apart', () => {
  const r = m.sumKnown([{ v: 1 }, { v: null }, { v: 2 }, {}], 'v');
  assert.deepEqual(r, { sum: 3, known: 2, unknown: 2 });
  assert.deepEqual(m.sumKnown([{ v: null }], 'v'), { sum: null, known: 0, unknown: 1 });
  assert.equal(m.rate(1, 0), null);
  assert.equal(m.rate(null, 5), null);
});

test('overview: pair counts, coverage and pair-level sums only over covered pairs', () => {
  const o = m.overview(synth());
  assert.equal(o.comparisons, 3);
  assert.equal(o.sameDate, 2);
  assert.equal(o.cutover, 1);
  assert.equal(o.bothWithin, 2);
  assert.equal(o.unknownSide, 1);
  assert.deepEqual(o.secure, { sum: 5, known: 1, unknown: 1 });   // 99 of the uncovered pair excluded
  assert.equal(o.deviations, 3);                                  // operator 1 + timing 0 + gap 2
  assert.equal(o.unresolvedIdentity, 4);
});

test('change detection: classes in order, executed rules with zero hits stay visible', () => {
  const cd = m.changeDetection(synth());
  assert.deepEqual(cd.map(c => c.cls), m.CLASSES);
  const timing = cd.find(c => c.cls === 'timing');
  assert.equal(timing.count, 0);
  assert.deepEqual(timing.rules, [{ id: 'SOURCE_DEPARTURE_TIME_DEVIATION', findings: 0, executed: true }]);
  assert.equal(cd.find(c => c.cls === 'exact').count, 15);       // strict agency test only
  assert.equal(cd.find(c => c.cls === 'line').count, 1);
});

test('line attribute changes: route id change within one source only', () => {
  const l = m.lineAttributeChanges(synth().case_lines);
  assert.deepEqual(l, [{ source: 'a', line: '9', routeIds: ['r1', 'r2'], dates: ['2026-12-07', '2026-12-14'] }]);
});

test('agency case (real data): 155 trips, 121 found, 34 open, 78.1 %, both DELFI editions identical', () => {
  const nb = m.neuburg(REAL);
  assert.equal(nb.cohort, 155);
  assert.equal(nb.found, 121);
  assert.equal(nb.open, 34);
  assert.equal(nb.found + nb.open, nb.cohort);
  assert.equal(Math.round(nb.rate * 1000) / 10, 78.1);
  assert.equal(nb.editions.length, 2);
  assert.ok(nb.consistent);
  assert.equal(nb.target.agency, 'Omnibus2');
  assert.deepEqual(nb.saturday, { cohort: 24, found: 12, open: 12, rate: 0.5 });
  assert.deepEqual(nb.omnibus2InDistrict, { before: 1028, after: 618 });
});

test('M1: independent edition results and protocol CSV/JSON preserve actual zero', () => {
  const nb = m.neuburg(REAL);
  assert.deepEqual([nb.parallel, nb.first, nb.unmatched, nb.short], [121, 0, 33, 1]);
  assert.deepEqual(nb.editions.map(x => x.priorId), [73, 58]);
  const rows = m.protocolRows(REAL).filter(x => x.rule === 'AGENCY_ID_MIGRATION_SUSPECTED');
  assert.equal(rows.length, 2);
  const coll = m.m1Columns();
  assert.equal(new Set(coll.map(c => c.label)).size, coll.length);
  for (const row of rows) {
    assert.deepEqual(coll.slice(0,4).map(c => c.value(row)), [121,0,33,1]);
    assert.equal(m.exportJson(REAL, [row], {}).rows[0].parallel, 121);
  }
  assert.ok(coll.every(c => c.value({raw:{}}) === ''));
  const mod = clone(REAL);
  delete mod.migration.find(r => r.parallel === 121).parallel;
  assert.equal(m.neuburg(mod).consistent, false);
  assert.equal(m.neuburg(mod).parallel, null);
});

test('line 664 (real data): 3 -> 71 trips in DELFI Dec. and MVV, route id change only in MVV, unknown departures stay null', () => {
  const c = m.line664(REAL);
  const pairs = Object.fromEntries(c.pairs.map(p => [p.source, p]));
  assert.deepEqual([pairs.delfi_dec.before, pairs.delfi_dec.after, pairs.mvv.before, pairs.mvv.after], [3, 71, 3, 71]);
  assert.equal(pairs.mvv.routeChanged, true);
  assert.equal(pairs.delfi_dec.routeChanged, false);
  assert.deepEqual(c.routeIdChange.map(x => x.source), ['mvv']);
  assert.ok(c.rows.some(r => r.source === 'gtfsde' && r.departures === null));
  assert.ok(c.missingAfter.includes('delfi_nov') && c.missingAfter.includes('gtfsde'));
});

test('protocol: every finding is represented exactly once, filters and grouped counts', () => {
  const rows = m.protocolRows(REAL);
  assert.equal(m.findingsIn(rows), REAL.meta.findings_total);
  const full = !(REAL.meta.excluded_sources || []).length;   // fallback without the VGI feed: 818 findings
  assert.equal(m.findingsIn(rows), full ? 1140 : 818);
  assert.equal(new Set(rows.map(r => r.key)).size, rows.length);
  for (const r of REAL.rules) assert.equal(m.findingsIn(m.filterRows(rows, { rule: r.id })), r.findings, r.id);
  if (full) {
    assert.equal(m.findingsIn(m.filterRows(rows, { cls: 'gap' })), 46);
    assert.equal(m.findingsIn(m.filterRows(rows, { cls: 'unresolved' })), 1091);
  }
  const s = synth(), sr = m.protocolRows(s);
  assert.equal(m.findingsIn(m.filterRows(sr, { src: 'b' })), 6);      // both directions of a pair match a source filter
  assert.equal(m.filterRows(sr, { rule: 'NONE' }).length, 0);
});

test('export: JSON carries filters, evidence, input checksums and the represented findings', () => {
  const rows = m.filterRows(m.protocolRows(REAL), { rule: 'AGENCY_ID_MIGRATION_SUSPECTED' });
  const j = m.exportJson(REAL, rows, { rule: 'AGENCY_ID_MIGRATION_SUSPECTED' });
  assert.equal(j.format, 'ingobility-msv-protocol/1');
  assert.equal(j.evidence, 'planned_timetable');
  assert.equal(j.findings_represented, 2);
  assert.equal(j.rows.length, 2);
  assert.ok(Object.keys(j.input_sha256).length >= 9);
  assert.ok(j.rows.every(r => r.count === 121 && r.denominator === 155));
});

test('source rows: covered days and trip sums only for covered days', () => {
  const rows = Object.fromEntries(m.sourceRows(REAL).map(r => [r.id, r]));
  if (rows.vgi) assert.equal(rows.vgi.daysWithin, 3);
  assert.equal(rows.avv.daysWithin, 0);
  assert.equal(rows.avv.trips.sum, null);                           // no covered day: unknown, not 0
  assert.equal(Object.keys(rows).length, REAL.sources.length);
});

test('no overall score and no invented quality values in the export', () => {
  const txt = JSON.stringify(REAL).toLowerCase();
  for (const w of ['"score"', '"quality_score"', '"ampel"', '"error_rate"']) assert.ok(!txt.includes(w), w);
  assert.ok(REAL.rules.every(r => r.executed === true));
  assert.equal(REAL.rules.length, 10);
});

test('pure layer: no DOM, fetch or storage access', () => {
  const src = fs.readFileSync(path.join(ROOT, 'dashboard/assets/js/msv/model.js'), 'utf8').replace(/\/\/.*$/gm, '');
  for (const w of ['document.', 'window.', 'fetch(', 'localStorage', 'sessionStorage', 'import(']) assert.ok(!src.includes(w), w);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
