/**
 * src/lib/dates.js -- the job board's posting date, as sent to the dashboard.
 * The formats are the ones the source adapters actually pass through.
 */
import { postedDate } from '../src/lib/dates.js';
import { suite } from './helpers.mjs';

const t = suite('dates: the job board posting date');
const NOW = Date.parse('2026-11-27T12:00:00Z');
const at = (v) => postedDate(v, NOW);

t.section('formats boards send');
t.is('ISO timestamp (Ashby, Greenhouse)', at('2026-11-03T09:30:00Z'), '2026-11-03T09:30:00.000Z');
t.is('ISO with an offset', at('2026-11-03T09:30:00+05:30'), '2026-11-03T04:00:00.000Z');
t.is('plain date (Workable)', at('2026-11-03'), '2026-11-03T00:00:00.000Z');
t.is('epoch milliseconds as a number (Lever)', at(1793664000000), '2026-11-03T00:00:00.000Z');
t.is('epoch milliseconds as text', at('1793664000000'), '2026-11-03T00:00:00.000Z');
t.is('epoch seconds', at('1793664000'), '2026-11-03T00:00:00.000Z');
t.ok('text date (SuccessFactors, RSS)', at('Nov 3, 2026')?.startsWith('2026-11-0'));

t.section('dropped');
t.is('nothing', at(null), null);
t.is('undefined', at(undefined), null);
t.is('empty', at(''), null);
t.is('not a date', at('ASAP'), null);
t.is('a future date is a placeholder', at('2027-06-01'), null);
t.is('before 2000 is a placeholder', at('1970-01-01T00:00:00Z'), null);
t.ok('today is kept', at('2026-11-27T08:00:00Z') !== null);
t.ok('a clock a few hours ahead is tolerated', at('2026-11-27T20:00:00Z') !== null);

t.done();
