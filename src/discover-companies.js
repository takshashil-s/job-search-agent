/**
 * Build the company list automatically -- no hand-curated input.
 *
 *   npm run discover-companies            # resolve the profile's employers (+ any seed names)
 *   npm run discover-companies -- --group profile   # only the profile's employers
 *   npm run discover-companies -- --limit 20
 *   npm run discover-companies -- --skip-workday   # everything but the slow Workday guessing
 *
 * Two independent paths, both keyless:
 *
 *   1. Enterprise seed names -> Workday/Greenhouse/Lever/Ashby/SmartRecruiters
 *      board discovery. Enterprises are overwhelmingly on Workday, which
 *      publishes no directory, so those are probed (see workday-discover.js).
 *
 *   2. Cross-company aggregator feeds, which surface employers we never named.
 *
 * Writes companies.generated.json. discover.js reads that alongside the
 * hand-editable companies.json, so this never clobbers your own entries.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fetchJSON, mapLimit } from './lib/http.js';
import { resolveMany, probe as probeWorkday } from './lib/workday-discover.js';
import { sniff } from './lib/ats-sniff.js';
import { sources } from './sources/index.js';
import { profileCompanies } from './lib/search-plan.js';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const LIMIT = Number(flag('limit', 0));
// Workday guessing caches its misses, so a run while Workday is throttling
// this machine would record real boards as "none". Skip it then.
const SKIP_WORKDAY = argv.includes('--skip-workday');
const OUT = 'companies.generated.json';

const seed = JSON.parse(readFileSync('enterprise-seed.json', 'utf8'));
const GROUP = flag('group', null);

// Accepts either a flat `names` array or `groups` keyed by region; --group
// narrows to one so a long run can be done in slices. The candidate's own
// employers (want.target_companies / want.suggested_companies, filled by the
// resume parser) are the group "profile", and are always included.
const profile = existsSync('profile.json') ? JSON.parse(readFileSync('profile.json', 'utf8')) : {};
const fromProfile = profileCompanies(profile);
let names = GROUP && GROUP !== 'profile' ? [] : fromProfile;
if (!GROUP || GROUP !== 'profile') names = [...new Set([...names, ...(seed.names ?? [])])];
if (seed.groups) {
  const entries = Object.entries(seed.groups)
    .filter(([k]) => !GROUP || k === GROUP || k.startsWith(`${GROUP}_`));
  if (GROUP && GROUP !== 'profile' && !entries.length) {
    console.error(`No group matching "${GROUP}". Available: ${Object.keys(seed.groups).join(', ')}`);
    process.exit(1);
  }
  names = [...new Set([...names, ...entries.flatMap(([, v]) => v)])];
}
if (LIMIT) names = names.slice(0, LIMIT);
if (!names.length) {
  console.log('No employers to resolve. Upload a resume on /config (the parser suggests employers),');
  console.log('name some in the expectations, or add names to enterprise-seed.json.');
  process.exit(0);
}

const out = existsSync(OUT)
  ? JSON.parse(readFileSync(OUT, 'utf8'))
  : { greenhouse: [], lever: [], ashby: [], workable: [], smartrecruiters: [], workday: [] };

// Names already mapped by hand in companies.json count as resolved too, so
// they are never probed or added twice.
const own = existsSync('companies.json') ? JSON.parse(readFileSync('companies.json', 'utf8')) : {};
const seen = new Set([...Object.values(out), ...Object.values(own)]
  .filter(Array.isArray).flat().map((e) => `${e.company}`.toLowerCase()));

// ---- slug-addressable boards: one cheap probe per candidate ----
const slugProbes = {
  greenhouse: async (s) => {
    const d = await fetchJSON(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
      { retries: 0, timeout: 9000 });
    return { count: d.jobs?.length ?? 0, reported: d.jobs?.[0]?.company_name };
  },
  lever: async (s) => {
    const d = await fetchJSON(`https://api.lever.co/v0/postings/${s}?mode=json`,
      { retries: 0, timeout: 9000 });
    return { count: Array.isArray(d) ? d.length : 0, reported: null };
  },
  ashby: async (s) => {
    const d = await fetchJSON(`https://api.ashbyhq.com/posting-api/job-board/${s}`,
      { retries: 0, timeout: 9000 });
    return { count: d.jobs?.length ?? 0, reported: null };
  },
  smartrecruiters: async (s) => {
    const d = await fetchJSON(`https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=1`,
      { retries: 0, timeout: 9000 });
    return { count: d.totalFound ?? 0, reported: d.content?.[0]?.company?.name };
  },
};

/**
 * Words too generic to identify a company on their own. "National Bank of
 * Canada" was resolving to the Greenhouse board at slug "national" -- a
 * different employer entirely -- because the bare first word was always tried.
 */
const GENERIC_FIRST_WORD = new Set([
  'national', 'standard', 'first', 'bank', 'royal', 'general', 'global',
  'international', 'united', 'american', 'european', 'northern', 'southern',
  'western', 'eastern', 'central', 'pacific', 'atlantic', 'commonwealth',
  'federal', 'metro', 'capital', 'prime', 'trade', 'swiss', 'deutsche',
  'abu', 'dubai', 'emirates', 'new', 'the', 'back', 'just', 'go', 'up',
]);

const slugCandidates = (name) => {
  const clean = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const candidates = [words.join(''), words.join('-')];
  // Only fall back to the first word when it can plausibly stand alone.
  if (words.length === 1 || (words[0].length >= 6 && !GENERIC_FIRST_WORD.has(words[0]))) {
    candidates.push(words[0]);
  }
  return [...new Set(candidates)].filter((s) => s.length > 2);
};

