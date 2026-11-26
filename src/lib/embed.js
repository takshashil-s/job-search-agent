import { env, pipeline } from '@huggingface/transformers';

// Run fully local: no network after the first model download, no API key.
env.allowLocalModels = true;
env.cacheDir = './data/models';

/**
 * The profile's "Posting languages" setting (want.posting_languages) picks one.
 *
 * any: multilingual, the default. A German, Dutch or French posting lands near
 *   an English resume describing the same work; MiniLM scored those barely
 *   above a forklift job. E5 expects a "query: " or "passage: " prefix;
 *   "query: " on both sides agreed best with the LLM's fit scores (0.40 vs
 *   0.27). Its similarities sit in a narrow band (mean 0.92, sd 0.013 over 400
 *   real postings), so they are mapped onto MiniLM's spread (mean 0.55, sd
 *   0.095), which the structured weights in match.js were tuned against;
 *   unmapped, a place or title bonus would swamp the text match.
 * english: about twice as fast and a 23 MB download instead of 130 MB, but
 *   effectively English-only. Its scale is the one the weights were tuned on.
 *
 * Stored vectors are tied to the model; rank.js re-embeds after a switch.
 */
export const MODELS = {
  any: { id: 'Xenova/multilingual-e5-small', prefix: 'query: ', toScore: (cos) => 7.14 * cos - 6.0 },
  english: { id: 'Xenova/all-MiniLM-L6-v2', prefix: '', toScore: (cos) => cos },
};
export const modelKey = (want = {}) => (want.posting_languages === 'english' ? 'english' : 'any');

/** Chunks stay under both models' limits (MiniLM reads ~1,000 characters). */
export const CHUNK = 900;
let model = MODELS.any;
let extractor;

export function useModel(key) {
  const next = MODELS[key] ?? MODELS.any;
  if (next !== model) { model = next; extractor = undefined; }
  return model;
}

export async function getExtractor() {
  extractor ??= await pipeline('feature-extraction', model.id, { dtype: 'q8' });
  return extractor;
}

export async function embed(text) {
  const fx = await getExtractor();
  const out = await fx(model.prefix + text.slice(0, CHUNK * 2), { pooling: 'mean', normalize: true });
  return Array.from(out.data);
}

export const toScore = (cos) => model.toScore(cos);

export async function embedMany(texts) {
  const out = [];
  for (const t of texts) out.push(await embed(t));
  return out;
}

export const chunk = (text, size = CHUNK, max = 4) => {
  const parts = [];
  for (let i = 0; i < text.length && parts.length < max; i += size) {
    parts.push(text.slice(i, i + size));
  }
  return parts.length ? parts : [''];
};

export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

export function normalize(v) {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

/** Weighted blend of header and body vectors, renormalized. */
export function blend(header, body, wHeader = 0.35) {
  if (!body) return header;
  return normalize(header.map((h, i) => wHeader * h + (1 - wHeader) * body[i]));
}
