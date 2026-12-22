// Reporting Engine, layer 5: report templates.
// buildReport(config, sources) turns validated metrics into a language-neutral
// report model: typed values (number + format), i18n keys for every text,
// chart data and tables with raw values. The same model feeds the preview,
// the print layout and the CSV/JSON exports, so all outputs show identical numbers.
import * as M from './metrics.js';
import { boundaryCredit } from './credit.js';
import { evaluateRules, V } from './rules.js';
import { REPORT_FORMAT, REPORT_VERSION, typeById } from './config.js';

const kr = k => ({ t: 'kreis', v: k });
const txt = v => ({ t: 'text', v });
const key = v => ({ t: 'key', v });
// key label with a traffic-day placeholder {day}, resolved by the formatter
const dayKey = (v, day) => ({ t: 'key', v, vars: { day: { t: 'day', v: day } } });

// KPI card: label key, typed value, optional context (key + vars), data type badge(s)
const kpi = (id, value, { ctx = null, dt = [], ico = 'bars', tone = '' } = {}) => ({ id, value, ctx, dt, ico, tone });

// Sources actually used by the report: the export's source list without the
// map-tile credit (reports contain no map tiles), the OSM path network of the
// walking model, and the data-quality run. Census, DELFI and VG250 credits of
// the accessibility batch are already contained in the export's list.
function sourcesOf(o, acc, dq) {
  const s = ((o.meta && o.meta.quellen) || []).filter(q => !/^Kartenhintergrund/i.test(q));
  if (s.some(q => /VG250/.test(q))) s.push(boundaryCredit);
  if (acc && acc.meta) {
    const osm = (acc.meta.attribution || []).find(a => /OpenStreetMap/.test(a));
    // own entries are language-neutral (i18n key + values); export citations keep their original wording
    if (osm) s.push({ key: 'rep.src.osm', vars: { src: V.text(osm), date: V.date(acc.meta.osm_snapshot), run: V.text((acc.meta.run && acc.meta.run.id) || null) } });
  }
  if (dq && dq.meta) s.push({ key: 'rep.src.dq', vars: { run: V.text(dq.meta.run_id || null), catalog: V.text(dq.meta.catalog_version || null) } });
  return s;
}

function districtTable(o) {
  const rows = (o.kreise || []).map(k => {
    const m = M.districtMetrics(o, k.kreis);
    return {
      kreis: k.kreis, popZensus: m.popZensus, popOfficial: m.popOfficial, halts: m.halts, defizit: m.classes.defizit,
      depW: m.dep.werktag, depSa: m.dep.samstag, depSo: m.dep.sonntag, per1000W: m.per1000.werktag, per1000WOfficial: M.per1000(m.dep.werktag, m.popOfficial),
      sunRatio: m.ratio.sonntag, adequate: m.adequate, without: m.without, servedSo: m.served.sonntag,
    };
  });
  return {
    id: 'districts', title: 'rep.tbl.districts',
    columns: [
      { key: 'kreis', label: 'rep.col.kreis', f: 'kreis' }, { key: 'popZensus', label: 'rep.col.popZensus', f: 'n' },
      { key: 'popOfficial', label: 'rep.col.popOfficial', f: 'n' }, { key: 'halts', label: 'rep.col.halts', f: 'n' },
      { key: 'defizit', label: 'rep.col.defizit', f: 'n' }, { key: 'depW', label: 'rep.col.depW', f: 'n' },
      { key: 'depSa', label: 'rep.col.depSa', f: 'n' }, { key: 'depSo', label: 'rep.col.depSo', f: 'n' },
      { key: 'per1000W', label: 'rep.col.per1000W', f: 'n1' }, { key: 'per1000WOfficial', label: 'rep.col.per1000WOfficial', f: 'n1' }, { key: 'sunRatio', label: 'rep.col.sunRatio', f: 'pct' },
      { key: 'adequate', label: 'rep.col.adequate', f: 'pct' }, { key: 'without', label: 'rep.col.without', f: 'n' },
      { key: 'servedSo', label: 'rep.col.servedSo', f: 'pct' },
    ],
    rows,
  };
}

