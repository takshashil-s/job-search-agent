/**
 * Options page.
 *
 * The click handler is attached FIRST, before anything that can throw. The
 * original version read chrome.storage at the top level, so any failure there
 * (most commonly: the page opened as a file:// URL instead of through
 * chrome://extensions, where the chrome.* APIs do not exist) left the button
 * unwired and the page silently inert.
 */
const $ = (id) => document.getElementById(id);

function show(text, cls) {
  const msg = $('msg');
  msg.className = cls || '';
  msg.textContent = text;
}

const hasChromeApis = typeof chrome !== 'undefined'
  && chrome.storage && chrome.storage.sync;

// --- handler first, so it exists even if everything below fails ------------
$('save').onclick = async () => {
  const dashUrl = $('url').value.trim().replace(/\/+$/, '');
  const dashToken = $('tok').value.trim();

  if (!dashUrl || !dashToken) return show('Enter both the URL and the token.', 'err');
  if (!/^https?:\/\//i.test(dashUrl)) return show('URL must start with https://', 'err');
  if (!hasChromeApis) {
    return show('Chrome extension APIs are unavailable. Open this page via '
      + 'chrome://extensions → Details → Extension options, not by opening the file.', 'err');
  }

  show('Testing…');
  try {
    // Prove the credentials work now, rather than failing on a form later.
    const r = await fetch(`${dashUrl}/api/profile`, {
      headers: { authorization: `Bearer ${dashToken}` },
    });
    if (r.status === 401) return show('Token rejected by the dashboard.', 'err');
    if (!r.ok) return show(`Dashboard returned HTTP ${r.status}.`, 'err');

    const { values } = await r.json();
    await chrome.storage.sync.set({ dashUrl, dashToken });
    show(values
      ? `Saved. Profile loaded for ${values.name || 'your profile'}.`
      : 'Saved, but no profile on the dashboard yet — run `npm run sync` first.', 'ok');
  } catch (e) {
    // A blocked request reaches here as a bare TypeError with no detail, so
    // name the usual cause rather than printing "Failed to fetch".
    show(`Could not reach the dashboard: ${e.message}. `
      + 'Check the URL, and that host_permissions in manifest.json matches it.', 'err');
  }
};

$('tok').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('save').click(); });

// --- then restore saved values, guarded ------------------------------------
if (!hasChromeApis) {
  show('Chrome extension APIs are unavailable. Open this page via '
    + 'chrome://extensions → Details → Extension options.', 'err');
} else {
  try {
    chrome.storage.sync.get(['dashUrl', 'dashToken'], (s) => {
      if (chrome.runtime.lastError) return;
      $('url').value = (s && s.dashUrl) || '';
      $('tok').value = (s && s.dashToken) || '';
    });
  } catch (e) {
    show(`Could not read saved settings: ${e.message}`, 'err');
  }
}

/* ---------------------------------------------------------------- diagnostics
 * Three rounds of "it doesn't work" with no usable detail. This checks every
 * link in the chain and prints a report that can be pasted back verbatim.
 */
