const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

let accessToken = localStorage.getItem('docchat_access_token') || '';
let refreshPromise = null;
let onUnauthorizedCallback = null;

export function setAccessToken(token) {
  accessToken = token || '';
  if (token) {
    localStorage.setItem('docchat_access_token', token);
  } else {
    localStorage.removeItem('docchat_access_token');
  }
}

export function getAccessToken() {
  return accessToken;
}

export function setOnUnauthorized(cb) {
  onUnauthorizedCallback = cb;
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok) {
          setAccessToken('');
          onUnauthorizedCallback?.();
          throw new Error('Session expired');
        }
        const data = await res.json();
        setAccessToken(data.accessToken);
        return data.accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

/**
 * Fetch wrapper that injects the Bearer access token, transparently retries
 * once on 401 via refresh-token rotation, and normalizes API errors.
 */
export async function apiRequest(path, options = {}, retryOn401 = true) {
  const headers = new Headers(options.headers || {});
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && retryOn401 && !path.startsWith('/auth/')) {
    try {
      await refreshAccessToken();
      return apiRequest(path, options, false);
    } catch {
      throw new Error('Your session expired. Please log in again.');
    }
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message = payload?.error?.message || `Request failed (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    err.code = payload?.error?.code;
    err.details = payload?.error?.details;
    throw err;
  }

  return payload;
}

/**
 * Consumes a POST SSE stream (`citations`, `token`, `done`, `error`) using fetch
 * ReadableStream so Authorization headers and JSON bodies work without placing
 * secrets in query strings.
 */
export async function streamChatQuestion({
  chatId,
  question,
  topK,
  signal,
  onCitations,
  onToken,
  onDone,
  onError,
}) {
  const executeFetch = async () =>
    fetch(`${API_BASE}/chats/${chatId}/messages`, {
      method: 'POST',
      credentials: 'include',
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ question, ...(topK ? { topK } : {}) }),
    });

  let response = await executeFetch();
  if (response.status === 401) {
    await refreshAccessToken();
    response = await executeFetch();
  }

  if (!response.ok) {
    const errJson = await response.json().catch(() => null);
    throw new Error(errJson?.error?.message || `Chat request failed (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';

  const processFrame = (frame) => {
    const lines = frame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    currentEvent = eventName;

    let parsed;
    try {
      parsed = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    if (currentEvent === 'citations') {
      onCitations?.(parsed);
    } else if (currentEvent === 'token') {
      onToken?.(parsed.content || '');
    } else if (currentEvent === 'done') {
      onDone?.(parsed);
    } else if (currentEvent === 'error') {
      onError?.(new Error(parsed.message || 'Streaming error'));
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        if (frame.trim()) processFrame(frame);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const frame of buffer.split(/\r?\n\r?\n/)) {
        if (frame.trim()) processFrame(frame);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
