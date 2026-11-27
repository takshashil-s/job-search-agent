/**
 * LLM-score the embedding-ranked shortlist.
 *
 *   npm run score -- --top 20            score the top 20 not yet scored
 *   npm run score -- --top 20 --redo     re-score even if cached
 *   npm run score -- --dry-run           show what would be sent, spend nothing
 *
 * Only the shortlist is ever sent, and every verdict is cached by job id, so a
 * posting costs exactly one call for its lifetime.
 */
import { readFileSync, existsSync } from 'node:fs';
import { open } from './db.js';
import { makeClient, NoProviderError, RateLimited, GEMINI_MODEL } from './lib/llm.js';
import { candidateText, levelRule } from './lib/profile-parse.js';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const has = (n) => argv.includes(`--${n}`);

const TOP = Number(flag('top', 20));
const DRY = has('dry-run');
const REDO = has('redo');

if (!existsSync('profile.json')) {
  console.error('No profile.json.');
  process.exit(1);
}
const profile = JSON.parse(readFileSync('profile.json', 'utf8'));
const resume = profile.resume_text
  || (profile.resume_file && existsSync(profile.resume_file)
      ? readFileSync(profile.resume_file, 'utf8') : '');

const db = open();

// --- schema the model must return -------------------------------------------
const SCHEMA = {
  type: 'object',
  properties: {
    fit: { type: 'integer', description: '0-100 overall fit' },
    verdict: { type: 'string', enum: ['strong', 'worth applying', 'stretch', 'poor'] },
    level_match: {
      type: 'string',
      enum: ['below', 'right', 'above'],
      description: 'seniority of the role vs the candidate',
    },
    sponsorship: {
      type: 'string',
      enum: ['offered', 'denied', 'unstated'],
      description: 'what the posting says about visa sponsorship, not what you infer',
    },
    salary_range: { type: 'string', description: 'pay range if the posting states one, else ""' },
    strengths: { type: 'array', items: { type: 'string' }, description: '2-4 concrete matches' },
    gaps: { type: 'array', items: { type: 'string' }, description: '1-3 genuine gaps' },
    pitch: { type: 'string', description: '2-3 sentence cover-letter opening in the first person' },
  },
  required: ['fit', 'verdict', 'level_match', 'sponsorship', 'salary_range', 'strengths', 'gaps', 'pitch'],
};

const PROMPT = (job, candidate) => `You are screening one job for one candidate. Be blunt: an inflated score wastes their time.

CANDIDATE
${candidate}

JOB
Company: ${job.company}
Title: ${job.title}
Location: ${job.location || 'unstated'}
---
${(job.description || '(no description available)').slice(0, 6000)}
---

Rules:
- "sponsorship" must reflect what the posting LITERALLY says about visa sponsorship or work authorisation. If it is silent, answer "unstated". Do not infer from the country.
- "salary_range" must be copied from the posting if present; otherwise "".
- "level_match": ${levelRule(profile)}
- Weigh what the candidate says they want. A role that contradicts it (place, work mode, pay, company type) cannot be "strong".
- "gaps" must be real. If the posting demands a stack or domain they lack, say so.
- "pitch" is the opening of a cover letter in the candidate's own voice. No greeting, no "I am writing to apply". Specific to this company.`;

// --- pick the shortlist ------------------------------------------------------
//
// One role advertised in five countries is five rows but one job. Filtering
// `llm_fit IS NULL` in WHERE (i.e. before grouping) made each run re-group the
// still-unscored copies and pay for the same role again -- Elastic cost two
// calls for one opening and had three more queued. So the scored check is a
// HAVING over the whole group, and MAX(score) makes the other columns come
// from the best-scoring row rather than an arbitrary one.
const scoredCheck = REDO ? '' : 'HAVING SUM(CASE WHEN llm_fit IS NOT NULL THEN 1 ELSE 0 END) = 0';

const rows = db.prepare(`SELECT id, company, title, location, description, url,
                                MAX(score) AS score, tier, region, COUNT(*) AS variants
  FROM jobs
  WHERE status = 'ranked' AND closed_at IS NULL AND description <> ''
  GROUP BY company, LOWER(title)
  ${scoredCheck}
  ORDER BY score DESC LIMIT ?`).all(TOP);

if (!rows.length) {
  console.log('Nothing to score. (Already cached? Use --redo to force.)');
  process.exit(0);
}

const candidate = candidateText(profile, resume, 4000);
const estPrompt = rows.reduce((n, r) => n + Math.ceil((PROMPT(r, candidate).length) / 4), 0);

console.log(`${rows.length} posting(s) to score · ~${estPrompt.toLocaleString()} prompt tokens estimated`);
console.log(`model: ${GEMINI_MODEL} (Groq fallback if rate-limited)\n`);

if (DRY) {
  for (const r of rows) console.log(`  ${r.score.toFixed(3)}  ${r.company} — ${r.title}`);
  console.log('\n--dry-run: nothing sent, nothing spent.');
  process.exit(0);
}

// --- score -------------------------------------------------------------------
const client = makeClient({ perMinute: Number(flag('rpm', 10)) });

// Write the verdict to every posting of the role, not just the row we sent.
// Otherwise the siblings stay unscored and the next run pays for them again.
const save = db.prepare(`UPDATE jobs SET llm_fit = ?, llm_verdict = ?, llm_level = ?,
  llm_sponsorship = ?, llm_salary = ?, llm_strengths = ?, llm_gaps = ?, llm_pitch = ?,
  llm_model = ?, llm_at = ?
  WHERE company = ? AND LOWER(title) = LOWER(?)`);

let ok = 0, failed = 0;
for (const [i, job] of rows.entries()) {
  const label = `${job.company} — ${job.title}`.slice(0, 54);
  try {
    const { json: r, provider, model } = await client.ask(PROMPT(job, candidate), SCHEMA);
    const { changes } = save.run(r.fit, r.verdict, r.level_match, r.sponsorship, r.salary_range,
      JSON.stringify(r.strengths), JSON.stringify(r.gaps), r.pitch,
      `${provider}:${model}`, new Date().toISOString(), job.company, job.title);
    ok++;
    const spread = changes > 1 ? ` (applied to ${changes} listings)` : '';
    const via = provider === 'gemini' ? '' : `  [${provider}]`;
    console.log(`  [${String(i + 1).padStart(2)}/${rows.length}] ${String(r.fit).padStart(3)} ${r.verdict.padEnd(15)} ${label}${spread}${via}`);
  } catch (err) {
    failed++;
    if (err instanceof NoProviderError) {
      console.error(`\nNo LLM provider available: ${err.message}`);
      console.error('Add GEMINI_API_KEY to .env (https://aistudio.google.com/apikey).');
      break;
    }
    // Every provider is benched: waiting would only burn Actions minutes.
    // Unscored roles are picked up first on a later night.
    if (err instanceof RateLimited && /every configured/.test(err.message)) {
      console.error(`\nStopping: ${err.message}. The ${rows.length - i} remaining role(s) are scored on a later night.`);
      break;
    }
    console.error(`  [${String(i + 1).padStart(2)}/${rows.length}] FAILED ${label}: ${err.message.slice(0, 90)}`);
  }
}

const { calls, totalTokens } = client.stats;
console.log(`\n${ok} scored · ${failed} failed · ${calls} API call(s) · ${totalTokens.toLocaleString()} tokens`);
db.close();
