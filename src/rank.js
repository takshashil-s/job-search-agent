import { readFileSync, existsSync } from 'node:fs';
import { open, toBlob, fromBlob } from './db.js';
import { sources } from './sources/index.js';
import { embed, chunk, dot, blend, normalize, toScore, useModel, modelKey } from './lib/embed.js';
import { buildIndex, licensedIn } from './lib/sponsors.js';
import {
  adjustScore, industryCompanies, industryLabel, subIndustryLabel, picksOf, placeLabel,
} from './lib/match.js';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const has = (n) => argv.includes(`--${n}`);
const TOP = Number(flag('top', 25));

if (!existsSync('profile.json')) {
  console.error('No profile.json — copy profile.example.json to profile.json and fill it in.');
  process.exit(1);
}
const profile = JSON.parse(readFileSync('profile.json', 'utf8'));

/**
 * Resumes are read as plain text. A PDF or DOCX would decode to mojibake and
 * embed as noise with no visible error, so refuse those outright rather than
 * producing scores that look fine and mean nothing.
 */
function readResume(p) {
  if (p.resume_text?.trim()) return p.resume_text;
  if (!p.resume_file) return '';

  // Missing or unreadable resume degrades to ranking on `want` alone, which is
  // still useful. Only a profile with neither is fatal (checked below).
  if (!existsSync(p.resume_file)) {
    console.warn(`  note: resume_file "${p.resume_file}" not found — ranking on \`want\` only.`);
    return '';
  }
  const buf = readFileSync(p.resume_file);
  const isBinary = buf.subarray(0, 4).toString('latin1') === '%PDF'
    || buf.subarray(0, 2).toString('latin1') === 'PK'
    || buf.subarray(0, Math.min(buf.length, 2048)).includes(0);
  if (isBinary) {
    console.warn(
      `  note: "${p.resume_file}" is not plain text (looks like PDF/DOCX) and was ignored.\n` +
      '        Paste the text into "resume_text", or save a .txt copy and point\n' +
      '        "resume_file" at that.'
    );
    return '';
  }
  return buf.toString('utf8');
}

const resume = readResume(profile);

const want = profile.want ?? {};

// `titles` may be a flat array or the tiered { primary, fallback, conditional }
// shape. Flatten either into the text used to build the query vector; the tier
// structure itself is consumed later by match.js, not by the embedding.
const allTitles = Array.isArray(want.titles)
  ? want.titles
  : [
      ...(want.titles?.primary ?? []),
      ...(want.titles?.fallback ?? []),
      ...(want.titles?.conditional?.titles ?? []),
    ];

// The targeted sectors go into the query vector as well as into the
// structured bonus, so "match on industry" also means the semantic half of
// the score leans that way. Labels, not keys: "Cybersecurity" embeds,
// "cybersecurity" as a slug would too but reads worse in the one place this
// text is ever printed.
const wantedSectors = [
  ...(want.industries ?? []).map(industryLabel),
  ...(want.sub_industries ?? []).map(subIndustryLabel),
].filter(Boolean);

const headerText = [
  allTitles.join(', '),
  (want.stack ?? []).join(', '),
  want.seniority,
  picksOf(want).map(placeLabel).join(', '),
  wantedSectors.join(', '),
  want.notes,
].filter(Boolean).join('. ');

if (!headerText && !resume) {
  console.error('profile.json has neither `want` fields nor resume text — nothing to rank against.');
  process.exit(1);
}

const db = open();

