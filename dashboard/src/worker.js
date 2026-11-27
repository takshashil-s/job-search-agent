import { PAGE } from './page.js';
import { CONFIG_PAGE } from './config-page.js';
import { ANALYTICS_PAGE } from './analytics-page.js';
import { ABOUT_PAGE, TEMPLATE_REPO } from './about-page.js';
import { buildValues } from './formfill.generated.js';
import { PLACES, resolvePlace } from '../../src/lib/match.js';
import { INBOX_EXPIRY_DAYS, AUTO_NOTE, EXPIRE_SQL } from '../../src/lib/states.js';
import { PARSE_SCHEMA, buildParsePrompt, normaliseParsed, mergeParsed } from '../../src/lib/profile-parse.js';
/**
 * Job-agent dashboard — Cloudflare Worker + D1.
 *
 * Solves the split-brain problem: local tracking and the nightly run kept
 * separate databases, so marking a role applied never reached the digest.
 * D1 is the single shared state both write to.
 *
 * Routes
 *   GET  /                 the dashboard
 *   GET  /api/roles        roles joined with their tracking state
 *   POST /api/track        set or clear one role's state
 *   POST /api/sync         bulk upsert from CI or local (never touches track)
 *   POST /api/expire       close inbox roles untouched for 14 days (also a daily cron)
 *   GET  /api/export       tracking states, for pulling back into SQLite
 *   POST /api/parse        resume (PDF or text) + expectations -> profile, saved
 *
 * Every route needs the bearer token. There is no public read: the list names
 * every employer being targeted, which is not something to leave open.
 */

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });

const unauthorised = () => json({ error: 'unauthorised' }, 401);

/**
 * Columns added to roles after the first dashboards were created; their
 * schema.sql run will not add them. Add them on first sync instead, so an
 * existing dashboard needs nothing but a redeploy.
 */
const LATER_COLUMNS = ['posted_at', 'licensed_sponsor'];
let columnsReady = false;
async function addLaterColumns(env) {
  if (columnsReady) return;
  for (const col of LATER_COLUMNS) {
    try {
      await env.DB.prepare(`ALTER TABLE roles ADD COLUMN ${col} TEXT`).run();
    } catch (e) {
      if (!/duplicate column/i.test(String(e?.message))) throw e;
    }
  }
  columnsReady = true;
}

