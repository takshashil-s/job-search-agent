/**
 * Run wrangler only against the candidate's Cloudflare account.
 *
 *   npm run dash -- d1 create job-search-agent
 *   npm run dash -- d1 execute job-search-agent --remote --file=./schema.sql
 *   npm run dash -- secret put DASH_TOKEN
 *   npm run deploy:dash
 *
 * Why: wrangler deploys to whichever account this machine is logged in to.
 * Run on the machine of whoever set the project up, it would put the
 * candidate's dashboard -- and their resume -- in that person's account,
 * with nothing to say so. This refuses unless:
 *   1. dashboard/wrangler.toml pins a real account_id, and
 *   2. the logged-in session (OAuth login or CLOUDFLARE_API_TOKEN) can see it.
 * It also prints who is logged in, so a shared machine is obvious.
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { deployVarArgs } from './deploy-vars.mjs';

const DIR = 'dashboard';
const WRANGLER = ['--yes', 'wrangler@3'];
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const args = process.argv.slice(2);
const fail = (msg) => { console.error(`\n✖ ${msg}\n`); process.exit(1); };

if (!args.length) fail('Nothing to run. Example: npm run dash -- whoami');

const toml = readFileSync(`${DIR}/wrangler.toml`, 'utf8');
const pinned = toml.match(/^\s*account_id\s*=\s*"([^"]*)"/m)?.[1] ?? '';
const whoamiOnly = args[0] === 'whoami' || args[0] === 'login' || args[0] === 'logout';

if (!whoamiOnly && !/^[0-9a-f]{32}$/.test(pinned)) {
  fail(`dashboard/wrangler.toml has no real account_id (found "${pinned || 'nothing'}").
  Set it to the CANDIDATE's Cloudflare account ID first:
    1. npm run dash -- logout          (drop any other login on this machine)
    2. npm run dash -- login           (sign in AS THE CANDIDATE)
    3. npm run dash -- whoami          (copy their Account ID)
    4. paste it into dashboard/wrangler.toml as account_id`);
}

// On Windows npx is a .cmd and needs a shell; one quoted command line keeps
// Node from warning about shell + separate arguments.
const quote = (a) => {
  if (/^[\w./:=@-]+$/.test(a)) return a;
  // Only this project's own arguments pass through here; refuse any that
  // cmd.exe could reinterpret rather than trying to escape them.
  if (/["%!^&|<>\r\n\\]/.test(a)) throw new Error(`Refusing to pass ${JSON.stringify(a)} through the Windows shell.`);
  return `"${a}"`;
};
const WIN = process.platform === 'win32';
const run = (a, capture) => spawnSync(WIN ? [npx, ...WRANGLER, ...a].map(quote).join(' ') : npx,
  WIN ? [] : [...WRANGLER, ...a], {
  cwd: DIR, encoding: 'utf8', shell: WIN,
  stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
});

if (!whoamiOnly) {
  const who = run(['whoami'], true);
  const out = `${who.stdout ?? ''}${who.stderr ?? ''}`;
  const login = out.match(/associated with the email (\S+?)\.?(?:\s|$)/)?.[1]
    ?? (out.includes('API Token') ? 'an API token' : null);
  if (!login) fail('Not logged in to Cloudflare. Run: npm run dash -- login (as the candidate).');

  const visible = [...out.matchAll(/\b([0-9a-f]{32})\b/g)].map((m) => m[1]);
  if (!visible.includes(pinned)) {
    fail(`The logged-in Cloudflare user (${login}) cannot see account ${pinned}.
  This machine is logged in to a different Cloudflare account.
  Run: npm run dash -- logout, then npm run dash -- login as the candidate.`);
  }
  console.log(`Cloudflare: ${login} -> account ${pinned} (pinned in wrangler.toml)\n`);
}

// A deploy stamps the template version and repo in, for the About page.
const finalArgs = args[0] === 'deploy' ? [...args, ...deployVarArgs(process.cwd())] : args;
process.exit(run(finalArgs, false).status ?? 1);
