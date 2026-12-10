// Executive Dashboard: management overview of supply, coverage and data quality.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, pp, date } from '../core/i18n.js';
import { S, href, go, setLocal } from '../core/state.js';
import { D, scopeKpis, kreisName, kreisShort, kreisTiny, gem, gemeinden, stichtag, loadQa, regionAvgQuote, linesOn, sundayShare } from '../core/data.js';
import { card, kpi, pageHeader, dtype, chart, seg, bindSeg, cellbar, callout } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { MapPanel } from '../core/map.js';
import { plot, ax, DAYC, KLASSEC, C } from '../core/plot.js';
import { insights, recommendations, abgleichSummary, feedGap } from './shared.js';
import { allModules } from '../main.js';

let map = null;
let table = null;

function scopeChip() {
  return S.kreis
    ? `<span class="scope filtered">${icon('filter', 'sm')}${t('scope.filtered')}: <b>${esc(kreisName(S.kreis))}</b></span>`
    : `<span class="scope">${icon('globe', 'sm')}${t('scope.region')}: <b>${t('scope.regionName')}</b></span>`;
}

function miniRows(rows, max) {
  return rows.map(([lab, v, col, txt]) => `<div class="mrow"><span>${lab}</span><span class="tr"><i style="width:${max ? (v / max) * 100 : 0}%;background:${col}"></i></span><span class="num">${txt}</span></div>`).join('');
}