function rankingTable(o, k, day, { limit = 0, id = 'ranking', title = 'rep.tbl.ranking' } = {}) {
  let rows = M.municipalityRanking(o, k, day);
  if (limit) rows = rows.every(r => r.adequate !== null) ? rows.slice(0, limit) : [];
  return {
    id, title, day,
    columns: [
      { key: 'gemeinde', label: 'rep.col.gemeinde', f: 'text' }, ...(k ? [] : [{ key: 'kreis', label: 'rep.col.kreis', f: 'kreis' }]),
      { key: 'einwohner', label: 'rep.col.popZensus', f: 'n' }, { key: 'adequate', label: 'rep.col.adequate', f: 'pct' },
      { key: 'deltaRegion', label: 'rep.col.deltaRegion', f: 'pp' }, { key: 'without', label: 'rep.col.without', f: 'n' },
      { key: 'served', label: 'rep.col.servedDay', f: 'pct', day }, { key: 'dep', label: 'rep.col.depDay', f: 'n', day },
      { key: 'per1000', label: 'rep.col.per1000Day', f: 'n1', day }, { key: 'meets80', label: 'rep.col.meets80', f: 'bool' },
    ],
    rows,
  };
}

function dqTable(dq) {
  return {
    id: 'dq', title: 'rep.tbl.dq',
    columns: [{ key: 'id', label: 'rep.col.rule', f: 'text' }, { key: 'title', label: 'rep.col.ruleTitle', f: 'i18nText' },
      { key: 'kind', label: 'rep.col.kind', f: 'dqKind' }, { key: 'severity', label: 'rep.col.severity', f: 'dqSev' }, { key: 'findings', label: 'rep.col.findings', f: 'n' }],
    rows: dq.withFindings.filter(r => r.severity !== 'info').map(r => ({ id: r.id, title: r.title, kind: r.kind, severity: r.severity, findings: r.findings })),
  };
}

function dayChart(id, title, m) {
  return { id, title, kind: 'dayBars', unit: 'n', items: M.DAYS.map(d => ({ label: { t: 'day', v: d }, value: m.dep[d], day: d })) };
}

function walkKpi(walk, day) {
  if (!walk) return kpi('walk', V.text(null), { ctx: { key: 'rep.kpi.walk.none' }, dt: ['mod'], ico: 'users' });
  return kpi('walk', { v: [walk.lower, walk.upper], f: 'pctRange' }, {
    ctx: { key: 'rep.kpi.walk.ctx', vars: { day: { v: day, f: 'day' }, unres: V.pct(walk.unresolvedShare) } }, dt: ['mod'], ico: 'users',
  });
}

// ---- templates -------------------------------------------------------------

