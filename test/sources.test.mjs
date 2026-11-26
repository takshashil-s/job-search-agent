/**
 * src/sources/*.js -- the ATS adapters and the one aggregator.
 *
 * Each one maps a vendor payload onto the single role shape the rest of the
 * pipeline assumes. A field that quietly maps to undefined does not fail: it
 * produces a role with no description, which then ranks near zero and looks
 * like a bad match rather than a bug. These tests pin the mapping for each
 * vendor against a payload in its real documented shape.
 */
import { sources } from '../src/sources/index.js';
import { suite, withFetch } from './helpers.mjs';

const t = suite('sources: the ATS adapters');

const REQUIRED = ['source', 'externalId', 'company', 'title', 'location', 'url', 'description'];
const shapeOk = (j) => REQUIRED.every((k) => j[k] !== undefined && j[k] !== null);

t.section('the registry');
t.eq('every adapter is registered', Object.keys(sources).sort(),
  ['ashby', 'greenhouse', 'lever', 'pinpoint', 'smartrecruiters', 'successfactors', 'teamtailor',
    'workable', 'workable-board', 'workday']);
t.eq('exactly the aggregators declare it',
  Object.entries(sources).filter(([, a]) => a.aggregator).map(([k]) => k), ['workable-board']);
t.ok('each adapter names itself consistently',
  Object.entries(sources).every(([key, a]) => a.name === key));
t.ok('each adapter can list jobs',
  Object.values(sources).every((a) => typeof a.listJobs === 'function'));
// Only the ones that cannot supply a body in the list call defer it.
t.eq('exactly the deferred adapters declare it',
  Object.entries(sources).filter(([, a]) => a.deferDescription).map(([k]) => k).sort(),
  ['smartrecruiters', 'successfactors', 'workday']);

t.section('greenhouse');
await withFetch(() => ({
  body: {
    jobs: [{
      id: 4071, title: 'Engineering Manager',
      location: { name: 'London, UK' },
      absolute_url: 'https://boards.greenhouse.io/acme/jobs/4071',
      // Greenhouse entity-encodes the body, which is why it goes through
      // stripHtml rather than straight into the row.
      content: '&lt;p&gt;Lead a team &amp;amp; ship.&lt;/p&gt;',
      first_published: '2026-11-01T00:00:00Z',
      departments: [{ name: 'Engineering' }],
    }],
  },
}), async (calls) => {
  const [j] = await sources.greenhouse.listJobs({ slug: 'acme', company: 'Acme' });
  t.ok('asks the public boards API', calls[0].url.includes('boards-api.greenhouse.io'));
  t.ok('requests the job bodies', calls[0].url.includes('content=true'));
  t.is('source', j.source, 'greenhouse');
  t.is('externalId is a string', j.externalId, '4071');
  t.is('company prefers the caller name', j.company, 'Acme');
  t.is('title', j.title, 'Engineering Manager');
  t.is('location is flattened', j.location, 'London, UK');
  t.is('url', j.url, 'https://boards.greenhouse.io/acme/jobs/4071');
  t.is('body is decoded and stripped', j.description, 'Lead a team & ship.');
  t.is('postedAt', j.postedAt, '2026-11-01T00:00:00Z');
  t.is('department', j.department, 'Engineering');
  t.ok('shape is complete', shapeOk(j));
});
await withFetch(() => ({ body: {} }), async () => {
  t.eq('a board with no jobs key yields nothing',
    await sources.greenhouse.listJobs({ slug: 'empty' }), []);
});

