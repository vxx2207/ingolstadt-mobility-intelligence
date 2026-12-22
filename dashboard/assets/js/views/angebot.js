// Verkehrsangebot: supply by day type, time of day, district, headway classes, gaps.
import { esc } from '../core/dom.js';
import { t, fmt, pct, date } from '../core/i18n.js';
import { S, setLocal, href, navId, isCurrent } from '../core/state.js';
import { D, linesOn, kreisShort, kreisTiny, gemeinden, stichtag, loadAcc } from '../core/data.js';
import { walkAccess } from '../report/metrics.js';
import { card, pageHeader, dtype, chart, seg, bindSeg } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { plot, ax, DAYC, C } from '../core/plot.js';
import { scopeChip, mini, hours, coverageAnswer } from './common.js';
import { repeatNote } from './shared.js';

const DAYS = ['werktag', 'samstag', 'sonntag'];
const BUCKETS = [[0, 10], [10, 15], [15, 20], [20, 30], [30, 60], [60, 120], [120, Infinity]];

function hourly(day) {
  const st = D.stunden || {};
  const ks = S.kreis ? [S.kreis] : Object.keys(st);
  const out = Array(30).fill(0);
  ks.forEach(k => ((st[k] || {})[day] || []).forEach((v, i) => { out[i] += v; }));
  return out;
}

// Covered residents per day type (model, at least one planned departure in the catchment radius) next to
// the weekday value, the walking lower bound of the accessibility module explained in one sentence, and
// the way on to the report for the selected day type. Only values that are already exported are shown.
function coverageCard() {
  const k = S.kreis ? D.kreise.find(x => x.kreis === S.kreis) : null;
  const bed = d => (k ? k[`bev_anteil_bedient_pct_${d}`] : D.einwohner[`anteil_bedient_pct_${d}`]);
  const cmp = S.day === 'werktag' ? 'sonntag' : S.day;
  return card({ id: 'agSun', title: t('ag.sun.t'), sub: t('ag.sun.s', { scope: S.kreis ? kreisShort(S.kreis) : t('scope.regionName') }), info: t('ag.sun.tip'), badges: dtype('mod'),
    body: `<div class="minis">${DAYS.map(d => mini(pct(bed(d), 1), t(`day.${d}`))).join('')}</div>
      <p class="note" id="agSunWhy" data-day="${cmp}" style="margin-top:10px"></p>`,
    foot: `<a href="${href('erreichbarkeit')}">${t('nav.erreichbarkeit')} →</a><a id="agReport" href="${href('berichte')}">${t('ag.sun.report', { day: t(`day.${S.day}`) })} →</a>` });
}

async function coverageWhy(navAt) {
  const el = document.getElementById('agSunWhy');
  if (!el) return;
  const acc = await loadAcc();
  if (!acc || !isCurrent(navAt)) return;
  const day = el.dataset.day;
  const w = walkAccess(acc, { level: S.kreis ? 'district' : 'vgi', key: S.kreis || null, day });
  const k = S.kreis ? D.kreise.find(x => x.kreis === S.kreis) : null;
  const ersch = k ? k[`bev_anteil_bedient_pct_${day}`] : D.einwohner[`anteil_bedient_pct_${day}`];
  if (w) el.textContent = t('ersch.why', { ersch: pct(ersch, 1), lo: pct(w.lower, 1), m: w.minutes, u: pct(w.unresolvedShare, 1), day: t(`day.${day}`) });
}

function chartDays(mode) {
  const ks = [...D.kreise];
  const per = mode === 'per1000';
  plot(document.getElementById('agDays'), DAYS.map(d => ({ type: 'bar', name: t(`day.${d}`), x: ks.map(k => t(`kreisChart.${k.kreis}`)),
    y: ks.map(k => (per ? (k[`dep_${d}`] * 1000) / k.einwohner : k[`dep_${d}`])),
    marker: { color: DAYC[d], opacity: ks.map(k => (!S.kreis || S.kreis === k.kreis ? 1 : 0.3)) },
    hovertemplate: `<b>%{x}</b> · ${t(`day.${d}`)}<br>%{y:,.${per ? 1 : 0}f} ${per ? t('unit.per1000') : t('unit.dep')}<extra></extra>` })),
  { barmode: 'group', margin: { l: 56, r: 8, t: 28, b: 36 }, yaxis: ax({ title: per ? t('ex.svc.yPer') : t('ex.svc.yAbs'), tickformat: ',d' }), xaxis: ax({ tickangle: 0 }) });
}

