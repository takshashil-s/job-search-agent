-- Roles and tracking are SEPARATE tables on purpose: the nightly re-syncs
-- `roles` wholesale, and tracking must survive that untouched. Joining them at
-- read time means a re-sync can never wipe what you marked.

CREATE TABLE IF NOT EXISTS roles (
  id              TEXT PRIMARY KEY,
  company         TEXT NOT NULL,
  title           TEXT NOT NULL,
  location        TEXT,
  url             TEXT,
  source          TEXT,
  score           REAL,
  tier            TEXT,
  continent       TEXT,
  region          TEXT,
  country         TEXT,
  city            TEXT,
  industry        TEXT,
  sub_industry    TEXT,
  sponsorship     TEXT,
  llm_fit         INTEGER,
  llm_verdict     TEXT,
  llm_level       TEXT,
  llm_salary      TEXT,
  llm_gaps        TEXT,
  llm_pitch       TEXT,
  first_seen_at   TEXT,
  posted_at       TEXT,
  licensed_sponsor TEXT,          -- country whose government register lists the employer           -- the job board's own date; some boards omit it
  synced_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_roles_fit ON roles(llm_fit DESC);
CREATE INDEX IF NOT EXISTS idx_roles_seen ON roles(first_seen_at DESC);

CREATE TABLE IF NOT EXISTS track (
  id          TEXT PRIMARY KEY,
  state       TEXT NOT NULL,      -- applied | interviewing | offer | rejected | dismissed
  note        TEXT,
  updated_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_track_state ON track(state);

-- When a role was last moved BACK to the inbox. Inbox auto-expiry counts
-- from this rather than from first_seen_at, so restoring an auto-closed role
-- gives it a fresh window instead of closing it again the next night.
-- Its own table, like track, so the nightly re-sync of `roles` cannot touch it.
CREATE TABLE IF NOT EXISTS kept (
  id       TEXT PRIMARY KEY,
  kept_at  TEXT NOT NULL
);

-- Added for the Chrome extension.
--
-- The extension cannot read profile.json or the local SQLite answer bank, so
-- both live here and are pushed by `npm run sync`. Moving the answer bank to
-- D1 is an improvement regardless: a question answered on one machine is
-- answered everywhere.

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS answers (
  question   TEXT PRIMARY KEY,   -- normalised label
  answer     TEXT NOT NULL,
  source     TEXT,
  created_at TEXT NOT NULL
);
