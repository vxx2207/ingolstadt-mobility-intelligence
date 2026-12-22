// Guided product demo (Ingobility 3.0): seven short, manually advanced steps over real results;
// the last step opens the report for Sunday, where the Sunday question of step 2 ends.
// Never timed, skippable at any moment (Escape or "End demo"), and it never blocks the page:
// the panel is a non-modal dialog, the user can keep using the app while it is open.
import { $, esc } from './dom.js';
import { icon } from './icons.js';
import { t, fmt, pct, date } from './i18n.js';
import { S, href, setLocal } from './state.js';
import { D, loadFacts } from './data.js';

let step = 0;
let facts = null;

const STEPS = [
  { id: 1, view: 'uebersicht' },
  { id: 2, view: 'angebot', params: {}, day: 'sonntag' },
  { id: 3, view: 'luecken' },
  { id: 4, view: 'erreichbarkeit' },
  { id: 5, view: 'szenario' },
  { id: 6, view: 'datenqualitaet' },
  { id: 7, view: 'berichte', day: 'sonntag' },
];

function feedExport() {
  const m = ((D.meta.quellen || [])[0] || '').match(/Export (\d{2})\.(\d{2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : D.meta.feed_gueltigkeit[0];
}

function text(id) {
  const e = D.einwohner, k = D.kpis;
  if (id === 1) return t('demo.1.x', { ew: fmt(e.einwohner_zensus), gem: fmt(e.gemeinden), halts: fmt(k.n_halts), lines: fmt(k.n_lines_werktag), feed: date(feedExport()) });
  if (id === 2) return t('demo.2.x', { w: pct(e.anteil_bedient_pct_werktag), so: pct(e.anteil_bedient_pct_sonntag), share: pct((100 * k.dep_sonntag) / k.dep_werktag) });
  if (id === 3) return t('demo.3.x', { ohne: fmt(e.ohne_ausreichende_haltestelle_nvp), g80: e.gemeinden_unter_80pct_erschlossen_nvp, gem: e.gemeinden });
  if (id === 4) {
    const a = facts && facts.access;
    return a ? t('demo.4.x', { air: pct(a.air_750), walk: pct(a.walk) }) : '';
  }
  if (id === 5) {
    const c = facts && facts.cases.find(x => x.id === 'nd_sonntag');
    return c ? t('demo.5.x', { trips: fmt(c.trips), line: esc(c.line), base: pct(c.base), scen: pct(c.scen) }) : '';
  }
  if (id === 7) return t('demo.7.x', { w: pct(e.anteil_bedient_pct_werktag), so: pct(e.anteil_bedient_pct_sonntag), q: pct(e.anteil_ausreichend_pct_nvp) });
  return t('demo.6.x');
}

function panel() {
  let el = $('#demo');
  if (!el) {
    el = document.createElement('div');
    el.id = 'demo';
    el.className = 'demo';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'false');
    el.setAttribute('aria-labelledby', 'demoT');
    el.tabIndex = -1;
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-demo-act]');
      if (!b) return;
      const a = b.dataset.demoAct;
      if (a === 'next') go(step + 1); else if (a === 'prev') go(step - 1); else endDemo();
    });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); endDemo(); } });
  }
  return el;
}

function draw() {
  const s = STEPS[step], n = STEPS.length, last = step === n - 1;
  const el = panel();
  el.setAttribute('aria-label', t('demo.aria'));
  el.innerHTML = `<div class="demo-h"><span class="demo-k">${icon('play', 'sm')}${t('demo.title')}</span>
      <button type="button" class="btn icon sm ghost" data-demo-act="end" aria-label="${esc(t('ui.close'))}" title="${esc(t('ui.close'))}">${icon('x', 'sm')}</button></div>
    <div class="demo-prog" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
    <p class="demo-c" aria-live="polite">${t('demo.step', { i: step + 1, n })}</p>
    <h2 id="demoT">${t(`demo.${s.id}.t`)}</h2>
    <p class="demo-x">${text(s.id)}</p>
    <div class="demo-a"><button type="button" class="btn ghost" data-demo-act="end">${t('demo.end')}</button>
      <span>${step ? `<button type="button" class="btn" data-demo-act="prev">${t('demo.prev')}</button>` : ''}
      <button type="button" class="btn primary" data-demo-act="${last ? 'end' : 'next'}">${last ? t('demo.done') : t('demo.next')}${last ? '' : icon('arrowRight', 'sm')}</button></span></div>`;
  el.focus({ preventScroll: true });
}

function go(i) {
  step = Math.max(0, Math.min(STEPS.length - 1, i));
  const s = STEPS[step];
  const target = href(s.view, s.params || {}, { day: s.day || 'werktag', kreis: '' });
  if (location.hash !== target) location.hash = target;
  draw();
}

export async function startDemo() {
  if (S.p.demo) setLocal({ demo: '' });
  facts = await loadFacts();
  document.documentElement.classList.add('demo-on');
  go(0);
}

export function endDemo() {
  const el = $('#demo');
  if (el) el.remove();
  document.documentElement.classList.remove('demo-on');
  const c = $('#content');
  if (c) c.focus({ preventScroll: true });
}
