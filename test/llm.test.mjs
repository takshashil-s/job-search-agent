/**
 * src/lib/llm.js -- provider fallback, rate-limit handling and accounting.
 *
 * Both free tiers are capped on tokens per day, so the failure that costs
 * real money here is a silent one: falling through to the fallback on the
 * first 429 burned six calls on a stale Groq model id when Gemini only needed
 * a few seconds. Every test sets perMinute high so the pacer does not sleep.
 */
import { makeClient, NoProviderError, RateLimited, GEMINI_MODEL, GROQ_MODEL, BENCH_MS }
  from '../src/lib/llm.js';
import { suite, withFetch } from './helpers.mjs';

const t = suite('llm: provider fallback and pacing');
const fast = () => makeClient({ perMinute: 60000 });
const SCHEMA = { type: 'object', properties: { fit: { type: 'number' } } };

// Credentials are read from process.env at call time, so each case sets the
// pair it wants and restores whatever was there.
const saved = { g: process.env.GEMINI_API_KEY, q: process.env.GROQ_API_KEY };
const keys = (gemini, groq) => {
  if (gemini) process.env.GEMINI_API_KEY = gemini; else delete process.env.GEMINI_API_KEY;
  if (groq) process.env.GROQ_API_KEY = groq; else delete process.env.GROQ_API_KEY;
};

const geminiOk = (fit = 80, tokens = 120) => ({
  body: {
    candidates: [{ content: { parts: [{ text: JSON.stringify({ fit }) }] } }],
    usageMetadata: { totalTokenCount: tokens },
  },
});
const groqOk = (fit = 70, tokens = 90) => ({
  body: {
    choices: [{ message: { content: JSON.stringify({ fit }) } }],
    usage: { total_tokens: tokens },
  },
});
const isGemini = (u) => u.includes('generativelanguage.googleapis.com');

t.section('model ids are pinned, not guessed');
// Both providers retire ids without notice; a 404 here means list the models
// endpoint rather than invent a replacement.
t.is('gemini model', GEMINI_MODEL, 'gemini-3.5-flash');
t.is('groq model', GROQ_MODEL, 'openai/gpt-oss-120b');

t.section('gemini, the primary');
keys('g-key', 'q-key');
await withFetch(() => geminiOk(), async (calls) => {
  const r = await fast().ask('score this', SCHEMA);
  t.is('only the primary is called', calls.length, 1);
  t.is('and it is gemini', isGemini(calls[0].url), true);
  t.is('the provider is reported', r.provider, 'gemini');
  t.eq('the JSON body is parsed', r.json, { fit: 80 });
  t.is('the key travels in the header', calls[0].init.headers['x-goog-api-key'], 'g-key');
  const sent = JSON.parse(calls[0].init.body);
  t.eq('the schema is sent', sent.generationConfig.responseSchema, SCHEMA);
  t.is('JSON output is requested', sent.generationConfig.responseMimeType, 'application/json');
});

// Thinking dominates cost on short prompts -- 553 thought tokens against a
// 79-token prompt -- so 'off' has to actually reach the request.
await withFetch(() => geminiOk(), async (calls) => {
  await fast().ask('p', SCHEMA, { thinking: 'off' });
  t.is('thinking off sets a zero budget',
    JSON.parse(calls[0].init.body).generationConfig.thinkingConfig.thinkingBudget, 0);
});
await withFetch(() => geminiOk(), async (calls) => {
  await fast().ask('p', SCHEMA);
  t.is('the default sends no thinking config',
    JSON.parse(calls[0].init.body).generationConfig.thinkingConfig, undefined);
});

t.section('a 429 retries the same provider before switching');
{
  // This is the expensive mistake: switching immediately wastes the fallback's
  // budget on a limit that would have cleared in seconds.
  let geminiCalls = 0;
  await withFetch((u) => {
    if (isGemini(u)) { geminiCalls++; return geminiCalls < 3 ? { status: 429 } : geminiOk(); }
    return groqOk();
  }, async (calls) => {
    const r = await fast().ask('p', SCHEMA);
    t.is('gemini is retried', geminiCalls, 3);
    t.is('the fallback is never reached', calls.filter((c) => !isGemini(c.url)).length, 0);
    t.is('the primary still answers', r.provider, 'gemini');
  });
}
{
  // Three 429s exhaust the primary; only then does the fallback earn its turn.
  await withFetch((u) => (isGemini(u) ? { status: 429 } : groqOk()), async (calls) => {
    const r = await fast().ask('p', SCHEMA);
    t.is('the primary is tried three times', calls.filter((c) => isGemini(c.url)).length, 3);
    t.is('then the fallback answers', r.provider, 'groq');
    t.eq('with its parsed JSON', r.json, { fit: 70 });
  });
}

t.section('a missing key switches provider immediately');
keys(null, 'q-key');
await withFetch(() => groqOk(), async (calls) => {
  const r = await fast().ask('p', SCHEMA);
  // No key means no amount of retrying helps, so burning two more attempts
  // on it would just add latency.
  t.is('the unconfigured provider is not retried', calls.length, 1);
  t.is('the fallback answers', r.provider, 'groq');
  t.is('the key travels as a bearer token', calls[0].init.headers.Authorization, 'Bearer q-key');
});

