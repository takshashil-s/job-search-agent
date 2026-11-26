/**
 * src/lib/env.js -- the 20-line .env loader that stands in for dotenv.
 *
 * The rule that matters is precedence: a real environment variable must beat
 * the file, or a CI secret would be silently overridden by whatever happened
 * to be committed in a developer's local .env.
 */
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv } from '../src/lib/env.js';
import { suite } from './helpers.mjs';

const t = suite('env: .env parsing and precedence');

const dir = mkdtempSync(join(tmpdir(), 'jobagent-env-'));
let n = 0;
/** Writes a throwaway .env and loads it, without touching the real one. */
const load = (body) => {
  const p = join(dir, `env-${++n}`);
  writeFileSync(p, body);
  return loadEnv(p);
};
// Keys are namespaced per case so one test cannot leak into the next through
// process.env, which loadEnv writes to by design.
const key = (name) => `JOBAGENT_TEST_${name}_${n}`;

t.section('a missing file is not an error');
t.eq('returns an empty map', loadEnv(join(dir, 'does-not-exist')), {});

t.section('parsing');
t.eq('a simple pair', load('A_KEY=value'), { A_KEY: 'value' });
t.eq('whitespace around the pair is trimmed', load('  A_KEY  =  value  '), { A_KEY: 'value' });
t.eq('blank lines are skipped', load('\n\nA_KEY=value\n\n'), { A_KEY: 'value' });
t.eq('comments are skipped', load('# a note\nA_KEY=value'), { A_KEY: 'value' });
t.eq('a line with no equals is skipped', load('NOT_A_PAIR\nA_KEY=value'), { A_KEY: 'value' });
t.eq('an empty value is kept', load('A_KEY='), { A_KEY: '' });
t.eq('CRLF line endings parse', load('A_KEY=value\r\nB_KEY=two\r\n'), { A_KEY: 'value', B_KEY: 'two' });
t.eq('a later line wins', load('A_KEY=one\nA_KEY=two'), { A_KEY: 'two' });

// API keys and connection strings routinely contain '=' and ':'.
t.eq('only the first equals splits', load('A_KEY=a=b=c'), { A_KEY: 'a=b=c' });
t.eq('a base64-ish value survives', load('A_KEY=aGVsbG8gd29ybGQ='), { A_KEY: 'aGVsbG8gd29ybGQ=' });
t.eq('a URL value survives', load('A_KEY=https://x.example.com/a?b=1&c=2'),
  { A_KEY: 'https://x.example.com/a?b=1&c=2' });

t.section('quotes');
t.eq('double quotes are stripped', load('A_KEY="value"'), { A_KEY: 'value' });
t.eq('single quotes are stripped', load("A_KEY='value'"), { A_KEY: 'value' });
t.eq('quotes preserve inner spaces', load('A_KEY="a b"'), { A_KEY: 'a b' });
// Only a matching pair is stripped, so an apostrophe in a value is safe.
t.eq('a lone trailing quote is kept', load("A_KEY=it's"), { A_KEY: "it's" });
t.eq('mismatched quotes are kept', load(`A_KEY="value'`), { A_KEY: `"value'` });
t.eq('an inner quote is kept', load('A_KEY=say "hi"'), { A_KEY: 'say "hi"' });

t.section('precedence: a real environment variable always wins');
{
  // This is the CI case. A committed .env must never override the secret the
  // workflow injected, or the run uses the wrong credentials and still passes.
  const k = key('PRECEDENCE');
  process.env[k] = 'from-the-environment';
  const got = load(`${k}=from-the-file`);
  t.is('the file value is still reported', got[k], 'from-the-file');
  t.is('but process.env is not overwritten', process.env[k], 'from-the-environment');
  delete process.env[k];
}
{
  const k = key('FILLS');
  delete process.env[k];
  load(`${k}=from-the-file`);
  t.is('an unset variable is filled from the file', process.env[k], 'from-the-file');
  delete process.env[k];
}
{
  // An empty string is a deliberate value, not an absence: '' must not be
  // treated as unset and quietly replaced by the file.
  const k = key('EMPTY');
  process.env[k] = '';
  load(`${k}=from-the-file`);
  t.is('an empty environment value still wins', process.env[k], '');
  delete process.env[k];
}

t.section('a key is required');
t.eq('a line that is only an equals is skipped', load('=value'), {});
t.eq('and does not break the rest', load('=value\nA_KEY=ok'), { A_KEY: 'ok' });

rmSync(dir, { recursive: true, force: true });
t.done();
