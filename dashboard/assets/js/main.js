// Ingobility application shell: sidebar, topbar, router, global filters.
import { $, esc } from './core/dom.js';
import { icon, LOGO } from './core/icons.js';
import { setLang, lang, requestedLang, t, date } from './core/i18n.js';
import { navId as navigationSequence, S, parseHash, href, currentLink, setGlobal, setUrlLang, DAYS, KREISE, nextNav, isCurrent } from './core/state.js';
import { D, loadData, loadRepeats, kreisName } from './core/data.js';
import { trapTab, initGlobalBehaviours, openModal, errorBox, dtype, calmPage } from './core/ui.js';
import { watchPlots, setChartTheme } from './core/plot.js';
import { keepDays } from './views/common.js';

// Views without charts or maps never request Plotly (82 % of the former start payload).
const TEXT_VIEWS = new Set(['methodik', 'quellen', 'pipeline', 'architektur', 'projekt', 'roadmap', 'roadmap_overview', 'berichte', 'quellenabgleich']);

export const REPO = 'https://github.com/vxx2207/ingolstadt-mobility-intelligence';
let MODS = null;
let current = null;          // { id, mod }
let shownLang = '';          // language of the rendered shell, top bar and view
let moveDue = false;         // a module change whose route has not finished yet (focus and scroll pending)
let jumpDue = false;         // the same for ?zu=, which also counts when the page opens with it (link from the start page)
const viewCache = {};

