/**
 * src/lib/profile-parse.js and POST /api/parse.
 *
 * The profile page's only required inputs are a resume and a paragraph of
 * expectations; everything the ranker reads is derived from one LLM answer.
 * These checks pin down what that answer is allowed to MEAN once it lands:
 * places stay on-catalogue, an exclusion can never empty the shortlist, a
 * re-parse never wipes a field the model could not see, and a half-valid
 * profile is never saved.
 */
import worker from '../dashboard/src/worker.js';
import {
  PARSE_SCHEMA, buildParsePrompt, normaliseParsed, mergeParsed,
  normalisePlaces, normaliseIndustries, safeExclusions, candidateText, levelRule,
} from '../src/lib/profile-parse.js';
import { PLACE_KEYS, INDUSTRY_KEYS } from '../src/lib/match.js';
import { suite, fakeD1, withFetch } from './helpers.mjs';

const t = suite('profile parse: resume + expectations -> profile');

/** What a good model answer looks like. */
const answer = (over = {}) => ({
  resume_text: 'Jane Doe\njane@example.com\nSenior Product Designer, Acme (2019-now)',
  identity: { name: 'Jane Doe', email: 'jane@example.com', phone: '+91 99999 00000',
    location: 'Bengaluru, Karnataka, India', linkedin: '', github: '', portfolio: 'https://jane.design' },
  candidate: { summary: 'Product designer, 8 years.', current_title: 'Senior Product Designer',
    current_company: 'Acme', years_experience: 8, people_managed: 0, seniority: 'senior IC',
    level_guidance: 'Junior roles are below; Lead/Principal is right; Head of Design is above.' },
  want: { primary_titles: ['Senior Product Designer', 'Lead Product Designer'],
    fallback_titles: ['Product Designer', 'Senior Product Designer'],
    stack: ['Figma', 'Design systems', 'Figma'], places: ['india', 'germany', 'berlin'],
    remote_ok: true, hybrid_ok: true, willing_to_relocate: true,
    industries: [], sub_industries: [], notes: 'No agencies.' },
  exclude: { titles: ['Intern', 'Designer', 'Sales'], companies: ['Acme'] },
  answers: { notice_period: '60 days', salary_expectation: '45-55 LPA',
    work_authorization: 'Indian citizen; needs a visa elsewhere.',
    authorized_countries: ['India'], needs_sponsorship: true },
  ...over,
});

t.section('schema and prompt');
// Gemini rejects big enums ("too much branching for serving"), found live:
// the keys travel in the prompt and normalise() does the constraining.
t.ok('no enum anywhere in the schema', !JSON.stringify(PARSE_SCHEMA).includes('"enum"'));
{
  const p = buildParsePrompt({ resumeText: 'RESUME BODY', expectations: 'Remote only, please.' });
  t.ok('every place key is offered in the prompt',
    PLACE_KEYS.every((k) => new RegExp(`[ ,]${k}(,|;|:|$)`, 'm').test(p)));
  t.ok('every industry key is offered in the prompt', INDUSTRY_KEYS.every((k) => p.includes(`- ${k} (`)));
  t.ok('the expectations are in the prompt', p.includes('Remote only, please.'));
  t.ok('a text resume is in the prompt', p.includes('RESUME BODY'));
  t.ok('the prompt says the expectations win', /expectations say something, it wins/i.test(p));
  t.ok('a PDF upload says it is attached instead',
    buildParsePrompt({ expectations: 'x' }).includes('(attached document)'));
  t.ok('no expectations is said, not left blank',
    buildParsePrompt({ resumeText: 'r' }).includes('(none given'));
}

t.section('places');
t.eq('a place inside another picked place is folded into it',
  normalisePlaces(['india', 'germany', 'berlin', 'europe']), ['india', 'europe']);
t.eq('plain names and renamed keys still resolve', normalisePlaces(['Germany', 'Toronto, Canada']),
  ['germany', 'toronto']);
t.eq('nonsense is dropped, not kept', normalisePlaces(['atlantis', '', null]), []);

t.section('industries');
{
  const r = normaliseIndustries([], ['banking']);
  t.ok('a sub-sector brings its sector', r.industries.includes('fintech'));
  t.eq('unknown keys are dropped', normaliseIndustries(['nope'], ['nada']),
    { industries: [], sub_industries: [] });
}

t.section('exclusions can never empty the shortlist');
t.eq('a word inside a wanted title is removed',
  safeExclusions(['Intern', 'Designer', 'Manager'], ['Senior Product Designer']), ['Intern', 'Manager']);
t.eq('matching is whole-word: "Lead" does not protect "Leader"',
  safeExclusions(['Leader'], ['Lead Designer']), ['Leader']);

