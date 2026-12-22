// Gemeindevergleich: ranking, choropleth, profile and side-by-side comparison.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, pp } from '../core/i18n.js';
import { S, setLocal, href } from '../core/state.js';
import { D, gem, gemeinden, kreis, kreisShort, kreisTiny, regionAvgQuote, linesOn, lineServesGem } from '../core/data.js';
import { card, pageHeader, dtype, chart, cellbar, badge, callout, tip } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { MapPanel } from '../core/map.js';
import { plot, ax, C, DAYC } from '../core/plot.js';
import { scopeChip, dayChip, mini, emptyDetail, revealDetail, answer } from './common.js';
import { repeatNote } from './shared.js';

let table = null;
let map = null;
const MAXCMP = 5;

const cmpList = () => (S.p.vgl || '').split(',').filter(a => gem(a));

function rows() {
  const avg = regionAvgQuote();
  return gemeinden(S.kreis).map(g => {
    const dep = g[`abfahrten_${S.day}`] || 0;
    return { ...g, dep, per1000: g.einwohner_zensus ? (dep * 1000) / g.einwohner_zensus : null, delta: avg == null ? null : g.anteil_ausreichend_pct_nvp - avg };
  });
}

function profile(ags) {
  const el = document.getElementById('gmDetail');
  const g = gem(ags);
  if (!g) { el.innerHTML = emptyDetail(t('gm.pick')); return; }
  const k = kreis(g.kreis) || {};
  const avg = regionAvgQuote();
  const hs = D.haltestellen.filter(h => h.ags === g.ags);
  const weak = hs.filter(h => h.dep_werktag > 0).sort((a, b) => a.dep_werktag - b.dep_werktag).slice(0, 5);
  const nLines = new Set(linesOn('werktag').filter(l => lineServesGem(l.id, g.ags)).map(l => l.route_id)).size;
  const inCmp = cmpList().includes(g.ags);
  const bar = (lab, v, col) => `<div class="mrow" style="grid-template-columns:120px 1fr 56px"><span>${lab}</span><span class="tr"><i style="width:${v}%;background:${col}"></i></span><span class="num">${pct(v)}</span></div>`;
  el.innerHTML = `<div class="detail">
    <section><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><div class="k">${esc(kreisShort(g.kreis))} · AGS <span class="mono">${esc(g.ags)}</span></div><h3>${esc(g.gemeinde)}</h3></div>
      <button type="button" class="btn sm ${inCmp ? 'primary' : ''}" id="gmCmpBtn">${icon(inCmp ? 'check' : 'bars', 'sm')}${inCmp ? t('gm.inCmp') : t('gm.addCmp')}</button></div>
      <div class="chips" style="margin-top:8px">${g.erschliessung_80pct_nvp ? badge('ok', t('gm.80ok')) : badge('warn', t('gm.80no'))}</div></section>
    <section><div class="sec-title">${t('gm.coverage')}</div>
      ${bar(t('gm.thisGem'), g.anteil_ausreichend_pct_nvp, C.navy)}${bar(kreisShort(g.kreis), k.bev_anteil_ausreichend_pct_nvp, C.blue)}${bar(t('kpi.vgi'), avg, C.slate)}
      <dl class="kv" style="margin-top:10px"><dt>${t('col.ew')}</dt><dd>${fmt(g.einwohner_zensus)}</dd><dt>${t('col.ersch')}</dt><dd>${pct(g.anteil_erschlossen_pct_nvp)}</dd>
      <dt>${t('col.ohne')}</dt><dd>${fmt(g.ohne_ausreichende_haltestelle_nvp)} <span class="muted">(${t('gm.mild')}: ${fmt(g.ohne_ausreichende_haltestelle_mild)})</span></dd>
      <dt>${t('col.delta')}</dt><dd><span class="delta ${g.anteil_ausreichend_pct_nvp - avg < 0 ? 'neg' : 'pos'}">${pp(g.anteil_ausreichend_pct_nvp - avg)}</span></dd></dl></section>
    <section><div class="sec-title">${t('gm.byDay')} ${tip(t('ab.day.tip'))}</div>
      ${['werktag', 'samstag', 'sonntag'].map(d => bar(t(`day.${d}`), g[`anteil_bedient_pct_${d}`], DAYC[d])).join('')}</section>
    <section><div class="sec-title">${t('gm.supply')}</div>
      <div class="minis">${mini(fmt(g.abfahrten_werktag), t('day.werktag'))}${mini(fmt(g.abfahrten_samstag), t('day.samstag'))}${mini(fmt(g.abfahrten_sonntag), t('day.sonntag'))}${mini(fmt(g.abfahrten_werktag_je_1000_ew, 1), t('gm.per1000'))}</div>${repeatNote({ ags: g.ags })}
      <dl class="kv" style="margin-top:10px"><dt>${t('col.halts')}</dt><dd>${fmt(g.haltestellen)} · ${t('gm.served')} ${fmt(g.haltestellen_bedient)} · ${t('klasse.unter_grenzwert')} ${fmt(g.haltestellen_unter_grenzwert)}</dd>
      <dt>${t('hs.noSun')}</dt><dd>${fmt(g.haltestellen_ohne_sonntag)}</dd><dt>${t('gm.lines')}</dt><dd>${fmt(nLines)}</dd></dl></section>
    ${weak.length ? `<section><div class="sec-title">${t('gm.weak')}</div>${weak.map(h => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;padding:2px 0"><a href="${href('haltestellen', { sel: h.halt_id })}">${esc(h.halt_name)}</a><span class="num muted">${fmt(h.dep_werktag)}</span></div>`).join('')}</section>` : ''}
    <section><a class="btn sm" href="${href('haltestellen', { gem: g.ags })}">${t('gm.toHalts')} ${icon('arrowRight', 'sm')}</a> <a class="btn sm" id="gmNight" href="${href('nachtkarte', { g: g.ags })}">${t('gm.toNight')} ${icon('arrowRight', 'sm')}</a></section>
  </div>`;
  document.getElementById('gmCmpBtn').addEventListener('click', () => {
    let l = cmpList();
    l = l.includes(g.ags) ? l.filter(a => a !== g.ags) : [...l, g.ags].slice(-MAXCMP);
    setLocal({ vgl: l.join(',') });
    profile(g.ags);
    compare();
  });
}

function compare() {
  const el = document.getElementById('gmCmp');
  const l = cmpList().map(gem);
  if (!l.length) { el.innerHTML = `<div class="empty"><div class="ico">${icon('bars')}</div><b>${t('gm.cmpEmpty')}</b><p>${t('gm.cmpEmptyHint', { n: MAXCMP })}</p></div>`; return; }
  el.innerHTML = `<div class="grid"><div class="c7 x-c7"><div class="chart h300" id="gmCmpChart"></div></div><div class="c5 x-c5"><div class="tbl-scroll auto"><table class="tbl dense"><thead><tr><th></th>${l.map(g => `<th class="n">${esc(g.gemeinde)} <button type="button" class="btn icon sm ghost" data-rm="${g.ags}" aria-label="${esc(t('gm.rm'))}">${icon('x', 'sm')}</button></th>`).join('')}</tr></thead><tbody>
    ${[[t('col.ew'), g => fmt(g.einwohner_zensus)], [t('col.quote'), g => pct(g.anteil_ausreichend_pct_nvp)], [t('col.ersch'), g => pct(g.anteil_erschlossen_pct_nvp)], [t('col.ohne'), g => fmt(g.ohne_ausreichende_haltestelle_nvp)],
      [t('col.halts'), g => fmt(g.haltestellen)], [t('dayShort.werktag'), g => fmt(g.abfahrten_werktag)], [t('dayShort.samstag'), g => fmt(g.abfahrten_samstag)], [t('dayShort.sonntag'), g => fmt(g.abfahrten_sonntag)], [t('gm.per1000'), g => fmt(g.abfahrten_werktag_je_1000_ew, 1)]]
      .map(([lab, f]) => `<tr><td class="muted">${lab}</td>${l.map(g => `<td class="n">${f(g)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></div>`;
  el.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { setLocal({ vgl: cmpList().filter(a => a !== b.dataset.rm).join(',') }); compare(); if (S.p.sel) profile(S.p.sel); }));
  const names = l.map(g => g.gemeinde);
  plot(document.getElementById('gmCmpChart'), [
    { type: 'bar', name: t('col.quote'), x: names, y: l.map(g => g.anteil_ausreichend_pct_nvp), offsetgroup: 'q', marker: { color: C.slate }, hovertemplate: '%{x}: %{y:.1f} %<extra></extra>' },
    ...['werktag', 'samstag', 'sonntag'].map(d => ({ type: 'bar', name: `${t(`dayShort.${d}`)} ${t('gm.per1000s')}`, x: names, y: l.map(g => (g[`abfahrten_${d}`] * 1000) / g.einwohner_zensus), yaxis: 'y2', offsetgroup: d, marker: { color: DAYC[d] }, hovertemplate: `%{x}: %{y:.1f}<extra>${t(`day.${d}`)}</extra>` })),
  ], { barmode: 'group', margin: { l: 50, r: 56, t: 30, b: 40 }, yaxis: ax({ title: t('gm.cmpY1'), range: [0, 100] }), yaxis2: ax({ title: t('gm.cmpY2'), overlaying: 'y', side: 'right', showgrid: false, rangemode: 'tozero' }), xaxis: ax({}) }, { lazy: false });
}

function selectGem(ags) {
  setLocal({ sel: ags });
  table.setSelected(ags, true);
  profile(ags);
  revealDetail('gmDetail');
  map.render({ day: S.day, kreis: S.kreis, gem: ags, focus: ags ? D.haltestellen.filter(h => h.ags === ags) : null });
}

export async function render(root) {
  const gs = gemeinden(S.kreis);
  const ew = gs.reduce((a, g) => a + g.einwohner_zensus, 0);
  const ohne = gs.reduce((a, g) => a + g.ohne_ausreichende_haltestelle_nvp, 0);
  // answer sentence: weekday catchment below 80 % (the "below 80 %" tile), on Saturday and Sunday the
  // municipalities without a planned departure on that day (the "no Sunday departure" tile, for the selected day)
  const n80 = gs.filter(g => !g.erschliessung_80pct_nvp).length;
  const nNone = gs.filter(g => !g[`abfahrten_${S.day}`]).length;
  // a single municipality (Ingolstadt is its own district) gets the sentence in the singular
  const one = gs.length === 1 ? '.single' : '';
  const ans = !gs.length ? '' : S.day === 'werktag'
    ? answer(t((n80 ? 'ans.gm.80' : 'ans.gm.80.none') + one, { x: fmt(n80), n: fmt(gs.length) }))
    : answer(t((nNone === 0 ? 'ans.gm.none.all' : nNone === 1 && !one ? 'ans.gm.none.one' : 'ans.gm.none') + one, { when: t(`ans.when.${S.day}`), x: fmt(nNone), n: fmt(gs.length) }));
  root.innerHTML = `
    ${pageHeader({ title: t('nav.gemeinden'), sub: t('gm.sub'), right: `${scopeChip()}${dayChip()}${dtype('mod')}${dtype('soll')}` })}
    ${ans}
    <div class="minis" style="margin-bottom:16px">
      ${mini(fmt(gs.length), t('gm.k.n'))}${mini(fmt(ew), t('col.ew'))}${mini(pct(ew ? 100 - (ohne * 100) / ew : null), t('col.quote'))}${mini(fmt(ohne), t('col.ohne'))}
      ${mini(fmt(n80), t('gm.k.80'))}${mini(fmt(gs.filter(g => !g.abfahrten_sonntag).length), t('gm.k.noSun'))}
    </div>
    ${S.day !== 'werktag' && gs.length ? `<p class="answer-more"><a href="${href('angebot', { zu: 'luecken' })}">${t('gm.toNoSun')} →</a></p>` : ''}
    <div class="grid">
      <div class="c7 x-c7">${card({ title: t('gm.tbl.t'), sub: t('gm.tbl.s', { avg: pct(regionAvgQuote()) }), info: t('ex.rank.tip'), bodyCls: 'flush', body: '<div id="gmTable"></div>' })}</div>
      <div class="c5 x-c5 stack">
        ${card({ title: t('gm.map.t'), fs: true, bodyCls: 'flush', badges: dtype('mod'), body: '<div id="gmMap"></div>' })}
        ${card({ title: t('gm.det.t'), body: '<div id="gmDetail"></div>' })}
      </div>
      <div class="c12">${card({ title: t('gm.cmp.t'), sub: t('gm.cmp.s', { n: MAXCMP }), body: '<div id="gmCmp"></div>' })}</div>
    </div>
    <div style="margin-top:16px">${callout(t('gm.note'), 'neutral')}</div>`;
  // On Saturday and Sunday the ranking answers the question of that day: the columns of the day come first
  // and the rows are sorted by the catchment of the day (ties: most residents first). A sort chosen by
  // the user is kept in the URL and wins over this default, also after a change of the day.
  const weekend = S.day !== 'werktag';
  const cols = {
    gemeinde: { key: 'gemeinde', label: t('col.gem'), cls: 'strong' },
    kreis: { key: 'kreis', label: t('col.kreis'), render: r => esc(kreisTiny(r.kreis)), value: r => kreisTiny(r.kreis), cls: 'muted nw' },
    einwohner_zensus: { key: 'einwohner_zensus', label: t('col.ew'), num: true, render: r => fmt(r.einwohner_zensus) },
    anteil_ausreichend_pct_nvp: { key: 'anteil_ausreichend_pct_nvp', label: t('col.quote'), num: true, render: r => cellbar(r.anteil_ausreichend_pct_nvp, 100, pct(r.anteil_ausreichend_pct_nvp), r.anteil_ausreichend_pct_nvp < 80 ? C.warn : C.blue) },
    delta: { key: 'delta', label: t('col.delta'), num: true, render: r => `<span class="delta ${r.delta < -0.05 ? 'neg' : r.delta > 0.05 ? 'pos' : 'zero'}">${pp(r.delta)}</span>` },
    ohne_ausreichende_haltestelle_nvp: { key: 'ohne_ausreichende_haltestelle_nvp', label: t('col.ohne'), num: true, render: r => fmt(r.ohne_ausreichende_haltestelle_nvp) },
    bedient: { key: 'bedient', label: t('col.bedient', { day: t(`dayShort.${S.day}`) }), num: true, value: r => r[`anteil_bedient_pct_${S.day}`], render: r => pct(r[`anteil_bedient_pct_${S.day}`]) },
    dep: { key: 'dep', label: t('col.dep', { day: t(`dayShort.${S.day}`) }), num: true, render: r => fmt(r.dep) },
    // follows the selected day like its value (rows()); the profile and the comparison keep the fixed Mo–Fr value
    per1000: { key: 'per1000', label: t('gm.per1000Day', { day: t(`dayShort.${S.day}`) }), num: true, render: r => fmt(r.per1000, 1) },
    erschliessung_80pct_nvp: { key: 'erschliessung_80pct_nvp', label: t('gm.80col'), csvLabel: t('gm.80'), value: r => (r.erschliessung_80pct_nvp ? 1 : 0), render: r => (r.erschliessung_80pct_nvp ? badge('ok', t('gm.yes')) : badge('warn', t('gm.no'))) },
  };
  const BASE = ['gemeinde', 'kreis', 'einwohner_zensus', 'anteil_ausreichend_pct_nvp', 'delta', 'ohne_ausreichende_haltestelle_nvp', 'bedient', 'dep', 'per1000', 'erschliessung_80pct_nvp'];
  const order = weekend ? ['gemeinde', 'bedient', 'dep', 'per1000', ...BASE.filter(k => !['gemeinde', 'bedient', 'dep', 'per1000'].includes(k))] : BASE;
  const [sk, sd] = (S.p.sort || '').split('.');
  const own = BASE.includes(sk) && ['asc', 'desc'].includes(sd) ? { key: sk, dir: sd === 'asc' ? 1 : -1 } : null;
  const sort = own || (weekend ? { key: 'bedient', dir: 1 } : { key: 'anteil_ausreichend_pct_nvp', dir: 1 });
  const data = weekend ? [...rows()].sort((a, b) => b.einwohner_zensus - a.einwohner_zensus) : rows();
  table = new DataTable(document.getElementById('gmTable'), order.map(k => cols[k]), { rows: data, rowKey: 'ags', onRow: selectGem, selected: S.p.sel || null, sort, height: 'h640', pageSize: 100,
    q: S.p.q || '', onSearch: q => setLocal({ q }), placeholder: t('ex.rank.search'), csv: 'ingobility_gemeinden.csv', csvOrder: BASE, searchKeys: ['gemeinde', r => kreisShort(r.kreis), 'ags'],
    onSort: s => setLocal({ sort: `${s.key}.${s.dir > 0 ? 'asc' : 'desc'}` }) });
  map = new MapPanel(document.getElementById('gmMap'), { height: 'h440', layersOpen: false, layers: { gem: true, cells: false, halts: true, rail: false, osm: true }, onGemeinde: selectGem, onHalt: id => { location.hash = href('haltestellen', { sel: id }); } });
  const sel = S.p.sel || '';
  map.render({ day: S.day, kreis: S.kreis, gem: sel, focus: sel ? D.haltestellen.filter(h => h.ags === sel) : null });
  profile(sel);
  compare();
}

export function destroy() { table = null; map = null; }
