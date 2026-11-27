/**
 * src/lib/email-render.js -- the daily digest's HTML.
 *
 * Job titles and company names come from third-party boards and go straight
 * into an HTML email. An unescaped quote breaks the markup around it; an
 * unescaped tag is worse. Nothing downstream would report either -- the
 * email just arrives looking wrong, or not looking like anything.
 *
 * test/email-window.test.mjs covers which roles are selected; this covers
 * what they render as.
 */
import { esc, chip, roleRow } from '../src/lib/email-render.js';
import { suite } from './helpers.mjs';

const t = suite('email-render: escaping and row markup');

const role = (over = {}) => ({
  company: 'Acme', title: 'Engineering Manager', url: 'https://x/1',
  location: 'London', llm_fit: 82, llm_verdict: 'strong', ...over,
});

t.section('sponsorship chips');
t.ok('a registered employer with a silent posting shows it', roleRow(role({ licensed_sponsor: 'uk' }), 0).includes('licensed sponsor (United Kingdom)')
  || roleRow(role({ licensed_sponsor: 'uk' }), 0).includes('licensed sponsor (UK)'));
t.ok('an explicit refusal wins over the register', !roleRow(role({ licensed_sponsor: 'uk', sponsorship: 'denied' }), 0).includes('licensed sponsor')
  && roleRow(role({ licensed_sponsor: 'uk', sponsorship: 'denied' }), 0).includes('NO sponsorship'));
t.ok('an explicit offer shows as "sponsors"', roleRow(role({ licensed_sponsor: 'uk', llm_sponsorship: 'offered' }), 0).includes('>sponsors<'));

t.section('esc');
t.is('ampersand', esc('R&D'), 'R&amp;D');
t.is('less than', esc('a < b'), 'a &lt; b');
t.is('greater than', esc('a > b'), 'a &gt; b');
t.is('double quote', esc('say "hi"'), 'say &quot;hi&quot;');
// Ampersand must be escaped first, or the entities it produces get
// double-escaped into visible &amp;lt; text.
t.is('ampersand is escaped before the rest', esc('<&>'), '&lt;&amp;&gt;');
t.is('no double escaping of an existing entity', esc('&amp;'), '&amp;amp;');
t.is('empty input', esc(''), '');
t.is('undefined input', esc(), '');
t.is('a number is stringified', esc(42), '42');
t.is('null is stringified rather than thrown on', esc(null), 'null');
// Single quotes are not escaped, so every attribute in the template must use
// double quotes. The row tests below are what hold that.
t.is('plain text is unchanged', esc('Engineering Manager'), 'Engineering Manager');

t.section('chip');
{
  const c = chip('strong', '#0b7a3b');
  t.ok('carries the label', c.includes('strong'));
  t.ok('carries the background', c.includes('#0b7a3b'));
  t.ok('defaults to white text', c.includes('color:#fff'));
  t.ok('is a single span', (c.match(/<span/g) || []).length === 1);
}
t.ok('the label is escaped', chip('<script>', '#000').includes('&lt;script&gt;'));

t.section('roleRow: the basics');
{
  const html = roleRow(role(), 0);
  t.ok('shows the fit score', html.includes('82'));
  t.ok('links to the posting', html.includes('href="https://x/1"'));
  t.ok('names the company and title', html.includes('Acme — Engineering Manager'));
  t.ok('shows the location', html.includes('London'));
  t.ok('shows the verdict', html.includes('strong'));
  t.ok('is one table row', (html.match(/<tr/g) || []).length === 1);
}
{
  const html = roleRow(role({ llm_fit: null, llm_verdict: null }), 0);
  t.ok('an unscored role still renders', html.includes('<tr'));
  t.ok('and says it is not scored', html.includes('not scored'));
  t.ok('with a dash for the missing score', html.includes('–'));
}
t.ok('a missing location says so', roleRow(role({ location: '' }), 0).includes('location unstated'));
t.ok('odd rows are striped', roleRow(role(), 1).includes('background:#f6f8fa'));
t.ok('even rows are not', !roleRow(role(), 0).includes('background:#f6f8fa'));

