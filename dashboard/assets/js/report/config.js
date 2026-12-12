// Reporting Engine, layer 4: report configuration and registry.
// Which report types exist, which are implemented, and validation of a
// configuration against the loaded data. Pure; no DOM.
import { DAYS } from './metrics.js';

export const REPORT_FORMAT = 'ingobility-report';
export const REPORT_VERSION = '1.0.0';

// status "live" = implemented and validated; "planned" = prepared in the
// architecture only and never offered in the user interface.
export const REPORT_TYPES = [
  { id: 'management', icon: 'gauge', status: 'live', level: 'region' },
  { id: 'kreis', icon: 'map', status: 'live', level: 'district' },
  { id: 'gemeinde', icon: 'building', status: 'live', level: 'municipality' },
  { id: 'linien', icon: 'route', status: 'planned', level: 'line' },
  { id: 'wochenende', icon: 'calendar', status: 'planned', level: 'region' },
  { id: 'datenqualitaet', icon: 'shield', status: 'planned', level: 'region' },
  { id: 'szenario', icon: 'sliders', status: 'planned', level: 'scenario' },
  { id: 'fahrplanwechsel', icon: 'diff', status: 'planned', level: 'region' },
];

export const liveTypes = () => REPORT_TYPES.filter(r => r.status === 'live');
export const typeById = id => REPORT_TYPES.find(r => r.id === id) || null;

// Normalise a raw configuration (URL parameters or an imported JSON file).
// Returns the configuration that will be built plus validation errors; an
// invalid configuration is never silently replaced by another area.
export function normalizeConfig(raw = {}, o = null) {
  const errors = [];
  const type = typeById(raw.type) && typeById(raw.type).status === 'live' ? raw.type : null;
  if (raw.type && !type) errors.push({ code: typeById(raw.type) ? 'type.planned' : 'type.unknown', value: String(raw.type) });
  const day = DAYS.includes(raw.day) ? raw.day : 'werktag';
  if (raw.day && !DAYS.includes(raw.day)) errors.push({ code: 'day.unknown', value: String(raw.day) });
  const cfg = { type: type || 'management', day, kreis: '', ags: '' };
  const kreise = new Set(((o && o.kreise) || []).map(k => k.kreis));
  const gems = new Map(((o && o.gemeinden) || []).map(g => [g.ags, g]));
  if (cfg.type === 'kreis') {
    if (raw.kreis && kreise.has(raw.kreis)) cfg.kreis = raw.kreis;
    else errors.push({ code: raw.kreis ? 'kreis.unknown' : 'kreis.missing', value: String(raw.kreis || '') });
  }
  if (cfg.type === 'gemeinde') {
    const g = gems.get(raw.ags);
    if (g) { cfg.ags = g.ags; cfg.kreis = g.kreis; } else errors.push({ code: raw.ags ? 'ags.unknown' : 'ags.missing', value: String(raw.ags || '') });
  }
  // an unknown type, area or municipality blocks the report (no silent fallback);
  // an unknown day type falls back to the weekday and is reported
  const complete = !errors.some(e => /^(type|kreis|ags)\./.test(e.code));
  return { config: cfg, errors, complete };
}
