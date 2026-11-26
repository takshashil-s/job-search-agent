/**
 * Account-safety guard.
 *
 * Enforced inside fetchJSON(), so every request in the project passes through
 * it and no adapter can reach a blocked host -- deliberately or by accident.
 *
 * Three tiers:
 *   BLOCKED   never request, at all. Terms prohibit automated access and the
 *             realistic penalty is a restricted or banned personal account.
 *   API_HOSTS documented public JSON endpoints intended for programmatic use.
 *   anything else -> robots.txt decides (see robots.js).
 */

export class BlockedHostError extends Error {
  constructor(host, reason) {
    super(`blocked host ${host}: ${reason}`);
    this.name = 'BlockedHostError';
    this.host = host;
    this.reason = reason;
  }
}

/**
 * Never touched. The cost of being wrong here is the user's own account, which
 * is not a recoverable failure -- so this list is deliberately broad and
 * includes any job site that fronts an account you'd care about losing.
 */
export const BLOCKED = [
  ['linkedin.com', 'User Agreement forbids scraping; automation reliably triggers account restriction'],
  ['indeed.com', 'ToS forbids automated access; aggressive bot detection and IP/account bans'],
  ['glassdoor.com', 'ToS forbids scraping; tied to a personal account'],
  ['ziprecruiter.com', 'ToS forbids automated collection'],
  ['monster.com', 'ToS forbids automated collection'],
  ['careerbuilder.com', 'ToS forbids automated collection'],
  ['simplyhired.com', 'ToS forbids automated collection'],
  ['dice.com', 'ToS forbids automated collection'],
  ['naukri.com', 'ToS forbids scraping; account-bound, bans are common'],
  ['foundit.in', 'ToS forbids scraping (formerly Monster India)'],
  ['shine.com', 'ToS forbids scraping'],
  ['timesjobs.com', 'ToS forbids scraping'],
  ['instahyre.com', 'ToS forbids scraping; account-bound'],
  ['cutshort.io', 'ToS forbids scraping; account-bound'],
  ['hirist.tech', 'ToS forbids scraping; account-bound'],
  ['wellfound.com', 'ToS forbids scraping; account-bound (formerly AngelList Talent)'],
  ['angel.co', 'ToS forbids scraping; account-bound'],
  ['builtin.com', 'ToS forbids automated collection'],
  ['glassdoor.co.in', 'ToS forbids scraping; tied to a personal account'],
  ['upwork.com', 'ToS forbids scraping; account-bound'],
  ['x.com', 'ToS forbids scraping; account-bound'],
  ['twitter.com', 'ToS forbids scraping; account-bound'],
  ['facebook.com', 'ToS forbids scraping; account-bound'],
  ['google.com', 'Google Jobs results are not licensed for redistribution'],
].map(([domain, reason]) => ({ domain, reason }));

/** Documented public JSON APIs, verified reachable without credentials. */
export const API_HOSTS = [
  'boards-api.greenhouse.io',
  'api.lever.co',
  'api.eu.lever.co',  // Lever's EU instance: same API, EU-hosted accounts (SEB, TomTom, OLX)
  'api.ashbyhq.com',
  'apply.workable.com',
  'jobs.workable.com',
  'api.smartrecruiters.com',
  'www.arbeitnow.com',
  'remoteok.com',
  'himalayas.app',
  'hn.algolia.com',
  'api.adzuna.com',
  'data.usajobs.gov',
  // LLM providers for the scoring stage.
  'generativelanguage.googleapis.com',
  'api.groq.com',
];

const host = (url) => {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
};

/** Matches the domain itself and any subdomain of it, never a suffix lookalike. */
const matches = (h, domain) => h === domain || h.endsWith(`.${domain}`);

export function findBlock(url) {
  const h = host(url);
  if (!h) return null;
  return BLOCKED.find((b) => matches(h, b.domain)) ?? null;
}

export const isApiHost = (url) => {
  const h = host(url);
  if (!h) return false;
  // Workday career sites are per-tenant; the CXS path is their JSON API.
  if (/\.myworkdayjobs\.com$/.test(h)) return true;
  return API_HOSTS.some((a) => matches(h, a));
};

/**
 * Classify a URL. 'blocked' must never be requested; 'api' needs no robots
 * check; 'robots' means the caller should consult robots.txt first.
 */
export function classify(url) {
  const block = findBlock(url);
  if (block) return { policy: 'blocked', reason: block.reason, host: host(url) };
  if (isApiHost(url)) return { policy: 'api', host: host(url) };
  return { policy: 'robots', host: host(url) };
}

/** Throws BlockedHostError for anything on the never-touch list. */
export function assertAllowed(url) {
  const c = classify(url);
  if (c.policy === 'blocked') throw new BlockedHostError(c.host, c.reason);
  return c;
}
