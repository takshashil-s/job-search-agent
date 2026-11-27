/**
 * dashboard/src/fit-filter.js -- the dashboard's Fit score filter. The page
 * runs this same function (FIT_JS), so these checks are the browser's too.
 */
import { fitMatches, FIT_JS, FIT_OPS } from '../dashboard/src/fit-filter.js';
import { PAGE } from '../dashboard/src/page.js';
import { suite } from './helpers.mjs';

const t = suite('fit filter: comparing the fit score');

t.section('each comparison, against 80');
t.ok('≥ 80 keeps 80', fitMatches(80, 'gte', '80'));
t.ok('≥ 80 drops 79', !fitMatches(79, 'gte', '80'));
t.ok('> 80 drops 80', !fitMatches(80, 'gt', '80'));
t.ok('> 80 keeps 81', fitMatches(81, 'gt', '80'));
t.ok('= 80 keeps 80', fitMatches(80, 'eq', '80'));
t.ok('= 80 drops 81', !fitMatches(81, 'eq', '80'));
t.ok('≤ 80 keeps 80', fitMatches(80, 'lte', '80'));
t.ok('≤ 80 drops 81', !fitMatches(81, 'lte', '80'));
t.ok('< 80 drops 80', !fitMatches(80, 'lt', '80'));
t.ok('< 80 keeps 79', fitMatches(79, 'lt', '80'));
t.ok('≠ 80 drops 80', !fitMatches(80, 'ne', '80'));
t.ok('≠ 80 keeps 81', fitMatches(81, 'ne', '80'));

t.section('between');
t.ok('70 to 85 keeps both ends', fitMatches(70, 'between', '70', '85') && fitMatches(85, 'between', '70', '85'));
t.ok('70 to 85 drops 86', !fitMatches(86, 'between', '70', '85'));
t.ok('the two numbers in either order', fitMatches(75, 'between', '85', '70'));
t.ok('only the first number typed so far acts as ≥', fitMatches(90, 'between', '70', '') && !fitMatches(60, 'between', '70', ''));

t.section('when it is off, and unscored roles');
t.ok('no comparison chosen: everything passes', fitMatches(10, '', '80'));
t.ok('a comparison but no number yet: everything passes', fitMatches(10, 'gte', ''));
t.ok('not a number: everything passes', fitMatches(10, 'gte', 'abc'));
t.ok('an unscored role passes while the filter is off', fitMatches(null, 'gte', ''));
t.ok('an unscored role is left out once it is on', !fitMatches(null, 'gte', '0'));
t.ok('even for ≠', !fitMatches(undefined, 'ne', '80'));
t.ok('a score sent as text still compares as a number', fitMatches('9', 'lt', '10'));

t.section('in the page');
t.ok('the page carries the same function', PAGE.includes(FIT_JS));
t.ok('every comparison is offered', FIT_OPS.every(([v]) => PAGE.includes(`value="${v}"`)));
t.ok('the filter is wired into passes()', /fitMatches\(r\.llm_fit,F\.fitOp,F\.fitA,F\.fitB\)/.test(PAGE));

t.done();
