// UI components as HTML-string builders plus a few behaviours
// (fullscreen, modal, segmented controls). Keeps views declarative.
import { esc } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { failureFor } from './data.js';
import { resizeIn } from './plot.js';

let tipId = 0;
export function tip(text, pos = '') {
  if (!text) return '';
  const id = 'hint-' + ++tipId;
  return `<button type="button" aria-describedby="${id}" class="tip ${pos}" aria-label="${esc(t('ui.info'))}">${icon('info', 'sm')}<span id="${id}" class="tip-pop" role="tooltip">${text}</span></button>`;
}

// Data-type badge: soll (timetable plan value), mess (measured/counted),
// abg (derived by Ingobility), sim (simulation).
export function dtype(kind) {
  return `<span class="badge dt dt-${kind}" title="${esc(t(`dt.${kind}.long`))}">${esc(t(`dt.${kind}`))}</span>`;
}
export const badge = (kind, text) => `<span class="badge ${kind}">${text}</span>`;
// 4.0 calmer pages: a card or key figure no longer shows its data type as a separate mark; the mark and its
// explanation open with the info symbol (ⓘ) of the card. Returns [explanation html, rest of the html].
const DT = /<span class="badge dt dt-(\w+)"[^>]*>[^<]*<\/span>/g;
function dtInfo(html = '') {
  const kinds = [];
  const rest = String(html).replace(DT, (_, k) => { kinds.push(k); return ''; });
  return [kinds.map(k => `<span class="tip-dt"><b>${esc(t(`dt.${k}`))}</b> ${esc(t(`dt.${k}.long`))}</span>`).join(''), rest];
}
const withDt = (info, dt) => (dt ? (info ? `${info}${dt}` : dt) : info);

export function card({ id = '', title = '', sub = '', info = '', acts = '', body = '', foot = '', cls = '', bodyCls = '', fs = false, badges = '' }) {
  const [dt, rest] = dtInfo(badges);
  info = withDt(info, dt); badges = rest;
  const fsBtn = fs ? `<button type="button" class="btn icon sm ghost" data-fs aria-label="${esc(t('ui.fullscreen'))}" title="${esc(t('ui.fullscreen'))}">${icon('max', 'sm')}</button>` : '';
  const head = title ? `<div class="card-h"><div class="ttl"><h2>${title}${tip(info)}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="acts">${badges}${acts}${fsBtn}</div></div>` : '';
  return `<section class="card ${cls}" ${id ? `id="${id}"` : ''}>${head}<div class="card-b ${bodyCls}">${body}</div>${foot ? `<div class="card-f">${foot}</div>` : ''}</section>`;
}

// 4.0 calmer pages, applied to every module page after it is drawn (main.js):
// - a row of key figures at the top of a page shows at most four; the others sit one click away under
//   "Weitere Kennzahlen" (rows inside cards and rows with an id, which a view updates itself, stay as they are);
// - a long page subtitle keeps its first part; the rest (reference days, sources) opens with the info symbol.
export function calmPage(host) {
  for (const row of host.querySelectorAll('.kpis:not(.hero4), .minis')) {
    if (row.id || row.closest('.card, details, .ex4-more')) continue;
    const items = [...row.children].filter(e => e.matches('.kpi, .mini'));
    if (items.length <= 4) continue;
    const d = document.createElement('details');
    d.className = 'kpi-more';
    d.innerHTML = `<summary>${icon('chevRight', 'sm')}<span>${esc(t('ui.moreKpis', { n: items.length - 4 }))}</span></summary>`;
    const rest = document.createElement('div');
    rest.className = row.className;
    items.slice(4).forEach(e => rest.append(e));
    d.append(rest);
    row.after(d);
  }
  const p = host.querySelector('.ph:not(.ex4-head) > div > p');
  if (p && !p.querySelector('.tip')) {
    const parts = p.innerHTML.split(' · ');
    if (parts.length > 1) p.innerHTML = `${parts[0]}${tip(parts.slice(1).join(' · '))}`;
  }
}

export function pageHeader({ title, sub = '', right = '' }) {
  right = dtInfo(right)[1];   // the cards of the page name their data type
  return `<header class="ph"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="ph-right">${right}</div></header>`;
}

