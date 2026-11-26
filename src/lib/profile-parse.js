/**
 * Resume + expectations -> profile.
 *
 * The profile page takes two inputs and nothing else is required: the
 * candidate's resume (PDF, DOCX or text) and what they want, written in plain
 * words. One LLM call reads both and fills every field the ranker, scorer and
 * extension read. The person can still edit any of it afterwards.
 *
 * This module is pure -- no Node APIs -- because the Cloudflare Worker imports
 * it directly, the same way it imports match.js. The Worker owns the network
 * call; everything that decides what the answer MEANS lives here, where it is
 * testable without one.
 *
 * Division of authority, which the prompt states and normalise() enforces:
 *   - the RESUME is the source of facts about the candidate
 *   - the EXPECTATIONS are the source of what they want; where they say
 *     something, it wins over anything inferred from the resume
 */
import {
  PLACES, PLACE_KEYS, resolvePlace, placePath, locate,
  INDUSTRIES, INDUSTRY_KEYS, SUB_INDUSTRY_KEYS, subIndustryParent,
} from './match.js';

const str = { type: 'string' };
const strs = (description) => ({ type: 'array', items: str, ...(description ? { description } : {}) });

/** Gemini responseSchema (OpenAPI subset). */
export const PARSE_SCHEMA = {
  type: 'object',
  properties: {
    resume_text: {
      type: 'string',
      description: 'The whole resume as clean plain text: every role, date and bullet, in order. No commentary.',
    },
    identity: {
      type: 'object',
      properties: {
        name: str, email: str, phone: str, location: str,
        linkedin: str, github: str, portfolio: str,
      },
      required: ['name', 'email', 'phone', 'location', 'linkedin', 'github', 'portfolio'],
    },
    candidate: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Two sentences a recruiter would use to describe this person.' },
        current_title: str,
        current_company: str,
        years_experience: { type: 'integer' },
        people_managed: { type: 'integer', description: 'Direct + indirect reports today; 0 for an individual contributor.' },
        seniority: { type: 'string', description: 'e.g. "senior IC", "staff", "manager of ICs", "manager of managers", "director"' },
        level_guidance: {
          type: 'string',
          description: 'One sentence for a job screener: which role levels are below, right for, and above this person.',
        },
      },
      required: ['summary', 'current_title', 'current_company', 'years_experience',
        'people_managed', 'seniority', 'level_guidance'],
    },
    want: {
      type: 'object',
      properties: {
        primary_titles: strs('Exact job titles to target, 4-10, including both word orders.'),
        fallback_titles: strs('Adjacent titles worth a look, 3-10.'),
        stack: strs('Skills, domains and technologies to match on, 8-25.'),
        // Plain strings, not enums: Gemini refuses a schema with 169 place
        // keys as "too much branching for serving". The keys are listed in
        // the prompt instead, and normalise() drops anything off-catalogue.
        places: strs('Place keys from the PLACES list.'),
        remote_ok: { type: 'boolean' },
        hybrid_ok: { type: 'boolean' },
        willing_to_relocate: { type: 'boolean' },
        industries: strs('Industry keys from the list.'),
        sub_industries: strs('Sub-industry keys from the list.'),
        notes: { type: 'string', description: 'Preferences that fit no field above, in one or two sentences.' },
        target_companies: strs('Employers the candidate names as wanted.'),
        suggested_companies: strs('20-40 real, well-known employers that hire for these titles in these places.'),
      },
      required: ['primary_titles', 'fallback_titles', 'stack', 'places', 'remote_ok',
        'hybrid_ok', 'willing_to_relocate', 'industries', 'sub_industries', 'notes',
        'target_companies', 'suggested_companies'],
    },
    exclude: {
      type: 'object',
      properties: { titles: strs(), companies: strs() },
      required: ['titles', 'companies'],
    },
    answers: {
      type: 'object',
      properties: {
        notice_period: str,
        salary_expectation: str,
        work_authorization: { type: 'string', description: 'One sentence a form could use verbatim.' },
        authorized_countries: strs('Countries where they can already work without a visa, by name.'),
        needs_sponsorship: { type: 'boolean' },
      },
      required: ['notice_period', 'salary_expectation', 'work_authorization',
        'authorized_countries', 'needs_sponsorship'],
    },
  },
  required: ['resume_text', 'identity', 'candidate', 'want', 'exclude', 'answers'],
};

