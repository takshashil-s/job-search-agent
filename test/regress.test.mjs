// Regressions from real postings that ranked wrongly before the fix.
import { titleTier } from '../src/lib/match.js';
const want = {
  titles: {
    primary: ['Senior Engineering Manager', 'Senior Manager Software Engineering'],
    // Director and VP used to live in a third "conditional" tier that only
    // counted at an employer in a given industry and scored -0.45 everywhere
    // else. The tier is gone: they are ordinary fallback titles now.
    fallback: ['Engineering Manager', 'Development Manager', 'Head of Engineering',
      'Director of Engineering', 'VP Engineering'],
  },
};
const cases = [
  ['Staff Software Engineer, Risk Data Engineering', 'ic'],
  ['Senior Software Engineer, Payments', 'ic'],
  ['Principal Engineer', 'ic'],
  ['Senior Business Operations Manager, Engineering', 'lead-other'],
  ['Senior Engineering Manager, Platform', 'primary'],
  ['Senior Manager, Software Engineering', 'primary'],
  ['Engineering Manager - Support Experience', 'fallback'],
  ['Head of Engineering', 'fallback'],
  ['VP of Engineering', 'fallback'],
  ['Director of Engineering, Core', 'fallback'],
  // A lead title nobody listed is still lead-other, not a fallback.
  ['Chief Technology Officer', 'lead-other'],
  ['Technical Program Manager', 'lead-other'],
];
let pass = 0;
for (const [title, exp] of cases) {
  const got = titleTier(title, want).tier;
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(got).padEnd(12)} ${title}`);
  if (ok) pass++;
}
console.log(`\n${pass}/${cases.length} passed`);
process.exit(pass === cases.length ? 0 : 1);
