/**
 * Estimates token count deterministically without heavyweight WASM tokenizers.
 * English prose averages ~4 characters or ~0.75 words per BPE token; taking a
 * conservative word-and-char heuristic keeps chunk sizes safely within the
 * 500-800 token window across Gemini, Llama, and OpenAI tokenizers.
 */
export function estimateTokenCount(text) {
  if (!text || typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const wordCount = trimmed.split(/\s+/).length;
  const charBased = Math.ceil(trimmed.length / 4);
  const wordBased = Math.ceil(wordCount * 1.33);
  return Math.max(wordBased, charBased);
}

/**
 * Computes cosine similarity between two dense embedding vectors.
 * Used by local cosine vector search fallback and evaluation scripts.
 */
export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
