/**
 * The generated copies of src/lib/formfill.js must be current.
 *
 * formfill.js exists in three places at runtime: the module itself, a classic
 * script bundled into the extension, and a verbatim ES-module copy the Worker
 * imports. The build regenerates both copies, but nothing forced anyone to
 * run it -- so editing the alias table and committing left the extension and
 * the dashboard prefilling from the old rules, with no error anywhere.
 *
 * This is the same failure as the PROFILE_JSON secret that sat two days stale
 * while CI ranked without India: a copy that drifts and says nothing.
 *
 * The test restores whatever was on disk, so it reports staleness rather than
 * quietly fixing it -- otherwise a second run would always pass.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { suite } from './helpers.mjs';

const t = suite('generated: the extension and Worker copies are current');

const GENERATED = ['extension/resolver.generated.js', 'dashboard/src/formfill.generated.js'];
const before = Object.fromEntries(GENERATED.map((f) => [f, readFileSync(f, 'utf8')]));

t.section('the Worker copy is verbatim');
// A transform here would be a second implementation to drift; formfill.js is
// a plain ES module with no Node dependencies, and Workers take ES modules.
{
  const copy = before['dashboard/src/formfill.generated.js'];
  const source = readFileSync('src/lib/formfill.js', 'utf8');
  t.ok('carries a do-not-edit banner', copy.startsWith('/* GENERATED'));
  t.is('is the source byte for byte after the banner',
    copy.slice(copy.indexOf('\n') + 1), source);
}

t.section('the extension bundle loads as a classic script');
{
  const bundle = before['extension/resolver.generated.js'];
  // One stray `export` aborts the whole file, leaving the filler undefined.
  t.ok('contains no export keyword', !/\bexport\b/.test(bundle));
  t.ok('contains no import statement', !/^import\s/m.test(bundle));
  t.ok('is wrapped in a guard', bundle.includes('__jobAgentResolver'));

  // Injected both declaratively and programmatically, and onUpdated can fire
  // twice for one page: a top-level const then threw "already been declared".
  const sandbox = { globalThis: {} };
  sandbox.globalThis.globalThis = sandbox.globalThis;
  const run = new Function('globalThis', bundle);
  let err = '';
  try { run(sandbox.globalThis); run(sandbox.globalThis); } catch (e) { err = e.message; }
  t.is('survives being injected twice', err, '');

  for (const fn of ['matchAlias', 'chooseOption', 'readLabel', 'buildValues',
    'isYesNoPhrasing', 'authorisedForLabel']) {
    t.is(`${fn} reaches globalThis`, typeof sandbox.globalThis[fn], 'function');
  }
  t.ok('the alias table reaches globalThis', typeof sandbox.globalThis.ALIASES === 'object');
}

t.section('rebuilding produces exactly what is committed');
let built = {};
let buildError = '';
try {
  execFileSync(process.execPath, ['scripts/build-extension.mjs'], { stdio: 'pipe' });
  built = Object.fromEntries(GENERATED.map((f) => [f, readFileSync(f, 'utf8')]));
} catch (e) {
  buildError = String(e.stderr || e.message).slice(0, 300);
} finally {
  // Always put back what was there: this test reports staleness, it does not
  // paper over it.
  for (const f of GENERATED) writeFileSync(f, before[f]);
}
t.is('the build script succeeds', buildError, '');
for (const f of GENERATED) {
  t.ok(`${f} is up to date (run: npm run build:ext)`, built[f] === before[f]);
}

t.section('the bundle actually tracks its sources');
{
  // A cheap staleness proof that does not re-implement the build: every
  // top-level name the sources define has to appear in the bundle.
  const bundle = before['extension/resolver.generated.js'];
  for (const src of ['src/lib/formfill.js', 'src/lib/label.js']) {
    const names = [...readFileSync(src, 'utf8')
      .matchAll(/^export\s+(?:async\s+)?(?:const|function|class|let|var)\s+([A-Za-z_$][\w$]*)/gm)]
      .map((m) => m[1]);
    t.ok(`${src} exports something`, names.length > 0);
    const missing = names.filter((n) => !bundle.includes(n));
    t.ok(`every export of ${src} is in the bundle${missing.length ? ` (missing ${missing})` : ''}`,
      missing.length === 0);
  }
}

t.done();
