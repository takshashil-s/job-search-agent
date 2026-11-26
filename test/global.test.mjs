/**
 * The location catalogue is for an international audience: every inhabited
 * continent, the major job markets in each, and the name collisions that
 * come with covering them (Cambridge, Mexico, San José, IN/CA/WA codes).
 */
import { locate, locationFit, adjustScore, PLACES, PLACE_KEYS, resolvePlace } from '../src/lib/match.js';
import { normalisePlaces } from '../src/lib/profile-parse.js';
import { suite } from './helpers.mjs';

const t = suite('global location coverage');

t.section('every continent and M49 sub-region with a job market is present');
for (const k of ['europe', 'asia', 'americas', 'oceania', 'africa',
  'northern-america', 'central-america', 'south-america', 'eastern-asia', 'south-eastern-asia',
  'southern-asia', 'western-asia', 'northern-africa', 'western-africa', 'eastern-africa', 'southern-africa']) {
  t.ok(`${k} exists`, Boolean(PLACES[k]));
}

t.section('one posting per region lands where it should');
for (const [loc, country, city] of [
  ['San Francisco, CA', 'usa', 'san-francisco'], ['New York, NY', 'usa', 'new-york'],
  ['Remote - United States', 'usa', null], ['Toronto, ON, Canada', 'canada', 'toronto'],
  ['Mexico City, CDMX', 'mexico', 'mexico-city'], ['São Paulo, SP, Brazil', 'brazil', 'sao-paulo'],
  ['Bogotá, Colombia', 'colombia', 'bogota'], ['London, UK', 'uk', 'london'],
  ['Berlin, Germany', 'germany', 'berlin'], ['Lagos, Nigeria', 'nigeria', 'lagos'],
  ['Nairobi, Kenya', 'kenya', 'nairobi'], ['Cape Town, South Africa', 'south-africa', 'cape-town'],
  ['Cairo, Egypt', 'egypt', 'cairo'], ['Dubai, UAE', 'uae', 'dubai'],
  ['Tel Aviv, Israel', 'israel', 'tel-aviv'], ['Bengaluru, Karnataka, India', 'india', 'bengaluru'],
  ['Singapore', 'singapore', null], ['Tokyo, Japan', 'japan', 'tokyo'],
  ['Seoul, South Korea', 'south-korea', 'seoul'], ['Taguig, Metro Manila', 'philippines', 'manila'],
  ['Jakarta, Indonesia', 'indonesia', 'jakarta'], ['Sydney, NSW', 'australia', 'sydney'],
]) {
  const l = locate(loc);
  t.is(`${loc} -> ${country}`, l.country, country);
  if (city) t.is(`${loc} -> ${city}`, l.city, city);
}

t.section('names that exist in more than one place');
t.is('Cambridge, MA is Boston', locate('Cambridge, MA').city, 'boston');
t.is('Cambridge, UK is Cambridge', locate('Cambridge, UK').city, 'cambridge');
t.is('New Mexico is the US, not Mexico', locate('Albuquerque, New Mexico').country, 'usa');
t.is('Bengaluru, IN is India, not Indiana', locate('Bengaluru, IN').country, 'india');
t.is('Vancouver, BC, CA is Canada, not California', locate('Vancouver, BC, CA').country, 'canada');
t.is('Perth, WA is Australia, not Washington', locate('Perth, WA').country, 'australia');
t.is('Santiago de Compostela is Spain, not Chile', locate('Santiago de Compostela, Spain').country, 'spain');
t.is('San José, Costa Rica is not the Bay Area', locate('San José, Costa Rica').country, 'costa-rica');

t.section('picking places anywhere in the world');
t.is('Africa takes Lagos', locationFit(locate('Lagos, Nigeria'), { places: ['africa'] }), 'preferred');
t.is('South-east Asia takes Singapore', locationFit(locate('Singapore'), { places: ['south-eastern-asia'] }), 'preferred');
t.is('the US does not take Toronto', locationFit(locate('Toronto, Canada'), { places: ['usa'] }), 'other');
t.eq('the parser resolves everyday names', normalisePlaces(['United States', 'Southeast Asia', 'Bay Area']),
  ['usa', 'south-eastern-asia']);
t.eq('and LATAM, being the Americas, absorbs them', normalisePlaces(['United States', 'LATAM']), ['americas']);
t.is('"US" is an alias for the United States', resolvePlace('us'), 'usa');

t.section('home country, however the candidate writes it');
const job = (location) => ({ title: 'Data Engineer', location, description: 'We are unable to provide visa sponsorship.' });
const want = { titles: { primary: ['Data Engineer'] }, places: [] };
for (const name of ['United States', 'USA', 'US', 'U.S.', 'usa']) {
  const r = adjustScore(0.5, job('Seattle, WA'), want, { needsSponsorship: true, homeCountries: [name] });
  t.is(`"${name}" makes Seattle home`, r.sponsorship, 'n/a');
}
{
  const r = adjustScore(0.5, job('Berlin, Germany'), want, { needsSponsorship: true, homeCountries: ['US'] });
  t.is('and Berlin still abroad', r.sponsorship, 'denied');
}
{
  const r = adjustScore(0.5, job('Lagos, Nigeria'), want, { needsSponsorship: true, homeCountries: ['Nigeria'] });
  t.is('a Nigerian candidate is at home in Lagos', r.sponsorship, 'n/a');
}

t.section('catalogue hygiene');
t.is('keys stay unique', new Set(PLACE_KEYS).size, PLACE_KEYS.length);
{
  // A token claimed by two places makes the winner depend on file order.
  const owner = new Map(); const clash = [];
  for (const k of PLACE_KEYS) for (const tok of PLACES[k].tokens) {
    if (owner.has(tok)) clash.push(`${tok}: ${owner.get(tok)} / ${k}`); else owner.set(tok, k);
  }
  t.eq('no token belongs to two places', clash, []);
}

t.done();
