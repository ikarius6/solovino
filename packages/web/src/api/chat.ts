import type { Conversation, Message } from '../types';

export interface SSEChunk {
  content: string;
}

export interface GroqModel {
  id: string;
  owned_by: string;
  context_window: number;
}

// ─── Session Management ────────────────────────────────────────
const SESSION_KEY = 'solovino_session_id';

function getSessionId(): string {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

function sessionHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-Session-Id': getSessionId(),
  };
}

// ─── Centralized Fetch Wrapper ─────────────────────────────────
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1000;

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const defaultHeaders: Record<string, string> = { 'X-Session-Id': getSessionId() };
  const merged: RequestInit = {
    ...options,
    headers: { ...defaultHeaders, ...options.headers },
  };

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const response = await fetch(url, merged);

    if (response.ok) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        return response.json() as Promise<T>;
      }
      return undefined as unknown as T;
    }

    // Retry on 502/503/504 (transient server errors)
    if ([502, 503, 504].includes(response.status) && attempt < MAX_RETRIES) {
      await new Promise(r => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
      continue;
    }

    const error = await response.json().catch(() => ({ message: `HTTP ${response.status}` }));
    throw new Error(error.message || `HTTP ${response.status}`);
  }

  throw new Error('Request failed after retries');
}

/**
 * Sends a chat message and returns a ReadableStream reader for SSE chunks.
 * When files are provided, uses multipart/form-data; otherwise uses JSON.
 */
export async function sendChatMessage(
  conversationId: string,
  message: string,
  signal?: AbortSignal,
  files?: File[],
  model?: string,
): Promise<ReadableStreamDefaultReader<Uint8Array>> {
  let headers: Record<string, string>;
  let body: BodyInit;

  if (files && files.length > 0) {
    // Multipart — let browser set Content-Type with boundary
    headers = { 'X-Session-Id': getSessionId() };
    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('message', message);
    if (model) formData.append('model', model);
    for (const file of files) {
      formData.append('files', file);
    }
    body = formData;
  } else {
    headers = sessionHeaders();
    body = JSON.stringify({ conversationId, message, model });
  }

  const response = await fetch('/api/chat', {
    method: 'POST',
    headers,
    body,
    signal,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(error.message || `HTTP ${response.status}`);
  }

  if (!response.body) {
    throw new Error('Response body is empty — streaming not supported');
  }

  return response.body.getReader();
}



/**
 * Fetches all conversations.
 */
export async function fetchConversations(): Promise<Conversation[]> {
  return apiFetch<Conversation[]>('/api/conversations');
}

/**
 * Creates a new conversation.
 */
export async function createConversation(id?: string): Promise<Conversation> {
  return apiFetch<Conversation>('/api/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
}

/**
 * Fetches message history for a conversation.
 */
export async function fetchMessages(conversationId: string): Promise<{ messages: Message[] }> {
  return apiFetch<{ messages: Message[] }>(`/api/conversations/${conversationId}/messages`);
}

/**
 * Deletes a conversation.
 */
export async function deleteConversation(id: string): Promise<void> {
  return apiFetch<void>(`/api/conversations/${id}`, { method: 'DELETE' });
}

/**
 * Checks if the backend server is reachable.
 */
export async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch('/health', { signal: AbortSignal.timeout(5000) });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Fetches available Groq models.
 */
export async function fetchModels(): Promise<{ models: GroqModel[]; default: string }> {
  return apiFetch<{ models: GroqModel[]; default: string }>('/api/models');
}
