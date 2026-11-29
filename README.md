# job-search-agent

By [Takshashil Shambharkar](https://github.com/takshashil-s) · [Apache 2.0](LICENSE)

A free personal job-search agent. Upload a resume, describe what you want in
plain words, and every night it finds new postings on company career boards,
ranks them against you, has an AI read the best, and emails you a shortlist.
It runs entirely on your own free accounts and never applies for you.

![The dashboard, with sample roles](docs/images/dashboard.png)

## What it does

- **Profile from a resume.** Upload a PDF, DOCX or TXT and write your
  expectations; an AI (Gemini, with Groq as backup) fills in titles, places,
  skills, exclusions and employers to watch. You check and save.
- **Finds the jobs.** Resolves employers to their job boards and reads ten
  sources: six ATS APIs, Workable's global board, and SuccessFactors,
  Teamtailor and Pinpoint career sites, always within robots.txt.
- **Ranks in any language.** A local multilingual model compares every posting
  with your resume (an English-only option is faster), plus title, place,
  industry and sponsorship signals.
- **AI shortlist.** Each night the top 25 get a fit score, verdict, level check,
  salary, main gap and a literal reading of their sponsorship wording.
- **Visa sponsorship.** Reads "visa sponsorship / job sponsorship" wording, and
  marks employers on the UK, Irish, Canadian, Dutch and Danish government
  registers of licensed sponsors.
- **Daily email and private dashboard.** Track applications; filter by fit
  score, posting or found date, place, industry and sponsorship. A frosted-glass
  design that works on a phone, with your own colour, roundness and density.
- **Form prefill.** A Chrome extension fills application forms in your tab. It
  never submits.
- **Stays current.** The dashboard's About page checks for updates (one click
  installs them, if set up); `npm run update` and a weekly pull request do the
  same from your computer or GitHub.

```
NIGHTLY (GitHub Actions, 22:37 UTC)     ON DEMAND (your machine)
discover → rank → score → email      →  track in the dashboard, apply
no browser, no PII, no session           headed Chrome, your data stays local
```

Over 1,600 automated checks run before every commit and in CI.

## Documentation

| Document | Covers |
|---|---|
| [GETTING-STARTED.md](GETTING-STARTED.md) | setting up your own copy, daily use, updates, troubleshooting |
| [CLAUDE.md](CLAUDE.md) | resuming on another machine: state, setup, decisions and the bugs behind them |
| [docs/RUNBOOK.md](docs/RUNBOOK.md) | setup, every command, reading the output, cost, troubleshooting |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | how it works and why, where AI is used (models, inputs, safeguards), data model, design decisions |

## Quick start

**New here? Follow [GETTING-STARTED.md](GETTING-STARTED.md).** With Node,
Git and the GitHub CLI installed, it is four commands:

```bash
gh auth login
gh repo create job-search-agent --template takshashil-s/job-search-agent --private --clone
cd job-search-agent
npm run setup
```

`npm run setup` confirms the GitHub and Cloudflare accounts are yours,
creates and deploys the dashboard, checks and stores every key, opens your
profile page (upload a resume, write your expectations in plain words, Save),
and starts the first runs. It is safe to re-run; it resumes where it stopped.
Use the template, not *Fork*: a fork of a public repository cannot be private.

To run locally:

```bash
npm install
npm run sync -- --pull         # writes profile.json from the dashboard
npm run discover-companies     # finds employers (cached; rerun is fast)
npm run daily                  # discover -> rank -> score -> digest
```

## Cost

Free end to end — no payment method anywhere. The only metered resource is
GitHub Actions minutes: a private repository gets 2,000 a month. A large copy
(166 employers, about 28,000 postings) measured about 930 a month; a copy
following a few dozen employers uses far less. See
[docs/RUNBOOK.md](docs/RUNBOOK.md) for the full breakdown and where to check
your usage.

## Known limits

- **Some employers' boards have no adapter.** A careers page on Taleo, Oracle
  Recruiting, Phenom, Eightfold, iCIMS or Avature is detected and named by
  `discover-companies`, but not read.
- **Workday guessing finds about half** of what it tries; the rest are found
  from the company's careers page when its domain is in `enterprise-seed.json`.
- **Enterprise listings are noisy** — lots of Sales, Legal and Director roles.
  `exclude.titles` matters much more at this scale.

## Help and contact

| For | Go to | Who sees it |
|---|---|---|
| Questions and setup help | [Q&A](https://github.com/takshashil-s/job-search-agent/discussions/categories/q-a) | Everyone |
| Ideas | [Ideas](https://github.com/takshashil-s/job-search-agent/discussions/categories/ideas) | Everyone |
| Bugs and feature requests | [Issues](https://github.com/takshashil-s/job-search-agent/issues/new/choose) | Everyone |
| Security problems | [Report a vulnerability](https://github.com/takshashil-s/job-search-agent/security/advisories/new) ([SECURITY.md](SECURITY.md)) | Only the maintainer |

Search Q&A and Issues first: your question may already be answered. Everything
except security reports is public, so never post keys, tokens, app passwords,
your `.env` file, your dashboard password, your resume or your profile.
Replace them with `xxx`.

Want to help build it? See [CONTRIBUTING.md](CONTRIBUTING.md). Everyone taking
part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Licence and credit

Created by **Takshashil Shambharkar**. Licensed under the
[Apache License 2.0](LICENSE): you may use, change and share it, including
commercially, as long as you keep the copyright notice and the
[NOTICE](NOTICE) file, and say what you changed. Copies made with
**Use this template** show "generated from takshashil-s/job-search-agent" on
GitHub automatically.