// The profile's "Posting languages" picks the model. Vectors from different
// models are not comparable, so a switch re-embeds everything once.
const { id: EMBED_MODEL } = useModel(modelKey(want));
db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
if (db.prepare("SELECT value FROM meta WHERE key = 'embed_model'").get()?.value !== EMBED_MODEL) {
  const { changes } = db.prepare('UPDATE jobs SET embedding = NULL WHERE embedding IS NOT NULL').run();
  db.prepare(`INSERT INTO meta (key, value) VALUES ('embed_model', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(EMBED_MODEL);
  if (changes) console.log(`  embedding model is now ${EMBED_MODEL}: re-embedding ${changes} posting(s) once`);
}

// ---- query vector (cheap: re-run any time you edit your resume or profile) ----
const qHeader = await embed(headerText || resume.slice(0, 900));
const qBody = resume
  ? normalize((await Promise.all(chunk(resume, 900, 4).map(embed)))
      .reduce((acc, v) => acc.map((x, i) => x + v[i])))
  : null;
const query = blend(qHeader, qBody, 0.5);

// ---- exclusions ----
// The \b is built from a plain string, not a template literal, where it would
// be a backspace char instead of a word boundary. Titles are regex-escaped so
// entries like "C++" or "Node.js" can't throw or overmatch.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// \b only marks a word/non-word transition, so anchoring a pattern that already
// ends in punctuation ("C++") would never match. Add each anchor only when the
// adjacent character of the pattern is itself a word character.
const wordRe = (t) => new RegExp(
  (/^\w/.test(t) ? '\\b' : '') + escapeRe(t) + (/\w$/.test(t) ? '\\b' : ''),
  'i'
);

const exTitles = (profile.exclude?.titles ?? []).map(wordRe);
const exCompanies = new Set((profile.exclude?.companies ?? []).map((c) => c.toLowerCase()));
const excluded = (j) =>
  exCompanies.has(j.company.toLowerCase()) || exTitles.some((re) => re.test(j.title));

// ---- embed any job that doesn't have a vector yet ----
const rows = db.prepare(`SELECT id, company, title, location, department, description,
                                url, source, detail, embedding
                         FROM jobs WHERE closed_at IS NULL`).all();

const setVec = db.prepare(`UPDATE jobs SET embedding = ?, embed_score = ?, score = ?,
  tier = ?, continent = ?, region = ?, country = ?, city = ?,
  industry = ?, sub_industry = ?, sponsorship = ?, licensed_sponsor = ?, reasons = ?, status = ? WHERE id = ?`);
const skip = db.prepare("UPDATE jobs SET status = 'skipped', score = NULL WHERE id = ?");

// Sponsorship is a ranking signal, not just a form answer: a posting that
// rules it out cannot hire him, however well it matches.
//
// Industry is resolved per company before scoring, not per posting -- see
// industryCompanies(). Scoring one ad at a time got Stripe wrong on 784 of 785.
const matchOpts = {
  needsSponsorship: profile.answers?.needs_sponsorship === true,
  homeCountries: profile.answers?.authorized_countries ?? [],
  industrySet: industryCompanies(
    db.prepare('SELECT company, description, department FROM jobs WHERE closed_at IS NULL').all(),
    want.industry_companies ?? {}
  ),
};
// Government registers of visa sponsors (npm run sponsors). Optional: without
// the file, nothing is marked and nothing else changes.
{
  const file = 'data/sponsors.json';
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    const index = buildIndex(saved);
    matchOpts.licensed = (company, country) => licensedIn(index, company, country);
    const age = Math.round((Date.now() - Date.parse(saved.updatedAt)) / 86400000);
    console.log(`  sponsor registers: ${[...index.keys()].join(', ')} (${age} day(s) old)`);
  } else {
    console.log('  sponsor registers: none yet (npm run sponsors)');
  }
}
{
  const byIndustry = new Map();
  for (const { industry } of matchOpts.industrySet.values()) {
    byIndustry.set(industry, (byIndustry.get(industry) ?? 0) + 1);
  }
  const summary = [...byIndustry].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
  console.log(`  ${matchOpts.industrySet.size} employer(s) tagged by industry${summary ? `: ${summary}` : ''}`);
}

/** Cosine similarity, then the structured title/region/industry adjustment. */
const scoreJob = (job, vec) => {
  const embedScore = toScore(dot(query, vec));
  const m = adjustScore(embedScore, job, want, matchOpts);
  return { embedScore, ...m };
};

const persist = (job, vec) => {
  const s = scoreJob(job, vec);
  setVec.run(toBlob(vec), s.embedScore, s.score, s.tier,
    s.continent, s.region, s.country, s.city,
    s.industry, s.sub_industry, s.sponsorship, s.licensed_sponsor, s.reasons.join(' · '), 'ranked', job.id);
};

const jobVector = async (j) => {
  const header = await embed(`${j.title}. ${j.company}. ${j.department ?? ''}. ${j.location ?? ''}`);
  if (!j.description) return header;
  const parts = await Promise.all(chunk(j.description, 900, 4).map(embed));
  const body = normalize(parts.reduce((acc, v) => acc.map((x, i) => x + v[i])));
  return blend(header, body, 0.35);
};

let embedded = 0, skipped = 0;
process.stdout.write(`Ranking ${rows.length} open postings`);
for (const j of rows) {
  if (excluded(j)) { skip.run(j.id); skipped++; continue; }
  let vec = fromBlob(j.embedding);
  if (!vec) { vec = await jobVector(j); embedded++; if (embedded % 100 === 0) process.stdout.write('.'); }
  persist(j, vec);
}
console.log(`\n  ${embedded} newly embedded · ${skipped} excluded · ${rows.length - skipped} scored`);

// ---- hydrate deferred descriptions for the top slice, then re-score those ----
if (has('hydrate')) {
  const need = db.prepare(`SELECT id, source, detail FROM jobs
    WHERE status = 'ranked' AND (description IS NULL OR description = '')
      AND detail IS NOT NULL ORDER BY score DESC LIMIT ?`).all(TOP);
  console.log(`\nHydrating ${need.length} deferred description(s)...`);
  for (const r of need) {
    const src = sources[r.source];
    if (!src?.fetchDescription) continue;
    try {
      const description = await src.fetchDescription({ detail: JSON.parse(r.detail) });
      if (!description) continue;
      db.prepare('UPDATE jobs SET description = ? WHERE id = ?').run(description, r.id);
      const full = db.prepare(`SELECT id,company,title,location,department,description
                               FROM jobs WHERE id = ?`).get(r.id);
      persist(full, await jobVector(full));
    } catch (err) {
      console.warn(`  ${r.id}: ${err.message}`);
    }
  }
}

// ---- report ----
// One role advertised per country arrives as N separate postings -- Elastic
// listed the same opening five times, taking half the top ten. Group
// by company+title and keep the best-scoring row; SQLite's bare-column rule
// makes the other columns come from that same max(score) row.
const top = db.prepare(`SELECT company, title, location, source, url, track,
                               MIN(SUBSTR(id, 1, 6)) AS short,
                               MAX(score) AS score, embed_score,
                               tier, continent, region, country, city,
                               industry, sub_industry, reasons, description,
                               COUNT(*) AS variants,
                               GROUP_CONCAT(DISTINCT location) AS all_locations
  FROM jobs WHERE status = 'ranked' AND closed_at IS NULL
  GROUP BY company, LOWER(title)
  ORDER BY score DESC LIMIT ?`).all(TOP);

console.log(`\nTop ${top.length} matches\n${'─'.repeat(78)}`);
for (const [i, j] of top.entries()) {
  console.log(`${String(i + 1).padStart(3)}. [${j.short}] ${j.score.toFixed(3)}  ${j.company} — ${j.title}` +
              `${j.track ? `  <${j.track}>` : ''}`);
  const extra = j.variants > 1 ? ` (+${j.variants - 1} other location${j.variants > 2 ? 's' : ''})` : '';
  console.log(`      ${j.location || 'n/a'}${extra} · ${j.source} · ${j.tier ?? '—'}` +
              `${j.industry ? ` · ${industryLabel(j.industry)}` : ''}`
              + `${j.sub_industry ? ` / ${subIndustryLabel(j.sub_industry)}` : ''}`
              + `${j.description ? '' : ' · no description yet'}`);
  console.log(`      why: ${j.reasons ?? '—'} (similarity ${j.embed_score?.toFixed(3) ?? '—'})`);
  console.log(`      ${j.url}`);
}

const byTier = db.prepare(`SELECT tier, COUNT(*) n FROM jobs
  WHERE status = 'ranked' AND closed_at IS NULL GROUP BY tier ORDER BY n DESC`).all();
console.log(`\nBy tier: ${byTier.map((t) => `${t.tier ?? 'none'} ${t.n}`).join(' · ')}`);
console.log(`\nShortlist of ${top.length} ready for LLM scoring (next stage).`);
db.close();
