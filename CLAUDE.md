# CLAUDE.md

Context for resuming work on this project, on this machine or another.
Read this first. For how the system works, see
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); for commands,
[docs/RUNBOOK.md](docs/RUNBOOK.md).

## What this is

A free job-search agent for **one candidate**, set up entirely from the
dashboard's profile page (`/config`): upload their resume (PDF, DOCX or
TXT), write their expectations in plain text, and one LLM call fills the
whole profile — titles, places, skills, industries, exclusions, work
authorisation, application answers, a candidate summary and level guidance
for the scorer. Nothing about the candidate is hard-coded anywhere in the
source; everything comes from the profile.

## Onboarding a candidate

`npm run setup` (scripts/setup.mjs) does all of this, interactively and
idempotently. It confirms the gh and wrangler logins belong to the user, pins
account_id and database_id in wrangler.toml, checks each key live (Gemini and
Groq list-models, Gmail SMTP verify), saves keys to .env, deploys (handing
the terminal to wrangler when a new account must register a workers.dev
subdomain), sets secrets on both sides, opens `/config#token=…` (the page
stores the token and strips the fragment), waits for a saved profile, then
runs the weekly discovery and starts the nightly. Pure parsing lives in
scripts/setup-lib.mjs, tested by test/setup.test.mjs with real CLI output.
It exists because the first hand-run onboarding hit, in order: a lost `cd`,
the wrong Cloudflare login, hand-pasted IDs, an unregistered subdomain behind
a 404 onboarding link, and secrets typed twice in two places.

By hand:

1. Deploy the dashboard (`docs/RUNBOOK.md` → "Deploy it once"), including
   `npm run dash -- secret put GEMINI_API_KEY` (and optionally `GROQ_API_KEY`).
2. Open `/config`, upload the resume, write the expectations. The parsed
   profile is saved as soon as it validates; review it and adjust.
3. Set the repository secrets (below). The nightly reads the profile straight
   from the dashboard, so step 2 is the only thing that changes the search.

## How resume parsing works

- `src/lib/profile-parse.js` is pure and shared: the Worker imports it. It
  holds the response schema, the prompt, `normaliseParsed` and
  `mergeParsed`, plus `candidateText`/`levelRule` for the scorer.
- **The resume is the authority on facts; the expectations win on anything
  they state.** The prompt says it; the code cannot check it, so the page
  shows a summary of what was extracted.
- Places and industries are `enum`s of the catalogue keys, so the model
  cannot invent one. A place inside another picked place is folded into it:
  in an auto-parse "Europe and Germany" means Europe, whereas the ranker
  would read the pair as "only Germany".
- An exclusion that word-matches a wanted title is dropped
  (`safeExclusions`): excluding "Designer" while targeting "Product
  Designer" would silently empty the shortlist.
- A re-parse never wipes a field the model could not see: an empty parsed
  value keeps the existing one. Fields a parse never owns (demographics,
  industry company lists, conditional titles) pass through.
- The page sends the form as it stands as `base`, so unsaved edits survive
  an upload. A result that fails `validateProfile` is returned but **not
  saved**.
- PDF goes to Gemini as `inlineData` (no PDF library in the Worker). DOCX is
  unzipped in the browser with `DecompressionStream` and sent as text.
  Legacy `.doc` is refused.
- **Groq backs up Gemini for TEXT only.** When Gemini is busy (429/503 after
  its retries) or has no key, a text parse goes to Groq (JSON mode, schema in
  the system message, same model as nightly scoring). A PDF cannot fall back,
  because Groq cannot read one; the error says to retry or upload DOCX/TXT.
  The first successful PDF parse stores the text, so later re-parses can use
  Groq. For text input the model is told NOT to echo the resume back, and the
  sent text is stored instead: this halves the output, which matters because
  Groq's free tier caps tokens per minute (one parse is about half of it,
  found live). A Groq 429 honours `retry-after` once if it is 25 s or less.
- The first live parse put "Chennai, Bengaluru or Singapore" down as all of
  Asia, because the prompt said "pick the broadest acceptable area". It now
  says to list exactly the places named, at the level named.

## State

