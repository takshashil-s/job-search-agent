/**
 * Government registers of employers licensed to sponsor work visas, and
 * matching a job board's company name against them. Pure: parsing and
 * matching only; src/sponsors.js does the downloading.
 *
 * Registers use legal names ("Monzo Bank Ltd", "Wise Payments Limited");
 * job boards use brands ("Monzo", "Wise"). Both sides are reduced to a core:
 * legal endings go, then trailing corporate words. "Wise Payments Limited"
 * becomes "wise"; "Wise Owl Care Ltd" stays "wise owl care", so it does not
 * match "Wise". A match is evidence, not proof: it adds a small ranking
 * bonus and never outweighs a posting that rules sponsorship out.
 */

/** Countries with a usable register, keyed as src/lib/match.js places them. */
export const REGISTER_COUNTRIES = ['uk', 'ireland', 'canada', 'netherlands', 'denmark'];

const LEGAL = new Set(['ltd', 'limited', 'plc', 'llp', 'lp', 'llc', 'inc', 'incorporated', 'corp', 'corporation',
  'co', 'company', 'ulc', 'gmbh', 'ag', 'bv', 'nv', 'aps', 'as', 'ab', 'oy', 'oyj', 'sa', 'sas', 'sarl', 'srl',
  'spa', 'pte', 'pty', 'dac', 'uc', 'clg', 'se', 'kg', 'branch', 'irish', 'cic', 'the', 'unlimited', 'unltd',
  'and']);

/** Words a register's legal name adds after the brand. */
const DESCRIPTORS = new Set(['bank', 'payments', 'payment', 'technologies', 'technology', 'tech', 'software', 'labs',
  'lab', 'digital', 'solutions', 'services', 'service', 'systems', 'group', 'holdings', 'holding', 'international',
  'global', 'worldwide', 'europe', 'european', 'emea', 'operations', 'financial', 'finance', 'platforms', 'platform',
  'ventures', 'data', 'cloud', 'rd', 'research', 'computing', 'consulting', 'consultancy', 'media', 'enterprises', 'enterprise', 'network', 'networks', 'development', 'developments',
  'centre', 'center', 'support', 'studio', 'studios', 'trading', 'markets', 'products', 'online', 'interactive',
  'ireland', 'uk', 'gb', 'britain', 'england', 'scotland', 'london', 'canada', 'canadian', 'nederland', 'netherlands',
  'holland', 'amsterdam', 'denmark', 'danmark', 'copenhagen', 'dublin', 'toronto', 'vancouver', 'emea']);

/** Lowercase words, accents and punctuation gone, web endings (.com) dropped, so legal and brand names line up. */
export function words(name) {
  return String(name ?? '').toLowerCase()
    .replace(/æ/g, 'ae').replace(/[øœ]/g, 'o').replace(/ß/g, 'ss').replace(/[đð]/g, 'd').replace(/ł/g, 'l')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\b([abn])\s*[/.]\s*([sv])\b\.?/g, '$1$2')   // A/S, B.V., N.V.
    .replace(/\.(?:com|co\.uk|io|ai|net|org)\b/g, ' ')   // Trainline.com -> trainline
    .replace(/\(.*?\)/g, ' ').replace(/\br\s*&\s*d\b/g, ' rd ').replace(/&/g, ' and ').replace(/\./g, '').replace(/[^a-z0-9]+/g, ' ')
    .trim().split(/\s+/).filter(Boolean);
}

/** The brand core of a company name, or '' when nothing distinctive is left. */
export function core(name) {
  const w = words(name);
  while (w.length && LEGAL.has(w[w.length - 1])) w.pop();
  if (w[0] === 'the') w.shift();   // only 'the': a leading 'AB' is a name ("Ab Rogers")
  while (w.length > 1 && (DESCRIPTORS.has(w[w.length - 1]) || LEGAL.has(w[w.length - 1]))) w.pop();
  const c = w.join(' ');
  return c.length >= 3 && !DESCRIPTORS.has(c) ? c : '';
}

/** country -> Set of cores, from the saved register file's `cores` lists. */
export function buildIndex(saved) {
  const index = new Map();
  for (const [country, list] of Object.entries(saved?.cores ?? {})) index.set(country, new Set(list));
  return index;
}

/** The register country if this company is on that country's register. */
export function licensedIn(index, company, country) {
  if (!country || !index?.has(country)) return null;
  const c = core(company);
  return c && index.get(country).has(c) ? country : null;
}

