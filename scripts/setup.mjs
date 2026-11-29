/**
 * npm run setup -- one guided command from a fresh copy to a working agent.
 *
 * Signs in to GitHub and Cloudflare (checking they are the user's own
 * accounts), creates and deploys the dashboard, checks every key before using
 * it, sets every secret in both places, opens the profile page, then starts
 * the first runs. Safe to run again: each step keeps what is already done, so
 * after any error the answer is always "fix it and run npm run setup again".
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, basename } from 'node:path';
import {
  parseWhoami, parseD1Id, findD1, parseDeployUrl, needsSubdomain, needsEmailVerify,
  repoFromRemote, tomlValue, setTomlValue, isAccountId, parseEnv, mergeEnv,
  cleanAppPassword, looksLikeAppPassword, looksLikeEmail, noreplyEmail,
} from './setup-lib.mjs';
import { deployVarArgs } from './deploy-vars.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const WIN = process.platform === 'win32';
const TOML = 'dashboard/wrangler.toml';
const TOTAL = 9;

// ---- output -----------------------------------------------------------
const say = (s = '') => console.log(s);
const ok = (s) => console.log(`  ✓ ${s}`);
const note = (s) => console.log(`  ${s}`);
let stepNo = 0;
const step = (title) => console.log(`\n━━ Step ${++stepNo} of ${TOTAL}: ${title} ━━`);
function fail(msg, detail) {
  if (detail) console.error(`\n${detail.trim().split('\n').slice(-15).join('\n')}`);
  console.error(`\n✖ ${msg}\n\nFix that, then run  npm run setup  again. It keeps everything already done.\n`);
  process.exit(1);
}

// ---- running things ---------------------------------------------------
// npm and npx are .cmd files on Windows, which only run through a shell; one
// quoted command line avoids Node's warning about shell + separate arguments.
const quote = (a) => {
  if (/^[\w./:=@-]+$/.test(a)) return a;
  // Only this project's own arguments pass through here; refuse any that
  // cmd.exe could reinterpret rather than trying to escape them.
  if (/["%!^&|<>\r\n\\]/.test(a)) throw new Error(`Refusing to pass ${JSON.stringify(a)} through the Windows shell.`);
  return `"${a}"`;
};
function run(cmd, args, { input, inherit = false, cwd = ROOT } = {}) {
  const viaShell = WIN && (cmd === 'npm' || cmd === 'npx');
  const r = spawnSync(viaShell ? [cmd, ...args].map(quote).join(' ') : cmd, viaShell ? [] : args, {
    cwd, input, encoding: 'utf8',
    shell: viaShell,
    stdio: inherit ? 'inherit' : 'pipe',
    // ONNXRUNTIME_NODE_INSTALL: npm install would otherwise fetch GPU binaries on Linux.
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ONNXRUNTIME_NODE_INSTALL: 'skip' },
  });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '', missing: r.error?.code === 'ENOENT' };
}
const wrangler = (args, opts) => run('npx', ['--yes', 'wrangler@3', ...args], { cwd: join(ROOT, 'dashboard'), ...opts });

function openUrl(url) {
  try {
    const [cmd, args] = WIN ? ['cmd', ['/c', 'start', '""', `"${url}"`]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true, windowsVerbatimArguments: WIN }).unref();
  } catch { /* the URL is printed too */ }
}

// ---- asking -----------------------------------------------------------
async function ask(q, def = '') {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question(`  ${q}${def ? ` [${def}]` : ''}: `)).trim();
  rl.close();
  return a || def;
}
async function yes(q, def = true) {
  const a = (await ask(`${q} (${def ? 'Y/n' : 'y/N'})`)).toLowerCase();
  return a ? a.startsWith('y') : def;
}

// ---- checks -----------------------------------------------------------
async function status(url, init) {
  try { return (await fetch(url, { ...init, signal: AbortSignal.timeout(20000) })).status; } catch { return 0; }
}
const verdict = (s, good, bad) => (good.includes(s) ? 'ok' : bad.includes(s) ? 'bad' : 'unknown');
const checkGemini = async (k) => verdict(await status(
  `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(k)}`), [200], [400, 401, 403]);
const checkGitHubToken = async (k, repo) => verdict(await status(`https://api.github.com/repos/${repo}/actions/workflows`,
  { headers: { authorization: `Bearer ${k}`, accept: 'application/vnd.github+json', 'user-agent': 'job-search-agent' } }), [200], [401, 403, 404]);
