// The config page's save-time validation, and the round trip through the
// form's own shape.
//
// These are the fields whose absence produces no error at all — just a
// digest that silently matches nothing, or an email that cannot be sent.
// Catching them on save beats discovering them from an empty inbox.
import { buildValues } from '../src/lib/formfill.js';
import { PLACES, resolvePlace } from '../src/lib/match.js';

// Mirrors validateProfile in dashboard/src/worker.js.
function validateProfile(p) {
  const bad = [];
  const titles = p.want?.titles;
  const primary = Array.isArray(titles) ? titles : titles?.primary;
  if (!primary?.length) bad.push('at least one primary title is required');
  // Nowhere picked is now a legitimate answer -- it means everywhere, and
  // nothing is marked down for where it is -- so the old "at least one
  // region" rule is gone. What IS worth refusing is a place key the
  // catalogue does not know: it would filter nothing and say nothing.
  const unknown = (p.want?.places ?? []).filter((k) => !PLACES[resolvePlace(k)]);
  if (unknown.length) bad.push(`unknown place: ${unknown.join(', ')}`);
  if (!p.identity?.email) bad.push('email is required');
  if (!(p.resume_text || '').trim() && !p.resume_file) {
    bad.push('a resume is required: paste resume_text, or set resume_file');
  }
  if (p.answers?.needs_sponsorship && !p.answers?.authorized_countries?.length) {
    bad.push('needing sponsorship but listing no authorized country means every role looks unavailable');
  }
  return bad;
}

const good = () => ({
  resume_text: 'Engineering manager with 15 years of experience.',
  want: { titles: { primary: ['Engineering Manager'], fallback: [] }, regions: ['india'] },
  identity: { name: 'A', email: 'a@b.com' },
  answers: { needs_sponsorship: true, authorized_countries: ['India'] },
  demographics: { share: false },
});

let pass = 0, total = 0;
const check = (label, got, exp) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ` -> ${JSON.stringify(got)} want ${JSON.stringify(exp)}`}`);
  if (ok) pass++;
};
const fails = (p, needle) => validateProfile(p).some((m) => m.includes(needle));

console.log('-- a complete profile saves --');
check('no complaints', validateProfile(good()), []);

console.log('\n-- refuses what would silently match nothing --');
const noTitles = good(); noTitles.want.titles.primary = [];
check('no primary titles', fails(noTitles, 'primary title'), true);
// Nowhere picked means everywhere, which is a real answer, not an error.
const noPlaces = good(); noPlaces.want.places = [];
check('nowhere picked is allowed', validateProfile(noPlaces), []);
const badPlace = good(); badPlace.want.places = ['atlantis'];
check('a place the catalogue does not know', fails(badPlace, 'unknown place'), true);
const realPlace = good(); realPlace.want.places = ['europe', 'canada', 'toronto'];
check('real places at any level', validateProfile(realPlace), []);
// A key that moved still saves: the ranker resolves it to its new place.
const movedPlace = good(); movedPlace.want.places = ['ontario', 'nordics'];
check('an old key that still resolves', validateProfile(movedPlace), []);
const noEmail = good(); noEmail.identity.email = '';
check('no email', fails(noEmail, 'email'), true);
const noResume = good(); noResume.resume_text = '   ';
check('blank resume', fails(noResume, 'resume'), true);
// Needing sponsorship with no home country makes every posting look
// unavailable, which produces an empty digest and no error anywhere.
const noCountry = good(); noCountry.answers.authorized_countries = [];
check('sponsorship with no home country', fails(noCountry, 'authorized country'), true);

console.log('\n-- resume_file is an acceptable alternative to resume_text --');
const viaFile = good(); viaFile.resume_text = ''; viaFile.resume_file = 'resume.txt';
check('resume_file counts', validateProfile(viaFile), []);

console.log('\n-- an older flat titles array still validates --');
const flat = good(); flat.want.titles = ['Engineering Manager'];
check('flat array accepted', validateProfile(flat), []);

console.log('\n-- saving refreshes what prefill uses --');
// The page writes the raw profile; the Worker recomputes the derived map in
// the same request, so the extension cannot prefill from replaced answers.
const p = good();
p.answers.notice_period = '60 days';
p.answers.current_company = 'Acme Systems';
p.identity.location = 'Bengaluru, Karnataka, India';
const v = buildValues(p);
check('notice period derived', v.noticePeriod, '60 days');
check('current company derived', v.currentCompany, 'Acme Systems');
check('country derived from location', v.country, 'India');
check('sponsorship derived as Yes', v.needsSponsorship, 'Yes');

console.log('\n-- the form round-trips one-per-line fields --');
const toLines = (a) => (a || []).join('\n');
const fromLines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const titles = ['Engineering Manager', 'Software Engineering Manager'];
check('lines survive a round trip', fromLines(toLines(titles)), titles);
check('blank lines dropped', fromLines('A\n\n  \nB'), ['A', 'B']);
check('empty textarea is an empty array', fromLines(''), []);

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
