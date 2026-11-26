/**
 * src/lib/states.js -- the single source of truth for lifecycle states.
 *
 * These were once spelled out separately in track.js, digest.js, email.js,
 * the Worker and the dashboard page, with the hidden set written twice as a
 * raw SQL literal. Adding a state meant finding all six, and missing one
 * meant a role you had closed out quietly reappearing in tomorrow's email.
 *
 * The Worker runs on a different runtime and so keeps a deliberate copy; the
 * last section here is what keeps that copy honest.
 */
import { readFileSync } from 'node:fs';
import { IN_FLIGHT, HIDDEN, STATES, LABELS, sqlNotIn } from '../src/lib/states.js';
import { suite } from './helpers.mjs';

const t = suite('states: one lifecycle list, used everywhere');

t.section('the lists');
t.eq('in-flight states', IN_FLIGHT, ['applied', 'interviewing', 'offer']);
t.eq('hidden states', HIDDEN, ['rejected', 'dismissed', 'expired']);
t.eq('STATES is the union, in order', STATES, [...IN_FLIGHT, ...HIDDEN]);
// A state in both lists would be shown and hidden at once, which resolves
// differently depending on which filter runs first.
t.ok('no state is both in-flight and hidden',
  IN_FLIGHT.every((s) => !HIDDEN.includes(s)));
t.is('no duplicates', new Set(STATES).size, STATES.length);

t.section('labels');
// An unlabelled state falls back to the raw key in the UI, which is how
// "dismissed" would reach the user instead of "Not for me".
t.ok('every state has a label', STATES.every((s) => typeof LABELS[s] === 'string' && LABELS[s]));
t.ok('no label exists for a state that does not',
  Object.keys(LABELS).every((k) => STATES.includes(k)));
t.is('dismissed reads as a choice, not a rejection', LABELS.dismissed, 'Not for me');
// Distinct from "not for me": nothing was wrong with the fit, there is simply
// nothing to apply to.
t.is('expired says the posting is gone', LABELS.expired, 'No longer available');

t.section('sqlNotIn');
t.is('builds an exclusion over the hidden set',
  sqlNotIn(HIDDEN),
  "COALESCE(track,'') NOT IN ('rejected','dismissed','expired')");
// An untracked role has a NULL track column, and NULL NOT IN (...) is NULL,
// not true -- so without the COALESCE every new role would be filtered out
// of the digest it exists to produce.
t.ok('coalesces so untracked rows survive the filter', sqlNotIn(HIDDEN).startsWith("COALESCE(track,'')"));
t.is('a single state still builds valid SQL', sqlNotIn(['applied']), "COALESCE(track,'') NOT IN ('applied')");
t.ok('the fragment is derived, never hand-written',
  sqlNotIn(STATES).includes("'expired'"));

t.section('the Worker copy stays in step');
{
  // dashboard/src/worker.js cannot import this module -- it is bundled for
  // Cloudflare's runtime -- so it carries a copy with a comment saying to
  // keep it in step. This is what actually enforces that.
  const src = readFileSync('dashboard/src/worker.js', 'utf8');
  const m = src.match(/const STATES = \[([^\]]*)\]/);
  t.ok('the Worker declares its own list', Boolean(m));
  const workerStates = m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
  t.eq('and it matches this one exactly', workerStates, STATES);
}
{
  // The tracker page builds its tabs from the same vocabulary.
  const page = readFileSync('dashboard/src/page.js', 'utf8');
  t.ok('the dashboard knows every state',
    STATES.every((s) => page.includes(`'${s}'`)));
}

t.done();
