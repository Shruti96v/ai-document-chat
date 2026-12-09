/**
 * RAG Retrieval Quality Evaluation Script
 *
 * Runs 10 representative questions with expected source pages and answer facts
 * through the actual chunking, embedding, caching, and vector retrieval pipeline.
 * Reports Hit@3, Mean Reciprocal Rank (MRR@3), and expected-fact recall.
 *
 * Usage:
 *   npm run evaluate                      # Uses local deterministic embeddings (offline)
 *   EMBEDDING_PROVIDER=gemini GEMINI_API_KEY=... npm run evaluate
 */

import mongoose from 'mongoose';
import { chunkPages } from '../src/services/chunkingService.js';
import { CacheService } from '../src/services/cacheService.js';
import { EmbeddingService } from '../src/services/embeddingService.js';
import { VectorSearchService } from '../src/services/vectorSearchService.js';
import { RetrievalService } from '../src/services/retrievalService.js';
import { createEmbeddingProvider } from '../src/services/providers/providerFactory.js';

const SAMPLE_CORPUS = [
  {
    documentId: new mongoose.Types.ObjectId(),
    documentName: 'company-handbook.pdf',
    pages: [
      {
        pageNumber: 1,
        text: 'Welcome to Acme Cloud Corp. Standard working hours are 9:00 AM to 5:30 PM local time, with flexible core collaboration hours between 10:00 AM and 3:00 PM.',
      },
      {
        pageNumber: 2,
        text: 'Paid Time Off Policy: Full-time employees receive 22 days of paid annual vacation leave and 12 paid sick days per year. Unused vacation up to 5 days may roll over into Q1.',
      },
      {
        pageNumber: 3,
        text: 'Remote Work Stipend: Every employee is eligible for a one-time $1,200 home office equipment reimbursement and a $75 monthly internet allowance.',
      },
      {
        pageNumber: 4,
        text: 'Parental Leave: Primary and secondary caregivers receive 16 weeks of 100% paid parental leave within the first 12 months following birth or adoption.',
      },
      {
        pageNumber: 5,
        text: 'Travel Expenses: Economy airfare is covered for domestic trips. International flights exceeding 8 hours qualify for premium economy booking.',
      },
    ],
  },
  {
    documentId: new mongoose.Types.ObjectId(),
    documentName: 'security-architecture.pdf',
    pages: [
      {
        pageNumber: 1,
        text: 'Authentication Standard: Access tokens use HS256 or RS256 signed JWTs with a strict 15-minute expiration. Refresh tokens expire after 7 days and rotate on every refresh request.',
      },
      {
        pageNumber: 2,
        text: 'Encryption Controls: All customer data at rest is encrypted using AES-256-GCM. All external and internal service-to-service traffic must enforce TLS 1.3.',
      },
      {
        pageNumber: 3,
        text: 'Incident Response SLA: Critical (P0) security incidents must be acknowledged within 15 minutes and escalated to the on-call CISO delegate immediately.',
      },
      {
        pageNumber: 4,
        text: 'Password Policy: Passwords must be at least 12 characters and hashed with bcrypt (cost factor 12) or Argon2id before database persistence.',
      },
      {
        pageNumber: 5,
        text: 'Backup Retention: Automated encrypted MongoDB snapshots run every 6 hours and are retained for 35 days across two geographically isolated regions.',
      },
    ],
  },
];

const EVAL_DATASET = [
  {
    id: 1,
    question: 'How many paid annual vacation days do full-time employees get?',
    expectedDocument: 'company-handbook.pdf',
    expectedPage: 2,
    expectedAnswer: '22 days of paid annual vacation leave',
    mustContain: ['22 days', 'vacation'],
  },
  {
    id: 2,
    question: 'What is the home office equipment stipend amount?',
    expectedDocument: 'company-handbook.pdf',
    expectedPage: 3,
    expectedAnswer: '$1,200 one-time home office equipment reimbursement',
    mustContain: ['1,200', 'home office'],
  },
  {
    id: 3,
    question: 'How many weeks of paid parental leave are offered?',
    expectedDocument: 'company-handbook.pdf',
    expectedPage: 4,
    expectedAnswer: '16 weeks of 100% paid parental leave',
    mustContain: ['16 weeks', 'parental leave'],
  },
  {
    id: 4,
    question: 'When can employees book premium economy airfare?',
    expectedDocument: 'company-handbook.pdf',
    expectedPage: 5,
    expectedAnswer: 'International flights exceeding 8 hours qualify for premium economy',
    mustContain: ['8 hours', 'premium economy'],
  },
  {
    id: 5,
    question: 'What are the core collaboration hours?',
    expectedDocument: 'company-handbook.pdf',
    expectedPage: 1,
    expectedAnswer: '10:00 AM to 3:00 PM',
    mustContain: ['10:00 am', '3:00 pm'],
  },
  {
    id: 6,
    question: 'How long do JWT access tokens remain valid before expiring?',
    expectedDocument: 'security-architecture.pdf',
    expectedPage: 1,
    expectedAnswer: '15-minute expiration for JWT access tokens',
    mustContain: ['15-minute', 'jwt'],
  },
  {
    id: 7,
    question: 'Which encryption algorithms are required at rest and in transit?',
    expectedDocument: 'security-architecture.pdf',
    expectedPage: 2,
    expectedAnswer: 'AES-256-GCM at rest and TLS 1.3 in transit',
    mustContain: ['aes-256-gcm', 'tls 1.3'],
  },
  {
    id: 8,
    question: 'What is the acknowledgment SLA for a P0 security incident?',
    expectedDocument: 'security-architecture.pdf',
    expectedPage: 3,
    expectedAnswer: 'Critical (P0) incidents must be acknowledged within 15 minutes',
    mustContain: ['15 minutes', 'p0'],
  },
  {
    id: 9,
    question: 'What hashing algorithms and cost factor are required for passwords?',
    expectedDocument: 'security-architecture.pdf',
    expectedPage: 4,
    expectedAnswer: 'bcrypt (cost factor 12) or Argon2id',
    mustContain: ['bcrypt', 'argon2id'],
  },
  {
    id: 10,
    question: 'How often do automated MongoDB backups run and how long are they kept?',
    expectedDocument: 'security-architecture.pdf',
    expectedPage: 5,
    expectedAnswer: 'Every 6 hours, retained for 35 days',
    mustContain: ['6 hours', '35 days'],
  },
];

