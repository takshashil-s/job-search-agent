/**
 * Shared test harness.
 *
 * The older test files each defined their own `check`; this is the same idea
 * in one place, plus the two fakes that several of the new suites need. It
 * deliberately has no dependencies and no framework: `node test/x.test.mjs`
 * stays the way every test runs.
 */
import { deepStrictEqual } from 'node:assert';

export function suite(title) {
  let pass = 0, fail = 0;
  const fails = [];

  const record = (ok, label, detail) => {
    if (ok) { pass++; console.log(`PASS  ${label}`); return true; }
    fail++;
    fails.push(label);
    console.log(`FAIL  ${label}${detail ? `\n        ${detail}` : ''}`);
    return false;
  };

  const api = {
    section(name) { console.log(`\n-- ${name} --`); },

    ok(label, value) { return record(value === true, label, `got ${JSON.stringify(value)}`); },

    is(label, got, want) {
      return record(Object.is(got, want), label,
        `want ${JSON.stringify(want)}\n        got  ${JSON.stringify(got)}`);
    },

    eq(label, got, want) {
      let same = true;
      try { deepStrictEqual(got, want); } catch { same = false; }
      return record(same, label,
        `want ${JSON.stringify(want)}\n        got  ${JSON.stringify(got)}`);
    },

    /** Asserts the call throws, optionally that the message matches. */
    async throws(label, fn, match) {
      try {
        await fn();
        return record(false, label, 'did not throw');
      } catch (err) {
        if (!match) return record(true, label);
        const msg = String(err && err.message || err);
        const hit = match instanceof RegExp ? match.test(msg) : msg.includes(match);
        return record(hit, label, `message was ${JSON.stringify(msg)}`);
      }
    },

    done() {
      const total = pass + fail;
      console.log(`\n${pass}/${total} passed${fail ? ` -- failed: ${fails.join(', ')}` : ''}`);
      process.exit(fail === 0 ? 0 : 1);
    },
  };

  console.log(`== ${title} ==`);
  return api;
}

/**
 * Swaps in a fake global fetch for the duration of `fn`, and always restores
 * it. `handler(url, init)` returns either a Response or a plain object that
 * is wrapped into one.
 */
export async function withFetch(handler, fn) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const out = await handler(String(url), init, calls.length);
    if (out instanceof Response) return out;
    const { status = 200, body = {}, headers = {}, text } = out ?? {};
    return new Response(text ?? JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });
  };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}

/**
 * A stand-in for a D1 binding: enough of the prepare/bind/run/all/first/batch
 * surface for the Worker to run, recording every statement so a test can
 * assert on what the route actually wrote.
 */
export function fakeD1(responses = {}) {
  const log = [];
  const pick = (sql) => {
    for (const [needle, value] of Object.entries(responses)) {
      if (sql.includes(needle)) return value;
    }
    return undefined;
  };

  const statement = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => statement(sql, a),
    async run() { log.push({ sql, args, via: 'run' }); return { success: true }; },
    async all() {
      log.push({ sql, args, via: 'all' });
      return { results: pick(sql) ?? [] };
    },
    async first() {
      log.push({ sql, args, via: 'first' });
      const v = pick(sql);
      return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
    },
  });

  return {
    log,
    prepare: (sql) => statement(sql),
    async batch(stmts) {
      for (const s of stmts) log.push({ sql: s.sql, args: s.args, via: 'batch' });
      return stmts.map(() => ({ success: true }));
    },
    /** Statements that actually wrote, in order. */
    writes: () => log.filter((e) => e.via === 'run' || e.via === 'batch'),
  };
}
