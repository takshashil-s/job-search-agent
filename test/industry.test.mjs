/**
 * Industry and sub-industry detection, and the rollup to the employer.
 *
 * Replaces the old single-sector flag. The two hazards are unchanged:
 *
 *   precision -- a bare keyword scan over descriptions flagged 81 of 119
 *                companies, Hootsuite and Wolt among them, because "payments
 *                team" and "investing in our people" both matched. Only
 *                self-referential phrasing counts.
 *   recall    -- per-posting detection got Stripe right on 1 of 785 ads, so
 *                the verdict has to roll up to the company before scoring.
 *
 * Two levels add a third: a posting can now be tagged with the wrong sector
 * rather than merely missed, and the wrong SLICE of the right sector. Every
 * pattern below that carries a corpus measurement in its comment is there
 * because measurement rejected a looser one.
 */
import {
  industryOf, industryDetect, industryCompanies, industryOptions, industryLabel,
  subIndustryLabel, subIndustryParent, resolveIndustryKey, adjustScore,
  INDUSTRIES, INDUSTRY_KEYS, SUB_INDUSTRY_KEYS,
} from '../src/lib/match.js';
import { suite } from './helpers.mjs';

const t = suite('industry: detection, precision, sub-sectors and rollup');

t.section('the catalogue');
t.ok('has the sectors the picker offers', INDUSTRY_KEYS.length >= 8);
t.ok('every entry has a label',
  INDUSTRY_KEYS.every((k) => typeof INDUSTRIES[k].label === 'string' && INDUSTRIES[k].label));
t.ok('every entry has both kinds of evidence',
  INDUSTRY_KEYS.every((k) => INDUSTRIES[k].name?.length && INDUSTRIES[k].self?.length));
t.ok('every industry offers sub-sectors',
  INDUSTRY_KEYS.every((k) => Object.keys(INDUSTRIES[k].sub ?? {}).length >= 3));
t.ok('every sub-sector has a label and both kinds of evidence',
  INDUSTRY_KEYS.every((k) => Object.values(INDUSTRIES[k].sub).every((s) =>
    s.label && s.name?.length && s.self?.length)));
const allPatterns = INDUSTRY_KEYS.flatMap((k) => [
  INDUSTRIES[k].name, INDUSTRIES[k].self,
  ...Object.values(INDUSTRIES[k].sub).flatMap((s) => [s.name, s.self]),
]);
t.ok('every pattern compiles', allPatterns.every((group) => {
  try { new RegExp(group.join('|'), 'i'); return true; } catch { return false; }
}));
// A sub key is stored in one column and ticked in one checkbox list, so it has
// to identify its parent by itself.
t.is('sub-sector keys are unique across the whole catalogue',
  new Set(SUB_INDUSTRY_KEYS).size, SUB_INDUSTRY_KEYS.length);
t.ok('and none collides with an industry key',
  SUB_INDUSTRY_KEYS.every((k) => !INDUSTRIES[k]));

t.section('the picker and the labels');
t.eq('options are in catalogue order', industryOptions().map((o) => o.key), INDUSTRY_KEYS);
t.ok('every option carries its sub-sectors',
  industryOptions().every((o) => o.subs.length === Object.keys(INDUSTRIES[o.key].sub).length));
t.is('industry labels resolve', industryLabel('fintech'), 'Fintech & banking');
t.is('an unknown industry key has no label', industryLabel('nope'), null);
t.is('sub-sector labels resolve', subIndustryLabel('payments'), 'Payments');
t.is('an unknown sub key has no label', subIndustryLabel('nope'), null);
t.is('a sub key knows its parent', subIndustryParent('cybersecurity'), 'software');
t.is('an industry key is not a sub key', subIndustryParent('software'), null);
// software is the broadest self-description, so it must be tried last or a
// fintech that also calls itself a software company would be tagged software.
t.is('software is last so specific sectors win',
  INDUSTRY_KEYS[INDUSTRY_KEYS.length - 1], 'software');

