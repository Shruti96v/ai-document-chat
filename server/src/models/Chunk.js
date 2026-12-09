import mongoose from 'mongoose';

/**
 * Chunk model stores individual overlapping text segments extracted from PDFs
 * along with dense vector embeddings and citation metadata (`documentId`,
 * `documentName`, `pageNumber`, `userId`).
 *
 * Key decision: Storing `userId` and `documentName` directly on Chunk enables
 * MongoDB Atlas `$vectorSearch` pre-filtering (`filter: { userId }`) without
 * post-filter joins, guaranteeing strict tenant isolation at retrieval time.
 */
const chunkSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    documentName: {
      type: String,
      required: true,
      trim: true,
    },
    pageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    text: {
      type: String,
      required: true,
    },
    tokenCount: {
      type: Number,
      required: true,
    },
    embedding: {
      type: [Number],
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

chunkSchema.index({ userId: 1, documentId: 1, chunkIndex: 1 });

export const Chunk = mongoose.models.Chunk || mongoose.model('Chunk', chunkSchema);
