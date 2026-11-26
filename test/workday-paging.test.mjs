// Workday reports `total` on the first page only. Re-reading it each iteration
// made `jobs.length >= (undefined ?? 0)` true from page two, capping every
// board at exactly 40 postings — a plausible number that hid 1,560 of
// Salesforce's 1,600 roles.
let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` got ${got} want ${exp}`}`);
  if (ok) pass++;
};

/** Mirrors the loop's stop logic. */
function collect(pages, { rememberTotal }) {
  const PAGE = 20;
  let got = 0, remembered = null;
  for (const data of pages) {
    if (rememberTotal) {
      if (remembered === null && typeof data.total === 'number') remembered = data.total;
    } else {
      remembered = data.total ?? 0; // the bug: re-read every page
    }
    got += data.jobPostings.length;
    if (data.jobPostings.length < PAGE) break;
    if (remembered !== null && got >= remembered) break;
  }
  return got;
}

// Five pages of 20; only the first carries `total`.
const pages = Array.from({ length: 5 }, (_, i) => ({
  total: i === 0 ? 100 : undefined,
  jobPostings: Array.from({ length: 20 }, () => ({})),
}));

check('old behaviour stops at 40', collect(pages, { rememberTotal: false }), 40);
check('remembering total reads all 100', collect(pages, { rememberTotal: true }), 100);

// A short page still ends the loop.
const shortLast = [
  { total: 100, jobPostings: Array.from({ length: 20 }, () => ({})) },
  { jobPostings: Array.from({ length: 7 }, () => ({})) },
];
check('short page ends pagination', collect(shortLast, { rememberTotal: true }), 27);

// A board that never reports a total must not loop forever on full pages.
const noTotal = Array.from({ length: 3 }, () => ({ jobPostings: Array.from({ length: 20 }, () => ({})) }))
  .concat([{ jobPostings: [] }]);
check('no total: runs to a short page', collect(noTotal, { rememberTotal: true }), 60);

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
