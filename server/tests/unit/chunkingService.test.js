import { describe, it, expect } from 'vitest';
import { chunkPages } from '../../src/services/chunkingService.js';
import { estimateTokenCount } from '../../src/utils/math.js';

describe('chunkingService.chunkPages', () => {
  it('returns an empty array for empty or whitespace-only pages', () => {
    expect(chunkPages([])).toEqual([]);
    expect(chunkPages([{ pageNumber: 1, text: '   \n\n  ' }])).toEqual([]);
  });

  it('splits multi-page text into overlapping chunks within target token bounds', () => {
    const sentence =
      'Retrieval augmented generation improves factual accuracy by grounding responses in verified documents. ';
    const page1Text = Array.from({ length: 45 }, (_, i) => `Fact ${i + 1}: ${sentence}`).join('');
    const page2Text = Array.from({ length: 20 }, (_, i) => `Page2 Fact ${i + 1}: ${sentence}`).join('');

    const chunks = chunkPages(
      [
        { pageNumber: 1, text: page1Text },
        { pageNumber: 2, text: page2Text },
      ],
      { targetTokens: 650, overlapTokens: 100 }
    );

    expect(chunks.length).toBeGreaterThanOrEqual(3);

    // Every chunk preserves pageNumber and stays within safe bounds
    for (const chunk of chunks) {
      expect([1, 2]).toContain(chunk.pageNumber);
      expect(chunk.tokenCount).toBeGreaterThan(0);
      expect(chunk.tokenCount).toBeLessThanOrEqual(750);
    }

    // Sequential global chunkIndex across pages
    chunks.forEach((chunk, idx) => {
      expect(chunk.chunkIndex).toBe(idx);
    });

    // Verify overlap between consecutive chunks on page 1
    const page1Chunks = chunks.filter((c) => c.pageNumber === 1);
    expect(page1Chunks.length).toBeGreaterThanOrEqual(2);
    const tailWords = page1Chunks[0].text.split(/\s+/).slice(-10).join(' ');
    expect(page1Chunks[1].text).toContain(tailWords);
  });

  it('splits oversized run-on sentences without punctuation by word boundary', () => {
    const longRunOn = Array.from({ length: 500 }, (_, i) => `token${i}`).join(' ');
    const chunks = chunkPages([{ pageNumber: 3, text: longRunOn }], {
      targetTokens: 200,
      overlapTokens: 40,
    });

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.pageNumber).toBe(3);
      expect(estimateTokenCount(chunk.text)).toBeLessThanOrEqual(220);
    }
  });
});
