// Liniencontrolling: headways, operating hours, daily profiles, review flags.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt } from '../core/i18n.js';
import { S, setLocal, href } from '../core/state.js';
import { D, line, linesOn, lineFlags, lineHalts, kreisShort, kreisTiny, gem, cityLines, stichtag } from '../core/data.js';
import { card, pageHeader, dtype, chart, select, lineChip } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { plot, ax, C } from '../core/plot.js';
import { scopeChip, dayChip, mini, flagBadges, hours, emptyDetail, revealDetail } from './common.js';

let table = null;
const DAYS = ['werktag', 'samstag', 'sonntag'];

function rows() {
  const vm = S.p.vm || '';
  const fl = S.p.flag || '';
  return linesOn(S.day, S.kreis)
    .filter(l => !vm || l.verkehrsmittel === vm)
    .map(l => ({ ...l, x: l.tage[S.day], flags: lineFlags(l, S.day) }))
    .filter(l => !fl || (fl === 'any' ? l.flags.some(f => ['takt40', 'takt120', 'luecke'].includes(f)) : l.flags.includes(fl)));
}

function detail(id) {
  const el = document.getElementById('lnDetail');
  const l = line(id);
  if (!l) { el.innerHTML = emptyDetail(t('ln.pick')); return; }
  const sib = D.linien.filter(x => x.route_id === l.route_id);
  const hs = lineHalts(l.id);
  const gems = [...new Set(hs.map(h => h.ags))].map(gem).filter(Boolean);
  const flags = lineFlags(l, S.day);
  el.innerHTML = `<div class="detail">
    <section><div style="display:flex;gap:10px;align-items:center">${lineChip(l)}<div><div class="k">${esc(l.agency_name || '')} · ${t(`vm.${l.verkehrsmittel}`)}</div><h3>→ ${esc(l.headsign || '')}</h3></div></div>
      <div class="note" style="margin-top:6px">${t('ln.ref')}: <b>${esc(l.ref_halt_name)}</b> (${esc(kreisShort(l.ref_kreis))})</div>
      ${flags.length ? `<div class="chips" style="margin-top:8px">${flagBadges(flags)}</div>` : ''}</section>
    <section><div class="sec-title">${t('ln.dayCmp')}</div>
      <table class="tbl dense"><thead><tr><th></th>${DAYS.map(d => `<th class="n">${t(`dayShort.${d}`)}</th>`).join('')}</tr></thead><tbody>
      ${[['fahrten', t('col.trips'), v => fmt(v)], ['takt', t('col.takt'), v => (v == null ? '–' : fmt(v, v % 1 ? 1 : 0))], ['luecke', t('col.gap'), v => (v == null ? '–' : fmt(v))], ['erste', t('col.first'), v => v || '–'], ['letzte', t('col.last'), v => v || '–']]
        .map(([k, lab, f]) => `<tr><td class="muted">${lab}</td>${DAYS.map(d => `<td class="n">${l.tage[d] ? f(l.tage[d][k]) : '–'}</td>`).join('')}</tr>`).join('')}
      </tbody></table></section>
    <section><div class="sec-title">${t('ln.profile', { day: t(`day.${S.day}`) })}</div>${chart('lnProfile', 'h220')}<p class="note">${t('ln.profileNote')}</p></section>
    <section><div class="sec-title">${t('ln.served')}</div>
      <div class="minis">${mini(fmt(hs.length), t('col.halts'))}${mini(fmt(gems.length), t('ln.gems'))}</div>
      <p class="note" style="margin-top:8px">${gems.slice(0, 12).map(g => `<a href="${href('gemeinden', { sel: g.ags })}">${esc(g.gemeinde)}</a>`).join(', ')}${gems.length > 12 ? ' …' : ''}</p>
      <a class="btn sm" style="margin-top:8px" href="${href('haltestellen', { linie: l.id })}">${t('ln.toHalts')} ${icon('arrowRight', 'sm')}</a></section>
  </div>`;
  const hr = hours();
  plot(document.getElementById('lnProfile'), sib.map((x, i) => ({
    type: 'bar', name: `→ ${x.headsign || x.direction_key}`, x: hr, y: ((D.profile[x.id] || {})[S.day]) || hr.map(() => 0),
    marker: { color: i === 0 ? C.navy : C.sky }, hovertemplate: `%{x}:00 · %{y} ${t('unit.dep')}<extra>→ ${esc(x.headsign || '')}</extra>`,
  })), { barmode: 'group', margin: { l: 36, r: 6, t: 24, b: 30 }, xaxis: ax({ type: 'category', tickfont: { size: 10 }, dtick: 2 }), yaxis: ax({ dtick: 1, rangemode: 'tozero' }), legend: { orientation: 'h', y: 1.15, x: 0, font: { size: 11 } } }, { lazy: false });
}