t.section('lever');
await withFetch(() => ({
  body: [{
    id: 'abc-123', text: 'Senior Engineering Manager',
    categories: { location: 'Berlin', team: 'Platform' },
    hostedUrl: 'https://jobs.lever.co/acme/abc-123',
    descriptionPlain: 'Intro paragraph.',
    lists: [{ text: 'Requirements', content: '<li>Go</li><li>K8s</li>' }],
    additionalPlain: 'Benefits.',
    createdAt: 1762000000000,
  }],
}), async (calls) => {
  const [j] = await sources.lever.listJobs({ slug: 'acme' });
  t.ok('asks the Lever postings API', calls[0].url.includes('api.lever.co/v0/postings/acme'));
  t.is('externalId', j.externalId, 'abc-123');
  t.is('company falls back to the slug', j.company, 'acme');
  t.is('title comes from text', j.title, 'Senior Engineering Manager');
  t.is('location', j.location, 'Berlin');
  t.is('department comes from the team', j.department, 'Platform');
  // The bullet lists carry the actual requirements, so dropping them would
  // strip the most load-bearing part of the posting.
  t.ok('intro is kept', j.description.includes('Intro paragraph.'));
  t.ok('list heading is kept', j.description.includes('Requirements'));
  t.ok('list bullets are kept', j.description.includes('Go') && j.description.includes('K8s'));
  t.ok('trailing section is kept', j.description.includes('Benefits.'));
  t.is('epoch createdAt becomes ISO', j.postedAt, new Date(1762000000000).toISOString());
  t.ok('shape is complete', shapeOk(j));
});
await withFetch(() => ({ body: { error: 'nope' } }), async () => {
  // Lever answers with an array; anything else must not throw.
  t.eq('a non-array payload yields nothing',
    await sources.lever.listJobs({ slug: 'x' }), []);
});

t.section('ashby');
await withFetch(() => ({
  body: {
    jobs: [
      {
        id: 'j1', title: 'Engineering Manager', location: 'Remote - EU',
        jobUrl: 'https://jobs.ashbyhq.com/acme/j1',
        descriptionPlain: 'Plain body.', publishedAt: '2026-10-02T00:00:00Z',
        department: 'Engineering', isListed: true,
      },
      // Unlisted postings are drafts or already-closed roles.
      { id: 'j2', title: 'Hidden', isListed: false },
      { id: 'j3', title: 'Remote one', isRemote: true, applyUrl: 'https://a/j3', isListed: true },
    ],
  },
}), async () => {
  const jobs = await sources.ashby.listJobs({ slug: 'acme' });
  t.is('unlisted postings are dropped', jobs.length, 2);
  t.is('externalId', jobs[0].externalId, 'j1');
  t.is('prefers the plain body', jobs[0].description, 'Plain body.');
  t.is('location', jobs[0].location, 'Remote - EU');
  t.is('missing location falls back to Remote', jobs[1].location, 'Remote');
  t.is('url falls back to applyUrl', jobs[1].url, 'https://a/j3');
  t.ok('shape is complete', shapeOk(jobs[0]));
});
await withFetch(() => ({
  body: { jobs: [{ id: 'h1', title: 'T', descriptionHtml: '<p>From <b>HTML</b></p>' }] },
}), async () => {
  const [j] = await sources.ashby.listJobs({ slug: 'acme' });
  t.is('falls back to stripping the HTML body', j.description, 'From HTML');
});

