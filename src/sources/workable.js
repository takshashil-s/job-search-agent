import { fetchJSON } from '../lib/http.js';
import { stripHtml } from '../lib/text.js';

/**
 * One Workable tenant, through its public widget API.
 *
 * Verified against live tenants on 2026-11-23 (Blueground, Persado). The
 * first version was written before any tenant was available and guessed
 * `j.location.city` -- the real payload puts city, state and country at the
 * TOP level of each job, plus a `locations` array when a role is listed in
 * several places. The guess mapped every location to "", which no test could
 * catch while the fixtures were written from the same guess.
 */

// The tenant widget gives objects ({city, region, country}); the global board
// gives `location: {city, subregion, countryName}` and `locations` as plain
// strings, with "TELECOMMUTE" standing for remote.
const placeOf = (l) => (typeof l === 'string'
  ? (l === 'TELECOMMUTE' ? '' : l)
  : [l?.city, l?.region ?? l?.state ?? l?.subregion, l?.country ?? l?.countryName]
    .filter(Boolean).join(', '));

/**
 * Every listed place, joined the way other boards do ("A; B"), so locate()
 * reads the first one and the dashboard shows them all. Remote is appended
 * as a word because that is what the location matcher looks for.
 */
export function workableLocation(j) {
  const listed = (j.locations ?? []).filter((l) => !l?.hidden).map(placeOf).filter(Boolean);
  const places = listed.length ? listed : [placeOf(j.location ?? j)].filter(Boolean);
  const unique = [...new Set(places)];
  const remote = j.telecommuting === true || j.workplace === 'remote'
    || (j.locations ?? []).includes('TELECOMMUTE');
  if (remote && !unique.some((p) => /remote/i.test(p))) unique.push('Remote');
  return unique.join('; ');
}

export default {
  name: 'workable',
  async listJobs({ slug, company }) {
    const data = await fetchJSON(
      `https://apply.workable.com/api/v1/widget/accounts/${slug}?details=true`
    );
    return (data.jobs ?? []).map((j) => ({
      source: 'workable',
      externalId: String(j.shortcode ?? j.id ?? j.url),
      company: company ?? data.name ?? slug,
      title: j.title ?? '',
      location: workableLocation(j),
      url: j.url ?? j.shortlink ?? j.application_url,
      description: stripHtml(j.description ?? ''),
      postedAt: j.published_on ?? j.created_at ?? null,
      department: j.department || null,
    }));
  },
};
