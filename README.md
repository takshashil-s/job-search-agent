# job-search-agent

A free job-search agent, configured from a resume upload and a paragraph of
expectations. Discovers employers on its own, pulls postings from
the JSON APIs every major ATS already exposes (and, where there is none,
the career site's own pages, only where robots.txt allows), ranks them
against your resume with a local embedding model, and shortlists the handful
worth a real look.

**Status: discovery, ranking, LLM scoring and nightly automation all working.**
Form prefill is a Chrome extension (`extension/`) that fills the form in the
tab you are already on. It never submits.

Tracking lives in a private Cloudflare dashboard shared by local, CI and the
browser — see [docs/RUNBOOK.md](docs/RUNBOOK.md).

```
NIGHTLY (GitHub Actions, 01:37 UTC)     ON DEMAND (your machine)
discover → rank → score → email      →  track in the dashboard, apply
no browser, no PII, no session           headed Chrome, your data stays local
```

Ten sources — six ATS APIs, Workable's global board, and SuccessFactors,
Teamtailor and Pinpoint career sites read within their robots.txt — with
over 1,100 test checks green and a nightly that runs unattended.

## Documentation

| Document | Covers |
|---|---|
| [CLAUDE.md](CLAUDE.md) | resuming on another machine: state, setup, decisions and the bugs behind them |
| [docs/RUNBOOK.md](docs/RUNBOOK.md) | setup, every command, reading the output, cost, troubleshooting |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | how it works and why, data model, design decisions |

## Quick start

**New here? Follow [GETTING-STARTED.md](GETTING-STARTED.md)**: setup on
your own accounts, step by step, in about 45 minutes. The summary:

0. Press **Use this template → Create a new repository** and make your copy
   **Private** (a fork of a public repository cannot be private).
1. Deploy the dashboard once — see [docs/RUNBOOK.md](docs/RUNBOOK.md),
   "Deploy it once" (needs `DASH_TOKEN` and `GEMINI_API_KEY` as Worker secrets).
2. Open `/config` on the dashboard, **upload the candidate's resume** (PDF,
   DOCX or TXT) and **write their expectations in plain text** — roles,
   places, remote/hybrid, salary, notice, visa situation, sectors or
   employers to avoid. Both are parsed together and every profile field is
   filled in and saved. Review, adjust, Save.
3. Add the repository secrets and the nightly does the rest; it reads the
   profile straight from the dashboard.

To run locally:

```bash
npm install
npm run sync -- --pull         # writes profile.json from the dashboard
npm run discover-companies     # finds employers (cached; rerun is fast)
npm run daily                  # discover -> rank -> score -> digest
```

## Cost

Free end to end — no payment method anywhere. The only metered resource is
GitHub Actions minutes (~278 of 2,000/month on a private repo). See
[docs/RUNBOOK.md](docs/RUNBOOK.md) for the full breakdown.

## Known limits

- **Some employers' boards have no adapter.** A careers page on Taleo, Oracle
  Recruiting, Phenom, Eightfold, iCIMS or Avature is detected and named by
  `discover-companies`, but not read.
- **Workday guessing finds about half** of what it tries; the rest are found
  from the company's careers page when its domain is in `enterprise-seed.json`.
- **Enterprise listings are noisy** — lots of Sales, Legal and Director roles.
  `exclude.titles` matters much more at this scale.
