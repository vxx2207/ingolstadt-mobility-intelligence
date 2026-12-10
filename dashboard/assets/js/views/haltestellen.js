// Haltestellenanalyse: searchable stop register, map, master data and detail view.
import { esc } from '../core/dom.js';
import { t, fmt } from '../core/i18n.js';
import { S, setLocal, href } from '../core/state.js';
import { D, halt, line, gem, gemeinden, kreisShort, kreisTiny, kreisName } from '../core/data.js';
import { card, pageHeader, dtype, select, lineChip, callout } from '../core/ui.js';
import { DataTable } from '../core/table.js';
import { MapPanel } from '../core/map.js';
import { scopeChip, dayChip, mini, klasseBadge, emptyDetail, revealDetail } from './common.js';

let table = null;
let map = null;

function filtered() {
  const k = S.p.klasse || '', g = S.p.gem || '', ln = S.p.linie || '';
  return D.haltestellen.filter(h => (!S.kreis || h.kreis === S.kreis) && (!k || h.klasse_key === k) && (!g || h.ags === g) && (!ln || (h.linien || []).includes(ln)));
}

function rowsOf(hs) {
  return hs.map(h => ({ ...h, gemeinde: (gem(h.ags) || {}).gemeinde || '–', dep: h[`dep_${S.day}`] || 0, nLines: new Set((h.linien || []).map(id => (line(id) || {}).route_id).filter(Boolean)).size }));
}

function detail(id) {
  const el = document.getElementById('hsDetail');
  const h = halt(id);
  if (!h) { el.innerHTML = emptyDetail(t('hs.pick')); return; }
  const g = gem(h.ags);
  const ls = [...new Map((h.linien || []).map(line).filter(Boolean).map(l => [l.id, l])).values()]
    .sort((a, b) => String(a.line).localeCompare(String(b.line), 'de', { numeric: true }));
  const city = h.kreis === '09161';
  const rule = city ? t('hs.ruleCity', { min: fmt(D.meta.schwellen.stadt_grenzwert_min) }) : t('hs.ruleRural', { n: fmt(D.meta.schwellen.umland_min_abfahrten_werktag) });
  el.innerHTML = `<div class="detail">
    <section><div class="k">${esc(g ? g.gemeinde : '')} · ${esc(kreisShort(h.kreis))}</div><h3>${esc(h.halt_name)}</h3>
      <div class="chips" style="margin-top:8px">${klasseBadge(h.klasse_key)}${h.has_rail ? `<span class="badge info">${t('hs.rail')}</span>` : ''}</div></section>
    <section><div class="sec-title">${t('hs.deps')}</div>
      <div class="minis">${mini(fmt(h.dep_werktag), t('day.werktag'))}${mini(fmt(h.dep_samstag), t('day.samstag'))}${mini(fmt(h.dep_sonntag), t('day.sonntag'))}${mini(h.kursintervall_nvz_min == null ? '–' : `${fmt(h.kursintervall_nvz_min)} min`, t('col.iv'))}</div>
      <p class="note" style="margin-top:8px">${t('hs.rule')}: ${rule}</p></section>
    <section><div class="sec-title">${t('hs.master')}</div>
      <dl class="kv"><dt>${t('hs.dhid')}</dt><dd class="mono">${esc(h.halt_id)}</dd><dt>${t('col.gem')}</dt><dd>${g ? `<a href="${href('gemeinden', { sel: g.ags })}">${esc(g.gemeinde)}</a>` : '–'} <span class="muted mono">${esc(h.ags || '')}</span></dd>
      <dt>${t('col.kreis')}</dt><dd>${esc(kreisName(h.kreis))}</dd><dt>${t('hs.coords')}</dt><dd class="num">${h.lat.toFixed(5)}, ${h.lon.toFixed(5)}</dd>
      <dt>${t('hs.routes')}</dt><dd>${fmt(h.routes_werktag)}</dd></dl></section>
    <section><div class="sec-title">${t('hs.lines', { n: ls.length })}</div>
      <div class="chips">${ls.map(l => `<a href="${href('linien', { sel: l.id })}" title="→ ${esc(l.headsign || '')}">${lineChip(l)}</a>`).join('') || '<span class="muted">–</span>'}</div></section>
  </div>`;
}

function selectHalt(id, fromMap = false) {
  setLocal({ sel: id });
  if (table) table.setSelected(id, true);
  detail(id);
  revealDetail('hsDetail');
  if (map && !fromMap) map.render(mapState(), { keepView: false });
  else if (map) map.render(mapState(), { keepView: true });
}

function mapState() {
  return { day: S.day, kreis: S.kreis, gem: S.p.gem || '', halt: S.p.sel || '', halts: filtered(), forceStops: true, focus: S.p.sel ? null : (S.p.gem || S.p.linie || S.p.klasse ? filtered() : null) };
}

