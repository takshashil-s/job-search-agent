// India as a target region, and the two boundary bugs adding it exposed.
import { locate, adjustScore } from '../src/lib/match.js';

const REGIONS = ['india', 'canada', 'australia', 'nordics', 'europe', 'uae'];
let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} -> ${JSON.stringify(got)}${ok ? '' : ` want ${JSON.stringify(exp)}`}`);
  if (ok) pass++;
};
// India sits at the country level: Asia > South Asia > India > state > city.
const region = (loc) => locate(loc).country;

console.log('-- Indian locations --');
for (const [loc, exp] of [
  ['India', 'india'], ['Pune, India', 'india'], ['Pune, Maharashtra', 'india'],
  ['Bengaluru', 'india'], ['Bangalore, Karnataka', 'india'], ['Hyderabad', 'india'],
  ['Gurugram, Haryana', 'india'], ['Noida', 'india'], ['Chennai, Tamil Nadu', 'india'],
  ['India - Remote', 'india'],
]) check(loc, region(loc), exp);

console.log('\n-- "india" must not match American places --');
// The old matcher ended with startsWith(' ' + token), unbounded on the right,
// so every one of these classified as India.
// Now that the catalogue covers the United States, they must land THERE --
// a stronger claim than "not India".
for (const loc of ['Indianapolis, IN', 'Indiana, USA', 'Indianapolis']) {
  check(loc, region(loc), 'usa');
}
check('Indian Wells, CA is not India', region('Indian Wells, CA') !== 'india', true);

console.log('\n-- the same bug hit other tokens: "uk" inside "Ukraine" --');
// Ukraine is legitimately in the europe list, so prove the boundary itself
// holds by checking a token that should not leak.
check('Osaka is not Oslo', region('Osaka, Japan'), 'japan');
check('Austin is not Australia', region('Austin, TX'), 'usa');

console.log('\n-- no visa penalty at home --');
const want = { titles: { primary: ['Engineering Manager'], fallback: [], conditional: { titles: [] } }, regions: REGIONS };
const opts = { needsSponsorship: true, homeCountries: ['India'], industrySet: new Map() };
const score = (loc, desc = '') =>
  adjustScore(0.6, { title: 'Engineering Manager', company: 'X', location: loc, description: desc }, want, opts);

check('Pune is at home', score('Pune, Maharashtra').sponsorship, 'n/a');
check('Bengaluru is at home', score('Bengaluru, Karnataka').sponsorship, 'n/a');
// "Pune, Maharashtra" never contains the word India, and the old check was a
// substring of the country name — so a home-market role was charged −0.40.
check('home scores same as London', score('Pune, Maharashtra').score, score('London, UK').score);
check('Indianapolis is NOT home', score('Indianapolis, IN').sponsorship, 'unknown');

console.log('\n-- a denial abroad still penalised --');
const denied = score('London, UK', 'We are unable to provide visa sponsorship.');
check('London denial penalised', denied.sponsorship, 'denied');
// At home the description is irrelevant: the job can hire him regardless.
check('same denial at home is ignored',
  score('Pune, Maharashtra', 'We are unable to provide visa sponsorship.').sponsorship, 'n/a');

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