t.section('normalise');
{
  const n = normaliseParsed(answer());
  t.eq('primary titles kept', n.want.titles.primary, ['Senior Product Designer', 'Lead Product Designer']);
  t.eq('a fallback that repeats a primary is dropped', n.want.titles.fallback, ['Product Designer']);
  t.eq('duplicates are dropped', n.want.stack, ['Figma', 'Design systems']);
  t.eq('places folded', n.want.places, ['india', 'germany']);
  t.eq('the "Designer" exclusion is gone', n.exclude.titles, ['Intern', 'Sales']);
  t.is('years go to answers as text, for forms', n.answers.years_experience, '8');
  t.is('current company lands in answers', n.answers.current_company, 'Acme');
  t.is('relocation lands in answers', n.answers.willing_to_relocate, true);
  t.is('level guidance kept for the scorer', n.candidate.level_guidance.startsWith('Junior'), true);
}
{
  const n = normaliseParsed({});
  t.eq('an empty answer normalises without throwing', n.want.titles, { primary: [], fallback: [] });
  t.is('and leaves booleans undefined, not false', n.answers.needs_sponsorship, undefined);
}

t.section('merge');
{
  const existing = {
    _comment: 'keep me',
    identity: { name: 'Old', email: 'kept@example.com', github: 'https://github.com/x' },
    want: { titles: { primary: ['Old'], conditional: { titles: ['Cond'] } },
      regions: ['europe'], industry_companies: { fintech: ['Stripe'] } },
    demographics: { share: true, gender: 'Female' },
    answers: { how_did_you_hear: 'LinkedIn' },
  };
  const parsed = normaliseParsed(answer({ identity: { ...answer().identity, email: '' } }));
  const m = mergeParsed(existing, parsed, { expectations: 'Remote, 60 days.' });
  t.is('a parsed name replaces the old one', m.identity.name, 'Jane Doe');
  t.is('an email the parse missed is kept', m.identity.email, 'kept@example.com');
  t.is('a field the parse never fills is kept', m.identity.github, 'https://github.com/x');
  t.eq('conditional titles survive', m.want.titles.conditional, { titles: ['Cond'] });
  t.eq('industry company lists survive', m.want.industry_companies, { fintech: ['Stripe'] });
  t.is('the legacy region list is retired', 'regions' in m.want, false);
  t.eq('demographics untouched', m.demographics, { share: true, gender: 'Female' });
  t.is('an answer the parse does not own is kept', m.answers.how_did_you_hear, 'LinkedIn');
  t.is('the expectations are stored', m.expectations, 'Remote, 60 days.');
  t.is('the unrelated comment survives', m._comment, 'keep me');
}
{
  const m = mergeParsed(undefined, normaliseParsed(answer()));
  t.is('a first parse gets form defaults', m.answers.eeoc, 'decline');
  t.is('and demographics off', m.demographics.share, false);
}

t.section('what the scorer sees');
{
  const p = { resume_text: 'R'.repeat(5000), expectations: 'Berlin only.',
    candidate: { summary: 'Designer.', years_experience: 8, level_guidance: 'Lead is right.' } };
  const c = candidateText(p);
  t.ok('expectations come before the resume', c.indexOf('Berlin only.') < c.indexOf('RRR'));
  t.ok('the resume is still cut', c.length < 4300);
  t.is('the level rule is the parsed one', levelRule(p), 'Lead is right.');
  t.ok('without a parse the rule is generic', /resume/.test(levelRule({})));
  t.is('a bare resume passes through', candidateText({ resume_text: 'only this' }), 'only this');
}

// ---------------------------------------------------------------------------
t.section('POST /api/parse');
const TOKEN = 'test-token-1234';
const call = (body, e) => worker.fetch(new Request('https://d.example.com/api/parse', {
  method: 'POST',
  headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
  body: JSON.stringify(body),
}), e);
const gemini = (json) => ({ body: { candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] } });

{
  const res = await worker.fetch(new Request('https://d.example.com/api/parse', { method: 'POST' }),
    { DASH_TOKEN: TOKEN, DB: fakeD1() });
  t.is('needs the token', res.status, 401);
}
t.is('503 without an LLM key',
  (await call({ resume_text: 'x' }, { DASH_TOKEN: TOKEN, DB: fakeD1() })).status, 503);

const env = () => ({ DASH_TOKEN: TOKEN, GEMINI_API_KEY: 'k', DB: fakeD1(), RETRY_SCALE: 0 });
t.is('nothing to read is a 400', (await call({}, env())).status, 400);
t.is('a .doc / unknown type is refused',
  (await call({ file: { mime: 'application/msword', data: 'AAAA' } }, env())).status, 400);