export async function render(root) {
  const hs = filtered();
  const all = D.haltestellen.filter(h => !S.kreis || h.kreis === S.kreis);
  const c = k => all.filter(h => h.klasse_key === k).length;
  const ln = S.p.linie ? line(S.p.linie) : null;
  root.innerHTML = `
    ${pageHeader({ title: t('nav.haltestellen'), sub: t('hs.sub'), right: `${scopeChip()}${dayChip()}${dtype('soll')}${dtype('abg')}` })}
    <div class="minis" style="margin-bottom:16px">
      ${mini(fmt(all.length), t('kpi.halts'))}${mini(fmt(c('erfuellt')), t('klasse.erfuellt'))}${mini(fmt(c('unter_grenzwert')), t('klasse.unter_grenzwert'))}
      ${mini(fmt(c('keine_abfahrt')), t('klasse.keine_abfahrt'))}${mini(fmt(all.filter(h => h.dep_werktag > 0 && !h.dep_sonntag).length), t('hs.noSun'))}${mini(fmt(all.filter(h => h.has_rail).length), t('hs.railN'))}
    </div>
    ${ln ? `<div style="margin-bottom:12px">${callout(`${t('hs.lineFilter')} ${lineChip(ln)} → ${esc(ln.headsign || '')} · <a href="${href('haltestellen', {})}">${t('flt.reset')}</a>`, '', 'filter')}</div>` : ''}
    <div class="grid">
      <div class="c7 x-c7">${card({ title: t('hs.tbl.t'), sub: t('hs.tbl.s', { day: t(`day.${S.day}`) }), info: t('hs.tbl.tip'), bodyCls: 'flush', body: '<div id="hsTable"></div>' })}</div>
      <div class="c5 x-c5 stack">
        ${card({ title: t('hs.map.t'), sub: t('hs.map.s', { n: fmt(hs.length) }), fs: true, bodyCls: 'flush', body: '<div id="hsMap"></div>' })}
        ${card({ title: t('hs.det.t'), body: '<div id="hsDetail"></div>' })}
      </div>
    </div>`;
  const gs = gemeinden(S.kreis).sort((a, b) => a.gemeinde.localeCompare(b.gemeinde, 'de'));
  const tools = `${select('hsKl', ['erfuellt', 'unter_grenzwert', 'keine_abfahrt'].map(k => [k, t(`klasse.${k}`)]), S.p.klasse || '', { label: t('col.klasse'), all: t('hs.allKl') })}
    ${select('hsGem', gs.map(g => [g.ags, g.gemeinde]), S.p.gem || '', { label: t('col.gem'), all: t('hs.allGem') })}`;
  table = new DataTable(document.getElementById('hsTable'), [
    { key: 'halt_name', label: t('col.halt'), cls: 'strong' },
    { key: 'gemeinde', label: t('col.gem'), cls: 'muted' },
    { key: 'kreis', label: t('col.kreis'), render: r => esc(kreisTiny(r.kreis)), value: r => kreisTiny(r.kreis), cls: 'muted nw' },
    { key: 'dep', label: t('col.dep', { day: t(`dayShort.${S.day}`) }), num: true, render: r => fmt(r.dep) },
    { key: 'kursintervall_nvz_min', label: t('col.iv'), num: true, render: r => (r.kursintervall_nvz_min == null ? '–' : fmt(r.kursintervall_nvz_min)) },
    { key: 'nLines', label: t('col.lines'), num: true },
    { key: 'klasse_key', label: t('col.klasse'), render: r => klasseBadge(r.klasse_key), value: r => t(`klasse.${r.klasse_key}`) },
  ], { rows: rowsOf(hs), rowKey: 'halt_id', onRow: id => selectHalt(id), selected: S.p.sel || null, sort: { key: 'dep', dir: -1 }, height: 'h640', pageSize: 200, tools,
    q: S.p.q || '', onSearch: q => setLocal({ q }), placeholder: t('hs.search'), csv: `ingobility_haltestellen_${S.day}.csv`, searchKeys: ['halt_name', 'gemeinde', 'halt_id'] });
  const rerender = () => { const f = filtered(); table.setRows(rowsOf(f)); map.render(mapState()); const sub = document.querySelector('#hsMap').closest('.card').querySelector('.sub'); if (sub) sub.textContent = t('hs.map.s', { n: fmt(f.length) }); };
  document.getElementById('hsKl').addEventListener('change', e => { setLocal({ klasse: e.target.value }); e.target.classList.toggle('active', !!e.target.value); rerender(); });
  document.getElementById('hsGem').addEventListener('change', e => { setLocal({ gem: e.target.value, sel: '' }); e.target.classList.toggle('active', !!e.target.value); detail(''); rerender(); });
  map = new MapPanel(document.getElementById('hsMap'), { height: 'h440', layersOpen: false, layers: { gem: false, cells: false, halts: true, rail: true, osm: true }, available: ['halts', 'rail', 'gem', 'osm'],
    onHalt: id => selectHalt(id, true), onGemeinde: () => {} });
  map.render(mapState());
  detail(S.p.sel || '');
}

export function destroy() { table = null; map = null; }
