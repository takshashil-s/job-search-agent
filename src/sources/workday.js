import { fetchJSON, sleep } from '../lib/http.js';
import { stripHtml } from '../lib/text.js';

/**
 * Workday CXS. Config entry needs { tenant, host, site }, e.g.
 *   { tenant: 'nvidia', host: 'wd5', site: 'NVIDIAExternalCareerSite' }
 *
 * Observed 2026-11-15: under rapid repeated requests Workday silently returns
 * degraded postings containing only `bulletFields` -- no title, no
 * externalPath. Those rows are dropped rather than stored half-empty, and the
 * page size is capped at 20 with a pause between pages to avoid tripping it.
 */
/**
 * Workday hard-caps the page size: limit=50 and limit=100 both return HTTP
 * 400, so 20 is not a conservative choice but the only one. Large boards
 * therefore need many pages -- Salesforce alone is 1,600 postings = 80 pages.
 */
const PAGE = 20;

/** 100 pages = 2,000 postings, enough for the largest boards seen so far. */
const DEFAULT_MAX_PAGES = Number(process.env.WORKDAY_MAX_PAGES || 100);

export default {
  name: 'workday',
  deferDescription: true,

  async listJobs({
    tenant, host = 'wd1', site, company,
    maxPages = DEFAULT_MAX_PAGES,
    // Injectable so the tests can exercise real pagination without sitting
    // through the inter-page pause; nothing in the app passes it.
    pauseMs = Number(process.env.WORKDAY_PAUSE_MS || 1400),
  }) {
    const base = `https://${tenant}.${host}.myworkdayjobs.com/wday/cxs/${tenant}/${site}`;
    const jobs = [];
    let degraded = 0;
    // Workday reports `total` on the first page only. Re-reading it each
    // iteration made `jobs.length >= (undefined ?? 0)` true from page two, so
    // every board stopped at exactly 40 postings -- a plausible-looking number
    // that silently hid 1,500 Salesforce roles.
    let total = null;

    for (let page = 0; page < maxPages; page++) {
      let data;
      try {
        data = await fetchJSON(`${base}/jobs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appliedFacets: {}, limit: PAGE, offset: page * PAGE, searchText: '',
          }),
          retries: 5,   // large boards run 80+ pages; Workday throttles them
        });
      } catch (err) {
        // Keep what we already have. A 429 on page 70 of Salesforce used to
        // throw away all 1,400 postings collected before it; a partial board
        // is far better than none, and tomorrow's run fills the gap.
        if (!jobs.length) throw err;
        console.warn(`    workday/${tenant}: stopped at page ${page} (${err.message.slice(0, 40)}); keeping ${jobs.length}`);
        // Flag it: the caller must not treat the postings we never reached
        // as closed. Without this, keeping partial results is worse than
        // failing outright — a 429 on page 3 silently retires the rest.
        jobs.partial = true;
        break;
      }
      if (total === null && typeof data.total === 'number') total = data.total;
      const postings = data.jobPostings ?? [];
      for (const p of postings) {
        if (!p.externalPath || !p.title) { degraded++; continue; }
        jobs.push({
          source: 'workday',
          externalId: p.bulletFields?.[0] ?? p.externalPath,
          company: company ?? tenant,
          title: p.title,
          location: p.locationsText ?? '',
          url: `https://${tenant}.${host}.myworkdayjobs.com/${site}${p.externalPath}`,
          description: '',
          postedAt: null, // Workday only gives relative text ("Posted 30+ Days Ago")
          department: null,
          detail: { base, externalPath: p.externalPath },
        });
      }
      // Stop on a short page, or once we've collected the advertised total.
      if (postings.length < PAGE) break;
      if (total !== null && jobs.length + degraded >= total) break;
      await sleep(pauseMs);   // Salesforce and Accenture returned 429 at 800ms
    }

    // Hitting the page cap before the advertised total is also a partial
    // fetch, not a complete one — same hazard, quieter cause.
    if (total !== null && jobs.length + degraded < total) {
      jobs.partial = true;
      console.warn(`    workday/${tenant}: reached the page cap at ${jobs.length} of ${total}`);
    }

    if (degraded) {
      console.warn(`    workday/${tenant}: dropped ${degraded} throttled posting(s)`);
    }
    return jobs;
  },

  async fetchDescription({ detail }) {
    const d = await fetchJSON(`${detail.base}${detail.externalPath}`);
    return stripHtml(d.jobPostingInfo?.jobDescription ?? '');
  },
};
