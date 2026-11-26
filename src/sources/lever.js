import { fetchJSON } from '../lib/http.js';
import { stripHtml } from '../lib/text.js';

// Verified 2026-11-15 (tenant: matchgroup). Lever hands back plaintext bodies
// already, plus `lists` for the requirement bullets.
//
// EU-hosted accounts live on a separate instance with the same API -- SEB,
// TomTom and OLX return nothing from api.lever.co. `region: 'eu'` selects it
// (verified 2026-11-23).
export default {
  name: 'lever',
  async listJobs({ slug, company, region }) {
    const host = region === 'eu' ? 'api.eu.lever.co' : 'api.lever.co';
    const data = await fetchJSON(`https://${host}/v0/postings/${slug}?mode=json`);
    return (Array.isArray(data) ? data : []).map((j) => ({
      source: 'lever',
      externalId: j.id,
      company: company ?? slug,
      title: j.text ?? '',
      location: j.categories?.location ?? j.country ?? '',
      url: j.hostedUrl ?? j.applyUrl,
      // Some accounts (SEB) leave descriptionPlain empty and ship only the
      // HTML, so fall back rather than store a posting with no body.
      description: [
        j.descriptionPlain || j.descriptionBodyPlain || stripHtml(j.description ?? ''),
        ...(j.lists ?? []).map((l) => `${l.text}\n${stripHtml(l.content)}`),
        j.additionalPlain,
      ].filter(Boolean).join('\n\n'),
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      department: j.categories?.team ?? j.categories?.department ?? null,
    }));
  },
};
