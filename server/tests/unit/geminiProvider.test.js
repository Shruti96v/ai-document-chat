import { describe, it, expect, vi, afterEach } from 'vitest';
import { GeminiLLMProvider } from '../../src/services/providers/geminiProvider.js';
import { createLLMProvider } from '../../src/services/providers/providerFactory.js';
import { loadEnv } from '../../src/config/env.js';

function createSseStream(events) {
  const encoder = new TextEncoder();
  const payload = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

describe('GeminiLLMProvider & GEMINI_LLM_MODEL config', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults GEMINI_LLM_MODEL to gemini-3.5-flash-lite and respects env override', () => {
    const defaultEnv = loadEnv({});
    expect(defaultEnv.GEMINI_LLM_MODEL).toBe('gemini-3.5-flash-lite');

    const defaultProvider = createLLMProvider({ ...defaultEnv, LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key' });
    expect(defaultProvider.model).toBe('gemini-3.5-flash-lite');

    const customEnv = loadEnv({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key', GEMINI_LLM_MODEL: 'gemini-3.5-flash' });
    const customProvider = createLLMProvider(customEnv);
    expect(customProvider.model).toBe('gemini-3.5-flash');
  });

  it('streams SSE tokens from streamGenerateContent?alt=sse and filters thought parts', async () => {
    const sseStream = createSseStream([
      {
        candidates: [
          {
            content: {
              parts: [
                { text: 'internal reasoning', thought: true },
                { text: 'Your first project ' },
              ],
            },
          },
        ],
      },
      {
        candidates: [
          {
            content: {
              parts: [{ text: 'is an AI Document Chat app.' }],
            },
          },
        ],
      },
    ]);

    const fetchMock = vi.fn(async () => new Response(sseStream, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const provider = new GeminiLLMProvider({ apiKey: 'fake-api-key' });
    const tokens = [];
    const result = await provider.streamChatCompletion({
      messages: [
        { role: 'system', content: 'Answer from context only.' },
        { role: 'user', content: 'Tell me about my first project.' },
      ],
      onToken: (t) => tokens.push(t),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse'
    );
    expect(init.headers['x-goog-api-key']).toBe('fake-api-key');

    const body = JSON.parse(init.body);
    expect(body.systemInstruction.parts[0].text).toBe('Answer from context only.');
    expect(body.contents).toEqual([
      { role: 'user', parts: [{ text: 'Tell me about my first project.' }] },
    ]);

    expect(tokens).toEqual(['Your first project ', 'is an AI Document Chat app.']);
    expect(result).toEqual({
      content: 'Your first project is an AI Document Chat app.',
      model: 'gemini-3.5-flash-lite',
    });
  });
});
