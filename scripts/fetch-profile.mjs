/**
 * Write profile.json from the dashboard's saved profile.
 *
 *   node scripts/fetch-profile.mjs        exit 0 written, 2 nothing to fetch
 *
 * The profile page is where the profile is made (upload a resume, write the
 * expectations), so the nightly reads it from there rather than from a
 * repository secret that someone has to remember to re-upload. The
 * PROFILE_JSON secret remains as a fallback when the dashboard is not set up.
 */
import { writeFileSync } from 'node:fs';
import { loadEnv } from '../src/lib/env.js';

loadEnv();
const url = (process.env.DASH_URL || '').replace(/\/$/, '');
const token = process.env.DASH_TOKEN || '';

if (!url || !token) {
  console.error('DASH_URL / DASH_TOKEN not set — cannot fetch the profile from the dashboard.');
  process.exit(2);
}

try {
  const res = await fetch(`${url}/api/config`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { profile, updatedAt } = await res.json();
  if (!profile) {
    console.error('The dashboard has no profile yet — upload a resume on /config.');
    process.exit(2);
  }
  writeFileSync('profile.json', JSON.stringify(profile, null, 2) + '\n');
  console.log(`profile.json written from the dashboard (saved ${updatedAt ?? 'at an unknown time'})`);
} catch (err) {
  console.error(`Could not fetch the profile: ${err.message}`);
  process.exit(2);
}
