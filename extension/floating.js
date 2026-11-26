/**
 * Floating prefill button.
 *
 * Runs on every https page, but shows nothing unless the page actually looks
 * like an application form. A button that appears on news sites and inboxes
 * gets dismissed once and ignored forever, so the detection below is
 * deliberately conservative.
 *
 * The UI lives in a shadow root: the host page's CSS cannot reach into it,
 * and ours cannot leak out and disturb the form being filled.
 */
(() => {
  if (window.__jobAgentPill) return;          // survive a double injection
  window.__jobAgentPill = true;

  // A DOM marker, because `window` in a content script is the isolated world:
  // nothing set on it is visible to the page, to devtools' default context,
  // or to a test harness. The attribute is shared, so it is the only honest
  // way to answer "did the content script run at all?".
  document.documentElement.setAttribute('data-job-agent', 'loaded');

  const DISMISS_KEY = `jobagent_hide_${location.host}`;

  /**
   * Several ATS platforms render the form inside an iframe, so this runs in
   * every frame. Tiny frames (trackers, ad slots, widgets) must not sprout a
   * pill, so a subframe has to be big enough to actually hold a form.
   */
  function frameIsPlausible() {
    if (window.top === window.self) return true;
    return window.innerWidth >= 320 && window.innerHeight >= 320;
  }

  /** Does this page look like somewhere you would apply? */
  function looksLikeApplication() {
    if (!frameIsPlausible()) return false;

    const controls = document.querySelectorAll(
      'input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea');
    if (controls.length < 4) return false;

    // A search box and a newsletter signup also clear four fields, so require
    // the vocabulary of an application form.
    const text = (document.body.innerText || '').slice(0, 8000).toLowerCase();
    const signals = ['resume', 'cv', 'cover letter', 'first name', 'last name',
      'apply', 'application', 'work authorization', 'sponsorship'];
    const hits = signals.filter((s) => text.includes(s)).length;
    return hits >= 3;
  }

  /**
   * Bottom-right by default. Configurable because every corner collides with
   * something on some site — sticky headers and cookie banners top, chat
   * widgets and "Apply" bars bottom — and a button hidden under a header is
   * indistinguishable from one that never appeared.
   */
  const CORNERS = {
    'top-right': 'top:18px;right:18px',
    'top-left': 'top:18px;left:18px',
    'bottom-right': 'bottom:18px;right:18px',
    'bottom-left': 'bottom:18px;left:18px',
  };

  function mount(corner) {
    const host = document.createElement('div');
    host.id = 'job-agent-pill';
    host.style.cssText =
      `position:fixed;${CORNERS[corner] || CORNERS['bottom-right']};z-index:2147483647`;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host{all:initial}
        .wrap{display:flex;align-items:center;gap:6px;
          font:500 13px/1 ui-sans-serif,-apple-system,"Segoe UI",sans-serif}
        button{font:inherit;border:0;cursor:pointer;border-radius:999px;
          padding:10px 16px;background:#0b62d6;color:#fff;
          box-shadow:0 2px 10px rgba(16,24,40,.22)}
        button:hover{background:#0a56bb}
        button[disabled]{opacity:.65;cursor:default}
        .x{background:rgba(120,120,120,.25);color:#333;padding:8px 10px;font-size:12px}
        .x:hover{background:rgba(120,120,120,.4)}
        .msg{background:#111820;color:#fff;border-radius:8px;padding:8px 12px;
          max-width:260px;box-shadow:0 2px 10px rgba(16,24,40,.22)}
        @media(prefers-color-scheme:dark){ .x{color:#eee} }
      </style>
      <div class="wrap">
        <button class="x" title="Hide on this site">&times;</button>
        <button class="go">Prefill</button>
      </div>`;
    document.documentElement.appendChild(host);

    const go = root.querySelector('.go');
    const wrap = root.querySelector('.wrap');

    root.querySelector('.x').onclick = () => {
      try { localStorage.setItem(DISMISS_KEY, '1'); } catch (e) { /* private mode */ }
      host.remove();
    };

    const say = (text) => {
      wrap.innerHTML = `<div class="msg">${text}</div>`;
      setTimeout(() => host.remove(), 6000);
    };

    go.onclick = async () => {
      go.disabled = true;
      go.textContent = 'Filling…';
      try {
        const data = await chrome.runtime.sendMessage({ type: 'getData' });
        if (!data || data.error) return say(data?.error || 'Could not reach the dashboard.');
        if (!data.values) return say('No profile on the dashboard — run <b>npm run sync</b>.');

        const result = window.__jobAgentFill(data.values, data.bank || {});

        // Unknown free-text questions go to the Worker, which holds the key.
        let byLLM = 0;
        for (const q of (result.unknown || []).slice(0, 8)) {
          const r = await chrome.runtime.sendMessage({
            type: 'ask', question: q.label, context: document.title.slice(0, 200),
          });
          if (r?.answer && window.__jobAgentFillOne(q.mark, r.answer)) byLLM++;
        }

        say(`Filled ${result.filled + byLLM} field${result.filled + byLLM === 1 ? '' : 's'}`
          + (byLLM ? `, ${byLLM} by AI (orange)` : '')
          + (result.files ? `. Attach your resume yourself.` : '')
          + ' Nothing submitted.');
      } catch (e) {
        say(`Failed: ${e.message}`);
      }
    };
  }

  try { if (localStorage.getItem(DISMISS_KEY)) return; } catch (e) { /* ignore */ }

  // Many ATS forms render after load, so check again a few times rather than
  // deciding once on a page that is still empty.
  let corner = 'bottom-right';
  try {
    chrome.storage.sync.get(['pillCorner'], (s) => {
      if (s && s.pillCorner) corner = s.pillCorner;
    });
  } catch (e) { /* storage unavailable; the default stands */ }

  /**
   * Keep the pill on the page.
   *
   * Mounting once is not enough. These are React and similar apps: a
   * re-render can reclaim documentElement's children and take the pill with
   * it, which showed up as "appears for a second, then goes" and as different
   * behaviour on different sites. A single-page route change also swaps the
   * whole form without a page load, so the pill must be able to appear later
   * on a page where it was correctly absent at first.
   */
  function keepAlive() {
    let lastUrl = location.href;

    const sync = () => {
      // An SPA navigation is a fresh page as far as we are concerned.
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        const stale = document.getElementById('job-agent-pill');
        if (stale) stale.remove();
      }
      if (document.getElementById('job-agent-pill')) return;
      try { if (localStorage.getItem(DISMISS_KEY)) return; } catch (e) { /* ignore */ }
      if (looksLikeApplication()) mount(corner);
    };

    // Re-check when the page mutates, but coalesce: these forms fire
    // thousands of mutations and re-running detection on each would be a
    // visible performance cost on the page being applied to.
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      setTimeout(() => { queued = false; sync(); }, 400);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });

    // A slow backstop, for changes no mutation reports (CSS-driven reveals).
    setInterval(sync, 3000);
    sync();
  }

  let tries = 0;
  const check = () => {
    if (document.getElementById('job-agent-pill')) return keepAlive();
    if (looksLikeApplication()) { mount(corner); return keepAlive(); }
    if (++tries < 6) return setTimeout(check, 1200);
    keepAlive();   // nothing yet; watch in case the form arrives later
  };
  check();
})();
