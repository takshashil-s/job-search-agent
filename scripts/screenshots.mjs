/**
 * npm run screenshots -- regenerate the images in docs/images.
 *
 * The person, employers and postings are made up; everything else is the
 * real code: the dashboard pages, the parser's normalising, and the email
 * from src/email.js run against a throwaway database. Re-run after changing
 * a page so the guide does not show an old screen. Needs Google Chrome.
 */
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { PAGE } from '../dashboard/src/page.js';
import { CONFIG_PAGE } from '../dashboard/src/config-page.js';
import { ABOUT_PAGE } from '../dashboard/src/about-page.js';
import { normaliseParsed, mergeParsed } from '../src/lib/profile-parse.js';
import { open } from '../src/db.js';

const OUT = 'docs/images';
mkdirSync(OUT, { recursive: true });

// ---- a made-up candidate -------------------------------------------------
const RESUME = `Taksh S
taksh@example.com | +1 555 010 0000 | Bengaluru, India

Senior Product Analyst, Contoso (2021-present)
- Lead analytics for the payments product; manage three analysts.
- Built the experimentation platform: 140 A/B tests a year in BigQuery and dbt.

Product Analyst, Litware (2017-2021)
- Funnel and retention analysis in SQL, Python and Amplitude.

Skills: SQL, Python, BigQuery, dbt, Airflow, Looker, Amplitude, A/B testing`;

const EXPECTATIONS = `Lead Product Analyst or Analytics Manager roles. Berlin, Amsterdam, London or remote in Europe. Around EUR 95k, 2 months' notice. Indian citizen, so I need visa sponsorship in Europe. Prefer fintech or B2B SaaS; no gambling.`;

const parsed = normaliseParsed({
  resume_text: RESUME,
  identity: { name: 'Taksh S', email: 'taksh@example.com', phone: '+1 555 010 0000',
    location: 'Bengaluru, India', linkedin: 'https://www.linkedin.com/in/example', github: '', portfolio: '' },
  candidate: {
    summary: 'Product analyst with eight years in payments and SaaS analytics, leading a small team and an experimentation programme.',
    current_title: 'Senior Product Analyst', current_company: 'Contoso', years_experience: 8, people_managed: 3,
    seniority: 'senior IC, first-line lead',
    level_guidance: 'Senior and lead analyst roles fit; head-of or director roles are above.',
  },
  want: {
    primary_titles: ['Lead Product Analyst', 'Product Analyst, Lead', 'Analytics Manager', 'Product Analytics Lead'],
    fallback_titles: ['Senior Product Analyst', 'Senior Data Analyst', 'Staff Data Analyst'],
    stack: ['SQL', 'Python', 'BigQuery', 'dbt', 'Airflow', 'Looker', 'Amplitude', 'A/B testing'],
    places: ['berlin', 'amsterdam', 'london'], remote_ok: true, hybrid_ok: true, willing_to_relocate: true,
    industries: ['fintech', 'software'], sub_industries: ['b2b-saas'],
    notes: 'Open to relocating within Europe; remote roles anywhere in Europe.',
    target_companies: [],
    suggested_companies: ['Woodgrove Bank', 'Fabrikam', 'Northwind Traders', 'Tailspin Toys', 'Proseware',
      'Adventure Works', 'Wingtip Toys', 'Lucerne Publishing', 'Globex', 'Initech', 'Acme Systems'],
  },
  exclude: { titles: ['Intern', 'Sales', 'Recruiter', 'Director', 'Gambling'], companies: ['Contoso'] },
  answers: { notice_period: '2 months', salary_expectation: 'EUR 90,000-100,000',
    work_authorization: 'Indian citizen; needs sponsorship in Europe', authorized_countries: ['India'],
    needs_sponsorship: true },
});
const profile = mergeParsed({}, parsed, { expectations: EXPECTATIONS });

