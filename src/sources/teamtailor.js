import { fetchText } from '../lib/http.js';
import { canFetch } from '../lib/robots.js';
import { stripHtml } from '../lib/text.js';

/**
 * Teamtailor career sites, through the public RSS feed every one of them
 * publishes at /jobs.rss -- full body, company name, structured locations.
 *
 * A site is either <slug>.teamtailor.com or the company's own domain
 * (jobs.swedbank.com, careers.tyro.com, careers.telenor.com all serve the
 * same feed), so an entry gives `host`, or `slug` for the default domain.
 *
 * Not a documented API, so robots.txt is checked first; Teamtailor's
 * disallows /app/, /messages/ and /jobs/internal/, not the feed.
 *
 * Verified 2026-11-23: Schibsted, Property Finder, Chalhoub Group, Swedbank,
 * Tyro, Telenor.
 */

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  if (!m) return '';
  return m[1].replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1').trim();
};

/** Some sites suffix every title with " | <Company>" (Swedbank). */
export function dropCompanySuffix(title, company) {
  if (!company) return title;
  for (const sep of [' | ', ' - ', ' – ']) {
    const tail = `${sep}${company}`;
    if (title.toLowerCase().endsWith(tail.toLowerCase()) && title.length > tail.length) {
      return title.slice(0, -tail.length).trim();
    }
  }
  return title;
}

/** Exported for the test. */
export function parseFeed(xml) {
  const channel = stripHtml(tag(xml.split('<item>')[0], 'title'));
  return xml.split('<item>').slice(1).map((raw) => {
    const item = raw.split('</item>')[0];
    const places = [...item.matchAll(/<tt:location>([\s\S]*?)<\/tt:location>/g)].map(([, l]) =>
      [tag(l, 'tt:city'), tag(l, 'tt:country')].filter(Boolean).join(', ')).filter(Boolean);
    const remote = tag(item, 'remoteStatus');
    if (remote === 'fully' || remote === 'remote') places.push('Remote');
    const company = stripHtml(tag(item, 'company_name')) || channel;
    return {
      guid: tag(item, 'guid'),
      title: dropCompanySuffix(stripHtml(tag(item, 'title')), company),
      // The body is entity-encoded HTML inside the XML.
      description: stripHtml(tag(item, 'description')),
      url: tag(item, 'link'),
      postedAt: tag(item, 'pubDate') ? new Date(tag(item, 'pubDate')).toISOString() : null,
      company,
      location: [...new Set(places)].join('; '),
      department: stripHtml(tag(item, 'tt:department')) || null,
    };
  }).filter((j) => j.guid && j.title);
}

export default {
  name: 'teamtailor',
  async listJobs({ slug, host, company }) {
    const url = `https://${host ?? `${slug}.teamtailor.com`}/jobs.rss`;
    const verdict = await canFetch(url);
    if (!verdict.allowed) throw new Error(`${verdict.reason}: ${url}`);
    return parseFeed(await fetchText(url, { headers: { Accept: 'application/rss+xml, text/xml' } }))
      .map((j) => ({
        source: 'teamtailor',
        externalId: j.guid,
        company: company ?? j.company ?? slug,
        title: j.title,
        location: j.location,
        url: j.url,
        description: j.description,
        postedAt: j.postedAt,
        department: j.department,
      }));
  },
};
