// Ingobility 3.0: static product entry page (dashboard/start/) and regional map graphics.
//
// Every number on the page comes from the committed exports (oepnv.json, acc/acc.json) or is
// computed here with the browser simulation engine on the committed simulator package, so the
// page shows real, current project figures and works without JavaScript in the browser.
//
//   node scripts/build_landing.mjs           write dashboard/start/{index,en}.html and the SVGs
//   node scripts/build_landing.mjs --check   exit 1 if the committed files differ (used by tests)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../dashboard/assets/js/sim/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'dashboard');
const rd = f => JSON.parse(fs.readFileSync(path.join(DASH, f), 'utf-8'));
const D = rd('oepnv.json');
const ACC = rd('acc/acc.json');
const SIM = rd('sim/ingobility_sim.json');
const GEO = rd(D.meta.gemeindegrenzen);
const MODS = rd('assets/modules.json');
const REPO = 'https://github.com/vxx2207/ingolstadt-mobility-intelligence';

// ------------------------------------------------------------------ figures
const nf = (l, d = 0) => new Intl.NumberFormat(l === 'de' ? 'de-DE' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const num = (l, v, d = 0) => nf(l, d).format(v);
const pct = (l, v, d = 1) => (l === 'de' ? `${num(l, v, d)} %` : `${num(l, v, d)}%`);
const dt = (l, iso) => { const [y, m, d] = iso.slice(0, 10).split('-'); return l === 'de' ? `${d}.${m}.${y}` : `${d} ${['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m]} ${y}`; };

const K = D.kpis, EW = D.einwohner;
const stich = Object.fromEntries(D.meta.stichtage.map(s => [s.day_type, s.service_date.slice(0, 10)]));
const feedExport = (D.meta.quellen[0].match(/Export (\d{2})\.(\d{2})\.(\d{4})/) || []).slice(1).reverse().join('-');
const accV = ACC.areas.find(r => r.level === 'vgi' && r.day_type === 'werktag');
const F = {
  ew: EW.einwohner_zensus, gem: EW.gemeinden, halts: K.n_halts, lines: K.n_lines_werktag,
  cells: ACC.meta.cells, depW: K.dep_werktag, depSo: K.dep_sonntag,
  quote: EW.anteil_ausreichend_pct_nvp, ohne: EW.ohne_ausreichende_haltestelle_nvp,
  bedW: EW.anteil_bedient_pct_werktag, bedSo: EW.anteil_bedient_pct_sonntag,
  g80: EW.gemeinden_unter_80pct_erschlossen_nvp,
  walk: (100 * accV.ok_75_10) / accV.population, air: (100 * accV.air_750) / accV.population,
  feedExport, census: EW.stichtag, osm: ACC.meta.osm_snapshot, stichW: stich.werktag, built: D.meta.erzeugt.slice(0, 10),
  version: MODS.version,
};
F.sunShare = (100 * F.depSo) / F.depW;

// case studies: the same engine and package as the simulator page
const ctx = E.prepare(SIM);
const T = E.totals(ctx);
const cases = SIM.cases.map(c => {
  const ev = E.evaluate(ctx, { measures: c.measures });
  if (c.day === 'sonntag') {
    const ki = SIM.kreise.indexOf(c.kreis);
    return { id: c.id, line: c.line, trips: Object.values(ev.res.addTrips).reduce((a, b) => a + b, 0), base: (100 * ev.sonntag.base.k[ki]) / T.k[ki], scen: (100 * ev.sonntag.scen.k[ki]) / T.k[ki], newly: ev.sonntag.newly.ew, kreis: c.kreis };
  }
  const gi = SIM.gemeinden.indexOf(c.ags);
  return { id: c.id, line: c.line, trips: Object.values(ev.res.addTrips).reduce((a, b) => a + b, 0), base: (100 * ev.adequate.base.g[gi]) / T.g[gi], scen: (100 * ev.adequate.scen.g[gi]) / T.g[gi], newly: ev.adequate.newly.g[gi], gemeinde: c.gemeinde };
});

// ------------------------------------------------------------------ map graphics (real geometry)
const rings = [];
for (const f of GEO.features) {
  const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  polys.forEach(p => rings.push({ ags: f.properties.ags, name: f.properties.gemeinde, ring: p[0] }));
}
let lo0 = 99, lo1 = -99, la0 = 99, la1 = -99;
rings.forEach(r => r.ring.forEach(([x, y]) => { lo0 = Math.min(lo0, x); lo1 = Math.max(lo1, x); la0 = Math.min(la0, y); la1 = Math.max(la1, y); }));
const kx = Math.cos(((la0 + la1) / 2) * Math.PI / 180);
const W = 1000, s = W / ((lo1 - lo0) * kx), H = Math.round((la1 - la0) * s), PAD = 12;
const P = ([lon, lat]) => [PAD + (lon - lo0) * kx * s, PAD + (la1 - lat) * s];
const VB = `0 0 ${W + 2 * PAD} ${H + 2 * PAD}`;
const r1 = v => Math.round(v * 10) / 10;
const r0 = v => Math.round(v);
function pathOf(ring) {
  const out = []; let last = null;
  for (const c of ring) { const [x, y] = P(c); if (last && Math.hypot(x - last[0], y - last[1]) < 2.4) continue; out.push(`${r0(x)} ${r0(y)}`); last = [x, y]; }
  return `M${out.join('L')}Z`;
}
const areaPaths = rings.map(r => ({ ...r, d: pathOf(r.ring) }));
const centroid = ring => { const p = ring.map(P); return [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length]; };
const TOWNS = ['Ingolstadt', 'Eichstätt', 'Neuburg a.d.Donau', 'Pfaffenhofen a.d.Ilm', 'Schrobenhausen', 'Beilngries'];
const halts = D.haltestellen.map(h => ({ ...h, xy: P([h.lon, h.lat]) }));
const KC = { erfuellt: '#0F6275', unter_grenzwert: '#B44B07', nur_bedarf: '#7C5CC4', keine_abfahrt: '#94A3B8' };

function svgLight() {
  // map preview: stops by service class, residents without adequate service as cells
  const seen = new Set();
  const cells = D.zellen_ohne.map(([lat, lon]) => { const [x, y] = P([lon, lat]); const k = `${r0(x - 1)} ${r0(y - 1)}`; if (seen.has(k)) return ''; seen.add(k); return `M${k}h2v2h-2z`; }).join('');
  const order = ['keine_abfahrt', 'nur_bedarf', 'erfuellt', 'unter_grenzwert'];
  const dots = order.map(k => `<g fill="${KC[k]}">${halts.filter(h => h.klasse_key === k).map(h => `<circle cx="${r0(h.xy[0])}" cy="${r0(h.xy[1])}" r="${k === 'keine_abfahrt' ? 1.6 : 2.3}"/>`).join('')}</g>`).join('');
  const labels = TOWNS.map(n => { const a = areaPaths.find(x => x.name === n); if (!a) return ''; const [x, y] = centroid(a.ring); return `<text x="${r1(x)}" y="${r1(y - 8)}">${n}</text>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}" role="img" aria-label="Haltestellen nach Bedienungsqualität und Einwohner ohne ausreichende Versorgung im VGI-Gebiet">
<g fill="#EEF4F6" stroke="#9FB3BE" stroke-width=".7" stroke-linejoin="round">${areaPaths.map(a => `<path d="${a.d}"${a.ags === '09161000' ? ' fill="#E1EDF0"' : ''}/>`).join('')}</g>
<path fill="#E8A87C" fill-opacity=".8" d="${cells}"/>
${dots}
<g font-family="Inter, Segoe UI, sans-serif" font-size="15" font-weight="600" fill="#0B192C" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="3.5">${labels}</g></svg>\n`;
}

// ------------------------------------------------------------------ page text
const TX = {
  de: {
    lang: 'de', other: 'en.html', otherLabel: 'EN', app: '../index.html',
    title: 'Ingobility · Mobility Intelligence & Decision Support für die Region Ingolstadt',
    desc: 'Analyseplattform für die datenbasierte Planung, Bewertung und Weiterentwicklung des öffentlichen Nahverkehrs in der Region Ingolstadt. Unabhängiges Projekt von Velat Isik.',
    skip: 'Zum Inhalt springen', nav: ['Plattform', 'Erkenntnisse', 'Fallstudien', 'Methodik'],
    eyebrow: 'ÖPNV-Analyse · Planung · Wirkungsanalyse',
    h1a: 'Mobilität ', h1b: 'datenbasiert', h1c: ' gestalten.',
    sub: 'Eine Analyseplattform für die datenbasierte Planung, Bewertung und Weiterentwicklung des öffentlichen Nahverkehrs in der Region Ingolstadt.',
    cta1: 'Analyseplattform entdecken', cta2: 'Geführte Demo starten',
    photo: 'Foto: Donau mit Neuem Schloss, Ingolstadt.', photoEdit: ' (Ausschnitt)',
    photoAlt: 'Die Donau in Ingolstadt mit dem Neuen Schloss am Ufer, Blick von der Konrad-Adenauer-Brücke',
    heroNote: `Karte: 68 Gemeinden des VGI-Gebiets und ${num('de', F.halts)} Haltestellen aus dem Sollfahrplan`,
    kpiH: 'Die Datenbasis', kpiS: `Datenstand: Sollfahrplan DELFI-Export ${dt('de', F.feedExport)} · Zensus ${dt('de', F.census)} · OpenStreetMap ${dt('de', F.osm)}`,
    kpis: [
      [num('de', F.ew), 'Einwohner', 'Zensus 2022, bewohnte 100-m-Zellen im VGI-Gebiet', 'Messwert'],
      [num('de', F.gem), 'Gemeinden', 'Stadt Ingolstadt und die Landkreise Eichstätt, Neuburg-Schrobenhausen, Pfaffenhofen a.d.Ilm', 'Gebiet'],
      [num('de', F.halts), 'Haltestellen im Sollfahrplan-Export', 'Haltestellen mit Linienverkehr im DELFI-Export für das VGI-Gebiet', 'Soll'],
      [num('de', F.lines), 'Linien am Werktag', `Linien mit mindestens einer Fahrt am Stichtag ${dt('de', F.stichW)}`, 'Soll'],
      [num('de', F.cells), 'Bewohnte Rasterzellen', 'Zensus-Gitter 100 m × 100 m, Grundlage der Erreichbarkeit', 'Messwert'],
      [num('de', F.depW), 'Haltestellenabfahrten am Werktag', `Abfahrten über alle Haltestellen am Stichtag ${dt('de', F.stichW)}`, 'Soll'],
    ],
    mapH: 'Die Region auf einen Blick', mapS: 'Jeder Punkt ist eine Haltestelle, eingestuft nach den Grenzwerten der bayerischen Leitlinie zur Nahverkehrsplanung. Orange Flächen sind 100-m-Zellen, deren Einwohner keine ausreichend bediente Haltestelle in Gehweite haben.',
    legend: ['Haltestelle ausreichend bedient', 'Haltestelle unter Grenzwert', 'ohne Abfahrt am Werktag', 'Einwohner ohne ausreichende Versorgung'],
    mapCta: 'Interaktive Karte öffnen', mapFoot: 'Modellwert, Werktag · Gemeindegrenzen VG250 © BKG · Zensus 2022',
    insH: 'Drei Erkenntnisse', insS: 'Aus den Daten abgeleitet, mit Methode und Grenzen dokumentiert.',
    ins: [
      ['Am Wochenende dünnt das Angebot stark aus', `Am Werktag wohnen ${pct('de', F.bedW)} der Einwohner im Einzugsbereich einer bedienten Haltestelle, am Sonntag ${pct('de', F.bedSo)}. Sonntags gibt es ${pct('de', F.sunShare)} der Werktagsabfahrten.`, 'Soll · Modell'],
      ['Versorgungslücken sind räumlich konzentriert', `${num('de', F.ohne)} Einwohner (${pct('de', 100 - F.quote)}) haben werktags keine ausreichend bediente Haltestelle in Gehweite. ${F.g80} von ${F.gem} Gemeinden sind zu weniger als 80 % erschlossen.`, 'Modell'],
      ['Der Fußweg ist länger als die Luftlinie', `${pct('de', F.air)} der Einwohner haben eine bediente Haltestelle in 750 m Luftlinie. Über das Fußwegenetz bestätigt in höchstens 10 Minuten erreichbar: ${pct('de', F.walk)}.`, 'Modell · OSM'],
    ],
    caseH: 'Fallstudien aus dem Szenario-Simulator', caseS: 'Hypothetische Maßnahmen auf echten Linien. Ergebnisse modelliert, keine Nachfrage- oder Betriebsprognose.',
    cases: c => c.id === 'nd_sonntag'
      ? ['Sonntagsverkehr im Landkreis Neuburg-Schrobenhausen', `${num('de', c.trips)} zusätzliche Sonntagsfahrten auf Linie ${c.line}, beide Richtungen.`, `${pct('de', c.base)} → ${pct('de', c.scen)}`, 'Sonntagserschließung im Landkreis', `+${num('de', c.newly)} Einwohner an einer sonntags bedienten Haltestelle`]
      : [`Taktverdichtung in ${c.gemeinde}`, `${num('de', c.trips)} zusätzliche Werktagsfahrten auf Linie ${c.line}.`, `${pct('de', c.base)} → ${pct('de', c.scen)}`, 'Versorgungsquote der Gemeinde', `+${num('de', c.newly)} Einwohner mit ausreichender Versorgung (vereinfachte Umlandregel, kein Nachweis von Fahrtenpaaren)`],
    caseCta: 'Im Simulator nachrechnen',
    useH: 'Was die Plattform abdeckt',
    uses: [
      ['abdeckung', 'Netz und Verkehrsangebot', 'Netzabdeckung, Linien, Haltestellen und Gemeinden nach Verkehrstag und Landkreis.'],
      ['erreichbarkeit', 'Erreichbarkeit', 'Fußwege zur Haltestelle über das OpenStreetMap-Netz für alle 68 Gemeinden.'],
      ['szenario', 'Planung und Szenarien', 'Taktverdichtung, Wochenendverkehr, neue Haltestellen und Betriebszeiten im Vorher-Nachher-Vergleich.'],
      ['echtzeit', 'Echtzeit-Monitoring', 'GTFS-Realtime auf Anforderung: Prognosen und gemeldete Ausfälle, getrennt von Ist-Zeiten.'],
      ['fahrplanaenderungen', 'Fahrplanänderungen', 'Vergleich von Fahrplanausgaben mit Lieferlücken als Verdachtsfall, nicht als Kürzung.'],
      ['datenqualitaet', 'Datenqualität', 'Prüfregelkatalog mit Befunden, Karte und lokalem Maßnahmenmanagement.'],
    ],
    roleH: 'Über das Projekt',
    role: `Ingobility ist ein unabhängiges Analyse- und Portfolio-Projekt von <b>Velat Isik</b>. Konzeption, Datenpipeline in Python, DuckDB und SQL, Analytik, Oberfläche und Tests stammen aus einer Hand. Alle Zahlen sind aus offenen Daten nachvollziehbar abgeleitet; Methode, Quellen und Grenzen sind dokumentiert.`,
    archH: 'Daten und Architektur',
    arch: [
      ['Quellen', 'DELFI-Sollfahrplan (GTFS), GTFS-Realtime, Zensus 2022 (100-m-Gitter), VG250, OpenStreetMap'],
      ['Verarbeitung', 'Python und DuckDB, SQL-Marts, reproduzierbare Exporte mit Prüfsummen'],
      ['Berechnung', 'Fußwegnetz auf GitHub Actions, Szenarien im Browser (Web Worker)'],
      ['Auslieferung', 'Statische Web-App ohne Backend auf GitHub Pages, Deutsch und Englisch'],
      ['Qualität', 'pytest, Node- und Playwright-Browser-Tests, Prüfregelkatalog'],
    ],
    gh: 'Repository auf GitHub', method: 'Methodik und Quellen',
    indep: 'Unabhängiges Analyseprojekt. Kein Produkt und keine Veröffentlichung des Verkehrsverbunds Großraum Ingolstadt (VGI). Es werden keine offiziellen Logos verwendet.',
    attrib: 'Fahrplandaten: DELFI e.V. (CC BY) · Zensus 2022: Statistische Ämter des Bundes und der Länder (dl-de/by-2-0) · Gemeindegrenzen: © BKG (dl-de/by-2-0) · Wegenetz: © OpenStreetMap-Mitwirkende (ODbL) · Titelfoto: DALIBRI, CC BY-SA 4.0, Wikimedia Commons, Ausschnitt angepasst',
    built: `Version ${F.version} · Daten erzeugt ${dt('de', F.built)}`,
    tag: { Messwert: 'Messwert', Gebiet: 'Gebiet', Soll: 'Soll' },
  },
  en: {
    lang: 'en', other: 'index.html', otherLabel: 'DE', app: '../index.html',
    title: 'Ingobility · Mobility Intelligence & Decision Support for the Ingolstadt region',
    desc: 'Analytics platform for data-driven planning, evaluation and development of public transport in the Ingolstadt region. Independent project by Velat Isik.',
    skip: 'Skip to content', nav: ['Platform', 'Insights', 'Case studies', 'Methodology'],
    eyebrow: 'Transit analytics · Planning · Impact analysis',
    h1a: 'Shaping mobility ', h1b: 'with data', h1c: '.',
    sub: 'An analytics platform for data-driven planning, evaluation and development of public transport in the Ingolstadt region.',
    cta1: 'Explore the platform', cta2: 'Start the guided demo',
    photo: 'Photo: the Danube with the New Castle, Ingolstadt.', photoEdit: ' (cropped)',
    photoAlt: 'The Danube in Ingolstadt with the New Castle on the bank, seen from the Konrad-Adenauer bridge',
    heroNote: `Map: 68 municipalities of the VGI area and ${num('en', F.halts)} stops from the planned timetable`,
    kpiH: 'The data basis', kpiS: `Data as of: DELFI timetable export ${dt('en', F.feedExport)} · Census ${dt('en', F.census)} · OpenStreetMap ${dt('en', F.osm)}`,
    kpis: [
      [num('en', F.ew), 'Residents', 'Census 2022, inhabited 100 m cells in the VGI area', 'Measured'],
      [num('en', F.gem), 'Municipalities', 'City of Ingolstadt and the districts of Eichstätt, Neuburg-Schrobenhausen, Pfaffenhofen a.d.Ilm', 'Area'],
      [num('en', F.halts), 'Stops in the timetable export', 'Stops with scheduled line service in the DELFI export for the VGI area', 'Planned'],
      [num('en', F.lines), 'Weekday lines', `Lines with at least one trip on the reference day ${dt('en', F.stichW)}`, 'Planned'],
      [num('en', F.cells), 'Inhabited grid cells', 'Census grid 100 m × 100 m, basis of the accessibility analysis', 'Measured'],
      [num('en', F.depW), 'Weekday stop departures', `Departures across all stops on the reference day ${dt('en', F.stichW)}`, 'Planned'],
    ],
    mapH: 'The region at a glance', mapS: 'Each point is a stop, classified by the thresholds of the Bavarian guideline for public transport planning. Orange areas are 100 m cells whose residents have no adequately served stop within walking distance.',
    legend: ['Stop adequately served', 'Stop below threshold', 'no weekday departure', 'Residents without adequate service'],
    mapCta: 'Open the interactive map', mapFoot: 'Model value, weekday · Municipal boundaries VG250 © BKG · Census 2022',
    insH: 'Three insights', insS: 'Derived from the data, with method and limits documented.',
    ins: [
      ['Service thins out sharply at weekends', `On weekdays ${pct('en', F.bedW)} of residents live in the catchment of a served stop, on Sundays ${pct('en', F.bedSo)}. Sunday has ${pct('en', F.sunShare)} of the weekday departures.`, 'Planned · Model'],
      ['Service gaps are spatially concentrated', `${num('en', F.ohne)} residents (${pct('en', 100 - F.quote)}) have no adequately served stop within walking distance on weekdays. ${F.g80} of ${F.gem} municipalities are below 80% coverage.`, 'Model'],
      ['The walk is longer than the straight line', `${pct('en', F.air)} of residents have a served stop within 750 m in a straight line. Confirmed within 10 minutes over the footpath network: ${pct('en', F.walk)}.`, 'Model · OSM'],
    ],
    caseH: 'Case studies from the scenario simulator', caseS: 'Hypothetical measures on real lines. Results are modelled, not a demand or operations forecast.',
    cases: c => c.id === 'nd_sonntag'
      ? ['Sunday service in the Neuburg-Schrobenhausen district', `${num('en', c.trips)} additional Sunday trips on line ${c.line}, both directions.`, `${pct('en', c.base)} → ${pct('en', c.scen)}`, 'Sunday coverage in the district', `+${num('en', c.newly)} residents at a stop served on Sundays`]
      : [`More frequent service in ${c.gemeinde}`, `${num('en', c.trips)} additional weekday trips on line ${c.line}.`, `${pct('en', c.base)} → ${pct('en', c.scen)}`, 'Coverage rate of the municipality', `+${num('en', c.newly)} residents adequately served (simplified rural rule, no proof of trip pairs)`],
    caseCta: 'Recompute in the simulator',
    useH: 'What the platform covers',
    uses: [
      ['abdeckung', 'Network and service', 'Coverage, lines, stops and municipalities by day type and district.'],
      ['erreichbarkeit', 'Accessibility', 'Walking routes to stops over the OpenStreetMap network for all 68 municipalities.'],
      ['szenario', 'Planning and scenarios', 'More frequent service, weekend service, new stops and operating hours as before and after.'],
      ['echtzeit', 'Realtime monitoring', 'GTFS Realtime on demand: predictions and reported cancellations, kept apart from actual times.'],
      ['fahrplanaenderungen', 'Timetable changes', 'Comparison of timetable editions with delivery gaps as suspected cases, not as cuts.'],
      ['datenqualitaet', 'Data quality', 'Rule catalogue with findings, map and local action tracking.'],
    ],
    roleH: 'About the project',
    role: `Ingobility is an independent analytics and portfolio project by <b>Velat Isik</b>. Concept, data pipeline in Python, DuckDB and SQL, analytics, interface and tests come from one hand. All figures are derived traceably from open data; method, sources and limits are documented.`,
    archH: 'Data and architecture',
    arch: [
      ['Sources', 'DELFI planned timetable (GTFS), GTFS Realtime, Census 2022 (100 m grid), VG250, OpenStreetMap'],
      ['Processing', 'Python and DuckDB, SQL marts, reproducible exports with checksums'],
      ['Computation', 'Footpath network on GitHub Actions, scenarios in the browser (web worker)'],
      ['Delivery', 'Static web app without a backend on GitHub Pages, German and English'],
      ['Quality', 'pytest, Node and Playwright browser tests, quality rule catalogue'],
    ],
    gh: 'Repository on GitHub', method: 'Methodology and sources',
    indep: 'Independent analytics project. Not a product or publication of the Verkehrsverbund Großraum Ingolstadt (VGI). No official logos are used.',
    attrib: 'Timetable: DELFI e.V. (CC BY) · Census 2022: Federal and State Statistical Offices (dl-de/by-2-0) · Boundaries: © BKG (dl-de/by-2-0) · Paths: © OpenStreetMap contributors (ODbL) · Title photo: DALIBRI, CC BY-SA 4.0, Wikimedia Commons, cropped',
    built: `Version ${F.version} · data generated ${dt('en', F.built)}`,
    tag: { Measured: 'Measured', Area: 'Area', Planned: 'Planned' },
  },
};

const ICON = {
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  bus: '<path d="M8 6v6M15 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>', play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
  map: '<path d="M14.1 6.1 9.9 3.9a2 2 0 0 0-1.8 0L3.6 6.2A1 1 0 0 0 3 7.1v12.5a1 1 0 0 0 1.4.9l3.7-1.9a2 2 0 0 1 1.8 0l4.2 2.1a2 2 0 0 0 1.8 0l4.5-2.3a1 1 0 0 0 .6-.9V5a1 1 0 0 0-1.4-.9l-3.7 1.9a2 2 0 0 1-1.8 0Z"/><path d="M15 5.8v15M9 3.2v15"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
  radio: '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5M19.1 4.9C23 8.8 23 15.1 19.1 19"/><circle cx="12" cy="12" r="2"/>',
  diff: '<path d="M12 3v14M5 10h14M5 21h14"/>', shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
};
const ic = (n, c = '') => `<svg class="ic${c ? ' ' + c : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const USEICON = { abdeckung: 'map', erreichbarkeit: 'target', szenario: 'sliders', echtzeit: 'radio', fahrplanaenderungen: 'diff', datenqualitaet: 'shield' };
const KPIICON = ['users', 'building', 'pin', 'route', 'grid', 'bus'];
const PHOTO = { page: 'https://commons.wikimedia.org/wiki/File:Donau_in_Ingolstadt_von_der_Konrad-Adenauer-Br%C3%BCcke_004.jpg', license: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function page(L) {
  const x = TX[L];
  return `<!doctype html>
<html lang="${x.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(x.title)}</title>
<meta name="description" content="${esc(x.desc)}">
<meta name="theme-color" content="#0B192C">
<meta property="og:type" content="website">
<meta property="og:title" content="Ingobility · Mobility Intelligence &amp; Decision Support">
<meta property="og:description" content="${esc(x.desc)}">
<meta property="og:image" content="https://vxx2207.github.io/ingolstadt-mobility-intelligence/og.png">
<link rel="icon" href="../assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="../assets/fonts/space-grotesk-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="../assets/fonts/inter-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../assets/css/tokens.css">
<link rel="stylesheet" href="start.css">
<link rel="alternate" hreflang="${L === 'de' ? 'en' : 'de'}" href="${x.other}">
</head>
<body>
<a class="skip" href="#main">${x.skip}</a>
<header class="top">
  <a class="brand" href="${L === 'de' ? 'index.html' : 'en.html'}" aria-label="Ingobility"><img src="../assets/img/logo.svg" alt="" width="36" height="36"><span><b>Ingobility</b><small>Mobility Intelligence &amp; Decision Support</small></span></a>
  <nav aria-label="${L === 'de' ? 'Seitennavigation' : 'Page navigation'}"><a href="#plattform">${x.nav[0]}</a><a href="#erkenntnisse">${x.nav[1]}</a><a href="#fallstudien">${x.nav[2]}</a><a href="${x.app}#/methodik${L === 'en' ? '?lang=en' : ''}">${x.nav[3]}</a></nav>
  <div class="top-r"><a class="gh" href="${REPO}" rel="noopener">${ic('github')}<span>GitHub</span></a><a class="lang" href="${x.other}" hreflang="${L === 'de' ? 'en' : 'de'}" lang="${L === 'de' ? 'en' : 'de'}">${x.otherLabel}</a></div>
</header>
<main id="main">
<section class="hero">
  <picture class="hero-photo"><source type="image/webp" srcset="../assets/img/hero/donau-neues-schloss-800.webp 800w, ../assets/img/hero/donau-neues-schloss-1280.webp 1280w, ../assets/img/hero/donau-neues-schloss-1920.webp 1920w" sizes="100vw">
    <img src="../assets/img/hero/donau-neues-schloss-1280.jpg" alt="${esc(x.photoAlt)}" width="1920" height="960" fetchpriority="high" decoding="async"></picture>
  <div class="hero-in">
    <div class="hero-txt">
      <p class="eyebrow">${x.eyebrow}</p>
      <h1>${x.h1a}<em>${x.h1b}</em>${x.h1c}</h1>
      <p class="lead">${x.sub}</p>
      <div class="ctas"><a class="btn primary" href="${x.app}#/uebersicht${L === 'en' ? '?lang=en' : ''}">${x.cta1}${ic('arrow')}</a><a class="btn ghost" href="${x.app}#/uebersicht?demo=1${L === 'en' ? '&amp;lang=en' : ''}">${ic('play')}${x.cta2}</a></div>
    </div>
  </div>
  <p class="photo-credit">${x.photo} <a href="${PHOTO.page}" rel="noopener">DALIBRI</a>, <a href="${PHOTO.license}" rel="license noopener">CC BY-SA 4.0</a>, Wikimedia Commons${x.photoEdit}</p>
</section>
<section class="kpi-sec" id="plattform" aria-labelledby="kpi-h">
  <div class="wrap">
    <h2 id="kpi-h" class="sr-only">${x.kpiH}</h2>
    <ul class="kpis">${x.kpis.map(([v, l, d, tg], i) => `<li><span class="kico">${ic(KPIICON[i])}</span><div><b class="kv">${v}</b><span class="kl">${l}</span><span class="kd">${d}</span><span class="tag t-${['Messwert', 'Measured'].includes(tg) ? 'mess' : ['Soll', 'Planned'].includes(tg) ? 'soll' : 'area'}">${tg}</span></div></li>`).join('')}</ul>
    <p class="stand">${x.kpiS}</p>
  </div>
</section>
<section class="map-sec" aria-labelledby="map-h">
  <div class="wrap two">
    <div class="map-txt">
      <h2 id="map-h">${x.mapH}</h2>
      <p>${x.mapS}</p>
      <ul class="legend"><li><i class="lg-ok"></i>${x.legend[0]}</li><li><i class="lg-under"></i>${x.legend[1]}</li><li><i class="lg-none"></i>${x.legend[2]}</li><li><i class="lg-cell"></i>${x.legend[3]}</li></ul>
      <a class="btn dark" href="${x.app}#/abdeckung${L === 'en' ? '?lang=en' : ''}">${x.mapCta}${ic('arrow')}</a>
    </div>
    <figure class="map-fig"><img src="../assets/img/region-light.svg" alt="${esc(x.mapS)}" width="1024" height="${H + 2 * PAD}" loading="lazy"><figcaption>${x.mapFoot}</figcaption></figure>
  </div>
</section>
<section class="ins-sec" id="erkenntnisse" aria-labelledby="ins-h">
  <div class="wrap">
    <h2 id="ins-h">${x.insH}</h2><p class="sec-s">${x.insS}</p>
    <ol class="ins">${x.ins.map(([h, p, tg], i) => `<li><span class="n">0${i + 1}</span><h3>${h}</h3><p>${p}</p><span class="tag t-mod">${tg}</span></li>`).join('')}</ol>
  </div>
</section>
<section class="case-sec" id="fallstudien" aria-labelledby="case-h">
  <div class="wrap">
    <h2 id="case-h">${x.caseH}</h2><p class="sec-s">${x.caseS}</p>
    <div class="cases">${cases.map(c => { const [h, m, v, vl, n] = x.cases(c); return `<article><span class="tag t-sim">${L === 'de' ? 'Simulation' : 'Simulation'}</span><h3>${h}</h3><p>${m}</p><div class="cv"><b>${v}</b><span>${vl}</span></div><p class="cn">${n}</p><a href="${x.app}#/szenario${L === 'en' ? '?lang=en' : ''}">${x.caseCta}${ic('arrow')}</a></article>`; }).join('')}</div>
  </div>
</section>
<section class="use-sec" aria-labelledby="use-h">
  <div class="wrap">
    <h2 id="use-h">${x.useH}</h2>
    <ul class="uses">${x.uses.map(([id, h, p]) => `<li><a href="${x.app}#/${id}${L === 'en' ? '?lang=en' : ''}"><span class="uico">${ic(USEICON[id])}</span><h3>${h}</h3><p>${p}</p></a></li>`).join('')}</ul>
  </div>
</section>
<section class="about-sec" aria-labelledby="about-h">
  <div class="wrap two">
    <div><h2 id="about-h">${x.roleH}</h2><p>${x.role}</p><p class="links"><a class="btn dark" href="${REPO}" rel="noopener">${ic('github')}${x.gh}</a><a class="btn line" href="${x.app}#/methodik${L === 'en' ? '?lang=en' : ''}">${x.method}</a></p></div>
    <div><h2>${x.archH}</h2><dl class="arch">${x.arch.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>
  </div>
</section>
</main>
<footer class="foot">
  <div class="wrap">
    <p class="indep">${x.indep}</p>
    <p>${x.attrib}</p>
    <p class="mono">${x.built}</p>
  </div>
</footer>
</body>
</html>
`;
}

const OUT = {
  'start/index.html': page('de'),
  'start/en.html': page('en'),
  'assets/img/region-light.svg': svgLight(),
  // facts for the guided demo in the app (case study results computed above with the same engine)
  'start/facts.json': JSON.stringify({ version: F.version,
    access: { day: 'werktag', minutes: 10, speed_kmh: 4.5, air_750: Math.round(F.air * 10) / 10, walk: Math.round(F.walk * 10) / 10, upper: Math.round(((100 * (accV.ok_75_10 + accV.unk_75_10)) / accV.population) * 10) / 10, cells: F.cells, osm: F.osm, scope: ACC.meta.scope },
    cases: cases.map(c => ({ id: c.id, line: c.line, trips: c.trips, base: Math.round(c.base * 10) / 10, scen: Math.round(c.scen * 10) / 10, newly: c.newly })) }, null, 1) + '\n',
};
const check = process.argv.includes('--check');
let stale = 0;
for (const [rel, txt] of Object.entries(OUT)) {
  const f = path.join(DASH, rel);
  if (check) {
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf-8').replace(/\r\n/g, '\n') : null;
    if (cur !== txt) { console.log(`stale: dashboard/${rel}`); stale++; }
  } else {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, txt);
    console.log(`wrote dashboard/${rel} (${(txt.length / 1024).toFixed(1)} KB)`);
  }
}
if (!check) console.log('cases', JSON.stringify(cases.map(c => ({ id: c.id, base: +c.base.toFixed(1), scen: +c.scen.toFixed(1), newly: c.newly, trips: c.trips }))));
process.exit(stale ? 1 : 0);
