import { estimateTokenCount } from '../utils/math.js';

/**
 * Splits a block of text into sentence-like segments while falling back to
 * word-level splitting if a single sentence or run-on block exceeds `maxTokens`.
 */
function splitIntoBoundedUnits(text, maxTokens) {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const unitLimit = Math.max(40, Math.floor(maxTokens / 2));

  // Split on paragraph boundaries or sentence endings followed by whitespace
  const rawUnits = normalized
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);

  const bounded = [];
  for (const unit of rawUnits) {
    if (estimateTokenCount(unit) <= unitLimit) {
      bounded.push(unit);
      continue;
    }

    // Hard split oversized blocks by word count so units pack cleanly inside targetTokens
    const words = unit.split(/\s+/);
    let currentWords = [];
    for (const word of words) {
      const candidate = [...currentWords, word].join(' ');
      if (currentWords.length > 0 && estimateTokenCount(candidate) > unitLimit) {
        bounded.push(currentWords.join(' '));
        currentWords = [word];
      } else {
        currentWords.push(word);
      }
    }
    if (currentWords.length > 0) {
      bounded.push(currentWords.join(' '));
    }
  }

  return bounded;
}

/**
 * Extracts at most `overlapTokens` worth of trailing words from `text`.
 */
function takeTrailingOverlap(text, overlapTokens) {
  if (!text || overlapTokens <= 0) return '';
  const words = text.trim().split(/\s+/);
  const picked = [];
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const candidate = [words[i], ...picked].join(' ');
    if (picked.length > 0 && estimateTokenCount(candidate) > overlapTokens) {
      break;
    }
    picked.unshift(words[i]);
  }
  return picked.join(' ');
}

/**
 * Builds overlapping text chunks (~500-800 tokens by default) from extracted PDF pages.
 *
 * Key decision: Chunking happens per page rather than merging all pages together so
 * every stored chunk carries a single, unambiguous `pageNumber` for accurate citations.
 */
export function chunkPages(
  pages,
  { targetTokens = 650, overlapTokens = 100 } = {}
) {
  if (!Array.isArray(pages) || pages.length === 0) {
    return [];
  }

  const safeTarget = Math.max(100, targetTokens);
  const safeOverlap = Math.min(Math.max(0, overlapTokens), Math.floor(safeTarget / 2));

  const chunks = [];
  let globalChunkIndex = 0;

  for (const page of pages) {
    const pageText = (page.text || '').trim();
    if (!pageText) continue;

    const units = splitIntoBoundedUnits(pageText, safeTarget);
    let currentText = '';

    const flushChunk = () => {
      const trimmed = currentText.trim();
      if (!trimmed) return;
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: globalChunkIndex,
        text: trimmed,
        tokenCount: estimateTokenCount(trimmed),
      });
      globalChunkIndex += 1;
    };

    for (const unit of units) {
      const candidate = currentText ? `${currentText} ${unit}` : unit;

      if (currentText && estimateTokenCount(candidate) > safeTarget) {
        flushChunk();
        const overlapText = takeTrailingOverlap(currentText, safeOverlap);
        currentText = overlapText ? `${overlapText} ${unit}` : unit;
      } else {
        currentText = candidate;
      }
    }

    flushChunk();
  }

  return chunks;
}
