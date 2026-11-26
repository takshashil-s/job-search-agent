// src/lib/http.js -- the single chokepoint every outbound request goes
// through. Its retry behaviour decides whether a rate limit costs us a pause
// or a whole board, and a 429 swallowed as success is what once retired 1,560
// live Salesforce postings.
import { fetchJSON, mapLimit } from '../src/lib/http.js';
import { suite, withFetch } from './helpers.mjs';

const t = suite('http: retries, backoff and bounded concurrency');
const OK = 'https://boards-api.greenhouse.io/v1/boards/x/jobs';

t.section('fetchJSON: the happy path');
await withFetch(() => ({ body: { jobs: [1, 2] } }), async (calls) => {
  const data = await fetchJSON(OK);
  t.eq('returns the parsed body', data, { jobs: [1, 2] });
  t.is('makes exactly one call', calls.length, 1);
  t.is('identifies itself honestly',
    /job-agent/.test(calls[0].init.headers['User-Agent']), true);
  t.is('asks for JSON', calls[0].init.headers.Accept, 'application/json');
});

t.section('fetchJSON: retries');
// A 429 must be retried, not surfaced and not mistaken for an empty board.
await withFetch(
  (_u, _i, n) => (n < 3 ? { status: 429, headers: { 'retry-after': '0' } } : { body: { ok: 1 } }),
  async (calls) => {
    const data = await fetchJSON(OK, { retries: 3 });
    t.eq('recovers after two 429s', data, { ok: 1 });
    t.is('retried until it succeeded', calls.length, 3);
  });

await withFetch(
  (_u, _i, n) => (n < 2 ? { status: 503 } : { body: { ok: 1 } }),
  async (calls) => {
    const data = await fetchJSON(OK, { retries: 3 });
    t.eq('recovers from a 5xx', data, { ok: 1 });
    t.is('retried once', calls.length, 2);
  });

await withFetch(() => ({ status: 429, headers: { 'retry-after': '0' } }), async (calls) => {
  await t.throws('gives up after the retry budget', () => fetchJSON(OK, { retries: 2 }), 'HTTP 429');
  t.is('tries exactly retries+1 times', calls.length, 3);
});

// A 404 is an answer, not a hiccup. Retrying it wastes the budget and slows
// every run that hits a dead board.
await withFetch(() => ({ status: 404 }), async (calls) => {
  await t.throws('a 404 throws', () => fetchJSON(OK, { retries: 3 }), 'HTTP 404');
  t.is('a 404 is not retried', calls.length, 1);
});

await withFetch(() => ({ status: 403 }), async (calls) => {
  await t.throws('a 403 throws', () => fetchJSON(OK, { retries: 3 }), 'HTTP 403');
  t.is('a 403 is not retried', calls.length, 1);
});

t.section('fetchJSON: honours Retry-After');
await withFetch(
  (_u, _i, n) => (n === 1 ? { status: 429, headers: { 'retry-after': '1' } } : { body: { ok: 1 } }),
  async () => {
    const started = Date.now();
    await fetchJSON(OK, { retries: 2 });
    const waited = Date.now() - started;
    // One second from the header; the computed backoff for attempt 0 is
    // 600-1000ms, so a pass here means the header actually won.
    t.ok('waits the server-specified second', waited >= 950 && waited < 3000);
  });

await withFetch(
  (_u, _i, n) => (n === 1 ? { status: 429, headers: { 'retry-after': '0' } } : { body: { ok: 1 } }),
  async () => {
    // RFC 9110: a delay of 0 means retry now. `> 0` sent this down the
    // exponential path instead, which made a throttled Workday board take
    // 19 seconds to give up rather than retrying straight away.
    const started = Date.now();
    await fetchJSON(OK, { retries: 2 });
    t.ok('zero means retry immediately', Date.now() - started < 300);
  });

await withFetch((_u, _i, n) => (n === 1 ? { status: 503 } : { body: { ok: 1 } }), async () => {
  // An absent header reads as Number(null) === 0, so the presence check has
  // to come before the value check or every retry would fire instantly.
  const started = Date.now();
  await fetchJSON(OK, { retries: 2 });
  t.ok('no header still backs off', Date.now() - started >= 500);
});

await withFetch(
  (_u, _i, n) => (n === 1 ? { status: 429, headers: { 'retry-after': 'tomorrow' } } : { body: { ok: 1 } }),
  async () => {
    const started = Date.now();
    await fetchJSON(OK, { retries: 2 });
    t.ok('an unparseable header falls back to backoff', Date.now() - started >= 500);
  });

t.section('fetchJSON: the blocklist is enforced here');
// The throw happens before any socket is opened AND outside the retry loop,
// so a blocked host can never be retried into looking like a flaky one.
await withFetch(() => ({ body: {} }), async (calls) => {
  await t.throws('a blocked host throws',
    () => fetchJSON('https://www.linkedin.com/jobs/view/1'), /blocked|linkedin/i);
  t.is('no request is made for a blocked host', calls.length, 0);
});

t.section('mapLimit');
{
  const out = await mapLimit([1, 2, 3, 4], 2, async (n) => n * 10);
  t.eq('maps every item in order', out.map((r) => r.value), [10, 20, 30, 40]);
  t.ok('every result is marked ok', out.every((r) => r.ok === true));
}
{
  // One failure must not abort the batch: a single bad board should not cost
  // us the other five.
  const out = await mapLimit([1, 2, 3], 2, async (n) => {
    if (n === 2) throw new Error('boom');
    return n;
  });
  t.eq('successes survive a failure', [out[0].ok, out[1].ok, out[2].ok], [true, false, true]);
  t.is('the failure carries its error', out[1].error.message, 'boom');
  t.is('the failure carries its item', out[1].item, 2);
}
{
  let running = 0, peak = 0;
  await mapLimit([1, 2, 3, 4, 5, 6], 2, async () => {
    running++; peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 10));
    running--;
  });
  t.ok('never exceeds the concurrency limit', peak <= 2);
}
t.eq('an empty list is a no-op', await mapLimit([], 4, async (x) => x), []);

t.done();
