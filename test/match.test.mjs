import {
  titleTier, industryOf, locate, locationFit, adjustScore,
  PLACES, PLACE_KEYS, PLACE_ALIAS, LEVELS, placePath, placeLevel, placeChildren,
} from '../src/lib/match.js';

const want = {
  titles: {
    // Word order is significant, so both orderings must be listed -- "Senior
    // Engineering Manager" and "Senior Manager, Software Engineering" are
    // different phrases. profile.json lists both for the same reason.
    primary: [
      'Senior Engineering Manager',
      'Senior Software Engineering Manager',
      'Senior Manager Software Engineering',
    ],
    fallback: ['Engineering Manager', 'Software Engineering Manager', 'Head of Engineering',
      'Director of Engineering', 'VP Engineering'],
  },
  regions: ['canada', 'australia', 'nordics', 'europe'],
  remote_ok: true,
};

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(exp)}`}`);
  if (ok) pass++;
};

console.log('-- title tiers --');
check('Senior Engineering Manager', titleTier('Senior Engineering Manager, Platform', want).tier, 'primary');
check('Sr. Manager, Software Engineering', titleTier('Senior Manager, Software Engineering', want).tier, 'primary');
check('Engineering Manager', titleTier('Engineering Manager - Payments', want).tier, 'fallback');
check('Head of Engineering', titleTier('Head of Engineering', want).tier, 'fallback');
check('Director of Engineering', titleTier('Director of Engineering', want).tier, 'fallback');
check('Staff Software Engineer is IC', titleTier('Staff Software Engineer', want).tier, 'ic');
check('Principal Architect is IC', titleTier('Principal Architect', want).tier, 'ic');
check('Product Manager is lead-other', titleTier('Product Manager', want).tier, 'lead-other');

console.log('\n-- industry detection --');
check('Danske Bank', industryOf('Danske Bank', ''), 'fintech');
// Self-identification is detected...
check('explicit self-description', industryOf('Klarna', 'We are a payments platform used by millions.'), 'fintech');
// ...but vague marketing copy deliberately is not. Loosening the pattern to
// catch "building the future of payments" re-admits the false positives that
// flagged Hootsuite and Wolt. Companies that only talk about themselves this
// way are covered by want.industry_companies instead. See test/industry.test.mjs.
check('vague copy falls to the explicit list', industryOf('Klarna', 'We are building the future of payments and banking.'), null);
check('Adyen', industryOf('Adyen Payments', ''), 'fintech');
check('Spotify is not fintech', industryOf('Spotify', 'Music streaming for everyone.'), null);
check('deep incidental mention ignored', industryOf('Spotify', `${'x'.repeat(1400)} our banking partner`), null);

