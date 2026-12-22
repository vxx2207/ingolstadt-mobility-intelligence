// Roadmap: implemented scope (phase 1 and the live modules of later phases) and the prepared,
// not yet implemented modules. The implemented phases are read from the module registry. Planned modules live here instead of the main navigation.
import { icon } from '../core/icons.js';
import { t } from '../core/i18n.js';
import { href } from '../core/state.js';
import { card, pageHeader, badge, callout } from '../core/ui.js';
import { allModules } from '../main.js';
import { phaseState } from './common.js';

export async function render(root) {
  const mods = allModules();
  const live = mods.filter(m => m.status === 'live' && m.id !== 'roadmap' && !(m.phase > 1));
  const liveLater = mods.filter(m => m.status === 'live' && m.phase > 1).sort((a, b) => a.phase - b.phase);
  const planned = mods.filter(m => m.status === 'planned').sort((a, b) => a.phase - b.phase || a.id.localeCompare(b.id));
  const phases = [...new Set(planned.map(m => m.phase))];
  const list = (id, k) => t(`rd.${id}.${k}`).split('|').map(s => s.trim()).filter(Boolean);
  const ps = phaseState(mods);
  const done = ps.list(ps.done), plan = ps.list(ps.planned);
  root.innerHTML = `
    ${pageHeader({ title: t('nav.roadmap'), sub: t('ro.sub'), right: `${badge('ok', t('ro.phase1Done', { done }))}${badge('planned', t('ro.nPlanned', { n: planned.length }))}` })}
    <div style="margin-bottom:16px" id="roNote">${callout(t('ro.note', { done, planned: plan }), 'neutral', 'info')}</div>
    <div class="grid">
      <div class="c4 x-c4">${card({ title: `${t('pr.phase', { n: 1 })} · ${t('ro.p1')}`, sub: t('ro.p1s'), badges: badge('ok', t('pr.done')), bodyCls: 'flush',
        body: `<div class="road-live">${live.map(m => `<a class="road-mod" href="${href(m.id)}">${icon(m.icon, 'sm')}<span><b>${t(`nav.${m.id}`)}</b><span>${t(`mod.${m.id}`)}</span></span></a>`).join('')}</div>` })}</div>
      <div class="c8 x-c8 stack">
        ${liveLater.map(m => card({ title: `${t('pr.phase', { n: m.phase })} · ${t(`ro.ph.${m.phase}`)}`, badges: badge('ok', t('pr.done')), bodyCls: 'flush',
          body: `<div class="road-item"><div class="road-h"><span class="ico" style="color:var(--navy)">${icon(m.icon)}</span><div><b>${t(`nav.${m.id}`)}</b><p>${t(`mod.${m.id}`)}</p></div>
            <a class="btn sm" href="${href(m.id)}">${t('ro.open')} ${icon('arrowRight', 'sm')}</a></div></div>` })).join('')}
        ${phases.map(p => card({ title: `${t('pr.phase', { n: p })} · ${t(`ro.ph.${p}`)}`, badges: badge('planned', t('nav.planned')), bodyCls: 'flush',
          body: planned.filter(m => m.phase === p).map(m => `<div class="road-item">
            <div class="road-h"><span class="ico">${icon(m.icon)}</span><div><b>${t(`nav.${m.id}`)}</b><p>${t(`rd.${m.id}.goal`)}</p></div>
              <a class="btn sm" href="${href(m.id)}">${t('ro.details')} ${icon('arrowRight', 'sm')}</a></div>
            <div class="road-cols"><div><div class="lab">${t('rd.scope')}</div><ul>${list(m.id, 'scope').map(s => `<li>${s}</li>`).join('')}</ul></div>
              <div><div class="lab">${t('rd.data')}</div><ul>${list(m.id, 'data').map(s => `<li>${s}</li>`).join('')}</ul></div></div>
          </div>`).join('') })).join('')}
      </div>
    </div>`;
}