| | |
|---|---|
| ATS platforms | Greenhouse, Lever (+EU), Ashby, Workable (+global board), SmartRecruiters, Workday, SuccessFactors, Teamtailor, Pinpoint |
| Tests | 52 files, 1,619 checks (`npm test`, every commit via the pre-commit hook, and CI) |
| Ranking model | `multilingual-e5-small` by default; `all-MiniLM-L6-v2` with Posting languages: English only |
| Sponsor registers | UK, Ireland, Canada, Netherlands, Denmark, refreshed weekly by the nightly |
| Nightly CI | 22:37 UTC, backstop 00:37 (GitHub often starts them hours late) |
| Weekly CI | Sat 20:23 UTC — company discovery |
| Dashboard | Cloudflare Worker `job-search-agent` + D1 `job-search-agent`; pages Tracker, Analytics, Profile, About |
| Updates | `npm run update`, weekly `template-update.yml` pull request, About → Update now (`update-now.yml`); all install the newest `vX.Y.Z` release, published by `release.yml` (Actions → Release) |
| Form prefill | Chrome extension, `extension/` — no CLI |

## Setting up on a new machine

Requires **Node 22.13 or newer** (the database is the built-in `node:sqlite`,
unflagged from 22.13; CI runs 22). `.npmrc` sets `engine-strict`, so a wrong
version fails at install rather than segfaulting later.

```bash
# your own private copy, made with "Use this template" (not a fork)
gh repo clone <your-username>/<your-copy>
cd <your-copy>
npm install
```

Then create `.env` (gitignored) from `.env.example`:

```
GEMINI_API_KEY=     # https://aistudio.google.com/apikey
GROQ_API_KEY=       # https://console.groq.com/keys
SMTP_USER=          # the SENDING account
SMTP_PASS=          # 16-char Gmail app password, 2FA on the SENDING account
SMTP_TO=            # where the digest lands
DASH_URL=https://job-search-agent.<subdomain>.workers.dev
DASH_TOKEN=         # must match `wrangler secret put DASH_TOKEN`
```

`npm run setup` does everything below for a new copy. By hand: run
`npm run sync -- --pull` (writes `profile.json` from the dashboard and pulls
tracking state), then `npm run discover` to build the local database (the
first `rank` embeds everything; with the multilingual model, budget ~2× the
MiniLM time).

## Non-obvious decisions, and the bugs behind them

Each of these was a real bug that produced plausible-looking wrong results.
Do not undo them without reading why.

**Workday pagination.** Workday reports `total` on the **first page only**.
Re-reading it each iteration made `jobs.length >= (undefined ?? 0)` true from
page two, capping every board at exactly 40 postings. Forty looks like a small
company, which is why it went unnoticed. Salesforce returns 1,600, not 40.
Also: `limit > 20` returns HTTP 400, so many pages is the only option.

**Workday tenant discovery.** No tenant or site directory exists (every
`/wday/cxs` discovery path returns 406). Every `*.wdN.myworkdayjobs.com`
subdomain resolves, so DNS cannot narrow the host — but the **status code**
can: the real host serves `robots.txt` as `200`, others give `422` or `500`.
Accepting `< 500` locks onto the wrong host: 1/10 hit rate versus 5/10.

**Title tiers resolve by specificity, not tier order.** "Data Engineer"
(primary) is a substring of "Senior Data Engineer" (fallback), so
first-match-wins scored every senior posting as primary and left the fallback
tier nearly empty. Also: matching is **order-sensitive**, so list
both orderings of any title you want to catch.

**Industry is a property of the employer, not the posting.** Keyword scanning
flagged 81 of 119 companies (Hootsuite, Wolt, Culture Amp). Tightened to
require self-identification it found 11 — but Stripe matched 1 of 785 ads. It
now rolls up to the company, plus an explicit `want.industry_companies` list
per sector or sub-sector, which is what actually carries most employers:
detection alone tags 12 of 119, and the lists take it to 101.

**The catalogue is two levels** — ten industries, each with three to six
sub-sectors, keys unique across the whole catalogue so one column and one
checkbox list identify both. Sub-sectors are tried before their parent, so
the most specific verdict the evidence supports is the one stored.

**A targeted sector is a bonus, never a penalty** (+0.06 for the industry,
+0.10 for a sub-sector, and the labels also go into the query vector). The
flag this replaced worked the other way round — −0.45 at any employer outside
the sector — which buried good roles at employers the detector simply had
nothing on. Coverage is partial by design, so untagged means unknown, not
wrong, and only evidence may move the number.

**Rollup needs a SHARE of the board, not a count.** Real sector boilerplate is
near-universal in a company's ads (Cohere 126 of 128, D2L 32 of 32); a stray
phrase turns up a handful of times on a huge one. The old "two independent
hits are enough" rule tagged Wolt from 5 ads of 206 and Deliveroo from 2 of
203. The threshold is a tenth of the board; name evidence matches every ad, so
it always clears it.