// ------------------------------------------------------------- parsers

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** Routes that cover professional jobs. */
const UK_ROUTES = /^(?:skilled worker|scale-up|global business mobility: senior or specialist worker)$/i;

/** UK Home Office register: A-rated sponsors on professional routes. */
export function parseUk(csvText) {
  const rows = parseCsv(csvText);
  const head = rows.findIndex((r) => r.some((c) => /organisation name/i.test(c)));
  const h = rows[head] ?? [];
  const name = h.findIndex((c) => /organisation name/i.test(c));
  const rating = h.findIndex((c) => /type\s*&\s*rating/i.test(c));
  const route = h.findIndex((c) => /^\s*route\s*$/i.test(c));
  if (head < 0 || name < 0 || route < 0) throw new Error('UK register: unexpected columns');
  return rows.slice(head + 1)
    .filter((r) => UK_ROUTES.test((r[route] ?? '').trim()) && (rating < 0 || /\(A[ (]/i.test(r[rating] ?? '')))
    .map((r) => (r[name] ?? '').trim()).filter(Boolean);
}

/** Canada positive LMIA list: high-wage and Global Talent Stream employers. */
export function parseCanada(rows) {
  const head = rows.findIndex((r) => r.some((c) => /^\s*employer\s*$/i.test(c)));
  if (head < 0) throw new Error('Canada LMIA list: no Employer column');
  const employer = rows[head].findIndex((c) => /^\s*employer\s*$/i.test(c));
  const stream = rows[head].findIndex((c) => /program stream/i.test(c));
  return rows.slice(head + 1)
    .filter((r) => stream < 0 || /high wage|global talent/i.test(r[stream] ?? ''))
    .map((r) => (r[employer] ?? '').trim()).filter(Boolean);
}

/**
 * Ireland: employers issued employment permits, one row each in the first
 * column. The header varies by year ("Employer Name", or blank above month
 * columns), so it is found by its month or total columns; total rows are dropped.
 */
export function parseIreland(rows) {
  const head = rows.findIndex((r) => /employer name/i.test(r[0] ?? '')
    || r.slice(1).some((c) => /^(?:permits issued )?(?:jan(?:uary)?|grand total)$/i.test(String(c).trim())));
  if (head < 0) throw new Error('Ireland permits list: no header row');
  return rows.slice(head + 1).map((r) => (r[0] ?? '').trim()).filter((n) => n && !/total$/i.test(n));
}

// &amp; is decoded last, or "&amp;quot;" would become a quote mark.
const htmlText = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Netherlands IND register: each sponsor is a <th scope="row"> in one long table. */
export function parseNetherlands(html) {
  return [...html.matchAll(/<th[^>]*scope="row"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => htmlText(m[1])).filter(Boolean);
}

/** Denmark SIRI certified companies: the first cell of each table row, header skipped. */
export function parseDenmark(html) {
  const out = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/g) ?? []) {
    const cell = tr.match(/<td[^>]*>([\s\S]*?)<\/td>/);
    const name = cell ? htmlText(cell[1]) : '';
    if (name && !/^name of company$/i.test(name)) out.push(name);
  }
  return out;
}

// ------------------------------------------------- finding today's files

/** The current CSV on the gov.uk publication page (its link changes with each update). */
export const ukCsvUrl = (html) =>
  html.match(/https:\/\/assets\.publishing\.service\.gov\.uk\/[^"'\s]+?\.csv/)?.[0] ?? null;

/** English .xlsx resources of the LMIA dataset, newest first. */
export function canadaXlsxUrls(packageJson, take = 4) {
  return (packageJson?.result?.resources ?? [])
    .filter((r) => /xlsx/i.test(r.format ?? '') && (r.language ?? []).includes('en') && /_pos_en\.xlsx$/i.test(r.url ?? ''))
    // tfwp_2026q2_pos_en.xlsx: the file name carries the quarter; the path has a random id.
    .sort((a, b) => b.url.split('/').pop().localeCompare(a.url.split('/').pop()))
    .slice(0, take).map((r) => r.url);
}

/** The "issued to companies" spreadsheet linked from an Irish statistics page. */
export const irelandXlsxUrl = (html, base = 'https://enterprise.gov.ie') => {
  const href = html.match(/href="([^"]*issued-to-companies[^"]*\.xlsx)"/i)?.[1];
  return href ? new URL(href, base).href : null;
};

/** Reduce a register to the distinct cores worth saving. */
export const coresOf = (names) => [...new Set(names.map(core).filter(Boolean))].sort();
