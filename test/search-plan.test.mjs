/**
 * src/lib/search-plan.js -- nothing about the target role or employers is
 * hard-coded; keyword searches and the employer list come from the profile.
 */
import { searchTitles, applySearchPlan, profileCompanies } from '../src/lib/search-plan.js';
import { normaliseParsed, PARSE_SCHEMA, buildParsePrompt } from '../src/lib/profile-parse.js';
import { suite } from './helpers.mjs';

const t = suite('search plan: searches and employers from the profile');

const profile = {
  want: {
    titles: { primary: ['Senior Data Engineer', 'senior data engineer', 'Lead Data Engineer'],
      fallback: ['Data Engineer', 'Staff Data Engineer', 'Analytics Engineer'] },
    target_companies: ['Monzo', 'Wise'],
    suggested_companies: ['wise', 'Spotify', 'Globex'],
  },
  exclude: { companies: ['globex'] },
};

t.section('titles');
t.eq('primary first, de-duplicated case-insensitively, capped at four', searchTitles(profile),
  ['Senior Data Engineer', 'Lead Data Engineer', 'Data Engineer', 'Staff Data Engineer']);
t.eq('a flat title list works', searchTitles({ want: { titles: ['A', 'B'] } }), ['A', 'B']);
t.eq('no profile, no titles', searchTitles({}), []);

t.section('keyword searches');
{
  const c = applySearchPlan({ greenhouse: [{ slug: 'x' }] }, profile);
  t.eq('workable-board searches are generated from the titles', c['workable-board'].map((e) => e.query),
    ['senior data engineer', 'lead data engineer', 'data engineer', 'staff data engineer']);
  t.eq('other sources are untouched', c.greenhouse, [{ slug: 'x' }]);
}
{
  const own = [{ query: 'my own', maxPages: 2 }];
  t.eq('searches listed in companies.json win', applySearchPlan({ 'workable-board': own }, profile)['workable-board'], own);
}
t.is('no titles, no generated searches', applySearchPlan({}, {})['workable-board'], undefined);
{
  const input = { successfactors: [{ host: 'a.example' }, { host: 'b.example', query: 'kept' }] };
  const c = applySearchPlan(input, profile);
  t.is('a SuccessFactors board searches the first title', c.successfactors[0].query, 'senior data engineer');
  t.is('an explicit query is kept', c.successfactors[1].query, 'kept');
  t.is('the input is not modified', input.successfactors[0].query, undefined);
}

t.section('employers');
t.eq('named + suggested, de-duplicated, minus exclusions', profileCompanies(profile), ['Monzo', 'Wise', 'Spotify']);
t.eq('an empty profile names nobody', profileCompanies({}), []);

t.section('the parser fills the employer lists');
t.ok('the schema asks for named employers',
  Boolean(PARSE_SCHEMA.properties.want.properties.target_companies));
t.ok('and for suggestions', Boolean(PARSE_SCHEMA.properties.want.properties.suggested_companies));
t.ok('the prompt explains both', /suggested_companies: 20-40 real employers/.test(buildParsePrompt({ expectations: 'x' })));
{
  const n = normaliseParsed({
    want: { target_companies: ['Monzo', ' Monzo '], suggested_companies: ['Initech', 'Globex'] },
    exclude: { titles: [], companies: ['GLOBEX'] },
  });
  t.eq('named employers are cleaned', n.want.target_companies, ['Monzo']);
  t.eq('a suggestion the candidate excluded is dropped', n.want.suggested_companies, ['Initech']);
}

t.done();
