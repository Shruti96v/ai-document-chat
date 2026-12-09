import { LLMProvider } from './interfaces.js';
import { AppError } from '../../utils/AppError.js';

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

/**
 * Groq free-tier LLM provider (OpenAI-compatible SSE streaming endpoint).
 */
export class GroqLLMProvider extends LLMProvider {
  constructor({ apiKey, model = 'llama-3.3-70b-versatile' }) {
    super('groq');
    this.apiKey = apiKey;
    this.model = model;
  }

  async streamChatCompletion({ messages, onToken, signal, temperature = 0.2 }) {
    if (!this.apiKey) {
      throw new AppError(
        'GROQ_API_KEY is not configured on the server',
        503,
        'PROVIDER_NOT_CONFIGURED'
      );
    }

    const response = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      signal,
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature,
        max_tokens: 2048,
        stream: true,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new AppError(
        `Groq API error (${response.status}): ${errorText.slice(0, 300)}`,
        response.status === 429 ? 429 : 502,
        'LLM_PROVIDER_ERROR'
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payload);
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (delta) {
              fullContent += delta;
              onToken?.(delta);
            }
          } catch {
            // Ignore malformed keep-alive fragments
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    return { content: fullContent, model: this.model };
  }
}
