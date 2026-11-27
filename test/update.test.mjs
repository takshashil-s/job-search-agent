/**
 * scripts/update-lib.mjs -- what a template update writes, keeps, merges and
 * removes. A copy's own settings must survive every update.
 */
import { readFileSync } from 'node:fs';
import { planUpdate, mergeToml, mergePackage, summary, repoOf, KEEP, TEMPLATE } from '../scripts/update-lib.mjs';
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

t.section('the weekly workflow');
const wf = readFileSync('.github/workflows/template-update.yml', 'utf8');
t.ok('never runs in the template itself', wf.includes(`github.repository != '${TEMPLATE}'`));
t.ok('may push a branch and open a pull request', /contents: write/.test(wf) && /pull-requests: write/.test(wf));
t.ok('a failing update opens no pull request', /tests != 'pass'[\s\S]*exit 1/.test(wf) && /tests == 'pass'/.test(wf));
t.ok('falls back to an issue when pull requests are not allowed', /gh issue create/.test(wf));

t.done();