// ---- made-up postings ----------------------------------------------------
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const ROLES = [
  ['Woodgrove Bank', 'Lead Product Analyst, Payments', 'Berlin, Germany', 91, 'strong', 'right', 'offered', 'fintech', 'EUR 95-110k',
    ['Wants Looker; you list it, but no dashboards in the resume.'], 'Your payments experimentation work maps directly onto their checkout team.', 3],
  ['Fabrikam', 'Analytics Manager', 'Amsterdam, Netherlands (Hybrid)', 86, 'strong', 'right', 'offered', 'software', null,
    ['Team of six; you manage three today.'], 'B2B SaaS analytics lead with an A/B testing remit.', 5],
  ['Northwind Traders', 'Product Analytics Lead', 'London, UK (Hybrid)', 82, 'worth applying', 'right', 'unknown', 'ecommerce', 'EUR 85-100k',
    ['Marketplace experience preferred.'], 'Remote across Europe; experimentation-heavy.', 7],
  ['Proseware', 'Senior Product Analyst', 'London, UK', 74, 'worth applying', 'below', 'offered', 'software', 'GBP 70-80k',
    ['One level below your current role.'], 'A step sideways, but sponsors visas.', 9],
  ['Tailspin Toys', 'Lead Data Analyst', 'Berlin, Germany', 67, 'stretch', 'right', 'denied', 'gaming', null,
    ['States it cannot sponsor visas.'], 'Good match on skills, but no sponsorship.', 11],
  ['Globex', 'Head of Product Analytics', 'London, UK', 58, 'stretch', 'above', 'offered', 'fintech', 'GBP 110-130k',
    ['Head-of role: about a level above you.'], 'Worth a look only if you want a jump.', 20],
];
const id = (i) => `${(0xa3f1c2 + i * 4099).toString(16)}9e`;

// ---- a setup session ------------------------------------------------------
// Lines starting "$" are typed commands, "»" marks what the user typed after a
// prompt, "✓" lines are green, "━━" lines are headings.
const SETUP_SESSION = `$ npm run setup

Job search agent setup. About 15 minutes of your time; answer the questions as they come.
Run it again at any point: it keeps everything already done.

━━ Step 1 of 9: Tools ━━
  ✓ Node 22.13.1, Git and the GitHub CLI are ready

━━ Step 2 of 9: GitHub ━━
  Signed in to GitHub as "taksh-s". Is this YOUR account? (Y/n): »y
  ✓ Your repository: https://github.com/taksh-s/job-search-agent
  ✓ Already up to date with takshashil-s/job-search-agent (v1.1.0).

━━ Step 3 of 9: Cloudflare ━━
  Signed in to Cloudflare as "taksh@example.com". Is this YOUR account? (Y/n): »y
  ✓ Signed in, and the dashboard is pinned to your account
  Creating your database...
  ✓ Database ready

━━ Step 4 of 9: Keys ━━
  Gemini is the AI that reads your resume and the job postings.
  Opening https://aistudio.google.com/apikey : sign in, press "Create API key", copy it.
  Gemini API key: »AIza…
  ✓ Gemini API key works
  Groq is an optional free backup for when Gemini is busy. Recommended.
  Groq API key (Enter to skip): »gsk_…
  ✓ Groq API key works
  Your daily email is sent from a Gmail account.
  Gmail address that will send it: »you@gmail.com
  App password: »abcd efgh ijkl mnop
  ✓ Gmail accepts the app password
  Where should the daily email go? [you@gmail.com]: »
  ✓ Saved in .env on this computer (never uploaded: it is in .gitignore)

━━ Step 5 of 9: Your dashboard ━━
  Deploying...
  Waiting for the address to come online (new ones take a few minutes)....
  ✓ Dashboard: https://job-search-agent.taksh-s.workers.dev

━━ Step 6 of 9: GitHub secrets ━━
  ✓ Secrets saved, and your dashboard settings pushed

━━ Step 7 of 9: One-click updates (optional) ━━
  With two more tokens, your dashboard's About page can update this agent with one
  click: GitHub applies the update, tests it and redeploys the dashboard.
  Set up one-click updates now? (y/N): »n
  Skipped. Run npm run setup again any time to add them.

━━ Step 8 of 9: Your profile ━━
  Your profile page is opening in the browser. On it: ...
  Press Enter once you have pressed Save: »
  ✓ Profile saved

━━ Step 9 of 9: First runs ━━
  Finding the job boards of the employers on your profile (usually 10-20 minutes).
  ✓ Company discovery done, and the first nightly run has started

━━ All set ━━
  Your first email arrives within about an hour, and then every morning.`;