t.section('resolving whatever the profile listed');
t.eq('an industry key', resolveIndustryKey('fintech'), { industry: 'fintech', sub: null });
t.eq('a sub key resolves to both levels',
  resolveIndustryKey('payments'), { industry: 'fintech', sub: 'payments' });
// A renamed catalogue entry must not silently drop a company list.
t.eq('an unknown key is passed through as an industry',
  resolveIndustryKey('retired'), { industry: 'retired', sub: null });

t.section('name evidence');
t.eq('Danske Bank', industryDetect('Danske Bank', ''), { industry: 'fintech', sub: 'banking' });
t.eq('Judo Bank', industryDetect('Judo Bank', ''), { industry: 'fintech', sub: 'banking' });
t.eq('Acme Pay', industryDetect('Acme Pay', ''), { industry: 'fintech', sub: 'payments' });
t.eq('Neo Financial', industryDetect('Neo Financial', ''), { industry: 'fintech', sub: null });
t.eq('Nord Security', industryDetect('Nord Security', ''), { industry: 'software', sub: 'cybersecurity' });
t.eq('Datadog', industryDetect('Datadog', ''), { industry: 'software', sub: 'data-ai' });
t.eq('Infosys Consulting', industryDetect('Infosys Consulting', ''), { industry: 'software', sub: 'it-services' });
t.eq('Hostinger', industryDetect('Hostinger', ''), { industry: 'software', sub: 'cloud-infra' });
t.eq('Spotify Music', industryDetect('Spotify Music', ''), { industry: 'media', sub: 'music' });
t.eq('Ocado Retail', industryDetect('Ocado Retail', ''), { industry: 'ecommerce', sub: 'online-retail' });
t.eq('Octopus Energy', industryDetect('Octopus Energy', ''), { industry: 'energy', sub: null });
t.eq('Babylon Health', industryDetect('Babylon Health', ''), { industry: 'health', sub: null });
t.is('Maersk Logistics', industryOf('Maersk Logistics', ''), 'logistics');
t.is('Coursera Learning', industryOf('Coursera Learning', ''), 'edtech');
// The precision cases that motivated the self-referential rule.
t.is('Hootsuite is nothing in particular', industryOf('Hootsuite', ''), null);
t.is('Wolt is nothing in particular', industryOf('Wolt', ''), null);
t.is('Monzo alone gives nothing away', industryOf('Monzo', ''), null);

t.section('a sub-sector is preferred over its parent');
// Within an industry the sub-sectors are tried first, so the most specific
// verdict the evidence supports is the one stored.
t.eq('a name that says the slice', industryDetect('Acme Insurance', ''),
  { industry: 'fintech', sub: 'insurance' });
t.eq('a name that only says the sector', industryDetect('Acme Financial Group', ''),
  { industry: 'fintech', sub: null });
t.eq('a description that says the slice',
  industryDetect('Acme', 'Acme is a leading saas company.'),
  { industry: 'software', sub: 'b2b-saas' });
t.eq('a description that only says the sector',
  industryDetect('Acme', 'Acme is a leading software company.'),
  { industry: 'software', sub: null });

t.section('word boundaries');
// '\bpay\b' must not fire on "Payload" or "Paypal-adjacent" prose, and
// '\bshop\b' must not fire on "Shopify" -- both were plausible over-matches.
t.is('Payload is not a payments company', industryOf('Payload Systems', ''), null);
t.is('Shopify is not matched on "shop"', industryOf('Shopify', ''), null);
t.is('Grid Dynamics is not an energy company', industryOf('Grid Dynamics', ''), null);
t.is('but a standalone word does match', industryOf('Acme Pay', ''), 'fintech');

