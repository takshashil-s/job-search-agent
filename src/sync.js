/**
 * Sync with the Cloudflare dashboard.
 *
 *   npm run sync                push the shortlist, pull tracking back
 *   npm run sync -- --push      push only
 *   npm run sync -- --pull      pull only
 *   npm run sync -- --top 100   how many roles to push (default 150)
 *
 * This is what makes the dashboard the single source of truth. Before it,
 * local tracking and the nightly kept separate databases, so marking a role
 * applied never stopped it appearing in the next digest.
 *
 * Push sends roles only. Pull brings tracking states back into SQLite, so the
 * digest and email respect what you clicked in the browser.
 */
import { open, transaction } from './db.js';
import { loadEnv } from './lib/env.js';
import { postedDate } from './lib/dates.js';

loadEnv();

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const has = (n) => argv.includes(`--${n}`);

const TOP = Number(flag('top', 150));
const url = (process.env.DASH_URL || '').replace(/\/$/, '');
const token = process.env.DASH_TOKEN || '';

if (!url || !token) {
  console.error('Dashboard not configured — skipping sync.');
  console.error('  Add to .env (and to repository secrets for CI):');
  console.error('    DASH_URL=https://job-search-agent.<your-subdomain>.workers.dev');
  console.error('    DASH_TOKEN=<the same value you gave `wrangler secret put DASH_TOKEN`>');
  process.exit(0); // not a pipeline failure
}

const api = async (path, init = {}) => {
  const res = await fetch(`${url}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(60000),
  });
  if (res.status === 401) throw new Error('DASH_TOKEN rejected by the worker');
  if (!res.ok) throw new Error(`${path} -> ${res.status}: ${(await res.text()).slice(0, 180)}`);
  return res.json();
};

const db = open();
const doPush = !has('pull') || has('push');
const doPull = !has('push') || has('pull');

// ---------------------------------------------------------------- push
if (doPush) {
  // Same role-level grouping the digest and scorer use, so the dashboard shows
  // one row per job rather than one per country it is listed in.
  const roles = db.prepare(`SELECT
      MIN(SUBSTR(id, 1, 6)) AS id, company, title, location,
      MAX(url) AS url, source, MAX(score) AS score, tier,
      continent, region, country, city, industry, sub_industry,
      sponsorship, llm_fit, llm_verdict, llm_level, llm_sponsorship,
      llm_salary, llm_gaps, MIN(first_seen_at) AS first_seen_at,
      MIN(posted_at) AS posted_at, MAX(licensed_sponsor) AS licensed_sponsor
    FROM jobs
    WHERE status = 'ranked' AND closed_at IS NULL
    GROUP BY company, LOWER(title)
    ORDER BY COALESCE(llm_fit, 0) DESC, score DESC
    LIMIT ?`).all(TOP);

  // The worker stores one sponsorship column; prefer the LLM's literal read.
  for (const r of roles) {
    r.sponsorship = r.llm_sponsorship ?? r.sponsorship;
    delete r.llm_sponsorship;
    r.posted_at = postedDate(r.posted_at);
  }

  const out = await api('/api/sync', { method: 'POST', body: JSON.stringify({ roles }) });
  console.log(`pushed ${out.synced} role(s)`);
}

// ------------------------------------------------------- profile + answers
// The Chrome extension cannot read profile.json or the local answer bank, so
// both are mirrored to D1. Pushed with the roles so one command keeps
// everything the extension needs current.
if (doPush) {
  const { readFileSync, existsSync } = await import('node:fs');
  const { buildValues } = await import('./lib/formfill.js');

  if (existsSync('profile.json')) {
    const profile = JSON.parse(readFileSync('profile.json', 'utf8'));
    const values = buildValues(profile);
    // The resume text rides along so the Worker's LLM proxy can answer
    // free-text questions without the extension ever holding it.
    values.resumeText = (profile.resume_text || '').slice(0, 6000);
    values.expectations = (profile.expectations || '').slice(0, 2000);
    await api('/api/profile', { method: 'PUT', body: JSON.stringify({ values }) });
    // The whole profile too, so the config page has something to edit.
    await api('/api/config', { method: 'PUT', body: JSON.stringify({ profile }) });
    console.log('pushed profile values and config');
  }

  const local = db.prepare('SELECT question, answer FROM answers').all();
  for (const a of local) {
    await api('/api/answers', {
      method: 'POST',
      body: JSON.stringify({ question: a.question, answer: a.answer, source: 'local' }),
    });
  }
  if (local.length) console.log(`pushed ${local.length} banked answer(s)`);
}

// ---------------------------------------------------------------- pull
if (doPull) {
  // Bring down a profile edited on the config page.
  //
  // Only when the dashboard copy is NEWER than the local file: otherwise a
  // routine `npm run sync` would silently overwrite an edit made here but
  // not yet pushed. The previous file is kept either way — profile.json is
  // gitignored, so an overwrite is otherwise unrecoverable.
  try {
    const { readFileSync, writeFileSync, existsSync, statSync, copyFileSync } = await import('node:fs');
    const { profile: remote, updatedAt } = await api('/api/config');

    if (remote && updatedAt) {
      const localMtime = existsSync('profile.json') ? statSync('profile.json').mtime : new Date(0);
      if (new Date(updatedAt) > localMtime) {
        if (existsSync('profile.json')) copyFileSync('profile.json', 'profile.json.bak');
        writeFileSync('profile.json', JSON.stringify(remote, null, 2) + '\n');
        console.log(`pulled profile edited ${new Date(updatedAt).toLocaleString()}`
          + ' (previous kept as profile.json.bak)');
      } else if (existsSync('profile.json')) {
        const local = readFileSync('profile.json', 'utf8');
        if (local.trim() !== JSON.stringify(remote, null, 2)) {
          console.log('local profile.json is newer than the dashboard copy — not overwritten');
          console.log('  run `npm run sync -- --push` to send yours up');
        }
      }
    }
  } catch (err) {
    console.warn(`  note: could not pull the profile (${err.message.slice(0, 60)})`);
  }

  const { track } = await api('/api/export');
  const byShort = new Map(track.map((t) => [t.id, t]));

  // Short ids are a prefix of the full id, and tracking applies to the whole
  // role, so match on the prefix and write every listing of it.
  const rows = db.prepare(`SELECT MIN(SUBSTR(id, 1, 6)) AS short, company, title, track
    FROM jobs WHERE closed_at IS NULL GROUP BY company, LOWER(title)`).all();

  const set = db.prepare(`UPDATE jobs SET track = ?, track_at = ?, track_note = ?
    WHERE company = ? AND LOWER(title) = LOWER(?)`);

  let changed = 0;
  transaction(db, () => {
    for (const r of rows) {
      const remote = byShort.get(r.short);
      const state = remote?.state ?? null;
      if ((r.track ?? null) === state) continue;
      set.run(state, remote?.updated_at ?? null, remote?.note ?? null, r.company, r.title);
      changed++;
    }
  });

  console.log(`pulled ${track.length} tracking state(s) · ${changed} role(s) updated locally`);
}

db.close();
