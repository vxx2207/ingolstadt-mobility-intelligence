// Executive Dashboard: management overview of supply, coverage and data quality.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, pp, date, lang } from '../core/i18n.js';
import { S, href, go, setLocal } from '../core/state.js';
import { D, scopeKpis, kreisName, kreisShort, kreisTiny, gem, gemeinden, stichtag, loadQa, loadFacts, regionAvgQuote, linesOn, sundayShare } from '../core/data.js';
import { card, kpi, dtype, chart, seg, bindSeg, cellbar, callout } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { MapPanel } from '../core/map.js';
import { plot, ax, DAYC, KLASSEC, C, loadPlotly } from '../core/plot.js';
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

function heroKpis() {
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
  const sel = d => (d === S.day ? ' sel' : '');
  const stack = `<div class="mbar">${['erfuellt', 'unter_grenzwert', 'keine_abfahrt'].map(c => `<i style="width:${(cls[c] / tot) * 100}%;background:${KLASSEC[c]}" title="${esc(t(`klasse.${c}`))}: ${cls[c]}"></i>`).join('')}</div>
    <div class="mlegend">${['erfuellt', 'unter_grenzwert'].map(c => `<span><i style="background:${KLASSEC[c]}"></i>${t(`klasse.${c}`)} ${fmt(cls[c])}</span>`).join('')}</div>`;
  const cards = [];
  const kmax = Math.max(...D.kreise.map(x => x.bev_einwohner_zensus || 0));
  const ewMini = D.kreise.map(x => `<div class="mrow${S.kreis === x.kreis ? ' sel' : ''}" style="grid-template-columns:minmax(70px,auto) 1fr auto"><span>${esc(kreisTiny(x.kreis))}</span><span class="tr"><i style="width:${((x.bev_einwohner_zensus || 0) / kmax) * 100}%;background:${S.kreis && S.kreis !== x.kreis ? '#B9D9E1' : '#0F6275'}"></i></span><span class="num">${fmt(x.bev_einwohner_zensus)}</span></div>`).join('');
  cards.push(kpi({ ico: 'users', label: t('ex3.k.ew'), value: fmt(k.ew), ctx: S.kreis ? esc(kreisName(S.kreis)) : t('ex3.k.ewX'), info: t('ex3.k.ew.tip'), dt: dtype('mess'), foot: glob(fmt(g && g.ew)), mini: ewMini }));
  cards.push(kpi({ ico: 'pin', label: t('kpi.halts'), value: fmt(k.halts), ctx: t('ex3.k.haltsX', { n: fmt(k.under), share: pct((k.under * 100) / tot) }), info: `${t('kpi.halts.tip')} ${t('kpi.under.tip')}`, dt: dtype('soll'), foot: glob(fmt(g && g.halts)), mini: stack }));
  cards.push(kpi({ ico: 'route', label: t('kpi.lines', { day: t(`day.${S.day}`) }), value: fmt(lines[DAYS.indexOf(S.day)]), ctx: t('kpi.lines.ctx'), info: t('kpi.lines.tip'), dt: dtype('soll'),
    foot: glob(fmt(g && g.lines)), mini: DAYS.map((d, i) => `<div class="mrow${sel(d)}"><span>${dayShort(d)}</span><span class="tr"><i style="width:${(lines[i] / Math.max(...lines)) * 100}%;background:${DAYC[d]}"></i></span><span class="num">${fmt(lines[i])}</span></div>`).join('') }));
  if (k.quote != null) {
    const bd = k.bedient || {};
    cards.push(kpi({ ico: 'target', label: t('kpi.quote'), ref: wkRef, value: fmt(k.quote, 1), unit: '%', ctx: t('ex3.k.quoteX', { n: fmt(k.ohne) }),
      info: `${t('kpi.quote.tip')} ${t('kpi.ohne.tip')}`, dt: dtype('mod'), foot: glob(pct(g && g.quote)),
      note: weekend ? t('kpi.quote.weekend', { day: t(`day.${S.day}`) }) : '',
      mini: `<div class="mini-cap">${t('kpi.bedient.cap')}</div>${DAYS.map(d => `<div class="mrow${sel(d)}"><span>${dayShort(d)}</span><span class="tr"><i style="width:${bd[d] || 0}%;background:${DAYC[d]}"></i></span><span class="num">${pct(bd[d])}</span></div>`).join('')}` }));
  }
  return `<div class="kpis hero4">${cards.join('')}</div>`;
}

