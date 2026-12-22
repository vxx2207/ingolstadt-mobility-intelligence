// Reporting Center (3.1): configuration, A4 preview, print/PDF and exports.
// The view only renders the language-neutral report model built by the
// Reporting Engine (assets/js/report/); it computes no numbers itself.
import { loadError } from '../core/ui.js';
import { esc, downloadCsv } from '../core/dom.js';
import { icon, LOGO } from '../core/icons.js';
import { t, lang } from '../core/i18n.js';
import { S, DAYS, href, navId, isCurrent, currentState } from '../core/state.js';
import { pageHeader, seg, bindSeg, callout, errorBox, skeleton, dtype } from '../core/ui.js';
import { loadReportSources } from '../report/sources.js';
import { normalizeConfig, liveTypes } from '../report/config.js';
import { boundaryCredit, provider, notice, licence, dataset } from '../report/credit.js';
import { buildReport } from '../report/build.js';
import { createFormat } from '../report/format.js';
import { chartSvg } from '../report/svg.js';
import { tableCsv, reportJson, workbookTables } from '../report/export.js';
import { keepDays } from './common.js';

let model = null;
let F = null;
let onAfterPrint = null;
// own gradient id: the sidebar logo (hidden when printing) must not own the gradient the report logo uses
const REPORT_LOGO = LOGO.replace(/lg-ig/g, 'lg-rp');

// Configuration changes are merged into the newest URL state (not into S, which follows the URL only
// after the router ran), so two fast inputs such as area and day type both survive.
// A configuration input that arrives after a newer navigation into another module (URL already points
// elsewhere, router not yet run) must not pull the user back into the report.
const goCfg = patch => {
  const u = currentState();
  if (u.view !== 'berichte') return;
  const typ = patch.typ ?? (u.p.typ || 'management');
  const gem = patch.gem ?? (u.p.gem || '');
  const day = patch.day ?? u.day;
  const kreis = patch.kreis ?? u.kreis;
  location.hash = href('berichte', { typ: typ === 'management' ? '' : typ, gem: typ === 'gemeinde' ? gem : '' }, { day, kreis });
};
// the configuration panel is rebuilt on every change: keep keyboard focus on the same control
let cfgFocus = null;
const rememberFocus = root => {
  const a = document.activeElement;
  const cfg = root.querySelector('#rpCfg');
  cfgFocus = a && cfg && cfg.contains(a) ? { id: a.id || null, typ: a.dataset ? a.dataset.typ || null : null, v: a.dataset ? a.dataset.v || null : null } : null;
};
const restoreFocus = root => {
  if (!cfgFocus) return;
  const f = cfgFocus;
  cfgFocus = null;
  const el = f.id ? root.querySelector(`#${f.id}`) : f.typ ? root.querySelector(`.rp-type[data-typ="${f.typ}"]`) : f.v ? root.querySelector(`[data-seg="rpDay"] [data-v="${f.v}"]`) : null;
  if (el) el.focus({ preventScroll: true });
};

function downloadJson(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}

// ---- configuration panel ----------------------------------------------------

