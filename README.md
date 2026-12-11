# DocChat AI — Full-Stack MERN RAG Document Chat

A production-structured **AI Document Chat** application built on the **MERN** stack (MongoDB, Express, React, Node.js) with Retrieval-Augmented Generation (RAG), token-by-token Server-Sent Events (SSE) streaming, page-level source citations, JWT access/refresh authentication, Redis-backed rate limiting & embedding caching, and swappable free-tier LLM/embedding providers.

---

## Architecture

```mermaid
flowchart LR
    U[React + Tailwind UI] -->|REST + POST SSE| N[Nginx / Vite Proxy]
    N --> E[Express API]

    subgraph Server Layers
        E --> MW[Auth JWT · Zod · Rate Limit · Daily Quota · Multer]
        MW --> CTRL[Controllers]
        CTRL --> SVC[Services: Auth · Document · Chunking · Retrieval · Chat]
        SVC --> PROV[Provider Interfaces: Gemini / Groq / HuggingFace / Local / Mock]
    end

    SVC -->|Users, Docs, Chunks + Vectors, Chats, Messages| M[(MongoDB / Atlas $vectorSearch)]
    SVC -->|Query Embedding Cache + Rate Limits + Daily Quota| R[(Redis / In-Memory Fallback)]
    PROV -->|HTTPS REST / SSE| EXT[Gemini / Groq / HF APIs]
```

### Layered Backend Structure
- `routes/` — Endpoint wiring, rate limiters, Zod validation, and auth middleware.
- `controllers/` — HTTP request/response handling and SSE stream lifecycle.
- `services/` — Business logic (`authService`, `pdfService`, `chunkingService`, `embeddingService`, `cacheService`, `vectorSearchService`, `documentService`, `retrievalService`, `chatService`) plus `providers/` interfaces.
- `models/` — Mongoose schemas (`User`, `Document`, `Chunk`, `Chat`, `Message`).
- `validators/` — Zod schemas validating `body`, `params`, and `query`.
- `middleware/` — JWT verification, Multer + `%PDF-` magic-byte upload validation, centralized error handler, and Redis/memory rate limiting + daily user quotas.

---

## Tech Choices & Rationale

| Area | Choice | Reason |
| --- | --- | --- |
| **Backend** | Node.js + Express | Lightweight, fast SSE streaming (`res.write` + `AbortController`), shares JavaScript/JSON ecosystem with React. |
| **Database & Vectors** | MongoDB + Atlas `$vectorSearch` (with `auto` cosine fallback) | Stores documents, chats, messages, and chunk embeddings in one database with `userId` pre-filtering. `VECTOR_SEARCH_MODE=auto` uses native Atlas `$vectorSearch` in production and seamlessly falls back to in-process cosine similarity when running local MongoDB Community in Docker. |
| **PDF Parsing** | `pdfjs-dist` (Mozilla PDF.js) | Pure JS/ESM with exact per-page text extraction (`getPage(n)`), preserving accurate page numbers for citations without native binary dependencies. |
| **LLM & Embeddings** | Swappable interfaces (`Gemini`, `Groq`, `HuggingFace`, `Local`, `Mock`) | Free-tier friendly (`gemini-3.5-flash-lite` + `gemini-embedding-001`, or `llama-3.3-70b-versatile` on Groq + `BAAI/bge-small-en-v1.5` on HF). Swapping providers requires only changing env vars. |
| **Auth** | JWT Access (15m) + Rotating Refresh Tokens (7d) + `bcryptjs` | Short-lived stateless access tokens paired with SHA-256-hashed, DB-backed refresh tokens that rotate on use and revoke on reuse detection. |
| **Caching & Quotas** | Redis (`ioredis` + `rate-limit-redis`) with in-memory LRU fallback | Caches normalized question embeddings to cut API latency/cost and enforces per-user daily question limits, while remaining runnable without Redis. |
| **Validation** | `zod` + `AppError` centralized handler | Strict runtime schema validation for env vars and HTTP inputs, with normalized error JSON responses. |
| **Frontend** | React + Vite + Tailwind CSS | Fast build, clean responsive UI, `fetch` `ReadableStream` SSE consumer (supports `Authorization` headers on `POST`), native `<dialog>` confirmation modals. |

---

## Setup Steps

