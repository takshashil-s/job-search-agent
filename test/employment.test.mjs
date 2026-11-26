// Current-employment and hybrid fields, plus the authorisation phrasing that
// matched nothing: "Are you authorised to work in India?" needed the word
// "legally" or the reversed "work authorisation" to hit the alias, so a
// question the profile answers definitively was being sent to the LLM.
//
// Uses a synthetic profile rather than profile.json, so editing the real
// profile cannot break these.
import { buildValues, matchAlias, resolveField } from '../src/lib/formfill.js';

const profile = {
  identity: { name: 'Test User', location: 'Bengaluru, Karnataka, India' },
  answers: {
    current_company: 'Acme Systems',
    current_title: 'Software Engineering Manager',
    how_did_you_hear: 'Job posting',
    hybrid_ok: true,
    willing_to_relocate: true,
    needs_sponsorship: true,
    authorized_countries: ['India'],
    work_authorization: 'Authorised to work in India only.',
  },
  demographics: { share: false },
};
const values = buildValues(profile);
const ask = (label) => resolveField(label, { values, bank: null, askLLM: null });

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} -> ${JSON.stringify(got)}${ok ? '' : ` want ${JSON.stringify(exp)}`}`);
  if (ok) pass++;
};

console.log('-- current employment --');
check('Current Company', (await ask('Current Company')).value, 'Acme Systems');
check('Current employer', (await ask('Current employer')).value, 'Acme Systems');
check('Employer', (await ask('Employer')).value, 'Acme Systems');
check('Company Name', (await ask('Company Name')).value, 'Acme Systems');
check('Current Title', (await ask('Current Title')).value, 'Software Engineering Manager');

console.log('\n-- a bare "company" in prose must NOT match --');
check('why this company', matchAlias('Why do you want to work at this company?'), null);
check('company culture', matchAlias('What company culture suits you?'), null);

console.log('\n-- hybrid / in-office --');
check('hybrid working', (await ask('Are you happy with hybrid working?')).value, 'Yes');
check('office 3 days', (await ask('Can you work from the office 3 days a week?')).value, 'Yes');
check('in-office requirement', (await ask('In-office days')).value, 'Yes');

console.log('\n-- work rights: India yes, everywhere else no --');
check('authorised in India', (await ask('Are you authorised to work in India?')).value, 'Yes');
check('authorized (US spelling)', (await ask('Are you authorized to work in India?')).value, 'Yes');
check('permitted to work in India', (await ask('Are you permitted to work in India?')).value, 'Yes');
check('right to work UK', (await ask('Do you have the right to work in the UK?')).value, 'No');
check('legally authorised Germany', (await ask('Are you legally authorised to work in Germany?')).value, 'No');
check('requires sponsorship', (await ask('Do you require visa sponsorship?')).value, 'Yes');
check('future sponsorship', (await ask('Will you now or in the future require sponsorship?')).value, 'Yes');

console.log('\n-- unchanged behaviour --');
check('relocate', (await ask('Are you willing to relocate?')).value, 'Yes');
check('how did you hear', (await ask('How did you hear about us?')).value, 'Job posting');
check('location', (await ask('Current City')).value, 'Bengaluru, Karnataka, India');
check('country derived from location', (await ask('Country')).value, 'India');
// The long hybrid question exceeds MAX_ALIAS_LABEL and must still reach the
// LLM: it needs reading, not a lookup.
check('long hybrid question goes to the LLM',
  matchAlias('This role is based in Amsterdam with a hybrid model of 3 days per week in-office. Are you willing and able to work from the Amsterdam office?'),
  null);

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
