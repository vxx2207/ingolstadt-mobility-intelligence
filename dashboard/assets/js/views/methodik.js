// Methodik: KPI definitions, thresholds, reference-day rule, limitations, reproducibility.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, date } from '../core/i18n.js';
import { href } from '../core/state.js';
import { D, R } from '../core/data.js';
import { card, pageHeader, dtype, callout } from '../core/ui.js';
import { REPO } from '../main.js';

const KPIS = [
  ['quote', 'mod'], ['ersch', 'mod'], ['bedient', 'mod'], ['ohne', 'mod'], ['halts', 'soll'], ['lines', 'soll'], ['dep', 'soll'],
  ['takt', 'soll', 'abg'], ['iv', 'soll', 'abg'], ['klasse', 'abg'], ['per1000', 'soll', 'mess'], ['sunShare', 'soll'], ['g80', 'mod'], ['mapcls', 'abg'],
];

// Trips the timetable lists more than once: what the published figures would be without them.
function repeats() {
  const text = `<div class="prose"><p>${t('me.rep.p1')}</p><p>${t('me.rep.p2')}</p></div>`;
  if (!R) return text;
  const nd = R.kreise['09185'], nb = R.gemeinden['09185149'], sun = a => pct((a[2][0] * 100) / a[0][0], 1), sun2 = a => pct((a[2][1] * 100) / a[0][1], 1);
  const rows = [
    ['me.rep.trips', fmt(R.fahrten[0]), fmt(R.fahrten[0] - R.wiederholt[0])],
    ['me.rep.dep', fmt(R.abfahrten[0][0]), fmt(R.abfahrten[0][1])],
    ['me.rep.depSa', fmt(R.abfahrten[1][0]), fmt(R.abfahrten[1][1])],
    ['me.rep.depSo', fmt(R.abfahrten[2][0]), fmt(R.abfahrten[2][1])],
    ['me.rep.depNd', fmt(nd.abfahrten[0][0]), fmt(nd.abfahrten[0][1])],
    ['me.rep.perNd', fmt(nd.je1000[0]), fmt(nd.je1000[1])],
    ['me.rep.sunNd', sun(nd.abfahrten), sun2(nd.abfahrten)],
    ['me.rep.depNb', fmt(nb[0][0]), fmt(nb[0][1])],
    ['me.rep.quote', pct(R.quote[0]), pct(R.quote[1])],
    ['me.rep.quoteNd', pct(nd.quote[0]), pct(nd.quote[1])],
    ['me.rep.ohne', fmt(R.nicht_versorgt[0]), fmt(R.nicht_versorgt[1])],
  ];
  return `${text}<div class="tbl-scroll auto" style="margin-top:10px"><table class="tbl" id="meRepeat"><thead><tr><th>${t('me.col.kpi')}</th><th class="n">${t('me.rep.pub')}</th><th class="n">${t('me.rep.without')}</th></tr></thead><tbody>
    ${rows.map(([k, a, b]) => `<tr><td>${t(k)}</td><td class="n">${a}</td><td class="n">${b}</td></tr>`).join('')}</tbody></table></div>
    <p class="note" style="margin-top:8px">${t('me.rep.same', { n: fmt(R.andere_einstufung), halts: fmt(D.kpis.n_halts) })}</p>`;
}

