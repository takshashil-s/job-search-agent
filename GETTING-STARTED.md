# Getting started

This is a personal job-search agent. Every night it collects new postings from
company career boards, ranks them against your resume, has an AI read the best
ones, and emails you a shortlist. You track what you applied to on a private
dashboard. It never applies for you.

Setup is one command that asks you a few questions. Everything runs on **your
own** free accounts, and nobody else sees your resume or your shortlist. No
payment method is needed anywhere.

---

## 1. Install three tools

**Windows** (in PowerShell; `winget` comes with Windows 10 and 11, or get it
from <https://aka.ms/getwinget>):

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install GitHub.cli
```

**Mac** (with [Homebrew](https://brew.sh)): `brew install node git gh`

**Other:** [Node.js](https://nodejs.org) (22.13 or newer),
[Git](https://git-scm.com/downloads), [GitHub CLI](https://cli.github.com).

Then **close the terminal and open a new one**, so it finds them.

## 2. Have these ready

- A **GitHub** account ([sign up](https://github.com/signup), free).
- A **Cloudflare** account ([sign up](https://dash.cloudflare.com/sign-up),
  free, no card). It hosts your private dashboard. You can also sign up when
  setup opens Cloudflare.
- Your **resume** (PDF, DOCX or TXT), and a few sentences on what you want.
- The three things below. Setup asks for each one, opens its page, and checks
  it works, but it is quicker to have them ready.

**Gemini API key** (required, free): the AI that reads your resume and the
postings.
1. Open <https://aistudio.google.com/apikey> and sign in with any Google account.
2. Press **Create API key**, and copy it. It starts with `AIza`.

**Groq API key** (optional, recommended, free): a backup AI for when Gemini's
free tier is busy.
1. Open <https://console.groq.com/keys> and sign up or sign in.
2. Press **Create API Key**, and copy it. It starts with `gsk_`. Groq shows it
   only once.

**Gmail app password** (required): lets the agent send your daily email from
a Gmail account. Your normal Gmail password will not work.
1. Sign in to Google as the Gmail account that will **send** the email. If you
   use several Google accounts, use an incognito window so you are signed in
   to the right one.
2. Turn on **2-Step Verification** at
   <https://myaccount.google.com/signinoptions/two-step-verification>. Google
   asks for your phone. Skip this if it is already on.
3. Create the app password at <https://myaccount.google.com/apppasswords>:
   type a name such as `job agent`, press **Create**, and copy the 16 letters
   it shows (e.g. `abcd efgh ijkl mnop`; the spaces don't matter). Google
   shows them only once.

If the app passwords page says *"The setting you are looking for is not
available for your account"*, 2-Step Verification isn't fully on. Finish step
2. If you only sign in with a passkey or security key, add a phone number as a
second method. Turning 2-Step Verification off later cancels the app password.

## 3. Run setup

In the new terminal, run these four lines, one at a time:

```bash
gh auth login
gh repo create job-search-agent --template takshashil-s/job-search-agent --private --clone
cd job-search-agent
npm run setup
```

For `gh auth login`, pick **GitHub.com**, **HTTPS**, and **Login with a web
browser**. Sign in as yourself. The second line makes your own private copy of
the template at <https://github.com/takshashil-s/job-search-agent>.

Setup then walks you through everything, and opens each web page when you
need it. You will:

1. **Confirm your accounts.** It shows which GitHub and Cloudflare accounts
   are signed in and asks whether they are yours. No Cloudflare account yet?
   Choose *Sign up* when its page opens.
2. **Paste your Gemini key,** and your Groq key if you made one. It checks
   each one works.
3. **Give the sending Gmail address and its app password,** and where the
   email should go (it can be the same address). It checks Gmail accepts the
   password.
4. **Choose a name for your dashboard's address,** once, if your Cloudflare
   account is new. Answer `y` and type something like your GitHub username.
5. **Optionally, set up one-click updates.** Two more tokens (one from GitHub,
   one from Cloudflare) let your dashboard install updates with one click.
   Setup shows exactly which buttons to press. Skip it if you like; you can
   still update with `npm run update`, and add it later by running setup again.
6. **Fill in your profile.** Your profile page opens already signed in. Write
   what you want, drop in your resume, check what it filled in, press **Save**.

Everything else it does by itself: creating your dashboard, saving every key
in both places, and starting the first search. The first search takes 10 to
20 minutes, and your first email arrives within about an hour.

A whole setup looks like this (your answers are highlighted):

<img src="docs/images/setup.png" alt="A terminal running npm run setup through its nine steps" width="680">

And this is your profile page after you write your expectations and drop in
your resume. Everything below the blue summary is filled in for you to check:

![The profile page after a resume upload, with the parsed summary](docs/images/profile-page.png)

**If setup stops with a ✖**, it says what to fix. Fix it and run
`npm run setup` again. It keeps everything already done and carries on from
there.

**Using someone else's computer?** When setup asks whether an account is
yours, answer `n` and sign in as yourself. When you're done, sign out:
`gh auth logout` and `npm run dash -- logout`.

## Your links

Bookmark these. Replace `<you>` with your GitHub username, and `<name>` with the
workers.dev name you chose during setup. Setup prints your exact addresses at
the end.

| What | Where |
|---|---|
| Your dashboard (roles to track) | `https://job-search-agent.<name>.workers.dev` |
| Your profile page (resume, expectations) | `https://job-search-agent.<name>.workers.dev/config` |
| About: your version and updates | `https://job-search-agent.<name>.workers.dev/about` |
| Your repository | `https://github.com/<you>/job-search-agent` |
| Run history: nightly and weekly runs, and their logs | `https://github.com/<you>/job-search-agent/actions` |
| GitHub Actions minutes used this month (2,000 free on a private repository) | <https://github.com/settings/billing> |
| GitHub secrets (keys used by the nightly run) | `https://github.com/<you>/job-search-agent/settings/secrets/actions` |
| Cloudflare dashboard: your dashboard's code, database, logs and workers.dev name | <https://dash.cloudflare.com>, then **Workers & Pages** → **job-search-agent** |
| Cloudflare database | <https://dash.cloudflare.com>, then **D1** (under **Storage & Databases**) → **job-search-agent** |
| Gemini keys and usage | <https://aistudio.google.com/apikey> |
| Groq keys and usage | <https://console.groq.com/keys> |
| Gmail app passwords | <https://myaccount.google.com/apppasswords> |
| Google 2-Step Verification | <https://myaccount.google.com/signinoptions/two-step-verification> |
| The template (updates and issues) | <https://github.com/takshashil-s/job-search-agent> |
| Questions and help | <https://github.com/takshashil-s/job-search-agent/discussions/categories/q-a> |

Forgot your workers.dev name? It's shown on the Cloudflare dashboard under
**Workers & Pages**, and saved as `DASH_URL` in your project's `.env` file.

---

## Every day

- **Read the morning email.** Each role has a fit score, a verdict, the main
  gap, and whether the posting says it sponsors visas. Two flags are worth
  acting on at once: **NO sponsorship** when you need a visa (skip it), and
  **level: above** (probably too senior).

  <img src="docs/images/email.png" alt="The morning email: roles with fit scores, verdicts, sponsorship and the main gap" width="620">

- **Use the dashboard** (`https://job-search-agent.<name>.workers.dev`) to mark roles *Applied*, *Interviewing*, *Offer*,
  *Rejected* or *Not for me*. Marked roles stop appearing in the email. Roles
  you never touch are cleared from the inbox after 14 days.
- **Two dates on each role.** *Posted* is the date the company's job board
  gives; some boards don't give one. *Found* is when the agent first saw the
  role. They differ for the first run and for a newly added employer, when old
  postings are all "found today". Filter or sort by either one.
- **Licensed sponsor.** If you need visa sponsorship, roles at employers on a
  government register of visa sponsors (UK, Ireland, Canada, Netherlands,
  Denmark) are marked "Licensed sponsor" and ranked a little higher, even when
  the posting says nothing about visas. A posting that refuses sponsorship is
  still marked "No sponsorship". The **Sponsors** button shows both kinds.
- **Filter by fit score.** Pick a comparison (≥, >, =, ≤, <, ≠ or between)
  and type a number from 0 to 100, for example *Fit ≥ 75*. Roles without a
  fit score yet are left out while it is on.
- **Make it yours.** Press **Look** at the bottom of the sidebar (or in the
  dock at the bottom of the screen on a phone) to pick light or dark, one of
  five colours or your own, how rounded things are, a more compact layout, and
  calmer motion. The choice is saved in that browser.

  ![The dashboard: an inbox of roles with fit rings, tags and buttons to mark each one](docs/images/dashboard.png)

The screenshots use a made-up candidate, Taksh S, and made-up employers.

Your dashboard's address and password are shown at the end of setup. The
password is also saved in the `.env` file in your project folder, as
`DASH_TOKEN`.

## Changing what you're looking for

Open your profile page (`https://job-search-agent.<name>.workers.dev/config`),
edit the expectations (or upload a new
resume), press **Parse again**, check the result, and press **Save**. The next
nightly run uses it. You can also edit any field directly, such as titles,
places or excluded words.

To track a new set of employers straight away: open
`https://github.com/<you>/job-search-agent/actions` → **Weekly company
discovery** → **Run workflow**.

**Searching only English-language postings?** Under **What you want** →
**Advanced** on the profile page, you can switch **Posting languages** from
*Any language* (the default) to *English only*. Ranking is then about twice as
fast, but postings in other languages rarely reach your shortlist. The next
nightly run after a change takes a few extra minutes.

To change a key or the email address, run `npm run setup` again. Press Enter
to keep each answer you don't want to change.

## Getting updates

When the template gets new features or fixes, bring them into your copy. In
your project folder:

```bash
npm run update
```

It downloads the latest template, keeps your employer lists, discovered job
boards and Cloudflare settings, and runs the tests. Only if they pass does it
commit, push and redeploy your dashboard. If a test fails, it undoes
everything and your copy stays exactly as it was. Commit (or `git stash`)
any changes of your own first; it will not run over them. Changes you made to
the agent's own code are replaced, though they stay in your repository's
history.

Updates come as numbered releases (v1.0.1, v1.1.0 and so on), each with notes
on what changed at <https://github.com/takshashil-s/job-search-agent/releases>.
Your copy only ever moves forward: if it is already newer than the latest
release, nothing is installed.

**Or from your dashboard.** Open **About** in the sidebar: it shows which
version you run and checks for updates, listing what is new. If you set up
one-click updates during setup, press **Update now**: GitHub applies the
update, tests it and redeploys your dashboard, and the page reloads when the
new version is live (about five minutes). Without one-click updates, it tells
you to run `npm run update`.

![The About page after Check for updates: the installed version, the newer release and an Update now button](docs/images/about-page.png)

### Setting up one-click updates later

Skipped it during setup? The easiest way is to run `npm run setup` again and
answer `y` at **One-click updates**: it keeps everything already done. Or do
it in a browser, about 10 minutes, signed in to **your own** GitHub and
Cloudflare accounts:

1. **A GitHub token.** Open <https://github.com/settings/personal-access-tokens/new>.
   Name it `job agent updates`; expiration up to you (a year is fine).
   **Repository access:** Only select repositories → your `job-search-agent`.
   **Repository permissions:** **Actions**, **Contents** and **Workflows** →
   **Read and write**. Press **Generate token** and copy it (it starts with
   `github_pat_`).
2. **A Cloudflare token,** from your **profile**, not your account: open
   <https://dash.cloudflare.com/profile/api-tokens> (profile icon → **Profile**
   → **API Tokens**). Only a profile token can confirm the account before each
   deploy; one made under **Manage Account → Account API Tokens** is refused.
   **Create Token** → **Edit Cloudflare Workers** → **Use template**. The
   template turns on about ten permissions under **Developer Platform** and one
   under **Account & Billing**; keep them, and also set **D1** to **Edit**
   (type `D1` in the search box). **Account Resources:** your account.
   **Continue to summary** → **Create Token**, and copy it.

   The deploy needs only these, if you prefer to switch the rest off:

   | Group | Permission | Level |
   |---|---|---|
   | Developer Platform | Workers Scripts | Edit |
   | Developer Platform | D1 | Edit |
   | Account & Billing | Account Settings | Read |
   | User | User Details | Read |
   | User | Memberships | Read |