### 1. Prerequisites
- Node.js 20+ (tested on Node 24)
- MongoDB 7+ (or MongoDB Atlas cluster)
- Redis 7+ (optional; falls back to in-memory LRU cache and quota tracking)
- Free API key from [Google AI Studio (Gemini)](https://aistudio.google.com/) and/or [Groq](https://console.groq.com/)

### 2. Local Development (without Docker)

```bash
# 1. Configure server environment
cp server/.env.example server/.env
# Edit server/.env and add GEMINI_API_KEY (or GROQ_API_KEY / HF_API_KEY)
# Tip: For offline local testing with zero API keys, set:
#   LLM_PROVIDER=mock
#   EMBEDDING_PROVIDER=local
#   EMBEDDING_DIMENSIONS=384

# 2. Configure client environment
cp client/.env.example client/.env

# 3. Install dependencies & run backend
cd server
npm install
npm run dev

# 4. In a second terminal, install & run frontend
cd client
npm install
npm run dev
```
Open `http://localhost:5173`.

### 3. Docker Compose (Full Local Stack)

```bash
# Export your provider key (or set in a root .env file)
export GEMINI_API_KEY="your-gemini-api-key"

docker compose up --build
```
- **Frontend (Nginx + SPA):** `http://localhost:3000`
- **Backend API:** `http://localhost:5000/api/health`
- **MongoDB:** `localhost:27017`
- **Redis:** `localhost:6379`

### 4. MongoDB Atlas Vector Search Index (Production)
When deploying with **MongoDB Atlas**, set `VECTOR_SEARCH_MODE=atlas` (or `auto`) and create a Vector Search index named `vector_index` on the `chunks` collection:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "userId"
    },
    {
      "type": "filter",
      "path": "documentId"
    }
  ]
}
```
*(Update `numDimensions` to `384` if using `BAAI/bge-small-en-v1.5` or `local` embeddings.)*

---

## API Reference

All protected routes require `Authorization: Bearer <accessToken>`.

### Health
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |

### Authentication (`/api/auth`)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | No | Register user, hash password, issue access + refresh tokens |
| `POST` | `/api/auth/login` | No | Authenticate user, issue access + refresh tokens |
| `POST` | `/api/auth/refresh` | Cookie/Body | Rotate refresh token and return a new access token |
| `POST` | `/api/auth/logout` | Yes | Revoke current refresh token and clear cookie |
| `GET` | `/api/auth/me` | Yes | Get current user profile and daily question quota status |

### Documents (`/api/documents`)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/documents` | Yes | List current user's uploaded PDFs |
| `POST` | `/api/documents/upload` | Yes | Upload PDF (`multipart/form-data`, field `file`), extract pages, chunk, embed, and store |
| `GET` | `/api/documents/:id` | Yes | Get metadata for a single document |
| `DELETE` | `/api/documents/:id` | Yes | Delete document and all associated vector chunks |

### Chats & RAG Streaming (`/api/chats`)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/chats` | Yes | List user's conversations |
| `POST` | `/api/chats` | Yes | Create a new chat (optionally scoped to `documentIds`) |
| `GET` | `/api/chats/:id` | Yes | Get chat details and full message history with citations |
| `PATCH` | `/api/chats/:id` | Yes | Update chat title or scoped `documentIds` |
| `DELETE` | `/api/chats/:id` | Yes | Delete chat and all messages |
| `POST` | `/api/chats/:id/messages` | Yes | Stream RAG answer via SSE (`citations`, `token`, `done`, `error` events) |

---

## Tests & Evaluation

### Unit & API Tests (`Vitest` + `Supertest`)
```bash
cd server
npm test
```
- **Unit tests:** `tests/unit/chunkingService.test.js`, `tests/unit/retrievalService.test.js`
- **API tests:** `tests/api/auth.test.js`, `tests/api/chat.test.js`

### RAG Retrieval Evaluation Script (10 Questions)
```bash
cd server
npm run evaluate
# Or evaluate using Gemini embeddings:
GEMINI_API_KEY=your-key EMBEDDING_PROVIDER=gemini npm run evaluate
```
Runs 10 sample questions against a multi-page sample corpus and prints **Hit@1**, **Hit@3**, **MRR@3**, and **Fact Recall**.

---

## Limitations and Future Work

1. **Scanned / Image-Only PDFs:** `pdfjs-dist` extracts embedded text streams only; scanned PDFs without an OCR text layer return `422 NO_EXTRACTABLE_TEXT`. Future work: integrate Tesseract OCR or a multimodal PDF-to-markdown parser for scanned pages.
2. **Local Vector Fallback Scaling:** When `VECTOR_SEARCH_MODE=auto` falls back to in-process cosine similarity on standard local MongoDB, chunks for the user are loaded into Node memory. For large document libraries (>10,000 chunks/user), use MongoDB Atlas `$vectorSearch` or `mongodb/mongodb-atlas-local`.
3. **Hybrid Retrieval & Reranking:** Pure dense vector search can occasionally miss exact acronyms, part numbers, or error codes. Adding BM25 lexical search (e.g., Atlas `$search` + Reciprocal Rank Fusion) and a cross-encoder reranker would further improve precision.
4. **Background Ingestion Queue:** Large PDFs are currently processed synchronously during the `POST /api/documents/upload` request. Moving extraction and embedding into a BullMQ/Redis background worker with WebSocket/SSE progress events would prevent HTTP timeouts on 100+ page documents.
5. **Streaming Markdown & PDF Page Preview:** Rendering rich Markdown tables/code blocks in chat messages and clicking a citation pill to open the exact PDF page in a side-by-side viewer would elevate the user experience.