$('diag').onclick = async () => {
  const out = $('out');
  out.hidden = false;
  const lines = [];
  const add = (ok, label, detail) =>
    lines.push(`${ok === null ? '·' : ok ? 'OK  ' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);

  try {
    const m = chrome.runtime.getManifest();
    add(true, 'manifest', `v${m.version}, host_permissions: ${(m.host_permissions || []).join(', ')}`);
  } catch (e) { add(false, 'manifest', e.message); }

  add(Boolean(chrome?.storage?.sync), 'chrome.storage');
  add(Boolean(chrome?.scripting), 'chrome.scripting');

  let cfg = {};
  try {
    cfg = await chrome.storage.sync.get(['dashUrl', 'dashToken']);
    add(Boolean(cfg.dashUrl && cfg.dashToken), 'saved settings',
      cfg.dashUrl ? `${cfg.dashUrl}, token ${cfg.dashToken ? cfg.dashToken.length + ' chars' : 'MISSING'}` : 'nothing saved');
  } catch (e) { add(false, 'saved settings', e.message); }

  if (cfg.dashUrl && cfg.dashToken) {
    const h = { authorization: `Bearer ${cfg.dashToken}` };
    for (const path of ['/api/profile', '/api/answers']) {
      try {
        const r = await fetch(cfg.dashUrl.replace(/\/+$/, '') + path, { headers: h });
        const body = await r.json().catch(() => ({}));
        add(r.ok, `GET ${path}`, r.ok
          ? (path === '/api/profile'
              ? (body.values ? `${Object.keys(body.values).length} fields` : 'NO PROFILE — run `npm run sync`')
              : `${(body.answers || []).length} banked`)
          : `HTTP ${r.status}`);
      } catch (e) { add(false, `GET ${path}`, e.message); }
    }
  }

  // The step that has actually been failing: injecting into the active tab.
  try {
    const tab = await targetTab();
    add(Boolean(tab), 'target tab', tab ? tab.url.slice(0, 70) : 'no https tab open — open a job page first');
    if (tab?.id && /^https:/i.test(tab.url || '')) {
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => ({ title: document.title, fields: document.querySelectorAll('input,select,textarea').length }),
        });
        add(true, 'inject into active tab', `${result.fields} fields on "${result.title.slice(0, 40)}"`);
      } catch (e) { add(false, 'inject into active tab', e.message); }
    } else {
      add(null, 'inject into active tab', 'skipped — active tab is not an https page');
    }
  } catch (e) { add(false, 'active tab', e.message); }

  // One handler, one write. These were two click listeners: the second
  // appended its lines, the first assigned, and the first finished later
  // because of its network calls — so it silently clobbered the floating
  // button section, the one part worth reading.
  await floatingDiag(lines);
  out.textContent = lines.join('\n');
};

/* ------------------------------------------------------------- saved answers
 * Stored in D1 via the Worker, not in the extension: the same bank then
 * serves this extension on any machine, and CI.
 */
async function bankApi(path, init) {
  const { dashUrl, dashToken } = await chrome.storage.sync.get(['dashUrl', 'dashToken']);
  if (!dashUrl || !dashToken) throw new Error('save your dashboard settings first');
  const r = await fetch(dashUrl.replace(/\/+$/, '') + path, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${dashToken}`, ...(init?.headers) },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function renderBank() {
  const box = $('bank');
  try {
    const { answers } = await bankApi('/api/answers');
    box.innerHTML = (answers || []).length
      ? '<table style="width:100%;border-collapse:collapse;font-size:13px">'
        + answers.map((a) => `<tr>
            <td style="padding:5px 8px 5px 0;vertical-align:top;color:#59636e">${esc(a.question)}</td>
            <td style="padding:5px 0;vertical-align:top"><b>${esc(a.answer)}</b></td>
            <td style="padding:5px 0;text-align:right"><button data-q="${esc(a.question)}"
              style="background:none;border:0;color:#cf222e;cursor:pointer;font-size:12px">remove</button></td>
          </tr>`).join('')
        + '</table>'
      : '<p style="font-size:13px">Nothing saved yet. Answers the AI writes are stored here automatically.</p>';
    box.querySelectorAll('button[data-q]').forEach((b) => {
      b.onclick = async () => {
        // Emptying the answer is the delete path the Worker exposes.
        await bankApi('/api/answers', {
          method: 'POST',
          body: JSON.stringify({ question: b.dataset.q, answer: '', source: 'deleted' }),
        }).catch(() => {});
        renderBank();
      };
    });
  } catch (e) {
    box.innerHTML = `<p style="font-size:13px;color:#cf222e">Could not load: ${esc(e.message)}</p>`;
  }
}

$('add').onclick = async () => {
  const question = $('nq').value.trim();
  const answer = $('na').value.trim();
  const msg = $('bmsg');
  if (!question || !answer) { msg.className = 'err'; msg.textContent = 'Both fields are required.'; return; }
  try {
    await bankApi('/api/answers', {
      method: 'POST',
      // normLabel comes from resolver.generated.js: the key must match what
      // the filler computes from a form label, or the answer never fires.
      body: JSON.stringify({ question: normLabel(question), answer, source: 'manual' }),
    });
    $('nq').value = ''; $('na').value = '';
    msg.className = 'ok'; msg.textContent = 'Saved.';
    renderBank();
  } catch (e) { msg.className = 'err'; msg.textContent = `Failed: ${e.message}`; }
};

if (hasChromeApis) renderBank();


/** The options page is the active tab, so find the last https tab you used. */
async function targetTab() {
  const tabs = await chrome.tabs.query({});
  const https = tabs.filter((t) => /^https:/i.test(t.url || ''));
  if (!https.length) return null;
  // lastAccessed is newest-first when available; otherwise prefer an active
  // tab in another window, then simply the first.
  https.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return https.find((t) => t.active) || https[0];
}

/* -------------------------------------------------- why is there no button?
 * Runs the pill's own detection against the active tab, in every frame, and
 * reports the numbers it decided on.
 */
async function floatingDiag(lines) {
  try {
    const tab = await targetTab();
    if (!tab?.id || !/^https:/i.test(tab.url || '')) return;

    const frames = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },   // allFrames rejects wholesale if any frame refuses
      func: () => {
        const controls = document.querySelectorAll(
          'input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea');
        const text = (document.body?.innerText || '').slice(0, 8000).toLowerCase();
        const signals = ['resume', 'cv', 'cover letter', 'first name', 'last name',
          'apply', 'application', 'work authorization', 'sponsorship'];
        let dismissed = false;
        try { dismissed = Boolean(localStorage.getItem(`jobagent_hide_${location.host}`)); } catch (e) {}
        return {
          url: location.href.slice(0, 70),
          fields: controls.length,
          hits: signals.filter((s) => text.includes(s)),
          scriptRan: Boolean(window.__jobAgentPill),
          fillerReady: typeof window.__jobAgentFill === 'function',
          dismissed,
        };
      },
    });

    lines.push('', '--- floating button ---');
    for (const f of frames) {
      const r = f.result;
      if (!r) continue;
      const would = r.fields >= 4 && r.hits.length >= 3;
      lines.push(`frame ${f.frameId}: ${r.url}`);
      lines.push(`  fields=${r.fields} (need 4)  signals=${r.hits.length} (need 3)`);
      lines.push(`  matched: [${r.hits.join(', ') || 'none'}]`);
      lines.push(`  content script ran=${r.scriptRan}  filler loaded=${r.fillerReady}  dismissed=${r.dismissed}`);
      lines.push(`  -> ${would ? 'SHOULD show' : 'would NOT show'}`);
    }
    if (!frames.some((f) => f.result?.scriptRan)) {
      lines.push('  Forcing an injection now…');
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, frameIds: [0] },   // allFrames rejects wholesale if any frame refuses
          files: ['resolver.generated.js', 'inject.js', 'floating.js'],
        });
        const [{ result: after }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => ({
            marker: document.documentElement.getAttribute('data-job-agent'),
            pill: Boolean(document.getElementById('job-agent-pill')),
          }),
        });
        lines.push(`  forced inject -> marker=${after.marker || 'none'} pill=${after.pill}`);
        lines.push(after.pill
          ? '  => Injection works. The DECLARATIVE content script is blocked:'
          : '  => Injected but no pill: detection failed on this page.');
        if (after.pill) lines.push('     chrome://extensions -> Details -> Site access -> On all sites');
      } catch (e) {
        lines.push(`  forced inject FAILED: ${e.message}`);
      }
    }
    if (false) {
      lines.push('  NOTE: the content script has not run in any frame.');
      lines.push('        1. chrome://extensions -> Details -> Site access');
      lines.push('           must be "On all sites". Chrome defaults broad host');
      lines.push('           permissions to "On click", which blocks auto-injection');
      lines.push('           while leaving the toolbar icon working.');
      lines.push('        2. Then reload the page.');
      lines.push('        Reload the extension, then RELOAD THE PAGE — content');
      lines.push('        scripts only inject on page load, never into open tabs.');
    }
  } catch (e) {
    lines.push(`--- floating button --- FAILED: ${e.message}`);
  }
}

/* --------------------------------------------------------- button position */
if (hasChromeApis) {
  chrome.storage.sync.get(['pillCorner'], (s) => {
    $('corner').value = (s && s.pillCorner) || 'bottom-right';
  });
  $('corner').onchange = () => {
    chrome.storage.sync.set({ pillCorner: $('corner').value }, () => {
      const m = $('cmsg');
      m.className = 'ok';
      m.textContent = 'Saved. Reload any open job page to see it move.';
    });
  };
}
