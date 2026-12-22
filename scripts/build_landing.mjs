// Ingobility 4.0: entry page "Ein Tag im Netz" (dashboard/start/), its data file netz.json and the
// regional map graphic.
//
// Every number on the page comes from the committed exports (oepnv.json, acc/acc.json) or is
// computed here with the browser simulation engine on the committed simulator package, so the
// page shows real, current project figures and works without JavaScript in the browser.
//
//   node scripts/build_landing.mjs           write dashboard/start/{index,en}.html, netz.json, facts.json and the SVG
//   node scripts/build_landing.mjs --check   exit 1 if the committed files differ (used by tests)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../dashboard/assets/js/sim/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'dashboard');
const rd = f => JSON.parse(fs.readFileSync(path.join(DASH, f), 'utf-8'));
const MEHRFACH = rd('stadt/wiederholungen.json');   // trips the timetable lists more than once (scripts/linien/wiederholungen.py)
const D = rd('oepnv.json');
const ACC = rd('acc/acc.json');
const SIM = rd('sim/ingobility_sim.json');
const GEO = rd(D.meta.gemeindegrenzen);
const MODS = rd('assets/modules.json');
const REPO = 'https://github.com/vxx2207/ingolstadt-mobility-intelligence';
const WZ = rd('stadt/wahrzeichen.json');
// [place name on the map, municipality, landmark] as in the approved design (entwurf-startseite/wz-start.js)
const START_WZ = [['Ingolstadt', 'Ingolstadt', 'Neues Schloss'], ['Eichstätt', 'Eichstätt', 'Willibaldsburg'],
  ['Neuburg', 'Neuburg a.d. Donau', 'Schloss Neuburg'], ['Schrobenhausen', 'Schrobenhausen', 'St. Jakob'],
  ['Pfaffenhofen', 'Pfaffenhofen a.d. Ilm', 'St. Johannes Baptist'], ['Beilngries', 'Beilngries', 'Schloss Hirschberg'],
  ['Kipfenberg', 'Kipfenberg', 'Burg Kipfenberg'], ['Vohburg', 'Vohburg a.d. Donau', 'Burg Vohburg'], ['Scheyern', 'Scheyern', 'Basilika Hl. Kreuz']];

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

