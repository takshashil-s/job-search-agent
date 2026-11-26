import { fetchText, sleep } from '../lib/http.js';
import { canFetch } from '../lib/robots.js';
import { stripHtml } from '../lib/text.js';

/**
 * SAP SuccessFactors career sites (the "Recruiting Marketing" sites -- the
 * jobs.<company>.com pages that load from rmkcdn.successfactors.com).
 *
 * This is where most of the unresolved banks and enterprises live: ANZ,
 * Bendigo, Scotiabank, Rogers, Nordea, SAP, Ericsson, Volvo Cars, Scania,
 * Novo Nordisk, Vestas, Swiss Re, Capgemini, Wipro. SuccessFactors publishes
 * no public JSON, so this reads the site's own pages, and only the ones its
 * robots.txt allows:
 *
 *   - Every site has a job RSS feed at /services/rss/job/, with full bodies --
 *     and every robots.txt we checked disallows /services/. /feeds/... just
 *     redirects there. So the feed is NOT used, however convenient.
 *   - /search/?q=... is allowed and lists title, location, date and a job id
 *     per row. That is the listing.
 *   - /job/<slug>/<id>/ is allowed and carries the body. Fetching it for every
 *     row would be a request per posting, so the body is deferred, exactly as
 *     for Workday: rank --hydrate fetches it for the top slice only.
 *
 * Every request goes through canFetch first and honours a crawl-delay.
 *
 * Verified 2026-11-23 against careers.anz.com, jobs.scotiabank.com,
 * careers.nordea.com and jobs.rogers.com.
 */

async function politeGet(url) {
  const verdict = await canFetch(url);
  if (!verdict.allowed) {
    const err = new Error(`${verdict.reason}: ${url}`);
    err.permanent = true;
    throw err;
  }
  if (verdict.crawlDelay) await sleep(Math.min(verdict.crawlDelay, 10) * 1000);
  return fetchText(url);
}

const decode = (s) => stripHtml(s ?? '').replace(/\s+/g, ' ').trim();

/** One results page -> rows. Exported for the test. */
export function parseSearch(html, host) {
  const rows = [];
  for (const chunk of html.split(/class="data-row/).slice(1)) {
    const row = chunk.split('</tr>')[0];
    // The first title link in the row, whatever order its attributes are in
    // (the desktop layout puts href first, the phone layout class first).
    const anchor = row.match(/<a\b([^>]*\bclass="jobTitle-link"[^>]*)>([\s\S]*?)<\/a>/);
    const href = anchor?.[1].match(/\bhref="([^"]+)"/)?.[1];
    if (!href) continue;
    const link = [null, href, anchor[2]];
    const id = link[1].match(/\/(\d+)\/?(?:\?|$)/)?.[1];
    if (!id) continue;
    // The location appears twice (phone and desktop layouts); either will do.
    const location = decode(row.match(/<span class="jobLocation">([\s\S]*?)<\/span>/)?.[1]);
    const date = decode(row.match(/<span class="jobDate">([\s\S]*?)<\/span>/)?.[1]);
    rows.push({
      id,
      title: decode(link[2]),
      location,
      url: new URL(link[1], `https://${host}`).href,
      date: date || null,
    });
  }
  return rows;
}

/** Inner HTML of the element opening at `start`, counting nested same tags. */
export function innerOf(html, start, tag = 'span') {
  const open = html.indexOf('>', start) + 1;
  if (!open) return '';
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = open;
  let depth = 1, m;
  while ((m = re.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(open, m.index);
  }
  return html.slice(open);
}

/** The body from a job page. Exported for the test. */
export function parseJobPage(html) {
  const at = html.search(/<span[^>]*class="jobdescription"/);
  if (at >= 0) return stripHtml(innerOf(html, at, 'span'));
  const ip = html.search(/<[a-z]+[^>]*itemprop="description"/);
  if (ip >= 0) {
    const tag = html.slice(ip + 1).match(/^[a-z]+/)[0];
    return stripHtml(innerOf(html, ip, tag));
  }
  return '';
}

export default {
  name: 'successfactors',
  deferDescription: true,

  // `query` comes from the profile's first title (src/lib/search-plan.js).
  async listJobs({ host, company, query = '', maxPages = 4 }) {
    const out = [];
    const seen = new Set();
    let startrow = 0, exhausted = false;
    for (let page = 0; page < maxPages; page++) {
      const params = new URLSearchParams({ q: query, startrow: String(startrow) });
      let html;
      try {
        html = await politeGet(`https://${host}/search/?${params}`);
      } catch (err) {
        // A later page failing leaves what we have -- but it is then a
        // partial fetch, and discover must not read the missing rows as gone.
        if (!out.length) throw err;
        out.partial = true;
        break;
      }
      const rows = parseSearch(html, host).filter((r) => !seen.has(r.id));
      if (!rows.length) { exhausted = true; break; }
      for (const r of rows) {
        seen.add(r.id);
        out.push({
          source: 'successfactors',
          externalId: r.id,
          company: company ?? host,
          title: r.title,
          location: r.location,
          url: r.url,
          description: '',
          postedAt: r.date,
          department: null,
          detail: { url: r.url },
        });
      }
      startrow += rows.length;
    }
    // Stopped by maxPages with rows still coming: the rest is the relevance
    // tail, not missing postings, and discover closes it on a grace period.
    if (!exhausted && !out.partial) out.capped = true;
    return out;
  },

  async fetchDescription({ detail }) {
    if (!detail?.url) return '';
    return parseJobPage(await politeGet(detail.url));
  },
};