function kpiRow() {
  const k = scopeKpis(S.kreis, S.day);
  const g = S.kreis ? scopeKpis('', S.day) : null;
  const glob = (v) => (g ? `${t('kpi.vgi')}: <b>${v}</b>` : '');
  const dayShort = d => t(`dayShort.${d}`);
  const DAYS = ['werktag', 'samstag', 'sonntag'];
  const lines = DAYS.map(d => new Set(linesOn(d, S.kreis).map(l => l.route_id)).size);
  const cls = k.classes;
  const tot = k.halts || 1;
  const weekend = S.day !== 'werktag';
  const wkRef = t('kpi.refWerktag');
  const stack = `<div class="mbar">${['erfuellt', 'unter_grenzwert', 'keine_abfahrt'].map(c => `<i style="width:${(cls[c] / tot) * 100}%;background:${KLASSEC[c]}" title="${esc(t(`klasse.${c}`))}: ${cls[c]}"></i>`).join('')}</div>
    <div class="mlegend">${['erfuellt', 'unter_grenzwert'].map(c => `<span><i style="background:${KLASSEC[c]}"></i>${t(`klasse.${c}`)} ${fmt(cls[c])}</span>`).join('')}</div>`;
  const deps = [k.depW, k.depSa, k.depSo];
  const sel = d => (d === S.day ? ' sel' : '');
  const cards = [];
  if (k.quote != null) {
    const bd = k.bedient || {};
    cards.push(kpi({ ico: 'users', label: t('kpi.quote'), ref: wkRef, value: fmt(k.quote, 1), unit: '%', ctx: t('kpi.quote.ctx'),
      info: t('kpi.quote.tip'), dt: dtype('mod'), foot: glob(pct(g && g.quote)),
      note: weekend ? t('kpi.quote.weekend', { day: t(`day.${S.day}`) }) : '',
      mini: `<div class="mini-cap">${t('kpi.bedient.cap')}</div>${DAYS.map(d => `<div class="mrow${sel(d)}"><span>${dayShort(d)}</span><span class="tr"><i style="width:${bd[d] || 0}%;background:${DAYC[d]}"></i></span><span class="num">${pct(bd[d])}</span></div>`).join('')}` }));
  }
  cards.push(kpi({ ico: 'pin', label: t('kpi.halts'), value: fmt(k.halts), ctx: t('kpi.halts.ctx'), info: t('kpi.halts.tip'), dt: dtype('soll'), foot: glob(fmt(g && g.halts)), mini: stack }));
  cards.push(kpi({ ico: 'route', label: t('kpi.lines', { day: t(`day.${S.day}`) }), value: fmt(lines[DAYS.indexOf(S.day)]), ctx: t('kpi.lines.ctx'), info: t('kpi.lines.tip'), dt: dtype('soll'),
    foot: glob(fmt(g && g.lines)), mini: DAYS.map((d, i) => `<div class="mrow${sel(d)}"><span>${dayShort(d)}</span><span class="tr"><i style="width:${(lines[i] / Math.max(...lines)) * 100}%;background:${DAYC[d]}"></i></span><span class="num">${fmt(lines[i])}</span></div>`).join('') }));
  cards.push(kpi({ ico: 'bus', label: t('kpi.dep', { day: t(`day.${S.day}`) }), value: fmt(k.dep), ctx: t('kpi.dep.ctx', { date: date(stichtag(S.day)) }), info: t('kpi.dep.tip'), dt: dtype('soll'),
    foot: glob(fmt(g && g.dep)), mini: DAYS.map((d, i) => `<div class="mrow${sel(d)}"><span>${dayShort(d)}</span><span class="tr"><i style="width:${(deps[i] / Math.max(...deps)) * 100}%;background:${DAYC[d]}"></i></span><span class="num">${fmt(deps[i])}</span></div>`).join('') }));
  if (k.ohne != null) {
    cards.push(kpi({ ico: 'userX', tone: 'crit', label: t('kpi.ohne'), ref: wkRef, value: fmt(k.ohne), ctx: t('kpi.ohne.ctx', { share: pct(100 - k.quote) }), info: t('kpi.ohne.tip'),
      dt: dtype('mod'), foot: glob(fmt(g && g.ohne)), mini: `<div class="mlegend"><span>${t('kpi.ohne.mild')}: <b class="num">${fmt(k.ohneMild)}</b></span></div>` }));
  }
  cards.push(kpi({ ico: 'alert', tone: 'warn', label: t('kpi.under'), ref: wkRef, value: fmt(k.under), ctx: t('kpi.under.ctx', { share: pct((k.under * 100) / tot) }), info: t('kpi.under.tip'), dt: dtype('abg'),
    foot: glob(fmt(g && g.under)), mini: `<div class="mlegend"><span>${t('klasse.unter_grenzwert')}: <b class="num">${fmt(cls.unter_grenzwert)}</b></span><span>${t('klasse.keine_abfahrt')}: <b class="num">${fmt(cls.keine_abfahrt)}</b></span></div>` }));
  return `<div class="kpis compact">${cards.join('')}</div>`;
}

function serviceChart(mode) {
  const ks = [...D.kreise];
  const days = ['werktag', 'samstag', 'sonntag'];
  const per = mode === 'per1000';
  plot(document.getElementById('exService'), days.map(d => ({
    type: 'bar', name: t(`day.${d}`), x: ks.map(k => t(`kreisChart.${k.kreis}`)),
    y: ks.map(k => (per ? (k[`dep_${d}`] * 1000) / k.einwohner : k[`dep_${d}`])),
    marker: { color: DAYC[d], opacity: ks.map(k => (!S.kreis || S.kreis === k.kreis ? 1 : 0.3)) },
    hovertemplate: `<b>%{x}</b><br>${t(`day.${d}`)}: %{y:,.${per ? 1 : 0}f} ${per ? t('unit.per1000') : t('unit.dep')}<extra></extra>`,
  })), { barmode: 'group', margin: { l: 52, r: 8, t: 28, b: 36 }, yaxis: ax({ title: per ? t('ex.svc.yPer') : t('ex.svc.yAbs'), tickformat: ',d' }), xaxis: ax({ tickfont: { size: 11 }, tickangle: 0 }) });
}

function rankRows() {
  const avg = regionAvgQuote();
  return gemeinden(S.kreis).map(g => ({ ...g, delta: avg != null ? g.anteil_ausreichend_pct_nvp - avg : null }));
}

