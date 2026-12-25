// Overview 4.0: at the top only the answer sentence, three key figures, the map and four signposts to the questions
// people ask (where is service missing, how is Sunday, which line runs where, what if). Everything else stays on the
// page, unchanged in content, in one collapsed section "Mehr Details": insights, the stop deficit, the ranking,
// supply per day type, data basis, population ring, walking access, modules and recommendations. The ranking and
// the chart in it are built when the section opens first (?mehr=1 opens it).
// All values come from the loaded packages and the shared helpers; nothing is computed anew here.
import { esc, whenVisible } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, pp, date } from '../core/i18n.js';
import { S, href, go, setLocal, navId, isCurrent } from '../core/state.js';
import { D, scopeKpis, kreisName, kreisShort, kreisTiny, gem, gemeinden, stichtag, loadQa, loadFacts, regionAvgQuote, sundayShare } from '../core/data.js';
import { card, kpi, dtype, chart, seg, bindSeg, cellbar, callout } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { MapPanel } from '../core/map.js';
import { plot, ax, DAYC, KLASSEC, C } from '../core/plot.js';
import { insights, recommendations, abgleichSummary, feedGap } from './shared.js';
import { coverageAnswer, twoRatesNote } from './common.js';
import { allModules } from '../main.js';

let map = null, stopMap = null;
let table = null;
const DAYS = ['werktag', 'samstag', 'sonntag'];

// Compact stacked bar with a one-line legend (all listed segments add up to the shown total).
function stackBar(parts, total) {
  const seg = parts.filter(([, v]) => v > 0);
  return `<div class="kbar" role="img" aria-label="${esc(seg.map(([l, v]) => `${l}: ${fmt(v)}`).join(', '))}">${seg.map(([l, v, c]) => `<i style="width:${(v / total) * 100}%;background:${c}" title="${esc(l)}: ${fmt(v)}"></i>`).join('')}</div>
    <div class="kleg">${seg.map(([l, v, c]) => `<span class="mrow"><i style="background:${c}"></i>${esc(l)} <b class="num">${fmt(v)}</b></span>`).join('')}</div>`;
}
// Three day types side by side: value and a thin bar (selected day highlighted).
function dayCells(vals, fmtv, max) {
  return `<div class="kdays">${DAYS.map((d, i) => `<div class="mrow${d === S.day ? ' sel' : ''}"><span>${t(`dayShort.${d}`)}</span><b class="num">${fmtv(vals[i])}</b><i><em style="width:${max ? (vals[i] / max) * 100 : 0}%;background:${DAYC[d]}"></em></i></div>`).join('')}</div>`;
}
const goLink = (view, key) => `<a class="kpi-link" href="${href(view)}">${t(key)} →</a>`;

