# Runbook

Everything you actually type. For how it works see
[ARCHITECTURE.md](ARCHITECTURE.md).

---

## Your journey, once

```mermaid
flowchart TD
  A[install + configure profile] --> B[discover companies<br/>~8 min, one time]
  B --> C[discover postings<br/>~3 min]
  C --> D[rank<br/>first run ~20 min, then seconds]
  D --> E[LLM score the shortlist]
  E --> F[read the digest]
  F --> G[apply]
  G -.->|nightly from here| C
```

After the first pass, the nightly workflow runs steps C–F for you at 22:37 UTC
and you only do F and G.

---

## First-time setup

### 1. Install

```bash
cd job-search-agent
npm install
```

### 2. Configure the profile: upload a resume, write expectations

Open the profile page:

    https://job-search-agent.<subdomain>.workers.dev/config

The first section, **Start here**, takes two things:

1. **The resume** — PDF, DOCX or TXT. It is parsed the moment it lands.
2. **Expectations** — plain text, any order: target roles, places, remote or
   hybrid, salary, notice period, work authorisation, sectors and employers to
   avoid. Write it before uploading, or press **Parse again** afterwards.

One Gemini call reads both (`POST /api/parse`, `src/lib/profile-parse.js`)
and fills every section below: identity, title tiers, places, skills,
industries, exclusions, application answers, the plain-text resume, plus a
short candidate summary and level guidance the scorer uses. The resume is
the authority on facts; the expectations win on anything they state.

If the result validates it is **saved immediately**; if not (say the resume
has no email) the form is filled, nothing is saved, and the page lists what
to fix. Every field stays editable — change anything and press Save.

Requirements: the Worker needs `GEMINI_API_KEY` as a secret
(`npm run dash -- secret put GEMINI_API_KEY`). With an optional `GROQ_API_KEY`
secret too, a text parse falls back to Groq when Gemini is busy; a PDF cannot,
as Groq does not read PDFs. A PDF goes to Gemini as-is; a
DOCX is unzipped in the browser and sent as text; legacy `.doc` is refused.

**The nightly reads this profile directly** from the dashboard
(`scripts/fetch-profile.mjs`), so nothing else needs running. The
`PROFILE_JSON` secret is only a fallback. Locally, `npm run sync -- --pull`
(or `npm run fetch:profile`) writes it to `profile.json`.

### Or edit `profile.json` directly

Copy `profile.example.json` if it doesn't exist. Only two parts drive ranking.

**Titles** — tiered, because "this is a fallback, not a primary" cannot be
expressed as a similarity score:

```jsonc
"titles": {
  "primary":  ["Senior Data Engineer", "Lead Data Engineer"],
  "fallback": ["Data Engineer", "Staff Data Engineer", "Analytics Engineer"]
}
```

> **List both word orders.** Matching is order-sensitive, so "Senior Data
> Engineer" and "Data Engineer, Senior" are different patterns. Include both
> if you want both.

**Resume — plain text only.** Paste into `resume_text`, or save a `.txt` and
point `resume_file` at it. A PDF or DOCX is detected and ignored with a
warning; it would otherwise embed as noise and give scores that look fine and
mean nothing. Nothing reads a PDF any more: the extension cannot attach one,
so you upload it by hand.

