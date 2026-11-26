/**
 * Minimal .env loader.
 *
 * Node 18.17 predates `--env-file` (20.6+), and this is the only thing the
 * project needs from dotenv, so it's 20 lines instead of a dependency.
 * Real environment variables always win, so CI secrets override the file.
 */
import { readFileSync, existsSync } from 'node:fs';

export function loadEnv(path = '.env') {
  if (!existsSync(path)) return {};
  const loaded = {};
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // Strip matching surrounding quotes, if any.
    if ((value.startsWith('"') && value.endsWith('"'))
        || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!key) continue;
    loaded[key] = value;
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return loaded;
}

/**
 * Read a required variable, failing with an actionable message rather than a
 * confusing downstream 401.
 */
export function requireEnv(name, hint = '') {
  loadEnv();
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}.`);
    console.error(`  Local:  add "${name}=..." to .env in the project root`);
    console.error(`  CI:     add it as a repository secret named ${name}`);
    if (hint) console.error(`  ${hint}`);
    process.exit(1);
  }
  return v;
}
