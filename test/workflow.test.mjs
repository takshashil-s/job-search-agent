/**
 * .github/workflows/discover.yml -- ordering rules a typo would silently break.
 * Read as text: the nightly run is the one thing no unit test executes.
 */
import { readFileSync } from 'node:fs';
import { suite } from './helpers.mjs';

const t = suite('nightly workflow: step order');
const yml = readFileSync('.github/workflows/discover.yml', 'utf8');
const steps = [...yml.matchAll(/^ {6}- (?:name: (.+)|uses: (.+))$/gm)].map((m) => ({ text: (m[1] ?? m[2]).trim(), at: m.index }));
const find = (re) => steps.find((s) => re.test(s.text));
const saves = [...yml.matchAll(/uses: actions\/cache\/save@\S+[\s\S]*?key: (.+)/g)].map((m) => ({ key: m[1].trim(), at: m.index }));

const email = find(/^Email digest$/);
const rank = find(/^Rank and hydrate/);
const registers = find(/^Refresh visa sponsor registers$/);
t.ok('there is an email step', Boolean(email));
// email.js records when it last sent in data/jobs.db. Without a save after
// it, every run (and the backstop) re-sent the same roles.
t.ok('data/ is saved after the email step', saves.some((s) => s.at > email.at));
t.ok('and before it too, so a timeout keeps the embeddings', saves.some((s) => s.at < email.at && s.at > rank.at));
t.is('the two saves use different keys', new Set(saves.map((s) => s.key)).size, saves.length);
t.ok('every save key shares the restore prefix', saves.every((s) => s.key.startsWith('job-agent-data-')));
t.ok('the sponsor registers refresh before ranking', registers && registers.at < rank.at);
t.ok('and a failure there does not stop the night',
  /- name: Refresh visa sponsor registers\s+continue-on-error: true/.test(yml));

// The backstop gate. It must not depend on the cron strings (users shift
// them), must let manual runs through, and must fail open.
const gate = yml.slice(yml.indexOf('\n  gate:'), yml.indexOf('\n  discover:'));
t.ok('a gate job runs before discovery', gate.length > 0 && /\n {4}needs: gate\n/.test(yml));
t.ok('discovery only runs when the gate says so', /if: .*needs\.gate\.outputs\.run == 'true'/.test(yml));
t.ok('the gate never names a cron schedule', !/\d+ \d+ \* \* \*|github\.event\.schedule/.test(gate));
t.ok('manual runs always go ahead', /"\$EVENT" != "schedule".*run=true/.test(gate));
t.ok('an API failure counts as nothing done, so the run goes ahead',
  /\|\| ids=""/.test(gate) && /\|\| n=0/.test(gate));
t.ok("and an error message is never mistaken for a run id or a count", (gate.match(/\*\[!0-9\]\*\)/g) || []).length === 2);
t.ok('the gate only reads Actions', /permissions:\s+actions: read\s+outputs:/.test(gate));
// A run the gate skipped also ends as "success". Counting those made one late,
// skipped backstop skip the next night's runs too.
t.ok('only a run whose discover job succeeded counts', /\.name == "discover" and \.conclusion == "success"/.test(gate));
t.ok('and only within the last 10 hours', /date -u -d '10 hours ago'/.test(gate));

t.section('schedule');
const crons = [...yml.matchAll(/^\s+- cron: '(\d+) (\d+) \* \* \*'/gm)].map((m) => Number(m[2]) * 60 + Number(m[1]));
t.is('two nightly crons: the run and its backstop', crons.length, 2);
t.is('two hours apart, across midnight too', (crons[1] - crons[0] + 1440) % 1440, 120);
t.ok('both on an odd minute, off the busy top of the hour', crons.every((m) => m % 60 !== 0 && (m % 60) % 2 === 1));

t.done();
