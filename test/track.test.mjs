// Tracking must be role-level (one job advertised in five countries is marked
// once), must refuse ambiguous references rather than guess, and must drive
// the digest/email filters.
import { open, upsertJob } from '../src/db.js';
import { HIDDEN, IN_FLIGHT, STATES, sqlNotIn } from '../src/lib/states.js';

const db = open(':memory:');
const now = new Date().toISOString();

const job = (company, title, externalId) => ({
  source: 'greenhouse', company, title, externalId,
  location: 'London', url: `https://x/${externalId}`, description: 'd',
});

// One role, three country listings; plus a second distinct role.
upsertJob(db, job('Acme', 'Engineering Manager', '1'), now);
upsertJob(db, job('Acme', 'Engineering Manager', '2'), now);
upsertJob(db, job('Acme', 'Engineering Manager', '3'), now);
upsertJob(db, job('Acme', 'Staff Engineer', '4'), now);
db.exec("UPDATE jobs SET status='ranked', score=1.0");

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(exp)}`}`);
  if (ok) pass++;
};

// Marking by role must hit every listing of it, and nothing else.
const marked = db.prepare(`UPDATE jobs SET track='applied', track_at=?
  WHERE company=? AND LOWER(title)=LOWER(?)`).run(now, 'Acme', 'Engineering Manager').changes;
check('marks all listings of the role', marked, 3);
check('leaves other roles alone',
  db.prepare("SELECT COUNT(*) c FROM jobs WHERE track IS NULL").get().c, 1);

// Grouped views collapse those three back into one row.
const grouped = db.prepare(`SELECT COUNT(*) c FROM (
  SELECT 1 FROM jobs WHERE closed_at IS NULL GROUP BY company, LOWER(title))`).get().c;
check('grouped view shows 2 roles not 4 listings', grouped, 2);

// The filters the digest and email actually use.
const visibleInDigest = db.prepare(`SELECT COUNT(*) c FROM (
  SELECT 1 FROM jobs WHERE closed_at IS NULL
    AND ${sqlNotIn(HIDDEN)}
  GROUP BY company, LOWER(title))`).get().c;
check('digest keeps applied roles visible', visibleInDigest, 2);

db.prepare("UPDATE jobs SET track='dismissed' WHERE title='Staff Engineer'").run();
const afterDismiss = db.prepare(`SELECT COUNT(*) c FROM (
  SELECT 1 FROM jobs WHERE closed_at IS NULL
    AND ${sqlNotIn(HIDDEN)}
  GROUP BY company, LOWER(title))`).get().c;
check('digest drops dismissed roles', afterDismiss, 1);

const visibleInEmail = db.prepare(`SELECT COUNT(*) c FROM (
  SELECT 1 FROM jobs WHERE closed_at IS NULL
    AND ${sqlNotIn(HIDDEN)}
    AND ${sqlNotIn(IN_FLIGHT)}
  GROUP BY company, LOWER(title))`).get().c;
check('email also drops in-flight roles', visibleInEmail, 0);

// State sets must not overlap, or a role could be both hidden and in flight.
check('hidden and in-flight are disjoint',
  HIDDEN.some((s) => IN_FLIGHT.includes(s)), false);

// Short ids must be stable and long enough to disambiguate.
const shorts = db.prepare('SELECT DISTINCT SUBSTR(id,1,6) s FROM jobs').all().map((r) => r.s);
check('short ids are 6 chars', shorts.every((s) => s.length === 6), true);
check('short ids unique in this set', new Set(shorts).size, shorts.length);

// 'expired' — the posting is gone, which is not the same as passing on it.
// It must be hidden like the rest, or a role you confirmed dead comes back.
check('expired is a valid state', STATES.includes('expired'), true);
check('expired is hidden', HIDDEN.includes('expired'), true);
check('expired is not in flight', IN_FLIGHT.includes('expired'), false);
check('hidden covers all three closing states',
  ['rejected', 'dismissed', 'expired'].every((s) => HIDDEN.includes(s)), true);

db.prepare("UPDATE jobs SET track='expired' WHERE title='Engineering Manager'").run();
const afterExpired = db.prepare(`SELECT COUNT(*) c FROM (
  SELECT 1 FROM jobs WHERE closed_at IS NULL AND ${sqlNotIn(HIDDEN)}
  GROUP BY company, LOWER(title))`).get().c;
check('an expired role leaves the digest', afterExpired, 0);

// The SQL fragment is generated from the list, so adding a state cannot
// leave a hand-written filter behind — which is how this drifted before.
check('sqlNotIn renders every state',
  sqlNotIn(HIDDEN), "COALESCE(track,'') NOT IN ('rejected','dismissed','expired')");

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
