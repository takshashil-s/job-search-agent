// Guards the exclusion matcher against three regressions:
//   1. \b written inside a template literal (becomes a backspace char, matches nothing)
//   2. unescaped regex metacharacters in user-supplied titles ("C++" would throw)
//   3. a trailing \b on a pattern ending in punctuation ("C++" would never match)
//
// Keep this in sync with wordRe() in src/rank.js.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (t) => new RegExp(
  (/^\w/.test(t) ? '\\b' : '') + escapeRe(t) + (/\w$/.test(t) ? '\\b' : ''),
  'i'
);

const cases = [
  ['Intern', 'Software Engineering Intern, Frontend', true],
  ['Manager', 'Senior Backend Engineering Manager', true],
  ['Manager', 'Engineering Management Platform', false],
  ['Sales', 'Sales Engineer', true],
  ['Sales', 'Salesforce Administrator', false],
  ['Director', 'Director of Engineering', true],
  ['C++', 'C++ Systems Engineer', true],
  ['C++', 'ABC++ Engineer', false],
  ['Node.js', 'Node.js Backend Engineer', true],
  ['Node.js', 'NodeXjs Backend Engineer', false],
  ['.NET', 'Senior .NET Developer', true],
];

let pass = 0;
for (const [pat, title, want] of cases) {
  let got;
  try {
    got = wordRe(pat).test(title);
  } catch (err) {
    console.log(`FAIL  ${pat} threw: ${err.message}`);
    continue;
  }
  const ok = got === want;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${pat.padEnd(8)} vs "${title}" -> ${got}`);
  if (ok) pass++;
}

console.log(`\n${pass}/${cases.length} passed`);
process.exit(pass === cases.length ? 0 : 1);