const INDUSTRY_MENU = INDUSTRY_KEYS.map((k) => {
  const subs = Object.entries(INDUSTRIES[k].sub ?? {}).map(([sk, v]) => `${sk} (${v.label})`);
  return `- ${k} (${INDUSTRIES[k].label})${subs.length ? `: ${subs.join(', ')}` : ''}`;
}).join('\n');

// One line per continent, its keys grouped by level: compact, and enough
// for the model to see which key sits inside which.
const PLACE_MENU = PLACE_KEYS.filter((k) => !PLACES[k].parent).map((root) => {
  const under = PLACE_KEYS.filter((k) => k !== root && placePath(k)[0] === root);
  const by = (lv) => under.filter((k) => PLACES[k].level === lv).join(', ');
  return `- ${root}: regions ${by('region') || '-'}; countries ${by('country') || '-'}; cities ${by('city') || '-'}`;
}).join('\n');

/**
 * The instruction half of the request. The resume itself travels separately
 * (as a PDF part, or as text appended here) so a PDF never has to be
 * converted before the model sees it.
 */
export function buildParsePrompt({ resumeText = '', expectations = '', echoResume = !resumeText.trim() } = {}) {
  return `You are setting up a job-search agent for one candidate. Read their resume and their own description of what they want, and fill in the profile.

AUTHORITY
- The RESUME is the only source of facts about the candidate (identity, history, skills, seniority).
- The EXPECTATIONS are the source of what they want. Wherever the expectations say something, it wins.
- Where the expectations are silent, infer a sensible default from the resume. Never invent contact details: leave a field "" if the resume does not show it.

TITLES
- Title matching is case-insensitive SUBSTRING matching and is ORDER-SENSITIVE. List both word orders of any title they want, e.g. "Senior Data Engineer" and "Data Engineer, Senior".
- primary_titles: exactly the role they are after (from the expectations; otherwise the resume's current role and its common synonyms).
- fallback_titles: one step either side, or adjacent roles they would still consider.

PLACES
- Use only these keys, exactly as written. A place means itself and everything inside it.
- List exactly the places the candidate names, at the level they name them: "Chennai, Bengaluru or Singapore" is chennai, bengaluru, singapore -- never their country, region or continent. Go broader only when they do ("anywhere in Europe" is europe).
- If the expectations name no place, use the key of the COUNTRY they live in (e.g. india, not chennai): someone who names nowhere has not limited themselves to their own city.
- An empty list means anywhere. "Remote" is not a place: set remote_ok instead.
${PLACE_MENU}

EXCLUSIONS
- exclude.titles: whole words or short phrases that rule a posting out (e.g. Intern, Sales, Recruiter, a level they do not want). Never list a word that appears inside one of their primary or fallback titles.
- exclude.companies: only employers they name as unwanted, plus their current employer if they say so.

WORK AUTHORISATION
- authorized_countries: where they can already work (citizenship, permanent residence, a current work visa).
- needs_sponsorship: true if any targeted place lies outside authorized_countries.

EMPLOYERS
- target_companies: only employers the expectations name as wanted.
- suggested_companies: 20-40 real employers, by their common name, that regularly hire for the primary titles in the chosen places (or remotely), leaning toward the sectors and company types the expectations prefer. Favour employers with their own public careers site. Never include an excluded employer or the current one unless the expectations allow it.

OTHER
- salary_expectation and notice_period only from the expectations or the resume; "" if neither states one.
- industries / sub_industries: only if the expectations name a sector, or the resume shows deep domain focus they would plausibly want to keep. Use these keys:
${INDUSTRY_MENU}
${echoResume
    ? '- resume_text: the full resume as plain text, faithfully, nothing summarised away.'
    : '- resume_text: return "" -- the resume text below is already stored.'}

EXPECTATIONS (the candidate's own words)
${expectations.trim() || '(none given -- infer everything from the resume)'}
${resumeText.trim() ? `\nRESUME\n${resumeText.slice(0, 20000)}` : '\nRESUME\n(attached document)'}`;
}

// ---------------------------------------------------------------------------
// normalise: model output -> the profile shape everything else reads
// ---------------------------------------------------------------------------