// Residents by level of service (ring): adequate / within reach but below threshold / no stop in reach.
function popRing() {
  const k = scopeKpis(S.kreis, S.day);
  if (k.quote == null || k.ersch == null) return '';
  const parts = [['ok', k.quote, '#0F6275'], ['mid', Math.max(0, k.ersch - k.quote), '#D9772E'], ['none', Math.max(0, 100 - k.ersch), '#CBD5E1']];
  const R = 42, C2 = 2 * Math.PI * R;
  let off = 0;
  const segs = parts.map(([, v, c]) => { const len = (v / 100) * C2; const el = `<circle r="${R}" cx="60" cy="60" fill="none" stroke="${c}" stroke-width="16" stroke-dasharray="${len.toFixed(2)} ${(C2 - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 60 60)"/>`; off += len; return el; }).join('');
  return `<div class="ring-wrap"><svg class="ring" viewBox="0 0 120 120" role="img" aria-label="${esc(t('ex3.ring.aria', { q: pct(k.quote) }))}">${segs}
      <text x="60" y="57" text-anchor="middle" class="ring-v">${fmt(k.ew)}</text><text x="60" y="73" text-anchor="middle" class="ring-l">${t('ex3.ring.ew')}</text></svg>
    <ul class="ring-leg">${parts.map(([key, v, c]) => `<li><i style="background:${c}"></i><span>${t(`ex3.ring.${key}`)}</span><b class="num">${pct(v)}</b></li>`).join('')}</ul></div>`;
}

