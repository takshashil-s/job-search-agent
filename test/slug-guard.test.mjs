// The bare-first-word candidate matched "National Bank of Canada" to the
// unrelated Greenhouse board at slug "national".
const GENERIC = new Set(['national','standard','first','bank','royal','general','global',
  'international','united','american','european','northern','southern','western','eastern',
  'central','pacific','atlantic','commonwealth','federal','metro','capital','prime','trade',
  'swiss','deutsche','abu','dubai','emirates','new','the','back','just','go','up']);
const slugCandidates = (name) => {
  const words = name.toLowerCase().replace(/[^a-z0-9 ]/g,'').trim().split(/\s+/).filter(Boolean);
  const c = [words.join(''), words.join('-')];
  if (words.length === 1 || (words[0].length >= 6 && !GENERIC.has(words[0]))) c.push(words[0]);
  return [...new Set(c)].filter(s => s.length > 2);
};
const nameTokens = (n) => n.toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/)
  .filter(w => w.length>2 && !['the','inc','ltd','plc','group','bank','and'].includes(w));
const nameMatches = (req, rep) => {
  if (!rep) return true;
  const t = nameTokens(req);
  return t.length===0 || t.some(x => rep.toLowerCase().includes(x));
};

const cases = [
  ['no bare "national"', !slugCandidates('National Bank of Canada').includes('national'), true],
  ['no bare "first"', !slugCandidates('First Abu Dhabi Bank').includes('first'), true],
  ['no bare "standard"', !slugCandidates('Standard Chartered').includes('standard'), true],
  ['single word kept', slugCandidates('Shopify').includes('shopify'), true],
  ['distinctive first word kept', slugCandidates('Wealthsimple Technologies').includes('wealthsimple'), true],
  ['short generic dropped', !slugCandidates('Go1 Learning').includes('go1'), true],
  ['reject wrong board', nameMatches('National Bank of Canada', 'Nationwide Insurance'), false],
  ['accept right board', nameMatches('National Bank of Canada', 'National Bank of Canada'), true],
  ['accept partial', nameMatches('Commonwealth Bank', 'Commonwealth Bank of Australia'), true],
  ['no reported name = trust slug', nameMatches('Klarna', null), true],
];
let pass = 0;
for (const [label, got, exp] of cases) {
  const ok = got === exp;
  console.log(`${ok?'PASS':'FAIL'}  ${label} -> ${got}`);
  if (ok) pass++;
}
console.log(`\n${pass}/${cases.length} passed`);
process.exit(pass === cases.length ? 0 : 1);
