import { assertAllowed, BlockedHostError } from './blocklist.js';
import { USER_AGENT } from './robots.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * GET/POST JSON with backoff on 429/5xx. Honors Retry-After when present.
 *
 * Every request in the project goes through here, which is what makes the
 * blocklist an actual guarantee rather than a convention: a blocked host
 * throws before any socket is opened, and the throw happens outside the retry
 * loop so it can never be mistaken for a transient failure and retried.
 */
export function fetchJSON(url, opts = {}) {
  return request(url, opts, 'application/json', (res) => res.json());
}

/**
 * The same, for an HTML page -- career sites that publish no JSON. Same
 * blocklist, same backoff. Robots is the CALLER's job (canFetch), because
 * only the caller knows whether the host is a documented API.
 */
export function fetchText(url, { withUrl = false, ...opts } = {}) {
  // withUrl: also report where redirects ended, which is where the page lives.
  return request(url, opts, 'text/html,application/xhtml+xml', withUrl
    ? async (res) => ({ html: await res.text(), finalUrl: res.url })
    : (res) => res.text());
}

async function request(url, { retries = 3, timeout = 20000, ...init } = {}, accept, read) {
  assertAllowed(url);

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeout);
    try {
      const res = await fetch(url, {
        ...init,
        signal: ac.signal,
        // Identify honestly rather than impersonating a browser. Callers can
        // override; some ATS backends are picky about this header.
        headers: { Accept: accept, 'User-Agent': USER_AGENT, ...init.headers },
      });
      if (res.status === 429 || res.status >= 500) {
        // A Retry-After of 0 means "retry now" (RFC 9110), but `> 0` sent it
        // down the exponential path instead -- and an absent header reads as
        // Number(null) === 0, so the presence check has to come first rather
        // than relying on the value.
        const header = res.headers.get('retry-after');
        const retryAfter = header === null ? NaN : Number(header);
        const wait = Number.isFinite(retryAfter) && retryAfter >= 0
          ? retryAfter * 1000
          : 2 ** attempt * 600 + Math.random() * 400;
        lastErr = new Error(`HTTP ${res.status} ${url}`);
        if (attempt < retries) { await sleep(wait); continue; }
        throw lastErr;
      }
      if (!res.ok) {
        // A 4xx that is not 429 is a definitive answer: a dead board, a wrong
        // slug, a revoked key. This throw used to land in the catch below and
        // get retried, so every miss cost four requests and seconds of
        // backoff -- slug resolution probes hundreds of these on purpose.
        const err = new Error(`HTTP ${res.status} ${url}`);
        err.permanent = true;
        throw err;
      }
      return await read(res);
    } catch (err) {
      if (err?.permanent) throw err;
      lastErr = err;
      if (attempt >= retries) break;
      await sleep(2 ** attempt * 600 + Math.random() * 400);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/** Bounded-concurrency map. Keeps us polite to each ATS. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      try { out[i] = { ok: true, value: await fn(items[i], i) }; }
      catch (error) { out[i] = { ok: false, error, item: items[i] }; }
    }
  });
  await Promise.all(workers);
  return out;
}

export { sleep };
