/**
 * npm run update -- bring this copy up to date with the job-search-agent template.
 * It installs the template's newest release (a vX.Y.Z tag), or its main branch
 * while the template has no release yet.
 *
 *   npm run update               download, keep your settings, test, commit, push, redeploy
 *   npm run update -- --check    only say whether an update is available
 *   npm run update -- --no-deploy
 *
 * Also run with --ci by .github/workflows/template-update.yml (weekly pull
 * request) and update-now.yml (the dashboard's Update now button): it applies
 * and tests the update, leaving committing to the workflow. Workflow files are
 * skipped unless --workflows says the token may change them.
 *
 * A failed test undoes every change, so a broken update never lands.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEMPLATE, VERSION_FILE, latestRelease, planUpdate, releaseMovesForward, repoOf, summary } from './update-lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const argv = process.argv.slice(2);
const has = (f) => argv.includes(`--${f}`);
const arg = (f) => { const i = argv.indexOf(`--${f}`); return i < 0 ? null : argv[i + 1]; };
const CI = has('ci');
// With a token allowed to change workflow files (the Update now workflow's
// UPDATE_TOKEN), CI mode includes them too.
const WORKFLOWS = has('workflows');
const WIN = process.platform === 'win32';

const say = (s = '') => console.log(s);
function stop(msg) { console.error(`\n✖ ${msg}\n`); process.exit(1); }
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitBuf = (...a) => execFileSync('git', a, { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const quote = (a) => {
  if (/^[\w./:=@-]+$/.test(a)) return a;
  // Only this project's own arguments pass through here; refuse any that
  // cmd.exe could reinterpret rather than trying to escape them.
  if (/["%!^&|<>\r\n\\]/.test(a)) throw new Error(`Refusing to pass ${JSON.stringify(a)} through the Windows shell.`);
  return `"${a}"`;
};
function npm(args) {
  const r = spawnSync(WIN ? ['npm', ...args].map(quote).join(' ') : 'npm', WIN ? [] : args,
    { shell: WIN, stdio: CI ? 'inherit' : 'pipe', encoding: 'utf8', env: { ...process.env, ONNXRUNTIME_NODE_INSTALL: 'skip' } });
  return r.status === 0;
}
const runTests = () => spawnSync(process.execPath, ['test/run-all.mjs'], { stdio: CI ? 'inherit' : 'pipe', encoding: 'utf8' });

if (repoOf(git('remote', 'get-url', 'origin')) === TEMPLATE) stop('This is the template itself; there is nothing to update from.');

if (!CI) {
  if (git('status', '--porcelain')) stop('You have changes that are not committed. Commit them (or set them aside with git stash), then run npm run update again.');
  try { git('pull', '--rebase', '-q'); } catch (e) { stop(`Could not get the latest from your repository first: ${e.stderr || e.message}`); }
}

// The newest release, never work in progress on main. Until the template has
// published its first release there is nothing else to take, so main it is.
const SOURCE = `https://github.com/${TEMPLATE}.git`;
let release = null;
try { release = latestRelease(git('ls-remote', '--tags', '--refs', SOURCE)); } catch (e) { stop(`Could not reach the template: ${e.stderr || e.message}`); }
say(release ? `Fetching ${TEMPLATE} ${release}...` : `Fetching the latest ${TEMPLATE} (it has no release yet, so its main branch)...`);
try { git('fetch', '--depth', '1', '-q', SOURCE, release ? `refs/tags/${release}` : 'main'); } catch (e) { stop(`Could not download the template: ${e.stderr || e.message}`); }
// ^{commit}: a tag may be an annotated tag object rather than the commit itself.
const sha = git('rev-parse', 'FETCH_HEAD^{commit}');
const label = release ?? sha.slice(0, 7);
const files = git('ls-tree', '-r', '--name-only', sha).split('\n').filter(Boolean);
const template = new Map(files.map((p) => [p, gitBuf('show', `${sha}:${p}`)]));

const previous = existsSync(VERSION_FILE) ? JSON.parse(readFileSync(VERSION_FILE, 'utf8')) : null;
const local = (p) => (existsSync(p) ? readFileSync(p) : null);

// Never move a copy backwards. One made from main after the latest release,
// or updated from main before releases existed, is already newer than it.
if (release) {
  let mainSha = null;
  try {
    git('fetch', '--depth', '500', '-q', SOURCE, 'main');
    mainSha = git('rev-parse', 'FETCH_HEAD^{commit}');
  } catch { /* without main's history the release installs as before */ }
  const treeAt = (rev) => new Map(git('ls-tree', '-r', '--name-only', rev).split('\n').filter(Boolean).map((p) => [p, gitBuf('show', `${rev}:${p}`)]));
  // A fresh copy has no .template-version; if it matches main exactly, it is on main.
  let current = previous?.sha ?? null;
  if (!current && mainSha) {
    const atMain = planUpdate({ template: treeAt(mainSha), local, previous: [] });
    if (!atMain.writes.size && !atMain.removes.length) current = mainSha;
  }
  const isAncestor = (a, b) => {
    try { execFileSync('git', ['merge-base', '--is-ancestor', a, b], { stdio: 'ignore' }); return true; } catch { return false; }
  };
  if (!releaseMovesForward({ releaseSha: sha, current, isAncestor })) {
    say(`This copy (template ${current.slice(0, 7)}) is newer than the latest release, ${release}. Nothing to install.`);
    if (CI && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'changed=false\n');
    if (!CI && !previous) {
      const atFiles = git('ls-tree', '-r', '--name-only', current).split('\n').filter(Boolean);
      writeFileSync(VERSION_FILE, `${JSON.stringify({ template: TEMPLATE, version: null, sha: current, updatedAt: new Date().toISOString(), files: atFiles }, null, 2)}\n`);
      git('add', VERSION_FILE); git('commit', '-q', '-m', `Record the job-search-agent template version (${current.slice(0, 7)})`); git('push', '-q');
    }
    process.exit(0);
  }
}
const { writes, removes, skipped } = planUpdate({ template, local, previous: previous?.files ?? [], ci: CI && !WORKFLOWS });
const versionText = `${JSON.stringify({ template: TEMPLATE, version: release, sha, updatedAt: new Date().toISOString(), files }, null, 2)}\n`;
const versionChanged = previous?.sha !== sha || (previous?.version ?? null) !== release;

