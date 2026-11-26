import { env, pipeline } from '@huggingface/transformers';

// Run fully local: no network after the first model download, no API key.
env.allowLocalModels = true;
env.cacheDir = './data/models';

const MODEL = 'Xenova/all-MiniLM-L6-v2';
/** MiniLM truncates at 256 word-pieces (~1000 chars), so text is chunked. */
export const CHUNK = 900;
let extractor;

export async function getExtractor() {
  // dtype 'q8' is v3+'s name for v2's `quantized: true`: the same
  // onnx/model_quantized.onnx, so vectors stored under v2 stay comparable.
  extractor ??= await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
  return extractor;
}

export async function embed(text) {
  const fx = await getExtractor();
  const out = await fx(text.slice(0, CHUNK * 2), { pooling: 'mean', normalize: true });
  return Array.from(out.data);
}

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
