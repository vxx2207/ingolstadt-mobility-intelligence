// Ingobility application shell: sidebar, topbar, router, global filters.
import { $, esc } from './core/dom.js';
import { icon, LOGO } from './core/icons.js';
import { setLang, lang, t, date } from './core/i18n.js';
import { S, parseHash, href, setGlobal, DAYS, KREISE } from './core/state.js';
import { D, loadData, kreisName } from './core/data.js';
import { initGlobalBehaviours, openModal, errorBox, dtype } from './core/ui.js';
import { loadPlotly } from './core/plot.js';

export const REPO = 'https://github.com/vxx2207/ingolstadt-mobility-intelligence';
let MODS = null;
let current = null;          // { id, mod }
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
  sb.innerHTML = `
    <div class="sb-brand">${LOGO}<div class="wm"><b>INGOBILITY</b><span>${t('app.tagline')}</span></div></div>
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
  sb.addEventListener('click', e => { if (e.target.closest('a.sb-link')) $('#app').classList.remove('nav-open'); });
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
  tb.innerHTML = `
    <button type="button" class="btn icon ghost tb-menu" id="tbMenu" aria-label="${esc(t('nav.open'))}">${icon('menu')}</button>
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
  $('#tbMenu').addEventListener('click', () => $('#app').classList.toggle('nav-open'));
  const fd = $('#fDay');
  if (fd) fd.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) setGlobal({ day: b.dataset.v }); });
  const fk = $('#fKreis');
  if (fk) fk.addEventListener('change', () => setGlobal({ kreis: fk.value }));
  const fr = $('#fReset');
  if (fr) fr.addEventListener('click', () => setGlobal({ day: 'werktag', kreis: '' }));
  $('#tbInfo').addEventListener('click', infoModal);
  $('#fLang').addEventListener('click', async e => {
    const b = e.target.closest('button[data-v]');
    if (!b || b.dataset.v === lang()) return;
    await setLang(b.dataset.v);
    renderSidebar();
    route(true);
  });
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
async function route(force = false) {
  const prev = S.view;
  const { lang: urlLang } = parseHash(MODS.default);
  if (urlLang && urlLang !== lang()) { await setLang(urlLang); renderSidebar(); }
  let item = moduleById(S.view);
  if (!item) { history.replaceState(null, '', href(MODS.default, {})); parseHash(MODS.default); item = moduleById(S.view); }
  updateSidebar(item);
  renderTopbar(item);
  document.title = `${t(`nav.${item.id}`)} · Ingobility`;
  const content = $('#content');
  try {
    if (current && current.mod.destroy) current.mod.destroy();
    viewCache[item.view] = viewCache[item.view] || import(`./views/${item.view}.js`);
    const mod = await viewCache[item.view];
    current = { id: item.id, mod };
    content.innerHTML = '';
    await mod.render(content, { item });
  } catch (err) {
    console.error(err);
    content.innerHTML = errorBox(t('err.view'), esc(err.message));
  }
  if (prev !== S.view && !force) { window.scrollTo(0, 0); content.focus({ preventScroll: true }); }
}

async function boot() {
  let l = 'de';
  try { l = localStorage.getItem('ingobility-lang') || (navigator.language || 'de').slice(0, 2); } catch (e) { /* ignore */ }
  const urlLang = new URLSearchParams((location.hash.split('?')[1] || '')).get('lang');
  await setLang(urlLang || l);
  try { if (localStorage.getItem('ingobility-sb') === '1') $('#app').classList.add('collapsed'); } catch (e) { /* ignore */ }
  initGlobalBehaviours();
  try {
    [MODS] = await Promise.all([fetch('assets/modules.json').then(r => r.json()), loadData()]);
  } catch (err) {
    $('#content').innerHTML = errorBox(t('err.data'), t('err.dataHint'));
    console.error(err);
    return;
  }
  loadPlotly().catch(() => { /* charts show their own error state */ });
  if (D.meta.simuliert) { const b = $('#simbanner'); b.hidden = false; b.textContent = t('sim.banner'); }
  renderSidebar();
  window.addEventListener('hashchange', () => route());
  route();
}

boot();
