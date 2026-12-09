import { Document } from '../models/Document.js';
import { Chunk } from '../models/Chunk.js';
import { extractPdfPages } from './pdfService.js';
import { chunkPages } from './chunkingService.js';
import { embeddingService } from './embeddingService.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Handles PDF ingestion end-to-end:
 * 1. Create Document record in `processing` state
 * 2. Extract page-by-page text from PDF buffer
 * 3. Split pages into overlapping 500-800 token chunks
 * 4. Generate dense embeddings in batches via EmbeddingService
 * 5. Persist Chunk documents with `userId`, `documentId`, `pageNumber`, and `documentName`
 */
export async function ingestPdfDocument({ userId, file }) {
  const docRecord = await Document.create({
    userId,
    filename: `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    originalName: file.originalname,
    mimeType: file.mimetype || 'application/pdf',
    sizeBytes: file.size,
    status: 'processing',
  });

  try {
    const { pageCount, pages } = await extractPdfPages(file.buffer);
    const chunks = chunkPages(pages, {
      targetTokens: env.CHUNK_TARGET_TOKENS,
      overlapTokens: env.CHUNK_OVERLAP_TOKENS,
    });

    if (chunks.length === 0) {
      throw new AppError('No text chunks could be created from this PDF', 422, 'EMPTY_CHUNKS');
    }

    const texts = chunks.map((c) => c.text);
    const embeddings = await embeddingService.embedDocuments(texts);

    const chunkDocs = chunks.map((chunk, idx) => ({
      userId,
      documentId: docRecord._id,
      documentName: docRecord.originalName,
      pageNumber: chunk.pageNumber,
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      tokenCount: chunk.tokenCount,
      embedding: embeddings[idx],
    }));

    await Chunk.insertMany(chunkDocs, { ordered: true });

    docRecord.pageCount = pageCount;
    docRecord.chunkCount = chunkDocs.length;
    docRecord.status = 'ready';
    await docRecord.save();

    return docRecord;
  } catch (err) {
    docRecord.status = 'failed';
    docRecord.errorMessage = err.message || 'Failed to process PDF';
    await docRecord.save();
    throw err;
  }
}

export async function listUserDocuments(userId) {
  return Document.find({ userId })
    .sort({ createdAt: -1 })
    .select('-__v')
    .lean();
}

export async function getUserDocumentById(userId, documentId) {
  const doc = await Document.findOne({ _id: documentId, userId }).select('-__v').lean();
  if (!doc) {
    throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
  }
  return doc;
}

export async function deleteUserDocument(userId, documentId) {
  const doc = await Document.findOneAndDelete({ _id: documentId, userId });
  if (!doc) {
    throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
  }
  await Chunk.deleteMany({ documentId: doc._id, userId });
  return { deletedId: doc._id.toString() };
}
