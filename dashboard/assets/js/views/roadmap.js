// Planned modules: clearly marked as not implemented. Describes goal, scope,
// required data and the existing foundations in Ingobility.
import { icon } from '../core/icons.js';
import { t } from '../core/i18n.js';
import { href } from '../core/state.js';
import { card, pageHeader, badge } from '../core/ui.js';
import { allModules } from '../main.js';

export async function render(root, { item }) {
  const id = item.id;
  const list = k => t(`rd.${id}.${k}`).split('|').map(s => s.trim()).filter(Boolean);
  const base = list('base');
  const planned = allModules().filter(m => m.status === 'planned').sort((a, b) => a.phase - b.phase || a.id.localeCompare(b.id));
  root.innerHTML = `
    ${pageHeader({ title: t(`nav.${id}`), sub: t(`mod.${id}`), right: `${badge('planned', t('nav.plannedPhase', { n: item.phase }))}` })}
    <div class="road-status" role="status">${icon('info', 'lg')}<div style="flex:1"><b>${t('rd.status')}</b><div class="note">${t('rd.statusX')}</div></div><a class="btn sm" href="${href('roadmap')}">${icon('chevLeft', 'sm')}${t('rd.back')}</a></div>
    <div class="grid">
      <div class="c8 stack">
        ${card({ title: t('rd.goal'), body: `<div class="prose doc"><p>${t(`rd.${id}.goal`)}</p></div>` })}
        ${card({ title: t('rd.scope'), body: `<ul class="road-list">${list('scope').map(s => `<li>${s}</li>`).join('')}</ul>` })}
        ${card({ title: t('rd.data'), body: `<ul class="road-list">${list('data').map(s => `<li>${s}</li>`).join('')}</ul>` })}
      </div>
      <div class="c4 stack">
        ${card({ title: t('rd.base'), body: base.length ? `<div class="stack" style="gap:8px">${base.map(m => `<a class="mod" href="${href(m)}"><span class="ico">${icon((allModules().find(x => x.id === m) || {}).icon || 'info')}</span><span><b>${t(`nav.${m}`)}</b><span>${t(`mod.${m}`)}</span></span></a>`).join('')}</div>` : '' })}
        ${card({ title: t('rd.phases'), bodyCls: 'flush', body: `<div class="phases">${planned.map(m => `<div class="phase ${m.id === id ? 'cur' : ''}"><span class="p">${t('pr.phase', { n: m.phase })}</span><a href="${href(m.id)}">${t(`nav.${m.id}`)}</a><span></span></div>`).join('')}</div>` })}
      </div>
    </div>`;
}