t.section('workable');
// The live widget shape, captured from real tenants on 2026-11-23: city,
// state and country sit at the TOP level, plus a `locations` array. The
// first fixture here was written from a guess (`location.city`), which is
// how an adapter that mapped every location to "" passed its tests.
await withFetch(() => ({
  body: {
    name: 'Acme BV',
    description: '<p>About Acme</p>',
    jobs: [{
      title: 'Engineering Manager', shortcode: 'AB12CD', code: null,
      employment_type: 'Full-time', telecommuting: false, department: 'Eng',
      url: 'https://apply.workable.com/j/AB12CD',
      shortlink: 'https://apply.workable.com/j/AB12CD',
      application_url: 'https://apply.workable.com/j/AB12CD/apply',
      published_on: '2026-09-01', created_at: '2026-08-20',
      country: 'Netherlands', city: 'Amsterdam', state: 'North Holland',
      locations: [{ country: 'Netherlands', countryCode: 'NL', city: 'Amsterdam',
        region: 'North Holland', hidden: false }],
      description: '<p>Body</p>',
    }],
  },
}), async () => {
  const [j] = await sources.workable.listJobs({ slug: 'acme' });
  t.is('externalId uses the shortcode', j.externalId, 'AB12CD');
  t.is('company falls back to the account name', j.company, 'Acme BV');
  t.is('location comes from the real fields', j.location, 'Amsterdam, North Holland, Netherlands');
  t.is('body is stripped', j.description, 'Body');
  t.is('department is kept', j.department, 'Eng');
  t.ok('shape is complete', shapeOk(j));
});
await withFetch(() => ({
  body: { name: 'Acme', jobs: [{
    shortcode: 'Z9', title: 'EM', url: 'https://apply.workable.com/j/Z9', telecommuting: true,
    city: 'Berlin', state: 'Berlin', country: 'Germany', department: '',
    locations: [
      { city: 'Berlin', region: 'Berlin', country: 'Germany', hidden: false },
      { city: 'Lisbon', region: 'Lisbon', country: 'Portugal', hidden: false },
      { city: 'Secret', region: '', country: 'Nowhere', hidden: true },
    ],
  }] },
}), async () => {
  const [j] = await sources.workable.listJobs({ slug: 'acme' });
  t.is('every visible place is listed, and remote is said',
    j.location, 'Berlin, Berlin, Germany; Lisbon, Lisbon, Portugal; Remote');
  t.is('an empty department is null', j.department, null);
  t.is('a missing body is empty, not undefined', j.description, '');
});
await withFetch(() => ({
  body: { jobs: [{ shortcode: 'Y1', title: 'EM', url: 'u', city: 'Pune', state: 'Maharashtra', country: 'India' }] },
}), async () => {
  const [j] = await sources.workable.listJobs({ slug: 'acme', company: 'Acme' });
  t.is('with no locations array the top-level fields are used', j.location, 'Pune, Maharashtra, India');
  t.is('a configured company name wins', j.company, 'Acme');
});

t.section('workable-board');
{
  // The global board's shape, captured 2026-11-23: company per job, three
  // body sections, `locations` as plain strings with TELECOMMUTE for remote.
  const job = (id, over = {}) => ({
    id, title: 'Engineering Manager', state: 'published',
    description: '<p>Intro</p>', requirementsSection: '<ul><li>Lead</li></ul>',
    benefitsSection: '<p>Perks</p>', url: `https://jobs.workable.com/view/${id}`,
    locations: ['TELECOMMUTE', 'Berlin, Berlin, Germany'],
    location: { city: 'Berlin', subregion: 'Berlin', countryName: 'Germany' },
    created: '2026-10-30T09:30:10.582Z', company: { title: 'The Vault' }, workplace: 'remote',
    ...over,
  });
  const pages = [
    { totalSize: 3, jobs: [job('a'), job('b')], nextPageToken: 'T1' },
    { totalSize: 3, jobs: [job('b'), job('c', { state: 'closed' }), job('d', { locations: [] })] },
  ];
  await withFetch((url, init, n) => ({ body: pages[n - 1] }), async (calls) => {
    const jobs = await sources['workable-board'].listJobs({ query: 'engineering manager', pause: 0 });
    t.is('follows nextPageToken until it runs out', calls.length, 2);
    t.ok('sends the query', calls[0].url.includes('query=engineering+manager'));
    t.ok('and the token on the next page', calls[1].url.includes('pageToken=T1'));
    t.eq('drops repeats and unpublished postings', jobs.map((j) => j.externalId), ['a', 'b', 'd']);
    const [a] = jobs;
    t.is('company comes from each job', a.company, 'The Vault');
    t.is('TELECOMMUTE becomes Remote after the place', a.location, 'Berlin, Berlin, Germany; Remote');
    t.is('with no locations, the location object is used',
      jobs[2].location, 'Berlin, Berlin, Germany; Remote');
    t.ok('all three body sections are kept',
      ['Intro', 'Lead', 'Perks'].every((w) => a.description.includes(w)));
    t.is('source names the board', a.source, 'workable-board');
    t.ok('shape is complete', jobs.every(shapeOk));
  });
  let n = 0;
  await withFetch(() => { n++; return { body: { jobs: [job(`p${n}`)], nextPageToken: 'more' } }; }, async (calls) => {
    await sources['workable-board'].listJobs({ query: 'x', maxPages: 3, pause: 0 });
    t.is('stops at maxPages however many pages remain', calls.length, 3);
  });
}