function chartHours() {
  const hr = hours();
  plot(document.getElementById('agHours'), DAYS.map(d => ({ type: 'scatter', mode: 'lines', name: t(`day.${d}`), x: hr, y: hourly(d), line: { color: DAYC[d], width: d === S.day ? 2.8 : 1.8, shape: 'hvh' },
    hovertemplate: `%{x}:00 · %{y:,} ${t('unit.dep')}<extra>${t(`day.${d}`)}</extra>` })),
  { margin: { l: 56, r: 10, t: 28, b: 40 }, xaxis: ax({ type: 'category', title: t('ag.hour'), dtick: 2 }), yaxis: ax({ title: t('ag.depH'), rangemode: 'tozero', tickformat: ',d' }), hovermode: 'x unified' });
}

function chartTakt() {
  const ls = linesOn(S.day, S.kreis);
  const lab = BUCKETS.map(([a, b]) => (b === Infinity ? `> ${a}` : `${a === 0 ? '≤' : `${a + 1}–`}${b}`)).concat([t('flag.einzel')]);
  const cnt = vm => {
    const c = Array(lab.length).fill(0);
    ls.filter(l => l.verkehrsmittel === vm).forEach(l => {
      const x = l.tage[S.day].takt;
      if (x == null) { c[c.length - 1]++; return; }
      const i = BUCKETS.findIndex(([a, b]) => x > a && x <= b);
      c[i < 0 ? 0 : i]++;
    });
    return c;
  };
  plot(document.getElementById('agTakt'), [['Bus', C.navy], ['Bahn', C.sky]].map(([vm, col]) => ({ type: 'bar', name: t(`vm.${vm}`), x: lab, y: cnt(vm), marker: { color: col },
    hovertemplate: `%{x} min: %{y} ${t('ag.dirs')}<extra>${t(`vm.${vm}`)}</extra>` })),
  { barmode: 'stack', margin: { l: 48, r: 8, t: 28, b: 44 }, xaxis: ax({ type: 'category', title: t('ag.taktX') }), yaxis: ax({ title: t('ag.dirsY') }) });
}

function chartNoSun() {
  const ks = D.kreise;
  plot(document.getElementById('agNoSun'), [
    { type: 'bar', orientation: 'h', name: t('ag.withSun'), y: ks.map(k => kreisShort(k.kreis)), x: ks.map(k => (k.n_halts_served_werktag - k.n_halts_without_sunday) * 100 / k.n_halts_served_werktag), marker: { color: DAYC.sonntag }, hovertemplate: `%{y}: %{x:.0f} %<extra>${t('ag.withSun')}</extra>` },
    { type: 'bar', orientation: 'h', name: t('ag.withoutSun'), y: ks.map(k => kreisShort(k.kreis)), x: ks.map(k => (k.n_halts_without_sunday * 100) / k.n_halts_served_werktag), marker: { color: '#CBD5E1' }, hovertemplate: `%{y}: %{x:.0f} %<extra>${t('ag.withoutSun')}</extra>` },
  ], { barmode: 'stack', margin: { l: 10, r: 10, t: 28, b: 36 }, xaxis: ax({ title: t('ag.noSunX'), range: [0, 100], ticksuffix: ' %' }), yaxis: ax({ autorange: 'reversed' }) });
}

