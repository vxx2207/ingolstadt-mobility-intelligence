// Reporting Engine, layer 7: exports.
// CSV (one report table), JSON (configuration + results) and a neutral
// table interface for the separate Excel/BI toolkit. Pure: returns data,
// the view performs the download. Numbers stay raw (no thousands separators),
// labels follow the selected language, context travels with every row.

import { REPORT_FORMAT, REPORT_VERSION } from './config.js';

export const TABLE_INTERFACE = 'ingobility-report-tables';
export const TABLE_INTERFACE_VERSION = '1.0.0';

const round = v => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : v);

// raw value of a cell for machine-readable exports
function rawCell(col, v, F) {
  if (v === null || v === undefined) return '';
  switch (col.f) {
    case 'kreis': return F.label({ t: 'kreis', v });
    case 'label': return F.label(v);
    case 'typed': return v && typeof v === 'object' ? (Array.isArray(v.v) ? v.v.map(round).join('–') : (v.f === 'text' ? (v.v ?? '') : round(v.v) ?? '')) : v;
    case 'bool': return v ? 1 : 0;
    case 'i18nText': return v[F.lang] || v.de || '';
    case 'dqKind': return F.cell(col, v);
    case 'dqSev': return F.cell(col, v);
    case 'klasse': return F.cell(col, v);
    default: return round(v);
  }
}

// context columns appended to every CSV row (a table must stay interpretable
// outside the application)
function context(model, F) {
  const s = model.stands || {};
  return [
    [F.text('rep.csv.report'), F.text(model.titleKey || `rep.type.${model.type}.t`)],
    [F.text('rep.csv.area'), F.label(model.scope && model.scope.name)],
    [F.text('rep.csv.day'), F.label({ t: 'day', v: model.config.day })],
    [F.text('rep.csv.timetable'), s.timetableExport || ''],
    [F.text('rep.csv.census'), s.census || ''],
    [F.text('rep.csv.created'), model.created],
    [F.text('rep.csv.note'), F.text('rep.csv.note.v')],
  ];
}

export function tableCsv(model, tableId, F) {
  const tb = (model.tables || []).find(x => x.id === tableId);
  if (!tb) throw new Error(`report: unknown table ${tableId}`);
  const ctx = context(model, F);
  const colLabel = c => F.text(c.label, c.day ? { day: { v: c.day, f: 'day' } } : {});
  const header = [...tb.columns.map(colLabel), ...ctx.map(c => c[0])];
  const rows = tb.rows.map(r => [...tb.columns.map(c => rawCell(c, r[c.key], F)), ...ctx.map(c => c[1])]);
  return { name: `ingobility_bericht_${model.type}_${tableId}.csv`, header, rows };
}

// Configuration and results as JSON: the language-neutral model itself.
export function reportJson(model) {
  return {
    format: REPORT_FORMAT, version: REPORT_VERSION,
    type: model.type, titleKey: model.titleKey,
    config: model.config, created: model.created, stands: model.stands, missing: model.missing,
    scope: model.scope, kpis: model.kpis, summary: model.summary, recommendations: model.recommendations,
    tables: model.tables, charts: model.charts, notes: model.notes || [], metrics: model.metrics,
    sources: model.sources, limits: model.limits,
  };
}

// Neutral table interface for the separate Excel/BI toolkit (no XLSX writer here):
// one sheet per report table with typed columns and raw values, plus metadata.
export function workbookTables(model, F) {
  const TYPE = { n: 'integer', n1: 'number', pct: 'percent', pp: 'percentage_points', text: 'string', kreis: 'string', bool: 'boolean' };
  return {
    format: TABLE_INTERFACE, version: TABLE_INTERFACE_VERSION, lang: F.lang,
    report: { type: model.type, config: model.config, created: model.created, stands: model.stands },
    sheets: (model.tables || []).map(tb => ({
      name: tb.id, title: F.text(tb.title),
      columns: tb.columns.map(c => ({ key: c.key, label: F.text(c.label, c.day ? { day: { v: c.day, f: 'day' } } : {}), type: TYPE[c.f] || 'string' })),
      rows: tb.rows.map(r => tb.columns.map(c => rawCell(c, r[c.key], F))),
    })),
    sources: (model.sources || []).map(x => (typeof x === 'string' ? x : F.text(x.key, x.vars))),
  };
}