t.section('smartrecruiters');
await withFetch((url) => {
  if (url.includes('offset=0')) {
    return { body: { totalFound: 3, content: [
      { id: 'p1', name: 'EM One', location: { city: 'Dublin', country: 'Ireland' },
        releasedDate: '2026-10-10', department: { label: 'Eng' } },
      { id: 'p2', name: 'EM Two', location: { city: 'Cork', country: 'Ireland' } },
    ] } };
  }
  return { body: { totalFound: 3, content: [] } };
}, async () => {
  const jobs = await sources.smartrecruiters.listJobs({ slug: 'acme', company: 'Acme' });
  t.is('maps every posting', jobs.length, 2);
  t.is('url is built from the slug and id', jobs[0].url, 'https://jobs.smartrecruiters.com/acme/p1');
  t.is('location is joined', jobs[0].location, 'Dublin, Ireland');
  // The list call carries no body, so the description is deliberately blank
  // until the role survives ranking and fetchDescription runs.
  t.is('description is deferred, not undefined', jobs[0].description, '');
  t.eq('detail carries what the later fetch needs', jobs[0].detail, { slug: 'acme', id: 'p1' });
  t.ok('shape is complete', shapeOk(jobs[0]));
});
await withFetch(() => ({
  body: { jobAd: { sections: {
    companyDescription: { text: '<p>About us</p>' },
    jobDescription: { text: '<p>The role</p>' },
    qualifications: { text: '<p>You have</p>' },
    additionalInformation: { text: '' },
  } } },
}), async (calls) => {
  const body = await sources.smartrecruiters.fetchDescription({ detail: { slug: 'acme', id: 'p1' } });
  t.ok('fetches the single posting', calls[0].url.endsWith('/postings/p1'));
  t.is('joins the sections in order', body, 'About us\n\nThe role\n\nYou have');
});
await withFetch(() => ({ body: {} }), async () => {
  t.is('a posting with no sections yields an empty body',
    await sources.smartrecruiters.fetchDescription({ detail: { slug: 'a', id: 'b' } }), '');
});

t.section('lever: EU instance and HTML-only bodies');
await withFetch(() => ({
  body: [{
    id: 'e1', text: '.NET Developer', categories: { location: 'Vilnius' },
    hostedUrl: 'https://jobs.eu.lever.co/seb/e1',
    // SEB's real shape: descriptionPlain empty, the body only as HTML.
    descriptionPlain: '', description: '<div>Build secure solutions.</div>', lists: [],
  }],
}), async (calls) => {
  const [j] = await sources.lever.listJobs({ slug: 'seb', region: 'eu', company: 'SEB' });
  t.ok('region eu asks the EU instance', calls[0].url.startsWith('https://api.eu.lever.co/v0/postings/seb'));
  t.is('an HTML-only body is still kept', j.description, 'Build secure solutions.');
});

// Sources that are not documented APIs check robots.txt first, through the
// same fake fetch -- so each case answers robots.txt as well as the page.
const robotsOr = (page, robots = 'User-agent: *\nDisallow: /services/\n') => (url) =>
  (url.endsWith('/robots.txt') ? { text: robots, headers: { 'content-type': 'text/plain' } } : page(url));