function gemDetail(ags) {
  const el = document.getElementById('exSel');
  const g = gem(ags);
  if (!g) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div><div class="k">${esc(kreisShort(g.kreis))}</div><h3>${esc(g.gemeinde)}</h3></div>
    <button type="button" class="btn icon sm ghost" data-close-sel aria-label="${esc(t('ui.close'))}">${icon('x', 'sm')}</button></div>
    <dl class="kv" style="margin-top:8px;font-size:12.5px">
      <dt>${t('col.ew')}</dt><dd>${fmt(g.einwohner_zensus)}</dd>
      <dt>${t('col.quote')}</dt><dd><b>${pct(g.anteil_ausreichend_pct_nvp)}</b> <span class="delta ${g.anteil_ausreichend_pct_nvp - regionAvgQuote() < 0 ? 'neg' : 'pos'}">${pp(g.anteil_ausreichend_pct_nvp - regionAvgQuote())}</span></dd>
      <dt>${t('col.ohne')}</dt><dd>${fmt(g.ohne_ausreichende_haltestelle_nvp)}</dd>
      <dt>${t('col.halts')}</dt><dd>${fmt(g.haltestellen)} (${fmt(g.haltestellen_unter_grenzwert)} ${t('ex.sel.under')})</dd>
      <dt>${t('col.depDays')}</dt><dd>${fmt(g.abfahrten_werktag)} · ${fmt(g.abfahrten_samstag)} · ${fmt(g.abfahrten_sonntag)}</dd>
    </dl>
    <a class="btn sm" style="margin-top:10px;width:100%" href="${href('gemeinden', { sel: g.ags })}">${t('ex.sel.open')}${icon('arrowRight', 'sm')}</a>`;
  el.querySelector('[data-close-sel]').addEventListener('click', () => selectGem(''));
}

function selectGem(ags) {
  setLocal({ sel: ags });
  gemDetail(ags);
  if (table) table.setSelected(ags || null, true);
  if (map) map.render({ day: S.day, kreis: S.kreis, gem: ags, forceStops: false }, { keepView: true });
}

async function qualityCard() {
  const ab = abgleichSummary();
  const fg = feedGap();
  const st = D.meta.stichtage || [];
  const qa = await loadQa();
  const row = (dot, label, val, extra = '') => `<div style="display:grid;grid-template-columns:14px 1fr auto;gap:8px;align-items:baseline;padding:7px 0;border-bottom:1px solid #EEF2F6"><span class="dot ${dot}"></span><span>${label}${extra ? `<div class="note">${extra}</div>` : ''}</span><span class="num" style="text-align:right;font-weight:500">${val}</span></div>`;
  const el = document.getElementById('exDq');
  if (!el) return;
  el.innerHTML = [
    row('ok', `${t('ex.dq.feed')} ${dtype('soll')}`, date(D.meta.feed_gueltigkeit[0]) + ' – ' + date(D.meta.feed_gueltigkeit[1]), t('ex.dq.feedX')),
    row('ok', t('ex.dq.days'), st.map(s => date(s.service_date).slice(0, 5)).join(' · '), t('ex.dq.daysX')),
    D.einwohner ? row('ok', `${t('ex.dq.pop')} ${dtype('mess')}`, date(D.einwohner.stichtag), t('ex.dq.popX')) : '',
    row(ab.equal === ab.n ? 'ok' : 'warn', t('ex.dq.check'), `${ab.equal} / ${ab.n}`, t('ex.dq.checkX', { max: ab.maxAbs })),
    fg && fg.gapStart ? row('warn', t('ex.dq.gap'), t('ex.dq.gapV', { date: date(fg.gapStart) }), t('ex.dq.gapX', { before: fg.before, after: fg.after })) : '',
    qa ? row(qa.failed ? 'crit' : 'ok', t('ex.dq.tests'), `${fmt(qa.passed)} / ${fmt(qa.total)}`, t('ex.dq.testsX', { date: date(qa.generated), skipped: qa.skipped })) : '',
  ].join('');
}

export async function render(root) {
  const sel = S.p.sel || '';
  const ins = insights();
  const rec = recommendations();
  const mods = allModules().filter(m => m.id !== 'uebersicht' && m.status === 'live' && m.group !== 'project');
  const nPlanned = allModules().filter(m => m.status === 'planned').length;
  const svcMode = S.p.svc === 'abs' ? 'abs' : 'per1000';
  root.innerHTML = `
    ${pageHeader({ title: t('ex.title'), sub: t('ex.sub'), right: `${scopeChip()}<a class="btn sm" href="${href('methodik')}">${icon('book', 'sm')}${t('ex.method')}</a>` })}
    ${kpiRow()}
    <div class="ex-row">
      <div class="ex-map">${card({ title: t('ex.map.t'), sub: t('ex.map.s'), info: t('ex.map.tip'), fs: true, bodyCls: 'flush', badges: dtype('mod'),
        cls: 'fill', body: `<div id="exMap" class="fill-host"></div><div class="map-ov detail" id="exSel" hidden style="left:10px;top:10px;width:270px;padding:12px 14px"></div>`,
        foot: `<span>${t('ex.map.f')}</span><a href="${href('abdeckung')}">${t('ex.map.more')} →</a>` })}</div>
      <div class="ex-svc">${card({ title: t('ex.svc.t'), sub: t('ex.svc.s', { w: date(stichtag('werktag')), sa: date(stichtag('samstag')), so: date(stichtag('sonntag')) }), info: t('ex.svc.tip'), fs: true,
          cls: 'fill',
          body: `<div style="display:flex;justify-content:flex-end;margin-bottom:2px">${seg('svc', [['per1000', t('ex.svc.per')], ['abs', t('ex.svc.abs')]], svcMode, t('ex.svc.t'))}</div>${chart('exService', 'h220')}<div class="sec-title" style="margin-top:8px">${t('ex.svc.sunShare')}</div><div id="exSun"></div>` })}</div>
      <div class="ex-ins">${card({ title: t('ex.ins.t'), sub: t('ex.ins.s'), bodyCls: 'flush', cls: 'fill',
        body: `<div class="ins compact">${ins.map(i => `<div class="ins-item"><div class="ico">${icon(i.ico, 'sm')}</div><div><h4>${i.title}</h4><p>${i.text}</p><div class="meta">${i.dt.map(dtype).join('')}</div></div></div>`).join('')}</div>` })}</div>
    </div>
    <div class="grid">
      <div class="c7 x-c7">${card({ title: t('ex.rank.t'), sub: t('ex.rank.s', { avg: pct(regionAvgQuote()) }), info: t('ex.rank.tip'), bodyCls: 'flush', badges: dtype('mod'),
        body: '<div id="exRank"></div>', foot: `<span>${t('ex.rank.f')}</span><a href="${href('gemeinden')}">${t('ex.rank.more', { n: gemeinden().length })} →</a>` })}</div>
      <div class="c5 x-c5">${card({ title: t('ex.dq.t'), info: t('ex.dq.tip'), body: `<div id="exDq" style="font-size:12.5px">${'<div class="skel skel-line"></div>'.repeat(4)}</div>`,
          foot: `<span>${t('ex.dq.f')}</span><a href="${href('datenqualitaet')}">${t('nav.datenqualitaet')} →</a>` })}</div>
      <div class="c12">${card({ title: t('ex.rec.t'), sub: t('ex.rec.s'), info: t('ex.rec.tip'), bodyCls: 'flush',
        body: `<div class="rec">${rec.map((r, i) => `<div class="rec-item"><h4><span class="rec-num">${i + 1}</span>${r.title}</h4>
          <div><div class="lab">${t('ex.rec.fact')}</div><p>${r.fact}</p></div><div><div class="lab">${t('ex.rec.rec')}</div><p>${r.rec}</p></div>
          <div class="need">${icon('database', 'sm')}<span><b>${t('ex.rec.need')}:</b> ${r.need} · <a href="${href(r.link)}">${t(`nav.${r.link}`)} →</a></span></div></div>`).join('')}</div>
          <div style="padding:12px 16px">${callout(t('ex.rec.note'), 'neutral', 'info')}</div>` })}</div>
      <div class="c12">${card({ title: t('ex.mods.t'), sub: t('ex.mods.s'),
        body: `<div class="mods">${mods.map(m => `<a class="mod" href="${href(m.id)}"><span class="ico">${icon(m.icon)}</span><span><b>${t(`nav.${m.id}`)}</b><span>${t(`mod.${m.id}`)}</span></span></a>`).join('')}
          <a class="mod planned" href="${href('roadmap')}"><span class="ico">${icon('flag')}</span><span><b>${t('nav.roadmap')}</b><span>${t('ex.mods.road', { n: nPlanned })}</span></span></a></div>` })}</div>
    </div>`;

  // Sunday share per district (text table)
  const ss = sundayShare();
  document.getElementById('exSun').innerHTML = D.kreise.map(k => `<div class="mrow" style="grid-template-columns:minmax(90px,auto) 1fr 40px;${S.kreis && S.kreis !== k.kreis ? 'opacity:.45' : ''}"><span>${esc(kreisTiny(k.kreis))}</span><span class="tr"><i style="width:${ss[k.kreis]}%;background:${DAYC.sonntag}"></i></span><span class="num">${pct(ss[k.kreis], 0)}</span></div>`).join('');
  serviceChart(svcMode);
  bindSeg(root, 'svc', v => { setLocal({ svc: v === 'abs' ? 'abs' : '' }); serviceChart(v); });

  // ranking table (cross-filters the map)
  table = new DataTable(document.getElementById('exRank'), [
    { key: 'gemeinde', label: t('col.gem'), cls: 'strong' },
    { key: 'kreis', label: t('col.kreis'), render: r => esc(kreisTiny(r.kreis)), value: r => kreisTiny(r.kreis), cls: 'muted nw' },
    { key: 'einwohner_zensus', label: t('col.ew'), num: true, render: r => fmt(r.einwohner_zensus) },
    { key: 'anteil_ausreichend_pct_nvp', label: t('col.quote'), num: true, render: r => cellbar(r.anteil_ausreichend_pct_nvp, 100, pct(r.anteil_ausreichend_pct_nvp), r.anteil_ausreichend_pct_nvp < 80 ? C.warn : C.blue) },
    { key: 'ohne_ausreichende_haltestelle_nvp', label: t('col.ohne'), num: true, render: r => fmt(r.ohne_ausreichende_haltestelle_nvp) },
    { key: 'delta', label: t('col.delta'), num: true, render: r => (r.delta == null ? '–' : `<span class="delta ${r.delta < -0.05 ? 'neg' : r.delta > 0.05 ? 'pos' : 'zero'}">${pp(r.delta)}</span>`) },
  ], { rows: rankRows(), rowKey: 'ags', onRow: k => selectGem(k === S.p.sel ? '' : k), selected: sel, sort: { key: 'anteil_ausreichend_pct_nvp', dir: 1 },
    height: 'h360', pageSize: 100, placeholder: t('ex.rank.search'), csv: 'ingobility_gemeinden_ranking.csv', searchKeys: ['gemeinde', r => kreisShort(r.kreis)] });

  // map
  map = new MapPanel(document.getElementById('exMap'), { height: '', layersOpen: false, layers: { gem: true, cells: false, halts: true, rail: true, osm: true },
    onGemeinde: ags => selectGem(ags), onHalt: id => go('haltestellen', { sel: id }) });
  map.render({ day: S.day, kreis: S.kreis, gem: sel });
  if (sel) gemDetail(sel);
  qualityCard();
}

export function destroy() { map = null; table = null; }