t.section('description evidence must be self-referential');
t.is('"we are a fintech"', industryOf('Acme', 'We are a fintech building cards.'), 'fintech');
t.is('"is a licensed bank"', industryOf('Acme', 'Acme is a licensed bank in Denmark.'), 'fintech');
// "(our|the) X platform" is NOT evidence: measured against the real corpus
// it matched team names -- "the Data Platform", "The Content Platform", "The
// Developer Platform" -- and tagged N26 and Swile (both fintech) and Spotify
// and Epidemic Sound (both media) as SaaS. Four of the ten companies it added
// were wrong, so the pattern was removed. A bank labelled SaaS is worse than
// a bank left unlabelled.
t.is('a bare platform phrase is not evidence',
  industryOf('Acme', 'Our payments platform moves billions.'), null);
t.is('and not for a team name either',
  industryOf('Acme', 'Join the Data Platform team.'), null);
t.is('"we are a digital health company"',
  industryOf('Acme', 'We are a digital health company serving clinics.'), 'health');
t.is('"is a leading e-commerce platform"',
  industryOf('Acme', 'Acme is a leading e-commerce platform in the Nordics.'), 'ecommerce');
t.is('"we are a games studio"',
  industryOf('Acme', 'We are a games studio in Stockholm.'), 'gaming');
t.is('a logistics platform phrase is not evidence either',
  industryOf('Acme', 'Our logistics network covers 40 countries.'), null);
t.is('"we are a cybersecurity company"',
  industryOf('Acme', 'We are a cybersecurity company protecting endpoints.'), 'software');

// Three patterns the corpus rejected. Each one tagged real employers wrongly.
t.section('phrases the corpus proved worthless');
// Wolt (food delivery) said it on 5 ads, Stripe (fintech) on 30, Cohere (an
// AI company) on 126. It is what every company calls itself.
t.is('"is a technology company" says nothing',
  industryOf('Acme', 'Acme is a global technology company with 2,000 people.'), null);
// D2L sells learning software to schools and said this on all 32 of its ads:
// cloud is how the product is delivered, not the sector it serves.
t.is('"is a cloud company" says nothing',
  industryOf('Acme', 'Acme is a cloud company.'), null);
t.is('but selling the infrastructure itself does count',
  industryOf('Acme', 'Acme is a leading cloud infrastructure provider.'), 'software');
// Deliveroo's ads say "we are no longer only a marketplace" -- the loose
// pattern read a sentence about what the company is NOT.
t.is('a negated marketplace sentence is not evidence',
  industryOf('Acme', 'Today we are no longer only a marketplace.'), null);
t.is('but "a marketplace for X" is',
  industryOf('Acme', 'We are a marketplace for refurbished electronics.'), 'ecommerce');

// The precision failures that made a bare keyword scan useless.
t.is('incidental "payments team"',
  industryOf('Hootsuite', 'Join our payments team to help with billing.'), null);
t.is('incidental "investing in people"',
  industryOf('Wolt', 'We are investing in our people and financial wellbeing.'), null);
t.is('"financial services clients" is about customers, not the employer',
  industryOf('Acme', 'We build software for financial services clients.'), null);
t.is('"healthcare customers" is about customers too',
  industryOf('Acme', 'Our software is used by healthcare customers worldwide.'), null);

t.section('only the opening of a description counts');
// "About us" lives at the top; a match 2,000 characters in is almost always
// incidental -- a benefits paragraph or a compliance footer.
t.is('a late match is ignored',
  industryOf('Acme', 'x'.repeat(1200) + ' We are a fintech building cards.'), null);
t.is('an early match is not',
  industryOf('Acme', 'We are a fintech building cards. ' + 'x'.repeat(1200)), 'fintech');

t.section('a name beats another sector\'s boilerplate');
// Every industry's name pattern is checked before any description pattern,
// so a company that says what it is in its name cannot be mislabelled by
// another sector's self-description further down.
t.is('Danske Bank describing its saas platform is still fintech',
  industryOf('Danske Bank', 'Acme is a leading saas company.'), 'fintech');

