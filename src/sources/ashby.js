import { fetchJSON } from '../lib/http.js';
import { stripHtml } from '../lib/text.js';

// Verified 2026-11-15 (tenant: ramp). Ships `descriptionPlain` directly.
export default {
  name: 'ashby',
  async listJobs({ slug, company }) {
    const data = await fetchJSON(
      `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`
    );
    return (data.jobs ?? [])
      .filter((j) => j.isListed !== false)
      .map((j) => ({
        source: 'ashby',
        externalId: j.id,
        company: company ?? slug,
        title: j.title ?? '',
        location: j.location ?? (j.isRemote ? 'Remote' : ''),
        url: j.jobUrl ?? j.applyUrl,
        description: j.descriptionPlain || stripHtml(j.descriptionHtml),
        postedAt: j.publishedAt ?? null,
        department: j.department ?? j.team ?? null,
      }));
  },
};
