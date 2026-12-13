// Systemarchitektur: components, data flow, frontend modules, operations & security.
import { icon } from '../core/icons.js';
import { t } from '../core/i18n.js';
import { card, pageHeader, callout } from '../core/ui.js';
import { allModules, appVersion } from '../main.js';

function diagram() {
  const box = (x, y, w, h, title, sub, fill = '#fff', stroke = '#CBD5E1', tc = '#0F172A') =>
    `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}"/><text x="${x + 14}" y="${y + 24}" font-size="13" font-weight="600" fill="${tc}">${title}</text>${sub.map((s, i) => `<text x="${x + 14}" y="${y + 44 + i * 17}" font-size="11.5" fill="${tc === '#fff' ? '#C7D2E0' : '#5B6B7F'}">${s}</text>`).join('')}</g>`;
  const arrow = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="#0F6275" stroke-width="1.6" fill="none" marker-end="url(#ah)"/>`;
  const head = (x, txt) => `<text x="${x}" y="22" font-size="10.5" font-weight="600" letter-spacing="1.2" fill="#5B6B7F">${txt}</text>`;
  return `<svg viewBox="0 0 1120 330" role="img" aria-label="${t('ar.diagram')}" font-family="Inter, Segoe UI, system-ui, sans-serif">
    <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#0F6275"/></marker></defs>
    ${head(20, t('ar.l.src').toUpperCase())}${head(300, t('ar.l.proc').toUpperCase())}${head(590, t('ar.l.out').toUpperCase())}${head(860, t('ar.l.app').toUpperCase())}
    ${box(20, 36, 230, 70, 'DELFI-GTFS', [t('ar.b.delfi1'), t('ar.b.delfi2')])}
    ${box(20, 120, 230, 70, 'Zensus 2022 · VG250', [t('ar.b.zensus1'), t('ar.b.zensus2')])}
    ${box(20, 204, 230, 70, t('ar.b.ref'), [t('ar.b.ref1'), t('ar.b.ref2')])}
    ${box(300, 36, 240, 92, 'Python · PyArrow', [t('ar.b.py1'), t('ar.b.py2'), t('ar.b.dq')])}
    ${box(300, 146, 240, 128, 'DuckDB · SQL', [t('ar.b.sql1'), t('ar.b.sql2'), t('ar.b.sql3'), t('ar.b.sql4')], '#F8FAFC')}
    ${box(590, 36, 220, 92, t('ar.b.json'), ['oepnv.json · qa.json', 'gemeinden.geojson', 'sim/ingobility_sim.json'])}
    ${box(590, 146, 220, 128, t('ar.b.files'), ['daten/*.csv', 'reports/oepnv_bericht.md', t('ar.b.files3')])}
    ${box(860, 36, 240, 238, 'Ingobility Web-App', [t('ar.b.app1'), t('ar.b.app2'), t('ar.b.app3'), t('ar.b.app4'), t('ar.b.app5'), t('ar.b.app6'), t('ar.b.app7'), t('ar.b.app8'), t('ar.b.app9')], '#0B192C', '#0B192C', '#fff')}
    ${arrow(250, 71, 298, 82)}${arrow(250, 155, 298, 112)}${arrow(250, 239, 298, 220)}${arrow(420, 128, 420, 144)}
    ${arrow(540, 82, 588, 82)}${arrow(540, 210, 588, 210)}${arrow(810, 82, 858, 110)}${arrow(810, 210, 858, 200)}
    <text x="20" y="312" font-size="11" fill="#5B6B7F">${t('ar.foot')}</text>
  </svg>`;
}

export async function render(root) {
  const mods = allModules();
  root.innerHTML = `
    ${pageHeader({ title: t('nav.architektur'), sub: t('ar.sub'), right: `<span class="scope">${icon('layers', 'sm')}${t('sb.version')}: <b>v${appVersion()}</b></span>` })}
    ${card({ title: t('ar.flow.t'), sub: t('ar.flow.s'), body: `<div class="arch">${diagram()}</div>` })}
    <div class="grid" style="margin-top:16px">
      <div class="c6">${card({ title: t('ar.fe.t'), sub: t('ar.fe.s'), body: `<div class="prose doc"><p>${t('ar.fe.p')}</p></div>
        <div class="tbl-scroll auto" style="margin-top:10px"><table class="tbl dense"><thead><tr><th>${t('ar.col.mod')}</th><th>${t('ar.col.role')}</th></tr></thead><tbody>
        ${[['index.html', 'shell'], ['assets/css/app.css', 'css'], ['assets/modules.json', 'registry'], ['assets/i18n/*.json', 'i18n'], ['js/main.js', 'main'], ['js/core/state.js', 'state'], ['js/core/data.js', 'data'],
          ['js/core/table.js', 'table'], ['js/core/map.js', 'map'], ['js/core/plot.js', 'plot'], ['js/core/ui.js', 'ui'], ['js/views/*.js', 'views'], ['js/sim/engine.js', 'engine'], ['js/sim/worker.js · client.js', 'worker'], ['sim/ingobility_sim.json', 'simpkg'], ['dq/dq.json · history.json', 'dqpkg'], ['rt/rt.json · rt_*.csv', 'rtpkg'], ['js/views/echtzeit.js', 'rtview'], ['tt/tt.json · *_*.csv', 'ttpkg'], ['js/views/fahrplan.js', 'ttview'], ['acc/acc.json · acc_*.csv', 'accpkg'], ['js/views/erreichbarkeit.js', 'accview']].map(([f, r]) => `<tr><td class="mono">${f}</td><td class="muted">${t(`ar.r.${r}`)}</td></tr>`).join('')}
        </tbody></table></div>` })}</div>
      <div class="c6 stack">
        ${card({ title: t('ar.dec.t'), body: `<div class="prose doc"><ul>${['vanilla', 'static', 'lazy', 'url', 'registry', 'worker'].map(k => `<li>${t(`ar.dec.${k}`)}</li>`).join('')}</ul></div>` })}
        ${card({ title: t('ar.sec.t'), body: `<div class="prose doc"><ul>${['keys', 'cookies', 'ext', 'csp'].map(k => `<li>${t(`ar.sec.${k}`)}</li>`).join('')}</ul></div>` })}
        ${card({ title: t('ar.ext.t'), sub: t('ar.ext.s', { live: mods.filter(m => m.status === 'live').length, planned: mods.filter(m => m.status === 'planned').length }), body: `<div class="prose doc"><p>${t('ar.ext.p')}</p></div>` })}
      </div>
    </div>
    <div style="margin-top:16px">${callout(t('ar.note'), 'neutral', 'info')}</div>`;
}