/** Constant-time-ish compare so the token can't be guessed by timing. */
function tokenMatches(given, expected) {
  if (!given || !expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function authorised(request, env) {
  const header = request.headers.get('authorization') || '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  return tokenMatches(given, env.DASH_TOKEN || '');
}

// Keep in step with src/lib/states.js — a different runtime, so a copy.
const STATES = ['applied', 'interviewing', 'offer', 'rejected', 'dismissed', 'expired'];

/**
 * Refuse a profile that would quietly break the nightly run.
 *
 * These are the fields whose absence produces no error — just a digest that
 * silently matches nothing, or an email that cannot be sent. Catching them
 * at save time beats discovering them from an empty inbox tomorrow.
 */
function validateProfile(p) {
  const bad = [];
  const titles = p.want?.titles;
  const primary = Array.isArray(titles) ? titles : titles?.primary;
  if (!primary?.length) bad.push('at least one primary title is required');
  // Nowhere picked is now a legitimate answer -- it means everywhere, and
  // nothing is marked down for where it is -- so the old "at least one
  // region" rule is gone. What IS worth refusing is a place key the
  // catalogue does not know: it would filter nothing and say nothing. A key
  // that moved (see PLACE_ALIAS) is known -- the ranker resolves it.
  const unknown = (p.want?.places ?? []).filter((k) => !PLACES[resolvePlace(k)]);
  if (unknown.length) bad.push(`unknown place: ${unknown.join(', ')}`);
  if (!p.identity?.email) bad.push('email is required');
  if (!(p.resume_text || '').trim() && !p.resume_file) {
    bad.push('a resume is required: paste resume_text, or set resume_file');
  }
  if (p.answers?.needs_sponsorship && !p.answers?.authorized_countries?.length) {
    bad.push('needing sponsorship but listing no authorized country means every role looks unavailable');
  }
  return bad;
}

/**
 * Close every inbox role nobody has touched in INBOX_EXPIRY_DAYS. Runs from
 * the daily cron trigger (wrangler.toml), not from /api/sync: sync must never
 * write to `track`, and Cloudflare's cron fires even on nights GitHub drops
 * the scheduled run. Returns how many it closed.
 */
/** The derived map the extension prefills from, plus the text the LLM proxy reads. */
function valuesFor(profile) {
  const values = buildValues(profile);
  values.resumeText = (profile.resume_text || '').slice(0, 6000);
  values.expectations = (profile.expectations || '').slice(0, 2000);
  return values;
}

/** Write the raw profile and its derived map in one atomic batch. */
async function saveProfile(env, profile) {
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('profile_raw', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .bind(JSON.stringify({ profile, updatedAt: now })),
    env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('profile_values', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .bind(JSON.stringify(valuesFor(profile))),
  ]);
  return now;
}

// Gemini reads a PDF natively, so the browser sends the file as-is and no
// PDF library ships in the Worker. DOCX is unzipped in the browser instead
// (Gemini does not take it), and arrives here as text.
const PARSE_MIME = new Set(['application/pdf', 'text/plain', 'text/markdown']);
const MAX_FILE_B64 = 11_000_000; // ~8 MB of file

const sleep = (ms, env) => new Promise((r) => setTimeout(r, ms * (env.RETRY_SCALE ?? 1)));
// `expose`: written here for the person using the page, so it is safe to show.
// Any other error (a network failure, an answer that is not JSON) is logged instead.
const llmError = (msg, status = 502, extra = {}) => Object.assign(new Error(msg), { status, expose: true, ...extra });

/**
 * Gemini, which reads a PDF natively. The free tier answers 503 "high
 * demand" and 429 routinely and briefly -- the first live test hit both --
 * so two quiet retries come before giving up.
 */
async function parseWithGemini(env, { file, prompt }) {
  const parts = [];
  if (file?.data) parts.push({ inlineData: { mimeType: file.mime, data: file.data } });
  parts.push({ text: prompt });
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash';
  const body = JSON.stringify({
    contents: [{ parts }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: PARSE_SCHEMA },
  });
  let res;
  for (const wait of [0, 2000, 5000]) {
    if (wait) await sleep(wait, env);
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { method: 'POST', headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'Content-Type': 'application/json' }, body });
    if (res.status !== 429 && res.status !== 503) break;
  }
  if (!res.ok) {
    throw llmError(`gemini ${res.status}: ${(await res.text()).slice(0, 160)}`, 502,
      { busy: res.status === 429 || res.status === 503 });
  }
  const d = await res.json();
  const text = d.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw llmError(`gemini returned nothing (${d.candidates?.[0]?.finishReason || 'no candidate'})`);
  return JSON.parse(text);
}

/**
 * Groq: text only -- it cannot read a PDF. OpenAI-compatible JSON mode, which
 * takes no schema, so the schema rides in the system message exactly as
 * src/lib/llm.js does for nightly scoring; normaliseParsed() then forgives
 * whatever it gets slightly wrong. Same model default as the nightly run.
 */
