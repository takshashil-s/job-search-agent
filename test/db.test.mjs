/**
 * src/db.js -- identity, upsert semantics and vector storage.
 *
 * test/track.test.mjs covers role-level tracking and test/partial-fetch.test.mjs
 * covers markClosed against a throttled board. This covers what is left, which
 * is mostly about silent corruption: an id that is not stable loses every
 * tracked state, and a blob that does not round-trip turns ranking into noise
 * that still sorts.
 */
import { open, upsertJob, markClosed, jobId, toBlob, fromBlob } from '../src/db.js';
import { suite } from './helpers.mjs';

const t = suite('db: identity, upserts and vector blobs');

const job = (over = {}) => ({
  source: 'greenhouse', company: 'Acme', externalId: '1',
  title: 'Engineering Manager', location: 'London', url: 'https://x/1',
  description: 'Lead a team.', ...over,
});

t.section('jobId');
t.is('is stable across calls', jobId(job()), jobId(job()));
t.is('is 16 hex characters', /^[0-9a-f]{16}$/.test(jobId(job())), true);
// The id is what every tracked state hangs off, so anything that changes it
// silently orphans the state the user set by hand.
t.ok('ignores fields that are not identity',
  jobId(job()) === jobId(job({ title: 'Totally different', location: 'Tokyo' })));
t.ok('a different posting id is a different job',
  jobId(job()) !== jobId(job({ externalId: '2' })));
t.ok('the same posting id at another company is a different job',
  jobId(job()) !== jobId(job({ company: 'Other' })));
t.ok('the same posting id on another board is a different job',
  jobId(job()) !== jobId(job({ source: 'lever' })));
// The parts are joined with a separator, so a company ending in the separator
// cannot collide with the next field starting with it.
t.ok('field boundaries do not collide',
  jobId({ source: 'a', company: 'b', externalId: 'c' })
  !== jobId({ source: 'a:b', company: '', externalId: 'c' }));

t.section('upsertJob');
{
  const db = open(':memory:');
  const t0 = '2026-11-01T00:00:00.000Z';
  t.is('a new posting reports first-seen', upsertJob(db, job(), t0), true);
  t.is('seeing it again does not', upsertJob(db, job(), t0), false);
  const row = db.prepare('SELECT * FROM jobs').get();
  t.is('exactly one row is stored', db.prepare('SELECT COUNT(*) n FROM jobs').get().n, 1);
  t.is('first_seen_at is set', row.first_seen_at, t0);
  t.is('the body is stored', row.description, 'Lead a team.');
}
{
  const db = open(':memory:');
  const t0 = '2026-11-01T00:00:00.000Z';
  const t1 = '2026-11-02T00:00:00.000Z';
  upsertJob(db, job(), t0);
  upsertJob(db, job({ title: 'Senior Engineering Manager', location: 'Berlin' }), t1);
  const row = db.prepare('SELECT * FROM jobs').get();
  t.is('a retitled posting updates in place', row.title, 'Senior Engineering Manager');
  t.is('location updates too', row.location, 'Berlin');
  t.is('last_seen_at moves forward', row.last_seen_at, t1);
  t.is('first_seen_at does not', row.first_seen_at, t0);
}
{
  // SmartRecruiters and Workday return no body in the list call, so every
  // run would otherwise blank the description that was fetched once the
  // role survived ranking.
  const db = open(':memory:');
  upsertJob(db, job({ description: 'The full posting body.' }), '2026-11-01T00:00:00.000Z');
  upsertJob(db, job({ description: '' }), '2026-11-02T00:00:00.000Z');
  t.is('an empty body never overwrites a real one',
    db.prepare('SELECT description FROM jobs').get().description, 'The full posting body.');

  upsertJob(db, job({ description: 'A newer body.' }), '2026-11-03T00:00:00.000Z');
  t.is('a real body does overwrite',
    db.prepare('SELECT description FROM jobs').get().description, 'A newer body.');
}
{
  // A posting that comes back after being marked closed is open again --
  // boards do repost, and leaving closed_at set would hide it forever.
  const db = open(':memory:');
  upsertJob(db, job(), '2026-11-01T00:00:00.000Z');
  markClosed(db, 'greenhouse', 'Acme', '2026-11-02T00:00:00.000Z');
  t.ok('it is closed', db.prepare('SELECT closed_at FROM jobs').get().closed_at !== null);
  upsertJob(db, job(), '2026-11-03T00:00:00.000Z');
  t.is('re-seeing it reopens the posting',
    db.prepare('SELECT closed_at FROM jobs').get().closed_at, null);
}
{
  const db = open(':memory:');
  upsertJob(db, { source: 's', company: 'c', externalId: 'e', title: 'T' },
    '2026-11-01T00:00:00.000Z');
  const row = db.prepare('SELECT * FROM jobs').get();
  // A sparse row from a thin adapter must still be storable, or one vendor's
  // missing field takes down the whole run.
  t.is('a missing location stores as empty', row.location, '');
  t.is('a missing url stores as empty', row.url, '');
  t.is('a missing department stores as null', row.department, null);
  t.is('a missing body stores as empty', row.description, '');
}
{
  const db = open(':memory:');
  upsertJob(db, job({ detail: { slug: 'acme', id: 'p1' } }), '2026-11-01T00:00:00.000Z');
  // `detail` is what fetchDescription needs later, so it has to survive the
  // round trip through SQLite as JSON.
  t.eq('detail round-trips as JSON',
    JSON.parse(db.prepare('SELECT detail FROM jobs').get().detail), { slug: 'acme', id: 'p1' });
}