function configPanel(cfg, o) {
  const typ = S.p.typ || 'management';
  const types = liveTypes().map(r => `<button type="button" class="rp-type" data-typ="${r.id}" aria-pressed="${r.id === typ}">
      <span class="rp-type-ico">${icon(r.icon, 'sm')}</span><span><b>${t(`rep.type.${r.id}.t`)}</b><small>${t(`rep.type.${r.id}.d`)}</small></span></button>`).join('');
  const kreisSel = `<label class="rp-field"><span>${t('rep.cfg.kreis')}</span><select id="rpKreis" class="select">
      <option value="">${esc(t('rep.cfg.choose'))}</option>${o.kreise.map(k => `<option value="${k.kreis}" ${k.kreis === cfg.kreis ? 'selected' : ''}>${esc(t(`kreis.${k.kreis}`))}</option>`).join('')}</select></label>`;
  const gemSel = `<label class="rp-field"><span>${t('rep.cfg.gemeinde')}</span><select id="rpGem" class="select">
      <option value="">${esc(t('rep.cfg.choose'))}</option>${o.kreise.map(k => `<optgroup label="${esc(t(`kreisShort.${k.kreis}`))}">${o.gemeinden.filter(g => g.kreis === k.kreis)
        .sort((a, b) => a.gemeinde.localeCompare(b.gemeinde, 'de')).map(g => `<option value="${g.ags}" ${g.ags === cfg.ags ? 'selected' : ''}>${esc(g.gemeinde)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
  const area = typ === 'management' ? `<p class="rp-hint">${icon('info', 'sm')}${t('rep.cfg.vgiOnly')}</p>` : typ === 'kreis' ? kreisSel : gemSel;
  return `<aside class="rp-config card" aria-label="${esc(t('rep.cfg.aria'))}">
    <div class="rp-step"><h2><span class="rp-n">1</span>${t('rep.cfg.type')}</h2><div class="rp-types">${types}</div></div>
    <div class="rp-step"><h2><span class="rp-n">2</span>${t('rep.cfg.area')}</h2>${area}</div>
    <div class="rp-step"><h2><span class="rp-n">3</span>${t('rep.cfg.day')}</h2>${seg('rpDay', DAYS.map(d => [d, t(`day.${d}`)]), cfg.day, t('rep.cfg.day'))}
      <p class="rp-hint">${icon('info', 'sm')}${t('rep.cfg.dayHint')}</p></div>
    <div class="rp-step"><h2><span class="rp-n">4</span>${t('rep.cfg.export')}</h2>
      <div class="rp-acts">
        <button type="button" class="btn primary" id="rpPrint">${icon('file', 'sm')}${t('rep.act.print')}</button>
        <button type="button" class="btn" id="rpJson">${icon('download', 'sm')}${t('rep.act.json')}</button>
        <button type="button" class="btn" id="rpTables">${icon('database', 'sm')}${t('rep.act.tables')}</button>
      </div>
      <p class="rp-hint">${icon('info', 'sm')}${t('rep.cfg.exportHint')}</p></div>
    <p class="rp-hint rp-planned">${t('rep.cfg.planned')}</p>
  </aside>`;
}

// ---- report sheet -----------------------------------------------------------

const DT = { soll: 'soll', mod: 'mod', abg: 'abg', mess: 'mess' };

function stands(m) {
  const s = m.stands || {};
  const ref = s.referenceDays || {};
  const rows = [
    [t('rep.st.created'), F.date(m.created) + ' ' + String(m.created).slice(11, 16) + ' UTC'],
    [t('rep.st.timetable'), `${F.date(s.timetableExport)} · ${t('rep.st.valid', { from: F.date(s.timetableValidity && s.timetableValidity[0]), to: F.date(s.timetableValidity && s.timetableValidity[1]) })}`],
    [t('rep.st.refdays'), DAYS.map(d => `${t(`dayShort.${d}`)} ${F.date(ref[d])}`).join(' · ')],
    [t('rep.st.census'), F.date(s.census)],
    [t('rep.st.official'), F.date(s.officialPopulation)],
    [t('rep.st.osm'), s.osm ? F.date(s.osm) : t('rep.st.na')],
    ...(m.type === 'management' ? [[t('rep.st.dq'), s.dqRun ? F.date(s.dqRun) : t('rep.st.na')]] : []),
  ];
  return `<dl class="rp-stands">${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`;
}

function kpiCards(m) {
  return `<div class="rp-kpis">${m.kpis.map(k => `<div class="rp-kpi ${k.tone || ''}">
      <div class="rp-kpi-l">${icon(k.ico, 'sm')}<span>${t(`rep.kpi.${k.id}`)}</span></div>
      <div class="rp-kpi-v num">${esc(F.value(k.value))}</div>
      <div class="rp-kpi-c">${k.ctx ? esc(F.text(k.ctx.key, k.ctx.vars || {})) : ''}</div>
      <div class="rp-kpi-d">${k.dt.map(d => dtype(DT[d])).join('')}</div></div>`).join('')}</div>`;
}

function tableHtml(tb) {
  const colLabel = c => F.text(c.label, c.day ? { day: { v: c.day, f: 'day' } } : {});
  const numeric = c => ['n', 'n1', 'pct', 'pp', 'typed'].includes(c.f);
  return `<div class="rp-tbl" data-table="${tb.id}">
    <div class="rp-tbl-h"><h3>${t(tb.title)}</h3><button type="button" class="btn sm ghost rp-csv" aria-label="CSV · ${esc(t(tb.title))}" data-csv="${tb.id}">${icon('download', 'sm')}CSV</button></div>
    <div class="tbl-scroll auto"><table class="tbl dense rp-table${tb.columns.length >= 12 ? ' rp-wide' : ''}"><thead><tr>${tb.columns.map(c => `<th class="${numeric(c) ? 'n' : ''}" scope="col">${esc(colLabel(c))}</th>`).join('')}</tr></thead>
    <tbody>${tb.rows.length ? tb.rows.map(r => `<tr>${tb.columns.map(c => `<td class="${numeric(c) ? 'n num' : ''}">${esc(F.cell(c, r[c.key]))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${tb.columns.length}" class="muted">${t('rep.tbl.empty')}</td></tr>`}</tbody></table></div></div>`;
}

function sourceText(source) {
  if (source !== boundaryCredit) return esc(typeof source === 'string' ? source : F.text(source.key, source.vars));
  return `VG250 · 15.05.2022 · <a href="${provider}">${esc(notice)}</a> · `
    + `<a href="${licence}">dl-de/by-2-0</a> · <a href="${dataset}">Destatis / Shapefile_Zensus2022.zip</a>`;
}

function recs(m) {
  if (!m.recommendations.length) return `<p class="muted">${t(m.notes.some(n => n.warning) || m.missing.length ? 'rep.rec.limited' : 'rep.rec.none')}</p>`;
  return `<ol class="rp-recs">${m.recommendations.map(r => {
    const base = `rep.rule.${r.id}`;
    const v = r.variant ? `.${r.variant}` : '';
    return `<li class="rp-rec"><div class="rp-rec-h"><span class="mono">${r.id}</span><b>${t(`${base}.t`)}</b><span class="badge ${r.basis === 'projekt' ? 'neutral' : r.basis === 'dq' ? 'warn' : 'info'}">${t(`rep.basis.${r.basis}`)}</span></div>
      <dl><div><dt>${t('rep.rec.fact')}</dt><dd>${esc(F.text(`${base}.f${v}`, r.facts))}</dd></div>
      <div><dt>${t('rep.rec.rec')}</dt><dd>${esc(t(`${base}.r`))}</dd></div>
      <div><dt>${t('rep.rec.need')}</dt><dd>${esc(t(`${base}.n`))}</dd></div>
      ${r.threshold ? `<div><dt>${t('rep.rec.threshold')}</dt><dd>${esc(F.value(r.threshold))} · ${esc(t(`rep.basis.${r.basis}.long`))}</dd></div>` : ''}</dl></li>`;
  }).join('')}</ol>`;
}

// Catchment and coverage rate explained in one sentence, from the values of the report itself (weekday).
function twoRates(m) {
  const sc = (m.metrics || {}).scope || {};
  const e = sc.served ? sc.served.werktag : null;
  const q = sc.adequate ?? null;
  if (e == null || q == null) return '';
  return `<p class="rp-lead" id="rpTwoRates">${keepDays(esc(t('ans.twoRates', { e: F.value({ v: e, f: 'pct' }), q: F.value({ v: q, f: 'pct' }) })))}</p>`;
}

function sheet(m) {
  const title = t(m.titleKey);
  const scope = F.label(m.scope.name) + (m.scope.kreis ? ` · ${t(`kreisShort.${m.scope.kreis}`)}` : '');
  const warnings = m.notes.filter(n => n.warning);
  const missing = warnings.map(n => callout(esc(F.text(n.key, n.vars)), 'warn', 'alert')).join('') + (m.missing || []).map(x => callout(t(`rep.missing.${x}`), 'warn', 'alert')).join('');
  return `<article class="rp-sheet" id="rpSheet" data-type="${esc(m.type)}" aria-label="${esc(title)}">
    <header class="rp-head"><div class="rp-brand">${REPORT_LOGO}<div><b>Ingobility</b><span>${t('app.tagline')}</span></div></div>
      <div class="rp-docmeta"><span>${t('rep.doc.kind')}</span><span class="mono">${esc(m.format)} ${esc(m.version)}</span></div></header>
    <div class="rp-titleblock"><div class="rp-kicker">${t('rep.kicker')}</div><h1 id="rpTitle">${esc(title)}</h1>
      <p class="rp-scope">${esc(scope)} · ${esc(t(`day.${m.config.day}`))}</p></div>
    ${stands(m)}${missing}
    <section class="rp-sec rp-sumsec"><h2>${t('rep.sec.summary')}</h2>${twoRates(m)}<ul class="rp-summary">${m.summary.map(s => `<li>${esc(F.text(s.key, s.vars))}</li>`).join('')}</ul></section>
    <section class="rp-sec rp-kpisec"><h2>${t('rep.sec.kpis')}</h2>${kpiCards(m)}<p class="rp-note">${t('rep.kpis.note')}</p></section>
    ${m.type === 'management' ? `<p class="rp-p1note" id="rpP1Note">${t('rep.foot.independent')} ${t('rep.p1.note')}</p>` : ''}
    <section class="rp-sec"><h2>${t('rep.sec.charts')}</h2><div class="rp-figs">${m.charts.map(c => `<figure class="rp-fig"><figcaption>${t(c.title)}</figcaption>${chartSvg(c, F)}</figure>`).join('')}</div></section>
    <section class="rp-sec"><h2>${t('rep.sec.tables')}</h2>${m.tables.map(tableHtml).join('')}
      ${m.notes.filter(n => !n.warning).map(n => `<p class="rp-note">${icon('info', 'sm')}${esc(F.text(n.key, n.vars))}</p>`).join('')}</section>
    <section class="rp-sec"><h2>${t('rep.sec.recs')}</h2><p class="rp-note">${t('rep.rec.intro')}</p>${recs(m)}</section>
    <section class="rp-sec"><h2>${t('rep.sec.method')}</h2>
      <dl class="rp-defs">${m.kpis.map(k => `<div><dt>${t(`rep.kpi.${k.id}`)}</dt><dd>${t(`rep.def.${k.id}`)}</dd></div>`).join('')}</dl>
      <h3>${t('rep.sec.limits')}</h3><ul class="rp-limits">${m.limits.map(l => `<li>${t(l)}</li>`).join('')}</ul>
      <p class="rp-legend">${['soll', 'mess', 'mod', 'abg'].map(d => `<span class="rp-leg-i">${dtype(d)} ${esc(t(`dt.${d}.long`))}</span>`).join('')}</p></section>
    <section class="rp-sec"><h2>${t('rep.sec.sources')}</h2><ol class="rp-sources">${m.sources.map(s => `<li>${sourceText(s)}</li>`).join('')}</ol>
      <p class="rp-note">${t('rep.src.note')}</p></section>
    <footer class="rp-foot"><span>${t('rep.foot.independent')}</span><span>${t('rep.foot.author')}</span></footer>
  </article>`;
}

// ---- view -------------------------------------------------------------------

function bindActions(root) {
  const cfgRoot = root.querySelector('#rpCfg');
  const go = patch => { rememberFocus(root); goCfg(patch); };
  root.querySelectorAll('.rp-type').forEach(b => b.addEventListener('click', () => go({ typ: b.dataset.typ })));
  const ks = root.querySelector('#rpKreis');
  if (ks) ks.addEventListener('change', () => go({ kreis: ks.value }));
  const gs = root.querySelector('#rpGem');
  if (gs) gs.addEventListener('change', () => go({ gem: gs.value }));
  bindSeg(root, 'rpDay', d => go({ day: d }));
  if (cfgRoot) restoreFocus(root);
  const need = fn => () => { if (model) fn(); };
  root.querySelector('#rpPrint').addEventListener('click', need(() => {
    const prev = document.title;
    document.title = `Ingobility – ${t(model.titleKey)} – ${F.label(model.scope.name)}`;
    onAfterPrint = () => { document.title = prev; window.removeEventListener('afterprint', onAfterPrint); onAfterPrint = null; };
    window.addEventListener('afterprint', onAfterPrint);
    window.print();
  }));
  root.querySelector('#rpJson').addEventListener('click', need(() => downloadJson(`ingobility_bericht_${model.type}.json`, reportJson(model))));
  root.querySelector('#rpTables').addEventListener('click', need(() => downloadJson(`ingobility_bericht_${model.type}_tabellen.json`, workbookTables(model, F))));
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-csv]');
    if (!b || !model) return;
    const c = tableCsv(model, b.dataset.csv, F);
    downloadCsv(c.name, c.header, c.rows);
  });
}

export async function render(root) {
  const navAt = navId();
  const raw = { type: S.p.typ || 'management', day: S.day, kreis: S.kreis, ags: S.p.gem || '' };
  // On narrow screens the configuration stacks above the report sheet: one button at the top leads
  // straight to the sheet and takes the keyboard focus along.
  root.innerHTML = `${pageHeader({ title: t('nav.berichte'), sub: t('rep.sub'), right: `<button type="button" class="btn primary rp-jump" id="rpJump">${icon('arrowDown', 'sm')}${t('rep.toSheet')}</button>` })}
    <div class="rp-layout"><div id="rpCfg"></div><div class="rp-preview" id="rpPreview" aria-busy="true">${skeleton(6)}</div></div>`;
  root.querySelector('#rpJump').addEventListener('click', () => jumpToSheet(root));
  const src = await loadReportSources();
  if (!isCurrent(navAt)) return;
  F = createFormat({ lang: lang(), t });
  const { config, errors, complete } = normalizeConfig(raw, src.o);
  root.querySelector('#rpCfg').innerHTML = configPanel(config, src.o);
  const prev = root.querySelector('#rpPreview');
  prev.removeAttribute('aria-busy');
  model = null;
  if (!complete) {
    const e = errors[0];
    const missingArea = /\.missing$/.test(e.code);
    prev.innerHTML = missingArea
      ? `<div class="empty rp-empty" role="status"><div class="ico">${icon(raw.type === 'kreis' ? 'map' : 'building')}</div><b>${t(`rep.err.${e.code}`)}</b><p>${t('rep.err.chooseHint')}</p></div>`
      : errorBox(t('rep.err.title'), t(`rep.err.${e.code}`, { value: esc(e.value) }));
  } else {
    try {
      model = buildReport(config, src);
      prev.innerHTML = (errors.length ? callout(t(`rep.err.${errors[0].code}`, { value: esc(errors[0].value) }), 'warn', 'alert') : '') + sheet(model);
    } catch (err) {
      prev.innerHTML = errorBox(t('rep.err.title'), esc(err.message));
    }
  }
  if (!src.acc || !src.dq) {
    prev.insertAdjacentHTML('beforebegin', loadError(!src.acc ? 'acc/acc.json' : 'dq/dq.json'));
  }
  bindActions(root);
}

function jumpToSheet(root) {
  const target = root.querySelector('#rpSheet') || root.querySelector('#rpPreview');
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.scrollIntoView({ block: 'start' });
  target.focus({ preventScroll: true });
}

export function destroy() {
  model = null;
  if (onAfterPrint) { window.removeEventListener('afterprint', onAfterPrint); onAfterPrint = null; }
}
