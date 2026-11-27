# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Before you start

- **Questions and setup help:** ask in
  [Q&A](https://github.com/takshashil-s/job-search-agent/discussions/categories/q-a).
- **Bugs and feature requests:** open an
  [issue](https://github.com/takshashil-s/job-search-agent/issues/new/choose).
- **Security problems:** report them privately, as described in
  [SECURITY.md](SECURITY.md). Never in a public issue or pull request.
- **Bigger changes** (a new data source, a change to the ranking, a new
  setup step): open an issue or an
  [Ideas](https://github.com/takshashil-s/job-search-agent/discussions/categories/ideas)
  discussion first, so we can agree on the approach before you spend time on
  it.

Good places to help: adapters for career sites that are detected but not read
yet (Taleo, Oracle Recruiting, iCIMS and others, see "Known limits" in the
README), more government registers of visa sponsors, and clearer wording in
[GETTING-STARTED.md](GETTING-STARTED.md).

## Working on the code

You need Node.js 22.13 or newer.

```bash
git clone https://github.com/<you>/job-search-agent.git   # your fork
cd job-search-agent
npm install        # also points git at the pre-commit hook in .githooks/
npm test           # every test; about five seconds, no network or keys needed
```

The pre-commit hook runs the tests before each commit. How the pieces fit
together is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and the reasons
behind past decisions are in [CLAUDE.md](CLAUDE.md).

## Pull requests

- **Tests pass.** The `test` check must be green before anything merges.
- **A test for the change.** A fix comes with a test that fails without it.
  Tests use the small harness in `test/helpers.mjs` and fake the network with
  `withFetch`, so they never call a real API.
- **No personal data, anywhere.** Not in code, tests, fixtures, screenshots or
  commit messages: no real names, emails, phone numbers, resumes, API keys,
  Cloudflare account or database IDs. Use `example.com` addresses and made-up
  IDs. Commit with your GitHub noreply address
  (`<id>+<username>@users.noreply.github.com`).
- **Generic, not personal.** The template serves people in many countries and
  fields. Settings belong in the profile, not in the code.
- **Respect the sites the agent reads.** Public APIs and robots.txt only. No
  scraping of LinkedIn, Indeed or other sites that forbid automation.
- **Changed a dashboard page?** Run `npm run screenshots` (needs Google
  Chrome) so the guide shows the current screen.
- **Plain English** in the docs and on screen: short sentences, no jargon a
  non-developer would trip over.

The maintainer publishes releases; copies of the template install those, so a
merged change reaches users with the next release.

## Licence

By contributing, you agree that your contribution is licensed under the
[Apache License 2.0](LICENSE), like the rest of the project.

Everyone taking part is expected to follow the
[code of conduct](CODE_OF_CONDUCT.md).