export function kpi({ ico, tone = '', label, value, unit = '', ctx = '', info = '', dt = '', mini = '', foot = '', ref = '', note = '' }) {
  const [dtx, rest] = dtInfo(dt);
  info = withDt(info, dtx); dt = rest;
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
  return `<div class="empty" role="status"><div class="ico">${icon(ico)}</div><b>${title}</b>${text ? `<p>${text}</p>` : ''}</div>`;
}
export function errorBox(title, text, retry = false) {
  return `<div class="errbox" role="alert">${icon('xCircle', 'lg')}<div><b>${title}</b><p class="note" style="color:inherit">${text}</p>${retry ? `<button type="button" class="btn" data-retry>${t('ui.retry')}</button>` : ''}</div></div>`;
}
export function failedPackage(path, panel, diagnostic) {
  // A missing file is distinct from a successful empty response or a transient error.
  const note = failureFor(path) === 'ui.missing'
    ? `<div class="empty"><b>${t('ui.diagnostics')}</b><div>${diagnostic}</div></div>` : '';
  return `<section id="${panel}">${loadError(path)}${note}</section>`;
}
export function loadError(path) {
  const reason = failureFor(path);
  return reason ? errorBox(t('err.data'), t(reason), true) : empty(t('ui.noRecords'));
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
    if (!list.hasAttribute('aria-label')) list.setAttribute('aria-label', document.title.split(' · ')[0]);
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
    if (!list.dataset.edge) { list.dataset.edge = '1'; list.addEventListener('scroll', edge, { passive: true }); }
    // keep the selected tab in view
    if (list.classList.contains('scrolls') && !list.dataset.scrolled) {
      list.dataset.scrolled = '1';
      const l = sel.offsetLeft - list.offsetLeft, r = l + sel.offsetWidth;
      if (r > list.scrollLeft + list.clientWidth) list.scrollLeft = r - list.clientWidth + 32; else if (l < list.scrollLeft) list.scrollLeft = l;
    }
  });
}
// Scroll an overflowing tab row so that the tab is fully visible, clear of the sticky "›" cue
// at the right edge (28 px, ds.css .tabs-bar.scrolls::after) and of the row's left padding.
export function revealTab(tab) {
  const list = tab?.closest('[role="tablist"]');
  if (!list || list.scrollWidth <= list.clientWidth + 2) return;
  const cue = 32, pad = 8;
  const l = list.scrollLeft + tab.getBoundingClientRect().left - list.getBoundingClientRect().left - list.clientLeft;
  const r = l + tab.getBoundingClientRect().width;
  let to = list.scrollLeft;
  if (r > to + list.clientWidth - cue) to = r - list.clientWidth + cue;
  if (l < to + pad) to = l - pad;
  to = Math.max(0, Math.min(to, list.scrollWidth - list.clientWidth));
  if (Math.abs(to - list.scrollLeft) >= 1) {
    // a programmatic scroll must not be pulled back by scroll snapping
    list.style.scrollSnapType = 'none';
    list.scrollLeft = to;
    list.dispatchEvent(new Event('scroll'));
  }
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
  revealTab(to);
  requestAnimationFrame(() => { normalizeTabs(list.parentElement || document); to.focus(); revealTab(to); });
}