**Where you will work** — four levels, the top two straight from
[UN M49](https://unstats.un.org/unsd/methodology/m49/): region, sub-region,
country, city. Northern Europe (154) holds the UK and Ireland
alongside the Nordics and the Baltics; Canada is Americas → Northern America;
Cyprus is Western Asia. The Profile page walks them as four dependent
dropdowns; press Add and the choice becomes a chip. What is stored is one
flat list of keys at any mix of levels:

```jsonc
"places": ["europe", "usa", "singapore", "toronto"]
```

Coverage is global: all five inhabited continents, 16 M49 sub-regions,
~80 countries and the main hiring cities in each (`PLACES` in
`src/lib/match.js`). A posting somewhere the catalogue lacks resolves to
nowhere, so it is shown but cannot be filtered by place. To add one, add a
`P('city', '<country>', 'Label', ['token'])` line. A token that names two
places must carry its state or country (`'cambridge, ma'`,
`'santiago, chile'`), and `test/global.test.mjs` fails if two places claim
the same token. US two-letter state codes are deliberately not tokens: CA,
IN, DE and WA are also country or state codes elsewhere.

There is no state/province level. A state or province named in a posting
("Karnataka", "Ontario", "New South Wales") counts as its country. An older
profile that picked a province (`"ontario"`) still works: the key resolves to
its country, so the pick gets wider, never lost.

A place means **itself and everything under it, until you pick something
under it**. Europe alone is all of Europe; Europe plus Germany is Germany;
Europe plus India is both, whole. Pick nothing and everywhere counts.

A posting inside something you picked but narrowed past — Paris when you
picked Europe and Germany — scores −0.15 rather than the −0.40 for the
wrong continent. It is a move, not a visa.

A country listed in `answers.authorized_countries` is a home country: roles
there score without the sponsorship penalty.

The tracker holds all four levels behind one **Location** pill. Opening it
shows every level at once, each value a tick rather than a choice, so two
cities mean either of them. Ticking a continent narrows the levels below to
what sits under it, following the whole chain rather than the immediate
parent. The pill
says what it is holding, and nothing can stay ticked that the panel no
longer shows.

Both panels can be typed at, which is the only sane way through dozens of places: a
search box at the top narrows every level at once, and anything already
ticked stays visible so the panel can never filter by something it is not
showing.

Seven dropdowns in a row was a wall; two pills carry the same power with one
thing to look at. **Industry** works the same way, with two levels. On a
phone the panel is a bottom sheet. The whole filter bar sits in its own
surface and takes an accent ring while anything is active.

**Industries** — tick the sectors you are targeting on the Profile page, or
set them directly:

```jsonc
"industries": ["software", "fintech"],
"sub_industries": ["cybersecurity", "data-ai"],
"industry_companies": {
  "fintech": ["Stripe", "Adyen", "Wise"],
  "cybersecurity": ["Snyk", "Okta"]
}
```

Every ranked role is tagged with the industry its employer was detected as,
and with the sub-sector when the evidence is specific enough. The tags drive
the tracker's filter and the digest line, and a sector you target is worth a
small bonus to the score: **+0.06** for the industry, **+0.10** for a
sub-sector. Nothing is penalised for being outside your list.

Detection reads the company name first ("Danske Bank", "Babylon Health"),
then how the employer describes its own business in the opening of a posting
("we are a fintech", "Acme is a leading e-commerce platform"), and needs a
tenth of the company's board behind it. Most tech companies never say what
sector they are in, so `industry_companies` is the mechanism that actually
carries a sector: an entry there always beats detection, and its key may be
an industry or a sub-sector. Measured on the current corpus, detection alone
tags 12 of 119 companies; with the lists, 101.

Industries: `fintech`, `health`, `ecommerce`, `gaming`, `travel`, `logistics`,
`media`, `edtech`, `energy`, `software`. Sub-sector keys are listed under each
industry on the Profile page; `software` holds `b2b-saas`, `devtools`,
`cloud-infra`, `cybersecurity`, `data-ai` and `it-services`.

Also worth setting: `want.regions`, `exclude.titles`, and
`answers.needs_sponsorship` + `answers.authorized_countries` (sponsorship is a
ranking signal, not just a form answer).

### 3. Email (optional but recommended)

| Variable | Meaning |
|---|---|
| `SMTP_USER` | the **sending** account — must own the app password |
| `SMTP_PASS` | 16-char Gmail **app password**, 2FA required on the sending account |
| `SMTP_TO` | where the digest lands (defaults to `SMTP_USER`) |

Create the app password at
[myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords)
on the **sending** account. A normal account password is rejected by Gmail SMTP.

Using a separate sending account keeps that credential away from your primary
mailbox. The agent is send-only by construction: it never authenticates for
reading, so it cannot access any inbox.

```bash
npm run email -- --dry-run      # render to digest-preview.html, send nothing
npm run email -- --top 20       # send
```

### 4. API keys

```bash
cp .env.example .env
```

Then edit `.env`:

```
GEMINI_API_KEY=...      # https://aistudio.google.com/apikey  (free, no card)
GROQ_API_KEY=...        # optional fallback: https://console.groq.com/keys
```

`.env` is gitignored. The key is billable credentials even on a free tier — if
it ever lands in a commit, **rotate it**, don't just delete the file.

### 5. Build the company list

```bash
npm run discover-companies
```

It resolves the profile's employers (`want.target_companies` and the
parser's `want.suggested_companies`, editable on /config) plus any names in
`enterprise-seed.json`, cached so reruns are fast. `--group profile` runs
only the profile's employers; `--limit 20` caps a run. `--skip-workday` leaves out the
slow Workday guessing — use it when Workday is throttling you, because a
throttled guess is cached as "no board".

For a name with an entry under `domains` in `enterprise-seed.json`, the
resolver first reads that company's own careers page and follows its link to
the real board, confirming it against the live board before saving. That is
how boards with non-obvious names (a Workday site like `acme.wd3/Acme_Careers`) are found. To
help it with a company it misses, add `"Company Name": "company.com"` there.
A company whose careers page uses a platform with no adapter (Taleo, Oracle,
Phenom, Eightfold, iCIMS, Avature) is named in the log.

Besides company boards, discovery runs `workable-board` searches — keyword
queries over Workable's global board, which reaches every employer on
Workable, including ones nobody listed. They are generated from the profile's
first four titles (`src/lib/search-plan.js`). To override them, list your own
in `companies.json`:

```jsonc
"workable-board": [{ "query": "senior data engineer", "maxPages": 5 }]
```

To add a company by hand:

```bash
npm run resolve-slugs -- "Vercel" "Linear"
```

It prints a paste-ready line for `companies.json`.

---

## Daily use

```bash
npm run daily
```

That is discover → rank + hydrate → LLM score → email. Or run the stages separately:

| Command | What it does | Cost |
|---|---|---|
| `npm run discover-companies` | resolve company names to live boards | free |
| `npm run discover` | pull every posting | free |
| `npm run rank -- --top 25` | embed + score locally | free |
| `npm run rank -- --top 25 --hydrate` | also fetch deferred descriptions | free |
| `npm run score -- --top 25` | LLM verdicts for the shortlist | **API quota** |
| `npm run score -- --dry-run` | show what would be sent | free |
| `npm run digest -- --new-since 24` | markdown shortlist | free |
| `npm run email -- --new-since 24` | send the shortlist by email | free |
| `npm run email -- --dry-run` | render to `digest-preview.html` | free |
| `npm run sync` | push roles up, pull tracking back | free |
| `npm run push:profile` | upload profile.json to the `PROFILE_JSON` fallback secret (only needed if the dashboard is unreachable; the nightly reads the dashboard) | free |
| Dashboard → About | version, update check, and (with one-click updates set up) "Update now" | free |
| `npm run update` | bring this copy up to date with the template: keeps the employer lists, boards and Cloudflare settings; tests before committing; redeploys the dashboard | free |
| `npm run status` | your application pipeline | free |
| `npm test` | 887 checks across 40 files, ~4s | free |
| `npm test -- workday` | only files whose name contains "workday" | free |
| `npm test -- --bail` | stop once a file has failed | free |

The `--` before flags is required; that is npm passing them through.

### Flags worth knowing

| Flag | Applies to | Effect |
|---|---|---|
| `--top N` | rank, score, digest | shortlist size |
| `--hydrate` | rank | fetch deferred descriptions for the top slice |
| `--min-score N` | digest | hide anything below N |
| `--new-since H` | digest | only postings first seen in the last H hours |
| `--redo` | score | re-score even if cached (spends again) |
| `--dry-run` | score, email | print the plan / render; send nothing |
| `--force` | email | send even when nothing is new |
| `--rpm N` | score | requests per minute (default 10; CI uses 6) |
| `--group NAME` | discover-companies | one region slice only |

---

## The dashboard

Four pages behind one token: **Tracker** (/), **Analytics** (/analytics),
**Profile** (/config) and **About** (/about).

- **Tracker** filters by place, industry, verdict, **fit score** (≥, >, =, ≤,
  <, ≠ or between), **Found** (when the agent first saw a role) and **Posted**
  (the job board's own date, where it gives one), and **Sponsors** (an explicit
  offer, or an employer on a government register whose posting does not
  refuse). Each card shows both dates.
- **Profile** reads a resume and expectations, and holds every setting,
  including Advanced → Posting languages.
- **About** shows the deployed template release and checks GitHub for newer
  ones, linking each to its release notes; with one-click updates set up,
  **Update now** installs them.

All four wear one frame, built in `dashboard/src/shell.js`: a rounded panel
on a grey canvas, a fixed sidebar, a top bar carrying the page title, the
search box and that page's single primary action, and one scrolling content
column. No page owns a header of its own, and a test fails if one grows back.

To see a change without deploying:

```bash
npm run preview                 # renders all three to data/preview/*.png
npm run preview -- --dark       # the same in dark mode
npm run preview -- --probe      # also clicks through menus, shortcuts, phone width
npm run preview -- --refresh    # re-fetch the API snapshot it renders against
```

It serves the real page modules over a stub API built from one saved
response, so it costs nothing to run twice. Every layout bug these pages have
shipped was invisible to `node --check` and to the unit tests — two of them
were invisible to a headless probe watching only for console errors. Look at
the picture.

### Analytics

Computed in the browser from the roles already loaded, so there is nothing
extra to run. The pipeline funnel leads because it is the page's argument —
stage width is the count against the first stage, since the fall is the
point and even steps would hide it. Below it: where the roles are, how the
AI rated the ones it has read, whether employers can actually hire you,
application cadence, and the spread of fit scores.

**By company** closes the page. Pick an employer and it lists every role
there that you applied to (applied, interviewing, offer) or that is closed
(rejected, not for me, no longer available, or expired from the inbox), with
**All / Applied / Closed** to narrow it. The picker only offers companies that
have such a role, busiest first, with the count beside each name.

**Where you have applied** comes before it. It counts every role you have
marked applied, interviewing or offer, grouped by whichever of country,
continent, sub-region, city, **platform**, industry or company you pick —
then lists every one. Platform is the ATS the posting lives on, which is
what you actually applied through and the one thing a list of company names
cannot tell you. Each row carries its platform and where it was.

Two notes on how it is drawn. Anything measuring one quantity across items
is a single colour — length already carries the magnitude. The only place
colour means something is sponsors / does not, and that pair is blue and
orange rather than green and red: green/red fails colour-vision separation
(delta-E 4.1 for deuteranopia, the most common form), which the palette
validator caught before it shipped.

Keyboard: <kbd>j</kbd>/<kbd>k</kbd> move, <kbd>Enter</kbd> opens the posting,
<kbd>a</kbd> applied, <kbd>i</kbd> interviewing, <kbd>o</kbd> offer,
<kbd>r</kbd> rejected, <kbd>x</kbd> not for me, <kbd>e</kbd> no longer
available, <kbd>u</kbd> undo, <kbd>/</kbd> search, <kbd>?</kbd> for the list.
Every change is undoable for five seconds.

A private Cloudflare page is the easiest way to track roles, and it works on a
phone. The morning email leads with an **Open the tracker** button.

Tabs: **Inbox** (untouched), **In flight**, **Closed**, **All**.

**The inbox prunes itself.** A role nobody has acted on for 14 days is
closed as Not for me by a daily Cloudflare cron (04:13 UTC), and its card
says **Expired from inbox** so it is not mistaken for a decision. It only
ever touches roles with no state at all. Move one back to the inbox and its
14 days start again from then. `POST /api/expire` runs the same thing on
demand; the window is `INBOX_EXPIRY_DAYS` in `src/lib/states.js`. Each role has
one-click Applied / Interviewing / Offer / Rejected / Not for me. Clicking an
active state again clears it.

### Deploy it once — into the CANDIDATE's Cloudflare account

`npm run setup` does everything in this section (and the repository
secrets) for you. What follows is the same thing by hand.

Wrangler deploys to whatever account the machine is logged in to, so on a
machine someone else has used, it would silently deploy there. Every command
below goes through `npm run dash`, which refuses unless `wrangler.toml` pins
an `account_id` and the logged-in user can see that account.

```bash
npm run dash -- logout                 # drop any other Cloudflare login on this machine
npm run dash -- login                  # sign in AS THE CANDIDATE
npm run dash -- whoami                 # copy their Account ID into dashboard/wrangler.toml (account_id)

npm run dash -- d1 create job-search-agent                      # paste database_id into wrangler.toml
npm run dash -- d1 execute job-search-agent --remote --file=./schema.sql
npm run dash -- secret put DASH_TOKEN        # DASH_TOKEN is the NAME; type the value at the prompt
npm run dash -- secret put GEMINI_API_KEY    # resume parsing on /config, and the extension's answer proxy
npm run dash -- secret put GROQ_API_KEY      # optional: parse fallback for text when Gemini is busy
npm run deploy:dash
npm run dash -- logout                 # on a shared machine, don't leave the candidate logged in
```

Instead of logging in, the candidate can create an API token (Cloudflare →
My Profile → API Tokens → "Edit Cloudflare Workers" template, plus D1 edit)
and you run the same commands with `CLOUDFLARE_API_TOKEN` set in the shell.
Never call `npx wrangler` directly in this project; it skips the check.

**GitHub has the same trap.** `gh` and git's saved credentials belong to
whoever set up the machine, and the global git identity stamps their name on
every commit. This repo sets a neutral local identity (`git config user.name`);
change it to the candidate's. Create the repo, push, and set secrets as the
candidate (`gh auth status` shows who you are; `gh auth login` to switch).

Then add to `.env` (and as repository secrets, so the nightly syncs):

```
DASH_URL=https://job-search-agent.<subdomain>.workers.dev
DASH_TOKEN=<the same value you typed at the prompt>
```

> wrangler v3 is pinned and works; v4 is now also possible on Node 26.
> If `--file` fails on Windows, use an absolute path or `--command` instead.

### Why it exists

Local and CI used to keep separate databases, so marking a role applied never
stopped it appearing in the next digest. D1 is now the single shared store all
three write to. The nightly **pulls before building the digest** and **pushes
after**, both `continue-on-error` so a Cloudflare outage never costs you the
email.

Roles and tracking are separate tables joined at read time, so a nightly
re-sync cannot wipe what you marked.

## Tracking from the terminal

Without this the same roles head the digest every morning and it stops being
read. Every output now prints a 6-character id you can reference.

```bash
npm run applied -- 5d8857 "via careers page"
npm run skip -- 8b66b0 "no sponsorship"
npm run track -- interviewing 9781c9
npm run track -- reset 5d8857
npm run status
```

`<ref>` is an id prefix or any substring of "Company — Title". An ambiguous
reference lists the matches and refuses rather than guessing — silently
marking the wrong role applied is worse than retyping.

States are set on the **role**, so a job advertised in five countries is
marked once.

| State | Digest | Email |
|---|---|---|
| `applied` / `interviewing` / `offer` | shown | hidden (in flight) |
| `dismissed` / `rejected` | hidden | hidden |

## Prefilling an application

A Chrome extension, in the tab you are already on. Install it once from
`extension/` — [its README](../extension/README.md) has the four steps — and a
floating button appears on application forms.

There is no CLI. The command this section used to describe is gone: it drove a
second Chrome through Playwright, which meant a browser automation stack on
the machine, a separate window, a persistent profile to keep ATS logins alive,
and a terminal in the loop. The extension uses the session you are already
signed into and needs none of it.

Fills what it can and outlines each field: **green** for known values,
**orange** for anything the LLM wrote. Review the orange ones first.

**It never submits.** Not behind a flag, not behind a confirmation.

**File inputs it cannot touch** — a browser will not let a script attach a
file, and faking it is not possible. They are outlined orange and counted, and
you attach the resume yourself.

Two deliberate refusals, because a wrong answer is worse than a blank one:

- **Dropdowns** with no close option are left alone rather than guessed.
- **Labels over 60 characters** are treated as questions, not field names, and
  routed to the LLM. On a real Adyen form, "Do you have caregiving
  responsibilities such as childcare, eldercare or disability care?" matched
  the `disability` alias and would have answered "No, I do not have a
  disability". Genuine field labels there ran 6-29 characters; every false
  positive was 90-160.

The field rules live in `src/lib/formfill.js` and `src/lib/label.js`, which are
the source of truth: `npm run build:ext` copies them into the extension bundle
and the dashboard, and a test fails if a copy drifts.

### Filtering the tracker

Nine controls, and every one of them counts what you will actually get:

| Filter | Notes |
|---|---|
| **Location** | one pill, four levels inside it: continent, world region, country, city |
| **Industry** | one pill, two levels: industry and sub-sector |
| Verdict | the LLM's read: strong, worth applying, stretch, poor, unscored |
| Added | when the role was first discovered: today, 3, 7, 14 or 30 days |
| Sort | best fit, rank score, found newest first, found oldest first, company |
| Sponsors | only roles whose posting says it sponsors |

Every option carries a count, and the count is **what that option yields in
the tab you are on**, with every other filter already applied. Picking an
option can never produce a different number from the one it showed. That
sounds obvious and was not: counts were taken across every tab while the
list showed one, so the Inbox offered "Strong (4)" and then rendered
nothing, because all four had already been applied to. A zero is information
-- the tab strip shows which tab the matches are in, and the empty state
offers a button to go there.

Each card shows when the role was found, with the exact timestamp on hover.

## Reading the morning email

Each role shows a fit score, a verdict, where it is, whether the employer
sponsors, any posted salary, and the single biggest gap. Four cues are worth
scanning for before reading anything properly:

| What you see | What it means |
|---|---|
| **Fit 0–100** | the LLM's read of the posting against your resume |
| **strong** / **worth applying** | apply, or apply if the gaps look addressable |
| **stretch** / **poor** | read the gap line before spending time |
| **NO sponsorship** | the posting states it — this one **cannot hire you** |
| `level: above` | they want a manager-of-managers |

The two that save the most time are **NO sponsorship** (skip immediately,
regardless of fit) and **`level: above`** — the commonest reason a
high-scoring role is still wrong for you.

The header carries an **Open the tracker** button straight to the dashboard.

## Reading the CLI output

```
 1. 1.232  Acme — Senior Data Engineer
      London or Remote (UK) · greenhouse · primary · Fintech & banking
      why: primary title: Senior Data Engineer · europe / remote ·
           Fintech & banking · sponsorship/relocation offered (cosine 0.643)
```

- **1.232** — final score: cosine plus structured adjustments
- **cosine 0.643** — raw semantic similarity before adjustment
- **primary** — title tier
- **why** — every component that moved the score

**Scores are relative, not absolute.** There is no universal "good" threshold.
Run it once, see where quality falls off, use that as `--min-score`.

LLM verdicts add a second opinion and are deliberately harsher:

| Verdict | Meaning |
|---|---|
| `strong` | apply |
| `worth applying` | apply if the gaps look addressable |
| `stretch` | real gaps; read them before spending time |
| `poor` | skip |

Also returned: `level_match` (below / right / above), `sponsorship` as the
posting **literally** states it, any posted salary band, strengths, gaps, and a
cover-letter opening.

---

## What it costs

**Nothing. No payment method is on file anywhere in this system.**

### Free outright — no account, no quota

| Component | Licence |
|---|---|
| 6 ATS APIs (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Workday) | public JSON endpoints, no key, no signup |
| Visa sponsor registers (UK Home Office, Canada ESDC, Ireland Dept. of Enterprise, Netherlands IND, Denmark SIRI) | public government data; UK under the Open Government Licence, Canada under the Open Government Licence – Canada. Refreshed weekly by the nightly run, or by hand with `npm run sponsors` |
| Embedding model `multilingual-e5-small` (or `all-MiniLM-L6-v2` with Posting languages: English only) | MIT / Apache 2.0, 130 MB / 23 MB, runs on your CPU |
| `@huggingface/transformers`, `nodemailer` | Apache 2.0 / MIT |
| `playwright-core` — a dev dependency, only for `npm run preview` | Apache 2.0 |
| SQLite, Node.js, npm | public domain / open source |
| Chrome extension (prefill) | runs locally / free |

Discovery, ranking, dedup, matching and the digest cost nothing at all.

### Free tier — account needed, no card

| Service | Free allowance | Actual usage |
|---|---|---|
| Gemini API | a few hundred K tokens/day | ~150k total, ever |
| Groq API | 1,000 req/day, 200k tokens/day | fallback only |
| GitHub private repo | unlimited | 1 |
| **GitHub Actions** | **2,000 min/month (private repo)** | **~930 min on a large copy; far less on a typical one** |
| Cloudflare Workers | 100,000 req/day | a few dozen |
| Cloudflare D1 | 5 GB, 5M reads/day | 150 rows |
| Gmail SMTP | ~500 recipients/day | 1/day |

### The only line worth watching

Actions minutes, because the repo is private. Measured on a large copy (166
employer boards, about 28,000 postings, November 2026):

```
nightly run   28 min   × 30  =  840 min   (discover 14, rank 2, score 11)
backstop       1 min   × 30  =   30 min   (the gate ends it)
nightly gate   1 min   × 30  =   30 min   (a few seconds, billed as a minute)
weekly         7 min   ×  4  =   28 min
                         total  ≈  930 of 2,000   (47%)
```

Discovery grows with the number of employers, so a copy following a few dozen
uses a fraction of this. Scoring is about 5 minutes when Gemini answers at
once, and about 11 when it is out of quota and Groq does the work.

Before November 2026 the same copy used about 4,000 minutes a month: a busy
Gemini made every role wait out three slow retries (78 minutes of scoring),
and the backstop repeated discovery every night. Both are fixed.

The risk is an Actions **cache eviction**, or switching the embedding model,
which forces a full re-embed: the first night after it can take most of the
two-hour limit on a large copy. The embeddings are saved even when a run
times out, so the next night carries on.

**Check your usage** at <https://github.com/settings/billing> (Actions
minutes). If a month's minutes run out, GitHub pauses the runs until the next
month; nothing is charged unless you add a payment method and raise the
spending limit.