async function runEvaluation() {
  const providerMode = process.env.GEMINI_API_KEY
    ? process.env.EMBEDDING_PROVIDER || 'gemini'
    : 'local';

  const provider = createEmbeddingProvider({
    EMBEDDING_PROVIDER: providerMode,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
    GEMINI_EMBEDDING_MODEL: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
    HF_API_KEY: process.env.HF_API_KEY || '',
    HF_EMBEDDING_MODEL: process.env.HF_EMBEDDING_MODEL || 'BAAI/bge-small-en-v1.5',
    EMBEDDING_DIMENSIONS: providerMode === 'local' ? 384 : 768,
  });

  const cache = new CacheService({ memoryMaxEntries: 100, defaultTtlSeconds: 300 });
  const embeddingService = new EmbeddingService({ provider, cache });

  // Index sample corpus into in-memory chunk store
  const indexedChunks = [];
  for (const doc of SAMPLE_CORPUS) {
    const chunks = chunkPages(doc.pages, { targetTokens: 650, overlapTokens: 100 });
    const vectors = await embeddingService.embedDocuments(chunks.map((c) => c.text));
    chunks.forEach((chunk, idx) => {
      indexedChunks.push({
        _id: new mongoose.Types.ObjectId(),
        documentId: doc.documentId,
        documentName: doc.documentName,
        pageNumber: chunk.pageNumber,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        embedding: vectors[idx],
      });
    });
  }

  const mockChunkModel = {
    find: () => ({
      select: () => ({
        lean: async () => indexedChunks,
      }),
    }),
  };

  const vectorSearch = new VectorSearchService({ chunkModel: mockChunkModel, mode: 'cosine' });
  const retrieval = new RetrievalService({
    embeddingService,
    vectorSearchService: vectorSearch,
    defaultTopK: 3,
    minScore: 0.01,
  });

  const userId = new mongoose.Types.ObjectId().toString();
  let hitsAt1 = 0;
  let hitsAt3 = 0;
  let mrrSum = 0;
  let factRecallHits = 0;

  console.log(`\n=== RAG Retrieval Evaluation (${provider.name}, k=3, ${EVAL_DATASET.length} questions) ===\n`);

  for (const item of EVAL_DATASET) {
    const { chunks } = await retrieval.retrieveRelevantChunks({
      userId,
      question: item.question,
      topK: 3,
    });

    const matchIndex = chunks.findIndex(
      (c) => c.documentName === item.expectedDocument && c.pageNumber === item.expectedPage
    );

    const hitAt1 = matchIndex === 0;
    const hitAt3 = matchIndex >= 0;
    const rr = hitAt3 ? 1 / (matchIndex + 1) : 0;

    if (hitAt1) hitsAt1 += 1;
    if (hitAt3) hitsAt3 += 1;
    mrrSum += rr;

    const combinedText = chunks.map((c) => c.text.toLowerCase()).join(' ');
    const allFactsPresent = item.mustContain.every((kw) =>
      combinedText.includes(kw.toLowerCase())
    );
    if (allFactsPresent) factRecallHits += 1;

    const topCitation = chunks[0]
      ? `${chunks[0].documentName} p.${chunks[0].pageNumber} (${chunks[0].score.toFixed(3)})`
      : 'none';

    console.log(
      `[Q${String(item.id).padStart(2, '0')}] ${hitAt1 ? 'HIT@1' : hitAt3 ? 'HIT@3' : 'MISS '} | FactRecall=${allFactsPresent ? 'PASS' : 'FAIL'} | Top=${topCitation} | Expected=${item.expectedDocument} p.${item.expectedPage}`
    );
  }

  const total = EVAL_DATASET.length;
  console.log('\n--- Summary ---');
  console.log(`Hit@1:       ${hitsAt1}/${total} (${((hitsAt1 / total) * 100).toFixed(1)}%)`);
  console.log(`Hit@3:       ${hitsAt3}/${total} (${((hitsAt3 / total) * 100).toFixed(1)}%)`);
  console.log(`MRR@3:       ${(mrrSum / total).toFixed(3)}`);
  console.log(`Fact Recall: ${factRecallHits}/${total} (${((factRecallHits / total) * 100).toFixed(1)}%)\n`);

  if (hitsAt3 < total) {
    process.exitCode = 1;
  }
}

runEvaluation().catch((err) => {
  console.error('Evaluation failed:', err);
  process.exit(1);
});