// ---------- behaviours ----------
export function trapTab(e, root) {
  const targets = [...root.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')]
    .filter(x => x.tabIndex >= 0 && !x.disabled && x.getClientRects().length && !x.closest('[inert]'));
  if (!targets.length) return;
  const first = targets[0], last = targets.at(-1);
  if ((e.shiftKey && document.activeElement === first) || (!e.shiftKey && document.activeElement === last)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}

function annotateTables(root) {
  for (const table of root.querySelectorAll('table:not([aria-label]):not([aria-labelledby])')) {
    if (table.caption) continue;
    const container = table.closest('.rp-tbl,.card,article') || root;
    const heading = container.querySelector('h2,h3');
    const text = heading?.innerText || document.title;
    table.setAttribute('aria-label', text);
    container.querySelector('.tbl-tools [data-csv]')?.setAttribute('aria-label', 'CSV · ' + text);
  }
}

// Overflowing tables and code blocks without own controls: reachable with the keyboard so that
// arrow keys can scroll them, and named like their table or card. Recomputed on change and resize.
function nameOf(box) {
  const table = box.querySelector('table');
  const ref = table?.getAttribute('aria-labelledby');
  const byRef = ref && ref.split(/\s+/).map(id => document.getElementById(id)?.innerText || '').join(' ').trim();
  const container = box.closest('.rp-tbl,.card,article,section');
  return table?.getAttribute('aria-label') || byRef || table?.caption?.innerText || container?.querySelector('h2,h3')?.innerText || document.title;
}
export function keyboardScroll(root = document) {
  for (const box of root.querySelectorAll('.tbl-scroll, .code')) {
    const own = box.dataset.kbScroll === '1';
    const overflows = box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1;
    const controls = [...box.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].some(x => x.tabIndex >= 0 && !x.disabled);
    if (overflows && !controls) {
      if (!own && box.hasAttribute('tabindex')) continue;   // a view's own setting wins
      box.dataset.kbScroll = '1';
      box.tabIndex = 0;
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', nameOf(box));
    } else if (own) {
      delete box.dataset.kbScroll;
      box.removeAttribute('tabindex');
      box.removeAttribute('role');
      box.removeAttribute('aria-label');
    }
  }
}

// On mobile innerWidth can grow with the overflowing popover itself.
// Use the layout viewport and move the positioned box, not just its painted pixels.
export function hintLeft(preferred, width, viewport) {
  return Math.max(8, Math.min(preferred, viewport - 8 - width));
}
function alignHint(btn) {
  const pop = btn.querySelector('.tip-pop');
  pop.style.removeProperty('display');
  pop.style.pointerEvents = 'auto';
  const viewport = document.documentElement.clientWidth;
  const anchor = btn.getBoundingClientRect();
  const width = pop.offsetWidth;
  if (!width || !viewport) return;
  const preferred = btn.classList.contains('left') ? anchor.right + 6 - width
    : btn.classList.contains('right') ? anchor.left - 6 : anchor.left + (anchor.width - width) / 2;
  const left = hintLeft(preferred, width, viewport);
  const above = anchor.bottom + 6 + pop.offsetHeight > document.documentElement.clientHeight
    && anchor.top > pop.offsetHeight + 8;
  Object.assign(pop.style, {
    transform: 'none', right: 'auto', left: (left - anchor.left) + 'px',
    top: above ? 'auto' : 'calc(100% + 6px)', bottom: above ? 'calc(100% + 6px)' : 'auto',
  });
}

export function initGlobalBehaviours() {
  window.addEventListener('resize', () => {
    normalizeTabs();
    const content = document.getElementById('content');
    if (content) keyboardScroll(content);
    const active = document.querySelector('.tip:is(:hover,:focus-visible)');
    if (active) alignHint(active);
  }, { passive: true });
  for (const type of ['focusin', 'pointerover']) document.addEventListener(type, e => {
    const hint = e.target.closest?.('button.tip');
    if (hint && !hint.contains(e.relatedTarget)) alignHint(hint);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const pop = document.querySelector('.tip:is(:hover,:focus-visible) .tip-pop');
    if (!pop?.getClientRects().length) return;
    pop.style.display = 'none';
    e.preventDefault();
  });
  document.addEventListener('keydown', tabKeys);
  // Tab into a tab row: the focused tab is fully visible, also on narrow screens
  document.addEventListener('focusin', e => { if (e.target.matches?.('[role="tab"]')) revealTab(e.target); });
  document.addEventListener('click', e => { if (e.target.closest('[role="tab"]')) requestAnimationFrame(() => normalizeTabs()); });
  // views render tab rows asynchronously; keep them consistent without touching each view
  const content = document.getElementById('content');
  if (content && 'MutationObserver' in window) {
    let q = 0;
    new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; normalizeTabs(content); annotateTables(content); keyboardScroll(content); }); }).observe(content, { childList: true, subtree: true });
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
    dlg.setAttribute('aria-modal', 'true');
    dlg.addEventListener('keydown', e => { if (e.key === 'Tab') trapTab(e, dlg); });
    document.body.appendChild(dlg);
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  }
  dlg.setAttribute('aria-label', title);
  dlg.innerHTML = `<div class="modal-h"><h2>${title}</h2><button type="button" class="btn icon sm ghost" data-close aria-label="${esc(t('ui.close'))}">${icon('x')}</button></div><div class="modal-b">${html}</div>`;
  dlg.showModal();
}

// Keep detail heading below sticky navigation. Escape returns to the originating row.
export function revealDetail(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const origin = document.activeElement;
  const card = el.closest('.card') || el;
  const top = document.getElementById('topbar')?.getBoundingClientRect().bottom || 0;
  const box = card.getBoundingClientRect();
  el.onkeydown = null;
  const back = origin?.closest('tr[data-k]');
  if (back) {
    el.tabIndex = -1;
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', card.querySelector('h2')?.innerText || t('ui.info'));
    el.focus({ preventScroll: true });
    el.onkeydown = e => {
      if (e.key !== 'Escape' || !back.isConnected) return;
      e.preventDefault();
      back.focus({ preventScroll: true });
      back.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    };
  }
  if (box.top < top || box.top > window.innerHeight - 160) {
    window.scrollBy({ top: box.top - top - 8, behavior: 'instant' });
  }
}
