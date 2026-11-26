import { fetchJSON } from '../lib/http.js';
import { canFetch } from '../lib/robots.js';
import { stripHtml } from '../lib/text.js';

/**
 * Pinpoint career sites, through /postings.json -- the feed Pinpoint gives
 * customers for building their own careers page. One call, every open role,
 * the body in sections.
 *
 * An unknown subdomain serves an HTML page rather than JSON, so a wrong slug
 * fails loudly instead of looking like an empty board.
 *
 * Verified 2026-11-23: Tabby, Vena Solutions.
 */
export default {
  name: 'pinpoint',
  async listJobs({ slug, company }) {
    const url = `https://${slug}.pinpointhq.com/postings.json`;
    const verdict = await canFetch(url);
    if (!verdict.allowed) throw new Error(`${verdict.reason}: ${url}`);
    const data = await fetchJSON(url);
    return (data.data ?? []).map((j) => {
      const l = j.location ?? {};
      const place = [l.city, l.name].filter(Boolean).join(', ');
      const remote = /remote/i.test(j.workplace_type ?? '');
      return {
        source: 'pinpoint',
        externalId: String(j.id),
        company: company ?? slug,
        title: j.title ?? '',
        location: [place, remote ? 'Remote' : ''].filter(Boolean).join('; '),
        url: j.url,
        description: stripHtml([j.description, j.key_responsibilities,
          j.skills_knowledge_expertise, j.benefits].filter(Boolean).join('\n')),
        postedAt: null,
        department: j.job?.department?.name ?? null,
      };
    });
  },
};
