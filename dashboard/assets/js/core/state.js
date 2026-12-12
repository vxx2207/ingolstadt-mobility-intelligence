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

// Two states are kept apart:
//  - the desired state is the URL. Every input writes it at once (setGlobal, setLocal, links, go),
//    so it always holds the newest choice of view, day, district, local parameters and language;
//  - the rendered state S follows the URL only once the router has handled the hashchange.
// A second input can arrive in between (a district right after a day, a module link right after a
// filter). Everything that builds a new URL therefore starts from the desired state, never from S.
// Invariants: the view and its local parameters belong to one URL and are never carried into another
// module; day, district and an explicit ?lang= are global and kept by every navigation until the
// user changes them.
const LANGS = ['de', 'en'];
function urlState() {
  const h = location.hash.replace(/^#/, '');
  if (!h.startsWith('/')) return null;                     // legacy link, translated by the router
  const [path, qs = ''] = h.slice(1).split('?');
  const q = new URLSearchParams(qs);
  const p = {};
  for (const [k, v] of q) if (!GLOBAL_KEYS.includes(k)) p[k] = v;
  return { view: path || S.view, day: DAYS.includes(q.get('tag')) ? q.get('tag') : 'werktag',
    kreis: KREISE.includes(q.get('kreis')) ? q.get('kreis') : '', lang: LANGS.includes(q.get('lang')) ? q.get('lang') : '', p };
}
const desired = () => urlState() || { view: S.view, day: S.day, kreis: S.kreis, lang: '', p: S.p };

// Link or URL for a view. Day, district and the explicit language come from the desired state unless
// given in opts; params are the local parameters of the target view only.
export function href(view, params = {}, opts = {}) {
  const u = desired();
  const day = opts.day ?? u.day;
  const kreis = opts.kreis ?? u.kreis;
  const lng = opts.lang ?? u.lang;
  const q = new URLSearchParams();
  if (day !== 'werktag') q.set('tag', day);
  if (kreis) q.set('kreis', kreis);
  if (lng) q.set('lang', lng);
  for (const [k, v] of Object.entries(params)) if (v !== '' && v !== null && v !== undefined && !GLOBAL_KEYS.includes(k)) q.set(k, v);
  const s = q.toString();
  return `#/${view}${s ? '?' + s : ''}`;
}

// App links are rendered with the global state of their render. Right before a link is used, its
// target view and local parameters are kept and its global part is taken from the desired state, so a
// filter chosen after the last render is not lost (main.js calls this for click, keyboard, middle
// click, context menu and drag). Links in this app never set a global filter themselves; filters
// change only through setGlobal().
export function currentLink(h) {
  if (!h || !h.startsWith('#/')) return h;
  const [path, qs = ''] = h.slice(2).split('?');
  const p = {};
  for (const [k, v] of new URLSearchParams(qs)) if (!GLOBAL_KEYS.includes(k)) p[k] = v;
  return href(path, p);
}

// Navigate (renders via hashchange).
export function go(view, params = {}) { location.hash = href(view, params); }

// Newest desired state (URL, including an explicit ?lang=) for views that change global and local
// parameters together, e.g. the report scope. Falls back to S for legacy links. p is a copy.
export function currentState() {
  const u = desired();
  return { ...u, p: { ...u.p } };
}

// Change a global filter and re-render the current view (local params and ?lang= kept).
// Other filters keep their newest value; the last change of the same filter wins.
export function setGlobal(patch) {
  const u = desired();
  location.hash = href(u.view, u.p, { day: patch.day ?? u.day, kreis: patch.kreis ?? u.kreis });
}

// A language choice replaces an explicit ?lang= of the URL at once (no new history entry, no
// re-render), so inputs made while the dictionary loads keep the new choice. Without ?lang= the
// URL stays as it is. Returns the previous explicit value.
export function setUrlLang(l) {
  const u = urlState();
  if (!u || !u.lang || u.lang === l) return u ? u.lang : '';
  history.replaceState(null, '', href(u.view, u.p, { lang: l }));
  return u.lang;
}

// Update view-local params in the URL without a full re-render.
export function setLocal(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === '' || v === null || v === undefined) delete S.p[k]; else S.p[k] = String(v);
  }
  const u = urlState();
  if (u && u.view !== S.view) return;                     // a newer navigation is pending: do not undo it
  history.replaceState(null, '', href(S.view, S.p));
}

export const filtered = () => !!S.kreis;
