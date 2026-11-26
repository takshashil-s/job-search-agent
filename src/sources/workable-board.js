import { fetchJSON, sleep } from '../lib/http.js';
import { stripHtml } from '../lib/text.js';
import { workableLocation } from './workable.js';

/**
 * Workable's global job board -- every employer hosted on Workable, searched
 * by keyword, with no key. One query reaches employers the company seed never
 * names, which is the point: the per-tenant adapter only sees boards we
 * already know the slug of.
 *
 * Verified 2026-11-23: GET jobs.workable.com/api/v1/jobs?query=... returns
 * { totalSize, jobs[20], nextPageToken }, each job carrying its company and
 * the full HTML body, so nothing needs a second fetch. robots.txt disallows
 * only /search* and /profile*, not the API.
 *
 * Results are relevance-ranked and fuzzy -- a broad title query matches
 * 1,600+ postings, and by page 12 it is drifting into unrelated roles. So a
 * query is capped at `maxPages`, and a capped query is NOT a partial fetch:
 * the tail is noise by construction, not postings we failed to read.
 *
 * Closing works differently from a company board. One query spans hundreds
 * of employers and relevance shifts from night to night, so "not in tonight's
 * results" does not mean "gone". The source declares `aggregator`, and
 * discover closes its postings only after they have gone unseen for
 * `staleDays` (see closeStale in db.js).
 */
export default {
  name: 'workable-board',
  aggregator: true,
  staleDays: 4,
  async listJobs({ query, location, maxPages = 10, pause = 700 }) {
    const out = [];
    const seen = new Set();
    let token = null;
    for (let page = 0; page < maxPages; page++) {
      const params = new URLSearchParams({ query });
      if (location) params.set('location', location);
      if (token) params.set('pageToken', token);
      const data = await fetchJSON(`https://jobs.workable.com/api/v1/jobs?${params}`);
      for (const j of data.jobs ?? []) {
        if (!j?.id || seen.has(j.id) || (j.state && j.state !== 'published')) continue;
        seen.add(j.id);
        out.push({
          source: 'workable-board',
          externalId: String(j.id),
          company: j.company?.title || 'Unknown employer',
          title: j.title ?? '',
          location: workableLocation(j),
          url: j.url,
          // The body comes in three sections; all of it is what a reader sees.
          description: stripHtml([j.description, j.requirementsSection, j.benefitsSection]
            .filter(Boolean).join('\n')),
          postedAt: j.created ?? j.updated ?? null,
          department: null,
        });
      }
      token = data.nextPageToken;
      if (!token) break;
      if (pause) await sleep(pause);
    }
    return out;
  },
};
