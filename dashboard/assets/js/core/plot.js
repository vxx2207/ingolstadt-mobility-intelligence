// Chart layer: lazy-loads the local Plotly bundle once and applies the
// Ingobility chart theme. Charts render when they scroll into view.
import { esc, whenVisible } from './dom.js';
import { lang } from './i18n.js';

let P = null;
export function loadPlotly() {
  if (!P) {
    P = new Promise((resolve, reject) => {
      if (window.Plotly) { resolve(themePlotly(window.Plotly)); return; }
      const s = document.createElement('script');
      s.src = 'vendor/plotly-2.35.2.min.js';
      s.async = true;
      s.onload = () => resolve(themePlotly(window.Plotly));
      s.onerror = () => { P = null; s.remove(); reject(new Error('Plotly could not be loaded')); };
      document.head.appendChild(s);
    });
  }
  return P;
}

// Ingobility 3.0 palette: Donau-Petrol, deep navy, terracotta (see assets/css/tokens.css).
// Names kept for compatibility: navy = dark petrol accent, blue = petrol, sky = light petrol.
export const C = {
  navy: '#0B4F5E', blue: '#0F6275', sky: '#5FB3C6', dark: '#0B192C', green: '#2F8A5B', lime: '#5FC6D8', terra: '#B44B07',
  text: '#0F172A', muted: '#4E5D70', border: '#E2E8F0', grid: '#EDF1F5',
  ok: '#047857', warn: '#D97706', crit: '#B91C1C', slate: '#94A3B8',
};
// One colour per day type, used everywhere (charts, legends, chips): petrol, light petrol, terracotta.
export const DAYC = { werktag: '#0B4F5E', samstag: '#4FA6BA', sonntag: '#B44B07' };
// One colour per district (categorical, colour-vision-deficiency safe: dark/light petrol, terracotta, navy).
export const KREISC = { '09161': '#0F6275', '09176': '#6BB8C9', '09185': '#B44B07', '09186': '#0B192C' };
// Stop classification on maps: petrol/terracotta contrast instead of green/red.
export const KLASSEC = { erfuellt: '#0F6275', unter_grenzwert: '#D9772E', nur_bedarf: '#7C5CC4', keine_abfahrt: '#94A3B8' };

// Map colours that depend on the theme (borders between areas, gap cells, outlines).
export const MAPC = { line: '#FFFFFF', gap: '#111827', outline: '#94A3B8', rail: '#FFFFFF' };

const AX = {
  gridcolor: C.grid, linecolor: C.border, zerolinecolor: C.border, color: C.muted,
  tickfont: { size: 11.5, color: C.muted }, title: { font: { size: 12, color: C.muted } }, automargin: true,
};

// Light and dark chart palettes (4.0). The exported objects are updated in place, so every view reads the
// active palette when it draws; the shell re-renders the view after a theme change. Same hues, only the
// lightness changes, so classes keep their meaning across both modes.
const PALETTE = {
  light: {
    C: { navy: '#0B4F5E', blue: '#0F6275', sky: '#5FB3C6', dark: '#0B192C', green: '#2F8A5B', lime: '#5FC6D8', terra: '#B44B07', text: '#0F172A', muted: '#4E5D70', border: '#E2E8F0', grid: '#EDF1F5', ok: '#047857', warn: '#D97706', crit: '#B91C1C', slate: '#94A3B8' },
    DAYC: { werktag: '#0B4F5E', samstag: '#4FA6BA', sonntag: '#B44B07' },
    KREISC: { '09161': '#0F6275', '09176': '#6BB8C9', '09185': '#B44B07', '09186': '#0B192C' },
    KLASSEC: { erfuellt: '#0F6275', unter_grenzwert: '#D9772E', nur_bedarf: '#7C5CC4', keine_abfahrt: '#94A3B8' },
    MAPC: { line: '#FFFFFF', gap: '#111827', outline: '#94A3B8', rail: '#FFFFFF' },
  },
  dark: {
    C: { navy: '#7FD0DE', blue: '#5CC0D2', sky: '#2F7F91', dark: '#E6EDF3', green: '#5DD3A1', lime: '#5CC0D2', terra: '#F0A06A', text: '#E6EDF3', muted: '#A9B6C3', border: '#33424F', grid: '#22303D', ok: '#5DD3A1', warn: '#F5B266', crit: '#FF8A8A', slate: '#8E9CAA' },
    DAYC: { werktag: '#5CC0D2', samstag: '#2F7F91', sonntag: '#F0A06A' },
    KREISC: { '09161': '#5CC0D2', '09176': '#2F7F91', '09185': '#F0A06A', '09186': '#E6EDF3' },
    KLASSEC: { erfuellt: '#5CC0D2', unter_grenzwert: '#F5A35A', nur_bedarf: '#A98EE8', keine_abfahrt: '#8E9CAA' },
    MAPC: { line: '#0B1520', gap: '#F5F7F9', outline: '#5B6B7C', rail: '#111D29' },
  },
};
export let chartTheme = 'light';

