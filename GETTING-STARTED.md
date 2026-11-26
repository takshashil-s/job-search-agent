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

**Windows** (in PowerShell):

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install GitHub.cli
```

**Mac:** `brew install node git gh`

**Other:** [Node.js](https://nodejs.org) (22.13 or newer),
[Git](https://git-scm.com/downloads), [GitHub CLI](https://cli.github.com).

Then **close the terminal and open a new one**, so it finds them.

## 2. Have these ready

- A **GitHub** account ([sign up](https://github.com/signup), free).
- A **Gmail** account to send your daily email, and your phone (Google may
  ask you to turn on 2-Step Verification).
- Your **resume** (PDF, DOCX or TXT), and a few sentences on what you want.

Setup signs you up for the rest (Cloudflare, Google AI Studio, Groq) as it goes.

## 3. Run setup

In the new terminal, run these four lines, one at a time:

```bash
gh auth login
gh repo create job-search-agent --template takshashil-s/job-search-agent --private --clone
cd job-search-agent
npm run setup
```

For `gh auth login`, pick **GitHub.com**, **HTTPS**, and **Login with a web
browser**. Sign in as yourself.

Setup then walks you through everything, and opens each web page when you
need it. You will:

1. **Confirm your accounts.** It shows which GitHub and Cloudflare accounts
   are signed in and asks whether they are yours. No Cloudflare account yet?
   Choose *Sign up* when its page opens.
2. **Paste a Gemini key,** and optionally a Groq key. It checks each one works.
3. **Give your Gmail address and an app password.** It explains how to make
   one and checks Gmail accepts it.
4. **Choose a name for your dashboard's address,** once, if your Cloudflare
   account is new. Answer `y` and type something like your GitHub username.
5. **Fill in your profile.** Your profile page opens already signed in. Write
   what you want, drop in your resume, check what it filled in, press **Save**.

Everything else it does by itself: creating your dashboard, saving every key
in both places, and starting the first search. The first search takes 10 to
20 minutes, and your first email arrives within about an hour.

**If setup stops with a ✖**, it says what to fix. Fix it and run
`npm run setup` again. It keeps everything already done and carries on from
there.

**Using someone else's computer?** When setup asks whether an account is
yours, answer `n` and sign in as yourself. When you're done, sign out:
`gh auth logout` and `npm run dash -- logout`.

---

## Every day

- **Read the morning email.** Each role has a fit score, a verdict, the main
  gap, and whether the posting says it sponsors visas. Two flags are worth
  acting on at once: **NO sponsorship** when you need a visa (skip it), and
  **level: above** (probably too senior).
- **Use the dashboard** to mark roles *Applied*, *Interviewing*, *Offer*,
  *Rejected* or *Not for me*. Marked roles stop appearing in the email. Roles
  you never touch are cleared from the inbox after 14 days.

Your dashboard's address and password are shown at the end of setup. The
password is also saved in the `.env` file in your project folder, as
`DASH_TOKEN`.

## Changing what you're looking for

Open your dashboard's `/config` page, edit the expectations (or upload a new
resume), press **Parse again**, check the result, and press **Save**. The next
nightly run uses it. You can also edit any field directly, such as titles,
places or excluded words.

To track a new set of employers straight away: on GitHub, open your
repository → **Actions** → **Weekly company discovery** → **Run workflow**.

To change a key or the email address, run `npm run setup` again. Press Enter
to keep each answer you don't want to change.

## Optional: fill application forms faster

The Chrome extension types your details into application forms. It never
presses Submit, and it cannot attach your resume (browsers do not allow it).

```bash
npm run build:ext
```

In Chrome, open `chrome://extensions`, turn on **Developer mode**, press
**Load unpacked** and pick the `extension` folder. In the extension's options,
paste your dashboard address and password and press **Save and test**.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| `'gh'`, `'git'` or `'npm'` is not recognized | Close the terminal and open a new one. If it still fails, install that tool again (step 1). |
| PowerShell: "running scripts is disabled on this system" | Run `npm.cmd run setup` instead, or once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| `npm error enoent` … `package.json` | You are not in the project folder. Run `cd job-search-agent` first. |
| `gh repo create` made the repository but the folder is empty | GitHub was still copying it. Wait ten seconds, delete the empty folder, then run `gh repo clone <your-username>/job-search-agent`. |
| Google says app passwords are "not available for your account" | 2-Step Verification isn't fully on. Finish it at <https://myaccount.google.com/signinoptions/two-step-verification> (add a phone number if you only use a passkey). |
| Setup says the dashboard address is not answering | A brand-new address can take up to ten minutes. Wait, then run `npm run setup` again. |
| Profile page: "Parse failed: gemini 429" or "503" | Gemini's free tier is busy or used up for today. Wait (a few minutes, or until tomorrow) and press **Parse again**. With a Groq key, a DOCX or TXT resume falls back to Groq automatically; a PDF needs Gemini, so upload DOCX or TXT instead. |
| Profile page: "the Groq backup has used its free per-minute allowance" | Wait a minute and press **Parse again**. |
| Profile page note: "Read by the Groq backup" | It worked, using Groq. Check the result carefully. |
| Email arrives but few or no roles have a fit score | Gemini's free tier was busy during scoring. Run `npm run setup` again and add a Groq key. Unscored roles are scored on a later night either way. |
| Nightly log shows `groq 404: model does not exist` | Groq retired the model. Pick a current one at <https://console.groq.com/docs/models>, add it as a GitHub secret named `GROQ_MODEL`, and add a matching `GROQ_MODEL: ${{ secrets.GROQ_MODEL }}` line under the scoring step in `.github/workflows/discover.yml`. |
| A nightly run fails at **Email digest** with "Username and Password not accepted" | Gmail refused the app password. Usually it was made while signed in to a different Google account than the sending address, or 2-Step Verification was turned off afterwards, which cancels app passwords. Run `npm run setup` again: it tests the saved password with Gmail, asks for a new one if it fails, updates GitHub, and starts a new nightly run. |
| No email arrives | No email usually means nothing new. On GitHub, open **Actions** to see whether the nightly run succeeded; open a failed step to read the error. |
| The shortlist looks off-target | Fix the titles, places and exclusions on `/config`. These, plus your resume, drive the ranking. |

Setting it up by hand instead, step by step: see "Deploy it once" in
[docs/RUNBOOK.md](docs/RUNBOOK.md).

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
- The agent reads company career boards through their public interfaces. It
  never scrapes LinkedIn, Indeed or other job boards that forbid automation,
  and it respects every site's robots.txt.
