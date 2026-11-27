import { sponsorshipSignal, locate, adjustScore } from '../src/lib/match.js';

const want = {
  titles: { primary: ['Senior Engineering Manager'], fallback: ['Engineering Manager'] },
  regions: ['canada', 'australia', 'nordics', 'europe', 'uae'],
  remote_ok: true,
};
const opts = { needsSponsorship: true, homeCountries: ['India'] };

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(exp)}`}`);
  if (ok) pass++;
};

console.log('-- Dubai / UAE region --');
check('Dubai', locate('Dubai, United Arab Emirates').country, 'uae');
check('Abu Dhabi', locate('Abu Dhabi').country, 'uae');
check('UAE bare', locate('UAE').country, 'uae');
check('and Dubai is a city under it', locate('Dubai').city, 'dubai');
check('with Western Asia above it', locate('Dubai').region, 'western-asia');
check('and Asia above that', locate('Dubai').continent, 'asia');

console.log('\n-- sponsorship signals --');
check('explicit no sponsorship', sponsorshipSignal('We do not offer visa sponsorship for this role.'), 'denied');
check('must be authorized', sponsorshipSignal('Candidates must be legally authorized to work in the United States.'), 'denied');
check('right to work', sponsorshipSignal('You must have the existing right to work in the UK.'), 'denied');
check('unable to sponsor', sponsorshipSignal('We are unable to provide visa sponsorship at this time.'), 'denied');
check('cannot sponsor visas', sponsorshipSignal('We cannot sponsor visas.'), 'denied');
check('not eligible for sponsorship of this role', sponsorshipSignal('This role is not eligible for sponsorship.'), 'denied');

console.log('\n-- "sponsor" alone is not about visas --');
check('we sponsor events', sponsorshipSignal('We sponsor local hackathons and meetups.'), 'unknown');
check('conference sponsorship', sponsorshipSignal('Conference sponsorship is available for every engineer.'), 'unknown');
check('we can sponsor your learning', sponsorshipSignal('We can sponsor your certifications.'), 'unknown');
check('bare denial with no visa or job', sponsorshipSignal('We are unable to provide sponsorship at this time.'), 'unknown');
check('visa assistance', sponsorshipSignal('Visa assistance is provided for international hires.'), 'offered');
check('job sponsorship', sponsorshipSignal('Job sponsorship available for the right candidate.'), 'offered');
check('employment sponsorship', sponsorshipSignal('We offer employment sponsorship.'), 'offered');
check('H-1B', sponsorshipSignal('We sponsor H-1B transfers.'), 'offered');
check('sponsorship for this role', sponsorshipSignal('Sponsorship is available for this role.'), 'offered');
check('immigration support', sponsorshipSignal('Full immigration support for you and your family.'), 'offered');
check('card network, not a visa', sponsorshipSignal('Familiarity with BIN sponsorship models (Visa, Mastercard).'), 'unknown');
check('company sponsored outings', sponsorshipSignal('Company sponsored outings and team events.'), 'unknown');
check('now or in the future, cut off after U.S.', sponsorshipSignal('Applicants must be able to work in the U.S. without sponsorship now or in the future.'), 'denied');
check('citizen, permanent resident or valid permit', sponsorshipSignal('Must be a Canadian citizen, Permanent Resident or have a valid work permit.'), 'denied');
check('accredited employer sponsoring work visas', sponsorshipSignal('We are an accredited employer and can sponsor work visas for the right candidate.'), 'offered');
check('security clearance', sponsorshipSignal('Active security clearance required.'), 'denied');
check('sponsorship available', sponsorshipSignal('Visa sponsorship is available for the right candidate.'), 'offered');
check('relocation package', sponsorshipSignal('We offer a generous relocation package and visa support.'), 'offered');
check('skilled worker visa', sponsorshipSignal('We can issue a Skilled Worker visa.'), 'offered');
// Policy reversed deliberately: denial now wins when a posting says both.
// Real postings turned out to pair an offer phrase with an exclusion far more
// often than the reverse, and a wasted application costs more than ranking one
// contradictory posting too low. See sponsorshipSignal() and negation.test.mjs.
check('denial wins ties', sponsorshipSignal('Visa sponsorship is available. Must be legally authorized to work.'), 'denied');
check('silent posting', sponsorshipSignal('Lead a team of engineers building payments infrastructure.'), 'unknown');
check('empty description', sponsorshipSignal(''), 'unknown');

