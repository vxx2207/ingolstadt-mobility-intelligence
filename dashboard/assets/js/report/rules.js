// Reporting Engine, layer 3: rule-based review recommendations.
// Each rule is a pure function of already computed metrics. A rule fires only
// on an observed fact and returns the fact (typed values), the threshold and
// its basis. Wording lives in the i18n files (rep.rule.<id>.*). The output is a
// recommendation to REVIEW, never a decision: no rule claims that more service
// is economical, and supply gaps in the data are reported as suspicions.

// typed values: formatted by the renderer in the current language
export const V = {
  n: v => ({ v, f: 'n' }), n1: v => ({ v, f: 'n1' }), pct: v => ({ v, f: 'pct' }), pp: v => ({ v, f: 'pp' }),
  date: v => ({ v, f: 'date' }), text: v => ({ v, f: 'text' }), list: v => ({ v, f: 'list' }),
};

// thresholds; "projekt" = set by this project for reporting, not an official limit
export const THRESHOLDS = {
  coverage80: { value: 80, basis: 'leitlinie' },        // share of residents within the catchment radius
  belowParent: { value: -5, basis: 'projekt' },         // pp below the enclosing area
  sundayRatio: { value: 25, basis: 'projekt' },         // Sunday stop departures in % of weekday
  unresolvedWalk: { value: 10, basis: 'projekt' },      // unresolved residents in % (walking model)
};

const fired = (id, basis, threshold, facts, extra = {}) => ({ id, basis, threshold, facts, ...extra });

export const RULES = [
  {
    id: 'PR-01', levels: ['region', 'district', 'municipality'],
    eval: ({ m, ranking }) => {
      const th = THRESHOLDS.coverage80;
      if (m.level === 'municipality') {
        return m.meets80 === false && Number.isFinite(m.covered) && m.covered < th.value ? fired('PR-01', th.basis, V.pct(th.value), { covered: V.pct(m.covered), name: V.text(m.name) }, { variant: 'single' }) : null;
      }
      if (!Number.isFinite(m.below80) || !ranking || ranking.length !== m.municipalities || ranking.some(r => typeof r.meets80 !== 'boolean')) return null;
      const low = ranking.filter(r => r.meets80 === false);
      return low.length ? fired('PR-01', th.basis, V.pct(th.value), { n: V.n(low.length), total: V.n(m.municipalities), list: V.list(low.slice(0, 5).map(r => r.gemeinde)) }, { variant: 'many' }) : null;
    },
  },
  {
    id: 'PR-02', levels: ['district', 'municipality'],
    eval: ({ m, parent }) => {
      const th = THRESHOLDS.belowParent;
      if (!parent || !Number.isFinite(m.adequate) || !Number.isFinite(parent.adequate)) return null;
      const d = m.adequate - parent.adequate;
      return d <= th.value ? fired('PR-02', th.basis, V.pp(th.value), { own: V.pct(m.adequate), parent: V.pct(parent.adequate), diff: V.pp(d), parentName: V.text(parent.name || '') }) : null;
    },
  },
  {
    id: 'PR-03', levels: ['region', 'district', 'municipality'],
    eval: ({ m }) => {
      const th = THRESHOLDS.sundayRatio;
      const r = m.ratio.sonntag;
      if (![m.dep.werktag, m.dep.sonntag, m.noSunday, m.served.sonntag, m.served.werktag].every(Number.isFinite)
          || m.dep.werktag <= 0) return null;
      return Number.isFinite(r) && r < th.value ? fired('PR-03', th.basis, V.pct(th.value), { ratio: V.pct(r), servedSun: V.pct(m.served.sonntag), servedWk: V.pct(m.served.werktag), noSun: V.n(m.noSunday) }) : null;
    },
  },
  {
    id: 'PR-04', levels: ['region', 'district', 'municipality'],
    eval: ({ m }) => (Number.isFinite(m.dep.werktag) && Number.isFinite(m.classes.unter_grenzwert) && m.classes.unter_grenzwert > 0
      ? fired('PR-04', 'leitlinie', null, { n: V.n(m.classes.unter_grenzwert), halts: V.n(m.halts) }) : null),
  },
  {
    id: 'PR-05', levels: ['region', 'district', 'municipality'],
    eval: ({ m }) => (Number.isFinite(m.dep.werktag) && Number.isFinite(m.classes.keine_abfahrt) && m.classes.keine_abfahrt > 0 ? fired('PR-05', 'leitlinie', null, { n: V.n(m.classes.keine_abfahrt) }) : null),
  },
  {
    id: 'PR-06', levels: ['region', 'district', 'municipality'],
    eval: ({ walk }) => {
      const th = THRESHOLDS.unresolvedWalk;
      return walk && Number.isFinite(walk.unresolved) && Number.isFinite(walk.unresolvedShare) && walk.unresolvedShare > th.value
        ? fired('PR-06', th.basis, V.pct(th.value), { share: V.pct(walk.unresolvedShare), pop: V.n(walk.unresolved) }) : null;
    },
  },
  {
    id: 'PR-07', levels: ['region'],
    eval: ({ dq }) => (dq && dq.critical.length
      ? fired('PR-07', 'dq', null, { n: V.n(dq.critical.length), ids: V.list(dq.critical.map(r => r.id)) }) : null),
  },
];

// Evaluate all rules for a scope; order is the fixed rule order (stable, reproducible).
export function evaluateRules(ctx) {
  return RULES.filter(r => r.levels.includes(ctx.m.level)).map(r => r.eval(ctx)).filter(Boolean);
}
