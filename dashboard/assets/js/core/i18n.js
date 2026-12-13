// Internationalisation: flat key dictionaries in assets/i18n/<lang>.json,
// "{name}" placeholders, locale-aware number and date formatting.
const cache = {};
let LANG = 'de';          // language that is actually active (texts, formats, html[lang])
let REQUESTED = 'de';     // language of the newest request, possibly still loading
let REQ = 0;              // id of the newest language request ("latest request wins")
let DICT = {};
let FALLBACK = {};

// One shared request per language. A failed request is removed from the cache,
// so the next attempt fetches again instead of reusing the rejection.
function fetchDict(lang) {
  if (!cache[lang]) {
    const p = fetch(`assets/i18n/${lang}.json`).then(r => {
      if (!r.ok) throw new Error(`i18n ${lang}: HTTP ${r.status}`);
      return r.json();
    });
    cache[lang] = p;
    p.catch(() => { if (cache[lang] === p) delete cache[lang]; });
  }
  return cache[lang];
}

// Switch the language. The dictionaries are loaded into local variables first;
// the global state (dictionary, LANG, html[lang], stored choice) changes only if
// this is still the newest request. Returns true when this request was applied,
// false when a newer request superseded it (the caller must then not re-render).
// A failure of the newest request leaves the previous language fully active.
export async function setLang(lang) {
  const want = lang === 'en' ? 'en' : 'de';
  const id = ++REQ;
  REQUESTED = want;
  let fb, dict;
  try {
    fb = await fetchDict('de');
    dict = want === 'de' ? fb : await fetchDict(want);
  } catch (e) {
    if (id !== REQ) return false;
    REQUESTED = LANG;               // nothing pending any more; the active language stays
    throw e;
  }
  if (id !== REQ) return false;
  FALLBACK = fb;
  DICT = dict;
  LANG = want;
  document.documentElement.lang = want;
  try { localStorage.setItem('ingobility-lang', want); } catch (e) { /* private mode */ }
  return true;
}

// newest requested language (differs from lang() while a request is loading)
export const requestedLang = () => REQUESTED;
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
