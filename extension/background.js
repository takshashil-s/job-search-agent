/**
 * Service worker: fetches credentials and data, then injects the filler.
 *
 * All network calls happen here rather than in the content script. The
 * extension holds host_permissions for the dashboard origin, so fetches from
 * this context bypass CORS; the same fetch from a page context would be
 * blocked by the ATS site's origin policy.
 *
 * The pill is injected on page load and on single-page navigation; the
 * toolbar icon runs a prefill directly. Nothing is sent anywhere until you
 * actually ask for a fill.
 */

/**
 * Report rejections that nothing else caught.
 *
 * Chrome attributes a rejection from a detached callback to
 * "background.js:0 (anonymous function)" — no line, no stack, no context.
 * That is close to useless when the extension log is the only window into
 * what the service worker is doing, so anything that escapes is tagged and
 * printed with its reason here.
 */
self.addEventListener('unhandledrejection', (ev) => {
  const why = ev.reason && (ev.reason.message || ev.reason);
  // A closed tab is routine, not a fault: the user navigated away.
  if (/No tab with id|No frame with id|Receiving end does not exist/i.test(String(why))) {
    console.debug('[job-agent] ignored (tab closed):', String(why));
    ev.preventDefault();
    return;
  }
  console.error('[job-agent] unhandled rejection:', why, ev.reason?.stack || '');
});

const badge = (tabId, text, colour) => {
  // Every one of these can reject with "No tab with id" if the tab closed
  // first — and the clear fires six seconds later, by which time closing the
  // tab is entirely normal. Unhandled, they surface as errors in the
  // extension log for something that is not a fault at all.
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: colour }).catch(() => {});
  if (text) {
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
    }, 6000);
  }
};

async function config() {
  const { dashUrl, dashToken } = await chrome.storage.sync.get(['dashUrl', 'dashToken']);
  if (!dashUrl || !dashToken) throw new Error('not configured');
  return { dashUrl: dashUrl.replace(/\/$/, ''), dashToken };
}

const api = async ({ dashUrl, dashToken }, path, init = {}) => {
  const r = await fetch(`${dashUrl}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${dashToken}`, ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error(`${path} -> ${r.status}`);
  return r.json();
};

/**
 * Pages no extension may touch, whatever permissions it holds.
 * Clicking the icon on one of these is the likeliest innocent explanation
 * for "nothing happened", so it gets its own message.
 */
const BLOCKED_SCHEME = /^(chrome|edge|about|devtools|view-source|chrome-extension):/i;

/**
 * Inject the pill on page load, rather than relying on the declarative
 * content_scripts entry.
 *
 * Evidence-led: clicking the toolbar icon runs executeScript successfully on
 * these same pages, which proves the host permission is real. The declarative
 * content script, meanwhile, has never run once — and the usual cause
 * (Chrome's "Site access: on click", which blocks auto-injection while
 * leaving activeTab working) is invisible from inside the page.
 *
 * Doing it here uses the path known to work. floating.js guards against
 * double injection, so if the declarative entry ever does fire, nothing
 * breaks.
 */
const PILL_FILES = ['resolver.generated.js', 'inject.js', 'floating.js'];

/**
 * Inject the main frame FIRST, on its own.
 *
 * `executeScript` with `allFrames: true` rejects the entire call if any one
 * frame refuses — and these pages carry a reCAPTCHA iframe and a couple of
 * about:blank frames that always refuse. The main frame was being taken down
 * with them, so the pill never appeared while the identical single-frame
 * call in the diagnostic succeeded. That asymmetry was the whole bug.
 *
 * Subframes are then attempted separately, and allowed to fail.
 */
async function injectPill(tabId, url) {
  if (!url || !/^https:/i.test(url)) return;

  // Not the dashboard. It is not a form to fill, and its verdict chips say
  // "worth applying" and "No sponsorship" — enough application vocabulary to
  // trip the pill's own detection and offer to prefill a tracker.
  try {
    const { dashUrl } = await chrome.storage.sync.get(['dashUrl']);
    if (dashUrl && url.startsWith(dashUrl.replace(/\/+$/, ''))) return;
  } catch { /* no setting yet; carry on */ }

  try {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: PILL_FILES,
    });
  } catch (e) {
    console.debug('[job-agent] main-frame injection failed:', url, e.message);
    return;
  }

  // Best effort: some ATS platforms host the form in an iframe. A refusal
  // here must not affect the main frame, which is already done.
  try {
    const frames = await chrome.webNavigation?.getAllFrames?.({ tabId }) ?? [];
    for (const f of frames) {
      if (f.frameId === 0 || !/^https:/i.test(f.url || '')) continue;
      chrome.scripting.executeScript({ target: { tabId, frameIds: [f.frameId] }, files: PILL_FILES })
        .catch(() => { /* cross-origin frames routinely refuse */ });
    }
  } catch { /* webNavigation not granted; the main frame covers most sites */ }
}

