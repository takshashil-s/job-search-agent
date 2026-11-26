/**
 * Runs in the page. Reads every control's label, resolves a value, fills it,
 * and outlines what it touched.
 *
 * IT NEVER SUBMITS and never clicks anything. The last action is always
 * yours.
 *
 * Depends on resolver.generated.js having run first, which supplies
 * matchAlias, chooseOption, readLabel, normLabel and the phrasing helpers.
 */
(() => {
  const GREEN = '#1a7f37';   // known value, from your profile
  const ORANGE = '#e07b00';  // written by the LLM — review these first

  const outline = (el, colour) => {
    el.style.outline = `2px solid ${colour}`;
    el.style.outlineOffset = '1px';
  };

  /** A stable way to point back at one element from the service worker. */
  const mark = (el, i) => {
    const id = `ja-${i}`;
    el.setAttribute('data-ja-mark', id);
    return id;
  };

  window.__jobAgentFillOne = (markId, value) => {
    const el = document.querySelector(`[data-ja-mark="${markId}"]`);
    if (!el) return false;
    el.focus();
    el.value = value;
    // React and friends listen for these; setting .value alone is ignored.
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    outline(el, ORANGE);
    return true;
  };

  window.__jobAgentFill = (values, bank) => {
    const controls = [...document.querySelectorAll(
      'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=file]), select, textarea')];

    let filled = 0;
    const unknown = [];

    controls.forEach((el, i) => {
      const label = readLabel(el);
      if (!label) return;
      if (el.value) return;                      // never overwrite your own typing

      const key = matchAlias(label);
      let value = key ? (values[key] ?? '') : '';

      if (key === 'needsSponsorship' && isAlreadyAuthorisedPhrasing(label)) {
        value = value === 'Yes' ? 'No' : value === 'No' ? 'Yes' : value;
      }
      if (key === 'workAuthorization' && isYesNoPhrasing(label)) {
        value = authorisedForLabel(label, values.authorizedCountries || [])
          ?? (values.needsSponsorship === 'Yes' ? 'No' : 'Yes');
      }

      // Then the shared answer bank, so a question answered once anywhere is
      // answered everywhere.
      if (!value) value = bank[normLabel(label)] || '';

      if (!value) {
        // Leave it for the LLM pass, but only if it is a free-text field:
        // guessing a dropdown submits a wrong answer silently.
        if (el.tagName.toLowerCase() !== 'select') {
          unknown.push({ label, mark: mark(el, i) });
        }
        return;
      }

      if (el.tagName.toLowerCase() === 'select') {
        const options = [...el.options].map((o) => o.label || o.text);
        const pick = chooseOption(value, options);
        if (!pick) return;                       // no close option: leave it alone
        const idx = options.indexOf(pick);
        el.selectedIndex = idx;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        el.focus();
        el.value = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      outline(el, GREEN);
      filled++;
    });

    // File inputs are reported, not filled: a browser will not let a script
    // attach a file, and faking it is not possible. You attach the resume.
    const files = [...document.querySelectorAll('input[type=file]')];
    for (const f of files) outline(f, ORANGE);

    return {
      filled,
      unknown,
      files: files.length,
      pageTitle: document.title.slice(0, 200),
    };
  };
})();