function terminal(text) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const line = (l) => {
    if (l.startsWith('$ ')) return `<span class="cmd">$</span> <b>${esc(l.slice(2))}</b>`;
    if (l.startsWith('━━')) return `<span class="h">${esc(l)}</span>`;
    if (l.trim().startsWith('✓')) return `<span class="ok">${esc(l)}</span>`;
    const [q, a] = l.split('»');
    return a === undefined ? esc(l) : `${esc(q)}<span class="typed">${esc(a) || '⏎'}</span>`;
  };
  return `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#e9ebee;padding:22px;font:14px/1.55 Consolas,"Cascadia Mono",Menlo,monospace}
    .win{background:#0f1720;color:#d6dde6;border-radius:10px;box-shadow:0 8px 28px #0003;overflow:hidden}
    .bar{background:#1d2733;padding:9px 12px;display:flex;gap:7px}.bar i{width:11px;height:11px;border-radius:50%;background:#3a4756}
    pre{margin:0;padding:16px 20px 20px;white-space:pre-wrap;font:inherit}
    .cmd{color:#7ab7ff}.h{color:#ffd479;font-weight:700}.ok{color:#5fd38d}.typed{color:#fff;background:#2b3a4b;border-radius:3px;padding:0 3px}
  </style><div class="win"><div class="bar"><i></i><i></i><i></i></div><pre>${text.split('\n').map(line).join('\n')}</pre></div>`;
}

// ---- the email, from src/email.js against a throwaway database -----------
const tmp = mkdtempSync(join(tmpdir(), 'shots-'));
const dbPath = join(tmp, 'jobs.db');
const db = open(dbPath);
const ins = db.prepare(`INSERT INTO jobs (id, source, company, title, location, url, first_seen_at, last_seen_at,
    score, status, tier, region, industry, sponsorship, llm_fit, llm_verdict, llm_level, llm_sponsorship,
    llm_salary, llm_strengths, llm_gaps, llm_pitch, licensed_sponsor)
  VALUES (?, 'greenhouse', ?, ?, ?, ?, ?, ?, ?, 'ranked', 'primary', 'europe', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
ROLES.forEach(([co, ti, loc, fit, verdict, level, spon, ind, sal, gaps, pitch, h], i) => ins.run(
  id(i), co, ti, loc, `https://example.com/jobs/${i + 1}`, hoursAgo(h), hoursAgo(1), 0.8 - i * 0.03,
  ind, spon, fit, verdict, level, spon, sal, JSON.stringify(['Experimentation at scale', 'SQL and dbt']),
  JSON.stringify(gaps), pitch, i === 2 ? 'uk' : null));
db.close();
execFileSync(process.execPath, [join(process.cwd(), 'src/email.js'), '--dry-run', '--force', '--top', '10'],
  { cwd: tmp, env: { ...process.env, JOB_AGENT_DB: dbPath }, stdio: 'ignore' });
const emailHtml = readFileSync(join(tmp, 'digest-preview.html'), 'utf8');

// ---- the dashboard, served over a stub API ------------------------------
const apiRoles = ROLES.map(([co, ti, loc, fit, verdict, level, spon, ind, sal, gaps, pitch, h], i) => ({
  id: id(i), company: co, title: ti, location: loc, url: `https://example.com/jobs/${i + 1}`, source: 'greenhouse',
  score: 0.8 - i * 0.03, tier: 'primary', industry: ind, sponsorship: spon, llm_fit: fit, llm_verdict: verdict,
  llm_level: level, llm_salary: sal, llm_gaps: JSON.stringify(gaps), llm_pitch: pitch, first_seen_at: hoursAgo(h),
  posted_at: i === 2 ? null : hoursAgo([30, 50, 0, 200, 400, 900][i]), licensed_sponsor: i === 2 ? 'uk' : null,
  synced_at: hoursAgo(1), state: i === 1 ? 'applied' : null, note: null, tracked_at: i === 1 ? hoursAgo(2) : null,
}));
let saved = null;
// The About page: this copy is on v1.0.8 and a newer release is out. GitHub's
// answers are stubbed below, so the picture never depends on the live API.
const ABOUT = { template: 'takshashil-s/job-search-agent', templateVersion: 'v1.0.8', templateSha: 'f7278d6a0c1d2e3f40516273849a5b6c7d8e9f01',
  commit: '4e1d9c07b2a3f4e5d6c7b8a9f0e1d2c3b4a59687', deployedAt: hoursAgo(26), repo: 'taksh-s/job-search-agent', oneClick: true };
