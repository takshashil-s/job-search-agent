# Security policy

## Reporting a vulnerability

Please report security issues **privately**, not in a public issue or pull
request:

**[Report a vulnerability](https://github.com/takshashil-s/job-search-agent/security/advisories/new)**
(the repository's Security tab → Report a vulnerability).

Include what you found, how to reproduce it, and what an attacker could do
with it. You should get a reply within a week.

## In scope

The code in this template, in particular:

- the update path (`scripts/update*.mjs`, `template-update.yml`,
  `update-now.yml`), which every copy runs against this repository;
- the dashboard Worker (`dashboard/src/`) and its token check;
- the GitHub Actions workflows;
- the browser extension (`extension/`).

## Out of scope

- Your own copy's accounts, secrets and deployment. If you think a key of
  yours has leaked, rotate it at the provider first: Google AI Studio, Groq,
  your Gmail app password, Cloudflare, and the GitHub token.
- Job boards and the sites the agent reads. Report those to their owners.

## For anyone running a copy

- Keep your copy **private**. Actions logs, step summaries and artifacts on a
  public repository can be read by anyone, and the nightly digest lists your
  matches.
- Use a long random `DASH_TOKEN` (for example `openssl rand -hex 32`). It is
  the only lock on the dashboard API.
