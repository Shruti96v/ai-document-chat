import { LLMProvider, EmbeddingProvider } from './interfaces.js';
import { AppError } from '../../utils/AppError.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Parses Server-Sent Events frames (`data: ...` separated by blank lines) from a Web ReadableStream.
 */
async function* readSseDataLines(stream) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const extractFrameData = (frame) => {
    const dataLines = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    const joined = dataLines.join('\n').trim();
    return joined && joined !== '[DONE]' ? joined : null;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const data = extractFrameData(frame);
        if (data) yield data;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const data = extractFrameData(buffer);
      if (data) yield data;
    }
  } finally {
    reader.releaseLock();
  }
}

export class GeminiLLMProvider extends LLMProvider {
  constructor({ apiKey, model = 'gemini-3.5-flash-lite' }) {
    super('gemini');
    this.apiKey = apiKey;
    this.model = model;
  }

  async streamChatCompletion({ messages, onToken, signal, temperature = 0.2 }) {
    if (!this.apiKey) {
      throw new AppError(
        'GEMINI_API_KEY is not configured on the server',
        503,
        'PROVIDER_NOT_CONFIGURED'
      );
    }

    const systemMessage = messages.find((m) => m.role === 'system')?.content || '';
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(
      this.model
    )}:streamGenerateContent?alt=sse`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      signal,
      body: JSON.stringify({
        ...(systemMessage ? { systemInstruction: { parts: [{ text: systemMessage }] } } : {}),
        contents,
        generationConfig: {
          temperature,
          maxOutputTokens: 4096,
          thinkingConfig: {
            thinkingLevel: 'minimal',
          },
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new AppError(
        `Gemini API error (${response.status}): ${errorText.slice(0, 300)}`,
        response.status === 429 ? 429 : 502,
        'LLM_PROVIDER_ERROR'
      );
    }

    let fullContent = '';
    for await (const rawJson of readSseDataLines(response.body)) {
      let parsed;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        continue;
      }
      const parts = parsed?.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.text && !part.thought) {
          fullContent += part.text;
          onToken?.(part.text);
        }
      }
    }

    return { content: fullContent, model: this.model };
  }
}

export class GeminiEmbeddingProvider extends EmbeddingProvider {
  constructor({ apiKey, model = 'gemini-embedding-001', dimensions = 768 }) {
    super('gemini', dimensions);
    this.apiKey = apiKey;
    this.model = model;
  }

  async embedText(text, taskType = 'query') {
    if (!this.apiKey) {
      throw new AppError(
        'GEMINI_API_KEY is not configured on the server',
        503,
        'PROVIDER_NOT_CONFIGURED'
      );
    }

    const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(
      this.model
    )}:embedContent?key=${encodeURIComponent(this.apiKey)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: `models/${this.model}`,
        content: { parts: [{ text }] },
        taskType: taskType === 'document' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY',
        outputDimensionality: this.dimensions,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new AppError(
        `Gemini Embedding API error (${response.status}): ${errorText.slice(0, 300)}`,
        response.status === 429 ? 429 : 502,
        'EMBEDDING_PROVIDER_ERROR'
      );
    }

    const data = await response.json();
    const values = data?.embedding?.values;
    if (!Array.isArray(values)) {
      throw new AppError('Invalid embedding response from Gemini', 502, 'EMBEDDING_PROVIDER_ERROR');
    }
    return values;
  }

  async embedBatch(texts, taskType = 'document') {
    if (!this.apiKey) {
      throw new AppError(
        'GEMINI_API_KEY is not configured on the server',
        503,
        'PROVIDER_NOT_CONFIGURED'
      );
    }
    if (texts.length === 0) return [];

    // Gemini batchEmbedContents supports up to 100 items per request
    const BATCH_SIZE = 50;
    const allVectors = [];
    const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(
      this.model
    )}:batchEmbedContents?key=${encodeURIComponent(this.apiKey)}`;

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const slice = texts.slice(i, i + BATCH_SIZE);
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: slice.map((text) => ({
            model: `models/${this.model}`,
            content: { parts: [{ text }] },
            taskType: taskType === 'document' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY',
            outputDimensionality: this.dimensions,
          })),
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw new AppError(
          `Gemini batch embedding error (${response.status}): ${errorText.slice(0, 300)}`,
          response.status === 429 ? 429 : 502,
          'EMBEDDING_PROVIDER_ERROR'
        );
      }

      const data = await response.json();
      const vectors = (data?.embeddings || []).map((e) => e.values);
      if (vectors.length !== slice.length) {
        throw new AppError('Mismatched batch embedding count', 502, 'EMBEDDING_PROVIDER_ERROR');
      }
      allVectors.push(...vectors);
    }

    return allVectors;
  }
}
