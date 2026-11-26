// A --new-since window alone re-sends the same roles on every run inside it.
// With a backstop cron two hours after the primary that means an identical
// second email every day. The cutoff must be the LATER of the window and the
// last successful send.
let pass = 0, total = 0;
const check = (l, got, exp) => { total++; const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${l} -> ${got}`); if (ok) pass++; };

const cutoff = (newSince, lastSent, now = Date.parse('2026-11-16T03:37:00Z')) => {
  const windowStart = newSince ? new Date(now - newSince * 3600000).toISOString() : null;
  return [windowStart, lastSent].filter(Boolean).sort().pop();
};

const w48 = new Date(Date.parse('2026-11-16T03:37:00Z') - 48 * 3600000).toISOString();
check('no prior send: window applies', cutoff(48, null), w48);
check('prior send is later: it wins', cutoff(48, '2026-11-16T01:40:00Z'), '2026-11-16T01:40:00Z');
check('ancient prior send: window wins', cutoff(48, '2026-01-01T00:00:00Z'), w48);
check('no window, prior send only', cutoff(null, '2026-11-16T01:40:00Z'), '2026-11-16T01:40:00Z');

// The backstop scenario end to end.
const roleSeen = '2026-11-16T00:10:00Z';          // arrived before the 01:37 run
const primary = cutoff(48, null);
check('primary run includes the role', roleSeen >= primary, true);
const backstop = cutoff(48, '2026-11-16T01:40:00Z');
check('backstop excludes it (no duplicate email)', roleSeen >= backstop, false);

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
