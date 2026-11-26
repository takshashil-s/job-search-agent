/**
 * Pure helpers for scripts/setup.mjs: parsing CLI output and editing config
 * text. No I/O here, so every rule is unit-tested in test/setup.test.mjs.
 */

/** `wrangler whoami` -> { email, accounts: [{ name, id }] }, or null when logged out. */
export function parseWhoami(out) {
  if (/not authenticated|wrangler login/i.test(out) && !/associated with/i.test(out)) return null;
  const email = out.match(/associated with the email (\S+?)\.?(?:\s|$)/)?.[1] ?? null;
  const accounts = [...out.matchAll(/│\s*([^│\n]*?)\s*│\s*([0-9a-f]{32})\s*│/g)]
    .map((m) => ({ name: m[1], id: m[2] }));
  if (!email && !accounts.length) return null;
  return { email, accounts };
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/** The database id printed by `wrangler d1 create`. */
export const parseD1Id = (out) => out.match(new RegExp(`database_id"?\\s*[=:]\\s*"(${UUID.source})"`))?.[1]
  ?? out.match(UUID)?.[0] ?? null;

/** Find a database by name in `wrangler d1 list --json` output. */
export function findD1(jsonText, name) {
  try {
    // Not the first "[": wrangler's colour codes and "[WARNING]" banner have them too.
    const text = jsonText.replace(/\x1b\[[0-9;]*m/g, '');
    const start = text.search(/\[\s*(\{|\])/);
    if (start < 0) return null;
    const list = JSON.parse(text.slice(start, text.lastIndexOf(']') + 1));
    return list.find((d) => d.name === name)?.uuid ?? null;
  } catch { return null; }
}

export const parseDeployUrl = (out) => out.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i)?.[0] ?? null;
export const needsSubdomain = (out) => /register a workers\.dev subdomain/i.test(out);
export const needsEmailVerify = (out) => /verify (your )?email/i.test(out);

/** "owner/name" from an https or ssh GitHub remote. */
export const repoFromRemote = (url) => url?.trim().match(/github\.com[:/](.+?)(?:\.git)?\/?$/)?.[1] ?? null;

/** Read a `key = "value"` from TOML text. */
export const tomlValue = (toml, key) => toml.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm'))?.[1] ?? null;

/** Replace a `key = "value"` in TOML text, keeping everything else as it was. */
export function setTomlValue(toml, key, value) {
  const re = new RegExp(`^(\\s*${key}\\s*=\\s*)"[^"]*"`, 'm');
  if (!re.test(toml)) throw new Error(`${key} not found in wrangler.toml`);
  return toml.replace(re, `$1"${value}"`);
}

export const isAccountId = (v) => /^[0-9a-f]{32}$/.test(v ?? '');
export const isUuid = (v) => new RegExp(`^${UUID.source}$`).test(v ?? '');

/** Parse .env text into an object (same rules as src/lib/env.js). */
export function parseEnv(text) {
  const out = {};
  for (const raw of (text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[line.slice(0, eq).trim()] = v;
  }
  return out;
}

/** Set keys in .env text: update the line in place, or append it. Comments stay. */
export function mergeEnv(text, values) {
  const lines = (text ?? '').split(/\r?\n/);
  const done = new Set();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*([A-Z0-9_]+)\s*=/);
    if (m && m[1] in values && values[m[1]] != null) { lines[i] = `${m[1]}=${values[m[1]]}`; done.add(m[1]); }
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (const [k, v] of Object.entries(values)) if (!done.has(k) && v != null) lines.push(`${k}=${v}`);
  return `${lines.join('\n')}\n`;
}

/** A Gmail app password is 16 letters; Google shows it in groups of four. */
export const cleanAppPassword = (v) => (v ?? '').replace(/\s+/g, '');
export const looksLikeAppPassword = (v) => /^[a-z]{16}$/i.test(cleanAppPassword(v));
export const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v ?? '');

/** GitHub's private commit address, so a public history never shows a real email. */
export const noreplyEmail = (id, login) => `${id}+${login}@users.noreply.github.com`;
