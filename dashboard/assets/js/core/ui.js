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

// ---------- tabs (WAI-ARIA tabs pattern for every role=tablist in the app) ----------
// Roving tabindex, aria-controls/aria-labelledby, arrow/Home/End keys with automatic activation.
export function normalizeTabs(root = document) {
  root.querySelectorAll('[role="tablist"]').forEach(list => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    if (!tabs.length) return;
    const panel = list.nextElementSibling && list.nextElementSibling.id ? list.nextElementSibling : null;
    const sel = tabs.find(x => x.getAttribute('aria-selected') === 'true') || tabs[0];
    tabs.forEach((x, i) => {
      if (!x.id) x.id = `${list.id || 'tabs'}-${x.dataset.tab || i}`;
      x.tabIndex = x === sel ? 0 : -1;
      if (panel) x.setAttribute('aria-controls', panel.id);
    });
    if (panel) { panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', sel.id); panel.tabIndex = 0; }
    // overflowing rows get a visible "more" cue; it disappears at the end of the row
    const edge = () => { list.classList.toggle('scrolls', list.scrollWidth > list.clientWidth + 2); list.classList.toggle('at-end', list.scrollLeft + list.clientWidth >= list.scrollWidth - 4); };
    edge();
    if (!list.dataset.edge) { list.dataset.edge = '1'; list.addEventListener('scroll', edge, { passive: true }); window.addEventListener('resize', edge, { passive: true }); }
    // keep the selected tab in view
    if (list.classList.contains('scrolls') && !list.dataset.scrolled) {
      list.dataset.scrolled = '1';
      const l = sel.offsetLeft - list.offsetLeft, r = l + sel.offsetWidth;
      if (r > list.scrollLeft + list.clientWidth) list.scrollLeft = r - list.clientWidth + 32; else if (l < list.scrollLeft) list.scrollLeft = l;
    }
  });
}
function tabKeys(e) {
  const tab = e.target.closest && e.target.closest('[role="tab"]');
  if (!tab) return;
  const list = tab.closest('[role="tablist"]');
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const i = tabs.indexOf(tab);
  const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  const to = tabs[(next + tabs.length) % tabs.length];
  to.focus();
  to.click();
  requestAnimationFrame(() => { normalizeTabs(list.parentElement || document); to.focus(); });
}

// ---------- behaviours ----------
export function initGlobalBehaviours() {
  document.addEventListener('keydown', tabKeys);
  document.addEventListener('click', e => { if (e.target.closest('[role="tab"]')) requestAnimationFrame(() => normalizeTabs()); });
  // views render tab rows asynchronously; keep them consistent without touching each view
  const content = document.getElementById('content');
  if (content && 'MutationObserver' in window) {
    let q = 0;
    new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; normalizeTabs(content); }); }).observe(content, { childList: true, subtree: true });
  }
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