t.section('markClosed');
{
  const db = open(':memory:');
  const t0 = '2026-11-01T00:00:00.000Z';
  const t1 = '2026-11-02T00:00:00.000Z';
  upsertJob(db, job({ externalId: '1' }), t0);
  upsertJob(db, job({ externalId: '2' }), t0);
  upsertJob(db, job({ externalId: '3', company: 'Other' }), t0);
  upsertJob(db, job({ externalId: '4', source: 'lever' }), t0);

  upsertJob(db, job({ externalId: '1' }), t1);   // only this one seen again
  const closed = markClosed(db, 'greenhouse', 'Acme', t1);
  t.is('closes only the postings not seen this run', closed, 1);
  // The external id is folded into the hash, not stored as a column, so the
  // still-live posting is looked up the way the app does: by its job id.
  t.is('the one still live stays open',
    db.prepare('SELECT closed_at FROM jobs WHERE id = ?').get(jobId(job({ externalId: '1' }))).closed_at,
    null);
  // Scoped to one board at one company: another company's postings were not
  // part of this fetch and say nothing about whether they are still open.
  t.is('another company is untouched',
    db.prepare('SELECT COUNT(*) n FROM jobs WHERE closed_at IS NOT NULL').get().n, 1);
  t.is('running it again closes nothing new', markClosed(db, 'greenhouse', 'Acme', t1), 0);
}

t.section('vector blobs');
{
  // Embeddings are cached in SQLite so re-ranking takes seconds instead of
  // minutes. A lossy round trip would not error -- it would just quietly
  // rank everything wrongly.
  const v = [0.1, -0.25, 0.5, 0];
  const back = fromBlob(toBlob(v));
  t.is('length survives', back.length, v.length);
  t.ok('values survive to float32 precision',
    back.every((x, i) => Math.abs(x - v[i]) < 1e-6));
}
t.is('a null blob reads back as null', fromBlob(null), null);
t.is('an undefined blob reads back as null', fromBlob(undefined), null);
t.eq('an empty vector round-trips', fromBlob(toBlob([])), []);
{
  const big = Array.from({ length: 384 }, (_, i) => Math.sin(i) / 2);
  const back = fromBlob(toBlob(big));
  t.is('a full 384-dimension vector keeps every dimension', back.length, 384);
  t.ok('and every dimension survives', back.every((x, i) => Math.abs(x - big[i]) < 1e-6));
}
{
  // Stored blobs are read back out of a larger SQLite buffer, so the offset
  // has to be honoured or every vector after the first is garbage.
  const db = open(':memory:');
  upsertJob(db, job(), '2026-11-01T00:00:00.000Z');
  const id = jobId(job());
  const v = Array.from({ length: 384 }, (_, i) => (i % 7) / 10);
  db.prepare('UPDATE jobs SET embedding = ? WHERE id = ?').run(toBlob(v), id);
  const back = fromBlob(db.prepare('SELECT embedding FROM jobs WHERE id = ?').get(id).embedding);
  t.is('a vector read back from SQLite keeps its length', back.length, 384);
  t.ok('and its values', back.every((x, i) => Math.abs(x - v[i]) < 1e-6));
}

