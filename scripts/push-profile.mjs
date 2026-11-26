/**
 * Upload profile.json to the PROFILE_JSON repository secret.
 *
 *   npm run push:profile
 *   npm run push:profile -- --check     exit 1 if the secret looks stale
 *
 * Why this exists: profile.json is gitignored, so CI only ever sees it
 * through this secret. Editing the profile locally changes nothing about the
 * nightly run until the secret is re-uploaded — and nothing anywhere says so.
 * A target region once sat ignored for days while CI kept ranking without
 * it, and the only symptom was that region's roles never reaching the digest.
 */
import { readFileSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PLACES, placeLabel, resolvePlace } from '../src/lib/match.js';

// The repository this checkout pushes to, read from its git remote.
const REPO = process.env.GITHUB_REPO || (() => {
  try {
    const u = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
    return u.match(/github\.com[:/](.+?)(?:\.git)?$/)?.[1] ?? '';
  } catch { return ''; }
})();
if (!REPO) {
  console.error('No GitHub remote found. Add one (git remote add origin ...) or set GITHUB_REPO=owner/repo.');
  process.exit(process.argv.includes('--check') ? 0 : 1);
}
const check = process.argv.includes('--check');

// gh is often installed outside PATH on Windows.
const GH = ['gh', 'C:\\Program Files\\GitHub CLI\\gh.exe']
  .find((p) => { try { execFileSync(p, ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } });

if (!GH) {
  console.error('gh CLI not found. Install it, or set the secret by hand at');
  console.error(`  https://github.com/${REPO}/settings/secrets/actions`);
  process.exit(check ? 0 : 1);
}
if (!existsSync('profile.json')) {
  console.error('No profile.json here.');
  process.exit(1);
}

const localMtime = statSync('profile.json').mtime;

let secretUpdated = null;
try {
  const out = execFileSync(GH, ['secret', 'list', '-R', REPO, '--json', 'name,updatedAt'], { encoding: 'utf8' });
  const row = JSON.parse(out).find((s) => s.name === 'PROFILE_JSON');
  secretUpdated = row ? new Date(row.updatedAt) : null;
} catch (e) {
  console.error(`Could not read the secret list: ${e.message.slice(0, 120)}`);
  if (check) process.exit(0);   // a read failure is not proof of staleness
}

const stale = !secretUpdated || localMtime > secretUpdated;

if (check) {
  if (stale) {
    console.error('PROFILE_JSON is older than profile.json — the nightly run is using stale criteria.');
    console.error(`  profile.json : ${localMtime.toISOString()}`);
    console.error(`  secret       : ${secretUpdated ? secretUpdated.toISOString() : 'never set'}`);
    console.error('  fix: npm run push:profile');
    process.exit(1);
  }
  console.log('PROFILE_JSON is current.');
  process.exit(0);
}

// Validate before uploading: a malformed profile fails the nightly at the
// "Write profile from secret" step, hours later and far from the cause.
const raw = readFileSync('profile.json', 'utf8');
try {
  const p = JSON.parse(raw);
  const places = p.want?.places ?? [];
  const unknown = places.filter((k) => !PLACES[resolvePlace(k)]);
  if (unknown.length) throw new Error(`unknown place: ${unknown.join(', ')}`);
  console.log(places.length
    ? `places: ${places.map((k) => placeLabel(resolvePlace(k))).join(', ')}`
    : 'places: anywhere');
} catch (e) {
  console.error(`profile.json is not usable: ${e.message}`);
  process.exit(1);
}

execFileSync(GH, ['secret', 'set', 'PROFILE_JSON', '-R', REPO], { input: raw, stdio: ['pipe', 'inherit', 'inherit'] });
console.log('PROFILE_JSON uploaded. The next nightly run will use it.');
