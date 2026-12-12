// Application state held in the URL hash: #/<view>?tag=..&kreis=..&<local params>
// Global filters (tag = day type, kreis = district) apply to every view;
// everything else is view-local (selection, search, compare list ...).
export const DAYS = ['werktag', 'samstag', 'sonntag'];
export const KREISE = ['09161', '09176', '09185', '09186'];
const GLOBAL_KEYS = ['tag', 'kreis', 'lang'];

export const S = { view: '', day: 'werktag', kreis: '', p: {} };

// Navigation sequence: every route() call gets a new id. Asynchronous work of a view (data, Plotly,
// worker, maps) remembers the id it started with and must not touch the DOM once it is outdated.
const NAV = { seq: 0 };
export const nextNav = () => ++NAV.seq;
export const navId = () => NAV.seq;
export const isCurrent = id => id === NAV.seq;

// Links from the previous single-page version (#tag=..&kreis=..&gem=..&linie=..)
// are translated into the new routes so shared links keep working.
function translateLegacy(h) {
  const old = new URLSearchParams(h);
  const q = new URLSearchParams();
  for (const k of ['tag', 'kreis', 'lang']) if (old.get(k)) q.set(k, old.get(k));
  let view = 'abdeckung';
  if (old.get('gem')) { view = 'gemeinden'; q.set('sel', old.get('gem')); }
  else if (old.get('linie')) { view = 'linien'; q.set('sel', old.get('linie')); }
  else if (old.get('klasse')) { view = 'haltestellen'; q.set('klasse', old.get('klasse')); }
  const s = q.toString();
  return `/${view}${s ? '?' + s : ''}`;
}

export function parseHash(defaultView) {
  let h = location.hash.replace(/^#/, '');
  if (h && !h.startsWith('/')) {
    h = translateLegacy(h);
    history.replaceState(null, '', '#' + h);
  }
  const [path, qs = ''] = h.replace(/^\//, '').split('?');
  const q = new URLSearchParams(qs);
  S.view = path || defaultView;
  S.day = DAYS.includes(q.get('tag')) ? q.get('tag') : 'werktag';
  S.kreis = KREISE.includes(q.get('kreis')) ? q.get('kreis') : '';
  S.p = {};
  for (const [k, v] of q) if (!GLOBAL_KEYS.includes(k)) S.p[k] = v;
  return { lang: q.get('lang') };
}

export function href(view, params = {}, opts = {}) {
  const q = new URLSearchParams();
  const day = opts.day ?? S.day;
  const kreis = opts.kreis ?? S.kreis;
  if (day !== 'werktag') q.set('tag', day);
  if (kreis) q.set('kreis', kreis);
  for (const [k, v] of Object.entries(params)) if (v !== '' && v !== null && v !== undefined) q.set(k, v);
  const s = q.toString();
  return `#/${view}${s ? '?' + s : ''}`;
}

// Navigate (renders via hashchange).
export function go(view, params = {}) { location.hash = href(view, params); }

// The newest state is the URL itself. S follows the URL only once the router has handled the
// hashchange, and a second input (e.g. district right after day) can arrive before that.
// Changes are therefore merged into the current URL, never rebuilt from S.
function urlState() {
  const h = location.hash.replace(/^#/, '');
  if (!h.startsWith('/')) return null;                     // legacy link, translated by the router
  const [path, qs = ''] = h.slice(1).split('?');
  const q = new URLSearchParams(qs);
  const p = {};
  for (const [k, v] of q) if (!GLOBAL_KEYS.includes(k)) p[k] = v;
  return { view: path || S.view, day: DAYS.includes(q.get('tag')) ? q.get('tag') : 'werktag',
    kreis: KREISE.includes(q.get('kreis')) ? q.get('kreis') : '', p };
}

// Change a global filter and re-render the current view (local params kept).
// Other filters keep their newest value; the last change of the same filter wins.
export function setGlobal(patch) {
  const u = urlState() || { view: S.view, day: S.day, kreis: S.kreis, p: S.p };
  const day = patch.day ?? u.day;
  const kreis = patch.kreis ?? u.kreis;
  location.hash = href(u.view, u.p, { day, kreis });
}

// Update view-local params in the URL without a full re-render.
export function setLocal(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === '' || v === null || v === undefined) delete S.p[k]; else S.p[k] = String(v);
  }
  const u = urlState();
  if (u && u.view !== S.view) return;                     // a newer navigation is pending: do not undo it
  history.replaceState(null, '', href(S.view, S.p, u ? { day: u.day, kreis: u.kreis } : {}));
}

export const filtered = () => !!S.kreis;
