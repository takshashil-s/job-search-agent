/**
 * Find a company's ATS by reading its own careers page.
 *
 * Slug guessing ("td-bank" on Greenhouse, "td" on Workday) cannot find a
 * board whose name nobody would guess: TD is td.wd3/TD_Bank_Careers, Lloyds
 * is lbg.wd3/LBG_Careers, Payhawk's Greenhouse board is "payhawkio". The
 * careers page links to the real board, so it says. One sweep of the 145
 * unresolved seed names found 30-odd this way that guessing never would.
 *
 * Given a company's domain, fetch the usual careers URLs (robots-checked),
 * then match known ATS fingerprints in the final URL and the HTML. What comes
 * back is a CANDIDATE: the resolver confirms each against the live board
 * before anything is saved, because a page can mention a vendor for reasons
 * that have nothing to do with its job board (a cookie script, an alumni
 * portal, a subsidiary).
 */
import { fetchText } from './http.js';
import { canFetch } from './robots.js';

/** Where a careers page usually lives, most specific first. */
export const careersUrls = (domain) => [
  `https://careers.${domain}`, `https://jobs.${domain}`,
  `https://www.${domain}/careers`, `https://www.${domain}/en/careers`, `https://${domain}/careers`,
];

// Paths a vendor uses for things that are not a job board.
const NOT_A_BOARD = new Set(['my-applications', 'embed', 'api', 'www', 'jobs', 'careers', 'en', 'es']);
const LOCALE = /^[a-z]{2}(?:-[A-Z]{2})?$/;

/**
 * Supported platforms map a match to an adapter entry; the rest are only
 * named, so a log can say WHY a company stays unresolved.
 */
const SUPPORTED = [
  ['workday', /([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/g,
    (m) => (LOCALE.test(m[3]) ? null : { tenant: m[1], host: m[2], site: m[3] })],
  ['greenhouse', /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board\?for=)?([a-z0-9_-]+)/gi,
    (m) => ({ slug: m[1].toLowerCase() })],
  ['lever', /jobs\.(eu\.)?lever\.co\/([a-z0-9_.-]+)/gi,
    (m) => ({ slug: m[2].toLowerCase(), ...(m[1] ? { region: 'eu' } : {}) })],
  ['ashby', /jobs\.ashbyhq\.com\/([a-z0-9_.%-]+)/gi, (m) => ({ slug: decodeURIComponent(m[1]) })],
  ['smartrecruiters', /(?:careers|jobs)\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/g,
    (m) => ({ slug: m[1] })],
  ['workable', /apply\.workable\.com\/([a-z0-9_-]+)/gi, (m) => ({ slug: m[1].toLowerCase() })],
  ['pinpoint', /([a-z0-9-]+)\.pinpointhq\.com/gi, (m) => ({ slug: m[1].toLowerCase() })],
  ['teamtailor', /([a-z0-9-]+)\.teamtailor\.com/gi,
    (m, landed) => (m[1] === 'www' || m[1].startsWith('assets') ? { host: landed } : { slug: m[1].toLowerCase() })],
  // A Recruiting Marketing site loads its assets from rmkcdn; the site that
  // did so IS the board, so the entry is the host we landed on.
  ['successfactors', /rmkcdn\.successfactors\.com/gi, (m, landed) => ({ host: landed })],
];

const UNSUPPORTED = [
  ['taleo', /[a-z0-9-]+\.taleo\.net/i],
  ['oracle', /[a-z0-9-]+\.fa\.[a-z0-9]+\.oraclecloud\.com/i],
  ['phenom', /cdn\.phenompeople\.com/i],
  ['eightfold', /[a-z0-9-]+\.eightfold\.ai/i],
  ['avature', /[a-z0-9-]+\.avature\.net/i],
  ['icims', /careers-[a-z0-9-]+\.icims\.com|[a-z0-9-]+\.icims\.com\/jobs/i],
  ['pageup', /[a-z0-9-]+\.pageuppeople\.com/i],
  ['dayforce', /jobs\.dayforcehcm\.com/i],
  ['successfactors-classic', /career\d*\.successfactors\.(?:com|eu)/i],
  ['jobylon', /jobylon\.com/i],
];

/**
 * Candidate entries in one page, supported platforms first, each distinct
 * entry once. `landed` is the host the page was finally served from.
 */
export function fingerprint(html, landedUrl) {
  const landed = new URL(landedUrl).host;
  const hay = `${landedUrl} ${html}`;
  const candidates = [];
  const key = new Set();
  for (const [ats, re, toEntry] of SUPPORTED) {
    for (const m of hay.matchAll(re)) {
      const entry = toEntry(m, landed);
      if (!entry) continue;
      const id = entry.slug ?? entry.host ?? entry.site;
      if (entry.slug && NOT_A_BOARD.has(entry.slug.toLowerCase())) continue;
      const k = `${ats}:${JSON.stringify(entry)}`;
      if (key.has(k)) continue;
      key.add(k);
      candidates.push({ ats, entry, id });
    }
  }
  const unsupported = UNSUPPORTED.filter(([, re]) => re.test(hay)).map(([name]) => name);
  return { candidates, unsupported };
}

/**
 * Fetch a domain's careers pages until one yields a candidate. Never throws:
 * a page that cannot be read is simply not evidence.
 */
export async function sniff(domain, { get = fetchText, allowed = canFetch } = {}) {
  const seenUnsupported = new Set();
  for (const url of careersUrls(domain)) {
    try {
      if (!(await allowed(url)).allowed) continue;
      const { html, finalUrl } = await get(url, { retries: 0, timeout: 12000, withUrl: true });
      const found = fingerprint(html, finalUrl ?? url);
      found.unsupported.forEach((u) => seenUnsupported.add(u));
      if (found.candidates.length) return { ...found, page: finalUrl ?? url };
    } catch { /* not this URL */ }
  }
  return { candidates: [], unsupported: [...seenUnsupported], page: null };
}
