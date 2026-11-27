/**
 * Email the shortlist.
 *
 *   npm run email -- --new-since 24
 *   npm run email -- --dry-run          render to stdout, send nothing
 *   npm run email -- --force            send even when nothing is new
 *
 * Send-only: SMTP with a Gmail app password, no OAuth, no mailbox access. The
 * agent can never read your inbox because it never authenticates for reading.
 */
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import nodemailer from 'nodemailer';
import { open } from './db.js';
import { loadEnv } from './lib/env.js';
import { HIDDEN, IN_FLIGHT, sqlNotIn } from './lib/states.js';
import { industryLabel, subIndustryLabel } from './lib/match.js';

loadEnv();

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const has = (n) => argv.includes(`--${n}`);

const TOP = Number(flag('top', 20));
const MIN = Number(flag('min-score', 0));
const NEW_SINCE = flag('new-since', null);
const DRY = has('dry-run');
const FORCE = has('force');

const db = open();

// ---------------------------------------------------------------- data
const where = ["status = 'ranked'", 'closed_at IS NULL', 'score >= @min',
  sqlNotIn(HIDDEN),
  sqlNotIn(IN_FLIGHT)];
const params = { min: MIN, top: TOP };
// A window alone re-sends the same roles on every run inside it. With a
// backstop cron two hours after the primary, "new in the last 48h" would mean
// an identical second email every single day. So the cutoff is the LATER of
// the requested window and the last successful send.
db.exec(`CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
const lastSent = db.prepare("SELECT value FROM meta WHERE key = 'last_email_at'").get()?.value;

if (NEW_SINCE || lastSent) {
  const windowStart = NEW_SINCE
    ? new Date(Date.now() - Number(NEW_SINCE) * 3600000).toISOString()
    : null;
  params.cutoff = [windowStart, lastSent].filter(Boolean).sort().pop();
  where.push('first_seen_at >= @cutoff');
}

// Same collapse as rank.js: one role listed per country is still one job.
const rows = db.prepare(`SELECT company, title, location, url, source, track,
    MIN(SUBSTR(id, 1, 6)) AS short,
    MAX(score) AS score, tier, region, industry, sub_industry, sponsorship,
    llm_fit, llm_verdict, llm_level, llm_sponsorship, llm_salary,
    llm_strengths, llm_gaps, llm_pitch, MAX(licensed_sponsor) AS licensed_sponsor, COUNT(*) AS variants
  FROM jobs WHERE ${where.join(' AND ')}
  GROUP BY company, LOWER(title)
  ORDER BY COALESCE(llm_fit, 0) DESC, score DESC
  LIMIT @top`).all(params);

const totals = db.prepare(`SELECT COUNT(*) AS open,
    SUM(CASE WHEN status = 'ranked' THEN 1 ELSE 0 END) AS ranked
  FROM jobs WHERE closed_at IS NULL`).get();

if (!rows.length && !FORCE) {
  console.log('Nothing to report — no email sent. (--force to send anyway.)');
  process.exit(0);
}

// ---------------------------------------------------------------- render
import { esc, roleRow } from './lib/email-render.js';

// Local date, not toISOString(): in any timezone ahead of UTC, a digest read
// early in the morning would otherwise be headed with yesterday's date.
const date = new Date().toLocaleDateString('en-CA', {
  timeZone: process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone,
});
const scope = NEW_SINCE ? `new in the last ${NEW_SINCE}h` : 'current shortlist';
const dash = (process.env.DASH_URL || '').replace(/\/$/, '');
// The tracker button vanishes silently without this, which is exactly how it
// shipped: the CI email step had the SMTP secrets but not DASH_URL, and the
// only symptom was a missing link nobody could explain from the logs.
if (!dash) console.warn('  note: DASH_URL not set — the email will have no tracker link.');
const notable = rows.filter((r) => r.llm_verdict === 'strong' || r.llm_verdict === 'worth applying').length;

// Tables and inline styles only: email clients do not support flexbox or grid.
const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:720px;margin:0 auto;color:#24292f">
  <h2 style="margin:0 0 4px;font-size:18px">Job digest — ${date}</h2>
  <p style="margin:0 0 16px;color:#57606a;font-size:13px">
    ${rows.length} role${rows.length === 1 ? '' : 's'} · ${scope} ·
    ${notable} worth a look · ${totals.ranked?.toLocaleString() ?? 0} ranked of ${totals.open?.toLocaleString() ?? 0} open
  </p>
  ${dash ? `<p style="margin:0 0 16px">
    <a href="${esc(dash)}" style="display:inline-block;background:#0969da;color:#fff;
       text-decoration:none;border-radius:6px;padding:8px 16px;font-size:13px;font-weight:600">
      Open the tracker &rarr;</a>
    <span style="color:#57606a;font-size:12px;margin-left:10px">mark applied, skip, or move to interviewing</span>
  </p>` : ''}
  <table style="border-collapse:collapse;width:100%;border:1px solid #d0d7de;border-radius:6px">
    <thead><tr style="background:#f6f8fa">
      <th style="padding:8px;text-align:left;font-size:11px;color:#57606a;text-transform:uppercase">Fit</th>
      <th style="padding:8px;text-align:left;font-size:11px;color:#57606a;text-transform:uppercase">Role</th>
      <th style="padding:8px;text-align:right;font-size:11px;color:#57606a;text-transform:uppercase">Signals</th>
    </tr></thead>
    <tbody>${rows.map(roleRow).join('')}</tbody>
  </table>
  <p style="color:#57606a;font-size:12px;margin-top:16px">
    Fit is the LLM's 0–100 read of the posting against your resume. "NO sponsorship"
    means the posting states it explicitly — those cannot hire you.
    ${dash ? 'Roles you mark in the tracker stop appearing here.' : ''}
  </p>
  <p style="color:#8c959f;font-size:11px;margin-top:12px">
    Sent by <a href="https://github.com/takshashil-s/job-search-agent" style="color:#8c959f">job-search-agent</a>, created by Takshashil Shambharkar.
  </p>
</div>`;

const text = [
  `Job digest — ${date}`,
  `${rows.length} roles · ${scope} · ${notable} worth a look`,
  ...(dash ? ['', `Tracker: ${dash}`] : []),
  '',
  ...rows.map((r) => {
    const sp = r.llm_sponsorship ?? r.sponsorship;
    return [
      `${String(r.llm_fit ?? '–').padStart(3)} ${r.llm_verdict ?? 'not scored'}`,
      `    ${r.company} — ${r.title}`,
      `    ${r.location || 'location unstated'}` + `${r.sub_industry ? ` · ${subIndustryLabel(r.sub_industry)}`
        : r.industry ? ` · ${industryLabel(r.industry)}` : ''}` +
        `${sp === 'denied' ? ' · NO SPONSORSHIP' : sp === 'offered' ? ' · sponsors' : ''}` +
        `${r.llm_salary ? ` · ${r.llm_salary}` : ''}`,
      `    ${r.url}`,
    ].join('\n');
  }),
  '',
  '—',
  'Sent by job-search-agent, created by Takshashil Shambharkar: https://github.com/takshashil-s/job-search-agent',
].join('\n');

const subject = rows.length
  ? `${rows.length} job match${rows.length === 1 ? '' : 'es'}` +
    (rows[0]?.company ? ` — top: ${rows[0].company} ${rows[0].title}`.slice(0, 80) : '')
  : 'Job digest — nothing new';

// ---------------------------------------------------------------- send
if (DRY) {
  writeFileSync('digest-preview.html', html);
  console.log(text);
  console.log(`\nSubject: ${subject}`);
  console.log('--dry-run: wrote digest-preview.html, sent nothing.');
  process.exit(0);
}

const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;
const to = process.env.SMTP_TO || user;

if (!user || !pass) {
  console.error('Email not configured — skipping send.');
  console.error('  Add to .env (or repository secrets):');
  console.error('    SMTP_USER=you@gmail.com');
  console.error('    SMTP_PASS=<16-char Gmail app password, needs 2FA enabled>');
  console.error('    SMTP_TO=you@gmail.com        # optional, defaults to SMTP_USER');
  console.error('  App passwords: https://myaccount.google.com/apppasswords');
  process.exit(0); // not a pipeline failure
}

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT || 465),
  secure: Number(process.env.SMTP_PORT || 465) === 465,
  auth: { user, pass },
});

try {
  const info = await transport.sendMail({
    from: `job-agent <${user}>`, to, subject, text, html,
  });
  console.log(`Sent ${rows.length} role(s) to ${to} (${info.messageId})`);
  // Recorded only after a confirmed send, so a failure does not silently
  // swallow the roles it would have carried.
  db.prepare(`INSERT INTO meta (key, value) VALUES ('last_email_at', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(new Date().toISOString());
} catch (err) {
  // Gmail rejects the account password; only an app password works.
  const hint = /Username and Password not accepted|BadCredentials/i.test(err.message)
    ? '\n  Gmail rejected the credentials. SMTP_PASS must be a 16-character APP password\n' +
      '  (2FA required), not your account password: https://myaccount.google.com/apppasswords'
    : '';
  console.error(`Send failed: ${err.message}${hint}`);
  process.exit(1);
}

db.close();