t.section('company rollup');
{
  const rows = [
    // Stripe: no self-describing ad at all; only the explicit list saves it.
    { company: 'Stripe', description: 'Join the Terminal team.' },
    { company: 'Stripe', description: 'Lead a platform team.' },
    // Acme: boilerplate on half the board, no explicit listing needed.
    { company: 'Acme', description: 'We are a neobank for freelancers.' },
    { company: 'Acme', description: 'Acme is a licensed bank.' },
    { company: 'Acme', description: 'Join the data team.' },
    { company: 'Acme', description: 'Join the web team.' },
    // Blip: a stray phrase on a large board is not evidence, however often
    // it is not repeated. This is the Wolt case: 5 ads of 206.
    ...Array.from({ length: 30 }, () => ({ company: 'Blip', description: 'Build great software.' })),
    { company: 'Blip', description: 'Blip is a leading saas company.' },
    { company: 'Blip', description: 'Blip is a leading saas company.' },
  ];
  const set = industryCompanies(rows, { fintech: ['Stripe'] });
  t.eq('the explicit list wins for Stripe', set.get('stripe'), { industry: 'fintech', sub: null });
  t.eq('boilerplate on half the board rolls up',
    set.get('acme'), { industry: 'fintech', sub: 'banking' });
  t.is('two hits on a 32-ad board do not', set.get('blip'), undefined);
  t.ok('the result is a Map of company -> verdict', set instanceof Map);
}
{
  // A small board needs proportionally less evidence: one hit in five ads is
  // a tenth of the board and counts, where two in thirty do not.
  const rows = [
    { company: 'Tiny', description: 'We are a games studio.' },
    ...Array.from({ length: 4 }, () => ({ company: 'Tiny', description: 'Build things.' })),
  ];
  t.eq('one hit on a five-ad board counts',
    industryCompanies(rows).get('tiny'), { industry: 'gaming', sub: 'game-studio' });
}
{
  // Mixed evidence: the best-supported sector wins rather than the first seen.
  const rows = [
    { company: 'Mixed', description: 'Mixed is a leading saas company.' },
    { company: 'Mixed', description: 'We are a digital health company.' },
    { company: 'Mixed', description: 'Mixed is a leading digital health company.' },
  ];
  t.eq('the best-evidenced industry wins',
    industryCompanies(rows).get('mixed'), { industry: 'health', sub: 'digital-health' });
}
{
  // Two different slices of one sector corroborate the sector rather than
  // splitting the vote, and the better-evidenced slice is the one stored.
  const rows = [
    { company: 'Both', description: 'Both is a licensed bank.' },
    { company: 'Both', description: 'Both is a leading payments provider.' },
    { company: 'Both', description: 'Both is a leading payments provider.' },
  ];
  t.eq('sub-sectors of one industry add up',
    industryCompanies(rows).get('both'), { industry: 'fintech', sub: 'payments' });
}
{
  const rows = [{ company: 'Acme', description: 'We are a neobank.' },
    { company: 'Acme', description: 'Acme is a licensed bank.' }];
  // An explicit listing is a correction, so it has to beat detection -- and
  // listing a sub key is how you correct the slice as well as the sector.
  t.eq('an explicit listing overrides detection',
    industryCompanies(rows, { health: ['Acme'] }).get('acme'), { industry: 'health', sub: null });
  t.eq('and may name a sub-sector directly',
    industryCompanies(rows, { 'data-ai': ['Acme'] }).get('acme'),
    { industry: 'software', sub: 'data-ai' });
}
t.eq('no rows means no tags', [...industryCompanies([]).keys()], []);
t.eq('rows with no company are skipped',
  [...industryCompanies([{ company: '', description: 'We are a fintech.' }]).keys()], []);
t.eq('an unknown industry key in the list is still honoured',
  industryCompanies([], { madeup: ['Acme'] }).get('acme'), { industry: 'madeup', sub: null });

