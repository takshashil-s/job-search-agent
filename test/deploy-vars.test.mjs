/**
 * scripts/deploy-vars.mjs -- what a dashboard deploy stamps in for the About
 * page, and the Update now workflow's safety rules.
 */
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deployVars, deployVarArgs } from '../scripts/deploy-vars.mjs';
import { suite } from './helpers.mjs';

const t = suite('deploy stamp and the Update now workflow');
const now = new Date('2026-11-27T10:00:00Z');

t.section('stamping the version');
const dir = mkdtempSync(join(tmpdir(), 'stamp-'));
try {
  t.eq('outside a repository, only the time', deployVars(dir, now), { DEPLOYED_AT: '2026-11-27T10:00:00.000Z' });
  writeFileSync(join(dir, '.template-version'), JSON.stringify({ sha: 'abcdef1234567890abcdef1234567890abcdef12' }));
  t.is('the template version comes from .template-version', deployVars(dir, now).TEMPLATE_SHA, 'abcdef1234567890abcdef1234567890abcdef12');
  writeFileSync(join(dir, '.template-version'), JSON.stringify({ sha: 'abcdef1234567890abcdef1234567890abcdef12', version: 'v1.3.0' }));
  t.is('and the release it came from', deployVars(dir, now).TEMPLATE_VERSION, 'v1.3.0');
  writeFileSync(join(dir, '.template-version'), JSON.stringify({ sha: 'abcdef1234567890abcdef1234567890abcdef12', version: 'v1; rm -rf /' }));
  t.is('a version that is not vX.Y.Z is ignored', deployVars(dir, now).TEMPLATE_VERSION, undefined);
  writeFileSync(join(dir, '.template-version'), JSON.stringify({ sha: 'abcdef1234567890abcdef1234567890abcdef12', version: null }));
  t.is('a copy updated from main has no release', deployVars(dir, now).TEMPLATE_VERSION, undefined);
  writeFileSync(join(dir, '.template-version'), JSON.stringify({ sha: 'not a sha; rm -rf /' }));
  t.is('anything that is not a commit id is ignored', deployVars(dir, now).TEMPLATE_SHA, undefined);
  writeFileSync(join(dir, '.template-version'), '{broken');
  t.is('an unreadable file is ignored', deployVars(dir, now).TEMPLATE_SHA, undefined);
} finally { rmSync(dir, { recursive: true, force: true }); }
const here = deployVars(process.cwd(), now);
t.ok('in this repository: the commit', /^[0-9a-f]{40}$/.test(here.APP_COMMIT ?? ''));
t.ok('and owner/name from the GitHub remote', /^[\w.-]+\/[\w.-]+$/.test(here.GITHUB_REPO ?? ''));
const args = deployVarArgs(process.cwd(), now);
t.ok('as wrangler --var KEY:VALUE pairs', args.length % 2 === 0 && args.filter((a, i) => i % 2 === 0).every((a) => a === '--var'));
t.ok('with no spaces to break the command line', args.every((a) => !/\s/.test(a)));

t.section('the Update now workflow');
const wf = readFileSync('.github/workflows/update-now.yml', 'utf8');
t.ok('only started by hand or by the dashboard', /on:\s*\n\s*workflow_dispatch:/.test(wf) && !/schedule:/.test(wf));
t.ok('never runs in the template itself', wf.includes("github.repository != 'takshashil-s/job-search-agent'"));
t.ok('pushes only when the tests pass', /Commit and push\s+if: [^\n]*tests == 'pass'/.test(wf));
t.ok('a failing update stops the run', /tests != 'pass'[\s\S]*?exit 1/.test(wf));
t.ok('redeploys only with a Cloudflare token, through the account guard',
  /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/.test(wf) && /scripts\/wrangler-safe\.mjs deploy/.test(wf));
t.ok('includes workflow files only with the repository token', /UPDATE_TOKEN != ''/.test(wf) && /--workflows/.test(wf));
// The code can be current while the dashboard is not (an update pushed from a
// computer signed in to another Cloudflare account). Update now must still
// redeploy then, or the dashboard never catches up however often it is pressed.
t.ok('checks whether the dashboard is behind when there is nothing to apply',
  /Is the dashboard behind\?\s+id: live\s+if: steps\.apply\.outputs\.changed != 'true'/.test(wf));
t.ok('by comparing the template the dashboard runs with this copy\'s',
  wf.includes('/api/about') && wf.includes('templateSha') && wf.includes('.template-version'));
t.ok('redeploys after a passing update, or when the dashboard is behind',
  wf.includes("Redeploy the dashboard\n        if: (steps.apply.outputs.changed == 'true' && steps.apply.outputs.tests == 'pass') || steps.live.outputs.behind == 'true'"));

t.done();