**Four phrases the corpus proved worthless.** Each tagged real employers
wrongly and was removed:
- `(our|the) X platform` — matched team names, "the Data Platform", "The
  Content Platform"; tagged N26 and Swile (fintech) and Spotify and Epidemic
  Sound (media) as SaaS.
- `is a technology company` — Wolt (food delivery) says it, Stripe says it,
  Cohere says it on 126 of 128 ads. Every company says it.
- `is a cloud company` — D2L sells learning software to schools and says it on
  all 32 of its ads. Cloud is how a product is delivered, not a sector.
- a bare `we are a marketplace` — Deliveroo's ads say "we are no longer ONLY a
  marketplace", so the pattern read a sentence about what the company is not.

Only a company name, or a sentence about what the employer itself is, counts.

**Sponsorship is judged per sentence, with negation.** Phrase matching read
"visa and relocation support **is not offered**" as *offered* and awarded a
+0.15 bonus, pushing dead ends up the list. Denial wins when a posting says
both. Detection went from 0 denials found to 707.

**LLM verdicts are cached per ROLE, checked with `HAVING`.** `llm_fit IS NULL`
in `WHERE` filtered before `GROUP BY`, so each run re-grouped the unscored
copies of a role and billed for the same opening again.

**The blocklist is enforced inside `fetchJSON`**, and `llm.js` calls
`assertAllowed` explicitly because it uses bare `fetch` for its own retry
logic. A test fails if an unguarded `fetch` is added back.

**Roles and tracking are separate D1 tables**, joined at read time, so a
nightly re-sync cannot wipe what you marked.

