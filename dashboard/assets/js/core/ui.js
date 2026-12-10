// UI components as HTML-string builders plus a few behaviours
// (fullscreen, modal, segmented controls). Keeps views declarative.
import { esc } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { resizeIn } from './plot.js';

export function tip(text, pos = '') {
  if (!text) return '';
  return `<button type="button" class="tip ${pos}" aria-label="${esc(t('ui.info'))}">${icon('info', 'sm')}<span class="tip-pop" role="tooltip">${text}</span></button>`;
}

// Data-type badge: soll (timetable plan value), mess (measured/counted),
// abg (derived by Ingobility), sim (simulation).
export function dtype(kind) {
  return `<span class="badge dt dt-${kind}" title="${esc(t(`dt.${kind}.long`))}">${esc(t(`dt.${kind}`))}</span>`;
}
export const badge = (kind, text) => `<span class="badge ${kind}">${text}</span>`;

export function card({ id = '', title = '', sub = '', info = '', acts = '', body = '', foot = '', cls = '', bodyCls = '', fs = false, badges = '' }) {
  const fsBtn = fs ? `<button type="button" class="btn icon sm ghost" data-fs aria-label="${esc(t('ui.fullscreen'))}" title="${esc(t('ui.fullscreen'))}">${icon('max', 'sm')}</button>` : '';
  const head = title ? `<div class="card-h"><div class="ttl"><h2>${title}${tip(info)}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="acts">${badges}${acts}${fsBtn}</div></div>` : '';
  return `<section class="card ${cls}" ${id ? `id="${id}"` : ''}>${head}<div class="card-b ${bodyCls}">${body}</div>${foot ? `<div class="card-f">${foot}</div>` : ''}</section>`;
}

export function pageHeader({ title, sub = '', right = '' }) {
  return `<header class="ph"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="ph-right">${right}</div></header>`;
}

export function kpi({ ico, tone = '', label, value, unit = '', ctx = '', info = '', dt = '', mini = '', foot = '', ref = '', note = '' }) {
  return `<article class="card kpi">
    <div class="kpi-top"><span class="kpi-ico ${tone}">${icon(ico, 'sm')}</span><span class="lbl">${label}</span>${tip(info, 'left')}</div>
    <div class="kpi-value num">${value}${unit ? `<small>${unit}</small>` : ''}</div>
    <div class="kpi-ctx">${ctx}</div>
    ${note ? `<div class="kpi-note">${note}</div>` : ''}
    ${mini ? `<div class="kpi-mini">${mini}</div>` : ''}
    <div class="kpi-foot"><span class="kpi-dt">${ref ? `<span class="badge neutral kpi-ref">${ref}</span>` : ''}${dt}</span><span class="glob">${foot}</span></div>
  </article>`;
}

export function seg(name, options, value, label = '') {
  return `<div class="seg" role="group" aria-label="${esc(label)}" data-seg="${name}">${options.map(([v, l]) =>
    `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(value)}">${l}</button>`).join('')}</div>`;
}
export function bindSeg(root, name, fn) {
  const el = root.querySelector(`[data-seg="${name}"]`);
  if (!el) return;
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    fn(b.dataset.v);
  });
}

export function select(id, options, value, { label = '', all = null, cls = '' } = {}) {
  const opts = (all !== null ? [['', all]] : []).concat(options);
  return `<select id="${id}" class="select ${cls} ${value ? 'active' : ''}" aria-label="${esc(label)}">${opts.map(([v, l]) =>
    `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}

export function empty(title, text = '', ico = 'search') {
  return `<div class="empty"><div class="ico">${icon(ico)}</div><b>${title}</b>${text ? `<p>${text}</p>` : ''}</div>`;
}
export function errorBox(title, text) {
  return `<div class="errbox">${icon('xCircle', 'lg')}<div><b>${title}</b><p class="note" style="color:inherit">${text}</p></div></div>`;
}
export const skeleton = (lines = 3) => Array.from({ length: lines }, (_, i) => `<div class="skel skel-line" style="width:${90 - i * 12}%"></div>`).join('');

export const chart = (id, cls = '') => `<div class="chart ${cls}" id="${id}"><div class="skel"></div></div>`;

export function callout(text, kind = '', ico = 'info') {
  return `<div class="callout ${kind}">${icon(ico)}<div>${text}</div></div>`;
}

// Horizontal mini bar for tables.
export function cellbar(v, max, label, color = '') {
  const w = max ? Math.max(0, Math.min(100, (v / max) * 100)) : 0;
  return `<div class="cellbar"><div class="tr"><i style="width:${w.toFixed(1)}%;${color ? `background:${color}` : ''}"></i></div><span class="v">${label}</span></div>`;
}

export function lineChip(l) {
  return `<span class="line-chip ${l.verkehrsmittel === 'Bahn' ? 'rail' : ''}">${esc(l.line)}</span>`;
}

// ---------- behaviours ----------
export function initGlobalBehaviours() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-fs]');
    if (!b) return;
    const c = b.closest('.card');
    if (!c) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (c.requestFullscreen) c.requestFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    const fsEl = document.fullscreenElement;
    document.querySelectorAll('[data-fs]').forEach(b => {
      const active = fsEl && b.closest('.card') === fsEl;
      b.innerHTML = icon(active ? 'min' : 'max', 'sm');
      b.setAttribute('aria-label', t(active ? 'ui.exitFullscreen' : 'ui.fullscreen'));
    });
    setTimeout(() => resizeIn(document), 60);
  });
}

export function openModal(title, html) {
  let dlg = document.getElementById('modal');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'modal';
    dlg.className = 'modal';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  }
  dlg.setAttribute('aria-label', title);
  dlg.innerHTML = `<div class="modal-h"><h2>${title}</h2><button type="button" class="btn icon sm ghost" data-close aria-label="${esc(t('ui.close'))}">${icon('x')}</button></div><div class="modal-b">${html}</div>`;
  dlg.showModal();
}