console.log('\n-- effect on ranking --');
const base = 0.60;
const job = (extra) => ({ title: 'Senior Engineering Manager', company: 'Acme', ...extra });

const denied = adjustScore(base, job({ location: 'Toronto, Canada', description: 'We do not offer visa sponsorship.' }), want, opts);
const offered = adjustScore(base, job({ location: 'Toronto, Canada', description: 'Visa sponsorship is available.' }), want, opts);
const silent = adjustScore(base, job({ location: 'Toronto, Canada', description: 'Lead a platform team.' }), want, opts);
const india = adjustScore(base, job({ location: 'Bengaluru, India', description: 'Must be legally authorized to work in India.' }), want, opts);

check('sponsoring beats silent', offered.score > silent.score, true);
check('silent beats denied', silent.score > denied.score, true);
// Comparing against raw `base` would be meaningless: a primary title (+0.25)
// in a target region (+0.18) outweighs the -0.40 on its own. What matters is
// that a dead-end posting sinks below one he can actually be hired for.
check('denial costs the full weight', Math.abs((silent.score - denied.score) - 0.40) < 1e-9, true);
const viableAverage = adjustScore(0.45, {
  title: 'Engineering Manager', company: 'Acme', location: 'Berlin, Germany',
  description: 'Lead a platform team.',
}, want, opts);
check('perfect-but-denied ranks below viable-but-average', denied.score < viableAverage.score, true);
check('signal recorded', [offered.sponsorship, denied.sponsorship, silent.sponsorship], ['offered', 'denied', 'unknown']);
check('India role exempt from sponsorship penalty', india.sponsorship, 'n/a');
check('India exemption noted', india.reasons.includes('already authorised here'), true);

console.log('\n-- government register of visa sponsors --');
{
  const reg = { ...opts, licensed: (company, country) => (company === 'Acme' && country === 'canada' ? 'canada' : null) };
  const silentLicensed = adjustScore(base, job({ location: 'Toronto, Canada', description: 'Lead a platform team.' }), want, reg);
  const offeredLicensed = adjustScore(base, job({ location: 'Toronto, Canada', description: 'Visa sponsorship is available.' }), want, reg);
  const deniedLicensed = adjustScore(base, job({ location: 'Toronto, Canada', description: 'We do not offer visa sponsorship.' }), want, reg);
  const elsewhere = adjustScore(base, job({ location: 'Berlin, Germany', description: 'Lead a platform team.' }), want, reg);
  check('a silent posting at a registered employer ranks above a silent one', silentLicensed.score > silent.score, true);
  check('but below one that offers sponsorship', silentLicensed.score < offered.score, true);
  check('the bonus is 0.08', Math.abs((silentLicensed.score - silent.score) - 0.08) < 1e-9, true);
  check('an explicit offer is not counted twice', Math.abs(offeredLicensed.score - offered.score) < 1e-9, true);
  check('an explicit refusal still costs the full weight', Math.abs(deniedLicensed.score - denied.score) < 1e-9, true);
  check('the register country is recorded', silentLicensed.licensed_sponsor, 'canada');
  check('and the reason says so', silentLicensed.reasons.some((r) => /licensed visa sponsor \(Canada register\)/.test(r)), true);
  check('a role in another country is not checked against it', elsewhere.licensed_sponsor, null);
  const noNeed = adjustScore(base, job({ location: 'Toronto, Canada', description: 'Lead a platform team.' }), want,
    { ...reg, needsSponsorship: false });
  check('without needing sponsorship: no bonus', Math.abs(noNeed.score - adjustScore(base, job({ location: 'Toronto, Canada', description: 'Lead a platform team.' }), want, { needsSponsorship: false }).score) < 1e-9, true);
  check('but the dashboard still learns the employer is registered', noNeed.licensed_sponsor, 'canada');
}

// Without the flag set, sponsorship must not affect anything.
const noFlag = adjustScore(base, job({ location: 'Toronto, Canada', description: 'We do not offer visa sponsorship.' }), want, { needsSponsorship: false });
check('flag off = no penalty', noFlag.score > denied.score, true);

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
