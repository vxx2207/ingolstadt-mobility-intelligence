// Über das Projekt: purpose, audience, author, scope, roadmap overview.
import { icon } from '../core/icons.js';
import { t } from '../core/i18n.js';
import { href } from '../core/state.js';
import { card, pageHeader, badge, callout } from '../core/ui.js';
import { REPO, allModules } from '../main.js';

export async function render(root) {
  const planned = allModules().filter(m => m.status === 'planned').sort((a, b) => a.phase - b.phase);
  const phases = [...new Set(planned.map(m => m.phase))];
  root.innerHTML = `
    ${pageHeader({ title: t('nav.projekt'), sub: t('pr.sub') })}
    <div class="grid">
      <div class="c7 stack">
        ${card({ title: t('pr.goal.t'), body: `<div class="prose doc"><p>${t('pr.goal.p1')}</p><p>${t('pr.goal.p2')}</p></div>` })}
        ${card({ title: t('pr.q.t'), body: `<div class="prose doc"><ul>${['1', '2', '3', '4', '5'].map(i => `<li>${t(`pr.q.${i}`)}</li>`).join('')}</ul></div>` })}
        ${card({ title: t('pr.road.t'), sub: t('pr.road.s'), bodyCls: 'flush', body: `<div class="phases">
          <div class="phase cur"><span class="p">${t('pr.phase', { n: 1 })}</span><span>${t('pr.phase1')}</span>${badge('ok', t('pr.done'))}</div>
          ${phases.map(p => `<div class="phase"><span class="p">${t('pr.phase', { n: p })}</span><span>${planned.filter(m => m.phase === p).map(m => `<a href="${href(m.id)}">${t(`nav.${m.id}`)}</a>`).join(' · ')}</span>${badge('planned', t('nav.planned'))}</div>`).join('')}
        </div>` })}
      </div>
      <div class="c5 stack">
        ${card({ title: t('pr.author.t'), body: `<dl class="kv"><dt>${t('sb.author')}</dt><dd><b>Velat Isik</b></dd><dt>${t('pr.role')}</dt><dd>${t('pr.roleV')}</dd>
          <dt>${t('pr.repo')}</dt><dd><a href="${REPO}" target="_blank" rel="noopener">${icon('github', 'sm')} vxx2207/ingolstadt-mobility-intelligence</a></dd><dt>${t('pr.lic')}</dt><dd>${t('pr.licV')}</dd></dl>` })}
        ${card({ title: t('pr.aud.t'), body: `<div class="prose doc"><ul>${['lead', 'plan', 'ctrl', 'qm', 'it'].map(k => `<li>${t(`pr.aud.${k}`)}</li>`).join('')}</ul></div>` })}
        ${callout(t('pr.disc'), 'warn', 'info')}
        ${card({ title: t('pr.stack.t'), body: `<div class="chips">${['Python 3.12', 'DuckDB / SQL', 'PyArrow', 'pandas', 'GTFS', 'Shapely · pyproj', 'Zensus 2022', 'Plotly', 'Vanilla JS (ES-Module)', 'pytest', 'GitHub Actions', 'GitHub Pages'].map(s => `<span class="badge neutral">${s}</span>`).join('')}</div>` })}
      </div>
    </div>`;
}
