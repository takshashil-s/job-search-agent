/**
 * Discover which ATS a company uses, so you can build companies.json once.
 *
 *   npm run resolve-slugs -- "Match Group" Stripe Ramp
 *
 * Probes the five slug-addressable boards with a few name variants and reports
 * any that return live postings. Workday is excluded: it needs a tenant+site
 * pair that can't be guessed from a company name -- grab those from the career
 * page URL (https://<tenant>.wdN.myworkdayjobs.com/<site>) instead.
 */
import { fetchJSON } from './lib/http.js';

const names = process.argv.slice(2);
if (!names.length) {
  console.error('Usage: npm run resolve-slugs -- "Company Name" [more names...]');
  process.exit(1);
}

/** "Match Group, Inc." -> ["matchgroup", "match-group", "match_group", "match"] */
function candidates(name) {
  const clean = name.toLowerCase()
    .replace(/[.,]/g, '')
    .replace(/\b(inc|llc|ltd|corp|corporation|co|the|group|labs|technologies)\b/g, ' ')
    .trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const full = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return [...new Set([
    full,
    words.join(''),
    words.join('-'),
    words.join('_'),
    words[0],
  ].filter((s) => s && s.length > 1))];
}

const probes = {
  greenhouse: async (s) => {
    const d = await fetchJSON(
      `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`, { retries: 0, timeout: 10000 });
    return d.jobs?.length ?? 0;
  },
  lever: async (s) => {
    const d = await fetchJSON(
      `https://api.lever.co/v0/postings/${s}?mode=json`, { retries: 0, timeout: 10000 });
    return Array.isArray(d) ? d.length : 0;
  },
  ashby: async (s) => {
    const d = await fetchJSON(
      `https://api.ashbyhq.com/posting-api/job-board/${s}`, { retries: 0, timeout: 10000 });
    return d.jobs?.length ?? 0;
  },
  workable: async (s) => {
    const d = await fetchJSON(
      `https://apply.workable.com/api/v1/widget/accounts/${s}`, { retries: 0, timeout: 10000 });
    return d.jobs?.length ?? 0;
  },
  smartrecruiters: async (s) => {
    const d = await fetchJSON(
      `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=1`,
      { retries: 0, timeout: 10000 });
    return d.totalFound ?? 0;
  },
};

for (const name of names) {
  console.log(`\n${name}`);
  const slugs = candidates(name);
  console.log(`  trying slugs: ${slugs.join(', ')}`);
  const hits = [];

  for (const [ats, probe] of Object.entries(probes)) {
    for (const slug of slugs) {
      let count = 0;
      try { count = await probe(slug); } catch { continue; }
      if (count > 0) { hits.push({ ats, slug, count }); break; }
    }
  }

  if (!hits.length) {
    console.log('  no match — check the company\'s careers page for the ATS domain');
    continue;
  }
  for (const h of hits.sort((a, b) => b.count - a.count)) {
    console.log(`  ${h.ats.padEnd(16)} slug="${h.slug}"  ${h.count} posting(s)`);
    console.log(`    companies.json -> "${h.ats}": [{ "slug": "${h.slug}", "company": "${name}" }]`);
  }
}
