/**
 * Download the government registers of visa-sponsoring employers into
 * data/sponsors.json, which rank.js uses to mark licensed sponsors.
 *
 *   npm run sponsors                     refresh every register
 *   npm run sponsors -- --max-age-days 7 skip when the file is newer than that
 *
 * Each register is fetched on its own: a site that is down keeps that
 * country's previous list, and the others still update.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { readXlsx } from './lib/xlsx.js';
import {
  parseUk, parseCanada, parseIreland, parseNetherlands, parseDenmark,
  ukCsvUrl, canadaXlsxUrls, irelandXlsxUrl, coresOf,
} from './lib/sponsors.js';

export const SPONSORS_FILE = 'data/sponsors.json';
const argv = process.argv.slice(2);
const maxAge = Number(argv[argv.indexOf('--max-age-days') + 1] || 0);

if (maxAge && existsSync(SPONSORS_FILE)
    && (Date.now() - statSync(SPONSORS_FILE).mtimeMs) < maxAge * 86400000) {
  console.log(`sponsor registers are under ${maxAge} day(s) old; not refreshing`);
  process.exit(0);
}

const UA = { 'user-agent': 'job-search-agent (+https://github.com/takshashil-s/job-search-agent)' };
async function get(url, as = 'text') {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return as === 'buffer' ? Buffer.from(await res.arrayBuffer()) : as === 'json' ? res.json() : res.text();
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

const SOURCES = {
  async uk() {
    const page = await get('https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers');
    const url = ukCsvUrl(page);
    if (!url) throw new Error('no CSV link on the gov.uk register page');
    return { url, names: parseUk(await get(url)) };
  },
  async canada() {
    const pkg = await get('https://open.canada.ca/data/api/action/package_show?id=90fed587-1364-4f33-a9ee-208181dc0b97', 'json');
    const urls = canadaXlsxUrls(pkg, 4);   // the last four quarters
    if (!urls.length) throw new Error('no LMIA spreadsheets in the dataset');
    const names = [];
    for (const u of urls) names.push(...parseCanada(readXlsx(await get(u, 'buffer'))));
    return { url: urls[0], names };
  },
  async ireland() {
    const year = new Date().getUTCFullYear();
    const names = [];
    let first = null;
    for (const y of [year, year - 1]) {   // this year so far, plus last year
      try {
        const page = await get(`https://enterprise.gov.ie/en/publications/employment-permit-statistics-${y}.html`);
        const url = irelandXlsxUrl(page);
        if (!url) continue;
        names.push(...parseIreland(readXlsx(await get(url, 'buffer'))));
        first ??= url;
      } catch (e) {
        console.log(`  ireland      ${y}: ${e.message}`);
      }
    }
    if (!names.length) throw new Error('no "issued to companies" spreadsheet found');
    return { url: first, names };
  },
  async netherlands() {
    const url = 'https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants';
    return { url, names: parseNetherlands(await get(url)) };
  },
  async denmark() {
    const url = 'https://www.nyidanmark.dk/en-GB/Words-and-concepts/SIRI/Certified-companies';
    return { url, names: parseDenmark(await get(url)) };
  },
};

// A register shrinking this much in one go is a page that changed shape, not reality.
const SANE_MINIMUM = { uk: 50000, canada: 500, ireland: 1000, netherlands: 3000, denmark: 200 };

const previous = existsSync(SPONSORS_FILE) ? JSON.parse(readFileSync(SPONSORS_FILE, 'utf8')) : { sources: {}, cores: {} };
const out = { updatedAt: new Date().toISOString(), sources: { ...previous.sources }, cores: { ...previous.cores } };
let ok = 0;
for (const [country, fetchList] of Object.entries(SOURCES)) {
  try {
    const { url, names } = await fetchList();
    if (names.length < SANE_MINIMUM[country]) throw new Error(`only ${names.length} names; expected at least ${SANE_MINIMUM[country]}`);
    out.cores[country] = coresOf(names);
    out.sources[country] = { url, names: names.length, fetchedAt: out.updatedAt };
    ok++;
    console.log(`  ${country.padEnd(12)} ${names.length} employers`);
  } catch (e) {
    out.sources[country] = { ...(previous.sources?.[country] ?? {}), error: String(e.message ?? e), failedAt: out.updatedAt };
    console.log(`  ${country.padEnd(12)} failed: ${e.message}${previous.cores?.[country] ? ' (keeping the previous list)' : ''}`);
  }
}
mkdirSync('data', { recursive: true });
writeFileSync(SPONSORS_FILE, JSON.stringify(out));
console.log(`sponsor registers: ${ok} of ${Object.keys(SOURCES).length} refreshed -> ${SPONSORS_FILE}`);
