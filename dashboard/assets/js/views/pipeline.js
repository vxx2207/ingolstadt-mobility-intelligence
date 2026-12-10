// Datenpipeline: processing stages with the real record counts of this build.
import { icon } from '../core/icons.js';
import { t, fmt, date } from '../core/i18n.js';
import { href } from '../core/state.js';
import { D } from '../core/data.js';
import { card, pageHeader, dtype, callout } from '../core/ui.js';
import { REPO } from '../main.js';

export async function render(root) {
  const x = D.meta.extraktion || {};
  const k = D.kpis;
  const steps = [
    { id: 'extract', io: [`${x.source_archive || 'DELFI GTFS ZIP'}`, `${fmt(x.stops)} ${t('pi.stops')} · ${fmt(x.trips)} ${t('pi.trips')} · ${fmt(x.routes)} ${t('pi.routes')} · ${fmt(x.stop_times)} ${t('pi.stoptimes')}`], code: 'src/ingomob/gtfs_region.py' },
    { id: 'model', io: ['DuckDB', 't_routes · t_trips · t_stops · t_halts · t_stop_events · t_service_days'], code: 'sql/transit/10_core.sql' },
    { id: 'days', io: [t('pi.daysIn'), (D.meta.stichtage || []).map(s => `${t(`dayShort.${s.day_type}`)} ${date(s.service_date)}`).join(' · ')], code: 'src/ingomob/transit_build.py' },
    { id: 'marts', io: ['mart_t_route_dir · mart_t_halt · mart_t_kreis · mart_t_route_dir_hour · mart_t_kreis_hour', `${fmt(k.n_halts)} ${t('pi.halts')} · ${fmt(D.linien.length)} ${t('pi.dirs')}`], code: 'sql/transit/20_marts.sql' },
    { id: 'pop', io: [t('pi.popIn'), D.einwohner ? `${fmt(D.einwohner.einwohner_zensus)} ${t('col.ew')} · ${fmt((D.gemeinden || []).length)} ${t('pi.gems')} · ${fmt((D.zellen_ohne || []).length)} ${t('pi.cells')}` : '–'], code: 'src/ingomob/population.py' },
    { id: 'export', io: ['oepnv.json · sim/ingobility_sim.json · gemeinden.geojson · daten/*.csv · reports/oepnv_bericht.md', `${t('pi.built')} ${date(D.meta.erzeugt)}`], code: 'src/ingomob/transit_export.py' },
  ];
  root.innerHTML = `
    ${pageHeader({ title: t('nav.pipeline'), sub: t('pi.sub'), right: `${dtype('soll')}${dtype('mess')}${dtype('abg')}` })}
    ${card({ title: t('pi.flow.t'), sub: t('pi.flow.s'), bodyCls: 'flush', body: `<div class="pipe p6">${steps.map((s, i) => `<div class="pipe-step">
      <div class="no">${t('pi.step')} ${i + 1}</div><h4>${t(`pi.${s.id}`)}</h4><p>${t(`pi.${s.id}.x`)}</p>
      <div class="io"><div>${icon('arrowRight', 'sm')} ${s.io[0]}</div><div style="margin-top:4px"><b>${s.io[1]}</b></div><div style="margin-top:6px"><code>${s.code}</code></div></div></div>`).join('')}</div>` })}
    <div class="grid" style="margin-top:16px">
      <div class="c6">${card({ title: t('pi.qa.t'), body: `<div class="prose doc"><ul>${['tests', 'dq', 'ci', 'det', 'demo', 'sim'].map(q => `<li>${t(`pi.qa.${q}`)}</li>`).join('')}</ul></div>`, foot: `<a href="${href('datenqualitaet')}">${t('nav.datenqualitaet')} →</a><a href="${REPO}/actions" target="_blank" rel="noopener">GitHub Actions ${icon('external', 'sm')}</a>` })}</div>
      <div class="c6">${card({ title: t('pi.repro.t'), body: `<div class="code"><span class="c"># ${t('pi.repro.c')}</span>
python -m ingomob.cli transit --gtfs data/external/gtfs_vgi
python -m pytest -q
python -m ingomob.cli dq
python scripts/qa_snapshot.py
python -m ingomob.cli serve --port 8000</div><p class="note" style="margin-top:8px">${t('pi.repro.note')}</p>`, foot: `<a href="${href('methodik')}">${t('nav.methodik')} →</a>` })}</div>
    </div>
    <div style="margin-top:16px">${callout(t('pi.note'), 'neutral', 'info')}</div>`;
}
