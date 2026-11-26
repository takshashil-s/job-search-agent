/**
 * Render the current shortlist as Markdown.
 *
 *   node src/digest.js --top 20 [--new-since 24] [--min-score 0.45]
 *
 * Writes to stdout so it can be piped into an email body, a file, or
 * $GITHUB_STEP_SUMMARY in CI.
 */
import { open } from './db.js';
import { HIDDEN, sqlNotIn } from './lib/states.js';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };

const TOP = Number(flag('top', 20));
const MIN = Number(flag('min-score', 0));
const NEW_SINCE = flag('new-since', null); // hours

const db = open();

// Roles you've dismissed or been rejected from stay out of the digest;
// otherwise the same shortlist reappears every morning and stops being read.
const where = ["status = 'ranked'", 'closed_at IS NULL', 'score >= @min',
  sqlNotIn(HIDDEN)];
const params = { min: MIN, top: TOP };
if (NEW_SINCE) {
  params.cutoff = new Date(Date.now() - Number(NEW_SINCE) * 3600000).toISOString();
  where.push('first_seen_at >= @cutoff');
}

// Same collapse as rank.js: one role advertised per country arrives as N
// postings and would otherwise fill the digest.
const rows = db.prepare(`SELECT company, title, location, source, url, posted_at, track,
                                MIN(SUBSTR(id, 1, 6)) AS short,
                                MAX(score) AS score, first_seen_at,
                                length(description) AS desc_len, COUNT(*) AS variants
  FROM jobs WHERE ${where.join(' AND ')}
  GROUP BY company, LOWER(title)
  ORDER BY score DESC LIMIT @top`).all(params);

const totals = db.prepare(`SELECT
    COUNT(*) AS open,
    SUM(CASE WHEN status = 'ranked'  THEN 1 ELSE 0 END) AS ranked,
    SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped
  FROM jobs WHERE closed_at IS NULL`).get();

const date = new Date().toISOString().slice(0, 10);
const scope = NEW_SINCE ? `new in the last ${NEW_SINCE}h` : 'all open postings';

console.log(`# Job digest — ${date}`);
console.log();
console.log(`${totals.open} open · ${totals.ranked} ranked · ${totals.skipped} excluded · showing ${scope}`);
console.log();

if (!rows.length) {
  console.log('_Nothing above the score threshold this run._');
} else {
  console.log('| # | id | Score | Company | Role | Location | Board |');
  console.log('|--:|----|------:|---------|------|----------|-------|');
  rows.forEach((r, i) => {
    const marker = r.desc_len ? '' : ' (no description yet)';
    console.log(
      `| ${i + 1} | \`${r.short}\` | ${r.score.toFixed(3)} | ${r.company} | [${r.title}](${r.url})${marker} ` +
      `| ${r.location || '—'} | ${r.source} |`
    );
  });
  if (rows.some((r) => !r.desc_len)) {
    console.log();
    console.log('_Rows marked "no description yet" need `npm run rank -- --hydrate`._');
  }
}

db.close();