export async function render(root) {
  const s = D.meta.schwellen;
  const e = D.einwohner;
  // Footnote on the weekday line count: this table counts every line with a trip on the day, on-demand
  // services included; the overview counts lines with regular departures, i.e. the line table D.linien.
  // On-demand lines are the lines at the stops that are not in the line table. The sentence that explains
  // the difference by them is only shown when it adds up exactly.
  const wk = (D.meta.stichtage || []).find(x => x.day_type === 'werktag');
  const nLines = D.kpis.n_lines_werktag;
  const known = new Set(D.linien.map(l => l.route_id));
  const bed = D.haltestellen.filter(h => h.dep_bedarf_werktag > 0);
  const nBed = bed.reduce((a, h) => a + h.dep_bedarf_werktag, 0);
  const bedLines = new Set(bed.flatMap(h => (h.linien || []).map(x => x.split('|')[0]).filter(r => !known.has(r))));
  const adds = wk && nLines != null && nBed > 0 && nLines + bedLines.size === wk.n_routes;
  const fn = wk && nLines != null && wk.n_routes !== nLines
    ? `<p class="note" id="meDaysFn" style="margin-top:8px">${t('me.days.fnLines', { routes: fmt(wk.n_routes), lines: fmt(nLines) })}${adds ? ` ${t('me.days.fnBedarf', { n: fmt(bedLines.size), dep: fmt(nBed), halts: fmt(bed.length), lines: fmt(nLines), routes: fmt(wk.n_routes) })}` : ''}</p>` : '';
  const sec = (id, title, body) => `<section id="m-${id}" style="scroll-margin-top:80px">${card({ title, body })}</section>`;
  root.innerHTML = `
    ${pageHeader({ title: t('nav.methodik'), sub: t('me.sub'), right: `<a class="btn sm" href="${REPO}/blob/main/reports/oepnv_bericht.md" target="_blank" rel="noopener">${icon('file', 'sm')}${t('me.report')}</a>` })}
    <div class="grid">
      <nav class="c3 toc" aria-label="${esc(t('me.toc'))}">${['kpi', 'thr', 'days', 'radius', 'scope', 'limits', 'repeat', 'repro', 'dq', 'scen', 'sim'].map(k => `<a href="#m-${k}" data-anchor>${t(`me.h.${k}`)}</a>`).join('')}</nav>
      <div class="c9 stack doc">
        ${sec('kpi', t('me.h.kpi'), `<div class="tbl-scroll auto"><table class="tbl"><thead><tr><th>${t('me.col.kpi')}</th><th>${t('me.col.def')}</th><th>${t('me.col.type')}</th></tr></thead><tbody>
          ${KPIS.map(([k, ...dt]) => `<tr><td class="strong" style="vertical-align:top;white-space:nowrap">${t(`me.kpi.${k}`)}</td><td style="vertical-align:top">${t(`me.kpi.${k}.d`)}</td><td style="vertical-align:top;white-space:nowrap">${dt.map(dtype).join(' ')}</td></tr>`).join('')}
          </tbody></table></div>`)}
        ${sec('thr', t('me.h.thr'), `<div class="prose"><p>${t('me.thr.intro')}</p></div>
          <div class="tbl-scroll auto" style="margin-top:10px"><table class="tbl"><thead><tr><th>${t('me.col.case')}</th><th class="n">${t('me.col.value')}</th><th>${t('me.col.src')}</th></tr></thead><tbody>
          <tr><td>${t('me.thr.city')}</td><td class="n">≤ ${fmt(s.stadt_grenzwert_min)} min</td><td class="note">${esc(s.stadt_grenzwert_quelle)}</td></tr>
          <tr><td>${t('me.thr.core')}</td><td class="n">≤ ${fmt(s.stadt_kern_grenzwert_min)} min</td><td class="note">${t('me.thr.coreSrc')}</td></tr>
          <tr><td>${t('me.thr.rural')}</td><td class="n">≥ ${fmt(s.umland_min_abfahrten_werktag)}</td><td class="note">${esc(s.umland_quelle)}</td></tr>
          <tr><td>${t('me.thr.ruralDense')}</td><td class="n">≤ ${fmt(s.umland_verdichtet_grenzwert_min)} min</td><td class="note">${esc(s.umland_verdichtet_quelle)}</td></tr>
          <tr><td>${t('me.thr.nvz')}</td><td class="n">06–21</td><td class="note">${esc(s.nvz)}</td></tr>
          <tr><td>${t('me.thr.minTakt')}</td><td class="n">≥ ${fmt(D.meta.min_abfahrten_takt)}</td><td class="note">${t('me.thr.minTaktSrc')}</td></tr>
          </tbody></table></div>`)}
        ${sec('days', t('me.h.days'), `<div class="prose"><p>${t('me.days.intro')}</p></div>
          <div class="tbl-scroll auto" style="margin-top:10px"><table class="tbl"><thead><tr><th>${t('flt.day')}</th><th>${t('me.col.date')}</th><th class="n">${t('col.trips')}</th><th class="n">${t('col.lines')}</th><th>${t('me.col.rule')}</th></tr></thead><tbody>
          ${(D.meta.stichtage || []).map(x => `<tr><td>${t(`day.${x.day_type}`)}</td><td class="num">${date(x.service_date)}</td><td class="n">${fmt(x.n_trips)}</td><td class="n">${fmt(x.n_routes)}${x === wk && fn ? '<sup>1</sup>' : ''}</td><td class="note">${esc(x.rule)}</td></tr>`).join('')}
          </tbody></table></div>${fn}`)}
        ${sec('radius', t('me.h.radius'), e ? `<div class="prose"><p>${t('me.rad.intro')}</p></div>
          <div class="tbl-scroll auto" style="margin-top:10px"><table class="tbl"><thead><tr><th><span class="sr-only">${t('ab.rad.area')}</span></th><th class="n">${t('ab.rad.nvp')}</th><th class="n">${t('ab.rad.mild')}</th></tr></thead><tbody>
          ${[['stadt_bus', t('ab.rad.cityBus')], ['stadt_bahn', t('ab.rad.cityRail')], ['umland_bus', t('ab.rad.ruralBus')], ['umland_bahn', t('ab.rad.ruralRail')]].map(([k, l]) => `<tr><td>${l}</td><td class="n">${fmt(e.radien.nvp[k])} m</td><td class="n">${fmt(e.radien.mild[k])} m</td></tr>`).join('')}
          </tbody></table></div><p class="note" style="margin-top:8px">${esc(e.radien_quelle.nvp)} · ${esc(e.radien_quelle.mild)}</p><p class="note">${esc(e.quelle)} · ${esc(e.wertart)}</p>` : '')}
        ${sec('scope', t('me.h.scope'), `<div class="prose"><ul>${['area', 'fern', 'bedarf', 'sev', 'halt', 'dedup', 'night'].map(k => `<li>${t(`me.scope.${k}`)}</li>`).join('')}</ul><p class="note" style="margin-top:8px">${esc(D.meta.methode)}</p></div>`)}
        ${sec('limits', t('me.h.limits'), `<div class="prose"><ul>${['plan', 'gap', 'flexi', 'census', 'radius', 'border', 'school', 'overlap'].map(k => `<li>${t(`me.lim.${k}`)}</li>`).join('')}</ul></div>`)}
        <section id="m-repeat" style="scroll-margin-top:80px">${card({ id: 'zu-mehrfach', title: t('me.h.repeat'), body: repeats() })}</section>
        ${sec('repro', t('me.h.repro'), `<div class="prose"><p>${t('me.repro.intro')}</p></div>
          <div class="code" style="margin-top:10px"><span class="c"># 1 ${t('me.repro.c1')}</span>
python -m ingomob.cli gtfs-extract --zip data/external/&lt;DELFI&gt;.zip
<span class="c"># 2 ${t('me.repro.c2')}</span>
python -m ingomob.cli einwohner --zensus &lt;Zensus2022_Bevoelkerungszahl.zip&gt; --grenzen &lt;Shapefile_Zensus2022.zip&gt;
<span class="c"># 3 ${t('me.repro.c3')}</span>
python -m ingomob.cli transit --gtfs data/external/gtfs_vgi
<span class="c"># 4 ${t('me.repro.c4')}</span>
python -m pytest -q &amp;&amp; python scripts/qa_snapshot.py
<span class="c"># 5 ${t('me.repro.c5')}</span>
python -m ingomob.cli serve</div>
          <p class="note" style="margin-top:8px">${t('me.repro.note')} <a href="${href('pipeline')}">${t('nav.pipeline')} →</a></p>`)}
        ${sec('dq', t('me.h.dq'), `<div class="prose"><p>${t('me.dq.p1')}</p><ul>${['kinds', 'notexec', 'score', 'cal'].map(k => `<li>${t(`me.dq.${k}`)}</li>`).join('')}</ul></div>
          <p style="margin-top:10px"><a class="btn sm" href="${href('datenqualitaet')}">${icon('shield', 'sm')}${t('nav.datenqualitaet')}</a> <a class="btn sm" href="${REPO}/blob/main/docs/pruefregeln.md" target="_blank" rel="noopener">${icon('file', 'sm')}${t('me.dq.doc')}</a></p>`)}
        ${sec('scen', t('me.h.scen'), `<div class="prose"><p>${t('me.scen.p1')}</p><ul>${['base', 'trips', 'stop', 'cost', 'check'].map(k => `<li>${t(`me.scen.${k}`)}</li>`).join('')}</ul></div>
          <p style="margin-top:10px"><a class="btn sm" href="${href('szenario')}">${icon('sliders', 'sm')}${t('me.scen.open')}</a> <a class="btn sm" href="${REPO}/blob/main/docs/simulation_engine.md" target="_blank" rel="noopener">${icon('file', 'sm')}${t('me.scen.doc')}</a> ${dtype('szen')}${dtype('ann')}</p>`)}
        ${sec('sim', t('me.h.sim'), `${callout(t('me.sim.text'), 'warn', 'flask')}<p style="margin-top:10px"><a class="btn sm" href="methodik.html">${icon('external', 'sm')}${t('me.sim.open')}</a> ${dtype('sim')}</p>`)}
      </div>
    </div>`;
  root.querySelectorAll('[data-anchor]').forEach(a => a.addEventListener('click', ev => {
    ev.preventDefault();
    document.querySelector(a.getAttribute('href')).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}
