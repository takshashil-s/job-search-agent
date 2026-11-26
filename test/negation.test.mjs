// Real postings the phrase-only detector got backwards. It matched the offer
// pattern inside a negated sentence and awarded a bonus to dead ends.
import { sponsorshipSignal } from '../src/lib/match.js';

const cases = [
  // verbatim from live postings, 2026-11-15
  ['Mollie', 'Please apply with your CV in English. Kindly note that visa and relocation support is not offered for this particular role.', 'denied'],
  ['Catawiki', 'We hire locally. As a result, visa sponsorship and relocation support are not available for this position.', 'denied'],
  ['Monzo', "What's in it for you: £138,000 - £175,000 + Equity. We can help you relocate to the UK. We can sponsor visas.", 'offered'],
  // synthetic edges
  ['plain denial', 'We are unable to provide visa sponsorship.', 'denied'],
  ['plain offer', 'Visa sponsorship is available for this role.', 'offered'],
  ['offer then boilerplate denial', 'We can sponsor visas. Relocation support is not offered.', 'denied'],
  ['negated offer phrase', 'Unfortunately relocation assistance is not available.', 'denied'],
  ['silent', 'Lead a team of engineers building payment rails.', 'unknown'],
  ['unrelated "no"', 'No prior fintech experience required. We can sponsor visas.', 'offered'],
  ['empty', '', 'unknown'],
];

let pass = 0;
for (const [label, text, exp] of cases) {
  const got = sponsorshipSignal(text);
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(30)} -> ${got}${ok ? '' : ` (want ${exp})`}`);
  if (ok) pass++;
}
console.log(`\n${pass}/${cases.length} passed`);
process.exit(pass === cases.length ? 0 : 1);
