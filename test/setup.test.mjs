/**
 * scripts/setup-lib.mjs -- reading wrangler/gh output and editing config for
 * `npm run setup`. The sample outputs are real ones, from a first setup on a
 * brand-new Cloudflare account.
 */
import { readFileSync } from 'node:fs';
import {
  parseWhoami, parseD1Id, findD1, parseDeployUrl, needsSubdomain, needsEmailVerify,
  repoFromRemote, tomlValue, setTomlValue, isAccountId, isUuid, parseEnv, mergeEnv,
  cleanAppPassword, looksLikeAppPassword, looksLikeEmail, noreplyEmail,
} from '../scripts/setup-lib.mjs';
import { suite } from './helpers.mjs';

const t = suite('setup: reading CLI output and editing config');
const BANNER = '\x1b[33m▲ \x1b[43;33m[\x1b[43;30mWARNING\x1b[43;33m]\x1b[0m \x1b[1mThe version of Wrangler you are using is now out-of-date.\x1b[0m\n';

t.section('wrangler whoami');
const who = parseWhoami(`${BANNER}
👋 You are logged in with an OAuth Token, associated with the email someone@example.com.
┌──────────────────────────────────┬──────────────────────────────────┐
│ Account Name                     │ Account ID                       │
├──────────────────────────────────┼──────────────────────────────────┤
│ Someone@example.com's Account    │ a1b2c3d4e5f60718293a4b5c6d7e8f90 │
├──────────────────────────────────┼──────────────────────────────────┤
│ Team Account                     │ 0123456789abcdef0123456789abcdef │
└──────────────────────────────────┴──────────────────────────────────┘`);
t.is('email', who.email, 'someone@example.com');
t.eq('every account, header row skipped', who.accounts, [
  { name: "Someone@example.com's Account", id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' },
  { name: 'Team Account', id: '0123456789abcdef0123456789abcdef' },
]);
t.is('logged out is null', parseWhoami('You are not authenticated. Please run `wrangler login`.'), null);
t.is('empty output is null', parseWhoami(''), null);

t.section('d1');
t.is('id from d1 create', parseD1Id(`✅ Successfully created DB 'job-search-agent' in region APAC
[[d1_databases]]
binding = "DB"
database_name = "job-search-agent"
database_id = "0f0e0d0c-0b0a-4908-8706-050403020100"`), '0f0e0d0c-0b0a-4908-8706-050403020100');
t.is('nothing to find', parseD1Id('✘ [ERROR] A request to the Cloudflare API failed.'), null);
const list = `${BANNER}[\n  {"uuid": "0f0e0d0c-0b0a-4908-8706-050403020100", "name": "job-search-agent"},\n  {"uuid": "11111111-2222-3333-4444-555555555555", "name": "other"}\n]\n`;
t.is('found by name, past the colour-coded [WARNING] banner', findD1(list, 'job-search-agent'), '0f0e0d0c-0b0a-4908-8706-050403020100');
t.is('absent name', findD1(list, 'nope'), null);
t.is('empty list', findD1('[]', 'job-search-agent'), null);
t.is('not JSON', findD1('✘ [ERROR] Not logged in', 'job-search-agent'), null);

t.section('deploy');
const noSub = `Uploaded job-search-agent (3.15 sec)
▲ [WARNING] You need to register a workers.dev subdomain before publishing to workers.dev
? Would you like to register a workers.dev subdomain now?
🤖 Using fallback value in non-interactive context: no
✘ [ERROR] You can either deploy your worker to one or more routes by specifying them in your wrangler.toml file, or register a workers.dev subdomain here:
  https://dash.cloudflare.com/a1b2c3d4e5f60718293a4b5c6d7e8f90/workers/onboarding`;
t.ok('spots the missing subdomain', needsSubdomain(noSub));
t.is('a dash.cloudflare.com link is not the dashboard address', parseDeployUrl(noSub), null);
const deployed = `Uploaded job-search-agent (2.81 sec)
Deployed job-search-agent triggers (0.95 sec)
  https://job-search-agent.someone.workers.dev
  schedule: 13 4 * * *`;
t.is('the address', parseDeployUrl(deployed), 'https://job-search-agent.someone.workers.dev');
t.ok('no subdomain problem once deployed', !needsSubdomain(deployed));
t.ok('email verification', needsEmailVerify('✘ [ERROR] You need to verify your email address to use Workers.'));
t.ok('no false alarm', !needsEmailVerify(deployed));

t.section('git remotes');
t.is('https', repoFromRemote('https://github.com/someone/job-search-agent.git\n'), 'someone/job-search-agent');
t.is('https, no .git', repoFromRemote('https://github.com/someone/job-search-agent'), 'someone/job-search-agent');
t.is('ssh', repoFromRemote('git@github.com:someone/my-agent.git'), 'someone/my-agent');
t.is('no remote', repoFromRemote(''), null);
t.is('not GitHub', repoFromRemote('https://gitlab.com/a/b.git'), null);

t.section('wrangler.toml');
// A sample, not the real file: setup commits the user's own IDs into it, and a
// test that expected the placeholders failed every nightly run from then on.
const toml = `name = "job-search-agent"
main = "src/worker.js"
# comment
account_id = "REPLACE_WITH_CANDIDATE_ACCOUNT_ID"

[[d1_databases]]
binding = "DB"
database_name = "job-search-agent"
database_id = "REPLACE_WITH_ID_FROM_d1_create"
`;
const real = readFileSync('dashboard/wrangler.toml', 'utf8');
t.ok('the real wrangler.toml has every key setup edits, placeholder or not',
  ['account_id', 'database_id', 'database_name'].every((k) => tomlValue(real, k) !== null));
t.is('the template ships the account placeholder', tomlValue(toml, 'account_id'), 'REPLACE_WITH_CANDIDATE_ACCOUNT_ID');
t.is('and the database placeholder', tomlValue(toml, 'database_id'), 'REPLACE_WITH_ID_FROM_d1_create');
t.is('database name', tomlValue(toml, 'database_name'), 'job-search-agent');
const set = setTomlValue(setTomlValue(toml, 'account_id', 'a1b2c3d4e5f60718293a4b5c6d7e8f90'),
  'database_id', '0f0e0d0c-0b0a-4908-8706-050403020100');
t.is('account set', tomlValue(set, 'account_id'), 'a1b2c3d4e5f60718293a4b5c6d7e8f90');
t.is('database set', tomlValue(set, 'database_id'), '0f0e0d0c-0b0a-4908-8706-050403020100');
t.is('only those two lines change', set.split('\n').filter((l, i) => l !== toml.split('\n')[i]).length, 2);
t.is('database_name is not mistaken for database_id', tomlValue(set, 'database_name'), 'job-search-agent');
t.throws('a missing key is an error, not a silent no-op', () => setTomlValue('name = "x"', 'account_id', 'y'));
t.ok('placeholder is not an account id', !isAccountId('REPLACE_WITH_CANDIDATE_ACCOUNT_ID'));
t.ok('real account id', isAccountId('a1b2c3d4e5f60718293a4b5c6d7e8f90'));
t.ok('uuid', isUuid('0f0e0d0c-0b0a-4908-8706-050403020100') && !isUuid('REPLACE_WITH_ID_FROM_d1_create'));

t.section('.env');
const example = readFileSync('.env.example', 'utf8');
const merged = mergeEnv(example, { GEMINI_API_KEY: 'AIzaKey', SMTP_USER: 'a@b.co', DASH_URL: 'https://x.workers.dev' });
const env = parseEnv(merged);
t.is('fills an empty key in place', env.GEMINI_API_KEY, 'AIzaKey');
t.is('and another', env.SMTP_USER, 'a@b.co');
t.ok('keeps the comments', merged.includes('# Google AI Studio'));
t.is('no duplicate line', merged.match(/^GEMINI_API_KEY=/gm).length, 1);
t.is('a key not in the file is appended', parseEnv(mergeEnv('A=1\n', { B: '2' })).B, '2');
t.is('null leaves a key alone', parseEnv(mergeEnv('A=1\n', { A: null })).A, '1');
t.is('re-merging changes nothing', mergeEnv(merged, { GEMINI_API_KEY: 'AIzaKey' }), merged);
t.eq('quotes stripped, comments ignored', parseEnv('# c\nA="x y"\nB=\'z\'\nC=\n'), { A: 'x y', B: 'z', C: '' });

t.section('input checks');
t.is('app password spaces removed', cleanAppPassword(' abcd efgh ijkl mnop '), 'abcdefghijklmnop');
t.ok('16 letters is an app password', looksLikeAppPassword('abcd efgh ijkl mnop'));
t.ok('a normal password is not', !looksLikeAppPassword('hunter2!'));
t.ok('email', looksLikeEmail('someone@gmail.com') && !looksLikeEmail('someone') && !looksLikeEmail(''));
t.is('private commit address', noreplyEmail('123', 'someone'), '123+someone@users.noreply.github.com');

t.done();