// ------------------------------------------------------------------ netz.json: one day in the network
// Compact data for the animated entry page "Ein Tag im Netz" (dashboard/start/netz.js). Everything is
// taken from the committed packages: stops, line patterns and their start times from the simulator
// package, municipal boundaries from gemeinden.geojson, Sunday departures per municipality from
// oepnv.json. The 14 additional Sunday trips of the case study come from the simulation engine
// (E.evaluate on the published case measures), never from numbers written here.
// Only trips with at least two stops in the region can be drawn as a line; that limit is stated
// on the page. Coordinates are projected here (equirectangular, 1 unit = height of the region).
const DAYS3 = ['werktag', 'samstag', 'sonntag'];
const tripsByDay = Object.fromEntries(D.meta.stichtage.map(s => [s.day_type, s.n_trips]));
const netz = (() => {
  let la0 = 99, la1 = -99, lo0 = 99, lo1 = -99;
  const polys = [];
  for (const f of GEO.features) {
    const g = f.geometry;
    for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) polys.push([f.properties.ags, p[0]]);
  }
  for (const [, r] of polys) for (const [x, y] of r) { la0 = Math.min(la0, y); la1 = Math.max(la1, y); lo0 = Math.min(lo0, x); lo1 = Math.max(lo1, x); }
  const c = Math.cos(((la0 + la1) / 2) * Math.PI / 180), k = 1 / (la1 - la0), cx = ((lo0 + lo1) / 2) * c, cy = (la0 + la1) / 2;
  const r4 = v => Math.round(v * 1e4) / 1e4;
  const P = (lon, lat) => [r4((lon * c - cx) * k), r4((lat - cy) * k)];
  const ringe = polys.map(([ags, ring]) => {
    const out = []; let last = null;
    for (const [lon, lat] of ring) { const q = P(lon, lat); if (last && q[0] === last[0] && q[1] === last[1]) continue; out.push(q[0], q[1]); last = q; }
    return [ags, out];
  });
  const H = SIM.halts;
  if (H.id.length !== D.haltestellen.length || H.id.some((id, i) => D.haltestellen[i].halt_id !== id)) throw new Error('stop order of simulator package and oepnv.json differs');
  const halte = [];
  H.id.forEach((_, i) => { const [x, y] = P(H.lon[i], H.lat[i]); halte.push(x, y, H.dep_werktag[i], H.dep_samstag[i], H.dep_sonntag[i]); });
  const mn = s => Math.round(s / 6) / 10;               // seconds -> minutes, 0.1 min
  const muster = SIM.patterns.filter(p => p.halts.length >= 2 && DAYS3.some(d => p.starts[d].length))
    .map(p => [p.rail ? 1 : 0, p.halts, p.offs.map(mn), ...DAYS3.map(d => p.starts[d].map(mn))]);
  // the 14 simulated Sunday trips: the same engine and package as the simulator page
  const fall = SIM.cases.find(x => x.id === 'nd_sonntag');
  const ev = E.evaluate(ctx, { measures: fall.measures });
  const zusatz = [];
  for (const pid of [...new Set(ev.res.trips.map(t => t.pattern))]) {
    const p = ctx.patternById.get(pid), so = ev.res.trips.filter(t => t.pattern === pid).map(t => mn(t.start));
    zusatz.push([p.rail ? 1 : 0, p.halts, p.offs.map(mn), [], [], so]);
  }
  // nine lit landmarks for scenes 1, 4 and 5: models from dashboard/stadt/wahrzeichen.json (LoD2 buildings,
  // names and positions from OpenStreetMap), chosen by municipality and name; o = place name on the map
  const gname = Object.fromEntries(D.gemeinden.map(g => [g.ags, g.gemeinde]));
  const wahrzeichen = START_WZ.map(([o, gem, n]) => {
    const w = WZ.wahrzeichen.find(x => x.n === n && gname[x.g] === gem);
    if (!w) throw new Error(`landmark not found: ${gem} / ${n}`);
    const [x, y] = P(w.p[0], w.p[1]);
    return { o, n: w.n, p: [x, y], h: w.h, r: w.r, v: w.v, i: w.i };
  });
  const dunkel = D.gemeinden.filter(g => g.abfahrten_sonntag === 0).sort((a, b) => b.einwohner_zensus - a.einwohner_zensus || a.gemeinde.localeCompare(b.gemeinde, 'de'));
  const gezeichnet = DAYS3.map((d, i) => muster.reduce((a, m) => a + m[3 + i].length, 0));
  return {
    data: { version: MODS.version, fahrten: DAYS3.map(d => tripsByDay[d]), gezeichnet, halte, muster, zusatz,
      dunkel: dunkel.map(g => [g.ags, g.gemeinde]), fallkreis: D.gemeinden.filter(g => g.kreis === fall.kreis).map(g => g.ags), ringe,
      // map units per metre (models are in decimetres around their position)
      mu: +(k / 111194.93).toPrecision(6), wahrzeichen },
    dunkel, gezeichnet, zusatzFahrten: ev.res.trips.length,
  };
})();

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
// "Ein Tag im Netz": six scenes over an animated WebGL2 map (netz.js), then a calm light section with
// every mandatory note of the entry page. The complete text of all six scenes is in the HTML, so the
// page reads the same without JavaScript, without WebGL2 and with reduced motion (still images).
const caseND = cases.find(c => c.id === 'nd_sonntag');
const kreisND = D.kreise.find(k => k.kreis === caseND.kreis);
const dark = netz.dunkel, darkTop = dark[0];
if (netz.zusatzFahrten !== caseND.trips) throw new Error('case study trips differ between netz.json and the case figures');
const stDate = l => ({ w: dt(l, stich.werktag), s: dt(l, stich.samstag), so: dt(l, stich.sonntag) });
const FONT_LIC = 'schrift/OFL.txt';
const TX = {
  de: {
    lang: 'de', other: 'en.html', otherLabel: 'EN', otherName: 'English', self: 'index.html', q: '', qa: '',
    title: 'Ingobility · Ein Tag im Netz: der öffentliche Nahverkehr in der Region Ingolstadt',
    desc: 'Ein Tag im Netz: jede geplante Fahrt in der Region Ingolstadt, zur Minute genau nach Sollfahrplan. Unabhängiges Analyseprojekt von Velat Isik.',
    skip: 'Zum Inhalt springen', navLabel: 'Bereiche', langLabel: 'English version',
    nav: [['uebersicht', 'Übersicht'], ['nachtkarte', 'Gemeinden'], ['erreichbarkeit', 'Erreichbarkeit'], ['szenario', 'Was wäre, wenn'], ['berichte', 'Berichte'], ['methodik', 'Daten und Methode']],
    canvas: 'Dreidimensionale Karte der Region Ingolstadt. Jede Fahrt eines Tages ist ein leuchtender Faden, die Höhe zeigt die Uhrzeit.',
    days: ['Werktag', 'Samstag', 'Sonntag'], dayLabel: 'Verkehrstag',
    h1: [`Ein Werktag, ${num('de', netz.data.fahrten[0])} Fahrten.`, `Ein Samstag, ${num('de', netz.data.fahrten[1])} Fahrten.`, `Ein Sonntag, ${num('de', netz.data.fahrten[2])} Fahrten.`],
    s1: 'Jeder Lichtpunkt ist eine geplante Fahrt in der Region Ingolstadt, zur Minute genau nach Fahrplan.',
    s2h: 'Der ganze Tag auf einen Blick.', s2: 'Jeder Faden ist eine Fahrt. Unten beginnt der Morgen, oben endet die Nacht. Zum Drehen ziehen.',
    s3h: 'Fahrten bleiben am Sonntag übrig.', s3: `Werktags haben ${pct('de', F.bedW)} der Menschen eine Abfahrt in Gehweite, sonntags ${pct('de', F.bedSo)}. Werte aus dem Modell.`,
    s4h: `${dark.length} Gemeinden bleiben sonntags dunkel.`, s4: `Dort steht am Sonntag keine einzige Abfahrt im Fahrplan. Die größte ist ${darkTop.gemeinde} mit ${num('de', darkTop.einwohner_zensus)} Menschen.`,
    s4list: 'Gemeinden ohne Abfahrt am Sonntag',
    s5h: `Was würden ${num('de', caseND.trips)} Fahrten mehr ändern?`, s5ab: [pct('de', caseND.base), pct('de', caseND.scen)], s5to: 'auf',
    s5: `Im Modell fährt die Linie ${caseND.line} auch sonntags. ${num('de', caseND.newly)} Menschen im ${kreisND.name} hätten dann zusätzlich eine Abfahrt in Gehweite. Das ist eine Simulation, keine Fahrplanänderung.`,
    s6h: 'Jetzt selbst nachsehen.',
    s6: [['nachtkarte', 'Gemeinden', `alle ${num('de', F.gem)} im Vergleich`], ['erreichbarkeit', 'Erreichbarkeit', 'der echte Fußweg'], ['szenario', 'Was wäre, wenn', 'eigene Fahrten planen'], ['berichte', 'Berichte', 'fertig zum Drucken'], ['methodik', 'Daten und Methode', 'woher die Zahlen kommen']],
    stills: [
      'Standbild: die Region Ingolstadt von oben am Werktagmorgen. Leuchtende Punkte sind Fahrzeuge, helle Linien die Strecken, der hellste Knoten ist Ingolstadt.',
      'Standbild: alle Fahrten eines Werktags als Fäden übereinander, unten der Morgen, oben die Nacht.',
      'Standbild: die Fahrten eines Sonntags als Fäden, deutlich weniger als am Werktag.',
      `Standbild: Karte der Region mit ${dark.length} rot hervorgehobenen Gemeinden ohne Abfahrt am Sonntag.`,
      `Standbild: die ${num('de', caseND.trips)} simulierten Sonntagsfahrten der Linie ${caseND.line} als grüne Fäden im Landkreis Neuburg-Schrobenhausen.`,
      'Standbild: das ganze Netz am Sonntag mit den simulierten Fahrten, von schräg oben.',
    ],
    clock: { pause: 'Anhalten', play: 'Abspielen', on: '{n} Fahrten unterwegs', one: '1 Fahrt unterwegs', w: 'werktags um diese Zeit {n}', so: 'sonntags um diese Zeit {n}', hour: '{h} Uhr', bus: 'Bus', rail: 'Bahn', slider: 'Uhrzeit', cue: 'Weiter scrollen' },
    ersatz: 'Die Animation ist ausgeschaltet. Alle sechs Szenen stehen hier als Standbilder.',
    // light section
    hellH: 'Über dieses Projekt',
    indep: 'Unabhängiges Analyseprojekt. Kein Produkt und keine Veröffentlichung des Verkehrsverbunds Großraum Ingolstadt (VGI). Es werden keine offiziellen Logos verwendet.',
    role: 'Ingobility ist ein unabhängiges Analyse- und Portfolio-Projekt von <b>Velat Isik</b>. Bei der Entwicklung und bei Tests kamen KI-Werkzeuge zum Einsatz. Die Projektverantwortung liegt bei Velat Isik. Alle Zahlen sind aus offenen Daten nachvollziehbar abgeleitet; Methode, Quellen und Grenzen sind dokumentiert.',
    kpiH: 'Die Datenbasis',
    kpis: [
      [num('de', F.ew), 'Einwohner', 'Zensus 2022, bewohnte 100-m-Zellen im VGI-Gebiet', 'Messwert'],
      [num('de', F.gem), 'Gemeinden', 'Stadt Ingolstadt und die Landkreise Eichstätt, Neuburg-Schrobenhausen, Pfaffenhofen a.d.Ilm', 'Gebiet'],
      [num('de', F.halts), 'Haltestellen im Sollfahrplan-Export', 'Haltestellen mit Linienverkehr im DELFI-Export für das VGI-Gebiet', 'Soll'],
      [num('de', F.lines), 'Linien am Werktag', `Linien mit mindestens einer Fahrt am Stichtag ${dt('de', F.stichW)}`, 'Soll'],
      [num('de', F.cells), 'Bewohnte Rasterzellen', 'Zensus-Gitter 100 m × 100 m, Grundlage der Erreichbarkeit', 'Messwert'],
      [num('de', F.depW), 'Haltestellenabfahrten am Werktag', `Geplante Abfahrten über alle Haltestellen am Stichtag ${dt('de', F.stichW)}, keine Fahrten und keine Fahrgäste`, 'Soll'],
    ],
    sunH: 'Werktag und Sonntag',
    sun: `Werktags haben ${pct('de', F.bedW)} der Einwohner mindestens eine geplante Abfahrt in Gehweite, sonntags ${pct('de', F.bedSo)} (Modell, Sollfahrplan). Sonntags gibt es ${num('de', F.depSo)} geplante Haltestellenabfahrten, werktags ${num('de', F.depW)}.`,
    sunGo: 'Sonntag im Detail ansehen',
    noteH: 'Was die Bilder zeigen und was nicht',
    notes: [
      'Linien sind gerade zwischen Haltestellen gezogen. Sie zeigen die Reihenfolge der Halte, nicht den Straßen- oder Gleisverlauf.',
      `Gezeichnet werden nur Fahrten mit mindestens zwei Halten in der Region: am Werktag ${num('de', netz.gezeichnet[0])}, am Samstag ${num('de', netz.gezeichnet[1])}, am Sonntag ${num('de', netz.gezeichnet[2])} Fahrten. Die Zahlen in den Überschriften zählen alle Fahrten des Stichtags.`,
      `Der Fahrplan listet manche Fahrten mehrfach, am Werktag ${num('de', MEHRFACH.wiederholt[0])} von ${num('de', MEHRFACH.fahrten[0])}, vor allem den Stadtbus Neuburg. Diese Seite zählt jede Auflistung. Ohne die Wiederholungen wären es werktags ${num('de', MEHRFACH.abfahrten[0][1])} statt ${num('de', MEHRFACH.abfahrten[0][0])} Haltestellenabfahrten. <a href="../index.html#/methodik?zu=mehrfach">Was dahintersteckt</a>`,
      'Fahrten und Uhrzeiten sind Sollfahrplan, keine gemessenen Fahrten. Versorgungswerte sind Modellwerte. Die Szene mit der Linie 430 ist eine Simulation, keine Fahrplanänderung und keine Prognose. Aussagen zu Nachfrage, Pünktlichkeit oder Erlösen macht diese Seite nicht.',
    ],
    allH: 'Alle Bereiche',
    all: [['uebersicht', 'Übersicht'], ['gemeinden', 'Gemeinden'], ['erreichbarkeit', 'Erreichbarkeit'], ['szenario', 'Szenario-Simulator'], ['berichte', 'Berichte'], ['methodik', 'Methodik'], ['uebersicht?demo=1', 'Geführte Demo']],
    gh: 'Repository auf GitHub',
    srcH: 'Quellen und Lizenzen',
    attrib: 'Fahrplandaten: DELFI e.V. (CC BY) · Zensus 2022: Statistische Ämter des Bundes und der Länder (dl-de/by-2-0) · Gemeindegrenzen: VG250 · 15.05.2022 · <a href="https://www.bkg.bund.de/">© GeoBasis-DE / BKG (2026) (Daten verändert)</a> · <a href="https://www.govdata.de/dl-de/by-2-0">dl-de/by-2-0</a> · <a href="https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip">Destatis</a> · Wegenetz: <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap-Mitwirkende (ODbL)</a> · Titelfoto: DALIBRI, CC BY-SA 4.0, Wikimedia Commons, Ausschnitt angepasst',
    stadt: 'Gebäude: Bayerische Vermessungsverwaltung – <a href="https://www.geodaten.bayern.de" rel="noopener">www.geodaten.bayern.de</a>, <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>, verändert · Wahrzeichen: © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>-Mitwirkende (ODbL)',
    font: `Schrift: Barlow, © The Barlow Project Authors, <a href="${FONT_LIC}">SIL Open Font License 1.1</a>`,
    photo: 'Foto: Donau mit Neuem Schloss, Ingolstadt.', photoEdit: ' (Ausschnitt)',
    photoAlt: 'Die Donau in Ingolstadt mit dem Neuen Schloss am Ufer, Blick von der Konrad-Adenauer-Brücke',
    stand: s => `Datenstand: Sollfahrplan DELFI-Export ${dt('de', F.feedExport)}, Stichtage Werktag ${s.w}, Samstag ${s.s}, Sonntag ${s.so} · Zensus ${dt('de', F.census)} · OpenStreetMap ${dt('de', F.osm)}`,
    built: `Version ${F.version} · Daten erzeugt ${dt('de', F.built)}`,
  },
  en: {
    lang: 'en', other: 'index.html', otherLabel: 'DE', otherName: 'Deutsch', self: 'en.html', q: '?lang=en', qa: '&amp;lang=en',
    title: 'Ingobility · One day in the network: public transport in the Ingolstadt region',
    desc: 'One day in the network: every scheduled trip in the Ingolstadt region, to the minute according to the planned timetable. Independent analytics project by Velat Isik.',
    skip: 'Skip to content', navLabel: 'Sections', langLabel: 'Deutsche Fassung',
    nav: [['uebersicht', 'Overview'], ['nachtkarte', 'Municipalities'], ['erreichbarkeit', 'Accessibility'], ['szenario', 'What if'], ['berichte', 'Reports'], ['methodik', 'Data and method']],
    canvas: 'Three-dimensional map of the Ingolstadt region. Every trip of a day is a glowing thread, the height shows the time of day.',
    days: ['Weekday', 'Saturday', 'Sunday'], dayLabel: 'Day type',
    h1: [`A weekday, ${num('en', netz.data.fahrten[0])} trips.`, `A Saturday, ${num('en', netz.data.fahrten[1])} trips.`, `A Sunday, ${num('en', netz.data.fahrten[2])} trips.`],
    s1: 'Every point of light is a scheduled trip in the Ingolstadt region, to the minute according to the timetable.',
    s2h: 'The whole day at a glance.', s2: 'Every thread is a trip. The morning starts at the bottom, the night ends at the top. Drag to rotate.',
    s3h: 'trips remain on Sunday.', s3: `On weekdays ${pct('en', F.bedW)} of people have a departure within walking distance, on Sundays ${pct('en', F.bedSo)}. Model values.`,
    s4h: `${dark.length} municipalities stay dark on Sundays.`, s4: `Not a single departure is scheduled there on Sunday. The largest is ${darkTop.gemeinde} with ${num('en', darkTop.einwohner_zensus)} people.`,
    s4list: 'Municipalities without a Sunday departure',
    s5h: `What would ${num('en', caseND.trips)} more trips change?`, s5ab: [pct('en', caseND.base), pct('en', caseND.scen)], s5to: 'to',
    s5: `In the model, line ${caseND.line} also runs on Sundays. ${num('en', caseND.newly)} more people in the Neuburg-Schrobenhausen district would then have a departure within walking distance. This is a simulation, not a timetable change.`,
    s6h: 'See for yourself.',
    s6: [['nachtkarte', 'Municipalities', `all ${num('en', F.gem)} compared`], ['erreichbarkeit', 'Accessibility', 'the real walk'], ['szenario', 'What if', 'plan your own trips'], ['berichte', 'Reports', 'ready to print'], ['methodik', 'Data and method', 'where the numbers come from']],
    stills: [
      'Still image: the Ingolstadt region from above on a weekday morning. Glowing points are vehicles, bright lines the routes, the brightest hub is Ingolstadt.',
      'Still image: all trips of a weekday as stacked threads, the morning at the bottom, the night at the top.',
      'Still image: the trips of a Sunday as threads, far fewer than on a weekday.',
      `Still image: map of the region with ${dark.length} municipalities highlighted in red that have no Sunday departure.`,
      `Still image: the ${num('en', caseND.trips)} simulated Sunday trips of line ${caseND.line} as green threads in the Neuburg-Schrobenhausen district.`,
      'Still image: the whole network on Sunday with the simulated trips, seen at an angle from above.',
    ],
    clock: { pause: 'Pause', play: 'Play', on: '{n} trips on the road', one: '1 trip on the road', w: 'on weekdays at this time {n}', so: 'on Sundays at this time {n}', hour: '{h}:00', bus: 'Bus', rail: 'Rail', slider: 'Time of day', cue: 'Keep scrolling' },
    ersatz: 'The animation is switched off. All six scenes are shown here as still images.',
    hellH: 'About this project',
    indep: 'Independent analytics project. Not a product or publication of the Verkehrsverbund Großraum Ingolstadt (VGI). No official logos are used.',
    role: 'Ingobility is an independent analytics and portfolio project by <b>Velat Isik</b>. AI tools supported development and testing. Velat Isik is responsible for the project. All figures are derived traceably from open data; method, sources and limits are documented.',
    kpiH: 'The data basis',
    kpis: [
      [num('en', F.ew), 'Residents', 'Census 2022, inhabited 100 m cells in the VGI area', 'Measured'],
      [num('en', F.gem), 'Municipalities', 'City of Ingolstadt and the districts of Eichstätt, Neuburg-Schrobenhausen, Pfaffenhofen a.d.Ilm', 'Area'],
      [num('en', F.halts), 'Stops in the timetable export', 'Stops with scheduled line service in the DELFI export for the VGI area', 'Planned'],
      [num('en', F.lines), 'Weekday lines', `Lines with at least one trip on the reference day ${dt('en', F.stichW)}`, 'Planned'],
      [num('en', F.cells), 'Inhabited grid cells', 'Census grid 100 m × 100 m, basis of the accessibility analysis', 'Measured'],
      [num('en', F.depW), 'Weekday stop departures', `Scheduled departures across all stops on the reference day ${dt('en', F.stichW)}, not trips and not passengers`, 'Planned'],
    ],
    sunH: 'Weekday and Sunday',
    sun: `On weekdays ${pct('en', F.bedW)} of residents have at least one scheduled departure within walking distance, on Sundays ${pct('en', F.bedSo)} (model, planned timetable). Sunday has ${num('en', F.depSo)} scheduled stop departures, a weekday ${num('en', F.depW)}.`,
    sunGo: 'See Sunday in detail',
    noteH: 'What the pictures show and what they do not',
    notes: [
      'Lines are drawn straight between stops. They show the order of the stops, not the course of the road or track.',
      `Only trips with at least two stops in the region are drawn: ${num('en', netz.gezeichnet[0])} trips on a weekday, ${num('en', netz.gezeichnet[1])} on Saturday, ${num('en', netz.gezeichnet[2])} on Sunday. The figures in the headings count all trips of the reference day.`,
      `The timetable lists some trips more than once, ${num('en', MEHRFACH.wiederholt[0])} of ${num('en', MEHRFACH.fahrten[0])} on a weekday, mainly the Neuburg city bus. This page counts every listing. Without the repeats there would be ${num('en', MEHRFACH.abfahrten[0][1])} instead of ${num('en', MEHRFACH.abfahrten[0][0])} weekday departures at stops. <a href="../index.html#/methodik?zu=mehrfach&lang=en">What is behind this</a>`,
      'Trips and times are the planned timetable, not measured trips. Coverage values are model values. The scene with line 430 is a simulation, not a timetable change and not a forecast. This page makes no statement about demand, punctuality or revenue.',
    ],
    allH: 'All sections',
    all: [['uebersicht', 'Overview'], ['gemeinden', 'Municipalities'], ['erreichbarkeit', 'Accessibility'], ['szenario', 'Scenario simulator'], ['berichte', 'Reports'], ['methodik', 'Methodology'], ['uebersicht?demo=1', 'Guided demo']],
    gh: 'Repository on GitHub',
    srcH: 'Sources and licences',
    attrib: 'Timetable: DELFI e.V. (CC BY) · Census 2022: Federal and State Statistical Offices (dl-de/by-2-0) · Boundaries: VG250 · 15.05.2022 · <a href="https://www.bkg.bund.de/">© GeoBasis-DE / BKG (2026) (Daten verändert)</a> · <a href="https://www.govdata.de/dl-de/by-2-0">dl-de/by-2-0</a> · <a href="https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip">Destatis</a> · Paths: <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors (ODbL)</a> · Title photo: DALIBRI, CC BY-SA 4.0, Wikimedia Commons, cropped',
    stadt: 'Buildings: Bayerische Vermessungsverwaltung – <a href="https://www.geodaten.bayern.de" rel="noopener">www.geodaten.bayern.de</a>, <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>, modified · Landmarks: © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a> contributors (ODbL)',
    font: `Typeface: Barlow, © The Barlow Project Authors, <a href="${FONT_LIC}">SIL Open Font License 1.1</a>`,
    photo: 'Photo: the Danube with the New Castle, Ingolstadt.', photoEdit: ' (cropped)',
    photoAlt: 'The Danube in Ingolstadt with the New Castle on the bank, seen from the Konrad-Adenauer bridge',
    stand: s => `Data as of: DELFI timetable export ${dt('en', F.feedExport)}, reference days weekday ${s.w}, Saturday ${s.s}, Sunday ${s.so} · Census ${dt('en', F.census)} · OpenStreetMap ${dt('en', F.osm)}`,
    built: `Version ${F.version} · data generated ${dt('en', F.built)}`,
  },
};
const PHOTO = { page: 'https://commons.wikimedia.org/wiki/File:Donau_in_Ingolstadt_von_der_Konrad-Adenauer-Br%C3%BCcke_004.jpg', license: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = o => esc(JSON.stringify(o));
// still images for the fallback view: written by scripts/landing_stills.mjs, loaded only when needed
const STILL = { w: [960, 1600], h: [600, 1000] };
const still = (x, i) => {
  const base = `bild/szene-${i + 1}`;
  const img = `<img src="${base}-960.jpg" srcset="${base}-960.jpg 960w, ${base}-1600.jpg 1600w" sizes="(min-width: 900px) 58vw, 100vw" width="${STILL.w[1]}" height="${STILL.h[1]}" alt="${esc(x.stills[i])}" loading="lazy" decoding="async">`;
  return `<figure class="still" data-bild="${base}" data-alt="${esc(x.stills[i])}"><noscript>${img}</noscript></figure>`;
};

function page(L) {
  const x = TX[L], app = r => `../index.html#/${r}${r.includes('?') ? x.qa : x.q}`;
  return `<!doctype html>
<html lang="${x.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(x.title)}</title>
<meta name="description" content="${esc(x.desc)}">
<meta name="theme-color" content="#0b161c">
<meta property="og:type" content="website">
<meta property="og:title" content="Ingobility · ${L === 'de' ? 'Ein Tag im Netz' : 'One day in the network'}">
<meta property="og:description" content="${esc(x.desc)}">
<meta property="og:image" content="https://vxx2207.github.io/ingolstadt-mobility-intelligence/og.png">
<link rel="icon" href="../assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="schrift/barlow-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="schrift/barlow-600.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="start.css">
<link rel="alternate" hreflang="${L === 'de' ? 'en' : 'de'}" href="${x.other}">
<script src="netz.js"></script>
</head>
<body>
<a class="skip" href="#main">${x.skip}</a>
<header class="kopf">
  <a class="marke" href="${x.self}">Ingobility</a>
  <nav aria-label="${x.navLabel}">${x.nav.map(([r, l]) => `<a href="${app(r)}">${l}</a>`).join('')}</nav>
  <div class="kopf-r"><a href="${REPO}" rel="noopener">GitHub</a><a class="lang" href="${x.other}" hreflang="${L === 'de' ? 'en' : 'de'}" lang="${L === 'de' ? 'en' : 'de'}">${x.otherLabel}<span class="sr-only"> ${x.langLabel}</span></a></div>
</header>
<main id="main">
<canvas id="gl" role="img" aria-label="${esc(x.canvas)}"></canvas><div id="ov" aria-hidden="true"></div>
<p class="ersatz-hinweis" role="status"></p>
<div class="ui" data-text="${attr({ ...x.clock, ersatz: x.ersatz })}">
<div class="st">
<section class="p" id="szene-1"><div class="days" role="group" aria-label="${x.dayLabel}" hidden>${x.days.map((d, i) => `<button type="button" data-d="${i}" aria-pressed="${i === 0}">${d}</button>`).join('')}</div><h1 id="h" data-t="${attr(x.h1)}">${x.h1[0]}</h1><p>${x.s1}</p>${still(x, 0)}</section>
<section class="p" id="szene-2"><h2>${x.s2h}</h2><p>${x.s2}</p>${still(x, 1)}</section>
<section class="p" id="szene-3"><h2><span class="num" id="z" data-n="${attr(netz.data.fahrten)}">${num(L, netz.data.fahrten[2])}</span> ${x.s3h}</h2><p>${x.s3}</p>${still(x, 2)}</section>
<section class="p" id="szene-4"><h2>${x.s4h}</h2><p>${x.s4}</p><ul class="namen" aria-label="${x.s4list}">${dark.map(g => `<li>${esc(g.gemeinde)}</li>`).join('')}</ul>${still(x, 3)}</section>
<section class="p" id="szene-5"><h2>${x.s5h}</h2><p class="ab"><s>${x.s5ab[0]}</s> <span aria-hidden="true">→</span><span class="sr-only">${x.s5to}</span> <b>${x.s5ab[1]}</b></p><p>${x.s5}</p>${still(x, 4)}</section>
<section class="p" id="szene-6"><h2>${x.s6h}</h2><ul class="wege">${x.s6.map(([r, l, s]) => `<li><a href="${app(r)}">${l}<small>${s}</small></a></li>`).join('')}</ul>${still(x, 5)}</section>
</div>
<div class="clock z" hidden><time id="c">05:24</time><p><b id="n"></b><small id="w"></small></p><div class="key" aria-hidden="true"><span><i class="k-bus"></i>${x.clock.bus}</span><span><i class="k-rail"></i>${x.clock.rail}</span></div><button type="button" id="play">${x.clock.pause}</button></div>
<canvas class="z" id="tl" tabindex="0" role="slider" aria-label="${x.clock.slider}" aria-valuemin="240" aria-valuemax="1500" aria-valuenow="324" aria-valuetext="05:24" hidden></canvas>
</div>
<button type="button" class="cue z" id="cue" hidden>${x.clock.cue}</button>
<div id="len"></div>
<div class="hell" id="projekt">
<section class="h-wrap" aria-labelledby="hell-h">
  <h2 id="hell-h">${x.hellH}</h2>
  <p class="indep">${x.indep}</p>
  <p>${x.role}</p>
  <h3>${x.kpiH}</h3>
  <ul class="kpis">${x.kpis.map(([v, l, d, tg]) => `<li><b class="kv">${v}</b> <span class="kl">${l}</span> <span class="kd">${d}</span> <span class="tag">${tg}</span></li>`).join('')}</ul>
  <ul class="ins"><li><h3>${x.sunH}</h3><p>${x.sun}</p><a class="ins-go" href="${app('angebot?tag=sonntag')}">${x.sunGo}</a></li></ul>
  <h3>${x.noteH}</h3>
  <ul class="notes">${x.notes.map(n => `<li>${n}</li>`).join('')}</ul>
  <h3>${x.allH}</h3>
  <ul class="alle">${x.all.map(([r, l]) => `<li><a href="${app(r)}">${l}</a></li>`).join('')}<li><a href="${REPO}" rel="noopener">${x.gh}</a></li><li><a href="${x.other}" hreflang="${L === 'de' ? 'en' : 'de'}" lang="${L === 'de' ? 'en' : 'de'}">${x.otherName}</a></li></ul>
  <h3>${x.srcH}</h3>
  <figure class="foto"><picture><source type="image/webp" srcset="../assets/img/hero/donau-neues-schloss-800.webp 800w, ../assets/img/hero/donau-neues-schloss-1280.webp 1280w" sizes="(min-width: 900px) 420px, 100vw"><img src="../assets/img/hero/donau-neues-schloss-1280.jpg" alt="${esc(x.photoAlt)}" width="1920" height="960" loading="lazy" decoding="async"></picture>
  <figcaption class="photo-credit">${x.photo} <a href="${PHOTO.page}" rel="noopener">DALIBRI</a>, <a href="${PHOTO.license}" rel="license noopener">CC BY-SA 4.0</a>, Wikimedia Commons${x.photoEdit}</figcaption></figure>
  <p>${x.attrib}</p>
  <p class="stadt">${x.stadt}</p>
  <p>${x.font}</p>
  <p class="stand">${x.stand(stDate(L))}</p>
  <p class="stand">${x.built}</p>
</section>
</div>
</main>
</body>
</html>
`;
}

const OUT = {
  'start/index.html': page('de'),
  'start/en.html': page('en'),
  'assets/img/region-light.svg': svgLight(),
  // data for the animated entry page (netz.js); compact, no whitespace
  'start/netz.json': JSON.stringify(netz.data) + '\n',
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