function management(cfg, { o, acc, dq }) {
  const m = M.regionMetrics(o);
  const dqs = M.dqSummary(dq);
  const walk = M.walkAccess(acc, { level: 'vgi', day: cfg.day });
  const ds = (o.kreise || []).map(k => M.districtMetrics(o, k.kreis));
  // Never claim an extreme when a district is missing from the comparison.
  const comparable = ds.length > 0 && ds.every(d => d.adequate !== null && d.ratio.sonntag !== null);
  const low = comparable && ds.reduce((a, d) => d.adequate < a.adequate ? d : a);
  const high = comparable && ds.reduce((a, d) => d.adequate > a.adequate ? d : a);
  const lowSun = comparable && ds.reduce((a, d) => d.ratio.sonntag < a.ratio.sonntag ? d : a);
  const ranking = M.municipalityRanking(o, '', cfg.day);
  const day = cfg.day;
  return {
    scope: { level: 'region', key: 'vgi', name: key('rep.scope.vgi') }, m, walk, dq: dqs,
    kpis: [
      kpi('adequate', V.pct(m.adequate), { ctx: { key: 'rep.kpi.adequate.ctx', vars: { mild: V.pct(m.adequateMild) } }, dt: ['mod'], ico: 'target' }),
      kpi('without', V.n(m.without), { ctx: { key: 'rep.kpi.without.ctx', vars: { pop: V.n(m.popZensus) } }, dt: ['mod'], ico: 'userX', tone: 'warn' }),
      kpi('depDay', V.n(m.dep[day]), { ctx: { key: 'rep.kpi.depDay.ctx', vars: { day: { v: day, f: 'day' }, lines: V.n(m.lines[day]) } }, dt: ['soll'], ico: 'bus' }),
      kpi('sunRatio', V.pct(m.ratio.sonntag), { ctx: { key: 'rep.kpi.sunRatio.ctx', vars: { sa: V.pct(m.ratio.samstag) } }, dt: ['soll', 'abg'], ico: 'calendar' }),
      kpi('deficit', V.n(m.classes.defizit), { ctx: { key: 'rep.kpi.deficit.ctx', vars: { under: V.n(m.classes.unter_grenzwert), none: V.n(m.classes.keine_abfahrt), halts: V.n(m.halts) } }, dt: ['abg'], ico: 'pin' }),
      walkKpi(walk, day),
    ],
    summary: [
      { key: 'rep.mg.s1', vars: { pop: V.n(m.popZensus), n: V.n(m.municipalities), adequate: V.pct(m.adequate), without: V.n(m.without) } },
      { key: 'rep.mg.s2', vars: { w: V.n(m.dep.werktag), sa: V.n(m.dep.samstag), so: V.n(m.dep.sonntag), ratio: V.pct(m.ratio.sonntag), servedW: V.pct(m.served.werktag), servedSo: V.pct(m.served.sonntag) } },
      !comparable ? { key: 'rep.incomplete.comparison', vars: {} } : { key: 'rep.mg.s3', vars: { high: { v: high.key, f: 'kreis' }, highQ: V.pct(high.adequate), low: { v: low.key, f: 'kreis' }, lowQ: V.pct(low.adequate), sun: { v: lowSun.key, f: 'kreis' }, sunR: V.pct(lowSun.ratio.sonntag) } },
      ...(dqs ? [{ key: 'rep.mg.s4', vars: { rules: V.n(dqs.rules), passed: V.n(dqs.counts.passed), findings: V.n(dqs.counts.findings), nx: V.n(dqs.counts.not_executable), crit: V.n(dqs.critical.length) } }] : []),
    ],
    charts: [
      { id: 'districtDays', title: 'rep.ch.districtDays', kind: 'groupedBars', unit: 'n', series: M.DAYS, groups: ds.map(d => ({ label: kr(d.key), values: M.DAYS.map(x => d.dep[x]) })) },
      { id: 'districtAdequate', title: 'rep.ch.districtAdequate', kind: 'hbars', unit: 'pct', max: 100, ref: { value: m.adequate, label: key('rep.scope.vgi') }, items: ds.map(d => ({ label: kr(d.key), value: d.adequate })) },
      { id: 'servedDays', title: 'rep.ch.servedDays', kind: 'hbars', unit: 'pct', max: 100, items: M.DAYS.map(d => ({ label: { t: 'day', v: d }, value: m.served[d], day: d })) },
    ],
    tables: [districtTable(o), rankingTable(o, '', day, { limit: 10, id: 'lowest', title: 'rep.tbl.lowest' }), ...(dqs ? [dqTable(dqs)] : [])],
    notes: [{ key: 'rep.mg.basisNote', vars: {} }],
    rules: { m, ranking, dq: dqs, walk },
  };
}