// Dark mode for every chart and map, including views that call Plotly.react directly: fixed light → dark
// pairs of the same hue (legends in HTML use the same pairs, ds.css 8.4), data arrays and geometry untouched.
// The light base map ('white-bg' + OpenStreetMap raster) becomes a dark ground with dimmed tiles.
const DARK = { '#0F6275': '#5CC0D2', '#0B4F5E': '#7FD0DE', '#111827': '#F5F7F9', '#9A3412': '#F0845A', '#94A3B8': '#8E9CAA', '#CBD5E1': '#5B6B7C',
  '#475569': '#A9B6C3', '#64748B': '#8E9CAA', '#7C3AED': '#A98EE8', '#059669': '#5DD3A1', '#DC2626': '#FF8A8A', '#D97706': '#F5B266', '#B45309': '#F5B266' };
const HEX = /^#[0-9a-f]{6}$/i;
const KEEP = new Set(['geojson', 'customdata', 'locations', 'lat', 'lon', 'x', 'y', 'z', 'ids', 'text', 'hovertext', 'hoverlabel', 'hovertemplate']);
function darkColors(v) {
  if (typeof v === 'string') return HEX.test(v) ? (DARK[v.toUpperCase()] || v) : v;
  if (Array.isArray(v)) return v.length && typeof v[0] !== 'string' && (typeof v[0] !== 'object' || v[0] === null) ? v : v.map(darkColors);
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o = {};
    for (const k of Object.keys(v)) o[k] = KEEP.has(k) || (k === 'source' && typeof v[k] === 'object' && !Array.isArray(v[k])) ? v[k] : darkColors(v[k]);
    return o;
  }
  return v;
}
function darkBaseMap(lay) {
  const m = lay && lay.mapbox;
  if (!m || m.style !== 'white-bg') return lay;
  const layers = m.layers || [];
  const ras = layers.find(l => l.sourcetype === 'raster');
  const style = { version: 8, sources: ras ? { osm: { type: 'raster', tiles: ras.source, tileSize: 256 } } : {},
    layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#0B1520' } },
      ...(ras ? [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': 0.55, 'raster-saturation': -0.85, 'raster-brightness-max': 0.42, 'raster-contrast': 0.08 } }] : [])] };
  return { ...lay, mapbox: { ...m, style, layers: layers.filter(l => l !== ras) } };
}
export function themeFigure(traces, layout) {
  return chartTheme === 'dark' ? [darkColors(traces), darkBaseMap(darkColors(layout))] : [traces, layout];
}
function themePlotly(Pl) {
  if (Pl && !Pl.__igTheme) {
    const react = Pl.react.bind(Pl);
    Pl.react = (el, traces, layout, config) => {
      const [tr, lay] = themeFigure(traces, layout);
      return Promise.resolve(react(el, tr, lay, config)).then(r => { nameModebar(el); return r; });
    };
    Pl.__igTheme = true;
  }
  return Pl;
}
export function setChartTheme(mode) {
  chartTheme = mode === 'dark' ? 'dark' : 'light';
  const p = PALETTE[chartTheme];
  Object.assign(C, p.C); Object.assign(DAYC, p.DAYC); Object.assign(KREISC, p.KREISC); Object.assign(KLASSEC, p.KLASSEC); Object.assign(MAPC, p.MAPC);
  Object.assign(AX, { gridcolor: C.grid, linecolor: C.border, zerolinecolor: C.border, color: C.muted, tickfont: { size: 11.5, color: C.muted }, title: { font: { size: 12, color: C.muted } } });
}
export const ax = (extra = {}) => ({ ...AX, ...extra, title: extra.title ? { ...AX.title, ...(typeof extra.title === 'string' ? { text: extra.title } : extra.title) } : undefined });

export function baseLayout(extra = {}) {
  return {
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'Inter, "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif', size: 12, color: C.text },
    margin: { l: 56, r: 16, t: 12, b: 44 },
    hoverlabel: { bgcolor: '#0B192C', bordercolor: '#0B192C', font: { color: '#F1F5F9', size: 12 }, align: 'left' },
    legend: { orientation: 'h', x: 0, y: 1.02, yanchor: 'bottom', font: { size: 11.5, color: C.muted }, itemclick: 'toggle' },
    separators: lang() === 'de' ? ',.' : '.,',
    bargap: 0.28, bargroupgap: 0.08,
    ...extra,
  };
}

export const CONFIG = {
  displaylogo: false, responsive: true,
  modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d', 'toggleSpikelines', 'hoverCompareCartesian', 'hoverClosestCartesian'],
  toImageButtonOptions: { format: 'png', scale: 2, filename: 'ingobility' },
};

// Each plot belongs to one DOM node. Clean up removed tabs as well as replaced routes.
const resources = new WeakMap();
export function onRemove(el, cleanup) {
  resources.set(el, cleanup);
}
export function disposePlot(el) {
  if (el.isConnected) return;
  resources.get(el)?.();
  resources.delete(el);
  if (el._fullLayout && window.Plotly) window.Plotly.purge(el);
}
export function watchPlots(root) {
  const selector = '.map,.chart,.js-plotly-plot';
  const observer = new MutationObserver(records => {
    for (const record of records) for (const node of record.removedNodes) {
      if (record.target !== root && !record.target.closest('[data-plot-host]')) continue;
      if (node.nodeType !== 1 || node.isConnected) continue;
      if (node.matches(selector)) disposePlot(node);
      for (const el of node.querySelectorAll(selector)) disposePlot(el);
    }
  });
  observer.observe(root, { subtree: true, childList: true });
}

// N4: the chart toolbar consists of <a> elements without a name and without keyboard access.
// Each button takes its name from Plotly's own tooltip text and becomes a keyboard-operable button.
function nameModebar(el) {
  if (!el || !el.querySelectorAll) return;
  el.querySelectorAll('.modebar-btn').forEach(b => {
    const n = b.getAttribute('data-title');
    if (!n) return;
    b.setAttribute('aria-label', n);
    if (el.closest('[role="img"]')) return;   // maps: the container is an image for assistive technology, no focus stops inside
    b.setAttribute('role', 'button');
    b.setAttribute('tabindex', '0');
    if (!b.dataset.igKey) {
      b.dataset.igKey = '1';
      b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
    }
  });
}

// N4: every chart (not maps) gets the same values as a table, collapsed below it, from the same trace data.
// Views that already provide an equivalent table mark the chart with data-table="own".
const nf = () => new Intl.NumberFormat(lang() === 'de' ? 'de-DE' : 'en-GB', { maximumFractionDigits: 1 });
function chartTable(el, traces) {
  if (!el || el.dataset.table === 'own' || !el.classList.contains('chart')) return;
  const prev = el.nextElementSibling;
  if (prev && prev.classList.contains('sr-only') && prev.querySelector('table')) return;
  const rows = traces.filter(tr => (tr.type || 'scatter') === 'bar' || tr.type === 'scatter' || !tr.type);
  if (!rows.length || rows.length !== traces.length) return;
  const horiz = rows[0].orientation === 'h';
  const cats = (horiz ? rows[0].y : rows[0].x) || [];
  if (!cats.length || cats.length > 60 || rows.some(tr => ((horiz ? tr.y : tr.x) || []).length !== cats.length)) return;
  const f = nf(), clean = v => String(v).replace(/<br\s*\/?>/gi, ' ');
  const val = v => (typeof v === 'number' && Number.isFinite(v) ? f.format(v) : (v == null ? '–' : esc(clean(v))));
  const head = `<tr><th scope="col"></th>${rows.map((tr, i) => `<th scope="col">${esc(clean(tr.name || `${i + 1}`))}</th>`).join('')}</tr>`;
  const body = cats.map((c, i) => `<tr><th scope="row">${esc(clean(c))}</th>${rows.map(tr => `<td class="n">${val((horiz ? tr.x : tr.y)[i])}</td>`).join('')}</tr>`).join('');
  const html = `<details class="chart-data" data-for="${esc(el.id || '')}"><summary>${lang() === 'de' ? 'Daten als Tabelle' : 'Data as table'}</summary><div class="tbl-scroll auto"><table class="tbl dense"><thead>${head}</thead><tbody>${body}</tbody></table></div></details>`;
  const old = prev && prev.classList.contains('chart-data') ? prev : null;
  if (old) { const open = old.open; old.outerHTML = html; if (open) el.nextElementSibling.open = true; } else el.insertAdjacentHTML('afterend', html);
}

function clearSkeleton(el) { el.querySelectorAll(':scope > .skel').forEach(s => s.remove()); }

// Render (or update) a chart. `lazy` defers until visible.
export function plot(el, traces, layout = {}, { lazy = true, config = {} } = {}) {
  if (!el) return Promise.resolve();
  if (!el.querySelector(':scope > .skel') && !el.classList.contains('js-plotly-plot')) el.insertAdjacentHTML('afterbegin', '<div class="skel"></div>');
  const run = () => loadPlotly().then(Plotly => {
    if (!el.isConnected) return;
    clearSkeleton(el);
    try { chartTable(el, traces); } catch (e) { /* the chart itself never depends on its table */ }
    return Plotly.react(el, traces, baseLayout(layout), { ...CONFIG, ...config });
  }).catch(err => {
    clearSkeleton(el);
    el.innerHTML = `<div class="empty" role="alert"><b>${lang() === 'de' ? 'Diagramm nicht verfügbar' : 'Chart unavailable'}</b><p>${esc(err.message)}</p></div>`;
  });
  if (!lazy) return run();
  return new Promise(res => {
    const stop = whenVisible(el, () => {
      if (!el.isConnected) { res(); return; }
      run().then(res);
    });
    if (stop) onRemove(el, () => { stop(); res(); });
  });
}

export function resizeIn(root) {
  if (!window.Plotly) return;
  root.querySelectorAll('.js-plotly-plot').forEach(el => { if (el.offsetParent) window.Plotly.Plots.resize(el); });
}
