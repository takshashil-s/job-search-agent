/**
 * Inbox auto-expiry -- the SQL itself, run against real SQLite.
 *
 * The Worker's fake D1 only records statements, which proves a statement was
 * sent but not what it does. D1 IS SQLite, so the expiry statement is run
 * here against the dashboard's own schema.sql: the same table shapes and the
 * same SQL string the Worker binds, imported rather than copied.
 *
 * Then the Worker side: the cron handler and /api/expire run that statement,
 * and clearing a state stamps `kept` so the clock restarts.
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dashboard/src/worker.js';
import { EXPIRE_SQL, AUTO_NOTE, INBOX_EXPIRY_DAYS } from '../src/lib/states.js';
import { suite, fakeD1 } from './helpers.mjs';

const t = suite('inbox auto-expiry');

const NOW = new Date('2026-12-01T04:13:00Z');
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

function fresh() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('dashboard/schema.sql', 'utf8'));
  const role = db.prepare(`INSERT INTO roles (id, company, title, first_seen_at, synced_at)
    VALUES (?, 'Acme', ?, ?, ?)`);
  return { db, role };
}
const run = (db) => {
  const iso = NOW.toISOString();
  return Number(db.prepare(EXPIRE_SQL).run(AUTO_NOTE, iso, iso, INBOX_EXPIRY_DAYS).changes);
};
// node:sqlite rows have a null prototype, which a strict deep-equal rejects.
const stateOf = (db, id) => {
  const row = db.prepare('SELECT state, note FROM track WHERE id = ?').get(id);
  return row ? { ...row } : null;
};

t.section('what it closes');
{
  const { db, role } = fresh();
  role.run('old', 'Old role', daysAgo(20), daysAgo(1));
  role.run('new', 'New role', daysAgo(3), daysAgo(1));
  role.run('edge', 'Just inside', daysAgo(INBOX_EXPIRY_DAYS - 0.5), daysAgo(1));
  t.is('closes exactly the one past the window', run(db), 1);
  t.is('as dismissed', stateOf(db, 'old')?.state, 'dismissed');
  t.is('with the auto note', stateOf(db, 'old')?.note, AUTO_NOTE);
  t.is('leaves a fresh role alone', stateOf(db, 'new'), null);
  t.is('and one just inside the window', stateOf(db, 'edge'), null);
  t.is('a second run closes nothing more', run(db), 0);
}
{
  // SQLite datetime() format (space, no Z) as well as ISO: julianday reads both.
  const { db, role } = fresh();
  role.run('sql', 'SQL-format date', '2026-11-01 10:00:00', daysAgo(1));
  t.is('reads a SQLite-format timestamp too', run(db), 1);
}

t.section('what it never touches');
{
  const { db, role } = fresh();
  role.run('a', 'Applied long ago', daysAgo(40), daysAgo(1));
  db.prepare("INSERT INTO track VALUES ('a', 'applied', 'my note', ?)").run(daysAgo(30));
  t.is('a role you tracked is not closed', run(db), 0);
  t.eq('its state and note are untouched', stateOf(db, 'a'), { state: 'applied', note: 'my note' });
}

t.section('moving a role back restarts its clock');
{
  const { db, role } = fresh();
  role.run('k', 'Kept', daysAgo(30), daysAgo(1));
  db.prepare("INSERT INTO kept VALUES ('k', ?)").run(daysAgo(2));
  t.is('a role restored two days ago stays', run(db), 0);
  db.prepare("UPDATE kept SET kept_at = ? WHERE id = 'k'").run(daysAgo(15));
  t.is('and goes once the new window has passed', run(db), 1);
}

t.section('the Worker runs it');
{
  const e = { DASH_TOKEN: 'tok-tok-tok-tok', DB: fakeD1() };
  const waits = [];
  await worker.scheduled({}, e, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  t.ok('the cron runs the shared statement', e.DB.log.some((s) => s.sql === EXPIRE_SQL));
  const args = e.DB.log.find((s) => s.sql === EXPIRE_SQL).args;
  t.is('bound with the auto note', args[0], AUTO_NOTE);
  t.is('and the window', args[3], INBOX_EXPIRY_DAYS);
}
{
  const e = { DASH_TOKEN: 'tok-tok-tok-tok', DB: fakeD1() };
  const call = (path, init = {}) => worker.fetch(new Request(`https://d.example.com${path}`, {
    method: 'POST', headers: { authorization: 'Bearer tok-tok-tok-tok', 'content-type': 'application/json' }, ...init,
  }), e);
  const res = await call('/api/expire');
  t.is('/api/expire runs it on demand', res.status, 200);
  t.is('and reports the window', (await res.json()).days, INBOX_EXPIRY_DAYS);
  const anon = await worker.fetch(new Request('https://d.example.com/api/expire', { method: 'POST' }), e);
  t.is('/api/expire needs the token', anon.status, 401);

  await call('/api/track', { body: JSON.stringify({ id: 'r9' }) });
  const kept = e.DB.writes().find((w) => /INTO kept/.test(w.sql));
  t.ok('clearing a state stamps kept', !!kept);
  t.is('for that role', kept?.args[0], 'r9');
}

t.section('the dashboard says it was the clock');
{
  const page = readFileSync('dashboard/src/page.js', 'utf8');
  t.ok('an auto-closed card is labelled as expired from the inbox',
    page.includes("'Expired from inbox'") && page.includes('/^auto:/'));
  t.ok('the note the Worker writes is what the page looks for', /^auto:/.test(AUTO_NOTE));
}

t.done();