keys(null, null);
await withFetch(() => geminiOk(), async (calls) => {
  await t.throws('neither configured throws NoProviderError',
    () => fast().ask('p', SCHEMA), /not set|no LLM provider/);
  t.is('and makes no request at all', calls.length, 0);
});

t.section('a real error surfaces instead of silently falling back');
keys('g-key', 'q-key');
await withFetch((u) => (isGemini(u) ? { status: 400, text: 'bad schema' } : groqOk()),
  async (calls) => {
    // A 400 is our bug, not the provider's capacity. Falling through to Groq
    // would hide it and bill the fallback for every role in the run.
    await t.throws('a 4xx from the primary throws', () => fast().ask('p', SCHEMA), /gemini 400/);
    t.is('the fallback is not consulted', calls.filter((c) => !isGemini(c.url)).length, 0);
  });

await withFetch(() => ({ body: { candidates: [{ finishReason: 'SAFETY' }] } }), async () => {
  await t.throws('an empty completion throws rather than returning nothing',
    () => fast().ask('p', SCHEMA), /no text/);
});

t.section('token accounting');
keys('g-key', 'q-key');
await withFetch(() => geminiOk(80, 150), async () => {
  const c = fast();
  t.eq('a fresh client has spent nothing', c.stats, { calls: 0, totalTokens: 0 });
  await c.ask('p', SCHEMA);
  await c.ask('p', SCHEMA);
  // The daily cap is on tokens, so the run needs a true running total to
  // decide whether it can afford the rest of the shortlist.
  t.eq('calls and tokens accumulate', c.stats, { calls: 2, totalTokens: 300 });
});
await withFetch((u) => (isGemini(u) ? { status: 429 } : groqOk(70, 90)), async () => {
  const c = fast();
  await c.ask('p', SCHEMA);
  t.eq('a fallback call is counted once, not per attempt', c.stats, { calls: 1, totalTokens: 90 });
});
await withFetch(() => ({ body: { candidates: [{ content: { parts: [{ text: '{"fit":1}' }] } }] } }),
  async () => {
    const c = fast();
    await c.ask('p', SCHEMA);
    t.eq('a response with no usage block does not produce NaN',
      c.stats, { calls: 1, totalTokens: 0 });
  });

t.section('the blocklist covers this module too');
// llm.js drives its own retry and pacing, so it calls fetch directly rather
// than going through fetchJSON. That made it the one hole in the "every
// request is checked" guarantee until the check was added here explicitly.
{
  const src = await import('node:fs').then((fs) =>
    fs.readFileSync('src/lib/llm.js', 'utf8'));
  t.is('both provider calls assert the host',
    (src.match(/assertAllowed\(/g) || []).length, 2);
}

t.section('a busy provider is benched, not retried for every role');
// The real run this guards: Gemini's daily quota ran out at role 2, and each
// of the next 23 roles sat through three 60-second Gemini retries before Groq
// answered. 78 minutes of Actions time for 25 roles.
keys('g-key', 'q-key');
{
  let clock = 1_000_000;
  const c = makeClient({ perMinute: 60000, now: () => clock });
  await withFetch((u) => (isGemini(u) ? { status: 429 } : groqOk()), async (calls) => {
    await c.ask('role 1', SCHEMA);
    t.is('the first role still tries the primary three times', calls.filter((x) => isGemini(x.url)).length, 3);
    calls.length = 0;
    const r = await c.ask('role 2', SCHEMA);
    t.is('the next role goes straight to the fallback', calls.filter((x) => isGemini(x.url)).length, 0);
    t.is('which answers', r.provider, 'groq');
    calls.length = 0;
    clock += BENCH_MS + 1;
    await c.ask('role 3', SCHEMA);
    t.is('after the bench time the primary is tried again', calls.filter((x) => isGemini(x.url)).length, 3);
  });
}
{
  const c = makeClient({ perMinute: 60000 });
  await withFetch(() => ({ status: 429 }), async (calls) => {
    await t.throws('both busy: the role fails', () => c.ask('role 1', SCHEMA), /429/);
    t.is('after three tries each', calls.length, 6);
    calls.length = 0;
    await t.throws('and the next role stops at once', () => c.ask('role 2', SCHEMA), /every configured AI service is busy/);
    t.is('without a single request', calls.length, 0);
  });
}
keys('g-key', null);
{
  const c = makeClient({ perMinute: 60000 });
  await withFetch(() => ({ status: 429 }), async (calls) => {
    await t.throws('only Gemini configured and busy', () => c.ask('role 1', SCHEMA), /429/);
    calls.length = 0;
    await t.throws('the next role stops at once too', () => c.ask('role 2', SCHEMA), /every configured/);
    t.is('making no request', calls.length, 0);
  });
}
keys('g-key', 'q-key');
await withFetch((u) => (isGemini(u) ? { status: 503, text: 'This model is currently experiencing high demand' } : groqOk()),
  async () => {
    const r = await fast().ask('p', SCHEMA);
    t.is('a Gemini 503 (high demand) falls back instead of failing the role', r.provider, 'groq');
  });

t.section('error types are distinguishable');
t.ok('RateLimited is an Error', new RateLimited('x') instanceof Error);
t.ok('NoProviderError is an Error', new NoProviderError('x') instanceof Error);
t.ok('and they are not each other', !(new RateLimited('x') instanceof NoProviderError));

keys(saved.g, saved.q);
t.done();
