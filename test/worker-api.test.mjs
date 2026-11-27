/**
 * dashboard/src/worker.js -- the Cloudflare Worker's HTTP surface.
 *
 * This is the only shared state between the nightly run, the dashboard and
 * the browser extension, and it is reachable from the open internet. The list
 * names every employer being targeted, so "no public read" is a property
 * worth a test rather than a comment.
 *
 * Driven through the real fetch handler with a fake D1 binding, so routing,
 * auth and validation are all exercised as they actually compose.
 */
import worker from '../dashboard/src/worker.js';
import { suite, fakeD1, withFetch } from './helpers.mjs';

const t = suite('worker: routes, auth and validation');

const TOKEN = 'test-token-1234';
const env = (over = {}) => ({ DASH_TOKEN: TOKEN, DB: fakeD1(over.rows || {}), ...over });

const call = (path, { method = 'GET', body, token = TOKEN, e } = {}) => {
  const headers = {};
  if (token !== null) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return worker.fetch(
    new Request(`https://dash.example.com${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    }),
    e || env());
};

/** A profile that passes validation, so each case can break one field. */
const goodProfile = () => ({
  identity: { name: 'A Candidate', email: 'a@example.com' },
  want: { titles: { primary: ['Engineering Manager'] }, regions: ['europe'] },
  resume_text: 'Ten years of experience.',
  answers: {},
});

t.section('pages are public, the API is not');
for (const [path, marker] of [['/', 'Job tracker'], ['/analytics', 'Analytics'], ['/config', 'Profile']]) {
  const res = await worker.fetch(new Request(`https://d.example.com${path}`), env());
  t.is(`${path} serves a page`, res.status, 200);
  t.ok(`${path} is HTML`, res.headers.get('content-type').includes('text/html'));
  t.ok(`${path} is the right page`, (await res.text()).includes(marker));
}
{
  const res = await worker.fetch(new Request('https://d.example.com/index.html'), env());
  t.is('/index.html is the tracker too', res.status, 200);
}
{
  const res = await worker.fetch(new Request('https://d.example.com/nope'), env());
  t.is('an unknown non-API path is 404', res.status, 404);
}

t.section('every API route needs the token');
for (const path of ['/api/roles', '/api/track', '/api/sync', '/api/config',
  '/api/profile', '/api/answers', '/api/answer', '/api/export']) {
  const res = await call(path, { token: null });
  t.is(`${path} rejects a missing token`, res.status, 401);
}
t.is('a wrong token is rejected', (await call('/api/roles', { token: 'wrong-token-12' })).status, 401);
// Length is compared before content, so a shorter guess cannot walk the
// comparison character by character.
t.is('a truncated token is rejected', (await call('/api/roles', { token: TOKEN.slice(0, 5) })).status, 401);
t.is('an empty token is rejected', (await call('/api/roles', { token: '' })).status, 401);
{
  // With no token configured, an empty bearer must not authenticate.
  const res = await call('/api/roles', { token: '', e: { DASH_TOKEN: '', DB: fakeD1() } });
  t.is('an unconfigured worker still refuses', res.status, 401);
}
t.is('a good token gets through', (await call('/api/roles')).status, 200);

t.section('GET /api/roles');
{
  const e = env({ rows: { 'FROM roles r': [{ id: 'a', company: 'Acme', state: 'applied' }] } });
  const res = await call('/api/roles', { e });
  t.eq('returns the joined rows', (await res.json()).roles, [{ id: 'a', company: 'Acme', state: 'applied' }]);
  const sql = e.DB.log[0].sql;
  t.ok('left-joins the tracking state', /LEFT JOIN track/.test(sql));
  // The whole list ships in one response because filtering in the browser is
  // instant and a round trip per filter would feel worse.
  t.ok('is bounded so one run cannot blow the response', /LIMIT 500/.test(sql));
}
{
  const res = await call('/api/roles', { e: env({ rows: {} }) });
  t.eq('an empty database returns an empty list', (await res.json()).roles, []);
}

t.section('POST /api/track');
{
  const e = env();
  const res = await call('/api/track', { method: 'POST', body: { id: 'r1', state: 'applied' }, e });
  t.is('accepts a valid state', res.status, 200);
  t.is('reports what it set', (await res.json()).state, 'applied');
  t.ok('upserts rather than failing on a repeat', /ON CONFLICT\(id\)/.test(e.DB.writes()[0].sql));
}
for (const state of ['applied', 'interviewing', 'offer', 'rejected', 'dismissed', 'expired']) {
  const res = await call('/api/track', { method: 'POST', body: { id: 'r1', state } });
  t.is(`${state} is a known state`, res.status, 200);
}
{
  // The states list here is a deliberate copy of src/lib/states.js because
  // this runs on a different runtime; test/states.test.mjs keeps them in step.
  const res = await call('/api/track', { method: 'POST', body: { id: 'r1', state: 'banana' } });
  t.is('an unknown state is refused', res.status, 400);
  t.ok('and says which one', (await res.json()).error.includes('banana'));
}
{
  const e = env();
  const res = await call('/api/track', { method: 'POST', body: { id: 'r1' }, e });
  t.is('no state clears the row', res.status, 200);
  t.is('and reports it as cleared', (await res.json()).state, null);
  t.ok('with a delete', /DELETE FROM track/.test(e.DB.writes()[0].sql));
}
t.is('an id is required', (await call('/api/track', { method: 'POST', body: { state: 'applied' } })).status, 400);

t.section('POST /api/sync');
{
  const e = env();
  const res = await call('/api/sync', {
    method: 'POST',
    body: { roles: [{ id: 'a', company: 'A', title: 'T', industry: 'fintech', posted_at: '2026-11-03T00:00:00.000Z', licensed_sponsor: 'uk' }] },
    e,
  });
  t.is('accepts a batch', res.status, 200);
  t.is('reports how many it took', (await res.json()).synced, 1);
  // Derived from the statement's own column list rather than a magic index:
  // adding `country` and `city` to the sync shifted every bind after region,
  // and a hardcoded position only says "something moved".
  {
    const writes = e.DB.writes();
    const alter = writes.findIndex((x) => /ALTER TABLE roles ADD COLUMN posted_at/.test(x.sql));
    const w = writes.find((x) => x.sql.includes('INSERT INTO roles'));
    // A dashboard created before posted_at existed has no such column, and
    // its schema.sql will not add one; the first sync must.
    t.ok('an older dashboard gets the posted_at column before the insert',
      alter >= 0 && alter < writes.indexOf(w));
    t.ok('and the licensed_sponsor column',
      writes.some((x) => /ALTER TABLE roles ADD COLUMN licensed_sponsor/.test(x.sql)));
    const cols = w.sql.slice(w.sql.indexOf('(') + 1, w.sql.indexOf(')')).split(',').map((c) => c.trim());
    t.is('the industry is stored as its key', w.args[cols.indexOf('industry')], 'fintech');
    t.is('the register country is stored', w.args[cols.indexOf('licensed_sponsor')], 'uk');
    t.is("the job board's posting date is stored", w.args[cols.indexOf('posted_at')], '2026-11-03T00:00:00.000Z');
    t.ok('and every column has a placeholder',
      cols.length === (w.sql.match(/VALUES \(([?,]+)\)/)[1].split(',').length));
  }
}
{
  // Sync runs from CI against the same table the dashboard writes to. If it
  // touched `track`, every nightly run would wipe the states set by hand.
  const e = env();
  await call('/api/sync', { method: 'POST', body: { roles: [{ id: 'a', company: 'A', title: 'T' }] }, e });
  t.ok('never writes to the track table', e.DB.log.every((s) => !/INTO track|UPDATE track/.test(s.sql)));
}
{
  const e = env();
  const res = await call('/api/sync', {
    method: 'POST',
    body: { roles: Array.from({ length: 400 }, (_, i) => ({ id: `r${i}`, company: 'A', title: 'T' })) },
    e,
  });
  t.is('a batch is capped at the D1 limit', (await res.json()).synced, 300);
  t.is('and only that many statements are sent', e.DB.writes().length, 300);
}
t.is('a non-array payload is refused',
  (await call('/api/sync', { method: 'POST', body: { roles: 'all' } })).status, 400);
t.is('a missing payload is refused',
  (await call('/api/sync', { method: 'POST', body: {} })).status, 400);

t.section('PUT /api/config: validation');
// These are the fields whose absence produces no error -- just a digest that
// silently matches nothing, or an email that cannot be sent. Catching them at
// save time beats discovering them from an empty inbox tomorrow.
const rejects = async (label, mutate, expect) => {
  const p = goodProfile();
  mutate(p);
  const res = await call('/api/config', { method: 'PUT', body: { profile: p } });
  const ok = res.status === 400 && (await res.json()).error.includes(expect);
  t.ok(label, ok);
};
t.is('a complete profile is accepted',
  (await call('/api/config', { method: 'PUT', body: { profile: goodProfile() } })).status, 200);
await rejects('no primary title is refused', (p) => { p.want.titles.primary = []; }, 'primary title');
await rejects('no titles key at all is refused', (p) => { delete p.want.titles; }, 'primary title');
// Nowhere picked means everywhere now, so an empty list is accepted and a
// key the catalogue does not know is what gets refused.
t.is('nowhere picked is accepted',
  (await call('/api/config', { method: 'PUT',
    body: { profile: { ...goodProfile(), want: { ...goodProfile().want, places: [] } } } })).status, 200);
await rejects('a place the catalogue does not know is refused',
  (p) => { p.want.places = ['atlantis']; }, 'unknown place');
// A key that moved (a folded province, an M49 rename) still resolves, so a
// profile saved before the change can be saved again unedited.
t.is('a moved place key is accepted',
  (await call('/api/config', { method: 'PUT',
    body: { profile: { ...goodProfile(), want: { ...goodProfile().want, places: ['ontario', 'nordics'] } } } })).status, 200);
await rejects('no email is refused', (p) => { delete p.identity.email; }, 'email');
await rejects('no resume is refused', (p) => { delete p.resume_text; }, 'resume');
await rejects('a whitespace-only resume is refused', (p) => { p.resume_text = '   '; }, 'resume');
// Needing sponsorship while listing no authorised country makes every role
// look unavailable -- a profile that silently matches nothing.
await rejects('sponsorship with no authorised country is refused',
  (p) => { p.answers = { needs_sponsorship: true }; }, 'authorized country');
{
  const p = goodProfile();
  p.answers = { needs_sponsorship: true, authorized_countries: ['India'] };
  t.is('sponsorship with a country is accepted',
    (await call('/api/config', { method: 'PUT', body: { profile: p } })).status, 200);
}
{
  const p = goodProfile();
  p.want.titles = ['Engineering Manager'];   // older profiles used a flat array
  t.is('a flat titles array still validates',
    (await call('/api/config', { method: 'PUT', body: { profile: p } })).status, 200);
}
{
  const p = goodProfile();
  delete p.resume_text; p.resume_file = 'resume.pdf';
  t.is('a resume file satisfies the resume rule',
    (await call('/api/config', { method: 'PUT', body: { profile: p } })).status, 200);
}
t.is('a missing profile is refused',
  (await call('/api/config', { method: 'PUT', body: {} })).status, 400);
t.is('a non-object profile is refused',
  (await call('/api/config', { method: 'PUT', body: { profile: 'yes' } })).status, 400);

t.section('PUT /api/config: what it writes');
{
  const e = env();
  await call('/api/config', { method: 'PUT', body: { profile: goodProfile() }, e });
  const written = e.DB.writes();
  t.is('writes both rows in one batch', written.length, 2);
  // The derived value map is recomputed in the same write, so the extension
  // can never prefill from answers the config page has just replaced.
  t.ok('saves the raw profile', written.some((w) => w.args[0].includes('"profile"')));
  t.ok('recomputes the derived values', written.some((w) => /profile_values/.test(w.sql)));
}
{
  const e = env();
  const p = goodProfile();
  p.resume_text = 'x'.repeat(9000);
  await call('/api/config', { method: 'PUT', body: { profile: p }, e });
  const values = e.DB.writes().find((w) => /profile_values/.test(w.sql));
  t.ok('the resume is truncated before storage',
    JSON.parse(values.args[0]).resumeText.length === 6000);
}

t.section('GET /api/config');
{
  const saved = JSON.stringify({ profile: { identity: { name: 'A' } }, updatedAt: '2026-11-20T00:00:00Z' });
  const res = await call('/api/config', { e: env({ rows: { profile_raw: [{ value: saved }] } }) });
  const d = await res.json();
  t.is('returns the stored profile', d.profile.identity.name, 'A');
  t.is('and when it was saved', d.updatedAt, '2026-11-20T00:00:00Z');
}
{
  const d = await (await call('/api/config', { e: env({ rows: {} }) })).json();
  t.is('an unset profile is null, not an error', d.profile, null);
}

t.section('/api/profile: the derived value map');
{
  const e = env();
  const res = await call('/api/profile', { method: 'PUT', body: { values: { name: 'A' } }, e });
  t.is('accepts a value map', res.status, 200);
  t.ok('stores it under profile_values', /profile_values/.test(e.DB.writes()[0].sql));
}
t.is('a missing value map is refused',
  (await call('/api/profile', { method: 'PUT', body: {} })).status, 400);
{
  const res = await call('/api/profile', { e: env({ rows: { profile_values: [{ value: '{"name":"A"}' }] } }) });
  t.eq('reads the value map back', (await res.json()).values, { name: 'A' });
}
t.is('an unset value map is null', (await (await call('/api/profile')).json()).values, null);

t.section('/api/answers');
{
  const e = env({ rows: { 'FROM answers': [{ question: 'Why us?', answer: 'Because.' }] } });
  t.eq('lists saved answers', (await (await call('/api/answers', { e })).json()).answers,
    [{ question: 'Why us?', answer: 'Because.' }]);
}
{
  const e = env();
  await call('/api/answers', { method: 'POST', body: { question: 'Q', answer: 'A' }, e });
  t.ok('an answer upserts', /ON CONFLICT\(question\)/.test(e.DB.writes()[0].sql));
  t.is('the source defaults to the extension', e.DB.writes()[0].args[2], 'extension');
}
{
  // An empty answer is the delete path, so the options page needs no second
  // endpoint and no DELETE verb.
  const e = env();
  const res = await call('/api/answers', { method: 'POST', body: { question: 'Q', answer: '' }, e });
  t.is('an empty answer deletes', (await res.json()).deleted, true);
  t.ok('with a delete statement', /DELETE FROM answers/.test(e.DB.writes()[0].sql));
}
t.is('a question is required',
  (await call('/api/answers', { method: 'POST', body: { answer: 'A' } })).status, 400);

t.section('/api/answer: the LLM proxy');
{
  // The key stays a Worker secret. Shipping it inside the extension would put
  // it in a bundle anyone can read.
  const e = { DASH_TOKEN: TOKEN, DB: fakeD1() };
  const res = await call('/api/answer', { method: 'POST', body: { question: 'Q' }, e });
  t.is('without a key the route is unavailable, not broken', res.status, 503);
}
{
  const e = { DASH_TOKEN: TOKEN, DB: fakeD1({ profile_values: [{ value: '{"resumeText":"CV"}' }] }), GEMINI_API_KEY: 'k' };
  await withFetch(() => ({
    body: { candidates: [{ content: { parts: [{ text: '{"answer":"Drafted."}' }] } }] },
  }), async (calls) => {
    const res = await call('/api/answer', { method: 'POST', body: { question: 'Why us?' }, e });
    t.is('returns the drafted answer', (await res.json()).answer, 'Drafted.');
    t.ok('the resume is given as context', calls[0].init.body.includes('CV'));
    t.is('the key travels server-side only', calls[0].init.headers['x-goog-api-key'], 'k');
    t.ok('the answer is cached for next time',
      e.DB.writes().some((w) => /INTO answers/.test(w.sql)));
  });
}
{
  const e = { DASH_TOKEN: TOKEN, DB: fakeD1(), GEMINI_API_KEY: 'k' };
  await withFetch(() => ({ status: 500 }), async () => {
    t.is('an upstream failure is a bad gateway, not a 500',
      (await call('/api/answer', { method: 'POST', body: { question: 'Q' }, e })).status, 502);
  });
}
t.is('a question is required',
  (await call('/api/answer', { method: 'POST', body: {}, e: { DASH_TOKEN: TOKEN, DB: fakeD1(), GEMINI_API_KEY: 'k' } })).status, 400);

t.section('About and updates');
{
  const page = await worker.fetch(new Request('https://x/about'), env());
  t.is('the About page is served', page.status, 200);
  t.ok('and is the About page', (await page.text()).includes('<title>About'));
  const stamped = env({ TEMPLATE_SHA: 'abc1234def', TEMPLATE_VERSION: 'v1.3.0', APP_COMMIT: 'c0ffee', DEPLOYED_AT: '2026-11-27T10:00:00Z', GITHUB_REPO: 'someone/job-search-agent' });
  const a = await (await call('/api/about', { e: stamped })).json();
  t.is('reports the template version the deploy stamped', a.templateSha, 'abc1234def');
  t.is('and its release', a.templateVersion, 'v1.3.0');
  t.is('and the copy\'s repository', a.repo, 'someone/job-search-agent');
  t.is('and which template it compares against', a.template, 'takshashil-s/job-search-agent');
  t.is('one-click is off without a GitHub token', a.oneClick, false);
  t.is('a dashboard deployed before stamping has no version', (await (await call('/api/about')).json()).templateSha, null);
  t.is('the About data needs the password', (await call('/api/about', { token: 'wrong' })).status, 401);

  const noToken = await call('/api/update', { method: 'POST', e: stamped });
  t.is('Update now without one-click set up is refused', noToken.status, 400);
  t.ok('and says how to set it up', /npm run setup/.test((await noToken.json()).error));

  const ready = env({ GITHUB_REPO: 'someone/job-search-agent', GITHUB_TOKEN: 'github_pat_x' });
  t.is('one-click is on with a token and a repo', (await (await call('/api/about', { e: ready })).json()).oneClick, true);
  await withFetch(() => new Response(null, { status: 204 }), async (calls) => {
    const res = await call('/api/update', { method: 'POST', e: ready });
    const body = await res.json();
    t.is('Update now starts the workflow', res.status, 200);
    t.is('on the copy\'s own repository', calls[0].url, 'https://api.github.com/repos/someone/job-search-agent/actions/workflows/update-now.yml/dispatches');
    t.is('with the token, server-side', calls[0].init.headers.authorization, 'Bearer github_pat_x');
    t.is('on the main branch', JSON.parse(calls[0].init.body).ref, 'main');
    t.ok('and links to the runs', body.runs.endsWith('/actions/workflows/update-now.yml'));
  });
  await withFetch(() => ({ status: 404 }), async () => {
    const res = await call('/api/update', { method: 'POST', e: ready });
    t.is('no workflow yet: a bad gateway', res.status, 502);
    t.ok('that says to run npm run update once', /npm run update/.test((await res.json()).error));
  });
  await withFetch(() => ({ status: 403 }), async () => {
    t.ok('a refused token says what it needs', /Actions: read and write/.test(
      (await (await call('/api/update', { method: 'POST', e: ready })).json()).error));
  });
  t.is('Update now needs the password', (await call('/api/update', { method: 'POST', token: 'wrong', e: ready })).status, 401);
}

t.section('GET /api/export');
{
  const e = env({ rows: { 'FROM track': [{ id: 'a', state: 'applied' }] } });
  t.eq('returns every tracking row for the pull back into SQLite',
    (await (await call('/api/export', { e })).json()).track, [{ id: 'a', state: 'applied' }]);
}

t.section('failure handling');
t.is('an unknown API route is 404', (await call('/api/nope')).status, 404);
{
  // A thrown D1 error must not leak a stack trace to an unauthenticated-ish
  // caller, but it must not pretend to have succeeded either.
  const broken = { DASH_TOKEN: TOKEN, DB: { prepare() { throw new Error('D1 exploded'); } } };
  const res = await call('/api/roles', { e: broken });
  t.is('a database error is a 500', res.status, 500);
  const msg = (await res.json()).error;
  t.ok('with a plain message', /unexpected error/.test(msg));
  t.ok('and no internal detail', !/D1 exploded/.test(msg));
}

t.done();
