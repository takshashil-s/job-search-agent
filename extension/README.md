# Job Agent Prefill — Chrome extension

Fills an application form **in the tab you are already on**, using your real
browser session. No separate window, no terminal.

## Install

1. `chrome://extensions` → turn on **Developer mode**
2. **Load unpacked** → select this `extension/` folder
3. Click the extension's **Details → Extension options**
4. Paste your dashboard URL and `DASH_TOKEN`, press **Save and test**

## Permissions

**Why it asks for access to all `https://` sites:** job applications live on
thousands of different domains (every company's Workday, Greenhouse, Lever or
own careers site), so there is no fixed list to ask for. The manifest requests
`https://*/*` so the floating **Prefill** button can appear on any
application form. It reads only that page's field labels and visible text,
never fills or sends anything until you click Prefill, and never submits. See
[What this costs in privacy](#what-this-costs-in-privacy) for how to drop the
always-on part.

Chrome may still hold that access back ("On click", see below). In that case
it asks for each job site the first time you prefill there. Accept it and the
extension never asks again for that domain. If the badge shows **NO**, the
prompt was dismissed: click the icon again and accept.

## Use

> **If the floating button never appears, check Site access first.**
> `chrome://extensions` → Job Agent Prefill → **Details** → **Site access**.
> Chrome defaults broad host permissions to **"On click"**, which stops
> content scripts auto-injecting — the toolbar icon still works, so the
> extension looks healthy while the pill never shows. Set it to
> **"On all sites"**.
>
> **After reloading the extension you must also reload the job page.**
> Content scripts inject on page load only; Chrome never pushes them into
> tabs that are already open. This is the usual reason the button is missing.

**Floating button.** On a page that looks like an application form, a
**Prefill** pill appears top-right (configurable in Options → Floating
button; every corner collides with something on some site). Click it; the toolbar icon still works
too. The **×** hides it for that site permanently.

It only appears when the page has four or more fields *and* at least three
application words ("resume", "cover letter", "work authorization"…). A search
box and a newsletter signup both clear four fields, so the word check is what
keeps it off ordinary pages.

ATS forms often render after load, so it re-checks for about seven seconds,
then keeps watching. A React re-render can reclaim the page's DOM and take
the pill with it — which looked like "appears for a second, then goes", and
like different behaviour on different sites — so it re-mounts itself when
removed, and reappears after a single-page route change swaps the form.

### What this costs in privacy

The floating button needs a content script on every https page. It reads the
page's own field labels and visible text to decide whether to appear, and
**sends nothing anywhere** unless you click Prefill. Only then does your
profile come down and unanswered questions go up. If you would rather not
have a script on every site, delete `content_scripts` from
`manifest.json` — the toolbar icon keeps working.

## Saved answers

**Options → Saved answers** lists every question the extension can answer
without the AI, and lets you add your own. Useful for the questions no alias
covers: "How many years of people management?", "Why this company?".

Answers the AI writes are added automatically, so each novel question costs
one call for its lifetime. The bank lives in D1, so it is shared with every
machine you install the extension on.

Questions are matched on normalised text — paste the label as it appears on
the form and the extension handles the rest.

## Use

Open a job application, click the toolbar icon. The badge shows how many
fields were filled.

- **Green outline** — a known value from your profile
- **Orange outline** — written by the LLM, or a file input you must attach
  yourself

**It never submits, and never clicks anything.** Browsers also forbid scripts
from attaching files, so the resume is outlined for you to attach.

## If the options page does nothing

The page must be opened **through Chrome**, not by opening the file:

  chrome://extensions → Job Agent Prefill → Details → Extension options

Opened any other way the `chrome.*` APIs do not exist. The page now says so
rather than failing silently.

After editing any file here, press **Reload** on the extension card — Chrome
keeps the old copy until you do.

To see errors: on the extension card, **Inspect views: service worker** for
background errors, or right-click the options page → Inspect.

Anything the service worker logs is prefixed `[job-agent]`. A bare
`background.js:0 (anonymous function)` with no prefix is Chrome's
attribution for a rejection in a detached callback — those are now caught and
labelled, and the routine ones (a tab closing mid-call) are downgraded to
debug rather than reported as errors.

## How it gets your data

Nothing is stored in the extension but the URL and token. On each click it
fetches your profile values and the shared answer bank from your Worker, and
sends unanswered questions to `/api/answer`, which holds the Gemini key as a
server secret. Run `npm run sync` to push changes.

## Keeping the resolver in step

`resolver.generated.js` is generated from `src/lib/formfill.js` and
`src/lib/label.js` — never edit it:

```bash
npm run build:ext
```

Those files carry bug history (the 60-character alias cap, the sponsorship
inversion, the label extractor) that a hand-made second copy would lose.
