# Deployment Guide & Live Configuration

> **Security note:** Never commit actual API keys, database passwords, or JWT secrets to GitHub. Store all secrets only in Render / Vercel / local `.env` environment settings.

---

## 1. Live URLs & Repository

- **GitHub Repository:** `https://github.com/Shruti96v/ai-document-chat` (branch: `main`)
- **Frontend (Vercel):** `https://ai-document-chat-eight.vercel.app`
- **Backend API (Render):** `https://docchat-api-8d0r.onrender.com`
- **Health Check:** `https://docchat-api-8d0r.onrender.com/api/health`

---

## 2. MongoDB Atlas Configuration

- **Project / Cluster:** `AI Document Chat` / `Cluster0` (Free M0)
- **Database:** `ai_document_chat`
- **Collection:** `chunks`
- **Database User:** `shrutivaishnava96_db_user` (password stored privately in Render)
- **Network Access:** `0.0.0.0/0`
- **Connection String Format:**
  ```text
  mongodb+srv://shrutivaishnava96_db_user:<PASSWORD>@cluster0.zyifius.mongodb.net/ai_document_chat?retryWrites=true&w=majority
  ```
- **Atlas Vector Search Index (`vector_index` on `ai_document_chat.chunks`):**
  ```json
  {
    "fields": [
      {
        "type": "vector",
        "path": "embedding",
        "numDimensions": 768,
        "similarity": "cosine"
      },
      { "type": "filter", "path": "userId" },
      { "type": "filter", "path": "documentId" }
    ]
  }
  ```

---

## 3. Render Backend (`docchat-api`)

- **Runtime:** Node
- **Root Directory:** `server`
- **Branch:** `main`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Instance Type:** Free

### Environment Variables in Render
| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `CLIENT_URL` | `https://ai-document-chat-eight.vercel.app` |
| `MONGODB_URI` | `<your MongoDB Atlas URI>` |
| `VECTOR_SEARCH_MODE` | `atlas` |
| `VECTOR_INDEX_NAME` | `vector_index` |
| `JWT_ACCESS_SECRET` | `<32+ char hex secret>` |
| `JWT_REFRESH_SECRET` | `<separate 32+ char hex secret>` |
| `LLM_PROVIDER` | `gemini` |
| `GEMINI_LLM_MODEL` | `gemini-3.5-flash-lite` *(optional override; defaults to `gemini-3.5-flash-lite`)* |
| `EMBEDDING_PROVIDER` | `gemini` |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` *(default)* |
| `EMBEDDING_DIMENSIONS` | `768` |
| `GEMINI_API_KEY` | `<your Google AI Studio key>` |
| `DAILY_QUESTION_LIMIT` | `50` |

*(Redis is intentionally omitted; the backend uses in-memory LRU caching for query embeddings and MongoDB-backed daily usage tracking.)*

---

## 4. Vercel Frontend (`client`)

- **Framework Preset:** Vite
- **Root Directory:** `client`
- **Install Command:** `npm install`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

### Environment Variables in Vercel
| Key | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://docchat-api-8d0r.onrender.com/api` |

---

## 5. Redeploying After Updates

1. Commit and push to `main`:
   ```bash
   git add <files>
   git commit -m "<message>"
   git push origin main
   ```
2. **Render** auto-deploys from `main` (or trigger **Manual Deploy → Deploy latest commit** from the `docchat-api` dashboard).
3. If `client/` was not modified, Vercel does not need a rebuild; otherwise Vercel auto-deploys on push to `main`.
4. Verify `https://docchat-api-8d0r.onrender.com/api/health` returns `200 OK`, then test a question in `https://ai-document-chat-eight.vercel.app`.
