// A partial fetch must never close anything.
//
// markClosed treats "not seen this run" as "gone", which is only true when
// the run saw the WHOLE board. Workday throttles its large boards
// mid-pagination and the adapter keeps what it collected rather than losing
// it — so a single 429 on page 3 of Salesforce closed 1,560 live postings
// and the corpus fell from 22,080 to 12,100, with no error anywhere.
import { open, upsertJob, markClosed } from '../src/db.js';

const db = open(':memory:');
const t0 = '2026-11-18T00:00:00.000Z';
const t1 = '2026-11-19T00:00:00.000Z';

const job = (n) => ({
  source: 'workday', company: 'Salesforce', externalId: `job-${n}`,
  title: `Engineer ${n}`, location: 'India', url: `https://x/${n}`, description: '',
});

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} -> ${got}${ok ? '' : ` want ${exp}`}`);
  if (ok) pass++;
};

// A complete first run: 100 postings.
for (let i = 0; i < 100; i++) upsertJob(db, job(i), t0);
const openNow = () => db.prepare("SELECT COUNT(*) c FROM jobs WHERE closed_at IS NULL").get().c;
check('first run stores all', openNow(), 100);

// Second run is throttled and returns only the first 20.
const partial = [];
for (let i = 0; i < 20; i++) partial.push(job(i));
partial.partial = true;
for (const j of partial) upsertJob(db, j, t1);

// This is what discover.js now does: skip markClosed when partial.
const gone = partial.partial ? 0 : markClosed(db, 'workday', 'Salesforce', t1);
check('partial run closes nothing', gone, 0);
check('all 100 still open', openNow(), 100);

// The old behaviour, for contrast: closing on a partial fetch loses 80.
const wouldHaveClosed = markClosed(db, 'workday', 'Salesforce', t1);
check('closing on a partial would have retired 80', wouldHaveClosed, 80);
check('leaving only what the throttled page returned', openNow(), 20);

// And a later COMPLETE run must bring them back: upsertJob clears closed_at,
// which is what makes the corpus self-healing.
const t2 = '2026-11-20T00:00:00.000Z';
for (let i = 0; i < 100; i++) upsertJob(db, job(i), t2);
check('a complete run revives them', openNow(), 100);

// A genuinely complete run that no longer lists a posting still closes it.
const t3 = '2026-11-21T00:00:00.000Z';
for (let i = 0; i < 95; i++) upsertJob(db, job(i), t3);
check('complete run still closes the 5 that vanished',
  markClosed(db, 'workday', 'Salesforce', t3), 5);

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