function select_(id) {
  setLocal({ sel: id });
  table.setSelected(id, true);
  detail(id);
  revealDetail('lnDetail');
}

function taktChart() {
  const cl = cityLines('werktag');
  const by = {};
  cl.forEach(l => { (by[l.line] = by[l.line] || []).push(l); });
  const r = Object.entries(by).map(([ln, ds]) => {
    const w = ds.reduce((a, b) => (b.tage.werktag.takt > a.tage.werktag.takt ? b : a));
    return { ln, takt: w.tage.werktag.takt, id: w.id, detail: ds.map(d => `→ ${esc(d.headsign)}: ${fmt(d.tage.werktag.takt, d.tage.werktag.takt % 1 ? 1 : 0)} min`).join('<br>') };
  }).sort((a, b) => a.takt - b.takt);
  const lim = D.meta.schwellen;
  const el = document.getElementById('lnTakt');
  plot(el, [{ type: 'bar', x: r.map(x => `${x.ln}`), y: r.map(x => x.takt), customdata: r.map(x => [x.detail, x.id]),
    marker: { color: r.map(x => (x.takt <= lim.stadt_kern_grenzwert_min ? C.navy : x.takt <= 30 ? C.blue : x.takt <= lim.stadt_grenzwert_min ? C.sky : C.warn)) },
    hovertemplate: `<b>${t('col.line')} %{x}</b><br>%{customdata[0]}<extra></extra>` }],
  { margin: { l: 48, r: 10, t: 10, b: 40 }, xaxis: ax({ type: 'category', title: t('col.line'), tickfont: { size: 10.5 } }), yaxis: ax({ title: t('ln.taktY'), rangemode: 'tozero' }),
    shapes: [lim.stadt_kern_grenzwert_min, lim.stadt_grenzwert_min].map(v => ({ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: v, y1: v, line: { color: v === lim.stadt_grenzwert_min ? C.warn : C.navy, dash: 'dot', width: 1.4 } })),
    annotations: [[lim.stadt_kern_grenzwert_min, t('ln.ann15')], [lim.stadt_grenzwert_min, t('ln.ann40')]].map(([v, txt]) => ({ xref: 'paper', x: 0.005, y: v, yanchor: 'bottom', xanchor: 'left', text: txt, showarrow: false, font: { size: 10.5, color: C.muted } })) })
    .then(() => {
      if (!el.isConnected || el.dataset.bound) return;
      el.dataset.bound = '1';
      el.on && el.on('plotly_click', ev => { const p = ev.points && ev.points[0]; if (p) select_(p.customdata[1]); });
    });
}

