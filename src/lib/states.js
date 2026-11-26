/**
 * Application lifecycle states, in one place.
 *
 * These were spelled out separately in track.js, digest.js, email.js, the
 * Worker and the dashboard page — with the hidden set written twice as a raw
 * SQL literal. Adding a state meant finding all six, and missing one meant a
 * role you had closed out quietly reappearing in tomorrow's email.
 */

/** Still live. Shown in their own view, kept out of the email. */
export const IN_FLIGHT = ['applied', 'interviewing', 'offer'];

/** Closed out, one way or another. Hidden from the digest and the email. */
export const HIDDEN = ['rejected', 'dismissed', 'expired'];

export const STATES = [...IN_FLIGHT, ...HIDDEN];

export const LABELS = {
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  rejected: 'Rejected',
  dismissed: 'Not for me',
  // The posting itself is gone — pulled, filled, or closed to applications.
  // Distinct from "not for me": nothing was wrong with the fit, there is
  // simply nothing to apply to, and it should never resurface.
  expired: 'No longer available',
};

/**
 * Inbox auto-expiry. A role nobody has acted on for this many days is closed
 * as "not for me", with AUTO_NOTE on it so the dashboard can say it was the
 * clock and not you. The clock starts when the role was first found, or when
 * you last moved it back to the inbox -- so restoring a role buys it a fresh
 * fourteen days instead of losing it again the next night.
 */
export const INBOX_EXPIRY_DAYS = 14;
export const AUTO_NOTE = `auto: untouched in the inbox for ${INBOX_EXPIRY_DAYS} days`;

/**
 * The expiry as one statement, so the Worker and the test run the SAME SQL
 * (D1 is SQLite). Binds: note, now (ISO), now (ISO), days.
 *
 * Only roles with no tracking row at all are touched: it can never overwrite
 * a state you set. ON CONFLICT DO NOTHING covers a click landing mid-run.
 */
export const EXPIRE_SQL = `INSERT INTO track (id, state, note, updated_at)
  SELECT r.id, 'dismissed', ?, ?
    FROM roles r
    LEFT JOIN track t ON t.id = r.id
    LEFT JOIN kept k ON k.id = r.id
   WHERE t.id IS NULL
     AND julianday(COALESCE(k.kept_at, r.first_seen_at, r.synced_at)) < julianday(?) - ?
  ON CONFLICT(id) DO NOTHING`;

/** A SQL fragment, so the filter cannot drift from this list. */
export const sqlNotIn = (list) => `COALESCE(track,'') NOT IN (${list.map((s) => `'${s}'`).join(',')})`;
