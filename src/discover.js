import { readFileSync, existsSync } from 'node:fs';
import { sources } from './sources/index.js';
import { open, upsertJob, markClosed, closeStale, transaction } from './db.js';
import { entryKey } from './lib/entry-key.js';
import { applySearchPlan } from './lib/search-plan.js';

/**
 * Companies come from two files: the one you can hand-edit, and the one
 * discover-companies.js generates. They're merged here rather than written
 * into a single file so auto-discovery can never clobber your own entries.
 * Duplicates are collapsed on the identity each adapter actually keys on.
 */
function loadCompanies() {
  const files = [
    process.env.JOB_AGENT_COMPANIES ?? 'companies.json',
    'companies.generated.json',
  ];
  const merged = {};
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const [ats, entries] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) {
      if (ats.startsWith('_') || !Array.isArray(entries)) continue;
      merged[ats] ??= [];
      for (const e of entries) {
        const key = entryKey(e);
        if (!merged[ats].some((x) => entryKey(x) === key)) {
          merged[ats].push(e);
        }
      }
    }
  }
  return merged;
}

// Keyword searches come from the candidate's titles, never from a hard-coded role.
const profile = existsSync('profile.json') ? JSON.parse(readFileSync('profile.json', 'utf8')) : {};
const config = applySearchPlan(loadCompanies(), profile);
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));

const db = open();
const now = new Date().toISOString();
const run = db.prepare('INSERT INTO runs (started_at) VALUES (?)').run(now);
const errors = [];
let found = 0, created = 0, closed = 0;
let aggregatorFailed = false;

for (const [sourceName, entries] of Object.entries(config)) {
  if (sourceName.startsWith('_')) continue;
  const source = sources[sourceName];
  if (!source) { errors.push(`unknown source: ${sourceName}`); continue; }
  if (only.length && !only.includes(sourceName)) continue;

  for (const entry of entries) {
    const label = `${sourceName}/${entry.company ?? entry.slug ?? entry.tenant
      ?? `"${entry.query}"${entry.location ? ` in ${entry.location}` : ''}`}`;
    try {
      const jobs = await source.listJobs(entry);
      const newCount = transaction(db, () => {
        let n = 0;
        for (const job of jobs) if (upsertJob(db, job, now)) n++;
        return n;
      });
      const company = entry.company ?? entry.slug ?? entry.tenant;

      // A partial fetch must NEVER close anything. markClosed treats "not
      // seen this run" as "gone", which is only true when the run saw the
      // WHOLE board. Workday throttles its large boards mid-pagination, and
      // the adapter keeps what it collected rather than losing it — so a
      // single 429 on page 3 of Salesforce closed 1,560 live postings and
      // the corpus fell from 22,080 to 12,100 with no error anywhere.
      // An aggregator spans many employers, so it is closed once per source
      // after all its queries have run (below), never per entry.
      // A CAPPED keyword search stopped at maxPages on purpose: what lies past
      // it is lower-relevance, not gone, so it closes on the grace period.
      const gone = jobs.partial || source.aggregator ? 0
        : jobs.capped ? closeStale(db, sourceName, 4, now, company)
          : markClosed(db, sourceName, company, now);
      if (jobs.partial) {
        console.warn(`    ${label}: partial fetch — nothing closed (would have been misread as gone)`);
      }
      found += jobs.length; created += newCount; closed += gone;
      console.log(
        `  ${label.padEnd(34)} ${String(jobs.length).padStart(4)} listed  ` +
        `${String(newCount).padStart(3)} new  ${String(gone).padStart(3)} closed` +
        (source.deferDescription ? '  (descriptions deferred)' : '')
      );
    } catch (err) {
      errors.push(`${label}: ${err.message}`);
      console.error(`  ${label.padEnd(34)} FAILED: ${err.message}`);
      if (source.aggregator) aggregatorFailed = true;
    }
  }

  // Close an aggregator's postings once, after all its queries -- and only
  // when every query ran: a failed query saw nothing, which says nothing.
  if (source.aggregator && entries.length) {
    if (aggregatorFailed) {
      console.warn(`    ${sourceName}: a query failed — nothing closed`);
    } else {
      const gone = closeStale(db, sourceName, source.staleDays ?? 4, now);
      closed += gone;
      if (gone) console.log(`  ${sourceName.padEnd(34)} ${String(gone).padStart(3)} closed (unseen ${source.staleDays ?? 4}+ days)`);
    }
  }
  aggregatorFailed = false;
}

db.prepare('UPDATE runs SET finished_at = ?, found = ?, new_count = ?, errors = ? WHERE id = ?')
  .run(new Date().toISOString(), found, created, errors.join('; ') || null, run.lastInsertRowid);

console.log(`\n${found} listed · ${created} new · ${closed} closed · ${errors.length} source error(s)`);
if (created) {
  console.log('\nNewest:');
  for (const r of db.prepare(
    `SELECT company, title, location FROM jobs WHERE first_seen_at = ?
     ORDER BY company LIMIT 10`).all(now)) {
    console.log(`  ${r.company} — ${r.title}${r.location ? ` (${r.location})` : ''}`);
  }
}
db.close();
process.exit(errors.length && !found ? 1 : 0);