// `status: complete` alone misses single-page navigations: clicking "Apply"
// on Ashby or Greenhouse swaps to the form without a page load, so no
// complete ever fires and the pill never arrives. A url change is the signal
// that actually matters. floating.js guards against double injection.
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === 'complete' || info.url) {
    injectPill(tabId, info.url || tab.url).catch(() => {});
  }
});

/**
 * Inject into tabs that are already open.
 *
 * Reloading an unpacked extension does not touch existing tabs, so the pill
 * only ever appeared after a manual page refresh — which is an easy step to
 * forget and looks exactly like the feature being broken.
 */
async function injectEverywhere() {
  try {
    for (const t of await chrome.tabs.query({ url: 'https://*/*' })) {
      if (t.id) injectPill(t.id, t.url).catch(() => {});
    }
  } catch (e) {
    console.debug('[job-agent] startup sweep failed:', e.message);
  }
}
chrome.runtime.onInstalled.addListener(injectEverywhere);
chrome.runtime.onStartup.addListener(injectEverywhere);
injectEverywhere();

/**
 * Message handlers for the floating button.
 *
 * The content script cannot call the dashboard directly — the page's origin
 * policy would block it — so every network call is proxied through here,
 * where host_permissions apply.
 */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      const cfg = await config();
      if (msg.type === 'getData') {
        const [{ values }, { answers }] = await Promise.all([
          api(cfg, '/api/profile'),
          api(cfg, '/api/answers'),
        ]);
        sendResponse({
          values,
          bank: Object.fromEntries((answers || []).map((a) => [a.question, a.answer])),
        });
      } else if (msg.type === 'ask') {
        const { answer } = await api(cfg, '/api/answer', {
          method: 'POST',
          body: JSON.stringify({ question: msg.question, context: msg.context }),
        });
        sendResponse({ answer });
      } else {
        sendResponse({ error: `unknown message ${msg.type}` });
      }
    } catch (e) {
      sendResponse({ error: String(e.message || e) });
    }
  })();
  return true;   // keep the channel open for the async reply
});

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  if (!tab.url || BLOCKED_SCHEME.test(tab.url)) {
    badge(tab.id, 'N/A', '#9a6700');
    console.warn('[job-agent] cannot run on this page:', tab.url);
    return;
  }
  if (!/^https:/i.test(tab.url)) {
    badge(tab.id, 'N/A', '#9a6700');
    console.warn('[job-agent] only https pages are permitted:', tab.url);
    return;
  }

  let cfg;
  try {
    cfg = await config();
  } catch {
    badge(tab.id, 'SET', '#cf222e');
    chrome.runtime.openOptionsPage();
    return;
  }

  try {
    badge(tab.id, '…', '#0969da');
    const [{ values }, { answers }] = await Promise.all([
      api(cfg, '/api/profile'),
      api(cfg, '/api/answers'),
    ]);
    if (!values) {
      badge(tab.id, 'ERR', '#cf222e');
      chrome.scripting.executeScript({ target: { tabId: tab.id },
        func: () => alert('No profile on the dashboard yet. Run `npm run sync` first.') })
        .catch(() => {});   // the tab may be gone; the message is best effort
      return;
    }

    // The resolver first, then the injector that uses it. Both are classic
    // scripts; the generated bundle exists because an injected script cannot
    // import ES modules.
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['resolver.generated.js', 'inject.js'],
    });

    const bank = Object.fromEntries((answers || []).map((a) => [a.question, a.answer]));
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (v, b) => window.__jobAgentFill(v, b),
      args: [values, bank],
    });

    badge(tab.id, String(result?.filled ?? 0), result?.filled ? '#1a7f37' : '#9a6700');

    // Questions the deterministic layer could not answer go to the Worker,
    // which holds the LLM key. Done after the first pass so the obvious
    // fields are already filled while this runs.
    for (const q of (result?.unknown || []).slice(0, 8)) {
      try {
        const { answer } = await api(cfg, '/api/answer', {
          method: 'POST',
          body: JSON.stringify({ question: q.label, context: result.pageTitle }),
        });
        if (!answer) continue;
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (sel, val) => window.__jobAgentFillOne(sel, val),
          args: [q.mark, answer],
        });
      } catch { /* one failed question must not stop the rest */ }
    }
  } catch (e) {
    badge(tab.id, 'ERR', '#cf222e');
    chrome.scripting.executeScript({ target: { tabId: tab.id },
      func: (m) => alert(`Prefill failed: ${m}`), args: [String(e.message || e)] })
      .catch(() => {});   // reporting a failure must not itself throw
  }
});
