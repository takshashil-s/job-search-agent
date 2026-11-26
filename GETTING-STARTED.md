# Getting started

This is a personal job-search agent. Every night it collects new postings from
company career boards, ranks them against your resume, has an AI read the best
ones, and emails you a shortlist. You track what you applied to on a private
dashboard. It never applies for you.

You set it up once (about 45 minutes). After that, the only thing you ever
edit is your profile page: your resume and a paragraph about what you want.

Everything runs on **your own** free accounts. Nobody else sees your resume,
your shortlist or what you applied to.

---

## What you need

**On your computer**
- [Node.js](https://nodejs.org) **22.13 or newer** (the LTS installer is fine).
  Check with `node --version`.
- [Git](https://git-scm.com/downloads) and the
  [GitHub CLI](https://cli.github.com) (`gh`).
- Google Chrome, only if you want the form-filling extension (step 7).

**Free accounts, all in your name**

| Account | Used for | Costs |
|---|---|---|
| [GitHub](https://github.com) | runs the nightly search | free (uses ~15% of the free monthly minutes) |
| [Cloudflare](https://dash.cloudflare.com/sign-up) | your private dashboard | free tier |
| [Google AI Studio](https://aistudio.google.com/apikey) | the AI that reads your resume and postings | free tier, no card |
| A Gmail account | sends you the daily email | free |
| [Groq](https://console.groq.com/keys) *(optional, recommended)* | backup AI for when Gemini's free tier is busy | free tier, no card |

No payment method is needed anywhere.

> **Setting this up on someone else's computer?** Their logins for
> Cloudflare, GitHub and git are already on it, and the tools will silently
> use them. Follow the "log out first" lines below, and log back out when
> you are done. The deploy commands refuse to run against an account that is
> not yours, but GitHub has no such check.

---

## 1. Get your own copy

1. Sign in to GitHub **as yourself**, open
   <https://github.com/takshashil-s/job-search-agent> and press
   **Use this template → Create a new repository**.
2. Give it a name (say `my-job-agent`), choose **Private**, and press
   **Create repository**. Keep it private: your settings and run history live
   there. (Use the template rather than *Fork*: a fork of a public repository
   cannot be made private.)
3. Copy it to your computer and set it up:

```bash
gh auth status                              # must show YOUR GitHub username; if not: gh auth login
gh repo clone <your-username>/my-job-agent
cd my-job-agent
npm install
git config user.name  "Your Name"
git config user.email "you@example.com"     # the email on your GitHub account
npm run hooks                               # runs the tests before every commit
```

## 2. Collect the secrets

Keep these somewhere safe; you will paste each one a couple of times. The
first three are required; the fourth is optional.

1. **Gemini API key.** At <https://aistudio.google.com/apikey>, press
   *Create API key*.
2. **Gmail app password.** On the Gmail account that will *send* the email:
   turn on 2-Step Verification, then create an app password at
   <https://myaccount.google.com/apppasswords>. It is 16 letters. Your normal
   password will not work.
3. **Dashboard password (token).** Make up a long random one:
   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```
4. **Groq API key (optional, recommended).** At <https://console.groq.com/keys>,
   sign up and press *Create API Key*.

   **What it does:** Gemini is the main AI. Its free tier sometimes refuses
   with "too many requests" or "busy", and then Groq takes over in two places:
   - **Nightly scoring.** Each night an AI reads the best postings and scores
     them against your resume. Without Groq, postings Gemini could not get to
     stay unscored until a later night. Your email still arrives, ranked, just
     with fewer AI verdicts.
   - **Reading your profile** on the dashboard, when the resume is text: a
     DOCX or TXT upload, or **Parse again** after your first upload. Groq
     cannot read a PDF, so a PDF upload always needs Gemini. Once one PDF
     upload has worked, its text is stored and later re-parses can use Groq.

   The extension's help with written answers uses Gemini only.

   Groq's free tier allows roughly two profile parses a minute. If you press
   **Parse again** in quick succession, it may ask you to wait a minute.

## 3. Create your dashboard on Cloudflare

Always use `npm run dash -- …`, never `npx wrangler` directly: the wrapper
checks that you are deploying into your own account.

```bash
npm run dash -- logout          # clears any other Cloudflare login on this computer
npm run dash -- login           # a browser opens: sign in to YOUR Cloudflare account
npm run dash -- whoami          # shows your Account ID
```

Open `dashboard/wrangler.toml` and replace `REPLACE_WITH_CANDIDATE_ACCOUNT_ID`
with that Account ID. Then:

```bash
npm run dash -- d1 create job-agent-candidate
```

It prints a `database_id`. Paste it into `dashboard/wrangler.toml` in place of
`REPLACE_WITH_ID_FROM_d1_create`. Then:

```bash
npm run dash -- d1 execute job-agent-candidate --remote --file=./schema.sql
npm run dash -- secret put DASH_TOKEN          # paste your dashboard password
npm run dash -- secret put GEMINI_API_KEY      # paste your Gemini key
npm run dash -- secret put GROQ_API_KEY        # optional: paste your Groq key
npm run deploy:dash
```

**On a new Cloudflare account,** `deploy:dash` first asks *"Would you like to
register a workers.dev subdomain now?"*. Answer **y** and type a name for it,
such as your GitHub username. It must not be in use by anyone else on
Cloudflare; if the name is taken, try another. This happens only once per
account.

The last command prints your dashboard's address, something like
`https://job-agent-candidate.yourname.workers.dev`. Bookmark it. A brand-new
subdomain can take a few minutes to start working, so a "not found" or
security error at first is normal.

## 4. Fill in your profile

1. Open `<your dashboard address>/config` and paste your dashboard password.
2. In **Start here**, write your expectations in plain words. For example:

   > Senior Product Designer or Design Lead roles. Berlin, Amsterdam or fully
   > remote in Europe; no agencies, no crypto. Around €90–110k, 2 months'
   > notice. EU citizen, so no visa needed in the EU. Would love a health-tech
   > or climate company of 200–5,000 people.

   Useful things to mention: the roles you want, where (cities, countries or
   "remote"), salary, notice period, your visa or citizenship situation,
   sectors or company types you prefer or avoid, and any employers you do or
   don't want.
3. Upload your resume (PDF, DOCX or TXT). Within a minute every section below
   is filled in: target titles, places, skills, employers to watch, things to
   exclude, application answers.
4. **Read through it.** Fix anything that is wrong and press **Save**. If a
   required detail is missing (say, no email on your resume), the page tells
   you what to add before it saves.

## 5. Give GitHub your settings

Save the two IDs you put in `dashboard/wrangler.toml` to your repository:

```bash
git add dashboard/wrangler.toml
git commit -m "Point the dashboard at my Cloudflare account"
git push
```

Then give GitHub your secrets. Run these inside the project folder, so they
go to your repository. Each command asks you to paste a value:

```bash
gh secret set GEMINI_API_KEY      # your Gemini key
gh secret set DASH_URL            # your dashboard address, e.g. https://job-agent-candidate.yourname.workers.dev
gh secret set DASH_TOKEN          # your dashboard password
gh secret set SMTP_USER           # the Gmail address that sends
gh secret set SMTP_PASS           # its 16-letter app password
gh secret set SMTP_TO             # where you want the email (can be the same address)
gh secret set GROQ_API_KEY        # optional: your Groq key (see step 2)
```

If you use Groq, it is set in **both** places: here for the nightly scoring,
and on Cloudflare (step 3) for the profile page.

## 6. Start it

On GitHub, open your repository → **Actions**. If GitHub asks, press
**I understand my workflows, go ahead and enable them**. If a workflow below
shows as disabled, open it and press **Enable workflow**.

1. Choose **Weekly company discovery** → **Run workflow**. This finds the job
   boards of the employers listed on your profile page. It takes 10–20 minutes.
2. When it finishes, choose **Nightly job discovery** → **Run workflow**. The
   first run takes longest (up to an hour) because it reads every posting once.
   When it is done, your first email arrives and the dashboard fills up.

From then on it runs by itself every night at 01:37 UTC, and the company
search runs every Saturday. To change the time, edit the two `cron:` lines in
`.github/workflows/discover.yml` (times are UTC).

## 7. Optional: fill application forms faster

The Chrome extension types your details into application forms. It never
presses Submit, and it cannot attach your resume (browsers do not allow it),
so you attach that yourself.

```bash
npm run build:ext
```

In Chrome, open `chrome://extensions`, turn on **Developer mode**, press
**Load unpacked** and pick the `extension` folder. In the extension's options,
paste your dashboard address and password and press **Save and test**.

---

## Every day

- **Read the morning email.** Each role has a fit score, a verdict, the main
  gap, and whether the posting says it sponsors visas. Two flags are worth
  acting on at once: **NO sponsorship** when you need a visa (skip it), and
  **level: above** (probably too senior).
- **Use the dashboard** to mark roles *Applied*, *Interviewing*, *Offer*,
  *Rejected* or *Not for me*. Marked roles stop appearing in the email. Roles
  you never touch are cleared from the inbox after 14 days.

## Changing what you're looking for

Open `/config`, edit the expectations (or upload a new resume), press
**Parse again**, check the result, **Save**. The next nightly run uses it, and
nothing else needs doing. You can also edit any field directly, such as
titles, places or excluded words.

To track a new set of employers straight away, run **Weekly company
discovery** by hand again.

## If something goes wrong

| What you see | What to do |
|---|---|
| `npm run dash` says the account ID is a placeholder | Do step 3's `whoami` and paste your Account ID into `dashboard/wrangler.toml`. |
| `npm run dash` says the logged-in user cannot see the account | You are logged in to someone else's Cloudflare. Run `npm run dash -- logout`, then `login` as yourself. |
| `deploy:dash` says "You need to register a workers.dev subdomain" and stops | It never asked you to choose one: that happens when the command isn't run in a terminal you can type into. Run `npm run deploy:dash` in an ordinary terminal and answer **y**. Or, in the Cloudflare dashboard, open **Workers & Pages**, set the **Subdomain** there, then deploy again. |
| The dashboard address shows a security or connection error right after deploying | The new subdomain's certificate is still being issued. Wait a few minutes and reload. |
| Profile page: "Parse failed: gemini 429" or "503" | Gemini's free tier is busy or used up for today. Wait (a few minutes, or until tomorrow) and press **Parse again**. With a Groq key on Cloudflare, text re-parses fall back to Groq automatically; a PDF still needs Gemini, so upload the resume as DOCX or TXT instead. |
| Profile page: "the Groq backup has used its free per-minute allowance" | Wait a minute and press **Parse again**. |
| Profile page note: "Read by the Groq backup" | It worked, using Groq. Check the result carefully; press **Parse again** later if you want Gemini to read it. |
| Email arrives but few or no roles have a fit score | Gemini's free tier was busy during scoring. Add a Groq key (step 2, then `gh secret set GROQ_API_KEY`). Unscored roles are scored on a later night either way. |
| Nightly log shows `groq 404: model does not exist` | Groq retired the model. Pick a current one at <https://console.groq.com/docs/models> and add it as a GitHub secret named `GROQ_MODEL`, plus a matching `GROQ_MODEL: ${{ secrets.GROQ_MODEL }}` line under the scoring step in `.github/workflows/discover.yml`. |
| Profile page: "no LLM configured" | Run `npm run dash -- secret put GEMINI_API_KEY` again, then `npm run deploy:dash`. |
| Profile page rejects the password | It must exactly match the `DASH_TOKEN` you set in step 3. |
| No email arrives | No email usually means nothing new. Check **Actions** to see whether the nightly run succeeded. If a step failed, open it to read the error. |
| Email step fails with "Username and Password not accepted" | `SMTP_PASS` must be the 16-letter **app password**, and `SMTP_USER` must be the account that created it. |
| The shortlist looks off-target | Fix the titles, places and exclusions on `/config`. These, plus your resume, drive the ranking. |

## Privacy

- Your resume and profile live in your Cloudflare dashboard, behind your
  password. GitHub gets a copy only while a run is working, and deletes it at
  the end.
- Your resume and the shortlisted postings are sent to Google's Gemini so the
  AI can read them. If you add a Groq key, the same may go to Groq instead
  whenever Gemini is busy: your resume text and expectations when the profile
  page reads them, and a short summary of you, your expectations, the first
  4,000 characters of your resume and each posting during nightly scoring.
- The agent reads company career boards through their public interfaces. It
  never scrapes LinkedIn, Indeed or other job boards that forbid automation,
  and it respects every site's robots.txt.
