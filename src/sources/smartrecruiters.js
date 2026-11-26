import { fetchJSON, sleep } from '../lib/http.js';
import { stripHtml } from '../lib/text.js';

// The list endpoint carries no job body, so descriptions are deferred to
// fetchDescription() and only pulled for postings that survive ranking.
export default {
  name: 'smartrecruiters',
  deferDescription: true,

  async listJobs({ slug, company }) {
    const jobs = [];
    const limit = 100;
    for (let offset = 0; ; offset += limit) {
      const page = await fetchJSON(
        `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=${limit}&offset=${offset}`
      );
      const content = page.content ?? [];
      for (const j of content) {
        jobs.push({
          source: 'smartrecruiters',
          externalId: String(j.id ?? j.uuid),
          company: company ?? j.company?.name ?? slug,
          title: j.name ?? '',
          location: [j.location?.city, j.location?.region, j.location?.country]
            .filter(Boolean).join(', '),
          url: `https://jobs.smartrecruiters.com/${slug}/${j.id}`,
          description: '',
          postedAt: j.releasedDate ?? null,
          department: j.department?.label ?? null,
          detail: { slug, id: j.id },
        });
      }
      if (content.length < limit || offset + limit >= (page.totalFound ?? 0)) break;
      await sleep(250);
    }
    return jobs;
  },

  async fetchDescription({ detail }) {
    const d = await fetchJSON(
      `https://api.smartrecruiters.com/v1/companies/${detail.slug}/postings/${detail.id}`
    );
    const s = d.jobAd?.sections ?? {};
    return [
      s.companyDescription?.text, s.jobDescription?.text,
      s.qualifications?.text, s.additionalInformation?.text,
    ].filter(Boolean).map(stripHtml).join('\n\n');
  },
};