console.log('\n-- the place catalogue holds together --');
{
  check('keys are unique', new Set(PLACE_KEYS).size, PLACE_KEYS.length);
  check('every place has a known level',
    PLACE_KEYS.filter((k) => !LEVELS.includes(PLACES[k].level)), []);
  check('every place has a label',
    PLACE_KEYS.filter((k) => !PLACES[k].label), []);
  // A parent that does not exist would silently cut a branch off the tree.
  check('every parent exists',
    PLACE_KEYS.filter((k) => PLACES[k].parent && !PLACES[PLACES[k].parent]), []);
  // Only a continent is allowed to be a root.
  check('only continents are roots',
    PLACE_KEYS.filter((k) => !PLACES[k].parent && PLACES[k].level !== 'continent'), []);
  // A parent must sit strictly above its child, or the chain walks sideways.
  check('a parent is always coarser than its child',
    PLACE_KEYS.filter((k) => PLACES[k].parent
      && LEVELS.indexOf(placeLevel(PLACES[k].parent)) >= LEVELS.indexOf(placeLevel(k))), []);
  // Levels may be SKIPPED -- most European cities hang straight off a
  // country -- and that is the whole reason the table is flat.
  check('a city may sit directly under a country',
    placeLevel(PLACES.berlin.parent), 'country');
  // The province rung was folded away: every city is directly under its
  // country now, Canada, India and Australia included.
  check('every city sits directly under a country',
    PLACE_KEYS.filter((k) => placeLevel(k) === 'city'
      && placeLevel(PLACES[k].parent) !== 'country'), []);
  check('there is no province level', LEVELS.includes('province'), false);
  // The same token under two places makes classification depend on
  // declaration order, which is exactly what moves when someone adds a place.
  const owner = new Map();
  const dupes = [];
  for (const k of PLACE_KEYS) {
    for (const tok of PLACES[k].tokens) {
      if (tok !== tok.toLowerCase()) dupes.push(`${k}: ${tok} is not lowercase`);
      if (owner.has(tok)) dupes.push(`${tok}: ${owner.get(tok)} and ${k}`);
      else owner.set(tok, k);
    }
  }
  check('no token belongs to two places', dupes, []);
  // Everything below a continent must be reachable by walking parents up to
  // one, which is what the pickers and the fit rule both rely on.
  check('every place reaches a continent',
    PLACE_KEYS.filter((k) => placeLevel(placePath(k)[0]) !== 'continent'), []);
  check('the picker starts at the continents',
    placeChildren(null).every((k) => placeLevel(k) === 'continent'), true);

  // The top two levels are UN M49, and carrying the code is what makes that
  // checkable rather than a claim in a comment.
  const coded = PLACE_KEYS.filter((k) => ['continent', 'region'].includes(PLACES[k].level));
  check('every region and sub-region carries its M49 code',
    coded.filter((k) => !/^\d{3}$/.test(PLACES[k].m49 || '')), []);
  check('and no code is used twice',
    new Set(coded.map((k) => PLACES[k].m49)).size, coded.length);
  check('Europe is 150', PLACES.europe.m49, '150');
  check('Northern Europe is 154', PLACES['northern-europe'].m49, '154');
  check('Western Asia is 145', PLACES['western-asia'].m49, '145');
  // Renaming a key must not drop a pick that used the old one.
  check('every alias points at a real place',
    Object.values(PLACE_ALIAS).filter((k) => !PLACES[k]), []);
  check('and no alias shadows a live key',
    Object.keys(PLACE_ALIAS).filter((k) => PLACES[k]), []);
}

console.log('\n-- where a posting is --');
// locate() answers "where", never "do you want it there" -- the dashboard
// has to name a place before the profile has an opinion about it.
check('Toronto', locate('Toronto, Ontario').country, 'canada');
// M49: the Nordics, the Baltics, the UK and Ireland are all Northern Europe.
check('Stockholm', locate('Stockholm, Sweden').region, 'northern-europe');
check('and so is London', locate('London, UK').region, 'northern-europe');
check('Cyprus is Western Asia, not Southern Europe', locate('Nicosia, Cyprus').continent, 'asia');
check('and Canada is Americas', locate('Toronto, Ontario').continent, 'americas');
check('Sydney', locate('Sydney, NSW').country, 'australia');
check('Amsterdam', locate('Amsterdam, Netherlands').continent, 'europe');
check('Seattle is in the catalogue', locate('Seattle, WA').place, 'seattle');
check('and in the United States', locate('Seattle, WA').country, 'usa');
check('a place the catalogue lacks is nowhere', locate('Ulaanbaatar').place, null);
check('Bengaluru is India, wanted or not', locate('Bengaluru, India').country, 'india');
check('remote flagged', locate('Remote - US').remote, true);
check('Ukraine does not match uk', locate('Kyiv, Ukraine').country, 'ukraine');

console.log('\n-- the deepest level that matches wins --');
check('city beats country', locate('Berlin, Germany').city, 'berlin');
check('and names its country', locate('Berlin, Germany').country, 'germany');
check('a bare country stops there', locate('Germany').city, null);
check('a region word stops at the region', locate('Remote - EMEA').country, null);
check('"Victoria, BC" is Canadian', locate('Victoria, BC').country, 'canada');
check('and is the city of Victoria', locate('Victoria, BC').city, 'victoria-bc');
check('every level is filled in on the way down',
  LEVELS.map((l) => locate('Pune, Maharashtra')[l]),
  ['asia', 'southern-asia', 'india', 'pune']);
check('a level with nothing to say stays null',
  locate('Germany').city, null);
// A state or province on its own still names its country.
check('a bare Indian state is India', locate('Karnataka').country, 'india');
check('and stops at the country', locate('Karnataka').city, null);
check('a bare Canadian province is Canada', locate('Ontario, Canada').country, 'canada');
check('an Australian state is Australia', locate('Victoria, AU').country, 'australia');
check('a role carries no province field', 'province' in locate('Pune, Maharashtra'), false);