const release = (tag, h) => ({ tag_name: tag, name: tag, draft: false, prerelease: false, published_at: hoursAgo(h),
  html_url: `https://github.com/takshashil-s/job-search-agent/releases/tag/${tag}` });
const GITHUB = { '/releases/latest': release('v1.1.0', 3), '/releases': [release('v1.1.0', 3), release('v1.0.8', 20)],
  compare: { ahead_by: 3 } };
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  const send = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (path === '/api/roles') return send({ roles: apiRoles });
  if (path === '/api/profile') return send({ values: { name: 'Taksh S' } });
  if (path === '/api/config') return send({ profile: saved, updatedAt: saved ? hoursAgo(0) : null });
  if (path === '/api/parse') { saved = profile; return send({ ok: true, saved: true, profile, provider: 'gemini', updatedAt: hoursAgo(0) }); }
  if (path === '/api/about') return send(ABOUT);
  if (path === '/email') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(emailHtml); }
  if (path.startsWith('/api/')) return send({ ok: true });
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(path === '/config' ? CONFIG_PAGE : path === '/about' ? ABOUT_PAGE : PAGE);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const newPage = async (width, height) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(`localStorage.setItem('jobagent_token','sample');localStorage.setItem('jobagent_theme','light')`);
  return page;
};
const shot = async (page, name) => { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log(`${OUT}/${name}.png`); };

// Profile page, after the real upload flow: expectations typed, resume dropped in.
{
  const page = await newPage(1280, 1180);
  await page.goto(`${base}/config`, { waitUntil: 'networkidle' });
  await page.fill('#f_expectations', EXPECTATIONS);
  const resume = join(tmp, 'taksh-s-resume.txt');
  writeFileSync(resume, RESUME);
  await page.setInputFiles('#f_file', resume);
  await page.waitForSelector('#parse_out:not([hidden])');
  await page.waitForTimeout(5500); // let the toast fade
  await shot(page, 'profile-page');
}
// About page, after pressing "Check for updates".
{
  const page = await newPage(1280, 760);
  await page.route('https://api.github.com/**', (route) => {
    const p = new URL(route.request().url()).pathname.replace('/repos/takshashil-s/job-search-agent', '');
    const body = p.startsWith('/compare/') ? GITHUB.compare : GITHUB[p];
    return route.fulfill({ status: body ? 200 : 404, contentType: 'application/json', body: JSON.stringify(body ?? {}) });
  });
  await page.goto(`${base}/about`, { waitUntil: 'networkidle' });
  await page.click('#check');
  await page.waitForSelector('#update');
  await page.waitForTimeout(400);
  await shot(page, 'about-page');
}
// Tracker dashboard.
{
  const page = await newPage(1280, 860);
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await shot(page, 'dashboard');
}
// The morning email, cropped to its content.
{
  const page = await newPage(780, 300);
  await page.goto(`${base}/email`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${OUT}/email.png`, fullPage: true });
  console.log(`${OUT}/email.png`);
}
// A setup session: the wording is scripts/setup.mjs's own, the answers are samples.
{
  const page = await newPage(940, 300);
  await page.setContent(terminal(SETUP_SESSION));
  await page.screenshot({ path: `${OUT}/setup.png`, fullPage: true });
  console.log(`${OUT}/setup.png`);
}

await browser.close();
server.close();
rmSync(tmp, { recursive: true, force: true });
if (errors.length) { console.error(`page errors:\n  ${errors.join('\n  ')}`); process.exit(1); }
