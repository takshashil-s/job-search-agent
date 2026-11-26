// The help overlay once shipped unclosable: #help carries display:flex, which
// beats the UA stylesheet's [hidden]{display:none}, so it rendered on load
// and every close handler set an attribute that changed nothing.
//
// Checks the RENDERED html, not the source. The rules now come from the
// shared shell via ${BASE}, so grepping the page file for them finds nothing
// while the served page is perfectly correct — the first version of this
// test failed for exactly that reason.
import { PAGE } from '../dashboard/src/page.js';
import { CONFIG_PAGE } from '../dashboard/src/config-page.js';
import { ANALYTICS_PAGE } from '../dashboard/src/analytics-page.js';

const PAGES = [['tracker', PAGE], ['config', CONFIG_PAGE], ['analytics', ANALYTICS_PAGE]];

let pass = 0, total = 0;
const check = (label, got, exp = true) => {
  total++;
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` -> ${got}`}`);
  if (ok) pass++;
};

for (const [name, html] of PAGES) {
  console.log(`\n-- ${name} --`);
  check(`${name}: serves the [hidden] guard`,
    /\[hidden\]\{display:none!important\}/.test(html));

  // Any id given a display rule AND rendered with the hidden attribute is the
  // same trap. The guard covers it; flag the pairing so it stays deliberate.
  const displayIds = [...html.matchAll(/#([a-z-]+)\s*\{[^}]*display\s*:/gi)].map((m) => m[1]);
  const hiddenIds = [...html.matchAll(/id="([a-z-]+)"\s+hidden/gi)].map((m) => m[1]);
  const risky = displayIds.filter((id) => hiddenIds.includes(id));
  check(`${name}: ${risky.length ? risky.join(',') + ' guarded' : 'no display+hidden pairing'}`,
    /\[hidden\]\{display:none!important\}/.test(html));

  check(`${name}: is a complete document`, html.trim().endsWith('</html>'));
  check(`${name}: no unresolved template slot`, html.includes('__TABS__'), false);
}

console.log('\n-- the help overlay has a way out --');
check('closable by a button', PAGE.includes('id="help-close"'));
check('closable by Escape', /Escape[\s\S]{0,200}help/.test(PAGE));
check('starts hidden', PAGE.includes('<div id="help" hidden>'));

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
