import { classify, findBlock, BlockedHostError } from '../src/lib/blocklist.js';
import { fetchJSON } from '../src/lib/http.js';

const cases = [
  // must be blocked, including subdomains and deep paths
  ['https://www.linkedin.com/jobs/search/?keywords=engineer', 'blocked'],
  ['https://linkedin.com/jobs', 'blocked'],
  ['https://in.indeed.com/jobs?q=backend', 'blocked'],
  ['https://www.glassdoor.co.in/Job/index.htm', 'blocked'],
  ['https://www.naukri.com/software-jobs', 'blocked'],
  ['https://wellfound.com/jobs', 'blocked'],
  ['https://api.x.com/2/tweets', 'blocked'],
  // suffix lookalikes must NOT be caught by the blocklist
  ['https://notlinkedin.com/jobs', 'robots'],
  ['https://mylinkedin.com.example.org/x', 'robots'],
  // documented APIs
  ['https://boards-api.greenhouse.io/v1/boards/stripe/jobs', 'api'],
  ['https://api.lever.co/v0/postings/matchgroup', 'api'],
  ['https://nvidia.wd5.myworkdayjobs.com/wday/cxs/nvidia/x/jobs', 'api'],
  ['https://jobs.workable.com/api/v1/jobs', 'api'],
  // unknown host -> robots decides
  ['https://careers.someenterprise.com/openings', 'robots'],
];

let pass = 0;
for (const [url, want] of cases) {
  const got = classify(url).policy;
  const ok = got === want;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${want.padEnd(7)} ${url.slice(0, 58)} -> ${got}`);
  if (ok) pass++;
}

// The guard must fire before any network call, and must not be retried.
let threw = null;
const t0 = Date.now();
try {
  await fetchJSON('https://www.linkedin.com/jobs/search');
} catch (err) {
  threw = err;
}
const elapsed = Date.now() - t0;
const guardOk = threw instanceof BlockedHostError && elapsed < 200;
console.log(`${guardOk ? 'PASS' : 'FAIL'}  fetchJSON refuses blocked host in ${elapsed}ms (${threw?.name})`);
if (guardOk) pass++;

const reasonOk = Boolean(findBlock('https://linkedin.com')?.reason);
console.log(`${reasonOk ? 'PASS' : 'FAIL'}  block carries a human-readable reason`);
if (reasonOk) pass++;

const total = cases.length + 2;
console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