t.section('successfactors');
{
  const { parseSearch, parseJobPage, innerOf } = await import('../src/sources/successfactors.js');
  // Row markup as captured from careers.anz.com on 2026-11-23.
  const row = (id, title, loc) => `<tr class="data-row">
    <td class="colTitle"><span class="jobTitle hidden-phone">
      <a href="/job/Melbourne-${title.replace(/ /g, '-')}/${id}/" class="jobTitle-link">${title}</a></span>
      <div class="jobdetail-phone visible-phone"><span class="jobTitle visible-phone">
      <a class="jobTitle-link" href="/job/x/${id}/">${title}</a></span>
      <span class="jobLocation visible-phone"><span class="jobLocation"> ${loc} </span></span>
      <span class="jobDate visible-phone">4 Nov 2026 </span></div></td>
    <td class="colLocation hidden-phone"><span class="jobLocation"> ${loc} </span></td>
    <td class="colDate hidden-phone"><span class="jobDate">4 Nov 2026 </span></td></tr>`;
  const page = (rows) => `<html><table>${rows.join('')}</table></html>`;
  const rows = parseSearch(page([row('111', 'Engineering Manager', 'Melbourne, AU'),
    row('222', 'Head of Engineering &amp; Platforms', 'Sydney, AU')]), 'careers.example.com');
  t.eq('rows are read off the search page', rows.map((r) => [r.id, r.title, r.location]),
    [['111', 'Engineering Manager', 'Melbourne, AU'], ['222', 'Head of Engineering & Platforms', 'Sydney, AU']]);
  t.is('the link is made absolute', rows[0].url, 'https://careers.example.com/job/Melbourne-Engineering-Manager/111/');
  t.is('the date is kept', rows[0].date, '4 Nov 2026');

  const job = `<div><span class="jobdescription"><div><span>About Us</span></div>
    <p>Lead <span>two</span> teams.</p></span></div><span class="other">footer</span>`;
  t.is('the body is the whole jobdescription span, nested spans and all',
    parseJobPage(job).replace(/\s+/g, ' ').trim(), 'About Us Lead two teams.');
  t.is('innerOf stops at the matching close', innerOf('<b>a<b>b</b>c</b>d', 0, 'b'), 'a<b>b</b>c');
  t.is('a page with no body yields empty', parseJobPage('<html></html>'), '');

  // Paging: 2 rows, then 1 new + 1 repeat, then nothing.
  const pages = [page([row('1', 'EM', 'X'), row('2', 'EM', 'Y')]),
    page([row('2', 'EM', 'Y'), row('3', 'EM', 'Z')]), page([])];
  await withFetch(robotsOr((url) => ({ text: pages[Number(new URL(url).searchParams.get('startrow')) === 0 ? 0
    : Number(new URL(url).searchParams.get('startrow')) === 2 ? 1 : 2], headers: { 'content-type': 'text/html' } })),
  async (calls) => {
    const jobs = await sources.successfactors.listJobs({ host: 'sf1.example.com', company: 'Acme', query: 'manager' });
    t.eq('pages through startrow, dropping repeats', jobs.map((j) => j.externalId), ['1', '2', '3']);
    t.ok('reads robots.txt before the first page', calls[0].url.endsWith('/robots.txt'));
    t.ok('searches the configured query', calls[1].url.includes('/search/?q=manager'));
    t.ok('the body is deferred', jobs.every((j) => j.description === '' && j.detail?.url));
    t.ok('ran to the end, so it is neither capped nor partial', !jobs.capped && !jobs.partial);
    t.ok('shape is complete', jobs.every(shapeOk));
  });
  await withFetch(robotsOr(() => ({ text: page([row(String(Math.random()).slice(2), 'EM', 'X')]),
    headers: { 'content-type': 'text/html' } })), async () => {
    const jobs = await sources.successfactors.listJobs({ host: 'sf2.example.com', maxPages: 2 });
    t.ok('stopping at maxPages with rows still coming is capped', jobs.capped === true);
  });
  await withFetch(robotsOr(() => ({ text: '' }), 'User-agent: *\nDisallow: /search/\n'), async () => {
    await t.throws('a site whose robots.txt disallows search is refused',
      () => sources.successfactors.listJobs({ host: 'sf3.example.com' }), 'disallowed by robots.txt');
  });
  await withFetch(robotsOr(() => ({ text: job, headers: { 'content-type': 'text/html' } })), async () => {
    t.ok('fetchDescription reads the job page',
      (await sources.successfactors.fetchDescription({ detail: { url: 'https://sf4.example.com/job/x/1/' } }))
        .includes('Lead'));
  });
}