Making the repo public would give unlimited Actions minutes. Don't:
`companies.generated.json` names every employer you are targeting.

### What would actually start costing

- Scoring hundreds of roles a day rather than ~25 (per-role caching makes this unlikely)
- Running CI far more often
- Cloudflare Access for SSO on the dashboard — free up to 50 users, so still free for you

## Managing LLM spend

The free tiers cap **tokens per day**, not just requests.

- The embedding filter does the heavy lifting for free — only ~25 of ~13,000
  postings reach the LLM.
- Verdicts are cached per role, so a posting costs **one call for its
  lifetime**, and the verdict is written to every listing of that role.
- Always `--dry-run` first when changing `--top`.
- Roughly **2,500–3,500 tokens per role**, so 25 roles ≈ 70–90k tokens.

If you hit 429s, lower `--rpm`. Pacing adapts on its own, per provider, but
starting lower avoids the stumble. A provider that fails three tries in a row
is skipped for 15 minutes; when both are, scoring stops and the remaining roles
are scored first on a later night. The log marks roles Groq answered with
`[groq]`.

---

## Nightly automation

Runs at **22:37 UTC**, with a 00:37 UTC backstop (edit the crons in `.github/workflows/discover.yml` to suit the candidate's timezone). Required secrets:

| Secret | Value |
|---|---|
| `PROFILE_JSON` | optional fallback: contents of `profile.json` (the profile is read from the dashboard) |
| `GEMINI_API_KEY` | your key |
| `GROQ_API_KEY` | optional fallback |
| `DASH_URL` | the deployed worker URL |
| `DASH_TOKEN` | the dashboard token |
| `SMTP_USER` | sending account (owns the app password) |
| `SMTP_PASS` | 16-char Gmail app password |
| `SMTP_TO` | recipient |

```bash
# run it now
gh workflow run discover.yml -f score_count=25

# check the result
gh run list --limit 3
```

The digest appears in the run summary and as a 30-day artifact.

### Why the odd times, and why a backstop

**GitHub does not guarantee scheduled runs.** On the free tier they are
best-effort: delayed under load, and sometimes dropped entirely. The original
`0 2` was dropped outright on its first night. The top of the hour is the most
contended minute on shared runners, so both schedules sit on odd offsets.

**Delays can be hours.** One copy's 01:37 UTC run started at 10:06 and its
03:37 run at 13:02, so the "morning" email arrived mid-afternoon. That is why
the defaults are now 22:37 and 00:37 UTC: on time, the email comes late
evening in Europe; hours late, still by morning in Europe and Asia. Pick times
well before the morning you want it, keeping the two crons two hours apart.

The 00:37 backstop covers a dropped primary. A small **gate** job runs first:
if the search itself succeeded in another run in the last 10 hours, the
backstop ends there, in seconds, rather than repeating discovery. Only a run
whose `discover` job succeeded counts: a run the gate skipped also ends as
"success", and counting those once let a late, skipped backstop skip the next
night's runs as well. The gate never names a cron, so shifting both schedules
keeps it working; runs started by hand always go ahead, and so does every run
if GitHub's API cannot be reached. It would not send a second email anyway:
the cutoff is the later of the `--new-since` window and the last successful
send.

**Silence is not always failure.** No email means no new roles. The reliable
check is the Actions tab:

```bash
gh run list --limit 5
```

> **GitHub also disables scheduled workflows after 60 days of repository
> inactivity.** The weekly discovery commit resets that timer.

---

## What is automated, and what is not

### Fully automated

| When | What |
|---|---|
| Nightly, 22:37 UTC (backstop 00:37) | tests, discover, rank, hydrate, LLM score, sync pull, digest, sync push, email |
| Weekly, Sat 20:23 UTC | resolve company names to live boards, commit new finds |

### Needs you

| What | Why | Effort |
|---|---|---|
| Reading the digest | deciding is the job | ~5 min/day |
| Submitting applications | deliberate — auto-submit risks the accounts you apply through | ~2 min each |
| Marking what you did | only you know; inferring it needs mailbox access | one click |
| Tuning `profile.json` | your criteria change, not the system's | occasional |

### Could be automated, is not

- **Auto-expiry** — roles ignored for 14 days stay in the inbox.
- **Auto-expiry** — roles ignored for 14 days stay in the inbox.

## Theme

The dashboard has a **System / Light / Dark** toggle in the header, cycling on
click and remembered per browser. System follows your OS and is the default.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `resume_file not found` warning | no `resume.txt` | paste into `resume_text`, or create the file |
| `"resume.pdf" is not plain text` | PDF at `resume_file` | save a `.txt` copy |
| rank is slow | first run embeds everything | one-off; cached after |
| `0 newly embedded` | vectors cached | expected and good |
| `Nothing to score` | shortlist already cached | `--redo` to force |
| `groq 404: model does not exist` | provider retired the ID | list their models endpoint, update `GROQ_MODEL` |
| repeated 429s | free-tier rate limit | lower `--rpm` |
| everything reported as new | cache miss (CI) or first run | self-healing, one noisy digest |
| `PROFILE_JSON is not valid JSON` | partial paste | paste the whole file, braces included |
| a blocked-host error | a source tried a forbidden site | intentional; see `src/lib/blocklist.js` |
| no email at all | either nothing new, or the schedule was dropped | check `gh run list`; silence is normal when nothing is new |
| `exit code 139` in CI | native module on the wrong Node | CI needs Node 22+; `.npmrc` now fails at install instead |
| run `cancelled` at exactly the timeout | job hit `timeout-minutes` | raised to 120; the cache now saves even on timeout |
| `workday/X FAILED: HTTP 429` | large board throttled | expected on 80+ page boards; partial results are kept |
| `Email not configured — skipping send` | no `SMTP_USER`/`SMTP_PASS` | add them; exits 0 by design |
| `Username and Password not accepted` | used the account password | Gmail needs a 16-char **app password** |
| digest dated yesterday | fixed — was `toISOString()` (UTC date, not local) | update to latest |

### After editing profile.json

```bash
npm run push:profile
```

The file is gitignored, so CI reads it only through the `PROFILE_JSON`
secret. Until you push it, the nightly run keeps using the old criteria and
nothing says so — the only symptom is roles that should match never
appearing. `npm run daily` warns when the secret is stale.

### Re-tuning your search

Editing `profile.json` costs nothing — embeddings are cached, so only the query
is re-embedded:

```bash
npm run rank -- --top 25        # ~4 seconds across 13,000 postings
```

LLM verdicts are **not** invalidated by a profile edit. Use `--redo` if you
want them recomputed against new criteria.

---

## Files you own

| File | Committed? | Purpose |
|---|---|---|
| `profile.json` | no — gitignored | your search criteria and resume |
| `.env` | no — gitignored | API keys |
| `resume.txt` | no — gitignored | plain-text resume |
| `companies.json` | yes | hand-added companies |
| `companies.generated.json` | yes | auto-discovered boards |
| `enterprise-seed.json` | yes | company names to resolve |
| `data/` | no — gitignored | db, model, logs (94 MB + 130 MB) |

> `profile.json` lives **only on your machine**. The `PROFILE_JSON` repository
> secret doubles as your backup.

---

## Releases (template maintainer)

Copies install **releases**, never work in progress on `main`. Merging to
`main` ships nothing. A release is a `vX.Y.Z` tag, and every way of updating
takes the newest one: the Monday `template-update.yml` pull request,
`npm run update`, and About → **Update now**. Until the first release exists
they fall back to `main`.

To publish one, in the browser:

1. **Actions** → **Release** → **Run workflow** (branch `main`).
2. Pick what kind of change it is, then **Run workflow**:

   | Change | Example | When |
   |---|---|---|
   | `fix` | v1.2.3 → v1.2.4 | bug fixes only |
   | `feature` | v1.2.3 → v1.3.0 | something new |
   | `breaking` | v1.2.3 → v2.0.0 | copy owners must do something by hand |

The workflow runs the tests, works out the number (the first release is
v1.0.0), and publishes the release with notes listing the pull requests
merged since the last one. Edit the notes on the Releases page afterwards if
you want to. Pre-release tags (`v2.0.0-beta`) are never offered to copies.

`release.yml` reaches every copy with updates, but only runs in the template.

---

## Tests

`npm test` discovers and runs every `test/*.test.mjs` — 887 checks across 40
files in about four seconds. There is no framework and no dependency: each
file is a plain script that prints `PASS`/`FAIL` lines and exits non-zero.

| Command | Does |
|---|---|
| `npm test` | everything |
| `npm test -- workday india` | only files whose name contains one of these |
| `npm test -- --bail` | stop once a file has failed |
| `npm test -- --serial` | one file at a time, for a readable failure |
| `node test/<name>.test.mjs` | one file, with its full output |

Adding a test file is enough to make it run; nothing has to be registered.

### Every commit runs them

`.githooks/pre-commit` runs the suite and refuses the commit if anything
fails. `npm install` points git at it (`core.hooksPath`), so a fresh clone is
covered without a setup step; `npm run hooks` does the same by hand. Skip it
once with `git commit --no-verify`.

The same suite runs in CI on every push and pull request
(`.github/workflows/test.yml`), and again before the nightly discovery run —
so skipping the hook delays the failure rather than hiding it.

### What is and is not covered

Covered directly: the six ATS adapters, the HTTP retry layer, robots.txt,
the blocklist, matching and scoring, formfill and its aliases, the embedding
maths, the LLM client's fallback and accounting, SQLite identity and upserts,
the Worker's routes and auth, the dashboard pages, the extension manifest and
bundle, and the generated copies staying current.

Not covered: the CLI entry points (`rank`, `score`, `digest`, `email`,
`sync`, `discover`) do their work at import time — opening the
database, sending mail — so a unit test cannot import them. They get a parse
check from `test/syntax.test.mjs` and nothing more. Pure logic worth testing
is extracted out of them first, as `src/lib/email-render.js` was.

No test makes a network call. Every outbound request is stubbed, so the suite
needs no secrets and is safe on a fork.