{
  const e = env();
  await withFetch(() => gemini(answer()), async (calls) => {
    const res = await call({ file: { mime: 'application/pdf', data: 'JVBERi0=' },
      expectations: 'Berlin or Bengaluru.' }, e);
    const d = await res.json();
    t.is('a good parse is a 200', res.status, 200);
    t.is('and is saved', d.saved, true);
    t.is('the profile comes back filled', d.profile.identity.name, 'Jane Doe');
    t.is('with the expectations stored', d.profile.expectations, 'Berlin or Bengaluru.');
    const parts = JSON.parse(calls[0].init.body).contents[0].parts;
    t.is('the PDF goes to Gemini as-is', parts[0].inlineData?.mimeType, 'application/pdf');
    t.ok('with the expectations in the prompt', parts[1].text.includes('Berlin or Bengaluru.'));
    t.ok('a schema is enforced', Boolean(JSON.parse(calls[0].init.body).generationConfig.responseSchema));
  });
  const w = e.DB.writes();
  t.is('raw profile and derived values written in one batch', w.length, 2);
  t.ok('the derived map carries the expectations',
    JSON.parse(w[1].args[0]).expectations === 'Berlin or Bengaluru.');
}
{
  const e = env();
  const noEmail = answer({ identity: { ...answer().identity, email: '' } });
  await withFetch(() => gemini(noEmail), async () => {
    const d = await (await call({ resume_text: 'a resume', expectations: '' }, e)).json();
    t.is('a profile that fails validation is not saved', d.saved, false);
    t.ok('and says why', d.problems.some((p) => /email/.test(p)));
    t.is('but still comes back for the page to show', d.profile.identity.name, 'Jane Doe');
  });
  t.is('nothing was written', e.DB.writes().length, 0);
}
{
  const e = env();
  await withFetch(() => gemini(answer({ identity: { ...answer().identity, email: '' } })), async () => {
    const d = await (await call({ resume_text: 'r', base: { identity: { email: 'form@example.com' } } }, e)).json();
    t.is('the form as it stands is the base, so unsaved edits survive', d.profile.identity.email, 'form@example.com');
    t.is('and with it the profile validates', d.saved, true);
  });
}
{
  const e = env();
  await withFetch(() => ({ status: 429, text: 'quota' }), async (calls) => {
    const res = await call({ resume_text: 'r' }, e);
    t.is('a persistent rate limit is a 502', res.status, 502);
    t.ok('with the provider status', (await res.json()).error.includes('429'));
    t.is('after three attempts', calls.length, 3);
  });
}
{
  const e = env();
  await withFetch((url, init, n) => (n === 1 ? { status: 503, text: 'busy' } : gemini(answer())),
    async (calls) => {
      const res = await call({ resume_text: 'r' }, e);
      t.is('a one-off 503 is retried and succeeds', res.status, 200);
      t.is('in two calls', calls.length, 2);
    });
}
{
  const e = env();
  await withFetch(() => ({ status: 400, text: 'bad schema' }), async (calls) => {
    await call({ resume_text: 'r' }, e);
    t.is('a 400 is not retried', calls.length, 1);
  });
}

