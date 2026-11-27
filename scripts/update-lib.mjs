/**
 * Pure planning for scripts/update.mjs: which files a template update writes,
 * which it removes, and how the files that hold a copy's own settings are
 * merged. No I/O here, so test/update.test.mjs covers every rule.
 */

export const TEMPLATE = 'takshashil-s/job-search-agent';
export const VERSION_FILE = '.template-version';

/** Never replaced: each copy's own employer lists and discovered boards. */
export const KEEP = new Set(['companies.json', 'companies.generated.json', 'enterprise-seed.json']);

/** Merged rather than replaced: the template's file with this copy's values put back. */
export const MERGE = new Set(['dashboard/wrangler.toml', 'package.json']);

/** GitHub's built-in token may not change these, so the weekly pull request leaves them out. */
export const isWorkflow = (p) => p.startsWith('.github/workflows/');

const TOML_KEYS = ['name', 'account_id', 'database_name', 'database_id'];
const tomlGet = (toml, key) => toml.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm'))?.[1] ?? null;

/**
 * The template's wrangler.toml, with this copy's dashboard name, Cloudflare
 * account and database. New settings in the template still arrive.
 */
export function mergeToml(template, mine) {
  let out = template;
  // The template's comments name its own database ("d1 create job-search-agent"); use this copy's.
  const tDb = tomlGet(template, 'database_name');
  const mDb = tomlGet(mine ?? '', 'database_name');
  if (tDb && mDb && tDb !== mDb) out = out.split(tDb).join(mDb);
  for (const key of TOML_KEYS) {
    const value = tomlGet(mine ?? '', key);
    if (value === null) continue;
    const re = new RegExp(`^(\\s*${key}\\s*=\\s*)"[^"]*"`, 'm');
    out = re.test(out) ? out.replace(re, `$1"${value}"`) : out;
  }
  return out;
}

/** The template's package.json (scripts, dependencies), keeping this copy's name. */
export function mergePackage(template, mine) {
  const t = JSON.parse(template);
  let m = {};
  try { m = JSON.parse(mine ?? '{}'); } catch { /* a broken local file is replaced */ }
  return `${JSON.stringify({ ...t, ...(m.name ? { name: m.name } : {}) }, null, 2)}\n`;
}

/**
 * What an update does.
 *   template:  Map of path -> Buffer, the latest template
 *   local:     path -> Buffer | null, this copy's current file
 *   previous:  the template's file list at the last update ([] if never updated)
 *   ci:        leave workflow files alone (the weekly pull request cannot push them)
 * Returns { writes: Map path -> Buffer, removes: [path], skipped: [path] }.
 */
export function planUpdate({ template, local, previous = [], ci = false }) {
  const writes = new Map();
  const skipped = [];
  for (const [path, buf] of template) {
    if (KEEP.has(path)) continue;
    const mineBuf = local(path);
    let next = buf;
    if (MERGE.has(path) && mineBuf) {
      const merge = path.endsWith('.toml') ? mergeToml : mergePackage;
      next = Buffer.from(merge(buf.toString('utf8'), mineBuf.toString('utf8')));
    }
    if (mineBuf && Buffer.compare(mineBuf, next) === 0) continue;
    if (ci && isWorkflow(path)) { skipped.push(path); continue; }
    writes.set(path, next);
  }
  // Only files the template itself used to ship are removed, never the copy's own.
  const removes = previous.filter((p) => !template.has(p) && !KEEP.has(p) && local(p) !== null)
    .filter((p) => !(ci && isWorkflow(p)));
  for (const p of previous) if (ci && isWorkflow(p) && !template.has(p) && local(p) !== null) skipped.push(p);
  return { writes, removes, skipped };
}

/**
 * A release: a tag like v1.2.3, published by the template's Release workflow.
 * Copies install the newest release, never work in progress on main. A
 * pre-release tag (v1.3.0-beta) does not match, so it is never offered.
 */
export const VERSION_RE = /^v(\d+)\.(\d+)\.(\d+)$/;
const versionParts = (v) => VERSION_RE.exec(v ?? '')?.slice(1).map(Number) ?? null;

export function compareVersions(a, b) {
  const x = versionParts(a); const y = versionParts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The newest release tag in `git ls-remote --tags --refs` output; null before the first release. */
export function latestRelease(lsRemote) {
  const tags = String(lsRemote ?? '').split('\n')
    .map((line) => line.split('\t')[1]?.trim().replace(/^refs\/tags\//, ''))
    .filter((tag) => VERSION_RE.test(tag ?? ''));
  return tags.sort(compareVersions).at(-1) ?? null;
}

/**
 * Whether installing the release would move this copy forward. A copy can be
 * newer than the latest release: made from the template's main branch after
 * it, or updated from main before releases existed. Installing the release
 * then would quietly undo changes, so it is skipped.
 *   current:     the template commit the copy is on, or null if unknown (an
 *                older copy, or one changed by hand): then the release installs
 *   isAncestor:  (a, b) => is commit a part of b's history
 */
export function releaseMovesForward({ releaseSha, current, isAncestor }) {
  if (!current || current === releaseSha) return true;
  return !isAncestor(releaseSha, current);
}

/** The release after `current` for a fix, a feature or a breaking change. The first release is v1.0.0. */
export function nextVersion(current, change) {
  if (!['fix', 'feature', 'breaking'].includes(change)) throw new Error(`Unknown change "${change}": use fix, feature or breaking.`);
  const p = versionParts(current);
  if (!p) return 'v1.0.0';
  const [major, minor, patch] = p;
  if (change === 'breaking') return `v${major + 1}.0.0`;
  if (change === 'feature') return `v${major}.${minor + 1}.0`;
  return `v${major}.${minor}.${patch + 1}`;
}

/** "owner/name" of a GitHub remote URL. */
export const repoOf = (url) => String(url ?? '').trim().match(/github\.com[:/](.+?)(?:\.git)?\/?$/)?.[1] ?? null;

/** The pull request / issue text for the weekly workflow. */
export function summary({ sha, version = null, writes, removes, skipped }) {
  const list = (xs) => xs.map((p) => `- \`${p}\``).join('\n');
  const notes = `https://github.com/${TEMPLATE}/releases/tag/${version}`;
  return [
    version
      ? `Updates this copy to job-search-agent [${version}](${notes}) (\`${sha.slice(0, 7)}\`). [Read what is new in the release notes](${notes}).`
      : `Updates this copy to the latest [job-search-agent template](https://github.com/${TEMPLATE}/commit/${sha}) (\`${sha.slice(0, 7)}\`).`,
    '',
    'The tests pass with these changes.',
    '',
    'Your employer lists, discovered job boards and Cloudflare settings are kept.',
    '',
    `**Changed (${writes.length}):**`, list(writes) || '- none',
    ...(removes.length ? ['', `**Removed (${removes.length}):**`, list(removes)] : []),
    ...(skipped.length ? ['', `**Not included: workflow files (${skipped.length}).** GitHub does not let this automatic update change them. Run \`npm run update\` on your computer to bring them in:`, list(skipped)] : []),
    '',
    '**After merging:** the nightly search uses the new code straight away. To update your dashboard too, run `npm run update` on your computer (it pulls this merge and redeploys).',
  ].join('\n');
}
