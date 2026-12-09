// Building blocks reused across analysis views.
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, fmt } from '../core/i18n.js';
import { S, href } from '../core/state.js';
import { kreisName } from '../core/data.js';
import { badge } from '../core/ui.js';

export function scopeChip() {
  return S.kreis
    ? `<span class="scope filtered">${icon('filter', 'sm')}${t('scope.filtered')}: <b>${esc(kreisName(S.kreis))}</b></span>`
    : `<span class="scope">${icon('globe', 'sm')}${t('scope.region')}: <b>${t('scope.regionName')}</b></span>`;
}

export function dayChip() {
  return `<span class="scope">${icon('calendar', 'sm')}${t('flt.day')}: <b>${t(`day.${S.day}`)}</b></span>`;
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

// On stacked (narrow) layouts bring the detail panel into view after a selection.
export function revealDetail(id) {
  const el = document.getElementById(id);
  if (!el || window.innerWidth > 1400) return;
  const r = el.getBoundingClientRect();
  if (r.top > window.innerHeight - 80 || r.bottom < 60) el.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
