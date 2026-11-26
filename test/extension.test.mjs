/**
 * extension/ -- manifest and script structure.
 *
 * The form-filling logic itself lives in src/lib/formfill.js and is covered
 * by formfill/label/config/employment/file-input; test/generated.test.mjs
 * proves the bundled copy matches. What is left here is the part that broke
 * repeatedly in practice and that no amount of logic testing would catch:
 * a permission the manifest does not declare, a content script that cannot
 * load as a classic script, and the all_frames trap.
 *
 * These are structural checks. They do not stub Chrome, and they do not
 * pretend to exercise the service worker's runtime behaviour.
 */
import { readFileSync, existsSync } from 'node:fs';
import { suite } from './helpers.mjs';

const t = suite('extension: manifest and script structure');
const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
const read = (f) => readFileSync(`extension/${f}`, 'utf8');
const SCRIPTS = ['background.js', 'inject.js', 'floating.js', 'options.js'];

t.section('manifest basics');
t.is('is manifest v3', manifest.manifest_version, 3);
t.ok('has a name', Boolean(manifest.name));
t.ok('has a version', /^\d+\.\d+\.\d+$/.test(manifest.version));
// The one promise the extension makes to the user.
t.ok('the description states it never submits', /never submits/i.test(manifest.description));

t.section('permissions match what the code calls');
// permissions.request() is not available in an MV3 service worker, so the
// per-site prompt could never have worked: the hosts have to be declared
// up front or executeScript fails with "Cannot access contents of the page".
t.eq('https hosts are declared up front', manifest.host_permissions, ['https://*/*']);
const code = SCRIPTS.map(read).join('\n');
// Optional chaining is used where a permission may not be granted, so the
// call site can read `chrome.webNavigation?.getAllFrames?.(...)`.
const callsApi = (ns) => new RegExp(`chrome\\.${ns}\\??\\.`).test(code);
for (const perm of ['scripting', 'storage', 'tabs', 'webNavigation']) {
  if (callsApi(perm)) {
    t.ok(`chrome.${perm} is backed by its permission`, manifest.permissions.includes(perm));
  }
}
// An unused permission is a prompt the user is asked to accept for nothing.
for (const perm of manifest.permissions) {
  if (perm === 'activeTab') continue;   // implied by the action, not a call site
  t.ok(`the "${perm}" permission is actually used`, callsApi(perm));
}

t.section('content scripts');
const cs = manifest.content_scripts[0];
t.eq('the resolver loads before the scripts that use it', cs.js[0], 'resolver.generated.js');
t.ok('every declared content script exists', cs.js.every((f) => existsSync(`extension/${f}`)));
t.is('they run once the page is idle', cs.run_at, 'document_idle');
// A form can live in an iframe, so all_frames has to be on here -- but see
// the next section for the matching trap on the programmatic side.
t.is('they run in every frame', cs.all_frames, true);

t.section('the all_frames trap');
{
  // chrome.scripting.executeScript with allFrames:true rejects the WHOLE call
  // if any single frame refuses -- a reCAPTCHA or about:blank frame is enough.
  // That is what made the floating pill appear on some sites and not others.
  // Comments explain the trap, so they are stripped before scanning for it.
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const f of SCRIPTS) {
    t.ok(`${f} never injects with allFrames:true`, !/allFrames:\s*true/.test(strip(read(f))));
  }
  // The working form targets the main frame explicitly.
  t.ok('injection targets a specific frame instead', /frameIds:\s*\[/.test(code));
}

t.section('scripts load as classic scripts');
for (const f of SCRIPTS) {
  const src = read(f);
  // Content scripts and MV3 service workers here are classic scripts: one
  // `export` or bare `import` aborts the file and the feature silently dies.
  t.ok(`${f} has no export keyword`, !/^export\s/m.test(src));
  t.ok(`${f} has no static import`, !/^import\s+[\w{*]/m.test(src));
  t.ok(`${f} parses`, (() => { try { new Function(src); return true; } catch { return false; } })());
}

t.section('unhandled rejections are contained');
{
  // "No tab with id: 938315236" arrived as an unhandled rejection from a
  // setTimeout'd badge update after the tab had closed. Every chrome call in
  // the worker is fire-and-forget, so each needs a catch, plus a global net.
  const bg = read('background.js');
  t.ok('a global rejection handler exists', bg.includes('unhandledrejection'));
  const badge = [...bg.matchAll(/chrome\.action\.setBadgeText\([^)]*\)(\s*\.catch)?/g)];
  t.ok('every badge write is caught', badge.length > 0 && badge.every((m) => m[1]));
}

t.section('the options page');
t.ok('is declared', Boolean(manifest.options_page));
t.ok('exists', existsSync(`extension/${manifest.options_page}`));
{
  // The page went silent because chrome.storage was read at the top level
  // before the click handler was attached: one throw and nothing was wired.
  // A capability check (`chrome.storage && chrome.storage.sync`) is fine at
  // the top; what must not come first is an actual get/set, because one throw
  // there left every control unwired.
  const opts = read('options.js');
  const firstHandler = opts.search(/addEventListener|\.onclick\s*=/);
  const firstAccess = opts.search(/chrome\.storage\.sync\.(get|set)/);
  t.ok('a handler is attached before storage is read',
    firstHandler !== -1 && firstAccess !== -1 && firstHandler < firstAccess);
  // Every storage access sits in a try whose catch tells the user what went
  // wrong, rather than failing silently the way the first version did.
  const accesses = (opts.match(/chrome\.storage\.sync\.(get|set)/g) || []).length;
  const guards = (opts.match(/try\s*\{/g) || []).length;
  t.ok(`every storage access is inside a try (${accesses} accesses, ${guards} guards)`,
    guards >= accesses);
  t.ok('failures are surfaced to the user', /catch[\s\S]{0,200}show\(/.test(opts));
}

t.section('nothing auto-submits');
// The hard rule of the whole feature.
for (const f of SCRIPTS) {
  const src = read(f);
  t.ok(`${f} never calls form.submit()`, !/\.submit\s*\(/.test(src));
  t.ok(`${f} never clicks a submit control`,
    !/querySelector\([^)]*type=["']submit/.test(src));
}

t.done();
