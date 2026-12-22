// Netzabdeckung: coverage rate, catchment, radii sensitivity per district.
import { esc } from '../core/dom.js';
import { t, fmt, pct } from '../core/i18n.js';
import { S, go, setGlobal, setLocal, href } from '../core/state.js';
import { D, scopeKpis, kreisShort, kreisTiny, gemeinden } from '../core/data.js';
import { card, pageHeader, dtype, chart, callout, seg, bindSeg } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { MapPanel, QCLASSES } from '../core/map.js';
import { plot, ax, C, DAYC, resizeIn } from '../core/plot.js';
import { scopeChip, mini, coverageAnswer } from './common.js';

export async function render(root) {
  const k = scopeKpis(S.kreis, S.day);
  const e = D.einwohner;
  if (!e) { root.innerHTML = callout(t('ab.noPop'), 'warn', 'alert'); return; }
  const r = e.radien, rq = e.radien_quelle;
  // 4.0: map and list are two equal ways to the same municipalities (values, classes, target)
  const vm = S.p.vm === 'list' ? 'list' : 'map';
  root.innerHTML = `
    ${pageHeader({ title: t('nav.abdeckung'), sub: t('ab.sub'), right: `${scopeChip()}${dtype('mod')}` })}
    ${coverageAnswer({ quote: true })}
    <div class="minis" style="margin-bottom:16px">
      ${mini(fmt(k.ew), t('ab.k.ew'))}${mini(pct(k.ersch), t('ab.k.ersch'))}${mini(pct(k.quote), t('ab.k.quote'))}${mini(pct(k.quoteMild), t('ab.k.mild'))}
      ${mini(fmt(k.ohne), t('ab.k.ohne'))}${mini(pct((k.bedient || {})[S.day]), t('col.bedient', { day: t(`day.${S.day}`) }))}
    </div>
    <div class="grid">
      <div class="c8 x-c8">${card({ title: t('ab.map.t'), sub: t('ab.map.s'), info: t('ex.map.tip'), fs: true, bodyCls: 'flush', badges: dtype('mod'),
        acts: seg('abView', [['map', t('ab4.map')], ['list', t('ab4.list')]], vm, t('ab4.view')),
        body: `<div id="abMap" ${vm === 'list' ? 'hidden' : ''}></div><div id="abList" ${vm === 'map' ? 'hidden' : ''}><p class="note ab4-cap">${t('ab4.list.cap')}</p><div id="abListT"></div></div>`, foot: `<span>${t('ab.map.f')}</span>` })}</div>
      <div class="c4 x-c4 stack">
        ${card({ title: t('ab.day.t'), sub: t('ab.day.s'), info: t('ab.day.tip'), fs: true, badges: dtype('mod'), body: chart('abDay', 'h260') })}
        ${card({ title: t('ab.sens.t'), sub: t('ab.sens.s'), info: t('ab.sens.tip'), fs: true, body: chart('abSens', 'h260') })}
      </div>
      <div class="c4 x-c4">${card({ title: t('ab.rad.t'), info: t('ab.rad.tip'), bodyCls: 'flush', body: `<table class="tbl dense"><thead><tr><th><span class="sr-only">${t('ab.rad.area')}</span></th><th class="n">${t('ab.rad.nvp')}</th><th class="n">${t('ab.rad.mild')}</th></tr></thead><tbody>
          ${[['stadt_bus', t('ab.rad.cityBus')], ['stadt_bahn', t('ab.rad.cityRail')], ['umland_bus', t('ab.rad.ruralBus')], ['umland_bahn', t('ab.rad.ruralRail')]].map(([kk, lab]) => `<tr><td>${lab}</td><td class="n">${fmt(r.nvp[kk])} m</td><td class="n">${fmt(r.mild[kk])} m</td></tr>`).join('')}
          </tbody></table><div style="padding:10px 16px" class="note">${t('ab.rad.src')}: ${esc(rq.nvp)}; ${esc(rq.mild)}</div>` })}</div>
      <div class="c8 x-c8">${card({ title: t('ab.tbl.t'), sub: t('ab.tbl.s'), bodyCls: 'flush', body: '<div id="abTable"></div>' })}</div>
    </div>`;
  const map = new MapPanel(document.getElementById('abMap'), { height: 'h600', layers: { gem: true, cells: false, halts: true, rail: true, osm: true },
    onGemeinde: ags => go('gemeinden', { sel: ags }), onHalt: id => go('haltestellen', { sel: id }) });
  map.render({ day: S.day, kreis: S.kreis });
  const qcolor = v => (QCLASSES.find(([a, b]) => v >= a && v < b) || QCLASSES[0])[2];
  new DataTable(document.getElementById('abListT'), [
    // The row is the list's one tab stop (Enter opens the profile); the name link stays for the mouse.
    { key: 'gemeinde', label: t('col.gem'), cls: 'strong', render: g => `<a href="${href('gemeinden', { sel: g.ags })}" tabindex="-1">${esc(g.gemeinde)}</a>`, value: g => g.gemeinde },
    { key: 'kreis', label: t('col.kreis'), render: g => esc(kreisTiny(g.kreis)), value: g => kreisTiny(g.kreis), cls: 'muted nw' },
    { key: 'einwohner_zensus', label: t('col.ew'), num: true, render: g => fmt(g.einwohner_zensus) },
    { key: 'anteil_ausreichend_pct_nvp', label: t('col.quote'), num: true, render: g => `<span class="ab4-q"><i style="background:${qcolor(g.anteil_ausreichend_pct_nvp)}"></i>${pct(g.anteil_ausreichend_pct_nvp)}</span>` },
    { key: 'haltestellen', label: t('col.halts'), num: true, render: g => fmt(g.haltestellen) },
  ], { rows: gemeinden(S.kreis), rowKey: 'ags', onRow: ags => go('gemeinden', { sel: ags }), sort: { key: 'anteil_ausreichend_pct_nvp', dir: 1 }, height: 'h640', pageSize: 100,
    placeholder: t('ex.rank.search'), searchKeys: ['gemeinde', g => kreisTiny(g.kreis)] });
  bindSeg(root, 'abView', v => {
    setLocal({ vm: v === 'list' ? 'list' : '' });
    document.getElementById('abMap').hidden = v === 'list';
    document.getElementById('abList').hidden = v !== 'list';
    if (v !== 'list') resizeIn(document.getElementById('abMap'));
  });
  const ks = D.kreise;
  const DAYS = ['werktag', 'samstag', 'sonntag'];
  const kx = [t('kreisChart.vgi'), ...ks.map(x => t(`kreisChart.${x.kreis}`))];
  const daily = DAYS.map(d => ({ type: 'bar', name: t(`day.${d}`), x: kx,
    y: [e[`anteil_bedient_pct_${d}`], ...ks.map(x => x[`bev_anteil_bedient_pct_${d}`])],
    marker: { color: DAYC[d], opacity: [1, ...ks.map(x => (!S.kreis || S.kreis === x.kreis ? 1 : 0.3))] },
    hovertemplate: `%{x}: %{y:.1f} %<extra>${t(`day.${d}`)}</extra>` }));
  // These two charts also occupy a narrow column on desktop. Reserve separate
  // rows for the modebar and up to three legend lines, and show every category.
  const districtLayout = () => ({
    barmode: 'group', margin: { l: 44, r: 8, t: 108, b: 106 },
    legend: { orientation: 'h', x: 0, y: 1.02, yanchor: 'bottom', font: { size: 11, color: C.muted } },
    yaxis: ax({ range: [0, 100], ticksuffix: ' %' }),
    xaxis: ax({ tickmode: 'linear', dtick: 1, tickangle: -90, tickfont: { size: 10.5, color: C.muted } }),
  });
  const chartDay = document.getElementById('abDay');
  // Same data and precision as the chart, accessible without hover or colour.
  chartDay.insertAdjacentHTML('afterend', `<div class="sr-only"><table id="abDayValues">
    <caption>${t('ab.day.t')}</caption>
    <thead><tr><th scope="col">${t('col.kreis')}</th>${daily.map(s => `<th scope="col">${esc(s.name)}</th>`).join('')}</tr></thead>
    <tbody>${kx.map((area, i) => `<tr><th scope="row">${esc(area.replace(/<br\s*\/?>/gi, ' '))}</th>${daily.map(s => `<td>${pct(s.y[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
  plot(chartDay, daily, districtLayout());
  plot(document.getElementById('abSens'), [
    { type: 'bar', name: t('ab.sens.ersch'), x: ks.map(x => t(`kreisChart.${x.kreis}`)), y: ks.map(x => x.bev_anteil_erschlossen_pct_nvp), marker: { color: '#9CCFDB' }, hovertemplate: `%{x}: %{y:.1f} %<extra>${t('ab.sens.ersch')}</extra>` },
    { type: 'bar', name: t('ab.sens.nvp'), x: ks.map(x => t(`kreisChart.${x.kreis}`)), y: ks.map(x => x.bev_anteil_ausreichend_pct_nvp), marker: { color: C.navy }, hovertemplate: `%{x}: %{y:.1f} %<extra>${t('ab.sens.nvp')}</extra>` },
    { type: 'bar', name: t('ab.sens.mild'), x: ks.map(x => t(`kreisChart.${x.kreis}`)), y: ks.map(x => x.bev_anteil_ausreichend_pct_mild), marker: { color: C.blue }, hovertemplate: `%{x}: %{y:.1f} %<extra>${t('ab.sens.mild')}</extra>` },
  ], districtLayout());
  new DataTable(document.getElementById('abTable'), [
    { key: 'kreis', label: t('col.kreis'), cls: 'strong', render: x => esc(kreisShort(x.kreis)), value: x => kreisShort(x.kreis) },
    { key: 'bev_einwohner_zensus', label: t('ab.col.ewZ'), num: true, render: x => fmt(x.bev_einwohner_zensus) },
    { key: 'einwohner', label: t('ab.col.ewA'), num: true, render: x => fmt(x.einwohner) },
    { key: 'n_halts', label: t('col.halts'), num: true, render: x => fmt(x.n_halts) },
    { key: 'bev_anteil_erschlossen_pct_nvp', label: t('ab.sens.ersch'), num: true, render: x => pct(x.bev_anteil_erschlossen_pct_nvp) },
    { key: 'bev_anteil_ausreichend_pct_nvp', label: t('ab.sens.nvp'), num: true, render: x => pct(x.bev_anteil_ausreichend_pct_nvp) },
    { key: 'bev_anteil_ausreichend_pct_mild', label: t('ab.sens.mild'), num: true, render: x => pct(x.bev_anteil_ausreichend_pct_mild) },
    { key: 'bev_ohne_ausreichende_haltestelle_nvp', label: t('col.ohne'), num: true, render: x => fmt(x.bev_ohne_ausreichende_haltestelle_nvp) },
    { key: 'anteil_halte_unter_grenzwert_pct', label: t('ab.col.under'), num: true, render: x => pct(x.anteil_halte_unter_grenzwert_pct) },
  ], { rows: ks, rowKey: 'kreis', onRow: kk => setGlobal({ kreis: kk === S.kreis ? '' : kk }), selected: S.kreis || null, search: false, height: 'auto', csv: 'ingobility_kreise.csv' });
}
