/**
 * What to search for, derived from the candidate's profile.
 *
 * Nothing about the target role or the target employers is hard-coded: the
 * keyword searches come from the profile's titles, and the employers to
 * resolve come from the profile's company lists (named in the expectations,
 * or suggested by the parser from the resume and expectations).
 */

const uniq = (xs) => {
  const seen = new Set();
  return xs.filter((x) => {
    const k = x.toLowerCase();
    if (!x || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** Primary titles first, then fallback; trimmed, de-duplicated, capped. */
export function searchTitles(profile = {}, max = 4) {
  const t = profile.want?.titles;
  const all = Array.isArray(t) ? t : [...(t?.primary ?? []), ...(t?.fallback ?? [])];
  return uniq(all.map((s) => String(s).trim()).filter(Boolean)).slice(0, max);
}

/**
 * Fill in the keyword searches a source config leaves to the profile:
 *   - workable-board: one search per title, unless the file lists its own
 *   - successfactors: a board without a `query` searches the first title
 * Returns a new config; the input is not modified.
 */
export function applySearchPlan(config = {}, profile = {}) {
  const titles = searchTitles(profile);
  const out = { ...config };
  if (!(out['workable-board'] ?? []).length && titles.length) {
    out['workable-board'] = titles.map((query) => ({ query: query.toLowerCase(), maxPages: 5 }));
  }
  if (out.successfactors?.length) {
    out.successfactors = out.successfactors.map((e) =>
      (e.query ? e : { ...e, query: (titles[0] ?? '').toLowerCase() }));
  }
  return out;
}

/** Employer names to resolve to live boards: the profile's lists, minus exclusions. */
export function profileCompanies(profile = {}) {
  const w = profile.want ?? {};
  const banned = new Set((profile.exclude?.companies ?? []).map((c) => String(c).toLowerCase()));
  return uniq([...(w.target_companies ?? []), ...(w.suggested_companies ?? [])]
    .map((s) => String(s).trim()))
    .filter((c) => !banned.has(c.toLowerCase()));
}