// Block 1: four key figures. Coverage rate and deficit stay weekday values (Mo–Fr) on every day type;
// catchment and departures follow the selected day.
function keyFigures(which = ['quote', 'def', 'ersch', 'dep'], wrap = 'kpis hero4 ex4') {
  const k = scopeKpis(S.kreis, S.day);
  const g = S.kreis ? scopeKpis('', S.day) : null;
  const glob = v => (g ? `${t('kpi.vgi')}: <b>${v}</b>` : '');
  const weekend = S.day !== 'werktag';
  const cls = k.classes;
  const tot = k.halts || 1;
  const deficit = tot - (cls.erfuellt || 0);   // below threshold + no weekday departure (+ on-demand only)
  const bd = k.bedient || {};
  const dep = [k.depW, k.depSa, k.depSo];
  const cards = [], want = id => which.includes(id);
  if (k.quote != null && want('quote')) {
    cards.push(kpi({ ico: 'target', label: t('ex4.k.quote'), ref: t('kpi.refWerktag'), value: fmt(k.quote, 1), unit: '%',
      ctx: t('ex4.k.quoteX', { n: fmt(k.ohne) }), info: `${t('kpi.quote.tip')} ${t('kpi.ohne.tip')}`, dt: dtype('mod'), foot: glob(pct(g && g.quote)),
      note: weekend ? t('ex4.k.quoteWeekend', { day: t(`day.${S.day}`) }) : '',
      mini: `<div class="kpi-bar" role="img" aria-label="${esc(`${t('ex4.k.quote')}: ${pct(k.quote)}`)}"><i style="width:${Math.max(0, Math.min(100, k.quote)).toFixed(1)}%"></i></div>${goLink('luecken', 'ex4.go.gaps')}` }));
  }
  if (want('def')) cards.push(kpi({ ico: 'pin', label: t('ex4.k.def'), ref: t('kpi.refWerktag'), value: fmt(deficit), ctx: t('ex4.k.defX', { n: fmt(k.halts), share: `<span class="nw">${pct((deficit * 100) / tot)}</span>` }),
    info: `${t('kpi.halts.tip')} ${t('kpi.under.tip')}`, dt: dtype('abg'), foot: glob(fmt(g && (g.halts - (g.classes.erfuellt || 0)))),
    mini: `${stackBar(['unter_grenzwert', 'keine_abfahrt', 'nur_bedarf'].map(c => [t(`ex3.k.halts.leg.${c}`), cls[c] || 0, KLASSEC[c]]), deficit || 1)}${goLink('haltestellen', 'ex4.go.halts')}` }));
  if (bd[S.day] != null && want('ersch')) {
    cards.push(kpi({ ico: 'users', label: t('ex4.k.ersch'), value: fmt(bd[S.day], 1), unit: '%', ctx: `${t('ex4.k.erschX')} · <b>${t(`day.${S.day}`)}</b>`,
      info: t('ex4.k.ersch.tip'), dt: dtype('mod'), foot: glob(pct(g && g.bedient && g.bedient[S.day])),
      mini: `${dayCells(DAYS.map(d => bd[d] || 0), v => pct(v), 100)}${goLink('angebot', 'ex4.go.days')}` }));
  }
  if (want('dep')) cards.push(kpi({ ico: 'calendar', label: t('ex4.k.dep'), value: fmt(k.dep), ctx: `<b>${t(`day.${S.day}`)}</b> · ${t('ex4.k.depX', { date: date(stichtag(S.day)) })} · ${t('ex4.k.lines')}: <b>${fmt(k.lines)}</b>`,
    info: t('ex4.k.dep.tip'), dt: dtype('soll'), foot: glob(fmt(g && g.dep)),
    mini: `${dayCells(dep, fmt, Math.max(...dep))}${goLink('angebot', 'ex4.go.supply')}` }));
  return `<div class="${wrap}">${cards.join('')}</div>`;
}

// Insight as key figure + short label; the derivation stays one click away (progressive disclosure).
const insKey = i => `<div class="ins-item key"><div class="kf"><b class="num">${i.key ?? ''}</b><span>${i.keyLbl ?? ''}</span></div>
  <h3>${i.title}</h3><details><summary>${t('ex3.ins.why')}</summary><p>${i.text}</p><div class="meta">${i.dt.map(dtype).join('')}</div></details></div>`;

// Residents by level of service (ring): adequate / within reach but below threshold / no stop in reach.
function popRing() {
  const k = scopeKpis(S.kreis, S.day);
  if (k.quote == null || k.ersch == null) return '';
  const parts = [['ok', k.quote, C.blue], ['mid', Math.max(0, k.ersch - k.quote), KLASSEC.unter_grenzwert], ['none', Math.max(0, 100 - k.ersch), C.slate]];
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
  const navAt = navId();   // outdated after a newer navigation
  const f = await loadFacts();
  if (!isCurrent(navAt)) return;
  const a = f && f.access;
  if (!a || a.scope !== 'vgi') { el.closest('.card').hidden = true; return; }
  const rows = [['air', a.air_750, C.slate], ['walk', a.walk, C.blue], ['upper', a.upper, C.sky]];
  el.innerHTML = `${rows.map(([key, val, c]) => `<div class="hbar"><span class="hl">${t(`ex3.acc.${key}`)}</span><span class="ht"><i style="width:${val.toFixed(1)}%;background:${c}"></i><b class="num">${pct(val)}</b></span></div>`).join('')}
    <div class="haxis" aria-hidden="true"><span>0 %</span><span>50 %</span><span>100 %</span></div>
    <p class="note">${t('ex3.acc.note', { d: date(a.osm) })}</p>`;
}