export async function render(root) {
  const all = linesOn(S.day, S.kreis);
  const reg = all.filter(l => l.tage[S.day].takt != null);
  const flagged = all.filter(l => lineFlags(l, S.day).some(f => ['takt40', 'takt120', 'luecke'].includes(f)));
  const med = reg.length ? [...reg.map(l => l.tage[S.day].takt)].sort((a, b) => a - b)[Math.floor(reg.length / 2)] : null;
  root.innerHTML = `
    ${pageHeader({ title: t('nav.linien'), sub: t('ln.sub', { date: stichtag(S.day).slice(0, 10).split('-').reverse().join('.') }), right: `${scopeChip()}${dayChip()}${dtype('soll')}${dtype('abg')}` })}
    <div class="minis" style="margin-bottom:16px">
      ${mini(fmt(new Set(all.map(l => l.route_id)).size), t('ln.k.lines'))}${mini(fmt(all.length), t('ln.k.dirs'))}${mini(fmt(reg.length), t('ln.k.regular'))}
      ${mini(med == null ? '–' : `${fmt(med)} min`, t('ln.k.median'))}${mini(fmt(flagged.length), t('ln.k.flagged'))}${mini(fmt(all.filter(l => !l.tage.sonntag).length), t('ln.k.noSun'))}
    </div>
    <div class="grid">
      <div class="c8 x-c7">${card({ title: t('ln.tbl.t'), sub: t('ln.tbl.s'), info: t('ln.tbl.tip'), bodyCls: 'flush', body: '<div id="lnTable"></div>' })}</div>
      <div class="c4 x-c5">${card({ title: t('ln.det.t'), body: '<div id="lnDetail"></div>', cls: 'sticky' })}</div>
      <div class="c12">${card({ title: t('ln.takt.t'), sub: t('ln.takt.s', { n15: D.kpis.city_lines_meeting_15min, n: D.kpis.city_line_directions }), info: t('ln.takt.tip'), fs: true, badges: dtype('soll'), body: chart('lnTakt', 'h300') })}</div>
    </div>`;
  const tools = `${select('lnVm', [['Bus', t('vm.Bus')], ['Bahn', t('vm.Bahn')]], S.p.vm || '', { label: t('ln.vm'), all: t('ln.vmAll') })}
    ${select('lnFlag', [['any', t('ln.flagAny')], ['takt40', t('flag.takt40')], ['takt120', t('flag.takt120')], ['luecke', t('flag.luecke')], ['einzel', t('flag.einzel')], ['keinSonntag', t('flag.keinSonntag')]], S.p.flag || '', { label: t('ln.flag'), all: t('ln.flagAll') })}`;
  table = new DataTable(document.getElementById('lnTable'), [
    { key: 'line', label: t('col.line'), render: r => lineChip(r), value: r => String(r.line) },
    { key: 'headsign', label: t('col.dir'), render: r => esc(r.headsign || '–') },
    { key: 'ref_halt_name', label: t('col.ref'), cls: 'muted' },
    { key: 'ref_kreis', label: t('col.kreis'), render: r => esc(kreisTiny(r.ref_kreis)), value: r => kreisTiny(r.ref_kreis), cls: 'muted nw' },
    { key: 'fahrten', label: t('col.trips'), num: true, value: r => r.x.fahrten, render: r => fmt(r.x.fahrten) },
    { key: 'takt', label: t('col.takt'), num: true, value: r => r.x.takt, render: r => (r.x.takt == null ? '–' : fmt(r.x.takt, r.x.takt % 1 ? 1 : 0)) },
    { key: 'luecke', label: t('col.gap'), num: true, value: r => r.x.luecke, render: r => (r.x.luecke == null ? '–' : fmt(r.x.luecke)) },
    { key: 'erste', label: t('col.first'), value: r => r.x.erste, render: r => r.x.erste || '–', cls: 'num' },
    { key: 'letzte', label: t('col.last'), value: r => r.x.letzte, render: r => r.x.letzte || '–', cls: 'num' },
    { key: 'flags', label: t('col.flags'), sortable: false, render: r => flagBadges(r.flags.filter(f => f !== 'keinSonntag')) || '<span class="muted">–</span>', csvValue: r => r.flags.map(f => t(`flag.${f}`)).join(', ') },
  ], { rows: rows(), rowKey: 'id', onRow: select_, selected: S.p.sel || null, sort: { key: 'fahrten', dir: -1 }, height: 'h640', pageSize: 150, tools,
    q: S.p.q || '', onSearch: q => setLocal({ q }), placeholder: t('ln.search'), csv: `ingobility_linien_${S.day}.csv`, searchKeys: ['line', 'headsign', 'ref_halt_name', 'agency_name'] });
  document.getElementById('lnVm').addEventListener('change', e => { setLocal({ vm: e.target.value }); e.target.classList.toggle('active', !!e.target.value); table.setRows(rows()); });
  document.getElementById('lnFlag').addEventListener('change', e => { setLocal({ flag: e.target.value }); e.target.classList.toggle('active', !!e.target.value); table.setRows(rows()); });
  detail(S.p.sel || '');
  if (S.p.sel) table.setSelected(S.p.sel, true);
  taktChart();
}

export function destroy() { table = null; }