async function parseWithGroq(env, { prompt }) {
  const body = JSON.stringify({
    model: env.GROQ_MODEL || 'openai/gpt-oss-120b',
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: `Reply with one JSON object matching this schema: ${JSON.stringify(PARSE_SCHEMA)}` },
      { role: 'user', content: prompt },
    ],
  });
  // Groq's free tier caps TOKENS PER MINUTE, and one parse is about half the
  // allowance -- found live: a second "Parse again" within the minute got a
  // 429. Groq says how long to wait in retry-after; honour it once when it is
  // short enough to sit through, otherwise say so plainly.
  const post = () => fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body,
  });
  let res = await post();
  if (res.status === 429 || res.status === 503) {
    const after = Number(res.headers.get('retry-after'));
    const wait = Number.isFinite(after) && after > 0 ? after * 1000 : 3000;
    if (wait <= 25000) {
      await sleep(wait + 500, env);
      res = await post();
    }
  }
  if (res.status === 429) {
    throw llmError('groq 429: the Groq backup has used its free per-minute allowance.'
      + ' Wait a minute and press Parse again.');
  }
  if (!res.ok) throw llmError(`groq ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const d = await res.json();
  const text = d.choices?.[0]?.message?.content;
  if (!text) throw llmError('groq returned nothing');
  return JSON.parse(text);
}

/**
 * Gemini first; Groq when Gemini is busy, rate-limited or not configured --
 * but only for text, because Groq cannot read a PDF. A PDF upload therefore
 * stores the resume as text the first time it succeeds, and every "Parse
 * again" after that can fall back.
 *
 * For text input the model is told not to echo the resume back: the text is
 * already here. That halves the output, which matters on Groq's free tier,
 * where tokens per minute are the limit.
 */
async function parseResume(env, { file, resumeText, expectations }) {
  const isPdf = Boolean(file?.data);
  const prompt = buildParsePrompt({ resumeText: isPdf ? '' : resumeText, expectations, echoResume: isPdf });
  const keep = (raw) => (isPdf ? raw : { ...raw, resume_text: resumeText });
  const canGroq = Boolean(env.GROQ_API_KEY) && !isPdf;

  if (env.GEMINI_API_KEY) {
    try {
      return { raw: keep(await parseWithGemini(env, { file, prompt })), provider: 'gemini' };
    } catch (err) {
      if (!err.busy || !canGroq) {
        if (err.busy && isPdf && env.GROQ_API_KEY) {
          err.message += ' -- Gemini is busy, and only Gemini can read a PDF. Try again in a few'
            + ' minutes, or upload the resume as DOCX or TXT so the Groq backup can read it.';
        }
        throw err;
      }
    }
  } else if (!canGroq) {
    throw llmError(isPdf && env.GROQ_API_KEY
      ? 'a PDF needs Gemini (npm run dash -- secret put GEMINI_API_KEY), or upload DOCX/TXT for Groq'
      : 'no LLM configured: npm run dash -- secret put GEMINI_API_KEY', isPdf ? 400 : 503);
  }
  return { raw: keep(await parseWithGroq(env, { prompt })), provider: 'groq' };
}

async function expireInbox(env, now = new Date()) {
  const iso = now.toISOString();
  const res = await env.DB.prepare(EXPIRE_SQL)
    .bind(AUTO_NOTE, iso, iso, INBOX_EXPIRY_DAYS).run();
  return res?.meta?.changes ?? 0;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(expireInbox(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/analytics') {
      return new Response(ANALYTICS_PAGE, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    if (pathname === '/about') {
      return new Response(ABOUT_PAGE, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    if (pathname === '/config') {
      return new Response(CONFIG_PAGE, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    if (pathname === '/' || pathname === '/index.html') {
      return new Response(PAGE, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }

    if (!pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    if (!authorised(request, env)) return unauthorised();

    try {
      if (pathname === '/api/roles' && request.method === 'GET') {
        // Everything in one response. At a few hundred roles the payload is
        // small, and filtering in the browser is instant -- a round trip per
        // filter would make the UI feel worse, not better.
        const { results } = await env.DB.prepare(
          `SELECT r.*, t.state, t.note, t.updated_at AS tracked_at
             FROM roles r LEFT JOIN track t ON t.id = r.id
            ORDER BY COALESCE(r.llm_fit, 0) DESC, r.score DESC
            LIMIT 500`).all();
        return json({ roles: results ?? [] });
      }

      if (pathname === '/api/track' && request.method === 'POST') {
        const { id, state, note } = await request.json();
        if (!id) return json({ error: 'id required' }, 400);

        if (!state) {
          // Back to the inbox: restart its expiry clock from now.
          await env.DB.batch([
            env.DB.prepare('DELETE FROM track WHERE id = ?').bind(id),
            env.DB.prepare(`INSERT INTO kept (id, kept_at) VALUES (?, ?)
                ON CONFLICT(id) DO UPDATE SET kept_at = excluded.kept_at`)
              .bind(id, new Date().toISOString()),
          ]);
          return json({ ok: true, id, state: null });
        }
        if (!STATES.includes(state)) return json({ error: `bad state: ${state}` }, 400);

        await env.DB.prepare(`INSERT INTO track (id, state, note, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET state = excluded.state,
              note = excluded.note, updated_at = excluded.updated_at`)
          .bind(id, state, note ?? null, new Date().toISOString())
          .run();
        return json({ ok: true, id, state });
      }

      // The cron's job, on demand -- for a manual run and for checking it.
      if (pathname === '/api/expire' && request.method === 'POST') {
        return json({ ok: true, expired: await expireInbox(env), days: INBOX_EXPIRY_DAYS });
      }

      // ---- about and updates ----------------------------------------
      // The deploy stamps TEMPLATE_SHA, TEMPLATE_VERSION, APP_COMMIT, GITHUB_REPO and
      // DEPLOYED_AT (scripts/deploy-vars.mjs). The browser compares
      // TEMPLATE_SHA with the template on GitHub itself; one-click updating
      // needs a GITHUB_TOKEN secret, set by npm run setup's optional step.
      if (pathname === '/api/about' && request.method === 'GET') {
        return json({
          template: TEMPLATE_REPO,
          templateSha: env.TEMPLATE_SHA || null,
          templateVersion: env.TEMPLATE_VERSION || null,
          commit: env.APP_COMMIT || null,
          deployedAt: env.DEPLOYED_AT || null,
          repo: env.GITHUB_REPO || null,
          oneClick: Boolean(env.GITHUB_TOKEN && env.GITHUB_REPO),
        });
      }

      if (pathname === '/api/update' && request.method === 'POST') {
        if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) {
          return json({ error: 'One-click updates are not set up: run npm run setup again and choose them, or run npm run update.' }, 400);
        }
        const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/update-now.yml/dispatches`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${env.GITHUB_TOKEN}`,
            accept: 'application/vnd.github+json',
            'x-github-api-version': '2022-11-28',
            'user-agent': 'job-search-agent',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ ref: env.GITHUB_BRANCH || 'main' }),
        });
        if (res.status === 204) {
          return json({ ok: true, runs: `https://github.com/${env.GITHUB_REPO}/actions/workflows/update-now.yml` });
        }
        const why = res.status === 404
          ? 'GitHub has no "Update now" workflow in your repository yet. Run npm run update once on your computer to bring it in.'
          : res.status === 401 || res.status === 403
            ? `GitHub refused the token. It needs Actions: read and write on ${env.GITHUB_REPO}; it may also have expired.`
            : `GitHub answered ${res.status}.`;
        return json({ error: why }, 502);
      }

      if (pathname === '/api/sync' && request.method === 'POST') {
        const { roles } = await request.json();
        if (!Array.isArray(roles)) return json({ error: 'roles[] required' }, 400);
        await addLaterColumns(env);

        const now = new Date().toISOString();
        const stmt = env.DB.prepare(`INSERT INTO roles
          (id, company, title, location, url, source, score, tier,
           continent, region, country, city,
           industry, sub_industry, sponsorship, llm_fit, llm_verdict, llm_level, llm_salary,
           llm_gaps, llm_pitch, first_seen_at, posted_at, licensed_sponsor, synced_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET
            company=excluded.company, title=excluded.title, location=excluded.location,
            url=excluded.url, source=excluded.source, score=excluded.score,
            tier=excluded.tier, continent=excluded.continent, region=excluded.region,
            country=excluded.country, city=excluded.city,
            industry=excluded.industry,
            sub_industry=excluded.sub_industry,
            sponsorship=excluded.sponsorship, llm_fit=excluded.llm_fit,
            llm_verdict=excluded.llm_verdict, llm_level=excluded.llm_level,
            llm_salary=excluded.llm_salary, llm_gaps=excluded.llm_gaps,
            llm_pitch=excluded.llm_pitch, posted_at=excluded.posted_at,
            licensed_sponsor=excluded.licensed_sponsor,
            synced_at=excluded.synced_at`);

        // D1 batches are atomic, and 300 rows is well inside the limit.
        await env.DB.batch(roles.slice(0, 300).map((r) => stmt.bind(
          r.id, r.company, r.title, r.location ?? '', r.url ?? '', r.source ?? '',
          r.score ?? null, r.tier ?? null, r.continent ?? null, r.region ?? null,
          r.country ?? null, r.city ?? null, r.industry ?? null,
          r.sub_industry ?? null, r.sponsorship ?? null, r.llm_fit ?? null, r.llm_verdict ?? null,
          r.llm_level ?? null, r.llm_salary ?? null, r.llm_gaps ?? null,
          r.llm_pitch ?? null, r.first_seen_at ?? now, r.posted_at ?? null, r.licensed_sponsor ?? null, now,
        )));

        return json({ ok: true, synced: Math.min(roles.length, 300) });
      }

      // ---- extension support ----------------------------------------
      // The extension runs in the user's own browser and has no access to
      // profile.json or the local SQLite answer bank, so both are served
      // from here. `npm run sync` keeps them current.

      // ---- the config page's raw profile --------------------------------
      // /api/profile serves the DERIVED value map the extension prefills
      // from; this serves the whole profile, which is what a human edits.
      // Saving here recomputes the derived map in the same write, so the
      // extension never prefills from answers the config page has replaced.
      if (pathname === '/api/config') {
        if (request.method === 'PUT') {
          const { profile } = await request.json();
          if (!profile || typeof profile !== 'object') return json({ error: 'profile required' }, 400);

          const problems = validateProfile(profile);
          if (problems.length) return json({ error: problems.join('; ') }, 400);

          return json({ ok: true, updatedAt: await saveProfile(env, profile) });
        }
        const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'profile_raw'").first();
        if (!row) return json({ profile: null, updatedAt: null });
        const saved = JSON.parse(row.value);
        return json({ profile: saved.profile, updatedAt: saved.updatedAt });
      }

      // ---- resume + expectations -> profile ---------------------------
      // The profile page's upload. Parses, lays the result over the form as
      // it stands (`base`, so unsaved edits are not lost), and saves when the
      // result validates. When it does not -- a resume with no email, say --
      // the merged profile still comes back so the page can show it and say
      // what is missing; nothing half-valid is written.
      if (pathname === '/api/parse' && request.method === 'POST') {
        if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY) {
          return json({ error: 'no LLM configured: npm run dash -- secret put GEMINI_API_KEY' }, 503);
        }
        const { file, resume_text: resumeText = '', expectations = '', base } = await request.json();

        if (file) {
          if (!PARSE_MIME.has(file.mime)) return json({ error: `unsupported file type: ${file.mime || 'unknown'}` }, 400);
          if (!file.data || typeof file.data !== 'string') return json({ error: 'file.data (base64) required' }, 400);
          if (file.data.length > MAX_FILE_B64) return json({ error: 'file too large (8 MB max)' }, 413);
        } else if (!String(resumeText).trim() && !String(expectations).trim()) {
          return json({ error: 'upload a resume, or give resume_text or expectations' }, 400);
        }

        let stored = base;
        if (!stored || typeof stored !== 'object') {
          const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'profile_raw'").first();
          stored = row ? JSON.parse(row.value).profile : {};
        }

        let raw, provider;
        try {
          ({ raw, provider } = await parseResume(env,
            { file, resumeText: String(resumeText), expectations: String(expectations) }));
        } catch (err) {
          if (err?.expose) return json({ error: String(err.message) }, err.status || 502);
          console.error(err);
          return json({ error: 'The AI service could not read the resume this time. Try again in a minute;'
            + ' the details are in the Cloudflare Worker logs.' }, 502);
        }

        const profile = mergeParsed(stored, normaliseParsed(raw), { expectations: String(expectations) });
        const problems = validateProfile(profile);
        if (problems.length) return json({ ok: false, saved: false, profile, problems, provider });
        return json({ ok: true, saved: true, profile, provider, updatedAt: await saveProfile(env, profile) });
      }

      if (pathname === '/api/profile') {
        if (request.method === 'PUT') {
          const { values } = await request.json();
          if (!values || typeof values !== 'object') return json({ error: 'values required' }, 400);
          await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('profile_values', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
            .bind(JSON.stringify(values)).run();
          return json({ ok: true });
        }
        const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'profile_values'").first();
        return json({ values: row ? JSON.parse(row.value) : null });
      }

      if (pathname === '/api/answers') {
        if (request.method === 'POST') {
          const { question, answer, source } = await request.json();
          if (!question) return json({ error: 'question required' }, 400);
          // An empty answer is the delete path, so the options page needs no
          // second endpoint and no DELETE verb.
          if (!answer) {
            await env.DB.prepare('DELETE FROM answers WHERE question = ?').bind(question).run();
            return json({ ok: true, deleted: true });
          }
          await env.DB.prepare(`INSERT INTO answers (question, answer, source, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(question) DO UPDATE SET answer = excluded.answer`)
            .bind(question, answer, source ?? 'extension', new Date().toISOString()).run();
          return json({ ok: true });
        }
        const { results } = await env.DB.prepare('SELECT question, answer FROM answers').all();
        return json({ answers: results ?? [] });
      }

      // LLM proxy. The key stays a Worker secret and never ships inside the
      // extension, where anyone could read it out of the bundle.
      if (pathname === '/api/answer' && request.method === 'POST') {
        const { question, context } = await request.json();
        if (!question) return json({ error: 'question required' }, 400);
        if (!env.GEMINI_API_KEY) return json({ error: 'no LLM configured' }, 503);

        const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'profile_values'").first();
        const stored = row ? JSON.parse(row.value) : {};
        const resume = stored.resumeText || '';
        const wants = stored.expectations || '';

        const prompt = `Answer one job-application question for this candidate, in their own voice.

CANDIDATE
${resume.slice(0, 2500)}
${wants ? `\nWHAT THEY WANT (salary, notice, location, work mode)\n${wants.slice(0, 800)}\n` : ''}
ROLE
${(context || '').slice(0, 600)}

QUESTION
${question}

Rules: answer only the question. 1-3 sentences unless it clearly wants more.
No greeting, no sign-off. If it asks for a number or a yes/no, give just that.`;

        const res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
          {
            method: 'POST',
            headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: 'object',
                  properties: { answer: { type: 'string' } },
                  required: ['answer'],
                },
              },
            }),
          });
        if (!res.ok) return json({ error: `llm ${res.status}` }, 502);
        const d = await res.json();
        const text = d.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) return json({ error: 'llm returned nothing' }, 502);
        const answer = JSON.parse(text).answer?.trim() || '';

        if (answer) {
          await env.DB.prepare(`INSERT INTO answers (question, answer, source, created_at)
            VALUES (?, ?, 'llm', ?)
            ON CONFLICT(question) DO UPDATE SET answer = excluded.answer`)
            .bind(question, answer, new Date().toISOString()).run();
        }
        return json({ answer });
      }

      if (pathname === '/api/export' && request.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT * FROM track').all();
        return json({ track: results ?? [] });
      }

      return json({ error: 'not found' }, 404);
    } catch (err) {
      // Database errors can carry SQL and table names; keep those in the logs.
      console.error(err);
      return json({ error: 'The dashboard hit an unexpected error. Its details are in the Cloudflare Worker logs.' }, 500);
    }
  },
};

