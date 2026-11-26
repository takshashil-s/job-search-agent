import { env, pipeline } from '@huggingface/transformers';

// Run fully local: no network after the first model download, no API key.
env.allowLocalModels = true;
env.cacheDir = './data/models';

/**
 * Multilingual: a German, Dutch or French posting lands near an English resume
 * that describes the same work. all-MiniLM-L6-v2, used before, scored those
 * barely above a forklift job. Stored vectors are tied to the model; rank.js
 * re-embeds everything when EMBED_MODEL changes.
 */
export const EMBED_MODEL = 'Xenova/multilingual-e5-small';
/** Chunks stay well under E5's 512-token limit. */
export const CHUNK = 900;
// E5 expects a "query: " or "passage: " prefix. "query: " on both sides agreed
// best with the LLM's fit scores on already-scored postings (0.40 vs 0.27).
const PREFIX = 'query: ';
let extractor;

export async function getExtractor() {
  extractor ??= await pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8' });
  return extractor;
}

export async function embed(text) {
  const fx = await getExtractor();
  const out = await fx(PREFIX + text.slice(0, CHUNK * 2), { pooling: 'mean', normalize: true });
  return Array.from(out.data);
}

/**
 * E5 similarities sit in a narrow band (mean 0.92, sd 0.013 over 400 real
 * postings). The structured weights in match.js add to this number and were
 * tuned against MiniLM's spread (mean 0.55, sd 0.095), so map onto that, or a
 * place or title bonus would swamp the text match entirely.
 */
export const toScore = (cos) => 7.14 * cos - 6.0;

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