function serviceChart(mode) {
  const ks = [...D.kreise];
  const per = mode === 'per1000';
  plot(document.getElementById('exService'), DAYS.map(d => ({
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
  el.innerHTML = `<div class="ex4-sel-h"><div><div class="k">${esc(kreisShort(g.kreis))}</div><h3>${esc(g.gemeinde)}</h3></div>
    <button type="button" class="btn icon sm ghost" data-close-sel aria-label="${esc(t('ui.close'))}">${icon('x', 'sm')}</button></div>
    <dl class="kv">
      <dt>${t('col.ew')}</dt><dd>${fmt(g.einwohner_zensus)}</dd>
      <dt>${t('col.quote')}</dt><dd><b>${pct(g.anteil_ausreichend_pct_nvp)}</b> <span class="delta ${g.anteil_ausreichend_pct_nvp - regionAvgQuote() < 0 ? 'neg' : 'pos'}">${pp(g.anteil_ausreichend_pct_nvp - regionAvgQuote())}</span></dd>
      <dt>${t('col.ohne')}</dt><dd>${fmt(g.ohne_ausreichende_haltestelle_nvp)}</dd>
      <dt>${t('col.halts')}</dt><dd>${fmt(g.haltestellen)} (${fmt(g.haltestellen_unter_grenzwert)} ${t('ex.sel.under')})</dd>
      <dt>${t('col.depDays')}</dt><dd>${fmt(g.abfahrten_werktag)} · ${fmt(g.abfahrten_samstag)} · ${fmt(g.abfahrten_sonntag)}</dd>
    </dl>
    <a class="btn sm ex4-sel-go" href="${href('gemeinden', { sel: g.ags })}">${t('ex.sel.open')}${icon('arrowRight', 'sm')}</a>`;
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
  const navAt = navId();   // outdated after a newer navigation
  const qa = await loadQa();
  if (!isCurrent(navAt)) return;
  const row = (dot, label, val, extra = '') => `<div class="row"><span class="dot ${dot}"></span><span>${label}${extra ? `<div class="note">${extra}</div>` : ''}</span><span class="num">${val}</span></div>`;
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

// four signposts: the questions people bring, each answered by one view
// (view, options of href: the Sunday signpost opens Sunday)
const GO = [['luecken', {}, 'pin'], ['angebot', { day: 'sonntag' }, 'calendar'], ['nachtkarte', {}, 'moon'], ['szenario', {}, 'sliders']];

export async function render(root) {
  const sel = S.p.sel || '';
  const k = scopeKpis(S.kreis, S.day);
  const ins = insights();
  const rec = recommendations();
  const mods = allModules().filter(m => m.id !== 'uebersicht' && m.status === 'live' && m.group !== 'project');
  const nPlanned = allModules().filter(m => m.status === 'planned').length;
  const svcMode = S.p.svc === 'abs' ? 'abs' : 'per1000';
  const area = S.kreis ? esc(kreisName(S.kreis)) : t('scope.regionName');
  const open = S.p.mehr === '1';
  root.innerHTML = `
    <header class="ph ex4-head"><div><h1>${t('nav.uebersicht')}</h1>
        <p>${area} · ${t(`day.${S.day}`)}, ${date(stichtag(S.day))} · ${t('ex4.gem', { n: fmt(gemeinden(S.kreis).length) })} · ${t('ex4.ew', { n: fmt(k.ew) })}</p></div>
      <div class="ph-right"><button type="button" class="btn ghost" data-demo>${icon('play', 'sm')}${t('ex3.demo')}</button>
        <a class="btn" href="${href('berichte')}">${icon('file', 'sm')}${t('ex4.report')}</a></div></header>
    ${coverageAnswer()}
    ${keyFigures(['quote', 'ersch', 'dep'], 'kpis hero4 ex4 ex5-k')}
    <div class="ex5-main">
      ${card({ title: t('ex4.map.t'), sub: t('ex.map.s'), info: t('ex.map.tip'), fs: true, bodyCls: 'flush', badges: dtype('mod'), cls: 'fill ex4-mapcard',
        body: `<div id="exMap" class="fill-host"></div><div class="map-ov detail ex4-sel" id="exSel" hidden></div>`,
        foot: `<span>${t('ex.map.f')}</span><a href="${href('abdeckung')}">${t('ex.map.more')} →</a>` })}
      <nav class="ex5-go" aria-label="${esc(t('ex5.go.aria'))}">${GO.map(([v, o, ic]) => `<a class="ex5-go-i" href="${href(v, {}, o)}"><span class="ico">${icon(ic)}</span><span><b>${t(`ex5.go.${v}.t`)}</b><span>${t(`ex5.go.${v}.s`)}</span></span>${icon('arrowRight', 'sm')}</a>`).join('')}</nav>
    </div>
    <section class="card print-only ex4-print" id="exPrintHint"><div class="card-b"><h2>${t('ex4.print.t')}</h2><p>${t('ex4.print.x')}</p></div></section>
    <details class="ex4-more" id="exMore"${open ? ' open' : ''}>
      <summary>${icon('chevRight', 'sm')}<span>${t('ex4.more.t')}</span><span class="sub">${t('ex4.more.s')}</span></summary>
      <div class="ex4-more-b">
        <div class="c12">${twoRatesNote()}</div>
        <div class="c12">${card({ title: t('ex3.ins.t'), sub: t('ex.ins.s'), bodyCls: 'flush', body: `<div class="ins ex4-ins">${ins.map(insKey).join('')}</div>` })}</div>
        <div class="c4">${keyFigures(['def'], 'kpis ex4 ex5-def')}</div>
        <div class="c8">${card({ title: t('ex4.rank.t'), sub: t('ex4.rank.s', { avg: pct(regionAvgQuote()) }), info: t('ex.rank.tip'), bodyCls: 'flush', badges: dtype('mod'),
          body: '<div id="exRank"></div>', foot: `<span>${t('ex.rank.f')}</span><a href="${href('gemeinden')}">${t('ex.rank.more', { n: gemeinden().length })} →</a>` })}</div>
        <div class="c7">${card({ title: t('ex.svc.t'), sub: t('ex.svc.s', { w: date(stichtag('werktag')), sa: date(stichtag('samstag')), so: date(stichtag('sonntag')) }), info: t('ex.svc.tip'), fs: true, badges: dtype('soll'),
          body: `<div class="svc-top"><span class="note">${t('ex3.svc.dep', { w: fmt(k.depW), sa: fmt(k.depSa), so: fmt(k.depSo) })}</span>${seg('svc', [['per1000', t('ex.svc.per')], ['abs', t('ex.svc.abs')]], svcMode, t('ex.svc.t'))}</div>${chart('exService', 'h260')}<div class="sec-title" style="margin-top:8px">${t('ex.svc.sunShare')}</div><div id="exSun"></div>` })}</div>
        <div class="c5">${card({ title: t('ex.dq.t'), sub: t('ex4.dq.s'), info: t('ex.dq.tip'), body: `<div id="exDq" class="ex4-dq ex4-dq-1">${'<div class="skel skel-line"></div>'.repeat(4)}</div>`,
          foot: `<span>${t('ex.dq.f')}</span><a href="${href('datenqualitaet')}">${t('nav.datenqualitaet')} →</a>` })}</div>
        <div class="c4">${card({ title: t('ex4.ring.t'), sub: t('ex3.ring.s'), badges: dtype('mod'), body: popRing() })}</div>
        <div class="c4">${card({ title: t('ex3.acc.t'), sub: t('ex3.acc.s'), info: t('ex3.acc.tip'), badges: dtype('mod'), body: `<div id="exAcc">${'<div class="skel skel-line"></div>'.repeat(3)}</div>`,
          foot: `<span>${t('ex3.acc.f')}</span><a href="${href('erreichbarkeit')}">${t('nav.erreichbarkeit')} →</a>` })}</div>
        <div class="c4">${card({ title: t('ex.mods.t'), sub: t('ex.mods.s'),
          body: `<div class="mods ex4-mods">${mods.map(m => `<a class="mod" href="${href(m.id)}"><span class="ico">${icon(m.icon)}</span><span><b>${t(`nav.${m.id}`)}</b><span>${t(`mod.${m.id}`)}</span></span></a>`).join('')}
            <a class="mod planned" href="${href('roadmap')}"><span class="ico">${icon('flag')}</span><span><b>${t('nav.roadmap')}</b><span>${t('ex.mods.road', { n: nPlanned })}</span></span></a></div>` })}</div>
        <div class="c12">${card({ title: t('ex.rec.t'), sub: t('ex.rec.s'), info: t('ex.rec.tip'), bodyCls: 'flush',
          body: `<div class="rec">${rec.map((r, i) => `<div class="rec-item"><h3><span class="rec-num">${i + 1}</span>${r.title}</h3>
            <div><div class="lab">${t('ex.rec.fact')}</div><p>${r.fact}</p></div><div><div class="lab">${t('ex.rec.rec')}</div><p>${r.rec}</p></div>
            <div class="need">${icon('database', 'sm')}<span><b>${t('ex.rec.need')}:</b> ${r.need} · <a href="${href(r.link)}">${t(`nav.${r.link}`)} →</a></span></div></div>`).join('')}</div>
            <div style="padding:12px 16px">${callout(t('ex.rec.note'), 'neutral', 'info')}</div>` })}</div>
      </div>
    </details>`;

  // Sunday share per district (text table)
  const ss = sundayShare();
  document.getElementById('exSun').innerHTML = D.kreise.map(x => `<div class="mrow" style="grid-template-columns:minmax(90px,auto) 1fr 40px;${S.kreis && S.kreis !== x.kreis ? 'opacity:.45' : ''}"><span>${esc(kreisTiny(x.kreis))}</span><span class="tr"><i style="width:${ss[x.kreis]}%;background:${DAYC.sonntag}"></i></span><span class="num">${pct(ss[x.kreis], 0)}</span></div>`).join('');
  bindSeg(root, 'svc', v => { setLocal({ svc: v === 'abs' ? 'abs' : '' }); serviceChart(v); });

  // "Mehr Details": ranking and chart are built when the section is opened (a closed section has no size)
  const more = root.querySelector('#exMore');
  let built = false;
  const build = () => {
    if (built || !more.open) return;
    built = true;
    serviceChart(svcMode);
    // focus panel: municipalities sorted by coverage, cross-filtering the map
    table = new DataTable(document.getElementById('exRank'), [
      { key: 'gemeinde', label: t('col.gem'), cls: 'strong' },
      { key: 'kreis', label: t('col.kreis'), render: r => esc(kreisTiny(r.kreis)), value: r => kreisTiny(r.kreis), cls: 'muted nw' },
      { key: 'einwohner_zensus', label: t('col.ew'), num: true, render: r => fmt(r.einwohner_zensus) },
      { key: 'anteil_ausreichend_pct_nvp', label: t('col.quote'), num: true, render: r => cellbar(r.anteil_ausreichend_pct_nvp, 100, pct(r.anteil_ausreichend_pct_nvp), r.anteil_ausreichend_pct_nvp < 80 ? C.warn : C.blue) },
      { key: 'ohne_ausreichende_haltestelle_nvp', label: t('col.ohne'), num: true, render: r => fmt(r.ohne_ausreichende_haltestelle_nvp) },
      { key: 'delta', label: t('col.delta'), num: true, render: r => (r.delta == null ? '–' : `<span class="delta ${r.delta < -0.05 ? 'neg' : r.delta > 0.05 ? 'pos' : 'zero'}">${pp(r.delta)}</span>`) },
    ], { rows: rankRows(), rowKey: 'ags', onRow: key => selectGem(key === S.p.sel ? '' : key), selected: S.p.sel || '', sort: { key: 'anteil_ausreichend_pct_nvp', dir: 1 },
      height: 'h360', pageSize: 100, placeholder: t('ex.rank.search'), csv: 'ingobility_gemeinden_ranking.csv', searchKeys: ['gemeinde', r => kreisShort(r.kreis)] });
  };
  more.addEventListener('toggle', () => { setLocal({ mehr: more.open ? '1' : '' }); build(); });
  build();

  // map
  map = new MapPanel(document.getElementById('exMap'), { height: '', layersOpen: false, layers: { gem: true, cells: false, halts: true, rail: true, osm: true },
    onGemeinde: ags => selectGem(ags), onHalt: id => go('haltestellen', { sel: id }) });
  // text and key figures first: the map library (4 MB) loads once the map is near the visible area, on phones only while scrolling there
  const own = map;
  stopMap = whenVisible(document.getElementById('exMap'), () => { if (map === own && !own.state) own.render({ day: S.day, kreis: S.kreis, gem: S.p.sel || '' }); });
  if (sel) gemDetail(sel);
  qualityCard();
  accessPanel();
}

export function destroy() { if (stopMap) stopMap(); stopMap = null; map = null; table = null; }
