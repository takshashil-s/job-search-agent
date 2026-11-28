# Architecture

How the system is put together and why. For step-by-step operation see
[RUNBOOK.md](RUNBOOK.md).

## The shape of the problem

Finding jobs is not an AI problem. The expensive parts are:

1. **Getting the data legally** — the big job boards forbid automation and will
   ban the account you need.
2. **Volume** — 13,000 postings is far too many to read, and far too many to
   send to an LLM on a free tier.
3. **Judgement** — "Senior Engineer" means three years' experience at one
   company and ten at another. Titles don't settle it.

The design answers those three in order: APIs instead of scraping, a free local
filter before any paid call, and a cheap structured layer under an expensive
semantic one.

## Two planes

```mermaid
flowchart LR
  subgraph cloud["NIGHTLY · GitHub Actions · 22:37 UTC"]
    D[discover] --> R[rank] --> S[score] --> G[digest]
  end
  subgraph local["ON DEMAND · your browser"]
    P[extension prefills the form] --> H[you review and submit]
  end
  G -. shortlist .-> P
```

The split is not arbitrary. The nightly plane needs no browser, no personal
data beyond a resume, and no logged-in session. The prefill plane needs all
three. It used to get them by driving a second Chrome through Playwright from
the command line, which put a browser automation stack, a separate window and
a terminal between you and the form. It is now a Chrome extension working in
the tab you already have open, signed in as you — the same split, with nothing
to install on the machine.

## Pipeline

```mermaid
flowchart TD
  A[profile employers<br/>+ enterprise-seed.json] --> B[discover-companies]
  B --> C[(companies.generated.json)]
  C2[companies.json<br/>hand-edited] --> D
  C --> D[discover]
  D --> E[(SQLite: jobs)]
  E --> F[rank<br/>local embeddings]
  F --> G{top N}
  G --> H[hydrate<br/>deferred descriptions]
  H --> I[score<br/>Gemini / Groq]
  I --> J[digest]
```

### 1. Company discovery — `discover-companies.js`

You never maintain a company list. The resume parser suggests employer
**names** from the resume and expectations (plus any the candidate names, and
any in `enterprise-seed.json`), and those resolve to live job boards
automatically.

Slug-addressable boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters)
are probed with name variants. Workday is different: it publishes **no** tenant
or site directory — every `/wday/cxs` discovery path returns 406 — so the pair
is probed in two phases.

Every `*.wdN.myworkdayjobs.com` subdomain resolves on shared infrastructure, so
DNS cannot narrow the host. The **status code** can: the tenant's real host
serves `robots.txt` as `200` while the others answer `422` or `500`. Requiring
exactly 200 turns phase 1 into a precise 8-request filter; phase 2 then
enumerates site names only on the live host.

> Accepting `< 500` instead locks onto the wrong host and dooms the search.
> That single mistake cost a 1/10 hit rate versus 5/10 for identical runtime.

Hits and misses are both cached to `data/workday-tenants.json`.

**Careers pages, for what guessing cannot find.** No slug guess reaches
`td.wd3/TD_Bank_Careers`, `lbg.wd3/LBG_Careers` or Greenhouse `payhawkio`, but
the company's own careers page links straight to them. For a name with an
entry in the seed's `domains` map, `src/lib/ats-sniff.js` fetches the usual
careers URLs (robots-checked), follows redirects, and matches ATS fingerprints
in the final URL and the HTML. Each candidate is confirmed against the live
board before it is kept — a page can mention a vendor for a cookie script or
an alumni portal. Platforms with no adapter (Taleo, Oracle, Phenom, Eightfold,
iCIMS, Avature) are named in the log, so an unresolved company says why.
This runs before Workday guessing, which is the slowest step.

**Slug collisions are real.** "National Bank of Canada" resolved to the
Greenhouse board at `national` — a public-affairs firm. Two guards: generic
first words are never tried alone, and boards that report their own name are
verified against it, ignoring generic tokens (the `national` board literally
reports "NATIONAL", so matching on that token confirmed the collision instead
of catching it).

