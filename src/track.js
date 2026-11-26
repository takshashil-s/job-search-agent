/**
 * Application tracking.
 *
 *   npm run applied -- acme               mark applied
 *   npm run skip -- globex "no sponsorship"
 *   npm run track -- interviewing initech
 *   npm run status                        the pipeline
 *   npm run track -- reset zilch          clear a state
 *
 * States are set on the ROLE (company + title), not one listing, so a job
 * advertised in five countries is marked once -- the same grouping scoring
 * and the digest use.
 *
 * Without this the digest re-presents the same roles every morning and stops
 * being read within a week.
 */
import { open } from './db.js';

import { STATES, HIDDEN, IN_FLIGHT, LABELS } from './lib/states.js';
export { HIDDEN, IN_FLIGHT };

const ICON = {
  applied: '→', interviewing: '◆', offer: '★', rejected: '✗', dismissed: '·', expired: '⊘',
};

const db = open();
const argv = process.argv.slice(2);

function usage(msg) {
  if (msg) console.error(`${msg}\n`);
  console.error(`Usage:
  npm run applied -- <ref> [note]
  npm run skip -- <ref> [reason]
  npm run track -- <state> <ref> [note]      state: ${STATES.join(' | ')}
  npm run track -- reset <ref>
  npm run status

<ref> matches a job id prefix, or any substring of "Company — Title".
Short ids appear in rank, digest and email output.`);
  process.exit(msg ? 1 : 0);
}

/**
 * Resolve a human reference to exactly one role.
 * Ambiguity is reported rather than guessed at — silently marking the wrong
 * role applied is worse than making the user retype.
 */
function resolve(ref) {
  const needle = ref.toLowerCase();

  const rows = db.prepare(`SELECT company, title, MAX(score) AS score,
      MIN(SUBSTR(id, 1, 6)) AS short, COUNT(*) AS listings, track
    FROM jobs WHERE closed_at IS NULL
    GROUP BY company, LOWER(title)`).all();

  const byId = rows.filter((r) => r.short.startsWith(needle));
  if (byId.length === 1) return byId[0];

  const hay = (r) => `${r.company} — ${r.title}`.toLowerCase();
  let hits = rows.filter((r) => hay(r).includes(needle));

  if (!hits.length) {
    console.error(`No open role matches "${ref}".`);
    process.exit(1);
  }
  if (hits.length > 1) {
    // A company-wide match is a reasonable intent only if it is unambiguous.
    const exact = hits.filter((r) => r.company.toLowerCase() === needle);
    if (exact.length === 1) return exact[0];
    console.error(`"${ref}" matches ${hits.length} roles — be more specific:\n`);
    for (const r of hits.slice(0, 10)) {
      console.error(`  ${r.short}  ${r.company} — ${r.title}`);
    }
    if (hits.length > 10) console.error(`  ... and ${hits.length - 10} more`);
    process.exit(1);
  }
  return hits[0];
}

function setState(state, ref, note) {
  const role = resolve(ref);
  const { changes } = db.prepare(`UPDATE jobs SET track = ?, track_at = ?, track_note = ?
    WHERE company = ? AND LOWER(title) = LOWER(?)`)
    .run(state, state ? new Date().toISOString() : null, note ?? null, role.company, role.title);

  const label = `${role.company} — ${role.title}`;
  const spread = changes > 1 ? ` (${changes} listings)` : '';
  if (state) {
    console.log(`${ICON[state]} ${state}: ${label}${spread}`);
    if (note) console.log(`  note: ${note}`);
  } else {
    console.log(`cleared: ${label}${spread}`);
  }
}

function showStatus() {
  const roles = db.prepare(`SELECT company, title, MIN(SUBSTR(id, 1, 6)) AS short,
      track, track_at, track_note, MAX(score) AS score, llm_fit, llm_verdict,
      MAX(url) AS url
    FROM jobs WHERE closed_at IS NULL AND track IS NOT NULL
    GROUP BY company, LOWER(title)
    ORDER BY track_at DESC`).all();

  const counts = db.prepare(`SELECT track, COUNT(*) n FROM (
      SELECT track FROM jobs WHERE closed_at IS NULL AND track IS NOT NULL
      GROUP BY company, LOWER(title)) GROUP BY track`).all();

  const open = db.prepare(`SELECT COUNT(*) n FROM (
      SELECT 1 FROM jobs WHERE closed_at IS NULL AND status = 'ranked' AND track IS NULL
      GROUP BY company, LOWER(title))`).get().n;

  if (!roles.length) {
    console.log(`Nothing tracked yet. ${open} ranked role(s) waiting.\n`);
    console.log('  npm run applied -- <ref>      after you apply');
    console.log('  npm run skip -- <ref> "why"   to stop seeing it');
    return;
  }

  console.log(`Pipeline: ${counts.map((c) => `${c.track} ${c.n}`).join(' · ')}` +
              ` · ${open} untouched\n`);

  for (const state of [...IN_FLIGHT, ...HIDDEN]) {
    const group = roles.filter((r) => r.track === state);
    if (!group.length) continue;
    console.log(`${ICON[state]} ${state.toUpperCase()}`);
    for (const r of group) {
      // Stored as UTC ISO (correct for sorting), displayed local: slicing the
      // ISO string shows yesterday's date for anything marked early in the day east of UTC.
      const when = r.track_at ? new Date(r.track_at).toLocaleDateString('en-CA') : '';
      const fit = r.llm_fit ? ` ${r.llm_fit}` : '';
      console.log(`  ${r.short} ${when}${fit.padStart(4)}  ${r.company} — ${r.title}`);
      if (r.track_note) console.log(`         ${r.track_note}`);
    }
    console.log();
  }
}

// ---------------------------------------------------------------- dispatch
// Only run the CLI when executed directly. Without this guard, importing the
// state constants (as the tests do) runs the whole command line.
const isMain = process.argv[1]
  && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href;
if (!isMain) {
  db.close();
} else {

const invokedAs = process.env.npm_lifecycle_event; // 'applied' | 'skip' | ...
let state;
let rest = argv;

if (invokedAs === 'applied') state = 'applied';
else if (invokedAs === 'skip') state = 'dismissed';
else if (invokedAs === 'status' || argv[0] === 'status') { showStatus(); process.exit(0); }
else {
  const first = argv[0];
  if (!first) usage();
  if (first === 'reset') { state = null; rest = argv.slice(1); }
  else if (STATES.includes(first)) { state = first; rest = argv.slice(1); }
  else usage(`Unknown state "${first}".`);
}

if (!rest.length) usage('Which role? Pass an id prefix or part of the title.');
setState(state, rest[0], rest.slice(1).join(' ') || null);
db.close();

}
