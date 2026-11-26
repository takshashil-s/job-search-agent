/* GENERATED from src/lib/formfill.js — do not edit. npm run build:ext */
/**
 * Form field resolution — the part of prefill that has nothing to do with a
 * browser, and so can be tested without one.
 *
 * The browser layer hands this an accessible label and gets back a value plus
 * where it came from. Three tiers:
 *
 *   1. alias table   — instant, free, covers the recurring ~80%
 *   2. answer bank   — a question answered once is answered forever (SQLite)
 *   3. LLM           — the long tail, cached into the bank on first use
 *
 * Writing a script per company would mean maintaining 150 of them. Matching on
 * the question a human reads survives the redesigns that break CSS selectors.
 */

/** Normalise a label for matching: lowercase, strip punctuation and markers. */
export const normLabel = (s = '') => s
  .replace(/\*/g, ' ')
  .replace(/\(required\)|\(optional\)/gi, ' ')
  .toLowerCase()
  .replace(/[^a-z0-9+#. ]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * Alias table. Order matters: the first match wins, so put specific patterns
 * before general ones ("first name" before "name").
 */
export const ALIASES = [
  // --- identity ---
  [/^(first|given)\s*name/, 'firstName'],
  [/^(last|family|sur)\s*name/, 'lastName'],
  [/^(full\s*)?name$/, 'name'],
  [/^(preferred|display)\s*name/, 'name'],
  [/e.?mail/, 'email'],
  [/phone|mobile|contact number|telephone/, 'phone'],
  [/linked\s*in/, 'linkedin'],
  [/git\s*hub/, 'github'],
  [/portfolio|personal (web)?site|website|blog/, 'portfolio'],
  [/^(current )?(city|location|where are you based)/, 'location'],
  [/^country/, 'country'],

  // --- documents ---
  [/resume|^cv$|curriculum vitae/, 'resumeFile'],
  [/cover letter/, 'coverLetter'],

  // --- current employment ---
  // Anchored or paired with "current"/"present": a bare /company/ would match
  // "Why do you want to work at this company", which is a prose question.
  [/current (employer|company)|present (employer|company)|^(current )?employer$|^company name$/, 'currentCompany'],
  [/current (job )?title|current role|present title/, 'currentTitle'],

  // --- work eligibility (asked on nearly every form) ---
  [/sponsor|visa/, 'needsSponsorship'],
  // "authorised to work in X" is at least as common as "legally authorised",
  // and matched nothing here — it fell through to the LLM for a question the
  // profile answers definitively.
  [/legally (authori|entitled)|right to work|work authori|authori[sz]ed to work|permitted to work|eligible to work/, 'workAuthorization'],
  [/relocat/, 'willingToRelocate'],
  // Hybrid/in-office agreement. A long "this role is based in X with 3 days
  // per week…" question exceeds MAX_ALIAS_LABEL and still goes to the LLM,
  // which is correct — that one needs reading, not a lookup.
  [/hybrid|in.?office|work from (the )?office|days? (a|per) week in/, 'hybridWork'],
  [/notice period/, 'noticePeriod'],
  [/(available|start) (date|from)|when can you start|earliest start/, 'startDate'],
  [/salary|compensation|remuneration|expected (pay|ctc)|rate expectation/, 'salaryExpectation'],
  [/current (ctc|salary|compensation)/, 'currentSalary'],
  [/how did you (hear|find)|referral source|where did you (hear|find)/, 'howDidYouHear'],
  [/years? of experience|experience \(years\)/, 'yearsExperience'],

  // --- voluntary demographics ---
  [/gender|what is your sex/, 'gender'],
  [/ethnic|race|racial/, 'ethnicity'],
  [/veteran/, 'veteranStatus'],
  [/disab/, 'disability'],
  [/national(ity| origin)/, 'nationality'],
];

/** Build the value map the resolver draws from, out of profile.json. */
export function buildValues(profile = {}) {
  const id = profile.identity ?? {};
  const a = profile.answers ?? {};
  const d = profile.demographics ?? {};
  const share = d.share === true;

  const full = (id.name ?? '').trim();
  const space = full.lastIndexOf(' ');

  const yesNo = (v) => (v === true ? 'Yes' : v === false ? 'No' : '');
  const decline = 'I do not wish to answer';

  return {
    name: full,
    firstName: space > 0 ? full.slice(0, space) : full,
    lastName: space > 0 ? full.slice(space + 1) : '',
    email: id.email ?? '',
    phone: id.phone ?? '',
    linkedin: id.linkedin ?? '',
    github: id.github ?? '',
    portfolio: id.portfolio ?? '',
    location: id.location ?? '',
    country: (id.location ?? '').split(',').pop()?.trim() ?? '',
    authorizedCountries: a.authorized_countries ?? [],

    currentCompany: a.current_company ?? '',
    currentTitle: a.current_title ?? '',
    hybridWork: yesNo(a.hybrid_ok),

    workAuthorization: a.work_authorization ?? '',
    // Forms ask this both ways round; the browser layer flips it when the
    // label is phrased as "do you already have the right to work".
    needsSponsorship: yesNo(a.needs_sponsorship),
    willingToRelocate: yesNo(a.willing_to_relocate),
    noticePeriod: a.notice_period ?? '',
    startDate: a.notice_period ?? '',
    salaryExpectation: a.salary_expectation ?? '',
    currentSalary: '', // never volunteered; anchors the negotiation low
    howDidYouHear: a.how_did_you_hear ?? '',
    yearsExperience: a.years_experience ?? '',

    gender: share ? (d.gender ?? '') : decline,
    ethnicity: share ? (d.ethnicity ?? '') : decline,
    nationality: share ? (d.nationality ?? '') : decline,
    veteranStatus: share ? (d.veteran_status ?? '') : decline,
    disability: share ? (d.disability ?? '') : decline,
  };
}

/**
 * Longest label that can still be a field NAME rather than a question.
 *
 * Measured on a real Adyen form: genuine field labels ran 6-29 characters
 * ("First Name*", "What is your gender identity?"), while every false
 * positive was 90-160 — a whole sentence that merely contained an alias word.
 * "Do you have caregiving responsibilities such as childcare, eldercare or
 * disability care?" matched `disability` and would have answered a caregiving
 * question with "No, I do not have a disability"; "Do you consider yourself
 * part of an under-represented group?" matched `gender` and answered "Male".
 *
 * Long labels are routed to the answer bank and the LLM instead, which read
 * the question rather than pattern-matching a word inside it.
 */
export const MAX_ALIAS_LABEL = 60;

/** Which alias key, if any, does this label map to? */
export function matchAlias(label) {
  const n = normLabel(label);
  if (!n || n.length > MAX_ALIAS_LABEL) return null;
  for (const [re, key] of ALIASES) if (re.test(n)) return key;
  return null;
}

/**
 * A label asking whether sponsorship is NEEDED versus whether the candidate
 * is ALREADY authorised are opposite questions with the same alias. Detect the
 * second phrasing so the answer isn't inverted.
 */
export function isAlreadyAuthorisedPhrasing(label) {
  const n = normLabel(label);
  return /(already|currently|do you) (have|possess|hold)|are you (legally )?(authori|eligible|entitled)|right to work|without (the need for )?sponsor/
    .test(n);
}

/**
 * "Describe your work authorization" wants prose; "Are you legally authorized
 * to work in Germany?" wants Yes or No. Same alias, opposite shapes -- and
 * pasting the prose answer into a Yes/No field is how a form ends up
 * asserting the wrong thing.
 */
export function isYesNoPhrasing(label) {
  return /^(are|do|does|did|will|would|can|have|has|is)\b/.test(normLabel(label));
}

/**
 * For a country-specific eligibility question, answer against the countries
 * the candidate can actually work in rather than a blanket No.
 * Returns 'Yes' | 'No' | null when no country is named.
 */
export function authorisedForLabel(label, authorizedCountries = []) {
  const n = normLabel(label);
  const hit = authorizedCountries.find((c) => n.includes(normLabel(c)));
  if (hit) return 'Yes';
  // A country is named (…to work in <somewhere>) but not one of ours.
  return /\b(?:work|employed|employment)\s+in\s+[a-z]/.test(n) ? 'No' : null;
}

/**
 * Pick the closest option for a <select>. Exact match, then contains, then a
 * yes/no alignment. Returns null when nothing is close enough — guessing on a
 * dropdown silently submits a wrong answer.
 */
export function chooseOption(value, options = []) {
  if (!value || !options.length) return null;
  const v = normLabel(value);
  const norm = options.map((o) => ({ raw: o, n: normLabel(o) }));

  const exact = norm.find((o) => o.n === v);
  if (exact) return exact.raw;

  const contains = norm.find((o) => o.n.includes(v) || v.includes(o.n));
  if (contains) return contains.raw;

  if (v === 'yes' || v === 'no') {
    const hit = norm.find((o) => o.n.startsWith(v));
    if (hit) return hit.raw;
  }
  // "I do not wish to answer" appears with many wordings.
  if (/do not wish|decline|prefer not/.test(v)) {
    const hit = norm.find((o) => /do not wish|decline|prefer not/.test(o.n));
    if (hit) return hit.raw;
  }
  return null;
}

/**
 * Resolve one field.
 * Returns { value, source } where source is alias | bank | llm | none.
 * `askLLM` is injected so this module stays testable and browser-free.
 */
export async function resolveField(label, { values, bank, askLLM, context }) {
  const key = matchAlias(label);

  if (key) {
    let value = values[key] ?? '';

    if (key === 'needsSponsorship' && isAlreadyAuthorisedPhrasing(label)) {
      // "Do you already have the right to work here?" -> invert.
      value = value === 'Yes' ? 'No' : value === 'No' ? 'Yes' : value;
    }

    // A Yes/No eligibility question must not receive the prose answer.
    if (key === 'workAuthorization' && isYesNoPhrasing(label)) {
      const byCountry = authorisedForLabel(label, values.authorizedCountries ?? []);
      value = byCountry
        ?? (values.needsSponsorship === 'Yes' ? 'No' : 'Yes');
    }

    if (value) return { value, source: 'alias', key };
  }

  const cached = bank?.get?.(normLabel(label));
  if (cached) return { value: cached, source: 'bank', key };

  if (askLLM) {
    const value = await askLLM(label, context);
    if (value) {
      bank?.set?.(normLabel(label), value);
      return { value, source: 'llm', key };
    }
  }

  return { value: '', source: 'none', key };
}
