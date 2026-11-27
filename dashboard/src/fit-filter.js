/**
 * The dashboard's Fit filter: compare a role's fit score (0-100) with a number,
 * or two for "between". Shared as source with the page (FIT_JS) so the browser
 * runs exactly what test/fit-filter.test.mjs checks.
 *
 * With no number typed yet the filter is off. Once it is on, an unscored role
 * has nothing to compare, so it is left out.
 */
export function fitMatches(fit, op, a, b) {
  const lo = Number(a);
  if (!op || a === '' || a === null || a === undefined || !Number.isFinite(lo)) return true;
  if (fit === null || fit === undefined || fit === '') return false;
  const x = Number(fit);
  switch (op) {
    case 'gte': return x >= lo;
    case 'gt': return x > lo;
    case 'eq': return x === lo;
    case 'lte': return x <= lo;
    case 'lt': return x < lo;
    case 'ne': return x !== lo;
    case 'between': {
      const hi = Number(b);
      if (b === '' || b === null || b === undefined || !Number.isFinite(hi)) return x >= lo;
      return x >= Math.min(lo, hi) && x <= Math.max(lo, hi);
    }
    default: return true;
  }
}

export const FIT_OPS = [
  ['', 'Any fit score'], ['gte', 'Fit ≥'], ['gt', 'Fit >'], ['eq', 'Fit ='],
  ['lte', 'Fit ≤'], ['lt', 'Fit <'], ['ne', 'Fit ≠'], ['between', 'Fit between'],
];

export const FIT_JS = `const fitMatches=${fitMatches.toString()};`;
