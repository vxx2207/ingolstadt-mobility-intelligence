// Versorgungslücken: where residents lack an adequately served stop.
import { esc } from '../core/dom.js';
import { t, fmt, pct } from '../core/i18n.js';
import { S, go, href } from '../core/state.js';
import { D, gemeinden, kreisTiny } from '../core/data.js';
import { card, pageHeader, dtype, chart, callout, cellbar, badge } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { MapPanel } from '../core/map.js';
import { plot, ax } from '../core/plot.js';
import { scopeChip, mini, answer } from './common.js';

export async function render(root) {
  const e = D.einwohner;
  if (!e) { root.innerHTML = callout(t('ab.noPop'), 'warn', 'alert'); return; }
  const gs = gemeinden(S.kreis);
  const cells = (D.zellen_ohne || []).filter(c => !S.kreis || String(c[3]).startsWith(S.kreis));
  const ohne = gs.reduce((a, g) => a + g.ohne_ausreichende_haltestelle_nvp, 0);
  const mild = gs.reduce((a, g) => a + g.ohne_ausreichende_haltestelle_mild, 0);
  root.innerHTML = `
    ${pageHeader({ title: t('nav.luecken'), sub: t('lu.sub'), right: `${scopeChip()}${dtype('mod')}` })}
    ${gs.length ? answer(t('ans.lu', { n: fmt(ohne) })) : ''}
    <div class="minis" style="margin-bottom:16px">
      ${mini(fmt(ohne), t('lu.k.ohne'))}${mini(fmt(mild), t('lu.k.mild'))}${mini(fmt(cells.length), t('lu.k.cells'))}
      ${mini(fmt(gs.filter(g => !g.erschliessung_80pct_nvp).length), t('gm.k.80'))}${mini(fmt(gs.filter(g => g.ohne_ausreichende_haltestelle_nvp > 0).length), t('lu.k.gems'))}
    </div>
    <div class="grid">
      <div class="c8 x-c8">${card({ title: t('lu.map.t'), sub: t('lu.map.s'), info: t('lu.map.tip'), fs: true, bodyCls: 'flush', badges: dtype('mod'), body: '<div id="luMap"></div>' })}</div>
      <div class="c4 x-c4 stack">
        ${card({ title: t('lu.kr.t'), sub: t('lu.kr.s'), fs: true, body: chart('luKr', 'h260') })}
        ${callout(t('lu.note'), 'neutral')}
      </div>
      <div class="c12">${card({ title: t('lu.tbl.t'), sub: t('lu.tbl.s'), bodyCls: 'flush', body: '<div id="luTable"></div>' })}</div>
    </div>`;
  const map = new MapPanel(document.getElementById('luMap'), { height: 'h600', layers: { gem: true, cells: true, halts: true, rail: true, osm: true },
    onGemeinde: ags => go('gemeinden', { sel: ags }), onHalt: id => go('haltestellen', { sel: id }) });
  map.render({ day: 'werktag', kreis: S.kreis });
  const ks = D.kreise;
  plot(document.getElementById('luKr'), [
    { type: 'bar', name: t('lu.nvp'), x: ks.map(k => t(`kreisChart.${k.kreis}`)), y: ks.map(k => k.bev_ohne_ausreichende_haltestelle_nvp), marker: { color: '#111827', opacity: ks.map(k => (!S.kreis || S.kreis === k.kreis ? 1 : 0.3)) }, hovertemplate: `%{x}: %{y:,}<extra>${t('lu.nvp')}</extra>` },
    { type: 'bar', name: t('lu.mild'), x: ks.map(k => t(`kreisChart.${k.kreis}`)), y: ks.map(k => k.bev_ohne_ausreichende_haltestelle_mild), marker: { color: '#94A3B8', opacity: ks.map(k => (!S.kreis || S.kreis === k.kreis ? 1 : 0.3)) }, hovertemplate: `%{x}: %{y:,}<extra>${t('lu.mild')}</extra>` },
  ], { barmode: 'group', margin: { l: 52, r: 8, t: 30, b: 36 }, yaxis: ax({ title: t('lu.y'), tickformat: ',d' }), xaxis: ax({ tickangle: 0, tickfont: { size: 10.5 } }) });
  const max = Math.max(...gs.map(g => g.ohne_ausreichende_haltestelle_nvp), 1);
  new DataTable(document.getElementById('luTable'), [
    { key: 'gemeinde', label: t('col.gem'), cls: 'strong', render: g => `<a href="${href('gemeinden', { sel: g.ags })}">${esc(g.gemeinde)}</a>`, value: g => g.gemeinde },
    { key: 'kreis', label: t('col.kreis'), render: r => esc(kreisTiny(r.kreis)), value: r => kreisTiny(r.kreis), cls: 'muted nw' },
    { key: 'einwohner_zensus', label: t('col.ew'), num: true, render: r => fmt(r.einwohner_zensus) },
    { key: 'ohne_ausreichende_haltestelle_nvp', label: t('col.ohne'), num: true, render: r => cellbar(r.ohne_ausreichende_haltestelle_nvp, max, fmt(r.ohne_ausreichende_haltestelle_nvp), '#111827') },
    { key: 'share', label: t('lu.share'), num: true, value: r => 100 - r.anteil_ausreichend_pct_nvp, render: r => pct(100 - r.anteil_ausreichend_pct_nvp) },
    { key: 'ohne_ausreichende_haltestelle_mild', label: t('lu.mildCol'), num: true, render: r => fmt(r.ohne_ausreichende_haltestelle_mild) },
    { key: 'anteil_erschlossen_pct_nvp', label: t('col.ersch'), num: true, render: r => pct(r.anteil_erschlossen_pct_nvp) },
    { key: 'erschliessung_80pct_nvp', label: t('gm.80col'), csvLabel: t('gm.80'), value: r => (r.erschliessung_80pct_nvp ? 1 : 0), render: r => (r.erschliessung_80pct_nvp ? badge('ok', t('gm.yes')) : badge('warn', t('gm.no'))) },
  ], { rows: gs, rowKey: 'ags', sort: { key: 'ohne_ausreichende_haltestelle_nvp', dir: -1 }, height: 'h640', csv: 'ingobility_versorgungsluecken.csv', placeholder: t('ex.rank.search'), searchKeys: ['gemeinde', r => kreisTiny(r.kreis)] });
}
