/**
 * Render the dashboard locally and look at it.
 *
 *   npm run preview                 all three pages, light
 *   npm run preview -- --dark       the same in dark
 *   npm run preview -- --probe      click through the frame's moving parts
 *   npm run preview -- --refresh    re-fetch the API snapshot first
 *
 * Why this exists: every layout bug this page has shipped was invisible to
 * `node --check` and to the module tests, and two of them were invisible to a
 * headless probe that only watched for console errors. The overview card
 * inheriting the role-card grid, and the top bar's two buttons wrapping onto
 * a second line, both threw nothing at all. Someone has to look.
 *
 * It serves the real page modules over a stub API built from one saved
 * response, so iterating on CSS costs nothing and touches no deployment.
 * The snapshot lives in data/, which is gitignored, because it is real role
 * data.
 */
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { PAGE } from '../dashboard/src/page.js';
import { CONFIG_PAGE } from '../dashboard/src/config-page.js';
import { ANALYTICS_PAGE } from '../dashboard/src/analytics-page.js';

const args = process.argv.slice(2);
const has = (f) => args.includes('--' + f);
const SNAP = 'data/dashboard-snapshot.json';
const OUT = 'data/preview';
const PORT = 8787;

mkdirSync(OUT, { recursive: true });

if (has('refresh') || !existsSync(SNAP)) {
  const env = Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
  const get = async (p) => (await fetch(env.DASH_URL + p,
    { headers: { authorization: 'Bearer ' + env.DASH_TOKEN } })).json();
  const [roles, profile, config] = await Promise.all([
    get('/api/roles'), get('/api/profile'), get('/api/config')]);
  writeFileSync(SNAP, JSON.stringify({ roles, profile, config }));
  console.log(`snapshot refreshed -> ${SNAP}`);
}
const snap = JSON.parse(readFileSync(SNAP, 'utf8'));

const PAGES = { '/': PAGE, '/analytics': ANALYTICS_PAGE, '/config': CONFIG_PAGE };
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  if (path.startsWith('/api/')) {
    const body = path === '/api/roles' ? snap.roles
      : path === '/api/profile' ? snap.profile
      : path === '/api/config' ? snap.config
      : { ok: true };
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(body));
  }
  res.writeHead(PAGES[path] ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
  res.end(PAGES[path] ?? 'not found');
});
await new Promise((r) => server.listen(PORT, r));

const theme = has('dark') ? 'dark' : 'light';
const browser = await chromium.launch({ channel: 'chrome', headless: true });

const open = async (width = 1440, height = 940) => {
  const page = await browser.newPage({ viewport: { width, height } });
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.addInitScript(`localStorage.setItem('jobagent_token','preview');
    localStorage.setItem('jobagent_theme',${JSON.stringify(theme)})`);
  return { page, errs };
};

