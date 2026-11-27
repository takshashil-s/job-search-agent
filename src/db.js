import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const DB_PATH = process.env.JOB_AGENT_DB ?? 'data/jobs.db';

export function jobId({ source, company, externalId }) {
  return createHash('sha1').update(`${source}:${company}:${externalId}`).digest('hex').slice(0, 16);
}

export function open(path = DB_PATH) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // node:sqlite has no db.pragma(); a PRAGMA is just a statement.
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id            TEXT PRIMARY KEY,
      source        TEXT NOT NULL,
      company       TEXT NOT NULL,
      title         TEXT NOT NULL,
      location      TEXT,
      url           TEXT,
      department    TEXT,
      description   TEXT,
      posted_at     TEXT,
      detail        TEXT,          -- JSON, for deferred description fetches
      first_seen_at TEXT NOT NULL,
      last_seen_at  TEXT NOT NULL,
      closed_at     TEXT,
      score         REAL,
      embedding     BLOB,
      status        TEXT NOT NULL DEFAULT 'new'  -- new|ranked|skipped|applied
    );
    CREATE INDEX IF NOT EXISTS idx_jobs_score  ON jobs(score DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_seen   ON jobs(first_seen_at DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);

    -- Answer bank: every novel application question costs one LLM call, ever.
    CREATE TABLE IF NOT EXISTS answers (
      question   TEXT PRIMARY KEY,
      answer     TEXT NOT NULL,
      source     TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at  TEXT NOT NULL,
      finished_at TEXT,
      found       INTEGER DEFAULT 0,
      new_count   INTEGER DEFAULT 0,
      errors      TEXT
    );
  `);

  // Structured match signals. Added by migration so existing databases keep
  // their cached embeddings instead of needing a full re-embed.
  const columns = new Set(db.prepare('PRAGMA table_info(jobs)').all().map((c) => c.name));
  for (const [name, decl] of [
    ['embed_score', 'REAL'],   // raw cosine, before structured adjustment
    ['tier', 'TEXT'],          // primary | fallback | lead-other | ic | null
    // The four levels of PLACES, coarsest first. Any of them may be null:
    // plenty of postings name no city.
    ['continent', 'TEXT'],
    ['region', 'TEXT'],        // world region, or 'remote' when nothing else is known
    ['country', 'TEXT'],
    ['city', 'TEXT'],
    ['industry', 'TEXT'],      // see INDUSTRIES in src/lib/match.js
    ['sub_industry', 'TEXT'],  // a key inside that industry's `sub` map
    ['sponsorship', 'TEXT'],   // offered | denied | unknown | n/a
    ['reasons', 'TEXT'],       // why this score, shown in the digest
    // LLM verdicts. Cached per job so a posting costs one API call, ever.
    ['llm_fit', 'INTEGER'],
    ['llm_verdict', 'TEXT'],
    ['llm_level', 'TEXT'],
    ['llm_sponsorship', 'TEXT'],
    ['llm_salary', 'TEXT'],
    ['llm_strengths', 'TEXT'],
    ['llm_gaps', 'TEXT'],
    ['llm_pitch', 'TEXT'],
    ['llm_model', 'TEXT'],
    ['llm_at', 'TEXT'],
    // Application lifecycle. Deliberately separate from `status`, which is
    // pipeline state (new/ranked/skipped) and gets rewritten on every rank.
    ['track', 'TEXT'],       // see src/lib/states.js
    ['track_at', 'TEXT'],
    ['track_note', 'TEXT'],
    // Country whose government register lists this employer as a visa sponsor.
    ['licensed_sponsor', 'TEXT'],
  ]) {
    if (!columns.has(name)) db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${decl}`);
  }

  // The old single-sector flag, replaced by `industry`. Dropped rather than
  // left behind: a stale column that nothing writes is the kind of thing a
  // later query reads by mistake and believes.
  if (columns.has('bfsi')) db.exec('ALTER TABLE jobs DROP COLUMN bfsi');
  // Likewise the state/province level, folded into its country.
  if (columns.has('province')) db.exec('ALTER TABLE jobs DROP COLUMN province');

  // 'saas' became 'software' when the catalogue grew sub-sectors. The next
  // rank re-tags everything anyway, but until it runs the dashboard would
  // print the raw key for want of a label.
  db.exec("UPDATE jobs SET industry = 'software' WHERE industry = 'saas'");

  return db;
}

