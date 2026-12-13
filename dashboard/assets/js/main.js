// Ingobility application shell: sidebar, topbar, router, global filters.
import { $, esc } from './core/dom.js';
import { icon, LOGO } from './core/icons.js';
import { setLang, lang, requestedLang, t, date } from './core/i18n.js';
import { S, parseHash, href, currentLink, setGlobal, setUrlLang, DAYS, KREISE, nextNav, isCurrent } from './core/state.js';
import { D, loadData, kreisName } from './core/data.js';
import { initGlobalBehaviours, openModal, errorBox, dtype } from './core/ui.js';
import { loadPlotly } from './core/plot.js';

// Views without charts or maps never request Plotly (82 % of the former start payload).
const TEXT_VIEWS = new Set(['methodik', 'quellen', 'pipeline', 'projekt', 'roadmap', 'roadmap_overview', 'quellenabgleich']);

export const REPO = 'https://github.com/vxx2207/ingolstadt-mobility-intelligence';
let MODS = null;
let current = null;          // { id, mod }
let shownLang = '';          // language of the rendered shell, top bar and view
let moveDue = false;         // a module change whose route has not finished yet (focus and scroll pending)
const viewCache = {};

function items() { return MODS.groups.flatMap(g => g.items.map(i => ({ ...i, group: g.id }))); }
export function moduleById(id) { return items().find(i => i.id === id); }
export function allModules() { return items(); }
export const appVersion = () => MODS.version;
export function feedExportDate() {
  const q = (D.meta.quellen || [])[0] || '';
  const m = q.match(/Export (\d{2})\.(\d{2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : (D.meta.feed_gueltigkeit || [])[0];
}

// ---------- sidebar ----------
function renderSidebar() {
  const sb = $('#sidebar');
  sb.setAttribute('aria-label', t('nav.aside'));
  sb.innerHTML = `
    <div class="sb-brand"><a class="sb-home" href="start/${lang() === 'en' ? 'en.html' : 'index.html'}" title="${esc(t('nav.start'))}">${LOGO}<span class="wm"><b>Ingobility</b><span>${t('app.tagline')}</span></span></a>
      <button type="button" class="btn icon ghost sb-close" id="sbClose" aria-label="${esc(t('nav.close'))}">${icon('x')}</button></div>
    <nav class="sb-nav" aria-label="${esc(t('nav.aria'))}">
      ${MODS.groups.map(g => ({ ...g, live: g.items.filter(i => i.status === 'live') })).filter(g => g.live.length).map(g => `<div class="sb-group" role="group" aria-labelledby="g-${g.id}"><div id="g-${g.id}">${t(`nav.g.${g.id}`)}</div>
        ${g.live.map(i => `<a class="sb-link" href="${href(i.id, {})}" data-id="${i.id}" title="${esc(t(`nav.${i.id}`))}">
          ${icon(i.icon)}<span class="lbl">${t(`nav.${i.id}`)}</span></a>`).join('')}
      </div>`).join('')}
    </nav>
    <button type="button" class="sb-toggle" id="sbToggle" aria-label="${esc(t('nav.collapse'))}">${icon('chevLeft', 'sm')}<span>${t('nav.collapse')}</span></button>
    <div class="sb-foot">
      <div class="row"><span>${t('sb.feed')}</span><b>${date(feedExportDate())}</b></div>
      <div class="row"><span>${t('sb.built')}</span><b>${date(D.meta.erzeugt)}</b></div>
      <div class="row"><span>${t('sb.author')}</span><b>Velat Isik</b></div>
      <div class="row"><a href="${REPO}" target="_blank" rel="noopener">${icon('github', 'sm')} GitHub</a><span>v${MODS.version}</span></div>
      <div class="disc">${t('sb.disclaimer')}</div>
    </div>`;
  $('#sbToggle').addEventListener('click', () => {
    const c = $('#app').classList.toggle('collapsed');
    try { localStorage.setItem('ingobility-sb', c ? '1' : '0'); } catch (e) { /* ignore */ }
  });
  sb.addEventListener('click', e => { if (e.target.closest('a.sb-link')) setNav(false); });
  $('#sbClose').addEventListener('click', () => setNav(false, true));
  syncNav();
}

// ---------- mobile navigation: off-canvas drawer, out of the tab order while closed ----------
const MOBILE = window.matchMedia('(max-width: 1023px)');
function syncNav() {
  const app = $('#app'), sb = $('#sidebar'), open = app.classList.contains('nav-open');
  const hidden = MOBILE.matches && !open;
  sb.inert = hidden;
  if (hidden) sb.setAttribute('aria-hidden', 'true'); else sb.removeAttribute('aria-hidden');
  const mb = $('#tbMenu');
  if (mb) mb.setAttribute('aria-expanded', String(MOBILE.matches && open));
}
function setNav(open, returnFocus = false) {
  $('#app').classList.toggle('nav-open', open);
  syncNav();
  if (open) { const a = $('#sidebar .sb-link[aria-current="page"]') || $('#sidebar .sb-link'); if (a) a.focus(); }
  else if (returnFocus) { const mb = $('#tbMenu'); if (mb) mb.focus(); }
}

// Planned modules are not in the main navigation; their pages belong to the roadmap.
const navId = item => (item.status === 'planned' ? 'roadmap' : item.id);

function updateSidebar(item) {
  const active = navId(item);
  document.querySelectorAll('.sb-link').forEach(a => {
    a.href = href(a.dataset.id, {});
    if (a.dataset.id === active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

// ---------- topbar ----------
function renderTopbar(item) {
  const tb = $('#topbar');
  const f = item.filters || [];
  const sim = D.meta.simuliert;
  // The top bar is rebuilt on every route. Keep keyboard focus on the same control (e.g. the district
  // list after a filter change); otherwise focus falls back to the page and the next key press is lost.
  const ae = document.activeElement;
  const host = ae && ae !== document.body && tb.contains(ae) ? ae.closest('[id]') : null;
  const keep = host && tb.contains(host) ? { id: host.id, v: ae.dataset ? ae.dataset.v : undefined } : null;
  tb.innerHTML = `
    <button type="button" class="btn icon ghost tb-menu" id="tbMenu" aria-label="${esc(t('nav.open'))}" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button>
    <nav class="crumbs" aria-label="${esc(t('nav.breadcrumb'))}">
      <ol><li>Ingobility</li>${item.status === 'planned' ? `<li><a href="${href('roadmap')}">${t('nav.roadmap')}</a></li>` : `<li>${t(`nav.g.${item.group}`)}</li>`}</ol>
      <div class="cur">${t(`nav.${item.id}`)}</div>
    </nav>
    <div class="tb-filters">
      ${f.includes('tag') ? `<div class="seg" role="group" aria-label="${esc(t('flt.day'))}" id="fDay">${DAYS.map(d => `<button type="button" data-v="${d}" aria-pressed="${S.day === d}">${t(`day.${d}`)}</button>`).join('')}</div>` : ''}
      ${f.includes('kreis') ? `<select class="select ${S.kreis ? 'active' : ''}" id="fKreis" aria-label="${esc(t('flt.kreis'))}">
        <option value="">${t('flt.allKreise')}</option>${KREISE.filter(k => D.meta.gebiet[k]).map(k => `<option value="${k}" ${S.kreis === k ? 'selected' : ''}>${esc(kreisName(k))}</option>`).join('')}</select>` : ''}
      ${f.length && (S.kreis || S.day !== 'werktag') ? `<button type="button" class="btn sm ghost" id="fReset" title="${esc(t('flt.reset'))}">${icon('reset', 'sm')}<span class="hide-md">${t('flt.reset')}</span></button>` : ''}
    </div>
    <div class="vsep"></div>
    <div class="tb-meta">
      <span class="st hide-md" title="${esc(t('tb.feedTitle'))}">${icon('calendar', 'sm')}${t('tb.feed')}: <b>${date(feedExportDate())}</b></span>
      <span class="st"><span class="dot ${sim ? 'warn' : 'ok'}"></span>${sim ? t('tb.srcSim') : t('tb.srcOk')}${dtype(sim ? 'sim' : 'soll')}</span>
    </div>
    <button type="button" class="btn icon ghost" id="tbInfo" aria-label="${esc(t('tb.info'))}" title="${esc(t('tb.info'))}">${icon('help')}</button>
    <div class="seg" role="group" aria-label="${esc(t('tb.lang'))}" id="fLang"><button type="button" data-v="de" aria-pressed="${lang() === 'de'}">DE</button><button type="button" data-v="en" aria-pressed="${lang() === 'en'}">EN</button></div>`;
  $('#tbMenu').addEventListener('click', () => setNav(!$('#app').classList.contains('nav-open')));
  syncNav();
  const fd = $('#fDay');
  if (fd) fd.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) setGlobal({ day: b.dataset.v }); });
  const fk = $('#fKreis');
  if (fk) fk.addEventListener('change', () => setGlobal({ kreis: fk.value }));
  const fr = $('#fReset');
  if (fr) fr.addEventListener('click', () => setGlobal({ day: 'werktag', kreis: '' }));
  $('#tbInfo').addEventListener('click', infoModal);
  $('#fLang').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    // the shown language only needs no action if no other language is still loading;
    // otherwise this click must overtake the pending request
    if (!b || (b.dataset.v === lang() && requestedLang() === lang())) return;
    const want = b.dataset.v;
    // a ?lang= of the URL follows the choice at once: filters and links used while the dictionary
    // loads keep it, and the router does not switch back. A failed request restores the URL.
    const before = setUrlLang(want);
    requestLang(want, () => { if (before && before !== want) setUrlLang(lang()); });
  });
  if (keep) {
    const el = document.getElementById(keep.id);
    let target = el && keep.v !== undefined ? el.querySelector(`[data-v="${keep.v}"]`) : el;
    // the reset button disappears once nothing is filtered: focus stays in the filter group
    if (!target && keep.id === 'fReset') target = $('#fDay [aria-pressed="true"]') || $('#fKreis');
    if (target) target.focus({ preventScroll: true });
  }
}

function infoModal() {
  const s = D.meta.stichtage || [];
  openModal(t('info.title'), `
    <h3>${t('info.purpose.h')}</h3><p>${t('info.purpose')}</p>
    <h3>${t('info.dt.h')}</h3>
    <dl class="kv">${['soll', 'mess', 'mod', 'abg', 'sim'].map(k => `<dt>${dtype(k)}</dt><dd>${t(`dt.${k}.long`)}</dd>`).join('')}</dl>
    <h3>${t('info.filters.h')}</h3><p>${t('info.filters')}</p>
    <h3>${t('info.days.h')}</h3>
    <dl class="kv">${s.map(x => `<dt>${t(`day.${x.day_type}`)}</dt><dd>${date(x.service_date)}</dd>`).join('')}</dl>
    <p class="note" style="margin-top:8px">${t('info.days.note')}</p>
    <h3>${t('info.more.h')}</h3><p><a href="${href('methodik')}" data-close>${t('nav.methodik')}</a> · <a href="${href('datenqualitaet')}" data-close>${t('nav.datenqualitaet')}</a> · <a href="${href('quellen')}" data-close>${t('nav.quellen')}</a></p>`);
}

// ---------- router ----------
// Language requests (?lang= of a URL or the language buttons). setLang applies only the newest request;
// whichever navigation is current when it is applied is rendered again, so dictionary, html[lang],
// stored choice, buttons, navigation, title and content always show the same language. The router
// never waits for a dictionary: until it arrives the page shows the language that is active.
function requestLang(want, onFail) {
  setLang(want).then(applied => {
    if (applied && lang() !== shownLang) { shellTexts(); renderSidebar(); route({ relocalize: true }); }
  }, err => { console.error(err); if (onFail) onFail(); });
}

async function route({ relocalize = false } = {}) {
  const nav = nextNav();                 // this navigation; any later call makes it outdated
  const live = () => isCurrent(nav);
  const prev = S.view;
  const { lang: urlLang } = parseHash(MODS.default);
  // a module change moves focus and scroll once its view is shown; a re-render for a new language
  // only takes over such a move if it overtook the module change before it finished
  const moved = relocalize ? moveDue : !!prev && prev !== S.view;
  moveDue = moved;
  // an explicit ?lang= wins over the active language and over a request that is still loading
  const want = urlLang ? (urlLang === 'en' ? 'en' : 'de') : '';
  if (want && want !== requestedLang()) requestLang(want);
  let item = moduleById(S.view);
  if (!item) { history.replaceState(null, '', href(MODS.default, {})); parseHash(MODS.default); item = moduleById(S.view); }
  shownLang = lang();
  updateSidebar(item);
  renderTopbar(item);
  document.title = `${t(`nav.${item.id}`)} · Ingobility`;
  const content = $('#content');
  content.setAttribute('aria-busy', 'true');
  if (current && current.mod.destroy) { try { current.mod.destroy(); } catch (e) { console.error(e); } }
  current = null;
  // Each navigation renders into its own host. An outdated view that resumes after an await writes
  // into its detached host and never into the current page.
  const host = document.createElement('div');
  host.className = 'view-host';
  content.replaceChildren(host);
  try {
    viewCache[item.view] = viewCache[item.view] || import(`./views/${item.view}.js`);
    const mod = await viewCache[item.view];
    if (!live()) return;
    current = { id: item.id, mod, nav };
    const rendered = mod.render(host, { item, nav, live });
    // after the first paint of the view, not before: Plotly parsing must not delay the headline (LCP)
    if (!TEXT_VIEWS.has(item.view)) requestAnimationFrame(() => loadPlotly().catch(() => { /* charts show their own error state */ }));
    await rendered;
    if (!live()) return;
    const ph = host.querySelector('.ph');
    if (ph && !ph.querySelector('.ph-ico')) ph.insertAdjacentHTML('afterbegin', `<span class="ph-ico" aria-hidden="true">${icon(item.icon)}</span>`);
  } catch (err) {
    console.error(err);
    if (!live()) return;
    host.innerHTML = errorBox(t('err.view'), esc(err.message));
  }
  if (!live()) return;                   // only the current navigation ends the loading state and moves focus
  content.removeAttribute('aria-busy');
  moveDue = false;
  if (moved) { window.scrollTo(0, 0); if (!document.documentElement.classList.contains('demo-on')) content.focus({ preventScroll: true }); }
  if (S.p.demo === '1') import('./core/demo.js').then(m2 => m2.startDemo()).catch(err => console.error(err));
}

// Static shell texts follow the language (skip link, landmark names, loading message).
function shellTexts() {
  const sk = $('#skip');
  if (sk) sk.textContent = t('nav.skip');
  const bt = $('#bootMsg');
  if (bt) bt.textContent = t('boot.loading');
}

async function boot() {
  let l = 'de';
  try { l = localStorage.getItem('ingobility-lang') || (navigator.language || 'de').slice(0, 2); } catch (e) { /* ignore */ }
  const urlLang = new URLSearchParams((location.hash.split('?')[1] || '')).get('lang');
  try { await setLang(urlLang || l); } catch (err) { console.error(err); await setLang('de'); }
  shellTexts();
  try { if (localStorage.getItem('ingobility-sb') === '1') $('#app').classList.add('collapsed'); } catch (e) { /* ignore */ }
  initGlobalBehaviours();
  // skip link: focus the main region without touching the route (a bare #content hash would be read as a legacy link)
  $('#skip').addEventListener('click', e => { e.preventDefault(); const c = $('#content'); c.focus(); c.scrollIntoView({ block: 'start' }); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#app').classList.contains('nav-open')) setNav(false, true); });
  MOBILE.addEventListener('change', syncNav);
  // App links keep their target, but take day, district and ?lang= from the URL right before they are
  // used: a filter chosen after the last render is then never lost by a fast module change.
  const freshLink = e => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
    if (!a) return;
    const h = currentLink(a.getAttribute('href'));
    if (h !== a.getAttribute('href')) a.setAttribute('href', h);
  };
  for (const ev of ['mousedown', 'click', 'auxclick', 'contextmenu', 'dragstart', 'focusin', 'mouseover']) document.addEventListener(ev, freshLink, true);
  try {
    [MODS] = await Promise.all([fetch('assets/modules.json').then(r => r.json()), loadData()]);
  } catch (err) {
    $('#content').innerHTML = errorBox(t('err.data'), t('err.dataHint'));
    console.error(err);
    return;
  }
  if (D.meta.simuliert) { const b = $('#simbanner'); b.hidden = false; b.textContent = t('sim.banner'); }
  renderSidebar();
  window.addEventListener('hashchange', () => route());
  route();
}

boot();
