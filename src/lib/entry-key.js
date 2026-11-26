/**
 * What identifies a board, per kind of entry: a Workday tenant and site, a
 * slug, a career-site host (Teamtailor on a company domain, SuccessFactors),
 * or an aggregator's search. Falling through to `${tenant}/${site}` for a
 * host-only entry made every one of them "undefined/undefined", so all but the
 * first were silently dropped as duplicates.
 */
export const entryKey = (x) => (x.tenant ? `wd:${x.tenant}/${x.site}`
  : x.slug ? `slug:${x.slug}${x.region ? `@${x.region}` : ''}`
    : x.host ? `host:${x.host}`
      : `q:${x.query}@${x.location ?? ''}`).toLowerCase();