async function checkCloudflareToken(k) {
  try {
    const r = await fetch('https://api.cloudflare.com/client/v4/user/tokens/verify',
      { headers: { authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    return j.success && j.result?.status === 'active' ? 'ok' : r.status >= 500 ? 'unknown' : 'bad';
  } catch { return 'unknown'; }
}
const checkGroq = async (k) => verdict(await status('https://api.groq.com/openai/v1/models',
  { headers: { authorization: `Bearer ${k}` } }), [200], [401, 403]);
async function checkSmtp(user, pass) {
  const { default: nodemailer } = await import('nodemailer');
  const t = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
    connectionTimeout: 20000 });
  try { await t.verify(); return 'ok'; } catch (e) { return e.code === 'EAUTH' ? 'bad' : 'unknown'; }
}

/** Ask for a key until it checks out. Enter keeps the saved one. */
async function askKey({ label, saved, check, optional = false }) {
  for (;;) {
    let v = await ask(saved ? `${label} (Enter keeps the saved one)` : optional ? `${label} (Enter to skip)` : label);
    if (!v) v = saved || '';
    if (!v) { if (optional) return ''; note('This one is needed.'); continue; }
    const r = await check(v);
    if (r === 'ok') { ok(`${label} works`); return v; }
    if (r === 'unknown') { note(`Could not check the ${label} (network?). Using it anyway.`); return v; }
    note(`That ${label} was refused. Copy it again, with nothing before or after it.`);
    saved = '';
  }
}

// ======================================================================

async function tools() {
  step('Tools');
  const [maj, min] = process.versions.node.split('.').map(Number);
  if (maj < 22 || (maj === 22 && min < 13)) fail(`Node ${process.versions.node} is too old: install Node 22.13 or newer from https://nodejs.org, then open a NEW terminal.`);
  if (run('git', ['--version']).missing) fail('Git is not installed: get it from https://git-scm.com/downloads, then open a NEW terminal.');
  if (run('gh', ['--version']).missing) fail('The GitHub CLI is not installed: get it from https://cli.github.com, then open a NEW terminal.');
  if (!existsSync('node_modules/nodemailer')) {
    note('Installing packages (a minute or two)...');
    const r = run('npm', ['install', '--no-fund', '--no-audit']);
    if (!r.ok) fail('Installing packages failed.', r.out);
  }
  ok(`Node ${process.versions.node}, Git and the GitHub CLI are ready`);
}

const ghUser = () => {
  const r = run('gh', ['api', 'user', '--jq', '[.login, (.id|tostring), (.name // "")] | join("\\t")']);
  if (!r.ok) return null;
  const [login, id, name] = r.out.trim().split('\t');
  return login ? { login, id, name } : null;
};
const ghLogin = () => run('gh', ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web'], { inherit: true });

async function github() {
  step('GitHub');
  let who = ghUser();
  if (!who) { note('Sign in to GitHub: a code appears below and a browser opens.'); ghLogin(); who = ghUser(); }
  if (!who) fail('Could not sign in to GitHub.');
  while (!(await yes(`Signed in to GitHub as "${who.login}". Is this YOUR account?`))) {
    note('Sign in with your own GitHub account in the browser.');
    ghLogin();
    who = ghUser() ?? fail('Could not sign in to GitHub.');
  }

  if (!run('git', ['rev-parse', '--git-dir']).ok) run('git', ['init', '-b', 'main']);
  // Commits made here carry your GitHub identity, never whoever else uses this computer.
  run('git', ['config', 'user.name', who.name || who.login]);
  run('git', ['config', 'user.email', noreplyEmail(who.id, who.login)]);
  run('git', ['config', 'core.hooksPath', '.githooks']);
  // Pushes from this folder use the GitHub CLI login, not a password another account saved.
  run('git', ['config', '--local', '--replace-all', 'credential.https://github.com.helper', '']);
  run('git', ['config', '--local', '--add', 'credential.https://github.com.helper', '!gh auth git-credential']);

  let repo = repoFromRemote(run('git', ['remote', 'get-url', 'origin']).out);
  if (repo?.split('/')[0].toLowerCase() !== who.login.toLowerCase()) {
    note(repo ? `This folder is a copy of ${repo}, which is not yours.` : 'This folder is not linked to a repository of yours.');
    note('Setup will create a PRIVATE repository in your account for it.');
    const name = await ask('Name for your repository', basename(ROOT).replace(/[^\w.-]/g, '-') || 'job-search-agent');
    if (!run('git', ['rev-parse', '--verify', 'HEAD']).ok) {
      run('git', ['add', '-A']);
      const c = run('git', ['commit', '-m', 'Initial commit']);
      if (!c.ok) fail('Could not make the first commit.', c.out);
    }
    if (repo) run('git', ['remote', 'rename', 'origin', 'template']);
    const r = run('gh', ['repo', 'create', name, '--private', '--source', '.', '--remote', 'origin', '--push']);
    if (!r.ok) fail(`Could not create ${who.login}/${name}.`, r.out);
    repo = `${who.login}/${name}`;
  }
  const vis = run('gh', ['repo', 'view', repo, '--json', 'visibility', '--jq', '.visibility']).out.trim();
  if (vis === 'PUBLIC') {
    note(`${repo} is PUBLIC. Anyone could read your run history.`);
    if (await yes('Make it private? (recommended)')) {
      run('gh', ['repo', 'edit', repo, '--visibility', 'private', '--accept-visibility-change-consequences']);
    }
  }
  ok(`Your repository: https://github.com/${repo}`);
  // Brings a fresh copy up to the latest template and records its version
  // (.template-version), which the dashboard's About page compares against.
  const u = run(process.execPath, [join(ROOT, 'scripts', 'update.mjs'), '--no-deploy']);
  const last = u.out.trim().split('\n').filter(Boolean).pop() ?? '';
  if (u.ok) ok(last.replace(/^✓\s*/, ''));
  else note(`Could not check the template for updates just now. Run npm run update later. (${last})`);
  return repo;
}

async function cloudflare() {
  step('Cloudflare');
  const whoami = () => parseWhoami(wrangler(['whoami']).out);
  let who = whoami();
  if (!who) {
    note('Sign in to Cloudflare: a browser opens. No account yet? Choose "Sign up" there (free, no card).');
    wrangler(['login'], { inherit: true });
    who = whoami() ?? fail('Could not sign in to Cloudflare.');
  }
  while (!(await yes(`Signed in to Cloudflare as "${who.email ?? 'an API token'}". Is this YOUR account?`))) {
    wrangler(['logout'], { inherit: true });
    note('Sign in with your own Cloudflare account in the browser.');
    wrangler(['login'], { inherit: true });
    who = whoami() ?? fail('Could not sign in to Cloudflare.');
  }
  if (!who.accounts.length) fail('This Cloudflare login has no account. Finish signing up at https://dash.cloudflare.com first.');

  let toml = readFileSync(TOML, 'utf8');
  let id = tomlValue(toml, 'account_id');
  if (!who.accounts.some((a) => a.id === id)) {
    id = who.accounts[0].id;
    if (who.accounts.length > 1) {
      who.accounts.forEach((a, i) => note(`${i + 1}. ${a.name}`));
      const n = Number(await ask('Which Cloudflare account should hold the dashboard?', '1'));
      id = (who.accounts[n - 1] ?? who.accounts[0]).id;
    }
    toml = setTomlValue(toml, 'account_id', id);
    writeFileSync(TOML, toml);
  }
  if (!isAccountId(id)) fail(`Unexpected Cloudflare account id "${id}".`);
  ok('Signed in, and the dashboard is pinned to your account');

  const db = tomlValue(toml, 'database_name');
  let dbId = findD1(wrangler(['d1', 'list', '--json']).stdout, db);
  if (!dbId) {
    note('Creating your database...');
    const r = wrangler(['d1', 'create', db]);
    dbId = parseD1Id(r.out) ?? fail('Could not create the database.', r.out);
  }
  if (tomlValue(toml, 'database_id') !== dbId) writeFileSync(TOML, setTomlValue(toml, 'database_id', dbId));
  const s = wrangler(['d1', 'execute', db, '--remote', '--file=./schema.sql', '--yes']);
  if (!s.ok) fail('Could not set up the database tables.', s.out);
  ok('Database ready');
}

async function keys() {
  step('Keys');
  if (!existsSync('.env')) copyFileSync('.env.example', '.env');
  const env = parseEnv(readFileSync('.env', 'utf8'));
  const v = { DASH_TOKEN: env.DASH_TOKEN || randomBytes(24).toString('hex') };

  say('\n  Gemini is the AI that reads your resume and the job postings.');
  if (!env.GEMINI_API_KEY) {
    note('Opening https://aistudio.google.com/apikey : sign in, press "Create API key", copy it.');
    openUrl('https://aistudio.google.com/apikey');
  }
  v.GEMINI_API_KEY = await askKey({ label: 'Gemini API key', saved: env.GEMINI_API_KEY, check: checkGemini });

  say('\n  Groq is an optional free backup for when Gemini is busy. Recommended.');
  note('Get a key at https://console.groq.com/keys ("Create API Key"), or press Enter to skip.');
  v.GROQ_API_KEY = await askKey({ label: 'Groq API key', saved: env.GROQ_API_KEY, check: checkGroq, optional: true });

  say('\n  Your daily email is sent from a Gmail account.');
  for (;;) {
    v.SMTP_USER = await ask('Gmail address that will send it', env.SMTP_USER);
    if (looksLikeEmail(v.SMTP_USER)) break;
    note('That does not look like an email address.');
  }
  const howTo = () => {
    note(`Gmail needs an APP PASSWORD (16 letters), not your normal password. Signed in as ${v.SMTP_USER}:`);
    note('  1. Turn on 2-Step Verification: https://myaccount.google.com/signinoptions/two-step-verification');
    note('  2. Create the app password:     https://myaccount.google.com/apppasswords');
    note('     Name it "job agent", press Create, and copy the 16 letters.');
    note('  If page 2 says the setting is not available, step 1 is not finished yet.');
    openUrl('https://myaccount.google.com/apppasswords');
  };
  let saved = env.SMTP_USER === v.SMTP_USER ? env.SMTP_PASS : '';
  if (!saved) howTo();
  for (;;) {
    const a = cleanAppPassword(await ask(saved ? 'App password (Enter keeps the saved one)' : 'App password')) || saved;
    if (!looksLikeAppPassword(a)) { note('An app password is exactly 16 letters.'); saved = ''; continue; }
    const r = await checkSmtp(v.SMTP_USER, a);
    if (r === 'bad') {
      note(`Gmail refused it. Make a new one while signed in to Google as ${v.SMTP_USER} (an incognito window helps).`);
      if (saved) howTo();
      saved = '';
      continue;
    }
    if (r === 'unknown') note('Could not reach Gmail to check it (network?). Using it anyway.');
    else ok('Gmail accepts the app password');
    v.SMTP_PASS = a;
    break;
  }
  v.SMTP_TO = await ask('Where should the daily email go?', env.SMTP_TO || v.SMTP_USER);

  writeFileSync('.env', mergeEnv(readFileSync('.env', 'utf8'), v));
  ok('Saved in .env on this computer (never uploaded: it is in .gitignore)');
  return v;
}

async function dashboard(v) {
  step('Your dashboard');
  note('Deploying...');
  const DEPLOY = ['deploy', ...deployVarArgs(ROOT)];
  let r = wrangler(DEPLOY);
  if (needsEmailVerify(r.out)) fail('Cloudflare wants your email address verified first: click the link in the email Cloudflare sent you.', r.out);
  if (needsSubdomain(r.out)) {
    say('\n  Your Cloudflare account needs a free workers.dev address (once only).');
    note('When asked "Would you like to register a workers.dev subdomain now?", type  y');
    note('then a name, e.g. your GitHub username. If the name is taken, try another.\n');
    wrangler(DEPLOY, { inherit: true });
    r = wrangler(DEPLOY);
  }
  const url = parseDeployUrl(r.out);
  if (!r.ok || !url) fail('Deploying the dashboard failed.', r.out);

  for (const k of ['DASH_TOKEN', 'GEMINI_API_KEY', 'GROQ_API_KEY']) {
    if (!v[k]) continue;
    const s = wrangler(['secret', 'put', k], { input: v[k] });
    if (!s.ok) fail(`Could not save ${k} on Cloudflare.`, s.out);
  }
  writeFileSync('.env', mergeEnv(readFileSync('.env', 'utf8'), { DASH_URL: url }));

  process.stdout.write('  Waiting for the address to come online (new ones take a few minutes)');
  for (let i = 0; i < 60; i++) {
    const s = await status(`${url}/api/config`);
    if (s === 401 || s === 200) break;
    if (i === 59) { say(''); fail(`${url} is not answering yet. Wait ten minutes.`); }
    process.stdout.write('.');
    await new Promise((res) => setTimeout(res, 10000));
  }
  say('');
  ok(`Dashboard: ${url}`);
  return url;
}

function githubSecrets(repo, v, url) {
  step('GitHub secrets');
  const all = { ...v, DASH_URL: url };
  for (const k of ['DASH_URL', 'DASH_TOKEN', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'SMTP_USER', 'SMTP_PASS', 'SMTP_TO']) {
    if (!all[k]) continue;
    const r = run('gh', ['secret', 'set', k, '-R', repo], { input: all[k] });
    if (!r.ok) fail(`Could not save ${k} on GitHub.`, r.out);
  }
  // Lets the weekly template-update workflow open pull requests (off by
  // default on new repositories). The default token permission is kept as is.
  const current = run('gh', ['api', `repos/${repo}/actions/permissions/workflow`, '--jq', '.default_workflow_permissions']).out.trim() || 'read';
  run('gh', ['api', '-X', 'PUT', `repos/${repo}/actions/permissions/workflow`,
    '-f', `default_workflow_permissions=${current}`, '-F', 'can_approve_pull_request_reviews=true']);
  if (run('git', ['status', '--porcelain', TOML]).out.trim()) {
    run('git', ['add', TOML]);
    const c = run('git', ['commit', '-m', 'Point the dashboard at my Cloudflare account']);
    if (!c.ok) fail('Could not commit dashboard/wrangler.toml.', c.out);
  }
  run('git', ['pull', '--rebase', '--autostash', '-q']);
  const p = run('git', ['push', '-u', 'origin', 'HEAD']);
  if (!p.ok) fail('Could not push to GitHub.', p.out);
  ok('Secrets saved, and your dashboard settings pushed');
}

async function oneClick(repo) {
  step('One-click updates (optional)');
  note("With two more tokens, your dashboard's About page can update this agent with one");
  note('click: GitHub applies the update, tests it and redeploys the dashboard. Without them,');
  note('updates still work: you run  npm run update  yourself.');
  const env = parseEnv(readFileSync('.env', 'utf8'));
  const have = Boolean(env.UPDATE_TOKEN && env.CLOUDFLARE_API_TOKEN);
  if (!(await yes(have ? 'Keep one-click updates (checks the saved tokens)?' : 'Set up one-click updates now?', have))) {
    note('Skipped. Run npm run setup again any time to add them.');
    return;
  }

  say('\n  1. A GitHub token for this repository only.');
  if (!env.UPDATE_TOKEN) {
    note('Opening https://github.com/settings/personal-access-tokens/new');
    openUrl('https://github.com/settings/personal-access-tokens/new');
  }
  note('  Token name: job agent updates. Expiration: your choice (a year is fine).');
  note(`  Repository access: Only select repositories -> ${repo}`);
  note('  Repository permissions: Actions, Contents and Workflows -> Read and write.');
  note('  Press Generate token and copy it (it starts with github_pat_).');
  const gh = await askKey({ label: 'GitHub token', saved: env.UPDATE_TOKEN, check: (k) => checkGitHubToken(k, repo) });

  say('\n  2. A Cloudflare token that can redeploy your dashboard.');
  if (!env.CLOUDFLARE_API_TOKEN) {
    note('Opening https://dash.cloudflare.com/profile/api-tokens');
    openUrl('https://dash.cloudflare.com/profile/api-tokens');
  }
  note('  This is the API Tokens page of your profile (User API Tokens), not Account API Tokens:');
  note('  only a profile token can confirm the account before each deploy.');
  note('  Create Token -> "Edit Cloudflare Workers" -> Use template.');
  note('  Under Developer Platform, also set D1 to Edit.');
  note('  Account Resources: your account. Zone Resources, if shown: All zones.');
  note('  Continue to summary -> Create Token, and copy it.');
  const cf = await askKey({ label: 'Cloudflare token', saved: env.CLOUDFLARE_API_TOKEN, check: checkCloudflareToken });

  const w = wrangler(['secret', 'put', 'GITHUB_TOKEN'], { input: gh });
  if (!w.ok) fail('Could not save the GitHub token on Cloudflare.', w.out);
  for (const [k, val] of [['UPDATE_TOKEN', gh], ['CLOUDFLARE_API_TOKEN', cf]]) {
    const r = run('gh', ['secret', 'set', k, '-R', repo], { input: val });
    if (!r.ok) fail(`Could not save ${k} on GitHub.`, r.out);
  }
  writeFileSync('.env', mergeEnv(readFileSync('.env', 'utf8'), { UPDATE_TOKEN: gh, CLOUDFLARE_API_TOKEN: cf }));
  ok('One-click updates are ready: your dashboard -> About -> Check for updates');
}

async function profile(url, token) {
  step('Your profile');
  const saved = async () => {
    try {
      const r = await fetch(`${url}/api/config`, { headers: { authorization: `Bearer ${token}` } });
      return Boolean((await r.json()).profile);
    } catch { return false; }
  };
  if (await saved()) {
    ok(`Already saved. To change it later: ${url}/config`);
    return;
  }
  note('Your profile page is opening in the browser. On it:');
  note('  1. Under "Start here", write what you want in plain words: roles, places or remote,');
  note('     salary, notice period, visa situation, sectors or employers to prefer or avoid.');
  note('  2. Drop in your resume (PDF, DOCX or TXT). Every section fills itself in.');
  note('  3. Read it through, fix anything wrong, and press Save.');
  note(`\n  Dashboard password (keep it in a password manager): ${token}`);
  note(`  Page: ${url}/config\n`);
  openUrl(`${url}/config#token=${token}`);
  for (;;) {
    await ask('Press Enter once you have pressed Save');
    if (await saved()) break;
    note('No saved profile yet. Press Save on the page; if it lists something missing, add it first.');
  }
  ok('Profile saved');
}

async function firstRuns(repo) {
  step('First runs');
  for (const w of ['discover-companies.yml', 'discover.yml']) run('gh', ['workflow', 'enable', w, '-R', repo]);
  // On a re-run (say, to fix the email password) the boards are already found.
  const done = run('gh', ['run', 'list', '-R', repo, '--workflow', 'discover-companies.yml', '--status', 'success', '--limit', '1', '--json', 'databaseId']);
  if (done.ok && JSON.parse(done.out || '[]').length) {
    const n = run('gh', ['workflow', 'run', 'discover.yml', '-R', repo]);
    if (!n.ok) fail('Could not start the nightly run.', n.out);
    ok(`Company discovery already done; started a nightly run (watch it: https://github.com/${repo}/actions)`);
    return;
  }
  const start = Date.now() - 60000;
  const r = run('gh', ['workflow', 'run', 'discover-companies.yml', '-R', repo]);
  if (!r.ok) fail('Could not start the company discovery on GitHub.', r.out);
  let id = null;
  for (let i = 0; i < 20 && !id; i++) {
    await new Promise((res) => setTimeout(res, 3000));
    const l = run('gh', ['run', 'list', '-R', repo, '--workflow', 'discover-companies.yml', '--limit', '1', '--json', 'databaseId,createdAt']);
    const [run0] = l.ok ? JSON.parse(l.out) : [];
    if (run0 && Date.parse(run0.createdAt) >= start) id = String(run0.databaseId);
  }
  if (!id) fail(`Started, but could not find the run. Watch it at https://github.com/${repo}/actions`);
  note('Finding the job boards of the employers on your profile (usually 10-20 minutes).');
  note('You can close this window now: the nightly run starts by itself every night (22:37 UTC, often later).\n');
  const w = run('gh', ['run', 'watch', id, '-R', repo, '--exit-status', '--interval', '30'], { inherit: true });
  if (!w.ok) fail(`The company discovery failed. Its log: https://github.com/${repo}/actions/runs/${id}`);
  const n = run('gh', ['workflow', 'run', 'discover.yml', '-R', repo]);
  if (!n.ok) fail('Could not start the first nightly run.', n.out);
  ok('Company discovery done, and the first nightly run has started');
}

// ======================================================================
say('\nJob search agent setup. About 15 minutes of your time; answer the questions as they come.');
say('Run it again at any point: it keeps everything already done.');
await tools();
const repo = await github();
await cloudflare();
const v = await keys();
const url = await dashboard(v);
githubSecrets(repo, v, url);
await oneClick(repo);
await profile(url, v.DASH_TOKEN);
await firstRuns(repo);

say(`
━━ All set ━━
  Your first email arrives within about an hour, and then every morning.
  Dashboard:      ${url}
  Profile:        ${url}/config
  Run history:    https://github.com/${repo}/actions
  Your password:  saved in .env on this computer as DASH_TOKEN

  Not your computer? Sign out when done:  gh auth logout  and  npm run dash -- logout
`);
