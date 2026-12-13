// Reporting Engine, layer 6a: formatting of typed values and labels.
// Pure: the translator function and the language are passed in, so the same
// report model can be rendered in German and English (and tested in Node).

export function createFormat({ lang = 'de', t = k => k } = {}) {
  const loc = lang === 'en' ? 'en-GB' : 'de-DE';
  const nf = {};
  const num = (v, d = 0) => {
    if (v === null || v === undefined || Number.isNaN(+v)) return '–';
    const k = String(d);
    nf[k] = nf[k] || new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
    return nf[k].format(v);
  };
  const pct = (v, d = 1) => (v === null || v === undefined ? '–' : `${num(v, d)}${lang === 'de' ? ' %' : '%'}`);
  const pp = (v, d = 1) => (v === null || v === undefined ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), d)} ${lang === 'de' ? 'Pp.' : 'pp'}`);
  const date = s => {
    if (!s) return '–';
    const [y, m, d] = String(s).slice(0, 10).split('-');
    if (!d) return String(s);
    return lang === 'de' ? `${d}.${m}.${y}` : `${+d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]} ${y}`;
  };
  const list = a => (Array.isArray(a) && a.length ? a.join(', ') : '–');

  // label object -> text ({t:'kreis'|'day'|'key'|'text', v})
  function label(l) {
    if (!l) return '';
    if (typeof l === 'string') return t(l);
    if (l.t === 'kreis') return t(`kreisShort.${l.v}`);
    if (l.t === 'day') return t(`day.${l.v}`);
    if (l.t === 'key') return t(l.v).replace(/\{(\w+)\}/g, (m, n) => (l.vars && l.vars[n] ? label(l.vars[n]) : m));
    return String(l.v ?? '');
  }

  // typed value -> text
  function value(x) {
    if (x === null || x === undefined) return '–';
    if (typeof x !== 'object') return String(x);
    const v = x.v;
    switch (x.f) {
      case 'n': return num(v);
      case 'n1': return num(v, 1);
      case 'pct': return pct(v);
      case 'pp': return pp(v);
      case 'date': return date(v);
      case 'list': return list(v);
      case 'kreis': return v ? t(`kreisShort.${v}`) : '–';
      case 'kreisLong': return v ? t(`kreis.${v}`) : '–';
      case 'day': return v ? t(`day.${v}`) : '–';
      case 'pctRange': return Array.isArray(v) && v[0] !== null && v[0] !== undefined ? `${num(v[0], 1)}–${pct(v[1])}` : '–';
      case 'text': return v === null || v === undefined || v === '' ? '–' : String(v);
      default: return v === null || v === undefined ? '–' : String(v);
    }
  }

  // i18n key with typed variables
  const text = (key, vars = {}) => t(key, Object.fromEntries(Object.entries(vars).map(([k, x]) => [k, value(x)])));

  // a table cell of column type f
  function cell(col, raw) {
    switch (col.f) {
      case 'n': return num(raw);
      case 'n1': return num(raw, 1);
      case 'pct': return pct(raw);
      case 'pp': return pp(raw);
      case 'kreis': return raw ? t(`kreisShort.${raw}`) : '–';
      case 'bool': return raw ? t('rep.yes') : t('rep.no');
      case 'label': return label(raw);
      case 'typed': return value(raw);
      case 'i18nText': return raw ? (raw[lang] || raw.de || '–') : '–';
      case 'dqKind': return raw ? t(`rep.dqKind.${raw}`) : '–';
      case 'dqSev': return raw ? t(`rep.dqSev.${raw}`) : '–';
      case 'klasse': return raw ? t(`klasse.${raw}`) : '–';
      default: return raw === null || raw === undefined || raw === '' ? '–' : String(raw);
    }
  }

  return { lang, num, pct, pp, date, list, label, value, text, cell };
}