export async function render(root) {
  const navAt = navId();
  const hsDep = d => D.haltestellen.filter(h => !S.kreis || h.kreis === S.kreis).reduce((a, h) => a + (h[`dep_${d}`] || 0), 0);
  const w = hsDep('werktag'), sa = hsDep('samstag'), so = hsDep('sonntag');
  const mode = S.p.svc === 'abs' ? 'abs' : 'per1000';
  root.innerHTML = `
    ${pageHeader({ title: t('nav.angebot'), sub: t('ag.sub', { w: date(stichtag('werktag')), sa: date(stichtag('samstag')), so: date(stichtag('sonntag')) }), right: `${scopeChip()}${dtype('soll')}` })}
    ${coverageAnswer()}
    <div class="minis" style="margin-bottom:8px">
      ${mini(fmt(w), t('kpi.dep', { day: t('day.werktag') }))}${mini(fmt(sa), t('kpi.dep', { day: t('day.samstag') }))}${mini(fmt(so), t('kpi.dep', { day: t('day.sonntag') }))}
      ${mini(pct((sa * 100) / w, 0), t('ag.k.sa'))}${mini(pct((so * 100) / w, 0), t('ag.k.so'))}${mini(fmt(new Set(linesOn('sonntag', S.kreis).map(l => l.route_id)).size), t('kpi.lines', { day: t('day.sonntag') }))}
    </div>
    ${repeatNote({ kreis: S.kreis })}
    <div style="margin-bottom:16px">${coverageCard()}</div>
    <div class="grid">
      <div class="c6 x-c6">${card({ title: t('ex.svc.t'), sub: t('ag.days.s'), info: t('ex.svc.tip'), fs: true, acts: seg('svc', [['per1000', t('ex.svc.per')], ['abs', t('ex.svc.abs')]], mode, t('ex.svc.t')), body: chart('agDays', 'h340') })}</div>
      <div class="c6 x-c6">${card({ title: t('ag.hours.t'), sub: t('ag.hours.s', { scope: S.kreis ? kreisShort(S.kreis) : t('scope.regionName') }), info: t('ag.hours.tip'), fs: true, body: chart('agHours', 'h340') })}</div>
      <div class="c6 x-c6">${card({ title: t('ag.takt.t'), sub: t('ag.takt.s', { day: t(`day.${S.day}`) }), info: t('ag.takt.tip'), fs: true, badges: dtype('abg'), body: chart('agTakt', 'h300') })}</div>
      <div class="c6 x-c6">${card({ title: t('ag.noSun.t'), sub: t('ag.noSun.s'), info: t('ag.noSun.tip'), fs: true, body: chart('agNoSun', 'h300') })}</div>
      <div class="c12">${card({ id: 'zu-luecken', title: t('ag.gap.t'), sub: t('ag.gap.s'), bodyCls: 'flush', body: '<div id="agGap"></div>' })}</div>
    </div>`;
  chartDays(mode);
  bindSeg(root, 'svc', v => { setLocal({ svc: v === 'abs' ? 'abs' : '' }); chartDays(v); });
  chartHours(); chartTakt(); chartNoSun();
  coverageWhy(navAt);
  const gs = gemeinden(S.kreis).filter(g => !g.abfahrten_sonntag);
  new DataTable(document.getElementById('agGap'), [
    { key: 'gemeinde', label: t('col.gem'), cls: 'strong', render: g => `<a href="${href('gemeinden', { sel: g.ags })}">${esc(g.gemeinde)}</a>` },
    { key: 'kreis', label: t('col.kreis'), render: r => esc(kreisTiny(r.kreis)), value: r => kreisTiny(r.kreis), cls: 'muted nw' },
    { key: 'einwohner_zensus', label: t('col.ew'), num: true, render: r => fmt(r.einwohner_zensus) },
    { key: 'abfahrten_werktag', label: t('col.dep', { day: t('dayShort.werktag') }), num: true, render: r => fmt(r.abfahrten_werktag) },
    { key: 'abfahrten_samstag', label: t('col.dep', { day: t('dayShort.samstag') }), num: true, render: r => fmt(r.abfahrten_samstag) },
    { key: 'haltestellen', label: t('col.halts'), num: true },
  ], { rows: gs, rowKey: 'ags', sort: { key: 'einwohner_zensus', dir: -1 }, height: 'h360', csv: 'ingobility_gemeinden_ohne_sonntag.csv', search: false });
}