function district(cfg, { o, acc }) {
  const m = M.districtMetrics(o, cfg.kreis);
  const region = M.regionMetrics(o);
  const walk = M.walkAccess(acc, { level: 'district', key: cfg.kreis, day: cfg.day });
  const walkR = M.walkAccess(acc, { level: 'vgi', day: cfg.day });
  const ranking = M.municipalityRanking(o, cfg.kreis, cfg.day);
  const day = cfg.day;
  const gapsComplete = ranking.length > 0 && ranking.every(r => r.without !== null);
  const gaps = !gapsComplete ? [] : ranking.filter(r => r.without > 0).sort((a, b) => b.without - a.without).slice(0, 8);
  const cmpRow = (id, f, a, b) => ({ metric: key(`rep.cmp.${id}`), own: { v: a, f }, region: { v: b, f }, diff: f === 'pct' ? V.pp(M.ppDiff(a, b)) : V.text(null) });
  // an independent city is one municipality: no municipality ranking, gaps are shown at stop level
  const city = cfg.kreis === M.CITY;
  const cityAgs = city ? ranking[0]?.ags : null;
  return {
    titleKey: city ? 'rep.type.kreis.city' : 'rep.type.kreis.t',
    scope: { level: 'district', key: cfg.kreis, name: kr(cfg.kreis) }, m, walk,
    kpis: [
      kpi('pop', V.n(m.popZensus), { ctx: city ? { key: 'rep.kpi.pop.ctxCity', vars: { official: V.n(m.popOfficial), date: V.date(m.popOfficialDate) } }
        : { key: 'rep.kpi.pop.ctx', vars: { official: V.n(m.popOfficial), date: V.date(m.popOfficialDate), n: V.n(m.municipalities) } }, dt: ['mess'], ico: 'users' }),
      kpi('adequate', V.pct(m.adequate), { ctx: { key: 'rep.kpi.adequateCmp.ctx', vars: { diff: V.pp(M.ppDiff(m.adequate, region.adequate)), region: V.pct(region.adequate) } }, dt: ['mod'], ico: 'target' }),
      kpi('without', V.n(m.without), { ctx: city ? { key: 'rep.kpi.withoutCity.ctx', vars: { share: V.pct(M.share(m.without, m.popZensus)) } }
        : { key: 'rep.kpi.withoutK.ctx', vars: { below: V.n(m.below80), n: V.n(m.municipalities) } }, dt: ['mod'], ico: 'userX', tone: 'warn' }),
      kpi('depDay', V.n(m.dep[day]), { ctx: { key: 'rep.kpi.depDay.ctx', vars: { day: { v: day, f: 'day' }, lines: V.n(m.lines[day]) } }, dt: ['soll'], ico: 'bus' }),
      kpi('per1000', V.n1(m.per1000[day]), { ctx: { key: 'rep.kpi.per1000.ctx', vars: { day: { v: day, f: 'day' }, region: V.n1(region.per1000[day]) } }, dt: ['soll', 'abg'], ico: 'bars' }),
      kpi('deficit', V.n(m.classes.defizit), { ctx: { key: 'rep.kpi.deficit.ctx', vars: { under: V.n(m.classes.unter_grenzwert), none: V.n(m.classes.keine_abfahrt), halts: V.n(m.halts) } }, dt: ['abg'], ico: 'pin' }),
    ],
    summary: [
      { key: city ? 'rep.kr.s1City' : 'rep.kr.s1', vars: { name: { v: cfg.kreis, f: 'kreis' }, pop: V.n(m.popZensus), n: V.n(m.municipalities), halts: V.n(m.halts), w: V.n(m.dep.werktag), per: V.n1(m.per1000.werktag), perR: V.n1(region.per1000.werktag) } },
      { key: 'rep.kr.s2', vars: { adequate: V.pct(m.adequate), region: V.pct(region.adequate), diff: V.pp(M.ppDiff(m.adequate, region.adequate)), without: V.n(m.without) } },
      { key: 'rep.kr.s3', vars: { sa: V.pct(m.ratio.samstag), so: V.pct(m.ratio.sonntag), soR: V.pct(region.ratio.sonntag), servedSo: V.pct(m.served.sonntag), noSun: V.n(m.noSunday) } },
      city ? { key: 'rep.kr.s4City', vars: { name: { v: cfg.kreis, f: 'kreis' }, under: V.n(m.classes.unter_grenzwert), none: V.n(m.classes.keine_abfahrt), halts: V.n(m.halts) } }
        : !gapsComplete || m.below80 === null ? { key: 'rep.incomplete.comparison', vars: {} }
        : { key: 'rep.kr.s4', vars: { below: V.n(m.below80), n: V.n(m.municipalities), top: V.list(gaps.slice(0, 3).map(g => g.gemeinde)) } },
    ],
    charts: [
      dayChart('days', 'rep.ch.days', m),
      city ? { id: 'servedDays', title: 'rep.ch.servedDays', kind: 'hbars', unit: 'pct', max: 100, items: M.DAYS.map(d => ({ label: { t: 'day', v: d }, value: m.served[d], day: d })) }
        : { id: 'ranking', title: 'rep.ch.ranking', kind: 'hbars', unit: 'pct', max: 100, ref: { value: region.adequate, label: key('rep.scope.vgi') }, items: ranking.map(r => ({ label: txt(r.gemeinde), value: r.adequate })) },
    ],
    tables: [
      { id: 'compare', title: 'rep.tbl.compareRegion', columns: [{ key: 'metric', label: 'rep.col.metric', f: 'label' }, { key: 'own', label: 'rep.col.own', f: 'typed' }, { key: 'region', label: 'rep.col.region', f: 'typed' }, { key: 'diff', label: 'rep.col.diff', f: 'typed' }],
        rows: [cmpRow('adequate', 'pct', m.adequate, region.adequate), cmpRow('covered', 'pct', m.covered, region.covered),
          ...M.DAYS.map(d => cmpRow(`served_${d}`, 'pct', m.served[d], region.served[d])),
          cmpRow('per1000_werktag', 'n1', m.per1000.werktag, region.per1000.werktag), cmpRow('per1000_sonntag', 'n1', m.per1000.sonntag, region.per1000.sonntag),
          cmpRow('sunRatio', 'pct', m.ratio.sonntag, region.ratio.sonntag),
          { ...cmpRow('walkLower', 'pct', walk && walk.lower, walkR && walkR.lower), metric: dayKey('rep.cmp.walkLower', day) }, { ...cmpRow('walkUpper', 'pct', walk && walk.upper, walkR && walkR.upper), metric: dayKey('rep.cmp.walkUpper', day) }] },
      ...(city ? [{ id: 'stops', title: 'rep.tbl.weakStops', columns: [{ key: 'name', label: 'rep.col.halt', f: 'text' }, { key: 'klasse', label: 'rep.col.klasse', f: 'klasse' }, { key: 'werktag', label: 'rep.col.depW', f: 'n' }, { key: 'samstag', label: 'rep.col.depSa', f: 'n' }, { key: 'sonntag', label: 'rep.col.depSo', f: 'n' }], rows: M.weakestStops(o, cityAgs, 10) }]
        : [rankingTable(o, cfg.kreis, day),
          { id: 'gaps', title: 'rep.tbl.gaps', columns: [{ key: 'gemeinde', label: 'rep.col.gemeinde', f: 'text' }, { key: 'without', label: 'rep.col.without', f: 'n' }, { key: 'einwohner', label: 'rep.col.popZensus', f: 'n' }, { key: 'adequate', label: 'rep.col.adequate', f: 'pct' }], rows: gaps }]),
    ],
    notes: city ? [] : [{ key: 'rep.kr.recon', vars: { halts: V.n(m.halts), haltsG: V.n(m.municipalSum.halts), dep: V.n(m.dep.werktag), depG: V.n(m.municipalSum.dep.werktag) } }],
    rules: { m, ranking, parent: { ...region, name: 'VGI' }, walk },
  };
}

