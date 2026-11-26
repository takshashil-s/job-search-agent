/**
 * src/lib/ats-sniff.js -- reading a company's careers page for its real board.
 *
 * The fixtures are fragments of the actual pages that resolved each company
 * on 2026-11-23 (td.com, anz.com, payhawk.com, swedbank.com, bbva.com), so a
 * vendor changing its URLs shows up here rather than as a silent miss.
 *
 * Also src/lib/entry-key.js, which decides when two config entries are the
 * same board.
 */
import { fingerprint, sniff, careersUrls } from '../src/lib/ats-sniff.js';
import { entryKey } from '../src/lib/entry-key.js';
import { suite } from './helpers.mjs';

const t = suite('ats-sniff: the careers page names the board');
const entries = (html, url = 'https://careers.example.com/') =>
  fingerprint(html, url).candidates.map((c) => [c.ats, c.entry]);

t.section('supported platforms');
t.eq('Workday: tenant, host and site, with the locale skipped',
  entries('<a href="https://td.wd3.myworkdayjobs.com/en-US/TD_Bank_Careers">Jobs</a>'),
  [['workday', { tenant: 'td', host: 'wd3', site: 'TD_Bank_Careers' }]]);
// BBVA's page links bbva.wd3.myworkdayjobs.com/es -- a language, not a site.
t.eq('a bare locale is not taken for a Workday site',
  entries('<a href="https://bbva.wd3.myworkdayjobs.com/es">Empleo</a>'), []);
t.eq('Greenhouse on the EU board domain',
  entries('<iframe src="https://job-boards.eu.greenhouse.io/payhawkio"></iframe>'),
  [['greenhouse', { slug: 'payhawkio' }]]);
t.eq('Greenhouse embed',
  entries('<script src="https://boards.greenhouse.io/embed/job_board?for=acme"></script>'),
  [['greenhouse', { slug: 'acme' }]]);
t.eq('Lever EU carries the region',
  entries('<a href="https://jobs.eu.lever.co/seb">'), [['lever', { slug: 'seb', region: 'eu' }]]);
t.eq('Lever US does not', entries('<a href="https://jobs.lever.co/envato-2">'),
  [['lever', { slug: 'envato-2' }]]);
t.eq('Ashby keeps a dotted slug', entries('<a href="https://jobs.ashbyhq.com/checkout.com">'),
  [['ashby', { slug: 'checkout.com' }]]);
t.eq('SmartRecruiters', entries('<a href="https://careers.smartrecruiters.com/BoschGroup">'),
  [['smartrecruiters', { slug: 'BoschGroup' }]]);
// Etihad's page links the candidate portal, not a board.
t.eq('a SmartRecruiters account page is not a board',
  entries('<a href="https://jobs.smartrecruiters.com/my-applications">'), []);
t.eq('a Recruiting Marketing site IS the board it was served from',
  entries('<link href="https://rmkcdn.successfactors.com/84a1/main.css">', 'https://careers.anz.com/'),
  [['successfactors', { host: 'careers.anz.com' }]]);
t.eq('Teamtailor on the company domain is that host',
  entries('<img src="https://www.teamtailor.com/logo.svg">', 'https://jobs.swedbank.com/'),
  [['teamtailor', { host: 'jobs.swedbank.com' }]]);
t.eq('Teamtailor on its own domain is a slug',
  entries('<a href="https://schibsted.teamtailor.com/jobs">'), [['teamtailor', { slug: 'schibsted' }]]);
t.eq('the same board linked twice is one candidate',
  entries('<a href="https://jobs.lever.co/acme">a</a><a href="https://jobs.lever.co/acme">b</a>'),
  [['lever', { slug: 'acme' }]]);
t.ok('the final URL counts as evidence too',
  entries('', 'https://jobs.ashbyhq.com/ramp').some(([ats]) => ats === 'ashby'));

t.section('unsupported platforms are named, not matched');
{
  const f = fingerprint('<script src="https://cdn.phenompeople.com/x.js"></script>'
    + '<a href="https://socgen.taleo.net/careersection">', 'https://careers.example.com/');
  t.eq('no candidate', f.candidates, []);
  t.eq('but the platforms are reported', f.unsupported.sort(), ['phenom', 'taleo']);
}

t.section('sniff');
t.eq('tries the usual careers URLs, most specific first', careersUrls('td.com'), [
  'https://careers.td.com', 'https://jobs.td.com', 'https://www.td.com/careers',
  'https://www.td.com/en/careers', 'https://td.com/careers']);
{
  const tried = [];
  const r = await sniff('example.com', {
    allowed: async (u) => ({ allowed: !u.includes('jobs.') }),
    get: async (u) => {
      tried.push(u);
      if (u.startsWith('https://careers.')) throw new Error('down');
      return { html: '<a href="https://jobs.lever.co/acme">', finalUrl: 'https://www.example.com/careers/' };
    },
  });
  t.ok('skips what robots.txt disallows', !tried.some((u) => u.includes('jobs.example.com')));
  t.eq('moves past a page that fails', r.candidates.map((c) => c.entry), [{ slug: 'acme' }]);
  t.is('and says where it found it', r.page, 'https://www.example.com/careers/');
}
{
  const r = await sniff('example.org', {
    allowed: async () => ({ allowed: true }),
    get: async (u) => ({ html: '<script src="https://cdn.phenompeople.com/x.js">', finalUrl: u }),
  });
  t.eq('nothing supported means no candidates', r.candidates, []);
  t.eq('with the platform it saw', r.unsupported, ['phenom']);
}

t.section('entryKey');
t.ok('two Teamtailor hosts are different boards',
  entryKey({ host: 'jobs.swedbank.com' }) !== entryKey({ host: 'careers.tyro.com' }));
t.ok('two SuccessFactors hosts are different boards',
  entryKey({ host: 'careers.anz.com' }) !== entryKey({ host: 'careers.nordea.com' }));
t.ok('a Workday host is not mistaken for a career-site host',
  entryKey({ tenant: 'td', host: 'wd3', site: 'A' }) !== entryKey({ tenant: 'lbg', host: 'wd3', site: 'B' }));
t.is('slugs compare case-insensitively', entryKey({ slug: 'Acme' }), entryKey({ slug: 'acme' }));
t.ok('the same slug on Lever EU is a different account',
  entryKey({ slug: 'acme', region: 'eu' }) !== entryKey({ slug: 'acme' }));
t.ok('two searches differ by query',
  entryKey({ query: 'engineering manager' }) !== entryKey({ query: 'head of engineering' }));

t.done();
