import { matchAlias, buildValues, chooseOption, resolveField,
         isAlreadyAuthorisedPhrasing, normLabel } from '../src/lib/formfill.js';

// A synthetic profile, matching the convention test/employment.test.mjs
// already set. Reading the real profile.json coupled these assertions to
// private, gitignored data: editing the profile broke them, and a clean
// clone or a fork could not run them at all -- which is exactly how this
// file failed the first time CI ran on a push rather than after the nightly
// workflow had written profile.json from its secret.
const profile = {
  identity: {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '+91-5550001111',
    location: 'Bengaluru, Karnataka, India',
    linkedin: 'https://linkedin.com/in/example',
  },
  answers: {
    needs_sponsorship: true,
    authorized_countries: ['India'],
    work_authorization: 'Authorised to work in India only.',
  },
  demographics: { share: false },
};
const values = buildValues(profile);

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(exp)}`}`);
  if (ok) pass++;
};

console.log('-- label matching (real ATS wordings) --');
check('First Name *', matchAlias('First Name *'), 'firstName');
check('Last name (required)', matchAlias('Last name (required)'), 'lastName');
check('Full Name', matchAlias('Full Name'), 'name');
check('E-mail Address', matchAlias('E-mail Address'), 'email');
check('Mobile Number', matchAlias('Mobile Number'), 'phone');
check('LinkedIn Profile URL', matchAlias('LinkedIn Profile URL'), 'linkedin');
check('Resume/CV', matchAlias('Resume/CV'), 'resumeFile');
check('Notice Period', matchAlias('Notice Period'), 'noticePeriod');
check('Expected Salary', matchAlias('Expected Salary'), 'salaryExpectation');
check('How did you hear about us?', matchAlias('How did you hear about us?'), 'howDidYouHear');
check('Will you require visa sponsorship?', matchAlias('Will you require visa sponsorship?'), 'needsSponsorship');
check('Gender', matchAlias('Gender'), 'gender');
check('Veteran Status', matchAlias('Veteran Status'), 'veteranStatus');
check('unknown question', matchAlias('Why do you want to work here?'), null);

console.log('\n-- first/last split --');
check('firstName', values.firstName, 'Ada');
check('lastName', values.lastName, 'Lovelace');
check('phone has country code', values.phone.startsWith('+91'), true);

console.log('\n-- sponsorship phrasing must not invert --');
check('"require sponsorship" is not already-authorised',
  isAlreadyAuthorisedPhrasing('Will you require visa sponsorship?'), false);
check('"already have the right to work" is',
  isAlreadyAuthorisedPhrasing('Do you already have the right to work in the UK?'), true);
check('"are you legally authorised" is',
  isAlreadyAuthorisedPhrasing('Are you legally authorised to work in Canada?'), true);

const ctx = { values, bank: null, askLLM: null };
const needs = await resolveField('Will you require visa sponsorship?', ctx);
const already = await resolveField('Are you legally authorised to work in Germany?', ctx);
check('needs sponsorship -> Yes', needs.value, 'Yes');
check('already authorised -> No (inverted)', already.value, 'No');

const inIndia = await resolveField('Are you legally authorised to work in India?', ctx);
check('authorised in India -> Yes', inIndia.value, 'Yes');
const prose = await resolveField('Describe your work authorization status', ctx);
check('prose question still gets prose', prose.value.startsWith('Authorised to work in India'), true);

console.log('\n-- dropdown option matching --');
check('exact', chooseOption('Yes', ['Yes', 'No']), 'Yes');
check('contains', chooseOption('Male', ['Male', 'Female', 'Non-binary']), 'Male');
check('decline variants', chooseOption('I do not wish to answer',
  ['Male', 'Female', 'Decline To Self Identify']), 'Decline To Self Identify');
check('no close option -> null', chooseOption('Marathi', ['Yes', 'No']), null);
check('empty value -> null', chooseOption('', ['Yes', 'No']), null);

console.log('\n-- resolution tiers --');
const bankStore = new Map([['why do you want to work here', 'cached answer']]);
const bank = { get: (k) => bankStore.get(k), set: (k, v) => bankStore.set(k, v) };
let llmCalls = 0;
const askLLM = async () => { llmCalls++; return 'generated answer'; };

const r1 = await resolveField('Email Address', { values, bank, askLLM });
check('alias tier, no LLM', [r1.source, llmCalls], ['alias', 0]);

const r2 = await resolveField('Why do you want to work here?', { values, bank, askLLM });
check('bank tier, still no LLM', [r2.source, llmCalls], ['bank', 0]);

const r3 = await resolveField('Describe a conflict you resolved', { values, bank, askLLM });
check('llm tier on a novel question', [r3.source, llmCalls], ['llm', 1]);

const r4 = await resolveField('Describe a conflict you resolved', { values, bank, askLLM });
check('second ask is cached, not re-billed', [r4.source, llmCalls], ['bank', 1]);

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