const clean = (s) => (typeof s === 'string' ? s.trim() : '');
const list = (a) => [...new Set((Array.isArray(a) ? a : []).map(clean).filter(Boolean))];

/** Same anchoring as rank.js: \b only where the pattern edge is a word char. */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (t) => new RegExp(
  (/^\w/.test(t) ? '\\b' : '') + escapeRe(t) + (/\w$/.test(t) ? '\\b' : ''), 'i');

/**
 * Place keys, resolved and collapsed.
 *
 * The enum keeps the model on-catalogue, but a renamed key or a plain place
 * name (from a non-Gemini fallback) still resolves. A key under another
 * picked key is dropped: in an auto-parse "Europe and Germany" means
 * Europe, whereas the ranker would read the pair as "only Germany".
 */
export function normalisePlaces(raw = []) {
  const keys = [];
  for (const v of list(raw)) {
    const slug = v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const k = [v, slug, resolvePlace(v), resolvePlace(slug)].find((x) => PLACES[x])
      ?? locate(v).place;
    if (k && PLACES[k] && !keys.includes(k)) keys.push(k);
  }
  return keys.filter((k) => !placePath(k).slice(0, -1).some((a) => keys.includes(a)));
}

/** A ticked sub-sector implies its sector; unknown keys are dropped. */
export function normaliseIndustries(industries = [], subs = []) {
  const sub = list(subs).filter((k) => SUB_INDUSTRY_KEYS.includes(k));
  const ind = list(industries).filter((k) => INDUSTRY_KEYS.includes(k));
  for (const s of sub) {
    const p = subIndustryParent(s);
    if (p && !ind.includes(p)) ind.push(p);
  }
  return { industries: ind, sub_industries: sub };
}

/**
 * An exclusion that matches one of the wanted titles would silently empty the
 * shortlist -- "Engineer" excluded while targeting "Data Engineer". The
 * prompt forbids it; this makes sure.
 */
export function safeExclusions(exclude = [], wanted = []) {
  return list(exclude).filter((x) => !wanted.some((t) => wordRe(x).test(t)));
}

/**
 * Model JSON -> a partial profile in the stored shape. Anything missing or
 * malformed comes back empty rather than throwing: merge() then keeps
 * whatever the profile already had.
 */
export function normaliseParsed(raw = {}) {
  const id = raw.identity ?? {};
  const c = raw.candidate ?? {};
  const w = raw.want ?? {};
  const a = raw.answers ?? {};
  const ex = raw.exclude ?? {};

  const primary = list(w.primary_titles);
  const fallback = list(w.fallback_titles).filter((t) => !primary.includes(t));
  const bool = (v) => (typeof v === 'boolean' ? v : undefined);
  const int = (v) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(0, Math.round(Number(v))) : undefined);
  const years = int(c.years_experience);

  return {
    resume_text: clean(raw.resume_text),
    identity: {
      name: clean(id.name), email: clean(id.email), phone: clean(id.phone),
      location: clean(id.location), linkedin: clean(id.linkedin),
      github: clean(id.github), portfolio: clean(id.portfolio),
    },
    candidate: {
      summary: clean(c.summary),
      seniority: clean(c.seniority),
      level_guidance: clean(c.level_guidance),
      years_experience: years,
      people_managed: int(c.people_managed),
    },
    want: {
      titles: { primary, fallback },
      stack: list(w.stack),
      places: normalisePlaces(w.places),
      remote_ok: bool(w.remote_ok),
      seniority: clean(c.seniority),
      notes: clean(w.notes),
      ...normaliseIndustries(w.industries, w.sub_industries),
      target_companies: list(w.target_companies),
      suggested_companies: list(w.suggested_companies)
        .filter((c) => !list(ex.companies).some((x) => x.toLowerCase() === c.toLowerCase())),
    },
    exclude: {
      titles: safeExclusions(ex.titles, [...primary, ...fallback]),
      companies: list(ex.companies),
    },
    answers: {
      current_company: clean(c.current_company),
      current_title: clean(c.current_title),
      years_experience: years === undefined ? '' : String(years),
      notice_period: clean(a.notice_period),
      salary_expectation: clean(a.salary_expectation),
      work_authorization: clean(a.work_authorization),
      authorized_countries: list(a.authorized_countries),
      needs_sponsorship: bool(a.needs_sponsorship),
      willing_to_relocate: bool(w.willing_to_relocate),
      hybrid_ok: bool(w.hybrid_ok),
    },
  };
}

