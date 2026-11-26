// `node --check` on a page module only proves the TEMPLATE parses. The inline
// <script> inside it is just text to the parser, so a broken concatenation
// there ships a blank page with a green test run -- which is exactly what
// happened: a replacement left `...+ico('doc','ic14')+'` with a dangling quote,
// and every module-level check still passed. This parses the script the
// browser would actually run.
import { readFileSync } from 'node:fs';

const PAGES = ['page.js', 'config-page.js', 'analytics-page.js'];
let pass = 0, total = 0;
const check = (label, ok, detail = '') => {
  total++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ' -> ' + detail}`);
  if (ok) pass++;
};

for (const f of PAGES) {
  const mod = await import(`../dashboard/src/${f}`);
  const html = Object.values(mod).find((v) => typeof v === 'string' && v.includes('<!doctype'));
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);

  console.log(`\n-- ${f} --`);
  check(`${f}: has an inline script`, scripts.length > 0, String(scripts.length));

  scripts.forEach((body, i) => {
    let err = '';
    try {
      // The module scope the browser gives it; a syntax error throws here.
      new Function(body);
    } catch (e) {
      err = e.message;
    }
    check(`${f}: inline script ${i + 1} parses`, err === '', err);
  });

  // The icon helper must be in scope wherever a page calls it at runtime.
  const usesIco = /[^.\w]ico\(/.test(scripts.join('\n'));
  if (usesIco) {
    check(`${f}: ships the icon paths its script calls`,
      scripts.some((b) => b.includes('const ICON_PATHS=')));
  }
}

// The tracker's filter dropdowns count one set of roles and filter another.
//
// They used to count across EVERY tab while the list only ever shows the
// current one, so the Inbox offered "Strong (4)" and then rendered nothing:
// all four strong roles had already been applied to. The fix is that option
// counts come from the current tab (`rows`, from `inTab()`), while the option
// LIST still comes from the whole board so a value stays discoverable.
//
// The guard is that `fillSelects` never reaches for the whole-board counter.
{
  const src = readFileSync('dashboard/src/page.js', 'utf8');
  const start = src.indexOf('function fillSelects()');
  const body = src.slice(start, src.indexOf('\nfunction ', start + 10));
  check('fillSelects exists', start > -1);
  check('it counts within the current tab', body.includes('const rows=inTab()'));
  check('through one helper', body.includes('const count=(v)=>rows.filter('));
  // Faceted: a count excludes its own dimension, so the number an option
  // shows is what picking it yields -- not what every other filter already
  // ruled out.
  check('and excludes its own dimension', body.includes('passes(r,dim)'));
  // `n()` is the whole-board counter the overview tiles and the donut use.
  // Inside fillSelects it is the bug.
  const strays = [...body.matchAll(/[^\w]n\(/g)].length;
  check('and never with the whole-board counter', strays === 0, `${strays} call(s) to n(`);
  // The tab strip is the other half: with a filter on, its counts have to
  // say where the matches are, or the dead end has no explanation.
  const tabs = src.slice(src.indexOf('function paintTabs()'));
  check('tab counts respect the active filters',
    tabs.slice(0, 600).includes('fn(r)&&passes(r)'));
}

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
