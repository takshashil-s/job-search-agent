// A shorter pattern in one tier matches inside a longer pattern in another:
// "Engineering Manager" (primary) is a substring of "Senior Engineering
// Manager" (fallback). First-match-wins scored every Senior EM as primary.
// The most specific match must win regardless of tier order.
import { titleTier } from '../src/lib/match.js';

const want = {
  titles: {
    primary: ['Engineering Manager', 'Software Engineering Manager', 'Manager Engineering'],
    fallback: ['Senior Engineering Manager', 'Senior Manager Engineering', 'Head of Engineering'],
  },
};

const cases = [
  ['Engineering Manager', 'primary'],
  ['Engineering Manager - Payments', 'primary'],
  ['Software Engineering Manager', 'primary'],
  ['Senior Engineering Manager', 'fallback'],
  ['Senior Engineering Manager, Platform', 'fallback'],
  ['Senior Manager, Engineering', 'fallback'],
  ['Head of Engineering', 'fallback'],
  ['Staff Software Engineer', 'ic'],
  ['Technical Program Manager', 'lead-other'],
];

let pass = 0;
for (const [title, exp] of cases) {
  const got = titleTier(title, want).tier;
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(got).padEnd(11)} ${title}${ok ? '' : `  (want ${exp})`}`);
  if (ok) pass++;
}
console.log(`\n${pass}/${cases.length} passed`);
process.exit(pass === cases.length ? 0 : 1);
