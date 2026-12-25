import { Chat } from '../models/Chat.js';
import { Message } from '../models/Message.js';
import { Document } from '../models/Document.js';
import { retrievalService } from './retrievalService.js';
import { createLLMProvider } from './providers/providerFactory.js';
import { AppError } from '../utils/AppError.js';

const NOT_FOUND_RESPONSE = "I couldn't find that in the uploaded documents.";

const SYSTEM_PROMPT = `You are a helpful, concise AI document assistant.
Answer the user's question ONLY using the provided CONTEXT from their uploaded PDFs.
Rules:
1. Write naturally and clearly, like a normal chat assistant. Avoid robotic openers like "Based on the provided documents" and do not repeat filename/page tags in the text (citations are shown separately in the UI).
2. Keep formatting clean and easy to read (short paragraphs or neat bullet points).
3. Do not use outside knowledge or invent details beyond the CONTEXT.
4. If the answer is not in the CONTEXT, reply simply: "${NOT_FOUND_RESPONSE}"`;

function isNotFoundAnswer(text) {
  return /could(?:n't| not) find that(?: information)? in the (?:uploaded|provided) documents/i.test(
    text
  );
}

export function buildRagPrompt(question, chunks) {
  if (!chunks || chunks.length === 0) {
    return `CONTEXT:\n(No relevant excerpts found)\n\nQUESTION:\n${question}`;
  }

  const formattedContext = chunks
    .map(
      (chunk, idx) =>
        `[Source ${idx + 1}: ${chunk.documentName}, Page ${chunk.pageNumber}]\n${chunk.text}`
    )
    .join('\n\n');

  return `CONTEXT:\n${formattedContext}\n\nQUESTION:\n${question}`;
}

export async function createChat({ userId, title, documentIds = [] }) {
  if (documentIds.length > 0) {
    const ownedCount = await Document.countDocuments({
      _id: { $in: documentIds },
      userId,
    });
    if (ownedCount !== documentIds.length) {
      throw new AppError('One or more selected documents were not found', 404, 'DOCUMENT_NOT_FOUND');
    }
  }

  const chat = await Chat.create({
    userId,
    title: title || 'New Chat',
    documentIds,
    lastMessageAt: new Date(),
  });

  return chat;
}

export async function listChats(userId) {
  return Chat.find({ userId })
    .sort({ lastMessageAt: -1 })
    .populate('documentIds', 'originalName pageCount status')
    .select('-__v')
    .lean();
}

export async function getChatWithMessages(userId, chatId) {
  const chat = await Chat.findOne({ _id: chatId, userId })
    .populate('documentIds', 'originalName pageCount status')
    .select('-__v')
    .lean();

  if (!chat) {
    throw new AppError('Chat not found', 404, 'CHAT_NOT_FOUND');
  }

  const messages = await Message.find({ chatId: chat._id, userId })
    .sort({ createdAt: 1 })
    .select('-__v')
    .lean();

  return { chat, messages };
}

export async function updateChat(userId, chatId, { title, documentIds }) {
  const chat = await Chat.findOne({ _id: chatId, userId });
  if (!chat) {
    throw new AppError('Chat not found', 404, 'CHAT_NOT_FOUND');
  }

  if (documentIds !== undefined) {
    if (documentIds.length > 0) {
      const ownedCount = await Document.countDocuments({
        _id: { $in: documentIds },
        userId,
      });
      if (ownedCount !== documentIds.length) {
        throw new AppError(
          'One or more selected documents were not found',
          404,
          'DOCUMENT_NOT_FOUND'
        );
      }
    }
    chat.documentIds = documentIds;
  }

  if (title !== undefined) {
    chat.title = title;
  }

  await chat.save();
  return Chat.findById(chat._id)
    .populate('documentIds', 'originalName pageCount status')
    .select('-__v')
    .lean();
}

export async function deleteChat(userId, chatId) {
  const chat = await Chat.findOneAndDelete({ _id: chatId, userId });
  if (!chat) {
    throw new AppError('Chat not found', 404, 'CHAT_NOT_FOUND');
  }
  await Message.deleteMany({ chatId: chat._id, userId });
  return { deletedId: chat._id.toString() };
}

/**
 * Executes the full RAG turn and streams tokens via SSE callbacks:
 * 1. Verify chat ownership & ensure user has at least one ready document
 * 2. Persist user message immediately
 * 3. Retrieve top-k relevant chunks (filtered strictly by `userId` & `chat.documentIds`)
 * 4. Emit `citations` event before token generation starts
 * 5. Stream LLM completion token-by-token via active `LLMProvider`
 * 6. Persist assistant message + citations and update chat title if still default
 */
export async function streamRagReply({
  userId,
  chatId,
  question,
  topK,
  signal,
  onCitations,
  onToken,
  llmProvider = createLLMProvider(),
  retrieval = retrievalService,
}) {
  const chat = await Chat.findOne({ _id: chatId, userId });
  if (!chat) {
    throw new AppError('Chat not found', 404, 'CHAT_NOT_FOUND');
  }

  const scopedDocIds = (chat.documentIds || []).map((id) => id.toString());

  // Fetch recent conversation turns BEFORE saving the new message for conversational continuity
  const recentMessages = await Message.find({ chatId: chat._id, userId })
    .sort({ createdAt: -1 })
    .limit(6)
    .select('role content')
    .lean();
  const history = recentMessages.reverse().map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const userMessage = await Message.create({
    chatId: chat._id,
    userId,
    role: 'user',
    content: question,
  });

  const { chunks, embeddingCached } = await retrieval.retrieveRelevantChunks({
    userId,
    question,
    documentIds: scopedDocIds,
    topK,
  });

  const citations = chunks.map((c) => ({
    chunkId: c.chunkId,
    documentId: c.documentId,
    documentName: c.documentName,
    pageNumber: c.pageNumber,
    snippet: c.snippet,
    score: c.score,
  }));

  onCitations?.({ citations, embeddingCached });

  const ragUserPrompt = buildRagPrompt(question, chunks);
  const llmMessages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history,
    { role: 'user', content: ragUserPrompt },
  ];

  const { content: assistantText, model } = await llmProvider.streamChatCompletion({
    messages: llmMessages,
    onToken,
    signal,
  });

  const finalContent = assistantText.trim() || NOT_FOUND_RESPONSE;
  const effectiveCitations = isNotFoundAnswer(finalContent) ? [] : citations;

  const assistantMessage = await Message.create({
    chatId: chat._id,
    userId,
    role: 'assistant',
    content: finalContent,
    citations: effectiveCitations,
  });

  if (chat.title === 'New Chat') {
    chat.title = question.slice(0, 60) + (question.length > 60 ? '...' : '');
  }
  chat.lastMessageAt = new Date();
  await chat.save();

  return {
    userMessage,
    assistantMessage,
    citations: effectiveCitations,
    embeddingCached,
    model,
  };
}