function items() { return MODS.groups.flatMap(g => g.items.map(i => ({ ...i, group: g.id }))); }
// Routes outside the module list (modules.json "routes"): reachable by address and links, not in the roadmap or
// module counts. "navigation": true lists one first in the navigation group named by "group" (night map);
// otherwise "nav" names the navigation entry it belongs to.
export function moduleById(id) { return items().find(i => i.id === id) || (MODS.routes || []).find(i => i.id === id); }
export function allModules() { return items(); }
export const appVersion = () => MODS.version;
export function feedExportDate() {
  const q = (D.meta.quellen || [])[0] || '';
  const m = q.match(/Export (\d{2})\.(\d{2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : (D.meta.feed_gueltigkeit || [])[0];
}

// ---------- theme: light and dark (4.0) ----------
// A stored choice wins; otherwise the system setting. Charts and maps take their palette from plot.js,
// so a change re-renders the current view the same way a language change does.
const THEME_KEY = 'ingobility-theme';
const theme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
function applyTheme(mode) {
  document.documentElement.dataset.theme = mode === 'dark' ? 'dark' : 'light';
  setChartTheme(mode);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', mode === 'dark' ? '#071E26' : '#0A3440');
}
function initialTheme() {
  let v = '';
  try { v = localStorage.getItem(THEME_KEY) || ''; } catch (e) { /* storage blocked */ }
  if (v === 'dark' || v === 'light') return v;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function toggleTheme() {
  const next = theme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
  if (MODS) route({ relocalize: true });
}

// ---------- sidebar ----------
// Subject modules in their registry groups; the six project pages share one disclosure below them, so all
// fourteen subject modules stay visible on a 768 px high screen. Planned modules live on the roadmap page.
const PROJ_KEY = 'ingobility-proj';
function setProj(open, store = true) {
  const b = $('#sbProj'), list = $('#sbProjList');
  if (!b || !list) return;
  b.setAttribute('aria-expanded', String(open));
  list.hidden = !open;
  if (store) { try { localStorage.setItem(PROJ_KEY, open ? '1' : '0'); } catch (e) { /* ignore */ } }
}
function renderSidebar() {
  const sb = $('#sidebar');
  sb.setAttribute('aria-label', t('nav.aside'));
  const own = (MODS.routes || []).filter(r => r.navigation && r.status === 'live');
  const groups = MODS.groups.map(g => ({ ...g, live: [...own.filter(r => r.group === g.id), ...g.items.filter(i => i.status === 'live')] })).filter(g => g.live.length);
  const link = i => `<a class="sb-link" aria-label="${esc(t(`nav.${i.id}`))}" href="${href(i.id, {})}" data-id="${i.id}" title="${esc(t(`nav.${i.id}`))}">${icon(i.icon)}<span class="lbl">${t(`nav.${i.id}`)}</span></a>`;
  const proj = groups.find(g => g.id === 'project');
  sb.innerHTML = `
    <div class="sb-brand"><a class="sb-home" href="start/${lang() === 'en' ? 'en.html' : 'index.html'}" title="${esc(t('nav.start'))}">${LOGO}<span class="wm"><b>Ingobility</b><span>${t('app.tagline')}</span></span></a>
      <button type="button" class="btn icon ghost sb-close" id="sbClose" aria-label="${esc(t('nav.close'))}">${icon('x')}</button></div>
    <nav class="sb-nav" aria-label="${esc(t('nav.aria'))}">
      ${groups.filter(g => g.id !== 'project').map(g => `<div class="sb-group" role="group" aria-labelledby="g-${g.id}"><div id="g-${g.id}">${t(`nav.g.${g.id}`)}</div>
        ${g.live.map(link).join('')}</div>`).join('')}
      ${proj ? `<div class="sb-group sb-proj" role="group" aria-labelledby="g-project">
        <button type="button" class="sb-proj-t" id="sbProj" aria-label="${esc(t('nav.g.project'))}" aria-expanded="false" aria-controls="sbProjList" title="${esc(t('nav.projShow'))}"><span id="g-project">${t('nav.g.project')}</span>${icon('chevRight', 'sm')}</button>
        <div id="sbProjList" hidden>${proj.live.map(link).join('')}</div></div>` : ''}
    </nav>
    <div class="sb-foot">
      <div class="row ctl"><span>Velat Isik · <a href="${REPO}" target="_blank" rel="noopener">${icon('github', 'sm')} GitHub</a></span><span>v${MODS.version}</span>
        <button type="button" class="sb-toggle" id="sbToggle" aria-label="${esc(t('nav.collapse'))}">${icon('chevLeft', 'sm')}<span class="sr-only">${t('nav.collapse')}</span></button></div>
      <div class="disc">${t('sb.disclaimer')}</div>
    </div>`;
  $('#sbToggle').addEventListener('click', () => {
    compactSidebar = !compactSidebar;
    syncNav();
    try { localStorage.setItem('ingobility-sb', compactSidebar ? '1' : '0'); } catch (e) { /* ignore */ }
  });
  let projOpen = false;
  try { projOpen = localStorage.getItem(PROJ_KEY) === '1'; } catch (e) { /* ignore */ }
  setProj(projOpen, false);
  const pb = $('#sbProj');
  if (pb) pb.addEventListener('click', () => setProj(pb.getAttribute('aria-expanded') !== 'true'));
  sb.onclick = e => { if (e.target.closest('a.sb-link')) setNav(false, MOBILE.matches); };
  $('#sbClose').addEventListener('click', () => setNav(false, true));
  syncNav();
}

// ---------- mobile navigation: off-canvas drawer, out of the tab order while closed ----------
// A compact desktop preference must never hide labels in the mobile drawer.
let compactSidebar = false;
const MOBILE = window.matchMedia('(max-width: 1023px)');
function syncNav() {
  const app = $('#app'), sb = $('#sidebar'), open = app.classList.contains('nav-open');
  app.classList.toggle('collapsed', compactSidebar && !MOBILE.matches);
  if (!MOBILE.matches) app.classList.remove('nav-open');
  const drawer = MOBILE.matches && open;
  const hidden = MOBILE.matches && !open;
  app.querySelector('.main').inert = drawer;
  $('#skip').inert = drawer;
  const toggle = $('#sbToggle');
  if (toggle) {
    const collapsed = app.classList.contains('collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    const name = t(collapsed ? 'nav.expand' : 'nav.collapse');
    toggle.setAttribute('aria-label', name);
    toggle.title = name;
    toggle.querySelector('span').textContent = name;
  }
  sb.inert = hidden;
  if (hidden) sb.setAttribute('aria-hidden', 'true'); else sb.removeAttribute('aria-hidden');
  const mb = $('#tbMenu');
  if (mb) {
    mb.style.display = MOBILE.matches ? '' : 'none';
    mb.setAttribute('aria-expanded', String(drawer));
  }
}
function setNav(open, returnFocus = false) {
  $('#app').classList.toggle('nav-open', open);
  syncNav();
  if (open) { const a = $('#sidebar .sb-link[aria-current="page"]') || $('#sidebar .sb-link'); if (a) a.focus(); }
  else if (returnFocus) { const mb = $('#tbMenu'); if (mb) mb.focus(); }
}

// Planned modules are not in the main navigation; their pages belong to the roadmap.
const navId = item => (item.status === 'planned' ? 'roadmap' : item.nav || item.id);

function updateSidebar(item) {
  const active = navId(item);
  document.querySelectorAll('.sb-link').forEach(a => {
    a.href = href(a.dataset.id, {});
    if (a.dataset.id === active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  // the active page is never hidden in a closed group
  if ($('#sbProjList [aria-current="page"]')) setProj(true, false);
}

// ---------- header and context bar ----------
// Header (56 px, 48 px on phones): menu, location, data status, help, theme, language.
// Context bar: only the global filters this module uses, the active ones as removable chips, inherited
// selections that do not apply here, and a reset that names what it resets.
// Below 720 px (ds.css) the bar shows only what the visible fields do not already say: no chips for the
// active day and district, the reset as an icon button next to the day selector (name kept for screen
// readers and as tooltip), notes on selections that do not apply stay.
function renderTopbar(item) {
  const tb = $('#topbar'), cb = $('#ctxbar');
  cb.setAttribute('aria-label', t('ctx.aria'));   // named region, so landmark navigation reaches the filters
  const f = item.filters || [];
  const sim = D.meta.simuliert;
  const reset = {};
  if (f.includes('tag') && S.day !== 'werktag') reset.day = 'werktag';
  if (f.includes('kreis') && S.kreis) reset.kreis = '';
  // Both bars are rebuilt on every route. Keep keyboard focus on the same control (e.g. the district
  // list after a filter change); otherwise focus falls back to the page and the next key press is lost.
  const ae = document.activeElement;
  const inBars = el => el && (tb.contains(el) || cb.contains(el));
  const host = ae && ae !== document.body && inBars(ae) ? ae.closest('[id]') : null;
  const keep = host && inBars(host) && host !== tb && host !== cb ? { id: host.id, v: ae.dataset ? ae.dataset.v : undefined } : null;
  const dark = theme() === 'dark';
  tb.innerHTML = `
    <button type="button" class="btn icon ghost tb-menu" id="tbMenu" aria-label="${esc(t('nav.open'))}" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button>
    <nav class="crumbs" aria-label="${esc(t('nav.breadcrumb'))}">
      <ol><li>Ingobility</li>${item.status === 'planned' ? `<li><a href="${href('roadmap')}">${t('nav.roadmap')}</a></li>` : `<li>${t(`nav.g.${item.group}`)}</li>`}</ol>
      <div class="cur">${t(`nav.${item.id}`)}</div>
    </nav>
    <div class="tb-meta">
      <span class="st" title="${esc(t('tb.feedTitle'))}">${icon('calendar', 'sm')}${t('tb.feed')}: <b>${date(feedExportDate())}</b>${dtype(sim ? 'sim' : 'soll')}</span>
    </div>
    <div class="tb-act">
      <button type="button" class="btn icon ghost" id="tbInfo" aria-label="${esc(t('tb.help'))}" title="${esc(t('tb.help'))}">${icon('help')}</button>
      <button type="button" class="btn icon ghost" id="tbTheme" aria-label="${esc(t(dark ? 'theme.toLight' : 'theme.toDark'))}" title="${esc(t(dark ? 'theme.toLight' : 'theme.toDark'))}">${icon(dark ? 'sun' : 'moon')}</button>
    </div>
    <div class="seg" role="group" aria-label="${esc(t('tb.lang'))}" id="fLang"><button type="button" data-v="de" aria-pressed="${lang() === 'de'}">DE</button><button type="button" data-v="en" aria-pressed="${lang() === 'en'}">EN</button></div>`;
  // 4.0: the day and district controls already show the active selection, so there is no second chip for it
  // (one place per selection); the reset button names what it resets.
  const chips = [];
  // A module without its own filter control may still use a global selection in its own configuration
  // ("uses" in modules.json; "kreis:typ=kreis" = only while the local parameter typ is "kreis").
  // Only a selection the view really ignores is announced as not applied.
  const used = k => f.includes(k) || (item.uses || []).some(u => {
    const [key, cond] = u.split(':');
    if (key !== k) return false;
    if (!cond) return true;
    const [pk, pv] = cond.split('=');
    return (S.p[pk] || '') === pv;
  });
  const inherited = [];
  if (!used('tag') && S.day !== 'werktag') inherited.push(t('ctx.inherited', { k: t(`day.${S.day}`) }));
  if (!used('kreis') && S.kreis) inherited.push(t('ctx.inherited', { k: kreisName(S.kreis) }));
  const show = f.length > 0 || inherited.length > 0;
  cb.hidden = !show;
  $('#app').classList.toggle('has-ctx', show);
  const resetKey = reset.day && 'kreis' in reset ? 'flt.resetAll' : reset.day ? 'flt.resetDay' : 'flt.resetKreis';
  cb.innerHTML = !show ? '' : `
    ${f.length ? `<div class="tb-filters">
      ${f.includes('tag') ? `<div class="seg" role="group" aria-label="${esc(t('flt.day'))}" id="fDay">${DAYS.map(d => `<button type="button" data-v="${d}" aria-pressed="${S.day === d}">${t(`day.${d}`)}</button>`).join('')}</div>` : ''}
      ${f.includes('kreis') ? `<select class="select ${S.kreis ? 'active' : ''}" id="fKreis" aria-label="${esc(t('flt.kreis'))}">
        <option value="">${t('flt.allKreise')}</option>${KREISE.filter(k => D.meta.gebiet[k]).map(k => `<option value="${k}" ${S.kreis === k ? 'selected' : ''}>${esc(kreisName(k))}</option>`).join('')}</select>` : ''}
    </div>` : ''}
    ${chips.length || inherited.length ? `<div class="ctx-scope">${chips.length ? `<span class="ctx-lbl">${t('ctx.active')}:</span>${chips.join('')}` : ''}${inherited.map(x => `<span class="chip inherited">${icon('info', 'sm')}${esc(x)}</span>`).join('')}</div>` : ''}
    ${Object.keys(reset).length ? `<button type="button" class="btn sm ghost" id="fReset" title="${esc(t(resetKey))}">${icon('reset', 'sm')}<span class="fr-txt">${t(resetKey)}</span></button>` : ''}`;
  $('#tbMenu').addEventListener('click', () => setNav(!$('#app').classList.contains('nav-open')));
  syncNav();
  const fd = $('#fDay');
  if (fd) fd.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) setGlobal({ day: b.dataset.v }); });
  const fk = $('#fKreis');
  if (fk) fk.addEventListener('change', () => setGlobal({ kreis: fk.value }));
  const fr = $('#fReset');
  if (fr) fr.addEventListener('click', () => setGlobal(reset));
  $('#tbInfo').addEventListener('click', infoModal);
  $('#tbTheme').addEventListener('click', toggleTheme);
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
    // reset and chip buttons disappear once nothing is filtered: focus stays in the filter group
    if (!target && ['fReset', 'ctxDay', 'ctxKreis'].includes(keep.id)) target = $('#fDay [aria-pressed="true"]') || $('#fKreis');
    if (target) target.focus({ preventScroll: true });
  }
}

function infoModal() {
  const s = D.meta.stichtage || [];
  openModal(t('info.title'), `
    <h3>${t('info.purpose.h')}</h3><p>${t('info.purpose')}</p>
    <h3>${t('info.dt.h')}</h3>
    <dl class="kv" id="infoDt">${['soll', 'mess', 'mod', 'abg', 'sim', 'szen', 'ann'].map(k => `<dt>${dtype(k)}</dt><dd>${t(`dt.${k}.long`)}</dd>`).join('')}</dl>
    <h3>${t('info.terms.h')}</h3>
    <dl class="kv" id="infoTerms">${['vgi', 'soll', 'stichtag', 'ersch', 'quote', 'unk', 'gtfs', 'delfi'].map(k => `<dt>${t(`info.term.${k}`)}</dt><dd>${keepDays(t(`info.term.${k}.x`))}</dd>`).join('')}</dl>
    <h3>${t('info.filters.h')}</h3><p>${t('info.filters')}</p>
    <h3>${t('info.days.h')}</h3>
    <dl class="kv">${s.map(x => `<dt>${t(`day.${x.day_type}`)}</dt><dd>${date(x.service_date)}</dd>`).join('')}</dl>
    <p class="note" style="margin-top:8px">${t('info.days.note')}</p>
    <h3>${t('info.more.h')}</h3><p><a href="${href('methodik')}" data-close>${t('nav.methodik')}</a> · <a href="${href('datenqualitaet')}" data-close>${t('nav.datenqualitaet')}</a> · <a href="${href('quellen')}" data-close>${t('nav.quellen')}</a></p>
    <h3>${t('info.demo.h')}</h3><p>${t('info.demo')}</p><p style="margin-top:8px"><button type="button" class="btn" data-demo-start data-close>${icon('play', 'sm')}${t('ex3.demo')}</button></p>`);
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
  if ($('#app').classList.contains('nav-open')) setNav(false, true);
  const nav = nextNav();                 // this navigation; any later call makes it outdated
  const live = () => isCurrent(nav);
  const prev = S.view;
  const { lang: urlLang } = parseHash(MODS.default);
  // a module change moves focus and scroll once its view is shown; a re-render for a new language
  // only takes over such a move if it overtook the module change before it finished
  const moved = relocalize ? moveDue : !!prev && prev !== S.view;
  moveDue = moved;
  jumpDue = relocalize ? jumpDue : moved || !prev;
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
    const mod = await viewCache[item.view].catch(err => { delete viewCache[item.view]; throw err; });
    if (!live()) return;
    current = { id: item.id, mod, nav };
    const rendered = mod.render(host, { item, nav, live });
    // Only the active view's map or visible chart may request Plotly.
    if (!TEXT_VIEWS.has(item.view)) host.setAttribute('data-plot-host', '');
    await rendered;
    if (!live()) return;
    calmPage(host);
    const ph = host.querySelector('.ph');
    if (ph && !ph.querySelector('.ph-ico')) ph.insertAdjacentHTML('afterbegin', `<span class="ph-ico" aria-hidden="true">${icon(item.icon)}</span>`);
  } catch (err) {
    console.error(err);
    if (!live()) return;
    host.innerHTML = errorBox(t('err.view'), esc(err.message));
  }
  if (!live()) return;                   // only the current navigation ends the loading state and moves focus
  content.removeAttribute('aria-busy');
  const jump = jumpDue;
  moveDue = jumpDue = false;
  if (moved) { window.scrollTo(0, 0); if (!document.documentElement.classList.contains('demo-on')) content.focus({ preventScroll: true }); }
  // ?zu=<name>: a link to one section of the page (e.g. the table of municipalities without a Sunday departure)
  const zu = jump && S.p.zu && host.querySelector(`#zu-${CSS.escape(S.p.zu)}`);
  if (zu) { zu.setAttribute('tabindex', '-1'); zu.scrollIntoView({ block: 'start' }); zu.focus({ preventScroll: true }); }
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
  applyTheme(initialTheme());
  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('[data-demo],[data-demo-start]')) import('./core/demo.js').then(m => m.startDemo()).catch(err => console.error(err));
  });
  let l = 'de';
  try { l = localStorage.getItem('ingobility-lang') || (navigator.language || 'de').slice(0, 2); } catch (e) { /* ignore */ }
  const urlLang = new URLSearchParams((location.hash.split('?')[1] || '')).get('lang');
  try { await setLang(urlLang || l); } catch (err) {
    try { await setLang('de'); }
    catch {
      $('#content').innerHTML = '<div role="alert">Sprachdatei nicht verfügbar / Language unavailable. <button class="btn" type="button">Neu laden / Reload</button></div>';
      $('#content button').onclick = () => location.reload();
      return;
    }
  }
  shellTexts();
  try { compactSidebar = localStorage.getItem('ingobility-sb') === '1'; } catch (e) { /* ignore */ }
  initGlobalBehaviours();
  watchPlots($('#content'));
  $('#content').addEventListener('click', async e => {
    if (!e.target.closest('[data-retry]')) return;
    if (!MODS) { location.reload(); return; }
    const retry = route();
    const token = navigationSequence();
    await retry;
    if (isCurrent(token) && document.activeElement === document.body) ($('#content [data-retry]') || $('#content')).focus();
  });
  // skip link: focus the main region without touching the route (a bare #content hash would be read as a legacy link)
  $('#skip').addEventListener('click', e => { e.preventDefault(); const c = $('#content'); c.focus(); c.scrollIntoView({ block: 'start' }); });
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || !$('#app').classList.contains('nav-open')) return;
    if (e.key === 'Escape') setNav(false, true);
    if (e.key === 'Tab') trapTab(e, $('#sidebar'));
  });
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
    [MODS] = await Promise.all([fetch('assets/modules.json').then(r => r.json()), loadData(), loadRepeats()]);
  } catch (err) {
    $('#content').innerHTML = errorBox(t('err.data'), t('ui.unavailable'), true)
      + `<a href="start/${lang() === 'en' ? 'en.html' : 'index.html'}">${t('nav.start')}</a>`;
    console.error(err);
    return;
  }
  if (D.meta.simuliert) { const b = $('#simbanner'); b.hidden = false; b.textContent = t('sim.banner'); }
  renderSidebar();
  window.addEventListener('hashchange', () => route());
  route();
}

boot();
