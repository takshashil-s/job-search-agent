/**
 * Run every test/*.test.mjs.
 *
 * This used to be a 25-entry `&&` chain in package.json, which meant a new
 * test file only ran if someone remembered to add it there -- the same
 * silent-staleness failure this project keeps hitting elsewhere. Discovery
 * removes the step that can be forgotten.
 *
 *   npm test                 everything
 *   npm test -- match india  only files whose name contains one of these
 *   npm test -- --bail       stop once a file has failed
 *   npm test -- --serial     one at a time, for a readable failure
 */
import { readdirSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { cpus } from 'node:os';

const args = process.argv.slice(2);
const bail = args.includes('--bail');
const serial = args.includes('--serial');
const filters = args.filter((a) => !a.startsWith('--'));

/**
 * Files that touch the working tree and so cannot share it with a reader.
 * generated.test.mjs rebuilds the extension bundle and restores it; running
 * it beside syntax/extension/page tests would have them read the half-written
 * copy. These run first, alone.
 */
const EXCLUSIVE = new Set(['generated.test.mjs']);

const all = readdirSync('test')
  .filter((f) => f.endsWith('.test.mjs'))
  .filter((f) => !filters.length || filters.some((x) => f.includes(x)))
  .sort();

if (!all.length) {
  console.error(filters.length ? `No test file matches: ${filters.join(', ')}` : 'No test files found.');
  process.exit(1);
}

const run = (f) => new Promise((resolve) => {
  execFile(process.execPath, [`test/${f}`], { encoding: 'utf8' },
    (err, stdout, stderr) => {
      const out = (stdout || '') + (stderr || '');
      // Each suite prints its own "N/M passed"; collecting those keeps the
      // summary meaningful without replaying thousands of PASS lines.
      const m = out.match(/(\d+)\/(\d+) passed/);
      resolve({ file: f, ok: !err, out, passed: m ? +m[1] : 0, total: m ? +m[2] : 0, label: m ? `${m[1]}/${m[2]}` : (err ? 'crashed' : 'ok') });
    });
});

const report = (r) => {
  console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.file.padEnd(30)} ${r.label}`);
  if (!r.ok) {
    console.log(r.out.split('\n').filter((l) => /^FAIL|Error|at /.test(l))
      .slice(0, 12).map((l) => `        ${l}`).join('\n'));
  }
};

const started = Date.now();
const results = [];
let stop = false;

// The exclusive files first, alone; then the rest across a small pool. Node
// startup dominates each file, so the pool is the whole saving.
const exclusive = all.filter((f) => EXCLUSIVE.has(f));
const parallel = all.filter((f) => !EXCLUSIVE.has(f));

for (const f of exclusive) {
  const r = await run(f);
  results.push(r); report(r);
  if (!r.ok && bail) { stop = true; break; }
}

if (!stop) {
  const width = serial ? 1 : Math.max(2, Math.min(8, cpus().length));
  let next = 0;
  // Results are printed in file order, not finish order, so a parallel run
  // reads the same as a serial one.
  const slots = new Array(parallel.length);
  await Promise.all(Array.from({ length: Math.min(width, parallel.length) }, async () => {
    while (next < parallel.length && !stop) {
      const i = next++;
      slots[i] = await run(parallel[i]);
      if (!slots[i].ok && bail) stop = true;
    }
  }));
  for (const r of slots) if (r) { results.push(r); report(r); }
}

const failed = results.filter((r) => !r.ok);
const checks = results.reduce((n, r) => n + r.total, 0);
const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\n${results.length - failed.length}/${results.length} files, ${checks} checks, ${secs}s`);
if (failed.length) {
  console.log(`failed: ${failed.map((r) => r.file).join(', ')}`);
  console.log(`rerun one with: node test/${failed[0].file}`);
}
process.exit(failed.length ? 1 : 0);