/**
 * Run `fn` inside one transaction, rolling back if it throws. node:sqlite has
 * no db.transaction(), and it matters here for speed as much as atomicity:
 * thousands of upserts each in their own implicit transaction is a fsync
 * apiece. Not re-entrant -- nothing here nests them.
 */
export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** Equal once whitespace is ignored -- the only difference the model cannot see. */
export const sameText = (a, b) => squash(a) === squash(b);

/** Upsert a listing. Returns true when this is the first time we've seen it. */
export function upsertJob(db, job, now = new Date().toISOString()) {
  const id = jobId(job);
  const existing = db.prepare('SELECT title, location, description FROM jobs WHERE id = ?').get(id);

  if (existing) {
    // Never overwrite a fetched description with an empty one from a list call.
    const desc = job.description ?? '';
    const loc = job.location ?? '';

    // The vector is built from title, location and description, so when any
    // of them changes it is dropped and the next rank re-embeds the posting.
    // Without this a retitled role kept ranking as what it used to be.
    //
    // Compared with whitespace collapsed. The tokenizer ignores whitespace, so
    // it cannot move the vector -- but a tweak to stripHtml's blank-line
    // handling made every Greenhouse body differ by newlines alone, and a
    // byte compare would have re-embedded 3,472 postings for nothing.
    const changed = !sameText(existing.title, job.title)
      || !sameText(existing.location, loc)
      || (desc !== '' && !sameText(existing.description, desc));

    db.prepare(`UPDATE jobs SET last_seen_at = ?, closed_at = NULL,
                embedding = CASE WHEN ? THEN NULL ELSE embedding END,
                title = ?, location = ?, url = ?,
                description = CASE WHEN ? <> '' THEN ? ELSE description END
                WHERE id = ?`)
      .run(now, changed ? 1 : 0, job.title, loc, job.url ?? '', desc, desc, id);
    return false;
  }

  db.prepare(`INSERT INTO jobs
    (id, source, company, title, location, url, department, description, posted_at,
     detail, first_seen_at, last_seen_at)
    VALUES (@id, @source, @company, @title, @location, @url, @department, @description,
            @posted_at, @detail, @now, @now)`)
    .run({
      id, source: job.source, company: job.company, title: job.title,
      location: job.location ?? '', url: job.url ?? '', department: job.department ?? null,
      description: job.description ?? '', posted_at: job.postedAt ?? null,
      detail: job.detail ? JSON.stringify(job.detail) : null, now,
    });
  return true;
}

/**
 * For an aggregator (one query, many employers), close what has gone unseen
 * for `days`. A company board lists everything it has, so one missed run
 * means gone; a relevance-ranked search does not, so it gets a grace period
 * and a posting that comes back is simply reopened by upsertJob.
 */
export function closeStale(db, source, days, now = new Date().toISOString(), company = null) {
  const cutoff = new Date(new Date(now) - days * 86400000).toISOString();
  // `company` narrows it to one board: a capped keyword search of a single
  // employer's site has the same "the tail is not gone" property.
  return Number(db.prepare(`UPDATE jobs SET closed_at = ?
    WHERE source = ? AND last_seen_at < ? AND closed_at IS NULL
      AND (? IS NULL OR company = ?)`)
    .run(now, source, cutoff, company, company).changes);
}

/** Postings not seen in this run are presumed filled/withdrawn. */
export function markClosed(db, source, company, now = new Date().toISOString()) {
  return db.prepare(`UPDATE jobs SET closed_at = ?
    WHERE source = ? AND company = ? AND last_seen_at < ? AND closed_at IS NULL`)
    .run(now, source, company, now).changes;
}

export const toBlob = (arr) => Buffer.from(new Float32Array(arr).buffer);
export const fromBlob = (buf) =>
  buf ? Array.from(new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)) : null;
