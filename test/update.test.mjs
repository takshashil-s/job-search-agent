/**
 * scripts/update-lib.mjs -- what a template update writes, keeps, merges and
 * removes. A copy's own settings must survive every update.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { planUpdate, mergeToml, mergePackage, summary, repoOf, KEEP, TEMPLATE,
  VERSION_RE, compareVersions, latestRelease, nextVersion, releaseMovesForward } from '../scripts/update-lib.mjs';
import { suite } from './helpers.mjs';

const t = suite('update: bringing a copy up to date with the template');
const B = (s) => Buffer.from(s);

const templateToml = `name = "job-search-agent"
main = "src/worker.js"
account_id = "REPLACE_WITH_CANDIDATE_ACCOUNT_ID"
[[d1_databases]]
binding = "DB"
database_name = "job-search-agent"
database_id = "REPLACE_WITH_ID_FROM_d1_create"
[triggers]
crons = ["13 4 * * *", "0 12 * * *"]
`;
const mineToml = `name = "job-agent-candidate"
main = "src/worker.js"
account_id = "5f3d17058261a2fb2fb6f1eb81c50a88"
[[d1_databases]]
binding = "DB"
database_name = "job-agent-candidate"
database_id = "bab85dbf-2a84-4c21-b8c3-eeacce959613"
[triggers]
crons = ["13 4 * * *"]
`;

t.section('wrangler.toml');
const merged = mergeToml(templateToml, mineToml);
t.ok('keeps the dashboard name', merged.includes('name = "job-agent-candidate"'));
t.ok('keeps the Cloudflare account', merged.includes('account_id = "5f3d17058261a2fb2fb6f1eb81c50a88"'));
t.ok('keeps the database', merged.includes('database_name = "job-agent-candidate"') && merged.includes('bab85dbf-2a84-4c21-b8c3-eeacce959613'));
t.ok('takes a new setting from the template', merged.includes('"0 12 * * *"'));
t.ok('no placeholder survives', !/REPLACE_WITH/.test(merged));
t.is('name is not confused with database_name', merged.match(/^name = "(.+)"/m)[1], 'job-agent-candidate');

t.section('package.json');
const pkg = JSON.parse(mergePackage(JSON.stringify({ name: 'job-search-agent', scripts: { update: 'x', test: 'y' } }),
  JSON.stringify({ name: 'my-agent', scripts: { test: 'old' } })));
t.is('keeps the copy\'s name', pkg.name, 'my-agent');
t.eq('takes the template\'s scripts', pkg.scripts, { update: 'x', test: 'y' });
t.is('a broken local file is replaced', JSON.parse(mergePackage('{"name":"job-search-agent"}', '{oops')).name, 'job-search-agent');

t.section('planning');
const template = new Map([
  ['src/a.js', B('new a')], ['src/same.js', B('same')], ['src/new.js', B('brand new')],
  ['companies.generated.json', B('{"greenhouse":[]}')], ['dashboard/wrangler.toml', B(templateToml)],
  ['.github/workflows/discover.yml', B('new workflow')],
]);
const disk = {
  'src/a.js': B('old a'), 'src/same.js': B('same'), 'companies.generated.json': B('{"greenhouse":["acme"]}'),
  'dashboard/wrangler.toml': B(mineToml), '.github/workflows/discover.yml': B('old workflow'),
  'src/gone.js': B('the template deleted this'), 'src/mine.js': B('the user added this'),
};
const local = (p) => disk[p] ?? null;
const plan = planUpdate({ template, local, previous: ['src/a.js', 'src/same.js', 'src/gone.js', 'companies.generated.json'] });
t.ok('a changed file is written', plan.writes.get('src/a.js')?.toString() === 'new a');
t.ok('a new file is written', plan.writes.has('src/new.js'));
t.ok('an unchanged file is left alone', !plan.writes.has('src/same.js'));
t.ok('the discovered boards are kept', !plan.writes.has('companies.generated.json'));
t.ok('wrangler.toml is merged, keeping the IDs', plan.writes.get('dashboard/wrangler.toml')?.toString().includes('bab85dbf'));
t.eq('a file the template deleted is removed', plan.removes, ['src/gone.js']);
t.ok('a file the user added is never removed', !plan.removes.includes('src/mine.js'));
t.ok('workflows are updated by npm run update', plan.writes.has('.github/workflows/discover.yml'));
t.eq('nothing is skipped locally', plan.skipped, []);

const ci = planUpdate({ template, local, previous: [], ci: true });
t.ok('the weekly pull request leaves workflows out', !ci.writes.has('.github/workflows/discover.yml'));
t.eq('and lists them', ci.skipped, ['.github/workflows/discover.yml']);
t.eq('a first update removes nothing', ci.removes, []);
t.ok('the kept files', ['companies.json', 'companies.generated.json', 'enterprise-seed.json'].every((p) => KEEP.has(p)));

const same = planUpdate({ template: new Map([['x', B('1')]]), local: () => B('1'), previous: ['x'] });
t.ok('already up to date: nothing to do', same.writes.size === 0 && same.removes.length === 0);

t.section('pull request text and remotes');
const text = summary({ sha: 'abcdef1234567', writes: ['src/a.js'], removes: ['src/gone.js'], skipped: ['.github/workflows/discover.yml'] });
t.ok('links the template commit', text.includes(`github.com/${TEMPLATE}/commit/abcdef1234567`));
t.ok('lists changes, removals and skipped workflows', text.includes('`src/a.js`') && text.includes('`src/gone.js`') && text.includes('npm run update'));
t.ok('says the settings are kept', /employer lists, discovered job boards and Cloudflare settings are kept/.test(text));
t.is('remote', repoOf('https://github.com/someone/job-search-agent.git'), 'someone/job-search-agent');
const released = summary({ sha: 'abcdef1234567', version: 'v1.3.0', writes: ['src/a.js'], removes: [], skipped: [] });
t.ok('a release update names the version', released.includes('[v1.3.0]'));
t.ok('and links its release notes', released.includes(`github.com/${TEMPLATE}/releases/tag/v1.3.0`));

t.section('releases');
// Real `git ls-remote --tags --refs` output: hash, a tab, the ref.
const lsRemote = [
  'a1\trefs/tags/v1.2.0', 'b2\trefs/tags/v1.10.0', 'c3\trefs/tags/v1.9.4',
  'd4\trefs/tags/v2.0.0-beta', 'e5\trefs/tags/nightly', 'f6\trefs/tags/1.11.0',
].join('\n');
t.is('the newest release wins by number, not text (v1.10 > v1.9)', latestRelease(lsRemote), 'v1.10.0');
t.is('a pre-release is never offered to copies', latestRelease('a\trefs/tags/v2.0.0-beta'), null);
t.is('no release yet: null, so the update falls back to main', latestRelease(''), null);
t.is('a release sorts above an older one', compareVersions('v1.2.10', 'v1.2.9') > 0, true);
t.is('the first release is v1.0.0', nextVersion(null, 'fix'), 'v1.0.0');
t.is('a fix bumps the last number', nextVersion('v1.2.3', 'fix'), 'v1.2.4');
t.is('a feature bumps the middle and resets the last', nextVersion('v1.2.3', 'feature'), 'v1.3.0');
t.is('a breaking change bumps the first', nextVersion('v1.2.3', 'breaking'), 'v2.0.0');
t.ok('an unknown kind of change is refused', (() => { try { nextVersion('v1.0.0', 'major'); return false; } catch { return true; } })());
t.ok('a version is a plain vX.Y.Z', VERSION_RE.test('v1.2.3') && !VERSION_RE.test('v1.2') && !VERSION_RE.test('1.2.3'));

const upd = readFileSync('scripts/update.mjs', 'utf8');
t.ok('npm run update installs the newest release', /latestRelease\(git\('ls-remote', '--tags', '--refs'/.test(upd) && upd.includes('refs/tags/${release}'));
t.ok('and records it in .template-version', /version: release/.test(upd));

t.section('the release workflow');
const rel = readFileSync('.github/workflows/release.yml', 'utf8');
t.ok('runs only in the template, only from main',
  rel.includes(`github.repository == '${TEMPLATE}'`) && rel.includes("github.ref == 'refs/heads/main'"));
t.ok('is started by hand with a choice of fix, feature or breaking',
  /workflow_dispatch:/.test(rel) && /type: choice/.test(rel) && ['fix', 'feature', 'breaking'].every((c) => rel.includes(`- ${c}`)));
t.ok('tests before it releases', rel.indexOf('npm test') > 0 && rel.indexOf('npm test') < rel.indexOf('gh release create'));
t.ok('generates the release notes', /gh release create[^\n]*--generate-notes/.test(rel));

t.section('workflow inputs never reach a script as text');
// `${{ inputs.x }}` inside run: is pasted into the script before the shell
// parses it, so a crafted value runs as code. Inputs may only be env values.
for (const f of readdirSync('.github/workflows').filter((n) => n.endsWith('.yml'))) {
  const bad = readFileSync(`.github/workflows/${f}`, 'utf8').split('\n')
    .filter((line) => /\$\{\{\s*(inputs|github\.event\.inputs)\./.test(line) && !/^\s+[A-Z_]+: \$\{\{/.test(line));
  t.eq(`${f}: inputs only as env values`, bad, []);
}

t.section('the template has no candidate');
for (const f of ['discover.yml', 'discover-companies.yml']) {
  t.ok(`${f} does not run in the template`, readFileSync(`.github/workflows/${f}`, 'utf8').includes(`github.repository != '${TEMPLATE}'`));
}

t.section('the weekly workflow');
const wf = readFileSync('.github/workflows/template-update.yml', 'utf8');
t.ok('never runs in the template itself', wf.includes(`github.repository != '${TEMPLATE}'`));
t.ok('may push a branch and open a pull request', /contents: write/.test(wf) && /pull-requests: write/.test(wf));
t.ok('a failing update opens no pull request', /tests != 'pass'[\s\S]*exit 1/.test(wf) && /tests == 'pass'/.test(wf));
t.ok('falls back to an issue when pull requests are not allowed', /gh issue create/.test(wf));


t.section('never moving a copy backwards');
// History: r1 (v1.0.0) <- m2 <- m3 (main). A copy can be on any of them.
const history = ['r1', 'm2', 'm3'];
const isAncestor = (a, b) => history.indexOf(a) >= 0 && history.indexOf(b) >= 0 && history.indexOf(a) <= history.indexOf(b);
t.ok('a copy made from main after the release is not moved back',
  !releaseMovesForward({ releaseSha: 'r1', current: 'm3', isAncestor }));
t.ok('nor one updated from main before releases existed, if that commit is newer',
  !releaseMovesForward({ releaseSha: 'r1', current: 'm2', isAncestor }));
t.ok('a copy older than the release gets it',
  releaseMovesForward({ releaseSha: 'm2', current: 'r1', isAncestor }));
t.ok('a copy already on the release: the plan decides (normally nothing to do)',
  releaseMovesForward({ releaseSha: 'r1', current: 'r1', isAncestor }));
t.ok('an unknown position (an old or hand-edited copy) gets the release',
  releaseMovesForward({ releaseSha: 'r1', current: null, isAncestor }));
t.ok('a commit outside the fetched history counts as older, so the release installs',
  releaseMovesForward({ releaseSha: 'r1', current: 'very-old', isAncestor }));

t.done();
