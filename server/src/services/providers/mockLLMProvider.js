import { LLMProvider } from './interfaces.js';

/**
 * Deterministic mock LLM provider for offline tests and local evaluation without API keys.
 * Inspects the retrieved context passed in the user prompt and streams back a
 * grounded response (or refuses when context is empty).
 */
export class MockLLMProvider extends LLMProvider {
  constructor() {
    super('mock');
  }

  async streamChatCompletion({ messages, onToken, signal }) {
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')?.content || '';

    const contextMatch = lastUserMessage.match(/CONTEXT:\n([\s\S]*?)\n\nQUESTION:/);
    const questionMatch = lastUserMessage.match(/QUESTION:\n([\s\S]*)$/);
    const contextText = contextMatch?.[1]?.trim() || '';
    const questionText = questionMatch?.[1]?.trim() || lastUserMessage;

    let reply;
    if (!contextText || contextText === '(No relevant excerpts found)') {
      reply =
        'I could not find that information in the uploaded documents. Please upload a relevant document or rephrase your question.';
    } else {
      const firstSource = contextText.split('\n\n')[0];
      const snippetLine = firstSource.split('\n').slice(1).join(' ').trim();
      reply = `Based on the provided context for "${questionText}": ${snippetLine.slice(0, 260)}`;
    }

    const words = reply.split(/(\s+)/);
    for (const token of words) {
      if (signal?.aborted) break;
      onToken?.(token);
      await new Promise((resolve) => setTimeout(resolve, 2));
    }

    return { content: reply, model: 'mock-rag-1' };
  }
}
