// Derived analytics shared by several views (insights, recommendations,
// data-quality summaries). Computed from the export at runtime; no constants.
import { D, R, sundayShare, cityLines, kreisShort, gemeinden } from '../core/data.js';
import { t, fmt, pct, date } from '../core/i18n.js';
import { href } from '../core/state.js';

const median = a => { const v = [...a].sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };

// Completeness of the timetable feed on Tue–Thu: first date on which fewer than
// 95 % of the maximum number of active lines run, and the medians before/after.
export function feedGap() {
  const all = D.datenlage || [];
  const f = all.filter(r => [2, 3, 4].includes(r.dow));
  if (!f.length) return null;
  const max = Math.max(...f.map(r => r.n_routes));
  // first calendar day on which a day type falls below 95 % of its own maximum
  const grp = r => (r.dow === 6 ? 'sa' : r.dow === 0 || r.dow === 7 ? 'so' : 'wk');
  const gmax = {};
  all.forEach(r => { gmax[grp(r)] = Math.max(gmax[grp(r)] || 0, r.n_routes); });
  const first = all.find(r => r.n_routes < 0.95 * gmax[grp(r)] && (grp(r) !== 'wk' || [2, 3, 4].includes(r.dow)));
  if (!first) return { max, gapStart: null, before: median(f.map(r => r.n_routes)), after: null, days: f };
  return {
    max, gapStart: first.datum,
    before: median(f.filter(r => r.datum < first.datum).map(r => r.n_routes)),
    after: median(f.filter(r => r.datum >= first.datum).map(r => r.n_routes)),
    complete: f.filter(r => r.n_routes >= 0.95 * max).length, total: f.length, days: f,
  };
}

export function abgleichSummary() {
  const a = D.abgleich || [];
  const diffs = a.map(r => r.delfi - r.vgi_pdf);
  return { n: a.length, equal: a.filter(r => r.delfi === r.vgi_pdf).length, maxAbs: diffs.length ? Math.max(...diffs.map(Math.abs)) : 0,
    weekendEqual: a.filter(r => r.tag !== 'Mo-Fr').every(r => r.delfi === r.vgi_pdf) };
}

export function cityTakt() {
  const n = D.kpis.city_line_directions, n15 = D.kpis.city_lines_meeting_15min, n30 = D.kpis.city_lines_meeting_30min;
  const lines15 = [...new Set(cityLines('werktag').filter(l => l.tage.werktag.takt <= 15).map(l => String(l.line)))]
    .sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
  return { n, n15, n30, over30: n - n30, lines15 };
}

// The timetable lists some trips more than once (Neuburg city bus as 1-5 and as 401-405), and the figures count every
// listing. A short note where departures are shown large, for a municipality, a district or the whole region, if the
// repeats make up at least 0.5 % there. Methodology shows all values. Without the data file the note stays general.
export function repeatNote({ ags, kreis } = {}) {
  const a = ags ? R?.gemeinden[ags] : kreis ? R?.kreise[kreis]?.abfahrten : R?.abfahrten;
  if (R && !(a && a[0][0] - a[0][1] >= a[0][0] * 0.005)) return '';
  const x = a ? t('dup.note', { alle: fmt(a[0][0]), ohne: fmt(a[0][1]) }) : t('dup.general');
  return `<p class="note dup-note">${x} <a href="${href('methodik', { zu: 'mehrfach' })}">${t('dup.more')}</a></p>`;
}

// Range over the three rural districts without repeated trips, for the insight texts.
const ruralWithout = f => {
  const v = Object.entries(R?.kreise || {}).filter(([k]) => k !== '09161').map(([, x]) => f(x));
  return v.length ? [Math.min(...v), Math.max(...v)] : null;
};
const sundayWithout = x => (x.abfahrten[2][1] * 100) / x.abfahrten[0][1];