/** Defaults for the fields a parse never fills, so a first save validates. */
const DEFAULTS = {
  answers: { how_did_you_hear: 'Company careers page', eeoc: 'decline' },
  demographics: { share: false },
};

/**
 * Lay a parse over the existing profile.
 *
 * A non-empty parsed value wins; an empty one keeps what was there. That is
 * what makes "re-parse after editing the expectations" safe: a contact detail
 * the model could not see this time is not wiped. Fields a parse never
 * touches (demographics, industry company lists, conditional titles, the
 * answer bank) pass through untouched.
 */
export function mergeParsed(existing = {}, parsed = {}, { expectations } = {}) {
  const base = JSON.parse(JSON.stringify(existing ?? {}));
  const has = (v) => v !== undefined && v !== null && v !== ''
    && !(Array.isArray(v) && v.length === 0);
  const lay = (into = {}, from = {}) => {
    const out = { ...into };
    for (const [k, v] of Object.entries(from)) if (has(v)) out[k] = v;
    return out;
  };

  const out = { ...base };
  if (has(parsed.resume_text)) out.resume_text = parsed.resume_text;
  if (expectations !== undefined) out.expectations = expectations;

  out.identity = lay(base.identity, parsed.identity);
  out.candidate = lay(base.candidate, parsed.candidate);
  out.answers = lay({ ...DEFAULTS.answers, ...(base.answers ?? {}) }, parsed.answers);
  out.demographics = { ...DEFAULTS.demographics, ...(base.demographics ?? {}) };
  out.exclude = lay(base.exclude ?? { titles: [], companies: [] }, parsed.exclude);

  const pw = parsed.want ?? {};
  const bw = base.want ?? {};
  const oldTitles = Array.isArray(bw.titles) ? { primary: bw.titles } : (bw.titles ?? {});
  const { titles: newTitles = {}, ...restWant } = pw;
  out.want = lay(bw, restWant);
  out.want.titles = {
    ...oldTitles,
    primary: has(newTitles.primary) ? newTitles.primary : (oldTitles.primary ?? []),
    fallback: has(newTitles.fallback) ? newTitles.fallback : (oldTitles.fallback ?? []),
  };
  // A fresh place list replaces the legacy trio, as the config page does.
  if (has(pw.places)) { delete out.want.regions; delete out.want.countries; delete out.want.cities; }
  // A parsed industry list is the whole answer, including "none": an old
  // sub-sector left behind would point at a sector no longer ticked.
  if (Array.isArray(pw.industries)) {
    out.want.industries = pw.industries;
    out.want.sub_industries = pw.sub_industries ?? [];
  }
  return out;
}

// ---------------------------------------------------------------------------
// what the scorer and answer proxy show the LLM about the candidate
// ---------------------------------------------------------------------------

/**
 * The candidate block for the per-job screening prompt. Summary and
 * expectations come first: they are short, and a 4,000-character cut would
 * otherwise land them after a long resume and drop them.
 */
export function candidateText(profile = {}, resume = profile.resume_text ?? '', max = 4000) {
  const c = profile.candidate ?? {};
  const head = [
    c.summary && `Summary: ${c.summary}`,
    c.years_experience !== undefined && c.years_experience !== '' && `Experience: ${c.years_experience} years`,
    c.people_managed && `Currently manages: ${c.people_managed} people`,
    clean(profile.expectations) && `What they want, in their own words:\n${clean(profile.expectations).slice(0, 1500)}`,
  ].filter(Boolean).join('\n');
  const body = (resume || '').slice(0, max);
  return head ? `${head}\n\nResume:\n${body}` : body;
}

/** The "level_match" rule, specific to this candidate when the parse knows them. */
export function levelRule(profile = {}) {
  const c = profile.candidate ?? {};
  if (c.level_guidance) return c.level_guidance;
  const bits = [
    c.people_managed ? `manages ${c.people_managed} people` : '',
    c.years_experience ? `has ${c.years_experience} years' experience` : '',
  ].filter(Boolean);
  return bits.length
    ? `the candidate ${bits.join(' and ')}. Judge the role's seniority against that.`
    : "judge the role's seniority against the scope shown in the resume.";
}