### 2. Posting discovery — `discover.js`

Ten adapters, one job shape. Postings are upserted and deduplicated on
`sha1(source:company:externalId)`; anything not seen this run is marked closed.

| Board | Reached through | Descriptions |
|---|---|---|
| Greenhouse | public board API | inline (entity-encoded HTML, stripped) |
| Lever | public postings API; `region: 'eu'` for the EU instance | inline (plaintext, HTML fallback) |
| Ashby | public posting API | inline (`descriptionPlain`) |
| Workable | tenant widget API, verified against live tenants | inline |
| Workable job board | global keyword search, every Workable employer | inline |
| SmartRecruiters | public postings API | **deferred** |
| Workday | CXS JSON | **deferred** |
| SuccessFactors | the career site's own `/search/` pages, robots-checked | **deferred** |
| Teamtailor | the site's public `/jobs.rss`, robots-checked | inline |
| Pinpoint | `/postings.json`, robots-checked | inline |

SuccessFactors sites all publish a job RSS feed with full bodies, at
`/services/rss/job/` — and every robots.txt checked disallows `/services/`.
So the adapter reads the search pages robots does allow and defers bodies.
Sources that are not documented APIs call `canFetch` before every request.

**Closing has three rules.** A company board lists everything it has, so a
posting missing from one complete fetch is gone (`markClosed`). A partial
fetch closes nothing. A keyword search — the Workable job board, or a
SuccessFactors site capped at `maxPages` — only ever sees the most relevant
slice, so what it misses is closed after four days unseen (`closeStale`), and
reopened if it comes back.

**A posting is re-embedded when its title, location or body changes**,
compared with whitespace collapsed. The tokenizer cannot see whitespace, and a
blank-line tweak in `stripHtml` once made every Greenhouse body "change".

**Deferred descriptions** are the key optimisation. SmartRecruiters and Workday
omit job bodies from their list endpoints. Fetching all of them means thousands
of extra requests for postings that will never make the shortlist, so the list
call stores titles and locations only, ranking runs on those, and `--hydrate`
fetches full text for the top slice alone, then re-scores it.

Workday also silently degrades under rapid requests, returning postings
stripped to `{bulletFields}` with no title or path. Those rows are dropped
rather than stored half-empty.

### 3. Ranking — `rank.js`

Two layers, because they measure different things.

