import * as chatService from '../services/chatService.js';

export async function createChat(req, res) {
  const chat = await chatService.createChat({
    userId: req.user.userId,
    title: req.body.title,
    documentIds: req.body.documentIds,
  });
  res.status(201).json({ chat });
}

export async function listChats(req, res) {
  const chats = await chatService.listChats(req.user.userId);
  res.json({ chats });
}

export async function getChat(req, res) {
  const result = await chatService.getChatWithMessages(req.user.userId, req.params.id);
  res.json(result);
}

export async function updateChat(req, res) {
  const chat = await chatService.updateChat(req.user.userId, req.params.id, req.body);
  res.json({ chat });
}

export async function deleteChat(req, res) {
  const result = await chatService.deleteChat(req.user.userId, req.params.id);
  res.json(result);
}

function writeSseEvent(res, eventName, data) {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * Streams RAG answers over Server-Sent Events (SSE):
 * - `citations`: emitted as soon as top-k vector retrieval completes
 * - `token`: emitted incrementally as the LLM generates text
 * - `done`: emitted once persistence & quota metadata are finalized
 * - `error`: emitted if streaming fails mid-flight
 */
export async function streamMessage(req, res) {
  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  try {
    const result = await chatService.streamRagReply({
      userId: req.user.userId,
      chatId: req.params.id,
      question: req.body.question,
      topK: req.body.topK,
      signal: abortController.signal,
      onCitations: ({ citations, embeddingCached }) => {
        writeSseEvent(res, 'citations', { citations, embeddingCached });
      },
      onToken: (token) => {
        writeSseEvent(res, 'token', { content: token });
      },
    });

    writeSseEvent(res, 'done', {
      userMessageId: result.userMessage._id.toString(),
      assistantMessageId: result.assistantMessage._id.toString(),
      citations: result.citations,
      embeddingCached: result.embeddingCached,
      model: result.model,
      quota: req.quota
        ? {
            limit: req.quota.limit,
            remaining: req.quota.remaining,
            resetInSeconds: req.quota.resetInSeconds,
          }
        : undefined,
    });
  } catch (err) {
    if (!abortController.signal.aborted) {
      writeSseEvent(res, 'error', {
        code: err.code || 'STREAM_ERROR',
        message: err.message || 'Failed to generate answer',
      });
    }
  } finally {
    res.end();
  }
}