// ---------------------------------------------------------------------------
t.section('Groq backup for text');
const groq = (json) => ({ body: { choices: [{ message: { content: JSON.stringify(json) } }] } });
const isGroq = (url) => url.includes('api.groq.com');
const both = () => ({ ...env(), GROQ_API_KEY: 'g' });
{
  const e = both();
  await withFetch((url) => (isGroq(url) ? groq(answer({ resume_text: 'MODEL ECHO' })) : { status: 429, text: 'quota' }),
    async (calls) => {
      const d = await (await call({ resume_text: 'THE REAL RESUME', expectations: 'Remote.' }, e)).json();
      t.is('a busy Gemini falls back to Groq', d.provider, 'groq');
      t.is('and the result is saved', d.saved, true);
      t.is('after Gemini had its three tries', calls.filter((c) => !isGroq(c.url)).length, 3);
      t.is('the stored resume is the text sent, not the model echo', d.profile.resume_text, 'THE REAL RESUME');
      const g = JSON.parse(calls.find((c) => isGroq(c.url)).init.body);
      t.is('Groq is asked for JSON', g.response_format?.type, 'json_object');
      t.ok('with the schema in the system message', g.messages[0].content.includes('"primary_titles"'));
      t.ok('and the expectations in the prompt', g.messages[1].content.includes('Remote.'));
      t.ok('and is not asked to echo the resume', g.messages[1].content.includes('return ""'));
      t.is('using the nightly default model', g.model, 'openai/gpt-oss-120b');
    });
}
{
  const e = both();
  await withFetch((url) => (isGroq(url) ? groq(answer()) : { status: 503, text: 'busy' }), async (calls) => {
    const res = await call({ file: { mime: 'application/pdf', data: 'JVBERi0=' } }, e);
    const d = await res.json();
    t.is('a PDF cannot fall back: still an error', res.status, 502);
    t.ok('which says to retry or upload DOCX/TXT', /DOCX or TXT/.test(d.error));
    t.is('and Groq is never called with it', calls.filter((c) => isGroq(c.url)).length, 0);
  });
}
{
  const e = both();
  await withFetch((url) => (isGroq(url) ? groq(answer()) : { status: 400, text: 'bad request' }), async (calls) => {
    await call({ resume_text: 'r' }, e);
    t.is('a real Gemini error (not busy) does not fall back', calls.filter((c) => isGroq(c.url)).length, 0);
  });
}
{
  const e = { ...env(), GEMINI_API_KEY: undefined, GROQ_API_KEY: 'g' };
  await withFetch(() => groq(answer()), async (calls) => {
    const d = await (await call({ resume_text: 'r' }, e)).json();
    t.is('with only a Groq key, text goes straight to Groq', d.provider, 'groq');
    t.is('in one call', calls.length, 1);
  });
  const res = await call({ file: { mime: 'application/pdf', data: 'JVBERi0=' } }, e);
  t.is('with only a Groq key, a PDF is a clear 400', res.status, 400);
  t.ok('naming the way out', /DOCX\/TXT/.test((await res.json()).error));
}
{
  const e = both();
  await withFetch((url) => (isGroq(url) ? { status: 429, text: 'groq quota' } : { status: 429, text: 'quota' }),
    async () => {
      const res = await call({ resume_text: 'r' }, e);
      t.is('both busy is a 502', res.status, 502);
      t.ok('reporting the last provider tried', (await res.json()).error.startsWith('groq 429'));
    });
}
{
  const e = both();
  await withFetch((url) => (isGroq(url) ? groq(answer()) : gemini(answer())), async (calls) => {
    const d = await (await call({ resume_text: 'r' }, e)).json();
    t.is('a healthy Gemini is used even when Groq is configured', d.provider, 'gemini');
    t.is('and Groq is not touched', calls.filter((c) => isGroq(c.url)).length, 0);
  });
}
{
  const e = { ...env(), GEMINI_API_KEY: undefined, GROQ_API_KEY: 'g' };
  await withFetch((url, init, n) => (n === 1
    ? { status: 429, text: 'tpm', headers: { 'retry-after': '7' } } : groq(answer())), async (calls) => {
    const d = await (await call({ resume_text: 'r' }, e)).json();
    t.is('a Groq per-minute limit with a short retry-after is waited out', d.provider, 'groq');
    t.is('in exactly one retry', calls.length, 2);
  });
  await withFetch(() => ({ status: 429, text: 'tpm', headers: { 'retry-after': '120' } }), async (calls) => {
    const d = await (await call({ resume_text: 'r' }, e)).json();
    t.is('a long retry-after is not sat through', calls.length, 1);
    t.ok('and the message says to wait a minute', /Wait a minute/.test(d.error));
  });
}
{
  const e = env();
  const notJson = { body: { candidates: [{ content: { parts: [{ text: 'not json at all' }] } }] } };
  const logged = console.error; console.error = () => {};
  try {
    await withFetch(() => notJson, async () => {
      const res = await call({ resume_text: 'r' }, e);
      const d = await res.json();
      t.is('an unreadable AI answer is a 502', res.status, 502);
      t.ok('with a plain message, not the internal error', /could not read the resume/.test(d.error)
        && !/JSON|Unexpected token|at /.test(d.error));
    });
    await withFetch(() => { throw new TypeError('fetch failed: getaddrinfo ENOTFOUND'); }, async () => {
      const d = await (await call({ resume_text: 'r' }, e)).json();
      t.ok('a network failure does not leak its details', !/ENOTFOUND|TypeError/.test(d.error));
    });
  } finally { console.error = logged; }
}
t.ok('a PDF prompt asks for the full resume text',
  buildParsePrompt({ expectations: 'x', echoResume: true }).includes('full resume as plain text'));


t.section('posting languages survive a re-parse');
{
  const before = { want: { posting_languages: 'english', titles: { primary: ['Analyst'] } } };
  const after = mergeParsed(before, normaliseParsed({ want: { primary_titles: ['Lead Analyst'] } }), {});
  t.is('the English-only choice is kept', after.want.posting_languages, 'english');
  t.eq('while the parsed titles still win', after.want.titles.primary, ['Lead Analyst']);
}

t.done();
