/**
 * Read the label a human associates with a form control.
 *
 * Exported as a real function, NOT a string. Handed to the page as source
 * text it is evaluated as an *expression*, which yields a function object
 * rather than calling it — so every label came back empty and nothing was
 * ever filled. chrome.scripting.executeScript takes `func`, never a string.
 *
 * This runs inside the page, so it may only use browser globals.
 */
export function readLabel(el) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 160);

  // 1. <label for="id">
  if (el.id) {
    const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    const t = clean(l && l.innerText);
    if (t) return t;
  }

  // 2. wrapping <label>
  const wrap = el.closest('label');
  if (wrap) {
    const t = clean(wrap.innerText);
    if (t) return t;
  }

  // 3. aria-labelledby
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = clean(by.split(/\s+/)
      .map((id) => (document.getElementById(id) || {}).innerText || '').join(' '));
    if (t) return t;
  }

  // 4. explicit attributes
  for (const a of ['aria-label', 'placeholder', 'title']) {
    const t = clean(el.getAttribute(a));
    if (t) return t;
  }

  // 5. nearest label-ish text in the immediate group.
  //
  // Only two levels up. Walking four levels reached out of the field's own
  // group and pulled an unrelated label — a free-text textarea came back
  // labelled "First Name*", which would have typed a first name into it.
  // A control that needs more than two levels of context has no reliable
  // label, and guessing is worse than skipping.
  let n = el.parentElement;
  for (let i = 0; i < 2 && n; i++, n = n.parentElement) {
    const cand = n.querySelector('label,legend,.label');
    const t = clean(cand && cand.innerText);
    if (t) return t;
  }

  // 6. the name attribute, humanised, as a last resort
  const name = el.getAttribute('name') || '';
  if (name && !/^\d+$/.test(name)) {
    return clean(name.replace(/[_\-.\[\]]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2'));
  }
  return '';
}