**Scheduled runs are not guaranteed.** GitHub drops them on the free tier;
`0 2` was dropped on its first night. Both schedules use odd-minute offsets,
and the nightly has a backstop two hours later, which a gate job ends in
seconds when another run's `discover` job succeeded in the last 10 hours
(skipped runs don't count: they also end as "success"). Delays of 8-9 hours
were seen, hence the early 22:37 UTC default. The backstop cannot double-email: the
cutoff is the later of the `--new-since` window and `meta.last_email_at`,
which is written only after a confirmed send.

**A browser will not let a script attach a file.** The extension outlines every
file input orange and leaves it to you. The CLI that used to attach the resume
by climbing the DOM for a document type is gone, and so is the local path it
read (`identity.resume_path`).

**Alias matching is capped at 60-character labels.** Longer ones are questions,
not field names, and go to the LLM. "Do you have caregiving responsibilities
such as childcare, eldercare or disability care?" matched the `disability`
alias and would have answered "No, I do not have a disability".

**The Actions cache is saved explicitly, not in a post step.** A post step is
skipped when a job is cancelled, and a timeout counts as cancelled. One run
spent 50 minutes embedding 7,416 postings, hit the 50-minute ceiling, and
discarded every one — the next run would have repeated it forever. The save
now sits right after `rank` with `if: always()`.

**Workday pagination keeps partial results.** Salesforce is 80+ pages and
returns 429 under load; throwing lost all 1,400 postings already collected.
A mid-pagination failure now breaks and keeps what it has.

**Location tokens match on a word boundary.** The matcher once ended with
`startsWith(' ' + token)`, unbounded on the right, so "india" matched
"Indianapolis, IN" and "uk" matched "Ukraine" — defeating the very thing its
own comment claimed to prevent. Tokens contain spaces and commas
("united arab emirates", "victoria, bc"), so  is not enough.

**The catalogue is global, and collisions are the cost.** It covers every
inhabited continent, so names repeat: Cambridge (UK/MA), Mexico/New Mexico,
San José (CA/Costa Rica), Santiago (Chile/Spain), and the codes IN, CA, DE
and WA. Ambiguous tokens carry their state or country, US state codes are
not tokens, and the US is declared before Mexico because countries are
tried in order. `test/global.test.mjs` refuses a token claimed twice. A home
country is matched by name OR by what that name resolves to, so "US",
"U.S." and "United States" all mean the same thing.

**Location is four levels, the top two from UN M49**: region (Europe 150),
sub-region (Northern Europe 154), country, city — held FLAT in
`PLACES`, each place carrying its M49 code so the claim is checkable. M49 is
what the levels ARE: the UK and Ireland file under Northern Europe beside the
Nordics and the Baltics, Canada is Americas → Northern America, and Cyprus is
Western Asia. The groupings a job board would invent — "Nordics", "British
Isles", "Middle East" — survive as search tokens on the sub-region they belong
to, and as aliases in `PLACE_ALIAS` so a pick written against the old tree
still resolves. Dropping a pick silently is the one thing a rename must not do.

**There was a fifth level, state/province, and it was folded away.** It
existed only for Canada, India and Australia, so most cities skipped it and
the filter showed a rung that was empty for almost every pick. Province
names are now tokens on their country ("Karnataka" alone still says India;
"Toronto, Ontario" is still Toronto, because the city is the deeper match),
cities hang straight off the country, and the old province keys are in
`PLACE_ALIAS` pointing at the country — a saved pick widens rather than
vanishes. While it existed it was called `province`, not `state`, because
`state` is the tracking lifecycle: the dashboard reads roles joined to
tracking, and `t.state` quietly overwrote `r.state`, filing every Toronto
role under province "applied". Never name a role column `state`.

**`locate()` says where, `locationFit()` says how much you want it.** The
first is independent of the profile, because the dashboard has to name a
place before you have an opinion about it; it returns the whole chain plus
the deepest key matched.

**A pick means itself and everything under it, until you pick something
under it.** Europe alone is all of Europe; Europe plus Germany is Germany;
Europe plus India is both, whole. One rule at every level, which is why the
picks are a single flat list (`want.places`) rather than one list per level.
The older `regions`/`countries`/`cities` meant a plain union, so folding them
drops a key that sits under another in the same list.

**A posting inside your region but outside your picks scores −0.15, not
−0.40.** It is a commute or a short move, not a visa and an ocean. Only a
posting outside every chosen region takes the full penalty.

**A home country matches the place the posting resolved to.** Matching the
country name against the location string missed "Bengaluru, Karnataka", which
never says India — so home-market roles were charged the −0.40 visa penalty.
Now "Bengaluru, Karnataka" resolves to india/bengaluru and the home check reads
that, with a boundary-matched fallback for a country the catalogue lacks.

**A filter count must equal what the filter yields.** Counts were taken
across every tab while the list only ever shows the current one, so the Inbox
offered "Strong (4)" above nothing: all four strong roles had been applied to.
Option lists come from the whole board so a value stays discoverable; counts
come from the current tab with every OTHER filter applied. `fillSelects` must
never reach for the whole-board counter `n()` -- a test fails if it does.

**D1 is the profile's source of truth, and CI reads it from there.** The
profile used to live in three copies (profile.json, a PROFILE_JSON secret
for CI, D1 for the config page) and they drifted: an edit on the config page
never reached the nightly until someone remembered `npm run push:profile`,
and a target region sat ignored for two days. The nightly now runs
`scripts/fetch-profile.mjs` first and falls back to PROFILE_JSON only when
the dashboard is unreachable. Locally, `npm run sync -- --pull` writes
profile.json (newer-wins, keeps a .bak). A hand edit to profile.json reaches
CI only via `npm run sync -- --push` (to D1) or `npm run push:profile`.

**Inbox auto-expiry runs from a Cloudflare cron, never from /api/sync.** Sync
must not write `track` (a test enforces it), and the cron fires on nights
GitHub drops the schedule. It only touches roles with no tracking row, as
`dismissed` with an `auto:` note. Restoring a role stamps `kept`, and the
clock restarts from that, or it would be closed again the next night.

**The database is `node:sqlite`.** No `db.pragma()` (a PRAGMA is a statement),
no `db.transaction()` (use `transaction(db, fn)` from db.js). Rows have a null
prototype, which only bites a strict deep-equal; blobs are `Uint8Array`.

**`@huggingface/transformers` v4 gives the same vectors as `@xenova` v2** for
this model (`dtype: 'q8'` = `quantized: true`): description-less postings
re-embed to cosine 1.000000. The upgrade needed no re-embed. Check this again
before any future model or runtime bump.

**A posting is re-embedded when title, location or body changes, ignoring
whitespace.** Without the check a retitled role ranked as what it used to be;
with a byte compare, a blank-line tweak in `stripHtml` flagged 3,472 of 3,487
Greenhouse postings in one run. Real churn is ~1% a night.

**Robots beats convenience on career sites.** Every SuccessFactors site serves
full job bodies as RSS at `/services/rss/job/`, and every robots.txt checked
disallows `/services/` (`/feeds/` just redirects there). The adapter reads the
allowed `/search/` pages and defers bodies. Vena's Pinpoint robots.txt is
`Disallow: /`, so Vena stays out. Non-API sources call `canFetch` first.

**Workday can throttle one client and not another.** After a long local run,
Node's fetch got 429 from every Workday tenant for hours while curl from the
same machine got 200. CI was unaffected. `discover-companies --skip-workday`
exists because Workday guessing caches its misses, and a throttled run would
record real boards as "none".

**The careers page knows the board; a slug guess does not.** TD is
`td.wd3/TD_Bank_Careers`, Payhawk's Greenhouse slug is `payhawkio`. The seed's
`domains` map lets discover-companies read each company's careers page and
confirm what it links to against the live board. Every candidate is checked:
AXA's page loads an iCIMS cookie script and has nothing to do with iCIMS.

**Entries are keyed by what identifies the board** (`src/lib/entry-key.js`).
The old key fell through to `${tenant}/${site}`, so every host-only entry
(Teamtailor on a company domain, SuccessFactors) became "undefined/undefined"
and all but the first were dropped as duplicates.

## Conventions

- **Never auto-submit an application.** The extension fills, outlines what it
  filled, and stops. Not behind a flag, not behind a confirm.
- **Never scrape blocked hosts.** 24 are listed in `src/lib/blocklist.js` with
  reasons. LinkedIn, Indeed, Naukri and the rest stay off-limits.
- **Email is send-only.** SMTP never authenticates for reading.
- **Verify, don't assume.** Most bugs here were found by checking real output,
  not by reading code. The `--dry-run` flags exist for this.
- Dates render in local time, never `toISOString().slice(0,10)` — east of UTC
  that shows yesterday's date for anything early in the day.
- **Bash heredocs in this environment collapse backslashes.** Use the
  Write/Edit tools for any file containing regex escapes. This caused two
  separate bugs, and two more while writing the tests that guard them.
  Likewise a scripted `String.replace` whose replacement text holds `$&` or
  `` $` `` splices in the match; pass a function, or use slice/indexOf.
- **Look at the dashboard before calling it done.** `npm run preview` renders
  all three pages to `data/preview/` from a saved API snapshot, with
  `--probe` for the menus, shortcuts and phone width. The overview card
  silently inherited the role-card grid and the top bar's buttons wrapped;
  neither threw anything.

## Features added after the first release

Where each lives, and the decision behind it. docs/ARCHITECTURE.md has the
detail.

| Feature | Code | Notes |
|---|---|---|
| Multilingual ranking | `src/lib/embed.js` | `multilingual-e5-small`, `query: ` prefix both sides (agreed best with the LLM, 0.40 vs 0.20 for MiniLM). Scores rescaled `7.14·cos − 6.0` onto MiniLM's spread, which the structured weights were tuned on. Profile → Advanced → Posting languages → English only switches back. A model change re-embeds once (model id in `meta`). |
| Sponsorship wording | `sponsorshipSignal()` in match.js | "Sponsor" alone never counts: needs visa, work permit, immigration, job/employment sponsorship or this-role context. Relocation alone decides nothing; card-network "Visa" ignored. On 11,778 real postings: 562 false denials and 121 false offers cleared. |
| Government sponsor registers | `src/sponsors.js`, `src/lib/sponsors.js`, `src/lib/xlsx.js` | Weekly download into `data/sponsors.json`; brand↔legal name by stripping legal endings and corporate words. +0.08 when the posting is silent; never overrides a refusal. ~3% look-alike matches. |
| Dashboard filters | `dashboard/src/page.js`, `fit-filter.js`, `src/lib/dates.js` | Fit score (≥ > = ≤ < ≠ between); Found (agent's first sight) vs Posted (the board's date) filters and sort. New D1 columns are added by the Worker on first sync (`LATER_COLUMNS`). |
| No duplicate emails | `discover.yml` | `data/` is saved again after the email, or `last_email_at` was lost and every run re-sent. `test/workflow.test.mjs` guards the order. |
| Updates | `scripts/update.mjs`, `update-lib.mjs`, `template-update.yml` | Keeps `companies*.json`, `enterprise-seed.json`; merges `wrangler.toml` and `package.json`; removes only files the template deleted (`.template-version`). Tests or nothing. The weekly PR cannot touch workflow files (GITHUB_TOKEN). |
| About page and one-click updates | `dashboard/src/about-page.js`, `/api/about`, `/api/update`, `update-now.yml`, `scripts/deploy-vars.mjs` | Deploys stamp TEMPLATE_SHA, APP_COMMIT, GITHUB_REPO, DEPLOYED_AT. The browser checks GitHub itself. Update now dispatches `update-now.yml` with the `GITHUB_TOKEN` Worker secret; it pushes with `UPDATE_TOKEN` and redeploys with `CLOUDFLARE_API_TOKEN`. All optional (setup step 7). |
| Licence and credit | `LICENSE`, `NOTICE` | Apache 2.0; credit in the README, sidebar and email footer. |

**Copies install releases, not main.** `update.mjs` takes the highest
`vX.Y.Z` tag from `git ls-remote` (compared by number, so v1.10 beats v1.9;
pre-release tags never match) and falls back to `main` only before the first
release. A merge to the template's `main` therefore ships nothing, and a bad
commit there cannot reach every copy's auto-deploy until someone releases it.
Release with Actions → Release; the version is recorded in
`.template-version` and stamped as `TEMPLATE_VERSION`.

## Known gaps

- **Not every employer resolves.** Careers sites on Phenom, Oracle Recruiting,
  Taleo, iCIMS, Eightfold, Avature or Dayforce are detected and named in the
  `discover-companies` log but have no adapter. Oracle Recruiting has a
  keyless JSON endpoint and is the most promising next adapter. Employers that
  run their own careers sites are not covered.
- **Robots.txt rules out some boards outright** (`Disallow: /`); those are
  respected, never worked around.
- **Workday can throttle Node's fetch** after long local runs while curl still
  gets 200. Use `--skip-workday` for local resolver runs.
- **Update now has not run end to end in a real copy yet.** Every part is
  tested (dispatch, failures, version stamp, the page's reload); the first
  copy with both tokens set is the real test.
- **Sponsor matching is by name.** A few short brands match unrelated firms
  ("Neo", "Lunar"); employers whose legal name differs entirely (Deliveroo is
  Roofoods Ltd) are missed. No US register: USCIS's H-1B hub lost its data.
- **The employer list starts empty.** It is built from the profile: the
  parser's `want.suggested_companies` and `want.target_companies`, resolved by
  `discover-companies` (weekly CI, or run it once by hand after the first
  upload). Until then the Workable global-board searches, generated from the
  profile's titles, are the only source.

## Cost

Everything is free; no payment method is on file. The only metered line worth
watching is **GitHub Actions minutes** (2,000/month on a private repo). On a
large copy (166 boards, ~28k postings): nightly ~28 min, backstop ~1 min (the
gate ends it), weekly ~7 min, about 930 min/month (47%). Smaller copies use far
less. Before the per-provider bench and the backstop gate the same copy used
~4,000 min/month. Full breakdown in
[docs/RUNBOOK.md](docs/RUNBOOK.md) under "What it costs".

## Repository secrets

Required: `GEMINI_API_KEY`, `DASH_URL`, `DASH_TOKEN`, `SMTP_USER`,
`SMTP_PASS`, `SMTP_TO`. Optional: `GROQ_API_KEY` (LLM fallback),
`PROFILE_JSON` (profile fallback when the dashboard is unreachable),
`UPDATE_TOKEN` and `CLOUDFLARE_API_TOKEN` (one-click updates: push incl.
workflow files, and redeploy).

Worker secrets (`npm run dash -- secret put …`): `DASH_TOKEN`, `GEMINI_API_KEY`, and optionally
`GROQ_API_KEY` (parse fallback for text input), `GITHUB_TOKEN` (starts the
Update now workflow). Plain variables stamped by each deploy: `TEMPLATE_SHA`,
`APP_COMMIT`, `GITHUB_REPO`, `DEPLOYED_AT`.

## Whose accounts

Everything runs on the **candidate's** accounts: Cloudflare, GitHub, Google AI
Studio, Gmail. Wrangler, `gh` and git credentials on a machine belong to
whoever logged in last, and nothing warns when that is someone else.
`dashboard/wrangler.toml` pins `account_id`, and `npm run dash -- <wrangler
args>` / `npm run deploy:dash` (`scripts/wrangler-safe.mjs`) refuse while it
is a placeholder or invisible to the logged-in user. Never run `npx wrangler`
directly here. The repo's local git identity is a neutral placeholder; set
the candidate's before the first commit.

## Dashboard redeploy

```bash
npm run deploy:dash        # checks the pinned account first; wrangler v3 pinned
```

D1 database: `job-search-agent`; its id goes in `dashboard/wrangler.toml`.
