/**
 * LLM provider adapter: Gemini primary, Groq fallback.
 *
 * Both free tiers are capped on *tokens per day*, not just requests, so the
 * design assumes spend is the scarce resource:
 *   - only the embedding-ranked shortlist is ever sent
 *   - every result is cached in SQLite, keyed by job id, and never re-spent
 *   - requests are paced to stay under the per-minute limit
 *   - a 429 falls through to the other provider rather than failing the run
 */
import { loadEnv } from './env.js';
import { sleep } from './http.js';
import { assertAllowed } from './blocklist.js';

loadEnv();

/**
 * Verified against each provider's models endpoint on 2026-11-15. Both
 * providers retire model ids without notice -- llama-3.3-70b-versatile was
 * already gone and returned 404 on every fallback call -- so if one 404s,
 * list the endpoint rather than guessing a replacement.
 */
export const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash';
export const GROQ_MODEL = process.env.GROQ_MODEL ?? 'openai/gpt-oss-120b';

const GEMINI_URL = (m) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export class NoProviderError extends Error {}
export class RateLimited extends Error {}

/**
 * Pacing that backs off when the provider pushes back.
 *
 * A fixed 10/min still drew 429s from Gemini's free tier, and the published
 * limits move, so the rate is discovered rather than assumed: every 429 widens
 * the gap, and a run of clean calls narrows it again.
 */
class Pacer {
  constructor(perMinute) {
    this.base = 60000 / perMinute;
    this.interval = this.base;
    this.last = 0;
    this.clean = 0;
  }
  async wait() {
    const due = this.last + this.interval - Date.now();
    if (due > 0) await sleep(due);
    this.last = Date.now();
  }
  penalise() {
    this.interval = Math.min(this.interval * 2, 60000);
    this.clean = 0;
  }
  reward() {
    if (++this.clean >= 5 && this.interval > this.base) {
      this.interval = Math.max(this.base, this.interval / 1.5);
      this.clean = 0;
    }
  }
}

async function callGemini(prompt, schema, { model = GEMINI_MODEL, thinking = 'low' } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new NoProviderError('GEMINI_API_KEY not set');

  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
      // Thinking dominates cost on short prompts (553 thought tokens against a
      // 79-token prompt in testing). Scoring is a judgement call, not a proof,
      // so it runs lean by default.
      ...(thinking === 'off' ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  };

  // llm.js drives its own retry/pacing, so it calls fetch directly rather than
  // fetchJSON -- which means the blocklist check must be made explicitly here.
  // Without it this module was the one hole in the "every request is checked"
  // guarantee.
  assertAllowed(GEMINI_URL(model));
  const res = await fetch(GEMINI_URL(model), {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90000),
  });

  // 503 is Gemini saying "this model is experiencing high demand": capacity,
  // like a 429, not a fault in the request. It used to fail the role outright.
  if (res.status === 429 || res.status === 503) throw new RateLimited(`gemini ${res.status}`);
  if (!res.ok) throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);

  const d = await res.json();
  const text = d.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error(`gemini returned no text (finish: ${d.candidates?.[0]?.finishReason})`);
  return { json: JSON.parse(text), usage: d.usageMetadata, provider: 'gemini', model };
}

async function callGroq(prompt, schema, { model = GROQ_MODEL } = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new NoProviderError('GROQ_API_KEY not set');

  assertAllowed(GROQ_URL);
  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `Reply with JSON matching this schema: ${JSON.stringify(schema)}` },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(90000),
  });

  if (res.status === 429 || res.status === 503) throw new RateLimited(`groq ${res.status}`);
  if (!res.ok) throw new Error(`groq ${res.status}: ${(await res.text()).slice(0, 200)}`);

  const d = await res.json();
  const text = d.choices?.[0]?.message?.content;
  if (!text) throw new Error('groq returned no content');
  return { json: JSON.parse(text), usage: d.usage, provider: 'groq', model };
}

/** How long a provider that used up its retries on rate limits is skipped. */
export const BENCH_MS = 15 * 60000;

/**
 * Ask for one JSON object. Tries Gemini, falls back to Groq on rate limit or
 * missing credentials. Throws NoProviderError only when neither is configured,
 * and RateLimited when every configured provider is busy.
 *
 * Each provider has its own pacer, and one that fails all its retries on rate
 * limits is benched for BENCH_MS. Before both, a single exhausted Gemini daily
 * quota made every later role wait out three 60-second Gemini retries before
 * Groq answered: 25 roles took 78 minutes of Actions time instead of five.
 */
export function makeClient({ perMinute = 10, benchMs = BENCH_MS, now = Date.now } = {}) {
  const order = [callGemini, callGroq];
  const pacers = new Map(order.map((fn) => [fn, new Pacer(perMinute)]));
  const benchedUntil = new Map();
  const missing = new Set();
  let totalTokens = 0;
  let calls = 0;

  return {
    get stats() { return { calls, totalTokens }; },

    async ask(prompt, schema, opts = {}) {
      const live = order.filter((fn) => !missing.has(fn));
      const ready = live.filter((fn) => !((benchedUntil.get(fn) ?? 0) > now()));
      if (live.length && !ready.length) {
        throw new RateLimited('every configured AI service is busy or out of its free quota');
      }
      let lastErr;
      for (const fn of ready.length ? ready : order) {
        const pacer = pacers.get(fn);
        let limited = 0;
        // Retry the SAME provider on 429 before switching. Falling straight to
        // the fallback on the first rate limit wasted six calls on a stale
        // Groq model id when Gemini only needed a few seconds.
        for (let attempt = 0; attempt < 3; attempt++) {
          await pacer.wait();
          try {
            const r = await fn(prompt, schema, opts);
            calls++;
            totalTokens += r.usage?.totalTokenCount ?? r.usage?.total_tokens ?? 0;
            pacer.reward();
            return r;
          } catch (err) {
            // A missing fallback key must not hide why the primary failed: a
            // busy Gemini used to end as "GROQ_API_KEY not set", which stopped
            // the whole run with the wrong advice.
            if (!(err instanceof NoProviderError) || !lastErr) lastErr = err;
            if (err instanceof NoProviderError) { missing.add(fn); break; } // try the other provider
            if (err instanceof RateLimited) { pacer.penalise(); limited++; continue; }
            throw err;                                        // real error: surface it
          }
        }
        if (limited === 3) benchedUntil.set(fn, now() + benchMs);
      }
      throw lastErr ?? new NoProviderError('no LLM provider configured');
    },
  };
}
