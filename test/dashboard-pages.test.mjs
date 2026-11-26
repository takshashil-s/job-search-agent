// Every page must come off the shared shell, and no page may re-declare what
// the shell owns — three copies of a palette is how they drifted before.
import { readFileSync } from 'node:fs';
import { TOKENS, BASE, appbar, AVATAR_JS } from '../dashboard/src/shell.js';

const PAGES = ['page.js', 'config-page.js', 'analytics-page.js'];
let pass = 0, total = 0;
const check = (label, got, exp = true) => {
  total++;
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` -> ${got}`}`);
  if (ok) pass++;
};

console.log('-- the shell owns the design tokens --');
check('tokens define the chart slots', /--s1:#2a78d6/.test(TOKENS));
check('dark is declared under both scopes',
  (TOKENS.match(/--s1:#3987e5/g) || []).length === 2);
check('base carries the [hidden] guard',
  /\[hidden\]\{display:none!important\}/.test(BASE));
check('appbar marks the active page', /class="navlink on"/.test(appbar('analytics')));
check('and leaves the others unmarked', /class="navlink "/.test(appbar('analytics')));
// The frame is a grid and .appbar is display:contents, so an unclosed wrapper
// would quietly make the page's own content a grid item of the shell.
check('the frame closes its wrapper',
  (appbar('tracker').match(/<div/g) || []).length === (appbar('tracker').match(/<\/div>/g) || []).length);
check('the top bar hosts the search only when a page asks for it',
  appbar('tracker', { search: 'x' }).includes('id="q"') && !appbar('tracker').includes('id="q"'));
check('tokens carry a fourth categorical slot', /--s4:#c0479f/.test(TOKENS));
check('the fourth slot is declared under every scope',
  (TOKENS.match(/--s4:#c0479f/g) || []).length === 3);
check('appbar carries the account menu', appbar('tracker').includes('id="avatar"'));

console.log('\n-- the app frame --');
// The frame is a grid on #app, and .appbar is display:contents so the sidebar
// and top bar it renders become grid items rather than a box inside it.
check('the shell is a grid', /#app\{display:grid/.test(BASE));
check('the bar dissolves into it', /\.appbar\{display:contents\}/.test(BASE));
check('it renders both frame pieces',
  appbar('tracker').includes('class="side"') && appbar('tracker').includes('class="topbar"'));
// display:contents means .appbar generates no box, so anything positioned
// against it resolves against the viewport instead. The account menu did.
check('the account menu attaches to the top bar, which has one',
  AVATAR_JS.includes("querySelector('.topbar')") && /\.topbar\{[^}]*position:relative/.test(BASE));
// A grid child defaults to min-width:auto, so one wide descendant stretches
// the column past the viewport and clips instead of wrapping. Both the top
// bar and the content column had that bug at phone width.
check('the top bar can shrink below its content',
  BASE.includes('.topbar{grid-column:2;grid-row:1;min-width:0'));
check('and so can the content column',
  BASE.includes('main,.wrap{grid-column:2;grid-row:2;min-width:0'));
check('and so can the single column at phone width',
  /#app\{grid-template-columns:minmax\(0,1fr\)/.test(BASE));
// One scrolling column, named two ways: the tracker calls it .wrap, the other
// two use <main>. A page that invents a third wrapper lands outside the grid.
check('the content slot covers both wrappers', /main,\.wrap\{grid-column:2/.test(BASE));

console.log('\n-- pop-up menus stay clickable --');
// Both menus dismissed themselves on ANY mousedown, including one on their
// own items: the element was detached before mouseup, so no click event ever
// fired and every entry did nothing. Profile settings, Sign out, and the
// role card's Interviewing / Offer / Rejected / Clear state were all dead.
// A dismisser must take the event and skip clicks inside itself.
const dismissers = [['shell.js', AVATAR_JS], ['page.js', readFileSync('dashboard/src/page.js', 'utf8')]];
for (const [name, src] of dismissers) {
  for (const m of src.matchAll(/addEventListener\('mousedown',\s*function off\(([^)]*)\)\{([\s\S]{0,200}?)\}\)/g)) {
    const [, arg, body] = m;
    check(`${name}: the dismisser takes the event`, arg.trim().length > 0);
    check(`${name}: and leaves clicks inside the menu alone`, /contains\(\s*\w+\.target\s*\)/.test(body));
  }
}

for (const f of PAGES) {
  const src = readFileSync(`dashboard/src/${f}`, 'utf8');
  console.log(`\n-- ${f} --`);
  check('imports the shell', src.includes("from './shell.js'"));
  check('interpolates the tokens', src.includes('${TOKENS}'));
  check('uses the shared app bar', /\$\{appbar\(/.test(src));
  // The header lived inside the tracker once, which left the other two pages
  // with a different one that drifted from it.
  check('does not hand-roll a header', /<div class="appbar"/.test(src), false);
  // A second copy of any of these is the drift this refactor removes.
  check('does not re-declare the palette', /--s1:\s*#/.test(src), false);
  check('does not re-declare the theme toggle', /^const THEME_KEY=/m.test(src), false);
  // Counting backticks cannot tell a terminator from one inside a ${} 
  // interpolation. Importing the module is the real guarantee: a malformed
  // template fails to parse, and an empty export means the page serves blank.
}

console.log('\n-- every page module actually produces a page --');
// Counting backticks cannot tell a terminator from one inside a ${}
// interpolation, and the naive version of this test failed on legal code.
// Importing is the real guarantee: a malformed template will not parse, and
// an empty export means the route serves a blank page.
for (const f of PAGES) {
  const mod = await import(`../dashboard/src/${f}`);
  const html = Object.values(mod).find((v) => typeof v === 'string' && v.includes('<!doctype'));
  check(`${f}: exports a complete document`, Boolean(html && html.length > 4000));
  check(`${f}: closes its html tag`, Boolean(html && html.trim().endsWith('</html>')));
}

console.log('\n-- status hues stay out of the categorical slots --');
{
  const tracker = readFileSync('dashboard/src/page.js', 'utf8');
  const at = tracker.indexOf('function donut()');
  const donut = tracker.slice(at, at + 900);
  // --good is the reserved status green AND is the series green in dark mode,
  // so using it as a slice colour painted Interviewing and Offers identically.
  check('the donut uses no reserved status hue',
    /var\(--(good|warn|bad)\)/.test(donut), false);
  const slots = [...donut.matchAll(/var\(--(s\d|soft)\)/g)].map((m) => m[1]);
  check(`every donut slice has its own colour (${slots.join(',')})`,
    new Set(slots).size === slots.length);
}

console.log('\n-- chart colour choices are the validated ones --');
const an = readFileSync('dashboard/src/analytics-page.js', 'utf8');
// green/red failed CVD separation at delta-E 4.1 for deuteranopia; the
// sponsorship split uses blue/orange, which clears every gate in both modes.
check('sponsorship uses the validated pair',
  an.includes('var(--s1)') && an.includes('var(--s2)'));
check('no raw hex in the chart body', /#[0-9a-f]{6}/i.test(an), false);
// Every segment is labelled, so colour is never the only signal.
check('segments carry labels', an.includes('spon-key'));

console.log('\n-- analytics: by company --');
{
  const { ANALYTICS_PAGE } = await import('../dashboard/src/analytics-page.js');
  const { HIDDEN, LABELS } = await import('../src/lib/states.js');
  check('the panel is on the page', ANALYTICS_PAGE.includes('id="co"') && ANALYTICS_PAGE.includes('id="co-table"'));
  check('and is rendered', /byCompany\(\);\s*\n?\}/.test(an) || an.includes('appliedTable(); byCompany();'));
  // "Closed" must mean exactly the lifecycle's hidden set, or a role you
  // rejected or that expired would vanish from the company view.
  check('closed is the shared hidden list', ANALYTICS_PAGE.includes(`const CLOSED=${JSON.stringify(HIDDEN)}`));
  check('states read as their labels', ANALYTICS_PAGE.includes(`const STATE_LABEL=${JSON.stringify(LABELS)}`));
  check('an auto-expired role says so', ANALYTICS_PAGE.includes("'Expired from inbox'"));
  check('the new platforms have names',
    ['SuccessFactors', 'Teamtailor', 'Pinpoint'].every((n) => ANALYTICS_PAGE.includes(`"${n}"`)));
}

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
