import { fetchJSON } from '../lib/http.js';
import { stripHtml } from '../lib/text.js';

// Verified 2026-11-15: boards-api returns all postings with entity-encoded HTML
// bodies in one unauthenticated call. No pagination, no key.
export default {
  name: 'greenhouse',
  async listJobs({ slug, company }) {
    const data = await fetchJSON(
      `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`
    );
    return (data.jobs ?? []).map((j) => ({
      source: 'greenhouse',
      externalId: String(j.id),
      company: company ?? j.company_name ?? slug,
      title: j.title ?? '',
      location: j.location?.name ?? '',
      url: j.absolute_url,
      description: stripHtml(j.content),
      postedAt: j.first_published ?? j.updated_at ?? null,
      department: j.departments?.[0]?.name ?? null,
    }));
  },
};