t.section('roleRow: escaping the parts that come from job boards');
{
  // A real posting title with a quote in it would otherwise terminate the
  // href attribute and swallow the rest of the row.
  const html = roleRow(role({
    company: 'A & B "Partners"',
    title: 'Manager <script>alert(1)</script>',
    url: 'https://x/1?a=1&b=2',
  }), 0);
  t.ok('no raw script tag survives', !html.includes('<script>'));
  t.ok('the title is escaped', html.includes('&lt;script&gt;'));
  t.ok('the company ampersand is escaped', html.includes('A &amp; B'));
  t.ok('the company quotes are escaped', html.includes('&quot;Partners&quot;'));
  t.ok('the url ampersand is escaped', html.includes('a=1&amp;b=2'));
  // Every attribute in the template is double-quoted and every interpolated
  // value has its double quotes escaped, so no value can break out of one.
  t.is('the href holds exactly the escaped url',
    html.match(/href="([^"]*)"/)[1], esc('https://x/1?a=1&b=2'));
}
{
  // The sharper version: a url chosen to break out of the attribute.
  const evil = 'https://x/1" onmouseover="steal()';
  const html = roleRow(role({ url: evil }), 0);
  t.is('a url cannot terminate its own attribute',
    html.match(/href="([^"]*)"/)[1], esc(evil));
  // The text still appears -- inert, inside the attribute value -- so the
  // check is that it is never a live attribute: it only ever follows &quot;.
  t.ok('and it stays inside the value rather than becoming an attribute',
    html.split('onmouseover').slice(1).every((after, i) =>
      html.split('onmouseover')[i].endsWith('&quot; ')));
}
t.ok('a gap line is escaped',
  roleRow(role({ llm_gaps: JSON.stringify(['No "Go" experience']) }), 0)
    .includes('&quot;Go&quot;'));
t.ok('a salary string is escaped',
  roleRow(role({ llm_salary: '£90k–£110k & equity' }), 0).includes('&amp; equity'));

t.section('roleRow: the detail line');
t.ok('the industry is named in full, not as a key',
  roleRow(role({ industry: 'fintech' }), 0).includes('Fintech &amp; banking'));
// The sub-sector is the more useful of the two: "Payments" says more than
// "Fintech & banking", and the digest has room for only one.
t.ok('the sub-sector wins over its parent when both are known',
  roleRow(role({ industry: 'fintech', sub_industry: 'payments' }), 0).includes('Payments'));
t.ok('and the parent is not repeated beside it',
  !roleRow(role({ industry: 'fintech', sub_industry: 'payments' }), 0).includes('Fintech &amp; banking'));
t.ok('a sub key no longer in the catalogue falls back to the industry',
  roleRow(role({ industry: 'fintech', sub_industry: 'retired-key' }), 0).includes('Fintech &amp; banking'));
t.ok('a role with no industry shows none',
  !/Fintech|SaaS|Gaming/.test(roleRow(role({ industry: null }), 0)));
// A key that is no longer in the catalogue must not print "null".
t.ok('an unknown industry key is dropped rather than printed',
  !roleRow(role({ industry: 'retired-key' }), 0).includes('null'));
// "right" is the expected case and saying so on every row is noise.
t.ok('an off level is called out', roleRow(role({ llm_level: 'above' }), 0).includes('level: above'));
t.ok('the right level is not mentioned', !roleRow(role({ llm_level: 'right' }), 0).includes('level:'));
t.ok('one other location is singular',
  roleRow(role({ variants: 2 }), 0).includes('+1 other location'));
t.ok('two others are plural',
  roleRow(role({ variants: 3 }), 0).includes('+2 other locations'));
t.ok('a single listing says nothing about variants',
  !roleRow(role({ variants: 1 }), 0).includes('other location'));

t.section('roleRow: sponsorship');
// The LLM reads the posting literally; the regex is a fallback. The regex
// was once exactly inverted, so which one wins is load-bearing.
t.ok('the LLM verdict wins over the regex',
  roleRow(role({ sponsorship: 'denied', llm_sponsorship: 'offered' }), 0).includes('sponsors'));
t.ok('the regex is used when the LLM said nothing',
  roleRow(role({ sponsorship: 'denied' }), 0).includes('NO sponsorship'));
t.ok('a denial is loud', roleRow(role({ sponsorship: 'denied' }), 0).includes('#82071e'));
t.ok('silence shows no chip at all',
  !/sponsors|NO sponsorship/.test(roleRow(role({ sponsorship: null }), 0)));

t.section('roleRow: gaps');
t.ok('no gaps renders no gap line', !roleRow(role({ llm_gaps: null }), 0).includes('Gap:'));
t.ok('an empty gap array renders no gap line',
  !roleRow(role({ llm_gaps: '[]' }), 0).includes('Gap:'));
t.ok('only the first gap is shown',
  (() => {
    const html = roleRow(role({ llm_gaps: JSON.stringify(['First gap', 'Second gap']) }), 0);
    return html.includes('First gap') && !html.includes('Second gap');
  })());

t.done();
