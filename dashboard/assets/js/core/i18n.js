// Internationalisation: flat key dictionaries in assets/i18n/<lang>.json,
// "{name}" placeholders, locale-aware number and date formatting.
const cache = {};
let LANG = 'de';
let DICT = {};
let FALLBACK = {};

async function fetchDict(lang) {
  if (!cache[lang]) {
    cache[lang] = fetch(`assets/i18n/${lang}.json`).then(r => {
      if (!r.ok) throw new Error(`i18n ${lang}: HTTP ${r.status}`);
      return r.json();
    });
  }
  return cache[lang];
}

export async function setLang(lang) {
  LANG = lang === 'en' ? 'en' : 'de';
  FALLBACK = await fetchDict('de');
  DICT = LANG === 'de' ? FALLBACK : await fetchDict(LANG);
  document.documentElement.lang = LANG;
  try { localStorage.setItem('ingobility-lang', LANG); } catch (e) { /* private mode */ }
}

export const lang = () => LANG;
export const locale = () => (LANG === 'de' ? 'de-DE' : 'en-GB');

export function t(key, vars) {
  let s = DICT[key] ?? FALLBACK[key];
  if (s === undefined) { console.warn('i18n: missing key', key); s = key; }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, n) => (vars[n] !== undefined ? vars[n] : m));
  return s;
}

const nf = {};
export function fmt(v, d = 0) {
  if (v === null || v === undefined || Number.isNaN(+v)) return '–';
  const k = `${LANG}|${d}`;
  nf[k] = nf[k] || new Intl.NumberFormat(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
  return nf[k].format(v);
}
export const pct = (v, d = 1) => (v === null || v === undefined ? '–' : `${fmt(v, d)}${LANG === 'de' ? ' %' : '%'}`);
export const pp = (v, d = 1) => (v === null || v === undefined ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), d)} ${LANG === 'de' ? 'Pp.' : 'pp'}`);

export function date(s) {
  if (!s) return '–';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  if (!d) return String(s);
  return LANG === 'de' ? `${d}.${m}.${y}` : `${+d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]} ${y}`;
}
export function weekday(s) {
  const dt = new Date(String(s).slice(0, 10) + 'T12:00:00');
  return dt.toLocaleDateString(locale(), { weekday: 'short' });
}