function municipality(cfg, { o, acc }) {
  const m = M.municipalityMetrics(o, cfg.ags);
  const k = M.districtMetrics(o, m.kreis);
  const region = M.regionMetrics(o);
  const walk = M.walkAccess(acc, { level: 'municipality', key: cfg.ags, day: cfg.day });
  const walkK = M.walkAccess(acc, { level: 'district', key: m.kreis, day: cfg.day });
  const walkR = M.walkAccess(acc, { level: 'vgi', day: cfg.day });
  const day = cfg.day;
  const row = (id, f, a, b, c) => ({ metric: key(`rep.cmp.${id}`), own: { v: a, f }, kreis: { v: b, f }, region: { v: c, f } });
  return {
    scope: { level: 'municipality', key: cfg.ags, name: txt(m.name), kreis: m.kreis }, m, walk,
    kpis: [
      kpi('popG', V.n(m.popZensus), { ctx: { key: 'rep.kpi.popG.ctx', vars: { kreis: { v: m.kreis, f: 'kreis' } } }, dt: ['mess'], ico: 'users' }),
      kpi('adequate', V.pct(m.adequate), { ctx: { key: 'rep.kpi.adequateG.ctx', vars: { covered: V.pct(m.covered), kreis: V.pct(k.adequate) } }, dt: ['mod'], ico: 'target', tone: m.meets80 === false ? 'warn' : '' }),
      kpi('haltsG', V.n(m.halts), { ctx: { key: 'rep.kpi.haltsG.ctx', vars: { under: V.n(m.classes.unter_grenzwert), none: V.n(m.classes.keine_abfahrt) } }, dt: ['soll', 'abg'], ico: 'pin' }),
      kpi('depW', V.n(m.dep.werktag), { ctx: { key: 'rep.kpi.depW.ctx', vars: { sa: V.n(m.dep.samstag), so: V.n(m.dep.sonntag) } }, dt: ['soll'], ico: 'bus' }),
      kpi('per1000', V.n1(m.per1000[day]), { ctx: { key: 'rep.kpi.per1000.ctx', vars: { day: { v: day, f: 'day' }, region: V.n1(region.per1000[day]) } }, dt: ['soll', 'abg'], ico: 'bars' }),
      walkKpi(walk, day),
    ],
    summary: [
      { key: 'rep.gm.s1', vars: { name: V.text(m.name), kreis: { v: m.kreis, f: 'kreis' }, pop: V.n(m.popZensus), halts: V.n(m.halts), lines: V.n(m.lines.werktag) } },
      { key: m.meets80 === null ? 'rep.gm.s2unknown' : m.meets80 ? 'rep.gm.s2ok' : 'rep.gm.s2no', vars: { adequate: V.pct(m.adequate), covered: V.pct(m.covered), without: V.n(m.without), kreisQ: V.pct(k.adequate), region: V.pct(region.adequate) } },
      { key: 'rep.gm.s3', vars: { w: V.n(m.dep.werktag), sa: V.n(m.dep.samstag), so: V.n(m.dep.sonntag), servedSo: V.pct(m.served.sonntag), servedW: V.pct(m.served.werktag) } },
      walk ? { key: 'rep.gm.s4', vars: { lo: V.pct(walk.lower), hi: V.pct(walk.upper), unres: V.n(walk.unresolved), day: { v: day, f: 'day' } } } : { key: 'rep.gm.s4none', vars: {} },
    ],
    charts: [
      { id: 'cmpAdequate', title: 'rep.ch.cmpAdequate', kind: 'hbars', unit: 'pct', max: 100, items: [{ label: txt(m.name), value: m.adequate, strong: true }, { label: kr(m.kreis), value: k.adequate }, { label: key('rep.scope.vgi'), value: region.adequate }] },
      { id: 'servedDays', title: 'rep.ch.servedDaysG', kind: 'hbars', unit: 'pct', max: 100, items: M.DAYS.map(d => ({ label: { t: 'day', v: d }, value: m.served[d], day: d })) },
      dayChart('days', 'rep.ch.days', m),
    ],
    tables: [
      { id: 'compare', title: 'rep.tbl.compareAll', columns: [{ key: 'metric', label: 'rep.col.metric', f: 'label' }, { key: 'own', label: 'rep.col.own', f: 'typed' }, { key: 'kreis', label: 'rep.col.kreisCmp', f: 'typed' }, { key: 'region', label: 'rep.col.region', f: 'typed' }],
        rows: [row('adequate', 'pct', m.adequate, k.adequate, region.adequate), row('covered', 'pct', m.covered, k.covered, region.covered),
          ...M.DAYS.map(d => row(`served_${d}`, 'pct', m.served[d], k.served[d], region.served[d])),
          ...M.DAYS.map(d => row(`per1000_${d}`, 'n1', m.per1000[d], k.per1000[d], region.per1000[d])),
          { ...row('walkLower', 'pct', walk && walk.lower, walkK && walkK.lower, walkR && walkR.lower), metric: dayKey('rep.cmp.walkLower', day) }, { ...row('walkUpper', 'pct', walk && walk.upper, walkK && walkK.upper, walkR && walkR.upper), metric: dayKey('rep.cmp.walkUpper', day) }] },
      { id: 'stops', title: 'rep.tbl.weakStops', columns: [{ key: 'name', label: 'rep.col.halt', f: 'text' }, { key: 'klasse', label: 'rep.col.klasse', f: 'klasse' }, { key: 'werktag', label: 'rep.col.depW', f: 'n' }, { key: 'samstag', label: 'rep.col.depSa', f: 'n' }, { key: 'sonntag', label: 'rep.col.depSo', f: 'n' }], rows: M.weakestStops(o, cfg.ags, 8) },
    ],
    rules: { m, parent: { ...k, name: k.name }, walk },
  };
}