3. **Save both on GitHub.** Open your repository → **Settings** → **Secrets
   and variables** → **Actions** → **New repository secret**: `UPDATE_TOKEN`
   with the GitHub token, then `CLOUDFLARE_API_TOKEN` with the Cloudflare token.
4. **Give your dashboard the GitHub token,** so it can start an update. On
   <https://dash.cloudflare.com>: **Workers & Pages** → your dashboard
   (`job-search-agent`, or the name in `dashboard/wrangler.toml`) →
   **Settings** → **Variables and Secrets** → **+ Add**. Type **Secret**, name
   `GITHUB_TOKEN`, value the GitHub token. **Deploy**.
5. **Try it:** your dashboard → **About** → **Check for updates** → **Update now**.

Do this with your own logins only. Helping someone else? Have them do these
steps on their accounts; GitHub's terms allow one person per account.

**You don't have to remember.** Every Monday the *Template updates* workflow
checks for you. When there is something new, it opens a pull request in your
repository, already tested: press **Merge** on GitHub and the nightly search
uses it from that night. Then run `npm run update` on your computer to
redeploy your dashboard and pick up any changes to the workflow files, which
GitHub does not let the automatic pull request include.

## Optional: fill application forms faster

The extension for [Google Chrome](https://www.google.com/chrome/) types your
details into application forms. It never
presses Submit, and it cannot attach your resume (browsers do not allow it).

```bash
npm run build:ext
```

In Chrome, type `chrome://extensions` in the address bar (it can't be a
clickable link), turn on **Developer mode**, press
**Load unpacked** and pick the `extension` folder. In the extension's options,
paste your dashboard address and password and press **Save and test**.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| `'gh'`, `'git'` or `'npm'` is not recognized | Close the terminal and open a new one. If it still fails, install that tool again (step 1). |
| PowerShell: "running scripts is disabled on this system" | Run `npm.cmd run setup` instead, or once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| `npm run update` says you have changes that are not committed | Commit them, or set them aside with `git stash`, then run it again. |
| The *Template updates* workflow opened an issue saying it is not allowed to open pull requests | Open `https://github.com/<you>/job-search-agent/settings/actions`, tick **Allow GitHub Actions to create and approve pull requests**, and save. Or just run `npm run update`. |
| About page: "Version unknown" | Your copy has not recorded its template version yet. Run `npm run update` once. |
| About page: "Update now" says GitHub refused the token | The GitHub token expired or lacks a permission. Run `npm run setup` again and make a new one (Actions, Contents and Workflows: read and write, on this repository only). |
| About page: **Update now** finished, but the dashboard looks the same | Open your repository → **Actions** → **Update now** and read the **Redeploy the dashboard** step. "No CLOUDFLARE_API_TOKEN secret": add it (see *Setting up one-click updates later*). "cannot see account": the Cloudflare token was made under Account API Tokens; make one from your profile's API Tokens page and replace the secret. Then press **Update now** again: since v1.1.1 it redeploys a dashboard that is behind even when there is no new code. |
| About page: the new version is not live after 25 minutes | Open the link it shows (your repository → **Actions** → **Update now**). A failed run means the update broke a test and nothing changed; run `npm run update` to see why. If it says the dashboard was not redeployed, run `npm run deploy:dash`. |
| The *Template updates* workflow failed | The latest template breaks a test in your copy, so nothing was offered. Run `npm run update` to see which test; it undoes itself. |
| `npm error enoent` … `package.json` | You are not in the project folder. Run `cd job-search-agent` first. |
| `gh repo create` made the repository but the folder is empty | GitHub was still copying it. Wait ten seconds, delete the empty folder, then run `gh repo clone <your-username>/job-search-agent`. |
| Google says app passwords are "not available for your account" | 2-Step Verification isn't fully on. Finish it at <https://myaccount.google.com/signinoptions/two-step-verification> (add a phone number if you only use a passkey). |
| Setup says the dashboard address is not answering | A brand-new address can take up to ten minutes. Wait, then run `npm run setup` again. |
| Profile page: "Parse failed: gemini 429" or "503" | Gemini's free tier is busy or used up for today. Wait (a few minutes, or until tomorrow) and press **Parse again**. With a Groq key, a DOCX or TXT resume falls back to Groq automatically; a PDF needs Gemini, so upload DOCX or TXT instead. |
| Profile page: "The AI service could not read the resume this time" | The AI answered with something unreadable, or the connection dropped. Press **Parse again** in a minute. If it keeps happening, the details are in the Cloudflare logs (see the dashboard row below). |
| Profile page: "the Groq backup has used its free per-minute allowance" | Wait a minute and press **Parse again**. |
| Profile page note: "Read by the Groq backup" | It worked, using Groq. Check the result carefully. |
| Email arrives but few or no roles have a fit score | Gemini's free tier was busy during scoring. Run `npm run setup` again and add a Groq key. Unscored roles are scored on a later night either way. |
| Nightly log shows `groq 404: model does not exist` | Groq retired the model. Pick a current one at <https://console.groq.com/docs/models>, add it as a secret named `GROQ_MODEL` at `https://github.com/<you>/job-search-agent/settings/secrets/actions`, and add a matching `GROQ_MODEL: ${{ secrets.GROQ_MODEL }}` line under the scoring step in `.github/workflows/discover.yml`. |
| A nightly run fails at **Email digest** with "Username and Password not accepted" | Gmail refused the app password. Usually it was made while signed in to a different Google account than the sending address, or 2-Step Verification was turned off afterwards, which cancels app passwords. Run `npm run setup` again: it tests the saved password with Gmail, asks for a new one if it fails, updates GitHub, and starts a new nightly run. |
| Runs stopped, and the Actions tab mentions minutes or a spending limit | The month's 2,000 free Actions minutes are used up, so GitHub paused the runs; nothing is charged. They start again next month. Check usage at <https://github.com/settings/billing>. If it happens every month, remove employers you no longer care about from your profile. |
| The email arrives hours later than expected | GitHub starts scheduled runs late when it is busy, sometimes by several hours. The default runs at 22:37 UTC so a late start still lands by morning in Europe and Asia. To change it, edit the two `cron` lines at the top of `.github/workflows/discover.yml` (keep them two hours apart). |
| No email arrives | No email usually means nothing new. Open `https://github.com/<you>/job-search-agent/actions` to see whether the nightly run succeeded; open a failed step to read the error. Also check Gmail's spam folder. |
| The dashboard shows an error, or the profile page won't load | Open <https://dash.cloudflare.com> → **Workers & Pages** → **job-search-agent** → **Logs** to see the error. Running `npm run setup` again redeploys it. |
| The shortlist looks off-target | Fix the titles, places and exclusions on your profile page (`/config`). These, plus your resume, drive the ranking. |

Setting it up by hand instead, step by step: see "Deploy it once" in
[docs/RUNBOOK.md](docs/RUNBOOK.md).

**Still stuck?** Ask in [Q&A](https://github.com/takshashil-s/job-search-agent/discussions/categories/q-a). Say which
step failed and paste the error message, with any keys replaced by `xxx`.
Found a bug? [Open an issue](https://github.com/takshashil-s/job-search-agent/issues/new/choose).

## How the AI is used

| Where | Which AI | What it does |
|---|---|---|
| Your profile page | Gemini (Groq as backup for DOCX/TXT) | Reads your resume and expectations, fills in every section, and suggests employers to watch. You check and edit before saving. |
| Every night: ranking | A small model that runs on GitHub's computer, free and private | Compares every new posting with your resume, in any language, and picks the best 25. |
| Every night: scoring | Gemini (Groq as backup) | Reads those 25 and gives each a fit score, a verdict, the main gap, sponsorship and salary. Each posting is read only once. |
| The Chrome extension | Gemini | Drafts answers to written questions on application forms, only when you ask. You edit and submit. |

Everything else (finding job boards, collecting postings, the email, tracking)
is ordinary code. The AI never applies for you, and its fit score only orders
your shortlist; it never hides a posting. All of it runs on free tiers. The
technical details, model names and measurements are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), under "Where AI is used".

## Privacy

- Your resume and profile live in your Cloudflare dashboard, behind your
  password. GitHub gets a copy only while a run is working, and deletes it at
  the end. Your keys are stored as encrypted secrets on Cloudflare and GitHub,
  and in the `.env` file on your computer, which is never uploaded.
- Your resume and the shortlisted postings are sent to Google's Gemini so the
  AI can read them. If you add a Groq key, the same may go to Groq instead
  whenever Gemini is busy: your resume text and expectations when the profile
  page reads them, and a short summary of you, your expectations, the first
  4,000 characters of your resume and each posting during nightly scoring.
  When you ask the extension to draft an answer, the question and your profile
  go to Gemini. The ranking model runs on GitHub's computer and sends nothing
  anywhere.
- The agent reads company career boards through their public interfaces. It
  never scrapes LinkedIn, Indeed or other job boards that forbid automation,
  and it respects every site's robots.txt.
