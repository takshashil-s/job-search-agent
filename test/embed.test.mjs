/**
 * src/lib/embed.js -- the vector maths behind the similarity half of ranking.
 *
 * Only the pure functions are covered here. getExtractor/embed load a 130 MB
 * model, which does not belong in a test that every commit runs; what matters
 * is that the maths around the model is right, because a normalisation slip
 * turns cosine similarity into a meaningless number that still sorts.
 */
import { chunk, dot, normalize, blend, CHUNK, toScore, EMBED_MODEL } from '../src/lib/embed.js';
import { suite } from './helpers.mjs';

const t = suite('embed: chunking and vector maths');
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const len = (v) => Math.hypot(...v);

t.section('chunk');
t.eq('short text is one chunk', chunk('hello', 10), ['hello']);
t.eq('exact multiples do not produce a trailing empty chunk',
  chunk('abcd', 2), ['ab', 'cd']);
t.eq('a ragged tail is kept', chunk('abcde', 2), ['ab', 'cd', 'e']);
// Empty input must still yield one chunk: the caller embeds whatever comes
// back, and an empty array would produce no vector at all.
t.eq('empty text still yields one chunk', chunk(''), ['']);
t.is('the chunk cap is honoured', chunk('a'.repeat(100), 10, 3).length, 3);
t.is('the cap truncates rather than merges', chunk('a'.repeat(100), 10, 3)[2], 'a'.repeat(10));
t.is('the default chunk size is the exported one', chunk('a'.repeat(CHUNK * 2))[0].length, CHUNK);
t.is('the default cap is four', chunk('a'.repeat(CHUNK * 10)).length, 4);

t.section('dot');
t.is('orthogonal vectors score zero', dot([1, 0], [0, 1]), 0);
t.is('identical unit vectors score one', dot([1, 0], [1, 0]), 1);
t.is('opposite vectors score minus one', dot([1, 0], [-1, 0]), -1);
t.is('a worked example', dot([1, 2, 3], [4, 5, 6]), 32);

t.section('normalize');
{
  const v = normalize([3, 4]);
  t.ok('scales to unit length', close(len(v), 1));
  t.ok('preserves direction', close(v[0], 0.6) && close(v[1], 0.8));
}
t.ok('an already-unit vector is unchanged', close(normalize([1, 0])[0], 1));
// A zero vector has no direction; dividing by its length would give NaN, and
// a NaN similarity sorts as "not greater than" every other role -- silently
// dropping it to the bottom rather than erroring.
t.eq('a zero vector does not become NaN', normalize([0, 0]), [0, 0]);
t.ok('negative components survive', close(len(normalize([-3, 4])), 1));

t.section('blend');
{
  // The title carries less signal than the body, so the default weights the
  // body higher; the result must still be a unit vector or the cosine
  // similarity it feeds is no longer a cosine.
  const b = blend([1, 0], [0, 1]);
  t.ok('the blend is renormalised', close(len(b), 1));
  t.ok('the body dominates at the default weight', b[1] > b[0]);
}
{
  const b = blend([1, 0], [0, 1], 0.5);
  t.ok('equal weights give an even split', close(b[0], b[1]));
}
{
  const b = blend([1, 0], [0, 1], 1);
  t.ok('weight one keeps only the header', close(b[0], 1) && close(b[1], 0));
}
{
  const b = blend([1, 0], [0, 1], 0);
  t.ok('weight zero keeps only the body', close(b[0], 0) && close(b[1], 1));
}
// Deferred-description sources (SmartRecruiters, Workday) have no body until
// the role survives ranking, so this path runs on every one of them.
t.eq('a missing body returns the header unchanged', blend([1, 0], null), [1, 0]);
t.eq('an undefined body returns the header unchanged', blend([0, 1], undefined), [0, 1]);


t.section('model and score scale');
t.ok('the ranking model is multilingual', /multilingual/.test(EMBED_MODEL));
// Measured over 400 real postings: E5 mean 0.918, sd 0.013. The structured
// weights in match.js were tuned for MiniLM's mean 0.55, sd 0.095.
t.ok("a typical E5 similarity lands near MiniLM's typical 0.55", close(toScore(0.918), 0.55, 0.01));
t.ok('one E5 standard deviation becomes one MiniLM standard deviation',
  close(toScore(0.931) - toScore(0.918), 0.093, 0.005));
t.ok('the best E5 match seen (0.947) stays below 1', toScore(0.947) < 1);
t.ok('order is kept', toScore(0.9) < toScore(0.91));

t.done();
