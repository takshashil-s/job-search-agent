// Guards the two bugs that made the form filler fill nothing, then fill wrongly.
import { matchAlias, MAX_ALIAS_LABEL } from '../src/lib/formfill.js';
import { readLabel } from '../src/lib/label.js';

let pass=0,total=0;
const check=(l,got,exp)=>{total++;const ok=got===exp;
  console.log(`${ok?'PASS':'FAIL'}  ${l} -> ${JSON.stringify(got)}`);if(ok)pass++;};

console.log('-- readLabel must be a function, not a source string --');
check('exported as a function', typeof readLabel, 'function');

console.log('\n-- real labels from a live Adyen form (6-29 chars) still match --');
check('First Name*',  matchAlias('First Name*'), 'firstName');
check('Email*',       matchAlias('Email*'), 'email');
check('Phone*',       matchAlias('Phone*'), 'phone');
check('Location (City)', matchAlias('Location (City)'), 'location');
check('What is your gender identity?', matchAlias('What is your gender identity?'), 'gender');

console.log('\n-- long questions must NOT alias-match (they are not field names) --');
check('caregiving (90 chars) is not disability',
  matchAlias('Do you have caregiving responsibilities** such as childcare, eldercare or disability care?'), null);
check('under-represented (160) is not gender',
  matchAlias('Do you consider yourself part of an under-represented group? (This may relate to elements such as ethnicity, gender, sexual orientation, disability or background)'), null);
check('hybrid-office question is not willingToRelocate',
  matchAlias('This role is based in Amsterdam with a hybrid model of 3 days per week in-office. Are you willing and able to work from the Amsterdam office?'), null);
check('cap is 60', MAX_ALIAS_LABEL, 60);
check('exactly at the cap still matches',
  matchAlias('Phone'.padEnd(60, ' ').trim()), 'phone');

console.log(`\n${pass}/${total} passed`);
process.exit(pass===total?0:1);
