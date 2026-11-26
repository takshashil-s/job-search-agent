/**
 * src/lib/robots.js -- fail-closed robots.txt support.
 *
 * The promise this module makes is in the User-Agent string we send to every
 * host: "respects robots.txt". A parser that quietly allows a disallowed path
 * breaks that promise, and nothing downstream would notice.
 *
 * Each case uses its own origin: the module memoises per origin, so reusing
 * one would silently test the cache rather than the parser.
 */
import { canFetch, USER_AGENT } from '../src/lib/robots.js';
import { suite, withFetch } from './helpers.mjs';

const t = suite('robots: fail-closed crawl permission');

let n = 0;
const origin = () => `https://careers-${++n}.example.com`;

/** Serves one robots.txt body, then answers canFetch for `path`. */
const withRobots = (body, path = '/jobs', status = 200) => {
  const o = origin();
  return withFetch(
    () => ({ status, text: body, headers: { 'content-type': 'text/plain' } }),
    () => canFetch(`${o}${path}`));
};

t.section('the user agent identifies us honestly');
t.ok('names the project', USER_AGENT.includes('job-agent'));
t.ok('states the purpose', /personal job search/i.test(USER_AGENT));
// Impersonating a browser is exactly what a host's robots.txt is trying to
// distinguish against, so the string must not look like one.
t.ok('does not impersonate a browser', !/Mozilla|Chrome|Safari/i.test(USER_AGENT));

t.section('blocklisted hosts throw rather than return disallowed');
// A caller that sees `allowed:false` might log it and move on. A blocked host
// has to be impossible to confuse with one that merely said no.
await t.throws('a blocked host throws',
  () => canFetch('https://www.linkedin.com/jobs/view/1'), /blocked|linkedin/i);

t.section('documented APIs skip robots entirely');
await withFetch(() => { throw new Error('must not fetch robots.txt for an API host'); },
  async () => {
    const r = await canFetch('https://boards-api.greenhouse.io/v1/boards/acme/jobs');
    t.is('an API host is allowed', r.allowed, true);
    t.is('and says why', r.reason, 'documented public API');
  });

t.section('fail closed');
{
  // Unreadable robots.txt must mean "do not crawl". A career page we skip
  // costs nothing; one we should not have touched does.
  const r = await withRobots('', '/jobs', 500);
  t.is('a 5xx fails closed', r.allowed, false);
  t.ok('and says why', /unreadable/.test(r.reason));
}
{
  const o = origin();
  const r = await withFetch(() => { throw new Error('network down'); },
    () => canFetch(`${o}/jobs`));
  t.is('a network error fails closed', r.allowed, false);
}
{
  // 404 is different: it means the host published no restrictions at all.
  const r = await withRobots('', '/jobs', 404);
  t.is('a 404 means no restrictions', r.allowed, true);
}

t.section('parsing');
t.is('an empty robots.txt allows everything',
  (await withRobots('')).allowed, true);
t.is('a file with no user-agent line allows everything',
  (await withRobots('Disallow: /jobs')).allowed, true);
t.is('a star group disallowing the path blocks it',
  (await withRobots('User-agent: *\nDisallow: /jobs')).allowed, false);
t.is('an unrelated disallow does not block',
  (await withRobots('User-agent: *\nDisallow: /admin')).allowed, true);
t.is('an empty Disallow means allow everything',
  (await withRobots('User-agent: *\nDisallow:')).allowed, true);
t.is('a group for another agent does not apply',
  (await withRobots('User-agent: BadBot\nDisallow: /jobs')).allowed, true);
t.is('comments are ignored',
  (await withRobots('# a comment\nUser-agent: *\nDisallow: /jobs # trailing')).allowed, false);
t.is('field names are case-insensitive',
  (await withRobots('USER-AGENT: *\nDISALLOW: /jobs')).allowed, false);
t.is('CRLF line endings parse',
  (await withRobots('User-agent: *\r\nDisallow: /jobs\r\n')).allowed, false);
t.is('blank lines do not split a group',
  (await withRobots('User-agent: *\n\nDisallow: /jobs')).allowed, false);
// Consecutive user-agent lines share one group of rules.
t.is('stacked agents share the following rules',
  (await withRobots('User-agent: BadBot\nUser-agent: *\nDisallow: /jobs')).allowed, false);

t.section('longest match wins, Allow breaks the tie (RFC 9309)');
t.is('a longer Allow beats a shorter Disallow',
  (await withRobots('User-agent: *\nDisallow: /\nAllow: /jobs', '/jobs/em')).allowed, true);
t.is('a longer Disallow beats a shorter Allow',
  (await withRobots('User-agent: *\nAllow: /\nDisallow: /jobs', '/jobs/em')).allowed, false);
t.is('at equal length Allow wins',
  (await withRobots('User-agent: *\nDisallow: /jobs\nAllow: /jobs', '/jobs')).allowed, true);
t.is('order within the file does not decide it',
  (await withRobots('User-agent: *\nAllow: /jobs\nDisallow: /jobs', '/jobs')).allowed, true);

t.section('wildcards');
t.is('a wildcard rule matches on its literal prefix',
  (await withRobots('User-agent: *\nDisallow: /jo*bs', '/jobs')).allowed, false);
t.is('and does not over-match a different prefix',
  (await withRobots('User-agent: *\nDisallow: /ad*min', '/jobs')).allowed, true);

t.section('crawl-delay');
{
  const r = await withRobots('User-agent: *\nCrawl-delay: 5\nAllow: /');
  t.is('crawl-delay is reported', r.crawlDelay, 5);
}
{
  const r = await withRobots('User-agent: *\nAllow: /');
  t.is('no crawl-delay reports zero', r.crawlDelay, 0);
}
{
  const r = await withRobots('User-agent: *\nCrawl-delay: not-a-number\nAllow: /');
  t.is('a non-numeric crawl-delay is ignored', r.crawlDelay, 0);
}

t.section('the per-origin cache');
{
  const o = origin();
  let hits = 0;
  await withFetch(() => { hits++; return { text: 'User-agent: *\nDisallow: /jobs', status: 200 }; },
    async () => {
      const a = await canFetch(`${o}/jobs`);
      const b = await canFetch(`${o}/other`);
      t.is('robots.txt is fetched once per origin', hits, 1);
      t.is('the first path is decided', a.allowed, false);
      t.is('the second path reuses the parse', b.allowed, true);
    });
}

t.done();