t.section('teamtailor');
{
  const { dropCompanySuffix } = await import('../src/sources/teamtailor.js');
  // An item as captured from propertyfinder.teamtailor.com on 2026-11-23.
  const feed = `<?xml version="1.0"?><rss xmlns:tt="https://teamtailor.com/locations"><channel>
    <title>Swedbank</title>
    <item><title>Engineering Manager | Swedbank</title>
      <description>&lt;p&gt;Lead &amp;amp; grow.&lt;/p&gt;</description>
      <pubDate>Fri, 20 Nov 2026 14:10:47 +0400</pubDate>
      <link>https://jobs.swedbank.com/jobs/1-em</link><remoteStatus>fully</remoteStatus>
      <guid>g-1</guid><company_name>Swedbank</company_name>
      <tt:locations><tt:location><tt:name>HQ</tt:name><tt:city>Sundbyberg</tt:city>
        <tt:country>Sweden</tt:country></tt:location></tt:locations>
      <tt:department>Group IT</tt:department></item>
  </channel></rss>`;
  await withFetch(robotsOr(() => ({ text: feed, headers: { 'content-type': 'application/rss+xml' } }),
    'User-agent: *\nDisallow: /app/\n'), async (calls) => {
    const [j] = await sources.teamtailor.listJobs({ host: 'tt1.example.com' });
    t.ok('reads the feed on the company host', calls.some((c) => c.url === 'https://tt1.example.com/jobs.rss'));
    t.is('the company suffix is dropped from the title', j.title, 'Engineering Manager');
    t.is('company comes from the feed', j.company, 'Swedbank');
    t.is('city and country, then Remote', j.location, 'Sundbyberg, Sweden; Remote');
    t.is('the encoded body is decoded', j.description, 'Lead & grow.');
    t.is('the guid is the id', j.externalId, 'g-1');
    t.is('department is kept', j.department, 'Group IT');
    t.ok('shape is complete', shapeOk(j));
  });
  t.is('a title that IS the company name is left alone', dropCompanySuffix('Swedbank', 'Swedbank'), 'Swedbank');
}

t.section('pinpoint');
await withFetch(robotsOr(() => ({ body: { data: [{
  id: '196855', title: 'Engineering Manager', url: 'https://p1.pinpointhq.com/en/postings/x',
  description: '<p>About Tabby</p>', key_responsibilities: '<ul><li>Lead</li></ul>',
  skills_knowledge_expertise: '<p>Go</p>', benefits: '<p>Perks</p>', workplace_type: 'remote',
  location: { city: 'Dubai', name: 'UAE' }, job: { department: { name: 'Engineering' } },
}] } }), 'User-agent: *\nDisallow: /admin\n'), async () => {
  const [j] = await sources.pinpoint.listJobs({ slug: 'p1', company: 'Tabby' });
  t.is('location is city, country and Remote', j.location, 'Dubai, UAE; Remote');
  t.ok('every body section is kept', ['About Tabby', 'Lead', 'Go', 'Perks'].every((w) => j.description.includes(w)));
  t.is('department is kept', j.department, 'Engineering');
  t.ok('shape is complete', shapeOk(j));
});
await withFetch(robotsOr(() => ({ body: {} }), 'User-agent: *\nDisallow: /\n'), async () => {
  // Vena's real robots.txt: Disallow: /. The adapter must refuse, not fetch.
  await t.throws('a site that disallows everything is refused',
    () => sources.pinpoint.listJobs({ slug: 'p2' }), 'disallowed by robots.txt');
});

t.done();
