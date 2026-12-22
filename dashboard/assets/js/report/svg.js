// Reporting Engine, layer 6b: print-safe charts as inline SVG.
// Report charts are static figures (no hover needed on paper), so they are
// drawn as SVG strings: no chart library, identical on screen and in print,
// testable in Node. Colours follow the design system (day types, petrol, terracotta).

export const COLORS = {
  day: { werktag: '#0B4F5E', samstag: '#4FA6BA', sonntag: '#B44B07' },
  bar: '#0F6275', strong: '#0B192C', ref: '#B44B07', grid: '#E2E8F0', text: '#334155', muted: '#64748B',
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const niceMax = v => {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map(f => f * p).find(x => x >= v) || 10 * p;
};

// horizontal bars with labels left, values right, optional reference line
export function hbars(ch, F, { width = 640 } = {}) {
  const items = ch.items || [];
  const rowH = 26, top = ch.ref ? 22 : 8, left = Math.min(220, Math.max(110, ...items.map(i => F.label(i.label).length * 6.6 + 12))), right = 70;
  const h = top + items.length * rowH + 8;
  const max = ch.max || niceMax(Math.max(0, ...items.map(i => i.value).filter(Number.isFinite), Number.isFinite(ch.ref?.value) ? ch.ref.value : 0));
  const x = v => left + ((width - left - right) * Math.max(0, v)) / max;
  const fmtV = v => (ch.unit === 'pct' ? F.pct(v) : F.num(v, ch.unit === 'n1' ? 1 : 0));
  const bars = items.map((it, i) => {
    const y = top + i * rowH;
    const col = it.day ? COLORS.day[it.day] : it.strong ? COLORS.strong : COLORS.bar;
    const lab = F.label(it.label);
    const valid = Number.isFinite(it.value);
    const end = valid ? x(it.value) : left;
    const rect = valid ? `<rect x="${left}" y="${y + 5}" width="${(end - left).toFixed(1)}" height="15" rx="2" fill="${col}"/>` : '';
    return `<text x="${left - 8}" y="${y + 16}" text-anchor="end" class="rp-sv-l"${it.strong ? ' font-weight="600"' : ''}>${esc(lab.length > 30 ? lab.slice(0, 29) + '…' : lab)}</text>
      ${rect}
      <text x="${end + 6}" y="${y + 16}" class="rp-sv-v">${esc(fmtV(it.value))}</text>`;
  }).join('');
  const ref = Number.isFinite(ch.ref?.value)
    ? `<line x1="${x(ch.ref.value).toFixed(1)}" x2="${x(ch.ref.value).toFixed(1)}" y1="${top - 4}" y2="${h - 6}" stroke="${COLORS.ref}" stroke-width="1.5" stroke-dasharray="4 3"/>
       <text x="${x(ch.ref.value).toFixed(1)}" y="${top - 8}" text-anchor="middle" class="rp-sv-r">${esc(F.label(ch.ref.label))} ${esc(fmtV(ch.ref.value))}</text>` : '';
  return svg(width, h, `${ref}${bars}`, F.text(ch.title));
}

// grouped vertical bars: groups (e.g. districts) x series (day types)
export function groupedBars(ch, F, { width = 640 } = {}) {
  const groups = ch.groups || [], series = ch.series || [];
  const h = 230, top = 14, bottom = 44, left = 56, right = 8;
  const max = niceMax(Math.max(0, ...groups.flatMap(g => g.values.filter(Number.isFinite))));
  const gw = (width - left - right) / Math.max(1, groups.length), bw = Math.min(26, (gw - 16) / Math.max(1, series.length));
  const y = v => top + (h - top - bottom) * (1 - v / max);
  const ticks = [0, 0.5, 1].map(f => f * max);
  const grid = ticks.map(v => `<line x1="${left}" x2="${width - right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${COLORS.grid}"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end" class="rp-sv-a">${esc(F.num(v))}</text>`).join('');
  const bars = groups.map((g, gi) => {
    const x0 = left + gi * gw + (gw - bw * series.length) / 2;
    return g.values.map((v, si) => !Number.isFinite(v) || v === 0
      ? `<text x="${x0 + (si + 0.5) * bw}" y="${h - bottom - 4}" text-anchor="middle" class="rp-sv-v">${esc(F.num(v))}</text>`
      : `<rect x="${(x0 + si * bw).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${(h - bottom - y(v)).toFixed(1)}" fill="${COLORS.day[series[si]] || COLORS.bar}"><title>${esc(F.label(g.label))} · ${esc(F.label({ t: 'day', v: series[si] }))}: ${esc(F.num(v))}</title></rect>`).join('')
      + `<text x="${(left + gi * gw + gw / 2).toFixed(1)}" y="${h - bottom + 16}" text-anchor="middle" class="rp-sv-l">${esc(F.label(g.label))}</text>`;
  }).join('');
  const legend = series.map((s, i) => `<rect x="${left + i * 110}" y="${h - 16}" width="10" height="10" fill="${COLORS.day[s]}"/><text x="${left + i * 110 + 14}" y="${h - 7}" class="rp-sv-a">${esc(F.label({ t: 'day', v: s }))}</text>`).join('');
  return svg(width, h, `${grid}${bars}${legend}`, F.text(ch.title));
}

// one horizontal bar per day type, in the day-type colours
export function dayBars(ch, F, { width = 640 } = {}) {
  return hbars({ ...ch, kind: 'hbars', max: null }, F, { width });
}

function svg(w, h, body, title) {
  return `<svg class="rp-svg" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMinYMin meet"><title>${esc(title)}</title>${body}</svg>`;
}

export function chartSvg(ch, F, opts) {
  if (ch.kind === 'hbars') return hbars(ch, F, opts);
  if (ch.kind === 'groupedBars') return groupedBars(ch, F, opts);
  if (ch.kind === 'dayBars') return dayBars(ch, F, opts);
  throw new Error(`report: unknown chart kind ${ch.kind}`);
}
