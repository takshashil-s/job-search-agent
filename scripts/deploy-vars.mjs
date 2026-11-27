/**
 * What a dashboard deploy stamps into the Worker as plain variables, so its
 * About page can say which template version it runs and whether that is the
 * latest: TEMPLATE_SHA and TEMPLATE_VERSION (from .template-version),
 * APP_COMMIT, GITHUB_REPO, DEPLOYED_AT. Used by scripts/wrangler-safe.mjs and scripts/setup.mjs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { VERSION_RE } from './update-lib.mjs';

const git = (root, ...a) => {
  try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
};

/** The values, each only when known. */
export function deployVars(root, now = new Date()) {
  const vars = { DEPLOYED_AT: now.toISOString() };
  const file = join(root, '.template-version');
  if (existsSync(file)) {
    try {
      const { sha, version } = JSON.parse(readFileSync(file, 'utf8'));
      if (/^[0-9a-f]{7,40}$/.test(sha ?? '')) vars.TEMPLATE_SHA = sha;
      if (VERSION_RE.test(version ?? '')) vars.TEMPLATE_VERSION = version;
    } catch { /* unreadable: the About page says the version is unknown */ }
  }
  const commit = git(root, 'rev-parse', 'HEAD');
  if (/^[0-9a-f]{40}$/.test(commit)) vars.APP_COMMIT = commit;
  const repo = git(root, 'remote', 'get-url', 'origin').match(/github\.com[:/](.+?)(?:\.git)?\/?$/)?.[1];
  if (repo && /^[\w.-]+\/[\w.-]+$/.test(repo)) vars.GITHUB_REPO = repo;
  return vars;
}

/** As wrangler arguments: --var KEY:VALUE ... (values never contain spaces). */
export const deployVarArgs = (root, now) =>
  Object.entries(deployVars(root, now)).flatMap(([k, v]) => ['--var', `${k}:${v}`]);