export function insights() {
  const out = [];
  const ks = D.kreise;
  const city = ks.find(k => k.kreis === '09161');
  const um = ks.filter(k => k.kreis !== '09161');
  const ss = sundayShare();
  if (city && um.length && city.bev_anteil_ausreichend_pct_nvp != null) {
    const q = um.map(k => k.bev_anteil_ausreichend_pct_nvp), p = um.map(k => k.abfahrten_werktag_je_1000_ew);
    const dupQ = ruralWithout(x => x.quote[1]), dupP = ruralWithout(x => x.je1000[1]);
    out.push({ ico: 'building', title: t('ins.1.t'), text: t('ins.1.x', {
      city: pct(city.bev_anteil_ausreichend_pct_nvp), umMin: pct(Math.min(...q)), umMax: pct(Math.max(...q)),
      cityP: fmt(city.abfahrten_werktag_je_1000_ew), umPMin: fmt(Math.min(...p)), umPMax: fmt(Math.max(...p)) }) + (dupP ? ` ${t('dup.ins1', { qMin: pct(dupQ[0]), qMax: pct(dupQ[1]), pMin: fmt(dupP[0]), pMax: fmt(dupP[1]) })}` : ''), dt: ['mod', 'soll'],
      key: fmt(city.abfahrten_werktag_je_1000_ew), keyLbl: t('ins.1.k', { umMin: fmt(Math.min(...p)), umMax: fmt(Math.max(...p)) }) });
  }
  if (city) {
    const umS = um.map(k => ss[k.kreis]), dupS = ruralWithout(sundayWithout);
    const nd = ks.reduce((a, k) => (ss[k.kreis] < ss[a.kreis] ? k : a), ks[0]);
    out.push({ ico: 'calendar', title: t('ins.2.t'), text: t('ins.2.x', {
      city: pct(ss['09161'], 0), umMin: pct(Math.min(...umS), 0), umMax: pct(Math.max(...umS), 0), worst: kreisShort(nd.kreis),
      sunPop: pct(D.einwohner && D.einwohner.anteil_bedient_pct_sonntag), wkPop: pct(D.einwohner && D.einwohner.anteil_bedient_pct_werktag),
      worstPop: pct(nd.bev_anteil_bedient_pct_sonntag) }) + (dupS ? ` ${t('dup.ins2', { min: pct(dupS[0], 0), max: pct(dupS[1], 0) })}` : ''), dt: ['soll', 'mod'],
      key: pct(D.einwohner && D.einwohner.anteil_bedient_pct_sonntag), keyLbl: t('ins.2.k', { wk: pct(D.einwohner && D.einwohner.anteil_bedient_pct_werktag) }) });
  }
  if (D.einwohner) {
    const low = gemeinden().filter(g => !g.erschliessung_80pct_nvp);
    const lowK = [...new Set(low.map(g => kreisShort(g.kreis)))];
    out.push({ ico: 'userX', title: t('ins.3.t'), text: t('ins.3.x', {
      ohne: fmt(D.einwohner.ohne_ausreichende_haltestelle_nvp), share: pct(100 - D.einwohner.anteil_ausreichend_pct_nvp),
      g80: low.length, g: D.einwohner.gemeinden, kreise: lowK.join(t('ui.and')), mild: fmt(D.einwohner.ohne_ausreichende_haltestelle_mild) }), dt: ['mod'],
      key: fmt(D.einwohner.ohne_ausreichende_haltestelle_nvp), keyLbl: t('ins.3.k', { g80: low.length, g: D.einwohner.gemeinden }) });
  }
  const tk = cityTakt();
  out.push({ ico: 'clock', title: t('ins.4.t'), text: t('ins.4.x', { n15: tk.n15, n: tk.n, n30: tk.n30, lines: tk.lines15.join(', ') }), dt: ['soll', 'abg'],
    key: `${tk.n15} / ${tk.n}`, keyLbl: t('ins.4.k') });
  return out;
}

export function recommendations() {
  const ss = sundayShare();
  const um = D.kreise.filter(k => k.kreis !== '09161');
  const worst = um.reduce((a, k) => (ss[k.kreis] < ss[a.kreis] ? k : a), um[0]);
  const worstNoSun = worst ? worst.n_halts_without_sunday : 0;
  const gs = [...gemeinden()].sort((a, b) => a.anteil_ausreichend_pct_nvp - b.anteil_ausreichend_pct_nvp).slice(0, 3);
  const tk = cityTakt();
  const fg = feedGap();
  const rec = [];
  if (worst) rec.push({ title: t('rec.1.t'), fact: t('rec.1.f', { kreis: kreisShort(worst.kreis), share: pct(ss[worst.kreis], 0), noSun: fmt(worstNoSun), halts: fmt(worst.n_halts) }) + (R?.kreise[worst.kreis] ? ` ${t('dup.rec1', { share: pct(sundayWithout(R.kreise[worst.kreis]), 0) })}` : ''), rec: t('rec.1.r'), need: t('rec.1.n'), link: 'angebot' });
  if (gs.length) rec.push({ title: t('rec.2.t'), fact: t('rec.2.f', { list: gs.map(g => `${g.gemeinde} (${pct(g.anteil_ausreichend_pct_nvp)})`).join(', ') }), rec: t('rec.2.r'), need: t('rec.2.n'), link: 'luecken' });
  rec.push({ title: t('rec.3.t'), fact: t('rec.3.f', { n15: tk.n15, n: tk.n, over30: tk.over30 }), rec: t('rec.3.r'), need: t('rec.3.n'), link: 'linien' });
  if (fg && fg.gapStart) rec.push({ title: t('rec.4.t'), fact: t('rec.4.f', { date: date(fg.gapStart), before: fg.before, after: fg.after }), rec: t('rec.4.r'), need: t('rec.4.n'), link: 'datenqualitaet' });
  return rec;
}
