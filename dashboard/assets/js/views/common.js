// Building blocks reused across analysis views.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt, pct, locale } from '../core/i18n.js';
import { S, href } from '../core/state.js';
import { kreisName, scopeKpis } from '../core/data.js';
import { badge } from '../core/ui.js';

// 4.0: the selected district and day are shown once, in the filter bar (and the answer sentence names the
// district). The page headers no longer repeat them; the helpers stay so the views need no change.
export const scopeChip = () => '';
export const dayChip = () => '';

// 4.0 "answer first": one everyday sentence above the key figures that answers the current selection.
// Only values that are already loaded and shown on the page; no sentence when a value is missing.
// The selected district leads the sentence, so the sentence itself stays the same for region and district.
export function answer(text, { scoped = true } = {}) {
  if (!text) return '';
  const lead = scoped && S.kreis ? `${esc(t('ans.scope', { area: kreisName(S.kreis) }))} ` : '';
  return `<p class="answer" id="pageAnswer">${lead}${text}</p>`;
}
const has = v => v != null && Number.isFinite(+v);
// Residents with at least one planned departure within walking distance (model) on the selected day,
// next to the weekday value; on weekdays next to the Sunday value. With quote=true the weekday sentence
// names the coverage rate, a Mo–Fr value, instead of the Sunday comparison (coverage page).
export function coverageAnswer({ quote = false } = {}) {
  const k = scopeKpis(S.kreis, S.day);
  const bd = k.bedient || {};
  const other = S.day === 'werktag' ? 'sonntag' : 'werktag';
  const when = t(`ans.when.${S.day}`);
  if (!has(bd[S.day])) return '';
  if (quote && S.day === 'werktag') return has(k.quote) ? answer(t('ans.ab', { when, v: pct(bd[S.day], 1), q: pct(k.quote, 1) })) : '';
  if (!has(bd[other])) return '';
  return answer(t('ans.cov', { when, v: pct(bd[S.day], 1), other: t(`ans.other.${other}`), o: pct(bd[other], 1) }));
}

// The two headline shares side by side, explained in one sentence: catchment (at least one departure) and
// the stricter coverage rate with sufficiently frequent service. Both are weekday values of the shown area.
export function twoRatesNote() {
  const k = scopeKpis(S.kreis, 'werktag');
  const e = (k.bedient || {}).werktag;
  if (!has(e) || !has(k.quote)) return '';
  return `<p class="answer-note" id="twoRates">${keepDays(esc(t('ans.twoRates', { e: pct(e, 1), q: pct(k.quote, 1) })))}</p>`;
}
// "Mo–Fr" / "Mon–Fri" is never broken after the dash (escaped text in, html out)
export const keepDays = html => html.replace(/(Mo–Fr|Mon–Fri)/g, '<span style="white-space:nowrap">$1</span>');

// Implementation state per phase, read from the module registry (modules.json), never from a text:
// a phase is implemented when it has a live module (modules without a phase belong to phase 1), and
// planned when one of its modules is planned and none is live. The list helper joins "1, 2 und 3".
export function phaseState(mods) {
  const live = new Set([1, ...mods.filter(m => m.status === 'live' && m.phase > 1).map(m => m.phase)]);
  const planned = new Set(mods.filter(m => m.status === 'planned' && !live.has(m.phase)).map(m => m.phase));
  const asc = x => [...x].sort((a, b) => a - b);
  const list = ns => new Intl.ListFormat(locale(), { type: 'conjunction' }).format(ns.map(String));
  return { done: asc(live), planned: asc(planned), list };
}

export const mini = (v, l, extra = '') => `<div class="mini"><div class="v">${v}</div><div class="l">${l}</div>${extra}</div>`;

export function klasseBadge(k) {
  const kind = k === 'erfuellt' ? 'ok' : k === 'unter_grenzwert' ? 'warn' : 'neutral';
  return badge(kind, t(`klasse.${k}`));
}

export function flagBadges(flags) {
  return flags.map(f => badge(f === 'keinSonntag' ? 'neutral' : f === 'einzel' ? 'info' : 'warn', t(`flag.${f}`))).join(' ');
}

export function hours() {
  return Array.from({ length: 30 }, (_, h) => (h < 24 ? String(h).padStart(2, '0') : `${String(h - 24).padStart(2, '0')}⁺`));
}

export function emptyDetail(text, ico = 'arrowRight') {
  return `<div class="empty"><div class="ico">${icon(ico)}</div><b>${t('ui.noSelection')}</b><p>${text}</p></div>`;
}

export const linkTo = (view, params, label) => `<a href="${href(view, params)}">${label}</a>`;
export const n = v => fmt(v);

export { revealDetail } from '../core/ui.js';
