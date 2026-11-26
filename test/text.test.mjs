// src/lib/text.js -- every ATS description passes through stripHtml before it
// reaches ranking or the LLM, so a decoding slip corrupts the input to both.
import { decodeEntities, stripHtml } from '../src/lib/text.js';
import { suite } from './helpers.mjs';

const t = suite('text: entity decoding and HTML stripping');

t.section('decodeEntities');
t.is('named entities', decodeEntities('Tom &amp; Jerry'), 'Tom & Jerry');
t.is('decimal numeric', decodeEntities('caf&#233;'), 'café');
t.is('hex numeric, either case', decodeEntities('&#x2014;&#X2014;'), '——');
t.is('nbsp becomes a real space', decodeEntities('a&nbsp;b'), 'a b');
t.is('curly punctuation', decodeEntities('&lsquo;a&rsquo; &ldquo;b&rdquo;'), '‘a’ “b”');
t.is('unknown entity is left alone', decodeEntities('&notareal;'), '&notareal;');
t.is('empty input', decodeEntities(), '');
// A bare ampersand is not an entity and must survive untouched, or every
// "R&D" and "Research & Development" in a posting would get mangled.
t.is('bare ampersand survives', decodeEntities('R&D and & alone'), 'R&D and & alone');

t.section('stripHtml');
t.is('tags removed', stripHtml('<p>Hello <b>world</b></p>'), 'Hello world');
t.is('empty input', stripHtml(''), '');
t.is('undefined input', stripHtml(), '');

// Greenhouse double-encodes: the body arrives as entity-encoded HTML, so one
// decode reveals the tags and a second resolves what was nested inside them.
t.is('double-encoded Greenhouse body',
  stripHtml('&lt;p&gt;Senior Engineer &amp;amp; Lead&lt;/p&gt;'),
  'Senior Engineer & Lead');

// Script and style bodies are content-free and would otherwise be ranked and
// embedded as if they were job text.
t.ok('script contents dropped', !stripHtml('<script>var x=1;</script>Real text').includes('var x'));
t.ok('style contents dropped', !stripHtml('<style>.a{color:red}</style>Real text').includes('color'));
t.is('script leaves the surrounding text', stripHtml('A<script>junk</script>B'), 'A B');

// Both <li> and </li> map to a newline, so bullets end up one blank line
// apart. That is fine for ranking and for the LLM, and pinning it here means
// a change to the tag rules shows up as a diff rather than silently.
t.is('list items become bullets',
  stripHtml('<ul><li>One</li><li>Two</li></ul>'), '- One\n\n- Two');
t.is('br becomes a newline', stripHtml('a<br>b<br/>c'), 'a\nb\nc');
t.is('block close becomes a newline', stripHtml('<div>a</div><div>b</div>'), 'a\nb');
t.is('runs of blank lines collapse to one', stripHtml('a<p></p><p></p><p></p>b'), 'a\n\nb');
t.is('repeated spaces collapse', stripHtml('a     b'), 'a b');
t.is('trailing space per line is trimmed', stripHtml('<p>a   </p><p>   b</p>'), 'a\nb');
t.is('leading and trailing whitespace is trimmed', stripHtml('   <p>a</p>   '), 'a');

// Attribute values must not leak into the text -- a long href or a tracking
// blob would otherwise be ranked as part of the description.
t.is('attributes do not leak', stripHtml('<a href="https://example.com/x?y=1">Link</a>'), 'Link');
t.ok('nbsp inside markup is decoded',
  stripHtml('<p>a&amp;nbsp;b</p>') === 'a b');

t.done();