console.log('\n-- how much you want it there --');
// One rule at every level: a pick means itself and everything under it,
// until something under it is picked too, which then takes over.
const fit = (loc, w) => locationFit(locate(loc), w);
check('nothing picked means nowhere is wrong', fit('Seattle, WA', {}), 'any');
check('a continent takes everything under it', fit('Berlin, Germany', { places: ['europe'] }), 'preferred');
check('and nothing outside it', fit('Pune, India', { places: ['europe'] }), 'other');
check('a sub-region', fit('Stockholm, Sweden', { places: ['northern-europe'] }), 'preferred');
// A key that moved when the tree adopted M49 still resolves, because
// dropping a pick silently is the one thing a rename must not do.
check('and its old name still resolves',
  fit('Stockholm, Sweden', { places: ['nordics'] }), 'preferred');
check('a country', fit('Berlin, Germany', { places: ['germany'] }), 'preferred');
// A saved province pick widens to its country rather than vanishing.
check('an old province pick resolves to its country',
  fit('Toronto, Ontario', { places: ['ontario'] }), 'preferred');
check('and so takes the whole country',
  fit('Vancouver, BC', { places: ['ontario'] }), 'preferred');
check('but nothing outside it',
  fit('Pune, India', { places: ['ontario'] }), 'other');
check('a city', fit('Munich, Germany', { places: ['munich'] }), 'preferred');
// Picking something underneath supersedes the thing above it.
check('a country narrows its continent',
  fit('Paris, France', { places: ['europe', 'germany'] }), 'near');
check('and the picked one still counts',
  fit('Berlin, Germany', { places: ['europe', 'germany'] }), 'preferred');
check('a city narrows its country',
  fit('Berlin, Germany', { places: ['germany', 'munich'] }), 'near');
check('a Canadian city narrows Canada',
  fit('Vancouver, BC', { places: ['canada', 'toronto'] }), 'near');
// Siblings do not narrow each other.
check('two picks side by side are both whole',
  fit('Pune, India', { places: ['europe', 'india'] }), 'preferred');
check('and so is the other one',
  fit('Paris, France', { places: ['europe', 'india'] }), 'preferred');
// "near" is a move, "other" is a visa and an ocean.
check('near and other are not the same verdict',
  fit('Paris, France', { places: ['europe', 'germany'] })
    !== fit('Seattle, WA', { places: ['europe', 'germany'] }), true);

console.log('\n-- the older three-list shape still works --');
// regions/countries/cities meant a plain union, so an ancestor and its
// descendant in the same list meant the ancestor. Folding has to keep that.
const legacy = { regions: ['india', 'canada', 'australia', 'nordics', 'europe', 'uae'] };
check('a European role is still preferred', fit('Berlin, Germany', legacy), 'preferred');
check('so is an Indian one', fit('Pune, India', legacy), 'preferred');
check('and the Nordics did not narrow Europe', fit('Paris, France', legacy), 'preferred');
check('while elsewhere is still outside', fit('Seattle, WA', legacy), 'other');

console.log('\n-- combined scoring --');
const base = 0.60;
const semStockholm = adjustScore(base, { title: 'Senior Engineering Manager', company: 'Spotify', location: 'Stockholm, Sweden' }, want);
const icStockholm = adjustScore(base, { title: 'Staff Software Engineer', company: 'Spotify', location: 'Stockholm, Sweden' }, want);
const semTexas = adjustScore(base, { title: 'Senior Engineering Manager', company: 'Dell', location: 'Round Rock, TX' }, want);
const dirBank = adjustScore(base, { title: 'Director of Engineering', company: 'Danske Bank', location: 'Copenhagen, Denmark' }, want);
const dirRetail = adjustScore(base, { title: 'Director of Engineering', company: 'Zalando', location: 'Berlin, Germany', description: 'Zalando is a leading e-commerce platform for fashion.' }, want);

check('Senior EM in Nordics beats IC same place', semStockholm.score > icStockholm.score, true);
check('Senior EM in Nordics beats same title in Texas', semStockholm.score > semTexas.score, true);
check('Director at a bank scores as a match', dirBank.score > base, true);
// The industry gate is gone: a Director title counts the same wherever it
// is, and only region and sponsorship move the number now.
check('Director at a retailer also scores as a match', dirRetail.score > base, true);
check('industry no longer separates the two', dirBank.score === dirRetail.score, true);
check('industry is labelled for the bank', dirBank.industry, 'fintech');
check('and for the retailer', dirRetail.industry, 'ecommerce');

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
