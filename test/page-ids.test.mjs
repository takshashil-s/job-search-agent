// Every id a page's script reaches for must exist somewhere the page can
// produce it. This has now broken twice, both times silently:
//
//   #out        -- the sign-out button, replaced by the avatar menu. The
//                  uncaught throw killed the script before boot(), so the
//                  whole analytics page rendered blank.
//   #slot-extra -- renamed to #bar-extra when appbar() replaced nav(). The
//                  config page then shipped with no Save button at all.
//
// Neither showed up in `node --check`, in the module-level tests, or in a
// headless probe that only looked at console errors.
import { readFileSync } from 'node:fs';

const PAGES = ['page.js', 'config-page.js', 'analytics-page.js', 'about-page.js'];
let pass = 0, total = 0;
const check = (label, ok) => {
  total++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (ok) pass++;
};

for (const f of PAGES) {
  const mod = await import(`../dashboard/src/${f}`);
  const html = Object.values(mod).find((v) => typeof v === 'string' && v.includes('<!doctype'));
  const src = readFileSync(`dashboard/src/${f}`, 'utf8');

  // Ids the page can supply: written in its own markup, in the shell's bar, or
  // built at runtime by a script that emits `id="..."` into innerHTML.
  const have = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));

  // Ids the script asks for. The tracker's $ takes a selector, the other two
  // take a bare id, so accept both spellings.
  const want = new Set([
    ...[...src.matchAll(/getElementById\('([\w-]+)'\)/g)].map((m) => m[1]),
    ...[...src.matchAll(/\$\('#([\w-]+)'\)/g)].map((m) => m[1]),
    ...[...src.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]),
  ]);

  const missing = [...want].filter((id) => !have.has(id));
  console.log(`\n-- ${f} -- ${want.size} ids referenced, ${have.size} available`);
  check(`${f}: every referenced id exists${missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''}`,
    missing.length === 0);
}

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