const CORPORATE_NOISE = new Set(['the', 'inc', 'ltd', 'plc', 'group', 'bank', 'and', 'co', 'corp']);

/**
 * Distinctive tokens of the requested name.
 *
 * Generic words are excluded from verification as well as from slug guessing:
 * the Greenhouse board at "national" belongs to a public-affairs firm literally
 * named NATIONAL, so matching on the token "national" confirmed a collision
 * instead of catching it. Only a distinctive token ("canada") is evidence.
 */
const nameTokens = (name) =>
  name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !CORPORATE_NOISE.has(w) && !GENERIC_FIRST_WORD.has(w));

/**
 * Some boards report the employer's own name. When they do, require it to
 * share a token with what we asked for -- otherwise a lucky slug guess
 * silently attributes another company's jobs to this one.
 */
const nameMatches = (requested, reported) => {
  if (!reported) return true; // board doesn't say; fall back to slug trust
  const r = reported.toLowerCase();
  const tokens = nameTokens(requested);
  return tokens.length === 0 || tokens.some((t) => r.includes(t));
};

async function resolveSlugBoards(name) {
  // Every guess at once, then the first that holds in platform order. Run one
  // after another, a name with no board waited out up to fifteen 9-second
  // timeouts, and 145 of them took hours.
  const tries = Object.entries(slugProbes).flatMap(([ats, probe]) =>
    slugCandidates(name).map((slug) => ({ ats, slug, result: probe(slug).catch(() => null) })));
  for (const t of tries) {
    const r = await t.result;
    if (!r || !(r.count > 0)) continue;
    if (nameMatches(name, r.reported)) {
      return { ats: t.ats, entry: { slug: t.slug, company: name }, jobs: r.count };
    }
    console.log(`  ${name.padEnd(30)} rejected ${t.ats} "${t.slug}" (board says "${r.reported}")`);
  }
  return null;
}

// ---- careers pages: follow the company's own link to its real board ----
//
// Guessing cannot find td.wd3/TD_Bank_Careers or Greenhouse "payhawkio"; the
// company's careers page links straight to them. So for a name with a known
// domain this runs FIRST: it is evidence rather than a guess, it cannot
// collide with a same-named stranger, and it is far cheaper than walking
// every slug variant on every platform. Every candidate is confirmed against
// the live board before it is kept -- a page can name a vendor for reasons
// unrelated to its job board (AXA's loads an iCIMS cookie script).
const domains = seed.domains ?? {};
async function confirm(ats, entry) {
  if (ats === 'workday') return (await probeWorkday(entry.tenant, entry.host, entry.site)) ?? 0;
  const adapter = sources[ats];
  if (!adapter) return 0;
  const jobs = await adapter.listJobs({ ...entry, maxPages: 1 });
  return jobs.length;
}
async function resolveFromCareersPage(name) {
  const found = await sniff(domains[name]);
  for (const c of found.candidates) {
    if (c.ats === 'workday' && SKIP_WORKDAY) {
      console.log(`  ${name.padEnd(30)} workday candidate ${JSON.stringify(c.entry)} not confirmed (--skip-workday)`);
      continue;
    }
    try {
      const n = await confirm(c.ats, c.entry);
      if (n > 0) return { ats: c.ats, entry: { ...c.entry, company: name }, jobs: n, how: 'from its careers page' };
    } catch { /* candidate did not hold up */ }
  }
  if (found.unsupported.length) {
    console.log(`  ${name.padEnd(30)} careers page uses ${found.unsupported.join(', ')} (no adapter)`);
  }
  return null;
}

console.log(`Resolving ${names.length} enterprise name(s) — cached, so reruns are fast.
`);

let added = 0;
const pending = [];
// Written after every hit, so a run that is stopped or times out keeps what
// it found rather than losing the lot at the end.
const save = () => writeFileSync(OUT, JSON.stringify(out, null, 2));

// Several names at a time: each is network-bound and independent.
await mapLimit(names, 4, async (name) => {
  if (seen.has(name.toLowerCase())) { console.log(`  ${name.padEnd(30)} already mapped`); return; }
  const hit = (domains[name] && await resolveFromCareersPage(name)) || await resolveSlugBoards(name);
  if (hit) {
    (out[hit.ats] ??= []).push(hit.entry);
    seen.add(name.toLowerCase());
    added++;
    save();
    const id = hit.entry.slug ? `"${hit.entry.slug}"` : JSON.stringify({ ...hit.entry, company: undefined });
    console.log(`  ${name.padEnd(30)} ${hit.ats} ${id} (${hit.jobs} jobs${hit.how ? `, ${hit.how}` : ''})`);
  } else {
    pending.push(name);
  }
});

// ---- Workday: the enterprise default, and the expensive one, so it runs last ----
if (pending.length && SKIP_WORKDAY) {
  console.log(`
  ${pending.length} unresolved — Workday guessing skipped (--skip-workday)`);
} else if (pending.length) {
  console.log(`\n  ${pending.length} unresolved — probing Workday...\n`);
  const hits = await resolveMany(pending, {
    concurrency: 3,
    onResult: (c, h) => console.log(
      h ? `  ${c.padEnd(30)} workday ${h.tenant}.${h.host}/${h.site} (${h.jobs} jobs)`
        : `  ${c.padEnd(30)} no public board found`
    ),
  });
  for (const h of hits) {
    out.workday.push({ tenant: h.tenant, host: h.host, site: h.site, company: h.company });
    added++;
  }
}

writeFileSync(OUT, JSON.stringify(out, null, 2));

const totals = Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(' · ');
console.log(`\n+${added} companies this run → ${OUT}`);
console.log(`  ${totals}`);
console.log('\nRun `npm run discover` to pull postings from all of them.');