if (!writes.size && !removes.length) {
  say(`Already up to date with ${TEMPLATE} (${label}).`);
  if (CI && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'changed=false\n');
  if (versionChanged && !CI) { writeFileSync(VERSION_FILE, versionText); git('add', VERSION_FILE); git('commit', '-q', '-m', `Record the job-search-agent template version (${label})`); git('push', '-q'); }
  process.exit(0);
}

say(`${writes.size} file(s) to update, ${removes.length} to remove${skipped.length ? `, ${skipped.length} workflow file(s) left for npm run update` : ''}:`);
for (const p of writes.keys()) say(`  ~ ${p}`);
for (const p of removes) say(`  - ${p}`);
if (has('check')) process.exit(0);

// Apply, remembering what was there so a failure can put it back.
const before = new Map([...writes.keys(), ...removes, VERSION_FILE].map((p) => [p, local(p)]));
for (const [p, buf] of writes) { mkdirSync(dirname(p) || '.', { recursive: true }); writeFileSync(p, buf); }
for (const p of removes) rmSync(p, { force: true });
writeFileSync(VERSION_FILE, versionText);
const undo = () => {
  for (const [p, buf] of before) { if (buf === null) rmSync(p, { force: true }); else { mkdirSync(dirname(p) || '.', { recursive: true }); writeFileSync(p, buf); } }
};

const depsChanged = writes.has('package-lock.json') || writes.has('package.json');
if (depsChanged) {
  say('Installing updated packages...');
  if (!npm(['ci', '--no-audit', '--no-fund'])) { if (!CI) { undo(); npm(['ci', '--no-audit', '--no-fund']); } stop('Installing the updated packages failed; nothing was changed.'); }
}

say('Running the tests...');
const t = runTests();
const testsPassed = t.status === 0;
if (CI) {
  // `short` names the update in the workflows' commit and pull request titles.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=true\nshort=${label}\ntests=${testsPassed ? 'pass' : 'fail'}\n`);
  const out = arg('summary');
  if (out) writeFileSync(out, summary({ sha, version: release, writes: [...writes.keys()], removes, skipped, testsPassed }));
  say(testsPassed ? 'Tests pass.' : 'Tests FAILED; no pull request will be opened.');
  process.exit(0);
}
if (!testsPassed) {
  undo();
  if (depsChanged) npm(['ci', '--no-audit', '--no-fund']);
  console.error(`${t.stdout ?? ''}${t.stderr ?? ''}`.trim().split('\n').slice(-12).join('\n'));
  stop('The tests failed with the update, so it was undone; your copy is exactly as it was. Please report this on the template repository.');
}

git('add', '-A');
try {
  execFileSync('git', ['commit', '-q', '-m', `Update from the job-search-agent template (${label})`], { stdio: 'pipe' });
  git('push', '-q');
} catch (e) { stop(`The update is in place and tested, but committing or pushing failed: ${e.stderr || e.message}`); }
say(`✓ Updated to ${TEMPLATE} ${label} and pushed. The nightly run uses it from tonight.`);
if (release) say(`  What is new: https://github.com/${TEMPLATE}/releases/tag/${release}`);

const dashboardChanged = [...writes.keys(), ...removes].some((p) => p.startsWith('dashboard/'));
if (dashboardChanged && !has('no-deploy')) {
  say('\nRedeploying your dashboard...');
  const d = spawnSync(process.execPath, ['scripts/wrangler-safe.mjs', 'deploy'], { stdio: 'inherit' });
  if (d.status === 0) say('✓ Dashboard redeployed.');
  else say('The dashboard was not redeployed (see above). Log in with npm run dash -- login, then run npm run deploy:dash.');
} else if (dashboardChanged) {
  say('Dashboard code changed: run npm run deploy:dash to redeploy it.');
}