**Layer 1 — semantic similarity.** `multilingual-e5-small` runs locally via
`@huggingface/transformers`: ~130 MB (8-bit), downloaded once, no API key, no
network after. It is multilingual, so a German, Dutch or French posting lands
near an English resume describing the same work; `all-MiniLM-L6-v2`, used
before, scored those barely above unrelated jobs. Every text gets a `query: `
prefix (on both sides it agreed best with the LLM's fit scores), and the raw
similarity is rescaled (`toScore` in `src/lib/embed.js`) onto the spread the
structured weights below were tuned for. The profile's **Posting languages** setting
(`want.posting_languages`, under Advanced on `/config`) can switch to
`all-MiniLM-L6-v2` instead: English-only, about twice as fast, 23 MB, and on
the scale the weights were tuned for. Changing the model re-embeds every
posting once (the model name is kept in the `meta` table). Text is embedded in
~900-char chunks, so a 5,000-char description is not embedded in one pass:

```
vector = normalize(0.35 × header + 0.65 × mean(description chunks))
header = title + company + department + location
```

Vectors are cached in SQLite. Re-ranking after you edit your profile
re-embeds only the query — **13,174 postings re-score in about 4 seconds.**

**Layer 2 — structured signals.** A cosine cannot express a categorical rule.
These are computed explicitly and added to the similarity score:

| Signal | Weight |
|---|---|
| primary title tier | +0.25 |
| fallback title tier | +0.12 |
| conditional tier, condition met | +0.12 |
| conditional tier, condition **unmet** | −0.45 |
| individual-contributor title | −0.30 |
| location inside your picks | +0.18 |
| inside something you picked, but a deeper pick narrowed past it | −0.15 |
| remote, nowhere named | +0.06 |
| outside everything you picked | −0.40 |
| nothing picked at all | 0 — nowhere is wrong |
| sponsorship offered | +0.15 |
| sponsorship denied | −0.40 |

Every posting carries a `reasons` string explaining its score, so a surprising
rank is always traceable.

Three subtleties, each learned from a bug:

- **Title tiers are resolved by specificity, not tier order.** "Data
  Engineer" (primary) is a substring of "Senior Data Engineer" (fallback), so
  first-match-wins scored every senior posting as primary and left the
  fallback tier nearly empty. The pattern covering the most words
  wins, whichever tier it is in.
- **Word order matters.** Patterns match in order with at most one filler word,
  so "Senior Business Analyst, Data Platform" no longer satisfies
  "Senior Data Analyst". List both orderings of a title you want.
- **Industry is a property of the employer, not the posting.** Per-posting
  keyword scanning flagged 81 of 119 companies (Hootsuite, Wolt, Culture Amp).
  Tightened to require self-identification it found 11 — but then Stripe
  matched 1 of 785 ads. The verdict now rolls up to the company, needing a
  tenth of its board behind it, with an explicit per-sector list for employers
  whose name gives nothing away.
- **Two levels.** Ten industries, each with three to six sub-sectors, keys
  unique across the catalogue. Sub-sectors are tried before their parent, so
  "Monzo Bank" comes back as Banking rather than bare Fintech, and both levels
  are stored on the role.
- **A share of the board, not a count of hits.** Real sector boilerplate is in
  nearly every ad a company posts (Cohere 126 of 128, D2L 32 of 32); a stray
  phrase appears a handful of times on a huge board. "Two hits is enough"
  tagged Wolt from 5 ads of 206 and Deliveroo from 2 of 203.
- **Four phrases were removed as evidence**, each measured against the corpus:
  `(our|the) X platform` (matched team names; tagged N26, Swile, Spotify and
  Epidemic Sound as SaaS), `is a technology company` (Wolt, Stripe and Cohere
  all say it), `is a cloud company` (D2L, which sells software to schools, says
  it on all 32 ads) and a bare `we are a marketplace` (Deliveroo's ads say "no
  longer ONLY a marketplace"). Only a company name or a self-referential
  sentence counts.
- **A targeted sector is a bonus, never a penalty.** +0.06 when the role's
  industry is one the profile targets, +0.10 for a targeted sub-sector, and the
  chosen labels also go into the query vector. Industry used to gate the
  Director/VP tier at −0.45 everywhere else; that tier is gone. Coverage is
  partial by design, so an untagged employer is unknown, not wrong, and is
  never marked down.

### 4. LLM scoring — `score.js`

Only the shortlist is ever sent. Each role returns fit, verdict, level check,
**literal** sponsorship reading, posted salary, strengths, gaps, and a
cover-letter opening.

Cost control is the whole design:

- the embedding filter cuts ~13,000 postings to ~25
- verdicts are cached per role and written to **every** listing of that role
- requests are paced adaptively, per provider — each 429 or 503 doubles that
  provider's interval, five clean calls narrow it again
- a provider that fails all three tries on one role is **benched for 15
  minutes**, so later roles go straight to the other; when both are benched
  the run stops scoring and the rest wait for a later night
- `--dry-run` shows what would be sent and spends nothing

> One pacer for both providers, and no bench, cost 78 minutes of Actions time
> for 25 roles: Gemini's daily quota ran out at role 2, and every later role
> sat through three 60-second Gemini retries before Groq answered.

> A role listed in five countries is five rows but one job. Filtering
> `llm_fit IS NULL` in `WHERE` (before `GROUP BY`) made each run re-group the
> still-unscored copies and bill for the same opening again. The scored check
> is now a `HAVING` over the whole group.

Providers: Gemini primary, Groq fallback. Both retire model IDs without notice
— `llama-3.3-70b-versatile` was already gone and 404'd every fallback call. If
a model 404s, list the provider's models endpoint rather than guessing.

### Government registers of visa sponsors — `sponsors.js`

Several governments publish which employers may sponsor work visas. The
nightly run downloads them weekly into `data/sponsors.json` (cached with the
rest of `data/`; a failed download keeps that country's previous list):

| Country | Source | What counts |
|---|---|---|
| UK | Home Office register of licensed sponsors (CSV on gov.uk; the link changes, so it is read from the page) | A-rated sponsors on the Skilled Worker, Scale-up and Global Business Mobility senior/specialist routes |
| Canada | ESDC positive LMIA employers (quarterly .xlsx on open.canada.ca) | High-wage and Global Talent Stream employers, last four quarters |
| Ireland | Department of Enterprise "permits issued to companies" (.xlsx) | Employers issued employment permits this year and last |
| Netherlands | IND public register of recognised sponsors (web page) | Every recognised sponsor for regular labour and highly skilled migrants |
| Denmark | SIRI Fast-track certified companies (web page) | Every certified company |

Spreadsheets are read by `src/lib/xlsx.js` (a zip directory reader plus
`node:zlib`; no dependency). A register is checked only for roles in its own
country.

**Matching** brand to legal name (`core()` in `src/lib/sponsors.js`): legal
endings go (Ltd, B.V., A/S, Unlimited Company), then trailing corporate words
(Bank, Payments, Technologies, Computing, a country), and what is left must be
equal. "Wise Payments Limited" and "Wise" both become `wise`; "Wise Owl Care
Ltd" stays `wise owl care`. On 235 employer–country pairs from real postings,
114 matched, of which three were look-alikes (short brands such as "Neo" or
"Lunar" sharing a name with an unrelated firm). Brands whose legal name
differs entirely (Deliveroo is Roofoods Ltd) are missed.

**Effect:** for a candidate who needs sponsorship outside their home
countries, a posting that says nothing about visas at a registered employer
gets +0.08 (an explicit offer is +0.15; an explicit refusal is −0.40 and
always wins). The dashboard and email show "Licensed sponsor · <country>",
and the Sponsors filter includes these roles.

## Where AI is used

Four places. Everything else (finding employers' boards, fetching postings,
placing locations, spotting sponsorship wording, building the email,
tracking) is ordinary code.

| # | What | Model | Code | Input | Output | When |
|---|---|---|---|---|---|---|
| 1 | **Read the profile** | Gemini `gemini-3.5-flash`; Groq `openai/gpt-oss-120b` for text when Gemini is busy | `/api/parse` in `dashboard/src/worker.js`, `src/lib/profile-parse.js` | Resume (PDF sent as-is, DOCX/TXT as text) + expectations | Structured profile: titles, places, skills, industries, exclusions, answers, 20–40 suggested employers | Upload or **Parse again** |
| 2 | **Rank every posting** | `multilingual-e5-small` (default) or `all-MiniLM-L6-v2` (English only), local | `src/lib/embed.js`, `src/rank.js` | Profile and resume; each posting | 384 numbers per text, compared for similarity | Nightly, every new posting |
| 3 | **Score the shortlist** | Gemini, with Groq as fallback | `src/score.js`, `src/lib/llm.js` | Candidate summary, expectations, first 4,000 chars of resume; the posting | Fit 0–100, verdict, level, sponsorship, salary, strengths, gaps, pitch | Nightly, top 25, cached per posting |
| 4 | **Draft written answers** | Gemini only | `/api/answer` in `worker.js`, used by the extension | The question, the profile, expectations | A draft answer | Only when asked in the extension |

### 1. Reading the profile

One call reads the resume and the expectations together, under a JSON
`responseSchema` (Gemini) or JSON mode with the schema in the system message
(Groq). The schema has **no enums**: Gemini rejects large ones ("too much
branching"), so the allowed place and industry keys are listed in the prompt
instead and checked afterwards.

The model only proposes; code decides what is kept:

- places must be keys in the built-in catalogue (aliases and free text are
  resolved through `locate()`), and a place inside one already chosen is dropped
- a sub-industry implies its industry
- an exclusion that would match a wanted title is dropped, so it cannot empty
  the search
- suggested employers that are also excluded are dropped
- on re-parse, a non-empty new value wins and an empty one keeps the old; fields
  the parse never produces (such as Posting languages) pass through
- the result is validated before it is saved, so a resume with no email is
  shown, not saved half-filled

Groq cannot read PDFs, so a PDF needs Gemini. Groq is used only when Gemini
returns 429/503 after its retries (or has no key) **and** the input is text.
For text input the model is told not to echo the resume back, which halves the
output: Groq's free tier allows roughly two parses a minute.

The suggested employers feed the weekly company discovery, which then finds
their real job boards without AI.

### 2. Ranking: the local embedding model

The profile's **Posting languages** setting (under Advanced on `/config`)
picks the model:

| | Any language (default) | English only |
|---|---|---|
| Model | `Xenova/multilingual-e5-small` | `Xenova/all-MiniLM-L6-v2` |
| Languages | about 100 | English, in practice |
| Download (8-bit, once) | 130 MB | 23 MB |
| Time per text | ~23 ms | ~10 ms |
| Text prefix | `query: ` on both sides | none |
| Score scaling | `7.14 × cos − 6.0` | none |
| Licence | MIT | Apache 2.0 |

Both run through `@huggingface/transformers` (ONNX), from `data/models/`, with
no key and no network after the first download. Both load the **8-bit
quantised** weights (`dtype: 'q8'`): a quarter of the size, with similarity
scores that differ only in the third decimal place.

Measured on real postings when the default changed:

| | MiniLM | multilingual-e5-small |
|---|---|---|
| Matching role in English / German / Dutch / French | 0.80 / 0.40 / 0.54 / 0.40 | 0.95 / 0.93 / 0.92 / 0.91 |
| Unrelated role (forklift driver) | 0.25 | 0.83 (before scaling) |
| Agreement with Gemini's fit scores, 72 scored postings (Spearman) | 0.20 | 0.40 (`passage:` prefix: 0.27) |
| Raw similarity: mean, standard deviation (400 postings) | 0.55, 0.095 | 0.92, 0.013 |

**Why the scaling:** the title, place, industry and sponsorship weights below
are *added* to the similarity and were tuned against MiniLM's spread. E5's
scores sit in a band about seven times narrower, so unscaled, a place bonus
would swamp the text match. `toScore` maps E5 onto MiniLM's mean and spread.

The model's id is stored in the database's `meta` table. When it changes,
`rank.js` clears every stored vector and re-embeds once.

Title matching is still English words, so a German title gets the better text
score but not the title bonus.

### 3. Scoring the shortlist

See "4. LLM scoring" under Pipeline above: only the top ~25 are sent, each
posting is scored once and cached, and requests are paced to stay inside the
free tier. The fit score orders the shortlist and the email; it never removes
a posting.

### 4. Drafting answers

The extension can ask the dashboard to draft a free-text answer ("Why do you
want to work here?"). The Worker sends the question with the profile and
expectations to Gemini. It is never submitted automatically; the user edits
and submits.

### What leaves the machine

Only to Google's Gemini, and to Groq if a key is set: the resume and
expectations when the profile is read; the candidate summary, expectations,
first 4,000 characters of the resume and each shortlisted posting during
scoring; a question and the profile when drafting an answer. The embedding
model sends nothing anywhere.

## The two models, and why both

The commonest confusion with this project: it uses **two completely different
kinds of model**, and only one of them is an LLM.

| | Local model | Gemini / Groq |
|---|---|---|
| What it is | embedding model (`multilingual-e5-small`, or `all-MiniLM-L6-v2` for English only) | generative LLMs (`gemini-3.5-flash`, `openai/gpt-oss-120b` on Groq) |
| Size | 130 MB / 23 MB (118M / 22M parameters) | 120B+ |
| Output | **384 numbers** | words |
| Runs | your CPU, offline, free | their servers, metered |
| Answers | "how similar is this?" | "is this a good fit, and why?" |

The local model cannot read a posting or write a sentence. Its entire output
for a job title is a vector:

```
-0.037, 0.066, 0.057, -0.022, -0.056, -0.087 ...   (384 values)
```

Two texts about similar things get similar vectors, so you can rank by
closeness. That is one arithmetic operation, not comprehension.

### Why not use the LLM for everything

Arithmetic. 9,747 postings carry descriptions averaging 6,373 characters:

```
9,747 × 6,373 chars  ≈  15.5 million tokens, every run
```

Gemini's free tier is a few hundred thousand tokens a day, so one night of
reading everything would spend roughly **62 days of quota**. The embedding
filter reads all 14,810 for free and hands the LLM ~25. Actual spend to date:
about 150k tokens.

Size is matched to job: similarity matching is a far easier task than
reasoning, and it has to run 14,810 times on a laptop. A larger embedding
model would be slower for no gain.

### Why two LLM providers

Same job, one is a spare. Gemini is primary; when its free tier returns 429,
Groq takes the call rather than the run failing. Both have been used in
practice — a large batch exhausted Gemini's per-minute allowance mid-run.

### What the LLM uniquely provides

Fit score and verdict, a **literal** reading of sponsorship wording, a
seniority check against the candidate's actual scope, any posted salary band,
concrete gaps, and a cover-letter opening. The sponsorship reading is the
clearest justification: regex scored two postings as *offering* sponsorship
when both explicitly denied it.

## Updates from the template

Copies made with "Use this template" share no history with it, so GitHub's
fork syncing does not apply. `scripts/update.mjs` (`npm run update`) fetches
the template's latest commit with plain git (shallow, public), plans the
change in `scripts/update-lib.mjs`, and applies it:

- **Kept:** `companies.json`, `companies.generated.json`, `enterprise-seed.json`.
- **Merged:** `dashboard/wrangler.toml` (the template's file with this copy's
  name, account, database name and id) and `package.json` (this copy's name).
- **Removed:** only files the template shipped at the last update and has
  since deleted; `.template-version` records that list and the commit.
- **Safety:** refuses to run with uncommitted changes; runs the tests and puts
  every file back if they fail; only then commits, pushes, and redeploys the
  dashboard through the account guard when dashboard files changed.

**About page and one-click updates.** Every dashboard deploy (through
`wrangler-safe.mjs` or setup) stamps `TEMPLATE_SHA`, `APP_COMMIT`,
`GITHUB_REPO` and `DEPLOYED_AT` into the Worker as plain variables
(`scripts/deploy-vars.mjs`). `/about` reads them from `/api/about` and asks
GitHub's public API, from the browser, for the template's latest commit and
the commits since `TEMPLATE_SHA`. "Update now" posts to `/api/update`, which
dispatches `.github/workflows/update-now.yml` with the `GITHUB_TOKEN` Worker
secret; that workflow runs the updater with `--ci` (and `--workflows` when
the `UPDATE_TOKEN` secret can change workflow files), stops if the tests
fail, pushes, and redeploys with the `CLOUDFLARE_API_TOKEN` secret. The page
polls `/api/about` and reloads when the stamped version changes. All three
tokens are optional and set by setup's "One-click updates" step; without them
the page points at `npm run update`.

`.github/workflows/template-update.yml` runs the same planner weekly with
`--ci` and opens or refreshes a pull request from the `template-update`
branch. GitHub's token cannot change workflow files, so those are left for
`npm run update` and listed in the pull request. A failing update opens no
pull request; the run fails instead. Setup ticks "Allow GitHub Actions to
create and approve pull requests"; if it is off, the workflow opens an issue.

## Account safety

**No site that forbids automation is ever contacted.** 24 hosts are hard-blocked
— LinkedIn, Indeed, Glassdoor, Naukri, Wellfound and others — each with a stated
reason in `src/lib/blocklist.js`.

The guard lives inside `fetchJSON`, the single chokepoint every request passes
through, so no adapter can reach a blocked host deliberately or by accident. It
throws **outside** the retry loop, so a block can never be mistaken for a
transient failure and retried. It fires in about 1 ms, before any socket opens.

| Tier | Meaning |
|---|---|
| `blocked` | Never requested. ToS forbids automation; the penalty is your account. |
| `api` | Documented public JSON endpoint. No robots check needed. |
| `robots` | Everything else. `robots.txt` decides, and **fails closed**. |

Subdomains are caught (`in.indeed.com`); suffix lookalikes are not
(`notlinkedin.com`). Requests identify honestly as `job-agent`, never as a
browser.

## Shared state: the dashboard

A Cloudflare Worker over a D1 database is the single source of truth for what
you have acted on. Local, CI and the browser all read and write it.

```mermaid
flowchart LR
  CI[nightly CI] -- push roles --> D1[(D1)]
  D1 -- pull tracking --> CI
  L[your machine] <--> D1
  B[browser dashboard] <--> D1
```

Two design choices:

- **Roles and tracking are separate tables**, joined at read time. The nightly
  re-syncs `roles` wholesale; if tracking shared those rows, every sync would
  risk wiping it.
- **Every API route requires the bearer token, including reads.** The role list
  names every employer being targeted, which should not sit on an open URL.

The nightly pulls before building the digest and pushes after, both
`continue-on-error`: a Cloudflare outage must not cost you the email.

Four pages share one frame (`dashboard/src/shell.js`): Tracker, Analytics,
Profile and About. The Tracker's filters run in the browser over one
`/api/roles` response; the fit-score comparison lives in
`dashboard/src/fit-filter.js` and is injected into the page as source, so the
browser runs exactly what `test/fit-filter.test.mjs` checks. Columns added
after a dashboard was created (`posted_at`, `licensed_sponsor`) are added by
the Worker on its first sync after a redeploy, so no copy needs a manual
migration.

## Data model

One SQLite file, `data/jobs.db`.

| Table | Purpose |
|---|---|
| `jobs` | postings, embeddings, scores, structured signals, LLM verdicts |
| `answers` | answer bank — each novel application question costs one LLM call, ever |
| `runs` | per-run counts and errors |

`jobs` carries both score layers separately: `embed_score` (raw cosine) and
`score` (after structured adjustment), plus `tier`, the four place levels
`continent` / `region` / `country` / `city` (the first two are
UN M49), `industry`, `sub_industry`,
`sponsorship` and `reasons`. Keeping them apart is what makes a surprising
ranking debuggable.

## What is cached, and why it matters

| Cached | Where | Consequence |
|---|---|---|
| embeddings | `jobs.embedding` | re-rank in seconds after a profile edit |
| LLM verdicts | `jobs.llm_*` | a posting costs one API call for its lifetime |
| Workday tenants | `data/workday-tenants.json` | no company is probed twice |
| the model | `data/models/` | one 130 MB download, then fully offline |

In CI the whole `data/` directory is an Actions cache, so a nightly run only
pays for genuinely new postings. A cache miss is self-healing: the run
re-embeds everything and reports one noisy digest.

## Deliberate non-goals

**No auto-submit.** Not behind a flag, not behind a confirmation. ATS forms
have bot detection, mass applications lower your response rate, and you cannot
review what went out under your name. The extension fills, outlines, and
stops — the last click is always yours. That is also what keeps this on the
right side of every ATS's terms, since a human genuinely reviews and submits.

**No mailbox access.** Email is send-only via SMTP with an app password. The
agent never reads your inbox.

**No scraping of job boards.** See the blocklist above.