// Walking access (2.7 export): straight line vs confirmed walk vs model upper bound, weekday, 10 min at 4.5 km/h.
async function accessPanel() {
  const el = document.getElementById('exAcc');
  if (!el) return;
  const f = await loadFacts();
  const a = f && f.access;
  if (!a || a.scope !== 'vgi') { el.closest('.card').hidden = true; return; }
  const rows = [['air', a.air_750, '#9CB3BF'], ['walk', a.walk, '#0F6275'], ['upper', a.upper, '#B9D9E1']];
  el.innerHTML = `${rows.map(([key, val, c]) => `<div class="hbar"><span class="hl">${t(`ex3.acc.${key}`)}</span><span class="ht"><i style="width:${val.toFixed(1)}%;background:${c}"></i><b class="num">${pct(val)}</b></span></div>`).join('')}
    <div class="haxis" aria-hidden="true"><span>0 %</span><span>50 %</span><span>100 %</span></div>
    <p class="note">${t('ex3.acc.note', { d: date(a.osm) })}</p>`;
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
  loadPlotly().catch(() => { /* map and charts show their own error state */ });   // this view needs the map: start early
  const sel = S.p.sel || '';
  const ins = insights();
  const rec = recommendations();
  const mods = allModules().filter(m => m.id !== 'uebersicht' && m.status === 'live' && m.group !== 'project');
  const nPlanned = allModules().filter(m => m.status === 'planned').length;
  const svcMode = S.p.svc === 'abs' ? 'abs' : 'per1000';
  root.innerHTML = `
    <section class="exh" aria-labelledby="exh-h">
      <div class="exh-art" aria-hidden="true"></div>
      <div class="exh-in">
        <h1 id="exh-h" class="exh-eyebrow">${t('ex.title')}<span aria-hidden="true"> · ${t('ex3.eyebrowTail')}</span></h1>
        <p class="exh-title">${t('ex3.h1a')}<em>${t('ex3.h1b')}</em>${t('ex3.h1c')}</p>
        <p class="exh-sub">${t('ex3.sub')}</p>
        <div class="exh-ctas"><button type="button" class="btn terra lg" data-demo>${icon('play', 'sm')}${t('ex3.demo')}</button>
          <a class="btn glass lg" href="${href('abdeckung')}">${t('ex3.explore')}${icon('arrowRight', 'sm')}</a></div>
      </div>
      <p class="exh-credit"><span class="exh-credit-l">${t('ex3.photo')} </span>${t('ex3.photoShort')} <a href="https://commons.wikimedia.org/wiki/File:Donau_in_Ingolstadt_von_der_Konrad-Adenauer-Br%C3%BCcke_004.jpg" target="_blank" rel="noopener">DALIBRI</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="license noopener">CC BY-SA 4.0</a>, Wikimedia Commons</p>
      <div class="exh-meta">${scopeChip()}<a class="exh-link" href="${href('methodik')}">${icon('book', 'sm')}${t('ex.method')}</a></div>
    </section>
    ${heroKpis()}
    <div class="ex3-main">
      <div class="ex3-map">${card({ title: t('ex3.map.t'), sub: t('ex.map.s'), info: t('ex.map.tip'), fs: true, bodyCls: 'flush', badges: dtype('mod'), cls: 'fill',
        body: `<div class="ex3-mapgrid"><div id="exMap" class="fill-host"></div><aside class="ex3-side" aria-label="${esc(t('ex3.side.aria'))}">
            <h3>${t('ex3.ring.t')}</h3><p class="note">${t('ex3.ring.s')}</p>${popRing()}
          </aside></div><div class="map-ov detail" id="exSel" hidden style="left:10px;top:10px;width:270px;padding:12px 14px"></div>`,
        foot: `<span>${t('ex.map.f')}</span><a href="${href('abdeckung')}">${t('ex.map.more')} →</a>` })}</div>
      <div class="ex3-right">
        ${card({ title: `${icon('bars', 'sm')}${t('ex3.ins.t')}`, sub: t('ex.ins.s'), bodyCls: 'flush',
          body: `<div class="ins ins3">${ins.slice(0, 3).map(i => `<div class="ins-item"><div class="ico">${icon(i.ico, 'sm')}</div><div><h4>${i.title}</h4><p>${i.text}</p><div class="meta">${i.dt.map(dtype).join('')}</div></div></div>`).join('')}
            <details class="ins-more"><summary>${t('ex3.ins.more', { n: ins.length - 3 })}</summary>${ins.slice(3).map(i => `<div class="ins-item"><div class="ico">${icon(i.ico, 'sm')}</div><div><h4>${i.title}</h4><p>${i.text}</p><div class="meta">${i.dt.map(dtype).join('')}</div></div></div>`).join('')}</details></div>` })}
        ${card({ title: t('ex3.acc.t'), sub: t('ex3.acc.s'), info: t('ex3.acc.tip'), badges: dtype('mod'), body: `<div id="exAcc">${'<div class="skel skel-line"></div>'.repeat(3)}</div>`,
          foot: `<span>${t('ex3.acc.f')}</span><a href="${href('erreichbarkeit')}">${t('nav.erreichbarkeit')} →</a>` })}
      </div>
    </div>
    <div class="grid">
      <div class="c5 x-c5">${card({ title: t('ex.svc.t'), sub: t('ex.svc.s', { w: date(stichtag('werktag')), sa: date(stichtag('samstag')), so: date(stichtag('sonntag')) }), info: t('ex.svc.tip'), fs: true, badges: dtype('soll'),
          body: `<div class="svc-top"><span class="note">${t('ex3.svc.dep', { w: fmt(scopeKpis(S.kreis, S.day).depW), sa: fmt(scopeKpis(S.kreis, S.day).depSa), so: fmt(scopeKpis(S.kreis, S.day).depSo) })}</span>${seg('svc', [['per1000', t('ex.svc.per')], ['abs', t('ex.svc.abs')]], svcMode, t('ex.svc.t'))}</div>${chart('exService', 'h260')}<div class="sec-title" style="margin-top:8px">${t('ex.svc.sunShare')}</div><div id="exSun"></div>` })}</div>
      <div class="c7 x-c7">${card({ title: t('ex.rank.t'), sub: t('ex.rank.s', { avg: pct(regionAvgQuote()) }), info: t('ex.rank.tip'), bodyCls: 'flush', badges: dtype('mod'),
        body: '<div id="exRank"></div>', foot: `<span>${t('ex.rank.f')}</span><a href="${href('gemeinden')}">${t('ex.rank.more', { n: gemeinden().length })} →</a>` })}</div>
      <div class="c5 x-c5">${card({ title: t('ex.dq.t'), info: t('ex.dq.tip'), body: `<div id="exDq" style="font-size:12.5px">${'<div class="skel skel-line"></div>'.repeat(4)}</div>`,
          foot: `<span>${t('ex.dq.f')}</span><a href="${href('datenqualitaet')}">${t('nav.datenqualitaet')} →</a>` })}</div>
      <div class="c7 x-c7">${card({ title: t('ex.mods.t'), sub: t('ex.mods.s'),
        body: `<div class="mods">${mods.map(m => `<a class="mod" href="${href(m.id)}"><span class="ico">${icon(m.icon)}</span><span><b>${t(`nav.${m.id}`)}</b><span>${t(`mod.${m.id}`)}</span></span></a>`).join('')}
          <a class="mod planned" href="${href('roadmap')}"><span class="ico">${icon('flag')}</span><span><b>${t('nav.roadmap')}</b><span>${t('ex.mods.road', { n: nPlanned })}</span></span></a></div>` })}</div>
      <div class="c12">${card({ title: t('ex.rec.t'), sub: t('ex.rec.s'), info: t('ex.rec.tip'), bodyCls: 'flush',
        body: `<div class="rec">${rec.map((r, i) => `<div class="rec-item"><h4><span class="rec-num">${i + 1}</span>${r.title}</h4>
          <div><div class="lab">${t('ex.rec.fact')}</div><p>${r.fact}</p></div><div><div class="lab">${t('ex.rec.rec')}</div><p>${r.rec}</p></div>
          <div class="need">${icon('database', 'sm')}<span><b>${t('ex.rec.need')}:</b> ${r.need} · <a href="${href(r.link)}">${t(`nav.${r.link}`)} →</a></span></div></div>`).join('')}</div>
          <div style="padding:12px 16px">${callout(t('ex.rec.note'), 'neutral', 'info')}</div>` })}</div>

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
  accessPanel();
  root.querySelector('[data-demo]').addEventListener('click', () => import('../core/demo.js').then(m => m.startDemo()));
}

export function destroy() { map = null; table = null; }