t.section('scoring: a bonus for a targeted sector, never a penalty');
{
  const job = { company: 'Acme', title: 'Engineering Manager', location: 'London', description: '' };
  const want = { titles: { primary: ['Engineering Manager'] }, regions: ['europe'] };
  const score = (industries, subs, set) => adjustScore(0.5, job,
    { ...want, industries, sub_industries: subs },
    { industrySet: new Map([['acme', set]]) });

  const none = score([], [], { industry: 'software', sub: 'cybersecurity' }).score;
  const parent = score(['software'], [], { industry: 'software', sub: 'cybersecurity' }).score;
  const sub = score(['software'], ['cybersecurity'], { industry: 'software', sub: 'cybersecurity' }).score;
  const other = score(['software'], ['cybersecurity'], { industry: 'gaming', sub: 'esports' }).score;
  const untagged = adjustScore(0.5, job, { ...want, industries: ['software'] },
    { industrySet: new Map() }).score;

  t.ok('a targeted industry scores above an untargeted one', parent > none);
  t.ok('a targeted sub-sector scores above its parent alone', sub > parent);
  // The flag this replaced scored -0.45 outside its sector and buried good
  // roles at employers the detector simply had nothing on.
  t.is('a different sector is not penalised', other, none);
  t.is('and an employer with no verdict scores exactly the same', untagged, none);
  t.ok('the bonus is small enough not to outrank a title tier',
    sub - none < 0.25);
}
{
  const job = { company: 'Acme', title: 'Engineering Manager', location: 'London', description: '' };
  const want = {
    titles: { primary: ['Engineering Manager'] }, regions: ['europe'],
    industries: ['software'], sub_industries: ['cybersecurity'],
  };
  const row = (set) => adjustScore(0.5, job, want, { industrySet: new Map([['acme', set]]) });

  const r = row({ industry: 'software', sub: 'cybersecurity' });
  t.is('the verdict is returned at both levels', r.industry, 'software');
  t.is('including the sub-sector', r.sub_industry, 'cybersecurity');
  t.ok('and a targeted match says so in the reasons',
    r.reasons.some((x) => x.startsWith('targeted:') && x.includes('Cybersecurity')));
  t.ok('an untargeted sector is named without the prefix',
    row({ industry: 'gaming', sub: null }).reasons.includes('Gaming'));
}
{
  // Callers that score one job in isolation have no company rollup, so
  // detection has to fall back to the single posting.
  const r = adjustScore(0.5,
    { company: 'Judo Bank', title: 'Engineering Manager', location: 'London', description: '' },
    { titles: { primary: ['Engineering Manager'] }, regions: ['europe'] });
  t.is('a single job still gets an industry', r.industry, 'fintech');
  t.is('and a sub-sector', r.sub_industry, 'banking');
}

t.section('the old single-sector flag is gone');
{
  // The whole concept was replaced, so a stray reference means a code path
  // that still expects a boolean column nothing writes any more.
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const walk = (dir, out = []) => {
    for (const nm of readdirSync(dir)) {
      if (nm === 'node_modules' || nm.startsWith('.')) continue;
      const q = join(dir, nm);
      if (statSync(q).isDirectory()) walk(q, out);
      else if (/\.(js|mjs|sql|json)$/.test(nm)) out.push(q.split('\\').join('/'));
    }
    return out;
  };
  // src/db.js names the column once, to DROP it from an existing database.
  const ALLOWED = new Set(['src/db.js']);
  const offenders = [];
  for (const f of [...walk('src'), ...walk('dashboard/src'), ...walk('scripts')]) {
    if (ALLOWED.has(f)) continue;
    if (/bfsi/i.test(readFileSync(f, 'utf8'))) offenders.push(f);
  }
  t.ok(`no source file references the old flag${offenders.length ? `: ${offenders.join(', ')}` : ''}`,
    offenders.length === 0);

  const db = readFileSync('src/db.js', 'utf8');
  t.ok('and src/db.js names it only to drop it',
    (db.match(/bfsi/gi) || []).length === 2 && db.includes('DROP COLUMN bfsi'));
}

t.done();
