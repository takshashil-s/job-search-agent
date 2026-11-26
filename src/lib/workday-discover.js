/**
 * Find a company's Workday board from its name alone.
 *
 * Workday publishes no tenant or site directory (every /wday/cxs discovery
 * path returns 406), so the pair has to be probed. Done naively that's
 * hosts x sites requests per company; instead this resolves the host first --
 * a wrong host is an immediate DNS failure, so eight cheap probes eliminate
 * most of the space -- then enumerates site names only on the live host.
 *
 * Results (hits and misses both) are cached to disk so a company is never
 * probed twice.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fetchJSON, mapLimit, sleep } from './http.js';

const CACHE = 'data/workday-tenants.json';

const HOSTS = ['wd1', 'wd3', 'wd5', 'wd2', 'wd12', 'wd10', 'wd101', 'wd103'];

const siteNames = (t) => {
  const T = t.charAt(0).toUpperCase() + t.slice(1);
  return [
    'External', 'External_Career_Site', 'ExternalCareerSite', 'Careers', 'careers',
    'External_Careers', 'external', 'Global_Careers', 'External_Experienced',
    `${t}_Careers`, `${t}Careers`, `${t}careers`, `${T}_Careers`, `${T}Careers`,
    `${t}ExternalCareerSite`, `${T}ExternalCareerSite`, `${t}_External`,
    'Professional_Careers', 'jobs', 'Search',
  ];
};

/** Slug candidates for a company name: "Johnson & Johnson" -> jnj is hopeless,
 *  but "Thermo Fisher" -> thermofisher works. Cheap guesses only. */
export const tenantCandidates = (name) => {
  const clean = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  return [...new Set([words.join(''), words[0], words.join('-')])].filter((s) => s && s.length > 2);
};

const loadCache = () => {
  if (!existsSync(CACHE)) return {};
  try { return JSON.parse(readFileSync(CACHE, 'utf8')); } catch { return {}; }
};

const saveCache = (c) => {
  mkdirSync('data', { recursive: true });
  writeFileSync(CACHE, JSON.stringify(c, null, 2));
};

export const probe = async (tenant, host, site) => {
  const data = await fetchJSON(
    `https://${tenant}.${host}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: '' }),
      retries: 0,
      timeout: 8000,
    }
  );
  return typeof data.total === 'number' ? data.total : null;
};

/**
 * Phase 1: which wdN host does this tenant live on?
 *
 * Every wdN subdomain resolves (shared infrastructure), so DNS tells us
 * nothing. The status code does: the tenant's real host serves robots.txt as
 * 200, while the others answer 422 or 500. Requiring exactly 200 turns this
 * into a precise 8-request filter -- accepting <500 instead silently picks the
 * wrong host and dooms phase 2.
 *
 * Returns every host that answers 200; a tenant normally has one.
 */
async function findHosts(tenant) {
  const live = [];
  for (const host of HOSTS) {
    try {
      const res = await fetch(`https://${tenant}.${host}.myworkdayjobs.com/robots.txt`, {
        method: 'HEAD',
        signal: AbortSignal.timeout(6000),
      });
      if (res.status === 200) live.push(host);
    } catch { /* connect failure */ }
  }
  return live;
}

/** Phase 2: enumerate site names on the known-live host. */
async function findSite(tenant, host) {
  for (const site of siteNames(tenant)) {
    try {
      const total = await probe(tenant, host, site);
      if (total && total > 0) return { site, total };
    } catch { /* wrong site name */ }
    await sleep(120);
  }
  return null;
}

/**
 * Resolve one company name to a companies.json workday entry, or null.
 * Cached by company name, including negative results.
 */
export async function resolveWorkday(company, cache = loadCache()) {
  if (company in cache) return cache[company];

  let found = null;
  outer:
  for (const tenant of tenantCandidates(company)) {
    for (const host of await findHosts(tenant)) {
      const site = await findSite(tenant, host);
      if (site) {
        found = { tenant, host, site: site.site, company, jobs: site.total };
        break outer;
      }
    }
  }
  cache[company] = found;
  return found;
}

export async function resolveMany(companies, { concurrency = 3, onResult } = {}) {
  const cache = loadCache();
  const results = await mapLimit(companies, concurrency, async (company) => {
    const hit = await resolveWorkday(company, cache);
    onResult?.(company, hit);
    return hit;
  });
  saveCache(cache);
  return results.map((r) => (r.ok ? r.value : null)).filter(Boolean);
}
