// llm.js uses plain fetch (it drives its own retry/pacing), so it does not
// inherit fetchJSON's blocklist check. It was the one hole in the guarantee
// that every outbound request is checked; this keeps it closed.
import { readFileSync } from 'node:fs';
import { classify } from '../src/lib/blocklist.js';

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = got === exp;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} -> ${got}`);
  if (ok) pass++;
};

const src = readFileSync('src/lib/llm.js', 'utf8');
check('llm.js imports the guard', /import \{ assertAllowed \}/.test(src), true);

// Every bare fetch( in the module must be preceded by an assertAllowed.
const lines = src.split('\n');
let unguarded = 0;
lines.forEach((line, i) => {
  if (!/await fetch\(/.test(line)) return;
  const before = lines.slice(Math.max(0, i - 6), i).join('\n');
  if (!/assertAllowed\(/.test(before)) unguarded++;
});
check('no unguarded fetch in llm.js', unguarded, 0);

check('provider hosts are allowed', classify('https://generativelanguage.googleapis.com/v1beta/models').policy, 'api');
check('groq is allowed', classify('https://api.groq.com/openai/v1/chat/completions').policy, 'api');

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
