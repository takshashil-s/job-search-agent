/**
 * Every source file parses.
 *
 * The CLI entry points (rank, score, digest, email, sync, discover)
 * run their work at import time -- they open the database and send mail --
 * so they cannot be imported by a unit test. That leaves them with no check
 * at all between edit and the next nightly run, where a typo surfaces as a
 * failed workflow hours later.
 *
 * This is the cheap half of that gap: a parse of every file, in a second.
 */
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { suite } from './helpers.mjs';

const t = suite('syntax: every source file parses');

const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|mjs)$/.test(name)) out.push(p.replace(/\\/g, '/'));
  }
  return out;
};

const files = [...walk('src'), ...walk('scripts'), ...walk('dashboard/src'), ...walk('extension')];
t.section(`${files.length} files`);
t.ok('found a plausible number of files', files.length > 30);

const bad = [];
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    bad.push(`${f}: ${String(e.stderr).split('\n').find((l) => /Error/.test(l)) || 'parse failed'}`);
  }
}
t.ok(`every file parses${bad.length ? `\n        ${bad.join('\n        ')}` : ''}`, bad.length === 0);

t.section('the CLI entry points are reachable');
// Not run -- importing one would open the database and, for email.js, send
// mail. This only proves the file package.json points at actually exists.
import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const referenced = Object.values(pkg.scripts)
  .flatMap((s) => [...s.matchAll(/node\s+((?:src|scripts)\/[\w./-]+\.m?js)/g)].map((m) => m[1]));
t.ok('npm scripts reference some entry points', referenced.length > 0);
const missingScript = [...new Set(referenced)].filter((f) => !files.includes(f));
t.ok(`every npm script points at a real file${missingScript.length ? ` (missing ${missingScript})` : ''}`,
  missingScript.length === 0);

t.section('no test depends on gitignored private data');
{
  // formfill.test.mjs read the real profile.json, which is gitignored. The
  // nightly workflow writes it from a secret before running the suite, so
  // the coupling stayed invisible until CI first ran on a plain push and
  // the file was simply absent. A unit test must run on a clean clone.
  const PRIVATE = ['profile.json', 'resume.txt', 'resume.pdf', '.env',
    'docs/salary-reference.md', 'data/jobs.db'];
  const READS = ['readFileSync(', 'readFile(', 'existsSync(', 'createReadStream(', 'open('];
  const offenders = [];
  for (const f of readdirSync('test').filter((x) => x.endsWith('.test.mjs'))) {
    if (f === 'syntax.test.mjs') continue;          // the list above is not a read
    // A private filename used as test data is fine -- "resume.pdf" is a
    // perfectly good value for a resume_file field. Only passing one to a
    // filesystem call is the problem, so scan each call's arguments.
    const src = readFileSync(`test/${f}`, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    for (const call of READS) {
      let i = src.indexOf(call);
      while (i !== -1) {
        const args = src.slice(i + call.length, src.indexOf(')', i) + 1);
        for (const priv of PRIVATE) {
          // Whole name only: .env.example is committed and fine to read.
          const whole = new RegExp(`${priv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.])`);
          if (whole.test(args)) offenders.push(`${f}: ${call}...${priv}`);
        }
        i = src.indexOf(call, i + 1);
      }
    }
  }
  t.ok(`no test reads private data${offenders.length ? `: ${offenders.join(', ')}` : ''}`,
    offenders.length === 0);
}

t.done();
