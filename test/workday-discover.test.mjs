/**
 * src/lib/workday-discover.js -- guessing a company's Workday tenant.
 *
 * Workday publishes no tenant directory (every /wday/cxs discovery path
 * returns 406), so the slug has to be probed. Each candidate costs real
 * requests against a third party, so the generator must be cheap and must
 * not emit junk: a one-character slug or a duplicate is a wasted probe
 * against someone else's infrastructure.
 */
import { tenantCandidates } from '../src/lib/workday-discover.js';
import { suite } from './helpers.mjs';

const t = suite('workday-discover: tenant slug candidates');

t.section('the shape of a candidate list');
t.eq('a single word gives one candidate', tenantCandidates('Nvidia'), ['nvidia']);
// "Thermo Fisher" -> thermofisher works; the hyphenated form is a real
// Workday convention too, so both are worth one probe each.
t.eq('two words give joined, first, and hyphenated',
  tenantCandidates('Thermo Fisher'), ['thermofisher', 'thermo', 'thermo-fisher']);
t.eq('three words follow the same pattern',
  tenantCandidates('Bank of America'), ['bankofamerica', 'bank', 'bank-of-america']);

t.section('normalisation');
t.eq('case is folded', tenantCandidates('NVIDIA'), ['nvidia']);
t.eq('punctuation is dropped', tenantCandidates('Johnson & Johnson'),
  ['johnsonjohnson', 'johnson', 'johnson-johnson']);
t.eq('dots are dropped', tenantCandidates('Booking.com'), ['bookingcom']);
t.eq('commas and suffixes are flattened', tenantCandidates('Acme, Inc.'),
  ['acmeinc', 'acme', 'acme-inc']);
t.eq('surrounding whitespace is ignored', tenantCandidates('  Stripe  '), ['stripe']);
t.eq('repeated spaces do not create empty words',
  tenantCandidates('Thermo   Fisher'), ['thermofisher', 'thermo', 'thermo-fisher']);
t.eq('digits survive', tenantCandidates('N26'), ['n26']);

t.section('no wasted probes');
// Every candidate is a live request against a third party, so duplicates and
// slugs too short to be real tenants are filtered out rather than tried.
t.eq('a single word does not repeat itself three times', tenantCandidates('Monzo'), ['monzo']);
t.ok('no duplicates in any case',
  ['Acme', 'Thermo Fisher', 'Bank of America', 'A B']
    .every((n) => new Set(tenantCandidates(n)).size === tenantCandidates(n).length));
t.eq('a name that normalises to nothing yields nothing', tenantCandidates('&&&'), []);
t.eq('an empty name yields nothing', tenantCandidates(''), []);
t.eq('a two-character name is too short to probe', tenantCandidates('GE'), []);
t.ok('every candidate is long enough to be a real tenant',
  ['Acme', 'Thermo Fisher', 'Bank of America', 'IBM Corp']
    .flatMap(tenantCandidates).every((s) => s.length > 2));
t.ok('every candidate is URL-safe',
  ['Johnson & Johnson', 'Acme, Inc.', 'Booking.com', 'AT&T Mobility']
    .flatMap(tenantCandidates).every((s) => /^[a-z0-9-]+$/.test(s)));
// A short first word would otherwise be emitted on its own and probed.
t.eq('a short first word is dropped but the joined form is kept',
  tenantCandidates('GE Healthcare'), ['gehealthcare', 'ge-healthcare']);

t.done();
