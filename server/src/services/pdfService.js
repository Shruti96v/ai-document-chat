import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { AppError } from '../utils/AppError.js';

/**
 * Extracts text page-by-page from a PDF buffer using Mozilla PDF.js.
 *
 * Key decision: Using `pdfjs-dist` page iteration instead of whole-document
 * concatenation preserves exact `pageNumber` boundaries so every RAG chunk and
 * citation points accurately to its page in the original PDF.
 */
export async function extractPdfPages(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Empty PDF buffer', 400, 'EMPTY_PDF');
  }

  let pdfDocument;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      verbosity: 0,
    });
    pdfDocument = await loadingTask.promise;
  } catch (err) {
    throw new AppError(`Failed to parse PDF file: ${err.message}`, 400, 'PDF_PARSE_ERROR');
  }

  const pageCount = pdfDocument.numPages;
  const pages = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
    const page = await pdfDocument.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Reconstruct readable lines by grouping items separated by line breaks or large Y shifts
    let lastY = null;
    const parts = [];
    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const y = item.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(lastY - y) > 4) {
        parts.push('\n');
      } else if (parts.length > 0 && !parts[parts.length - 1].endsWith('\n') && !parts[parts.length - 1].endsWith(' ')) {
        parts.push(' ');
      }
      parts.push(item.str);
      if (item.hasEOL) {
        parts.push('\n');
      }
      if (y !== undefined) lastY = y;
    }

    const cleanedText = parts
      .join('')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleanedText.length > 0) {
      pages.push({ pageNumber: pageNum, text: cleanedText });
    }
  }

  await pdfDocument.destroy();

  if (pages.length === 0) {
    throw new AppError(
      'No extractable text found in this PDF (scanned image-only PDFs are not supported yet)',
      422,
      'NO_EXTRACTABLE_TEXT'
    );
  }

  return { pageCount, pages };
}