const TEMPLATES = { management, kreis: district, gemeinde: municipality };

export function buildReport(cfg, src, { now = new Date() } = {}) {
  if (!src || !src.o) throw new Error('report: timetable export missing');
  const t = typeById(cfg.type);
  if (!t || t.status !== 'live' || !TEMPLATES[cfg.type]) throw new Error(`report: type not available: ${cfg.type}`);
  const body = TEMPLATES[cfg.type](cfg, src);
  const missing = [];
  if (!src.acc) missing.push('acc');
  if (!body.dq && cfg.type === 'management') missing.push('dq');
  const { rules, m, walk, dq, ...rest } = body;
  // Only explain affected indicators. No implicit imputation in prose or exports.
  const warnings = [];
  const departureMessages = {
    partial: 'rep.state.partial', unknown: 'rep.state.unknown', not_applicable: 'rep.state.not_applicable',
  };
  for (const day of M.DAYS) {
    const stat = m.status.departures[day];
    if (stat.state !== 'complete') warnings.push({
      key: departureMessages[stat.state],
      vars: { day: { v: day, f: 'day' }, known: V.n(stat.known), missing: V.n(stat.missing),
        n: V.n(stat.known + stat.missing), subtotal: V.n(stat.subtotal ?? null) },
    });
  }
  if (m.status.population === 'unknown') warnings.push({ key: 'rep.population.unknown' });
  if (m.status.population === 'not_applicable') warnings.push({ key: 'rep.population.not_applicable' });
  if (m.dep.werktag === 0) warnings.push({ key: 'rep.ratio.na' });
  if (m.groupStatus && Object.values(m.groupStatus).some(x => x.state !== 'complete')) {
    warnings.push({ key: 'rep.incomplete.comparison' });
  }
  if (src.acc && (!walk || [walk.notComputable, walk.edgeCritical, walk.unreachable].some(v => v === null))) {
    warnings.push({ key: 'rep.incomplete.walk' });
  }
  if ([m.adequate, m.without, m.covered, m.classes.defizit, ...Object.values(m.served)].some(v => v === null)
      || m.meets80 === null || rules.ranking?.some(r => r.adequate === null || r.without === null)) {
    warnings.push({ key: 'rep.incomplete.values' });
  }
  rest.notes = [...warnings.map(n => ({ ...n, warning: true })), ...(rest.notes || [])];
  // Statements with an unavailable fact would read as a claim about a missing value.
  rest.summary = rest.summary.filter(x => Object.values(x.vars).every(v => v.v != null));
  const stands = M.dataStands(src.o, src.acc, src.dq);
  if (cfg.type === 'gemeinde' && cfg.ags === '09186152' && stands.referenceDays.werktag === '2026-12-01') {
    rest.summary.unshift({ key: 'rep.gm.historical664', vars: {} });
  }
  return {
    format: REPORT_FORMAT, version: REPORT_VERSION, type: cfg.type, icon: t.icon, titleKey: body.titleKey || `rep.type.${cfg.type}.t`,
    config: { ...cfg }, created: now.toISOString(),
    stands, missing,
    ...rest,
    recommendations: evaluateRules(rules),
    sources: sourcesOf(src.o, src.acc, src.dq),
    limits: ['rep.lim.soll', 'rep.lim.stichtag', 'rep.lim.repeat', 'rep.lim.flexi', 'rep.lim.model', 'rep.lim.pop', 'rep.lim.walk', 'rep.lim.rec', ...(cfg.type === 'management' ? ['rep.lim.dq'] : [])],
    // the raw metrics behind the report, for the JSON export and tests
    metrics: { scope: m, walk: walk || null, ...(dq ? { dq: { counts: dq.counts, rules: dq.rules, critical: dq.critical.map(r => r.id) } } : {}) },
  };
}
