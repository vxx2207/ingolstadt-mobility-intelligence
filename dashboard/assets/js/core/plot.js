// Chart layer: lazy-loads the local Plotly bundle once and applies the
// Ingobility chart theme. Charts render when they scroll into view.
import { whenVisible } from './dom.js';
import { lang } from './i18n.js';

let P = null;
export function loadPlotly() {
  if (!P) {
    P = new Promise((resolve, reject) => {
      if (window.Plotly) { resolve(window.Plotly); return; }
      const s = document.createElement('script');
      s.src = 'vendor/plotly-2.35.2.min.js';
      s.async = true;
      s.onload = () => resolve(window.Plotly);
      s.onerror = () => reject(new Error('Plotly could not be loaded'));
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

const AX = {
  gridcolor: C.grid, linecolor: C.border, zerolinecolor: C.border, color: C.muted,
  tickfont: { size: 11.5, color: C.muted }, title: { font: { size: 12, color: C.muted } }, automargin: true,
};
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

function clearSkeleton(el) { el.querySelectorAll(':scope > .skel').forEach(s => s.remove()); }

// Render (or update) a chart. `lazy` defers until visible.
export function plot(el, traces, layout = {}, { lazy = true, config = {} } = {}) {
  if (!el) return Promise.resolve();
  if (!el.querySelector(':scope > .skel') && !el.classList.contains('js-plotly-plot')) el.insertAdjacentHTML('afterbegin', '<div class="skel"></div>');
  const run = () => loadPlotly().then(Plotly => {
    clearSkeleton(el);
    return Plotly.react(el, traces, baseLayout(layout), { ...CONFIG, ...config });
  }).catch(err => {
    clearSkeleton(el);
    el.innerHTML = `<div class="empty"><b>${lang() === 'de' ? 'Diagramm nicht verfügbar' : 'Chart unavailable'}</b><p>${err.message}</p></div>`;
  });
  if (!lazy) return run();
  return new Promise(res => whenVisible(el, () => run().then(res)));
}

export function resizeIn(root) {
  if (!window.Plotly) return;
  root.querySelectorAll('.js-plotly-plot').forEach(el => { if (el.offsetParent) window.Plotly.Plots.resize(el); });
}