t.section('a changed posting loses its stale vector');
{
  const vecOf = (db) => db.prepare('SELECT embedding FROM jobs').get().embedding;
  const seed = () => {
    const db = open(':memory:');
    upsertJob(db, job(), 't0');
    db.prepare('UPDATE jobs SET embedding = ?').run(toBlob([0.1, 0.2]));
    return db;
  };
  let db = seed();
  upsertJob(db, job(), 't1');
  t.ok('seen again unchanged, the vector is kept', vecOf(db) !== null);
  upsertJob(db, job({ description: '' }), 't2');
  t.ok('an empty list-call description is not a change', vecOf(db) !== null);
  // The tokenizer cannot see whitespace; a stripHtml tweak once made every
  // Greenhouse body differ by blank lines alone.
  upsertJob(db, job({ description: '\n\nLead   a\n\n\nteam. ' }), 't2b');
  t.ok('a whitespace-only difference is not a change', vecOf(db) !== null);
  upsertJob(db, job({ title: 'Director of Engineering' }), 't3');
  t.is('a retitled posting is re-embedded', vecOf(db), null);

  db = seed();
  upsertJob(db, job({ location: 'Berlin' }), 't1');
  t.is('a moved posting is re-embedded', vecOf(db), null);

  db = seed();
  upsertJob(db, job({ description: 'Lead two teams.' }), 't1');
  t.is('a rewritten description is re-embedded', vecOf(db), null);
  t.is('and the new text is stored', db.prepare('SELECT description FROM jobs').get().description,
    'Lead two teams.');
}

t.section('closeStale: an aggregator closes on a grace period');
{
  const { closeStale } = await import('../src/db.js');
  const db = open(':memory:');
  const now = '2026-12-10T00:00:00.000Z';
  const ago = (d) => new Date(new Date(now) - d * 86400000).toISOString();
  const b = (id) => job({ source: 'workable-board', externalId: id });
  upsertJob(db, b('old'), ago(6));
  upsertJob(db, b('recent'), ago(2));
  upsertJob(db, b('tonight'), now);
  upsertJob(db, job({ externalId: 'gh' }), ago(30)); // another source entirely
  t.is('closes only what has gone unseen past the window', closeStale(db, 'workable-board', 4, now), 1);
  const open_ = db.prepare(`SELECT title FROM jobs WHERE source = 'workable-board'
    AND closed_at IS NULL`).all().length;
  t.is('a posting missed for two nights stays open', open_, 2);
  t.is('another source is never touched',
    db.prepare("SELECT closed_at FROM jobs WHERE source = 'greenhouse'").get().closed_at, null);
  upsertJob(db, b('old'), now);
  t.is('a closed posting that comes back is reopened',
    db.prepare(`SELECT closed_at FROM jobs WHERE source = 'workable-board' AND last_seen_at = ?
      AND closed_at IS NULL`).all(now).length, 2);
}

t.section('retired columns are dropped on open');
{
  // A database written before the province level was folded away still has
  // the column; nothing writes it any more, so opening must remove it.
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'jobagent-db-'));
  const path = join(dir, 'old.db');
  let db = open(path);
  db.exec('ALTER TABLE jobs ADD COLUMN province TEXT');
  upsertJob(db, job());
  db.close();
  db = open(path);
  const cols = db.prepare('PRAGMA table_info(jobs)').all().map((c) => c.name);
  t.ok('province is gone', !cols.includes('province'));
  t.is('and the rows survive', db.prepare('SELECT COUNT(*) n FROM jobs').get().n, 1);
  db.close();
  rmSync(dir, { recursive: true, force: true });
}

t.done();
