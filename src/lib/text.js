const NAMED = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', rsquo:'’',
  lsquo:'‘', ldquo:'“', rdquo:'”', mdash:'—', ndash:'–', hellip:'…' };

export function decodeEntities(s = '') {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
}

/**
 * Greenhouse returns entity-encoded HTML, so decode runs twice: once to reveal
 * the tags, once to resolve entities that were nested inside them.
 */
export function stripHtml(s = '') {
  if (!s) return '';
  return decodeEntities(
    decodeEntities(s)
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|br)\s*>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t ]+/g, ' ')
    // Trim each line BEFORE collapsing blank runs. Stripping a <p> tag leaves
    // a space behind on the otherwise-empty line, so the \n{3,} rule was
    // looking at "\n \n \n" and matching nothing: blank runs survived intact.
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