let bad = 0;
for (const [path, name] of [['/', 'tracker'], ['/analytics', 'analytics'], ['/config', 'config']]) {
  const { page, errs } = await open();
  await page.goto(`http://localhost:${PORT}${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const file = `${OUT}/${name}-${theme}.png`;
  await page.screenshot({ path: file });
  // The scrolling column hides horizontal overflow, so measure inside it too.
  const over = await page.evaluate(`(() => {
    const d = document.documentElement;
    const col = document.querySelector('main,.wrap');
    return [d.scrollWidth, d.clientWidth, col ? col.scrollWidth : 0, col ? col.clientWidth : 0];
  })()`);
  const spill = over[0] > over[1] || over[2] > over[3] + 1;
  if (spill || errs.length) bad++;
  console.log(`${name.padEnd(10)} ${file}` +
    (spill ? `  <-- OVERFLOW page ${over[0]}/${over[1]} column ${over[2]}/${over[3]}` : '') +
    (errs.length ? '\n  ' + errs.join('\n  ') : ''));
  await page.close();
}

if (has('probe')) {
  const { page, errs } = await open();
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const say = (k, v) => console.log('  ' + k.padEnd(38) + v);
  console.log('\nprobe');

  // The account menu moved to .topbar when .appbar became display:contents;
  // a child positioned against a box-less element lands off-screen.
  await page.click('#avatar');
  await page.waitForTimeout(120);
  const m = await page.$eval('.menu', (e) => e.getBoundingClientRect().top);
  say('account menu top', `${Math.round(m)}px ${m > 0 && m < 300 ? 'ok' : 'OFF-SCREEN'}`);

  // A real press, not page.click(): the bug was that mousedown dismissed the
  // menu, so the element was gone before mouseup and no click ever fired.
  // Anything that synthesises a click in one step cannot see it.
  const press = async (sel) => {
    const b = await page.$eval(sel, (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.waitForTimeout(50);
    const alive = Boolean(await page.$(sel));
    await page.mouse.up();
    return alive;
  };
  say('menu survives mousedown', (await press('.menu a')) ? 'yes' : 'NO — items are dead');
  await page.waitForTimeout(900);
  say('Profile settings goes', page.url().endsWith('/config') ? '/config' : 'NOWHERE');
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);

  await page.click('[data-more]');
  await page.waitForTimeout(150);
  say('More menu survives it too', (await press('.more button')) ? 'yes' : 'NO — items are dead');
  await page.waitForTimeout(600);
  say('and applies the state',
    (await page.$eval('#toast', (e) => e.className.includes('show'))) ? 'yes' : 'NO');
  await page.keyboard.press('u');
  await page.waitForTimeout(400);

  await page.click('#review');
  await page.waitForTimeout(220);
  say('Review inbox', await page.$eval('.tab[aria-selected="true"]', (e) => e.textContent.trim())
    + ' · ' + (await page.$$eval('.card.sel', (e) => e.length)) + ' card selected');

  await page.click('#help-btn');
  await page.waitForTimeout(120);
  say('shortcuts overlay', (await page.$eval('#help', (e) => !e.hidden)) ? 'opens' : 'DID NOT OPEN');
  await page.click('#help-close');
  say('and closes', (await page.$eval('#help', (e) => e.hidden)) ? 'yes' : 'NO');

  await page.keyboard.press('/');
  say('"/" reaches the search', await page.evaluate('document.activeElement.id') === 'q' ? 'yes' : 'NO');

  // The invariant every filter has to hold: the number beside an option is
  // the number of cards you get when you pick it. It did not. Counts were
  // taken across every tab while the list only ever shows the current one,
  // so "Strong (4)" sat above an empty Inbox -- all four had been applied to.
  const cards = () => page.$$eval('.card', (e) => e.length);
  // Not `open`: that is already the page opener at the top of this file.
  const openPanel = async (pill) => {
    if (await page.$eval(`#p_${pill}`, (e) => e.hidden)) await page.click(`#g_${pill}`);
    await page.waitForTimeout(150);
  };
  const ticks = (pill) => page.$$eval(`#p_${pill} .chk`, (e) => e.map((x) => ({
    d: x.dataset.d, v: x.dataset.v, on: x.classList.contains('on'),
    n: Number((x.textContent.match(/(\d+)\s*$/) || [])[1]),
  })));

  for (const pill of ['place', 'sector']) {
    await openPanel(pill);
    const bad = [];
    let checked = 0;
    for (const { d, v, n } of await ticks(pill)) {
      const sel = `#p_${pill} .chk[data-d="${d}"][data-v="${v}"] input`;
      if (!(await page.$(sel))) continue;        // a parent tick may have hidden it
      await page.check(sel);
      await page.waitForTimeout(90);
      const got = await cards();
      if (got !== n) bad.push(`${d}/${v} says ${n}, shows ${got}`);
      await page.uncheck(sel).catch(() => {});
      await page.waitForTimeout(60);
      checked++;
    }
    say(`${pill} counts match the list`,
      bad.length ? `MISMATCH: ${bad.slice(0, 3).join('; ')}` : `yes (${checked} values)`);
  }

  // Multi-select: two values at one level are a union, not an intersection.
  await openPanel('place');
  const cities = (await ticks('place')).filter((t) => t.d === 'city' && t.n > 0).slice(0, 2);
  if (cities.length === 2) {
    for (const c of cities) await page.check(`#p_place .chk[data-v="${c.v}"] input`);
    await page.waitForTimeout(200);
    const both = await cards();
    say('two cities are a union', `${cities[0].n} + ${cities[1].n} = ${both}`
      + (both === cities[0].n + cities[1].n ? ' ok' : ' WRONG'));
    say('the pill says what it holds',
      (await page.$eval('#g_place .sum', (e) => e.textContent.trim())).includes('+1') ? 'yes' : 'NO');
    await page.click('#p_place [data-clear]');
    await page.waitForTimeout(200);
    say('and Clear empties it', (await cards()) > both ? 'yes' : 'NO');
  }

  // Each level narrows the one below it, down the whole chain.
  await openPanel('place');
  const before = (await ticks('place')).filter((t) => t.d === 'country').length;
  const eu = (await ticks('place')).find((t) => t.d === 'continent' && /Europe/.test(t.v) === false
    && t.v === 'europe');
  if (eu) {
    await page.check('#p_place .chk[data-v="europe"] input');
    await page.waitForTimeout(250);
    const after = (await ticks('place')).filter((t) => t.d === 'country').length;
    say('a continent narrows the levels below', `${before} -> ${after}`
      + (after < before ? ' ok' : ' NOT NARROWED'));
    // Unticking the parent must not leave a child filtering invisibly.
    const city = (await ticks('place')).find((t) => t.d === 'city');
    if (city) {
      await page.check(`#p_place .chk[data-v="${city.v}"] input`);
      await page.waitForTimeout(200);
      await page.uncheck('#p_place .chk[data-v="europe"] input');
      await page.waitForTimeout(250);
      // The hazard is a pick that keeps filtering while the panel no longer
      // shows it. A city that stays ticked after its continent is unticked
      // is fine -- it is still listed, and it is still a city you asked for.
      const hidden = await page.evaluate(`(() => {
        const shown = new Set([...document.querySelectorAll('#p_place .chk')].map(e => e.dataset.v));
        return ['continent','region','country','city']
          .flatMap(d => F[d].filter(v => !shown.has(v)).map(v => d + '/' + v));
      })()`);
      say('no pick filters while hidden', hidden.length ? 'HIDDEN: ' + hidden.join(', ') : 'yes');
    }
    await page.click('#p_place [data-clear]');
    await page.waitForTimeout(150);
  }

  // 86 values do not fit a glance, so the panel can be typed at.
  await openPanel('place');
  const shownNow = () => page.$$eval('#p_place .chk:not([hidden])', (e) => e.length);
  const wide = await shownNow();
  await page.check('#p_place .chk[data-v="berlin"] input');
  await page.waitForTimeout(150);
  await page.fill('#p_place .psearch', 'lond');
  await page.waitForTimeout(200);
  const typed = await shownNow();
  const stillTicked = await page.$eval('#p_place .chk[data-v="berlin"]', (e) => !e.hidden);
  say('typing narrows the panel', `${wide} -> ${typed}` + (typed < wide ? ' ok' : ' NOT NARROWED'));
  // Hiding a ticked value would be the one thing a panel must never do:
  // filter by something it does not show.
  say('and a ticked value stays visible', stillTicked ? 'yes' : 'HIDDEN');
  await page.fill('#p_place .psearch', 'zzzz');
  await page.waitForTimeout(200);
  say('a miss says so', await page.$eval('#p_place .nohits', (e) => !e.hidden) ? 'yes' : 'NO');
  await page.click('#p_place [data-clear]');
  await page.waitForTimeout(200);

  const sorts = await page.$$eval('#sort option', (o) => o.map((x) => x.textContent.trim()));
  say('sort offers both date directions',
    sorts.filter((x) => /Found:/.test(x)).join(' / ') || 'NEITHER');

  // Clicking away closes the panel.
  await openPanel('place');
  await page.mouse.click(700, 700);
  await page.waitForTimeout(200);
  say('clicking away closes the panel',
    (await page.$eval('#p_place', (e) => e.hidden)) ? 'yes' : 'STILL OPEN');

  for (const sel of ['#verdict', '#added']) {
    const opts = await page.$$eval(`${sel} option`, (o) => o
      .map((x) => ({ v: x.value, n: Number((x.textContent.match(/\((\d+)\)\s*$/) || [])[1]) }))
      .filter((x) => x.v && Number.isFinite(x.n)));
    const bad = [];
    for (const { v, n } of opts) {
      await page.selectOption(sel, v);
      await page.waitForTimeout(100);
      const got = await cards();
      if (got !== n) bad.push(`${v} says ${n}, shows ${got}`);
    }
    await page.selectOption(sel, '').catch(() => {});
    await page.waitForTimeout(100);
    say(`${sel} counts match the list`,
      bad.length ? `MISMATCH: ${bad.join('; ')}` : `yes (${opts.length} options)`);
  }

  // Discovery date: shown on the card and filterable.
  say('cards show when a role was found',
    (await page.$$eval('.card .where', (e) => e.filter((x) => /Found /.test(x.textContent)).length))
    + ' of ' + (await cards()));

  // And when a filter matches only in another tab, the dead end offers a way out.
  await page.selectOption('#verdict', 'strong');
  await page.waitForTimeout(200);
  const escape = await page.$eval('#list', (e) => e.innerText.replace(/\n+/g, ' · ')).catch(() => '');
  say('dead end explains itself', /other tabs/.test(escape) || (await page.$$eval('.card', (e) => e.length))
    ? escape.slice(0, 90) || 'cards shown' : 'NO');
  if (await page.$('#see-all')) {
    await page.click('#see-all');
    await page.waitForTimeout(250);
    say('and the escape works', await page.$$eval('.card', (e) => e.length) + ' cards in All');
  }
  await page.selectOption('#verdict', '');
  await page.waitForTimeout(120);

  await page.setViewportSize({ width: 430, height: 900 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/tracker-mobile-${theme}.png` });
  const narrow = await page.evaluate(`[document.documentElement.scrollWidth,
    document.documentElement.clientWidth]`);
  say('mobile 430px', narrow.join(' / ') + (narrow[0] > narrow[1] ? ' OVERFLOW' : ' ok'));
  if (errs.length) { bad++; console.log('  ' + errs.join('\n  ')); }
  await page.close();

  // ---- analytics: the By company panel ----
  {
    const { page, errs } = await open();
    await page.goto(`http://localhost:${PORT}/analytics`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const opts = await page.$$eval('#co option', (o) => o.map((x) => x.textContent));
    say('company picker offers', `${opts.length} companies, first "${opts[0] ?? ''}"`);
    // Each pill's count must equal the rows it shows -- the panel's whole job.
    const counts = await page.evaluate(`(async () => {
      const out = [];
      for (const b of document.querySelectorAll('#co-pills button')) {
        b.click(); await new Promise(r => setTimeout(r, 30));
        const fresh = document.querySelector('#co-pills button[data-v="' + b.dataset.v + '"]');
        out.push([b.dataset.v, Number(fresh.querySelector('b').textContent),
          document.querySelectorAll('#co-table tr').length - (document.querySelector('#co-table table') ? 1 : 0)]);
      }
      return out;
    })()`);
    say('pill counts match the rows', counts.every(([, n, rows]) => n === rows)
      ? counts.map(([k, n]) => `${k} ${n}`).join(' · ') + ' ok' : 'MISMATCH ' + JSON.stringify(counts));
    if (opts.length > 1) {
      const second = await page.$eval('#co option:nth-child(2)', (o) => o.value);
      await page.selectOption('#co', second);
      await page.waitForTimeout(80);
      const why = await page.$eval('#co-why', (e) => e.textContent);
      say('picking another company switches', why.startsWith(second) ? 'yes' : 'NO: ' + why);
    }
    await page.click('#co-pills button[data-v="all"]');
    const sec = await page.evaluateHandle(() => document.querySelector('#co').closest('section'));
    await sec.asElement().screenshot({ path: `${OUT}/analytics-company-${theme}.png` });
    await page.setViewportSize({ width: 430, height: 900 });
    await page.waitForTimeout(200);
    await sec.asElement().screenshot({ path: `${OUT}/analytics-company-mobile-${theme}.png` });
    const w = await page.evaluate(`[document.documentElement.scrollWidth, document.documentElement.clientWidth]`);
    say('by company at 430px', w.join(' / ') + (w[0] > w[1] ? ' OVERFLOW' : ' ok'));
    if (errs.length) { bad++; console.log('  ' + errs.join('\n  ')); }
    await page.close();
  }
}

await browser.close();
server.close();
process.exit(bad ? 1 : 0);
