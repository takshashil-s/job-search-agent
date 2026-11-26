/**
 * src/sources/workday.js -- against the real adapter, not a re-implementation.
 *
 * Workday is where this project's worst silent failures have lived: a board
 * capped at exactly 40, and a partial fetch that retired 1,560 live postings.
 * test/workday-paging.test.mjs models the stop condition in isolation; this
 * drives listJobs itself, so the mapping, the degraded-row filter and the
 * partial flag are covered by the same pass.
 */
import workday from '../src/sources/workday.js';
import { suite, withFetch } from './helpers.mjs';

const t = suite('workday: pagination, degradation and partial fetches');

const posting = (n) => ({
  title: `Engineering Manager ${n}`,
  externalPath: `/job/EM-${n}`,
  locationsText: 'Dublin, Ireland',
  bulletFields: [`R-${n}`],
});
/** `count` postings, with `total` only on the first page, as Workday does. */
const page = (count, total) => ({
  body: { ...(total === undefined ? {} : { total }), jobPostings: Array.from({ length: count }, (_, i) => posting(i)) },
});
const base = { tenant: 'acme', host: 'wd5', site: 'AcmeCareers', pauseMs: 0 };

t.section('the request');
await withFetch(() => page(0, 0), async (calls) => {
  await workday.listJobs({ ...base });
  const { url, init } = calls[0];
  t.is('posts to the CXS endpoint',
    url, 'https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/AcmeCareers/jobs');
  t.is('uses POST', init.method, 'POST');
  // limit=50 and limit=100 both return HTTP 400, so 20 is forced, not chosen.
  t.is('asks for the only page size Workday allows', JSON.parse(init.body).limit, 20);
  t.is('starts at offset zero', JSON.parse(init.body).offset, 0);
});

t.section('mapping');
await withFetch(() => page(1, 1), async () => {
  const [j] = await workday.listJobs({ ...base, company: 'Acme Corp' });
  t.is('source', j.source, 'workday');
  t.is('externalId prefers the requisition id', j.externalId, 'R-0');
  t.is('company', j.company, 'Acme Corp');
  t.is('title', j.title, 'Engineering Manager 0');
  t.is('location', j.location, 'Dublin, Ireland');
  t.is('url is the public one, not the CXS one',
    j.url, 'https://acme.wd5.myworkdayjobs.com/AcmeCareers/job/EM-0');
  t.is('description is deferred', j.description, '');
  // Workday only gives relative text ("Posted 30+ Days Ago"), which is not a
  // date, so inventing one would be worse than admitting there is none.
  t.is('postedAt is null rather than guessed', j.postedAt, null);
  t.eq('detail carries what the later fetch needs',
    j.detail, { base: 'https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/AcmeCareers', externalPath: '/job/EM-0' });
});
await withFetch(() => ({ body: { total: 1, jobPostings: [{ title: 'T', externalPath: '/p' }] } }), async () => {
  const [j] = await workday.listJobs({ ...base });
  t.is('externalId falls back to the path', j.externalId, '/p');
  t.is('company falls back to the tenant', j.company, 'acme');
  t.is('a missing location is empty, not undefined', j.location, '');
});

t.section('pagination');
// Five full pages, total on the first only. Re-reading `total` each iteration
// is what capped every board at exactly 40.
await withFetch((_u, init) => {
  const { offset } = JSON.parse(init.body);
  return page(20, offset === 0 ? 100 : undefined);
}, async (calls) => {
  const jobs = await workday.listJobs({ ...base });
  t.is('reads the whole board, not the first two pages', jobs.length, 100);
  t.is('makes one call per page', calls.length, 5);
  t.ok('a complete fetch is not flagged partial', jobs.partial === undefined);
  t.eq('offsets advance by the page size',
    calls.map((c) => JSON.parse(c.init.body).offset), [0, 20, 40, 60, 80]);
});

await withFetch((_u, init) => {
  const { offset } = JSON.parse(init.body);
  return offset === 0 ? page(20, 27) : page(7);
}, async () => {
  const jobs = await workday.listJobs({ ...base });
  t.is('a short page ends pagination', jobs.length, 27);
  t.ok('reaching the total is not partial', jobs.partial === undefined);
});

// A board that never advertises a total must still terminate.
await withFetch((_u, init) => {
  const { offset } = JSON.parse(init.body);
  return offset < 40 ? page(20) : page(0);
}, async () => {
  const jobs = await workday.listJobs({ ...base });
  t.is('no total: runs until a short page', jobs.length, 40);
});

t.section('degraded postings');
// Under rapid requests Workday returns rows with only bulletFields -- no
// title, no path. Storing those half-empty is worse than dropping them.
await withFetch(() => ({
  body: {
    total: 3,
    jobPostings: [
      posting(1),
      { bulletFields: ['R-x'] },                 // no title, no path
      { title: 'No path' },                      // no path
      { externalPath: '/p', bulletFields: [] },  // no title
    ],
  },
}), async () => {
  const jobs = await workday.listJobs({ ...base });
  t.is('only the complete posting is kept', jobs.length, 1);
  t.is('and it is the right one', jobs[0].title, 'Engineering Manager 1');
  // Degraded rows still count toward the advertised total, or the loop would
  // keep paging for postings that will never arrive.
  t.ok('dropped rows still satisfy the total', jobs.partial === undefined);
});

t.section('partial fetches must be flagged');
// This is the one that matters: markClosed() treats "not seen this run" as
// "filled", so an unflagged partial retires every posting we never reached.
await withFetch((_u, init) => {
  const { offset } = JSON.parse(init.body);
  if (offset === 0) return page(20, 100);
  return { status: 429, headers: { 'retry-after': '0' } };
}, async () => {
  const jobs = await workday.listJobs({ ...base });
  t.is('keeps what it already collected', jobs.length, 20);
  t.is('flags the fetch as partial', jobs.partial, true);
});

// Hitting the page cap short of the total is the same hazard, quieter cause.
await withFetch((_u, init) => page(20, JSON.parse(init.body).offset === 0 ? 1000 : undefined),
  async (calls) => {
    const jobs = await workday.listJobs({ ...base, maxPages: 3 });
    t.is('stops at the page cap', jobs.length, 60);
    t.is('makes no more calls than the cap allows', calls.length, 3);
    t.is('the page cap is also a partial fetch', jobs.partial, true);
  });

// With nothing collected there is no partial result worth keeping, so the
// error must surface rather than look like an empty board.
await withFetch(() => ({ status: 429, headers: { 'retry-after': '0' } }), async () => {
  await t.throws('a failure on page one throws',
    () => workday.listJobs({ ...base }), 'HTTP 429');
});

t.section('fetchDescription');
await withFetch(() => ({ body: { jobPostingInfo: { jobDescription: '<p>Lead the <b>team</b></p>' } } }),
  async (calls) => {
    const body = await workday.fetchDescription({ detail: { base: 'https://b/cxs', externalPath: '/job/1' } });
    t.is('fetches the posting detail', calls[0].url, 'https://b/cxs/job/1');
    t.is('strips the HTML body', body, 'Lead the team');
  });
await withFetch(() => ({ body: {} }), async () => {
  t.is('a posting with no body yields an empty string',
    await workday.fetchDescription({ detail: { base: 'https://b', externalPath: '/x' } }), '');
});

t.done();
