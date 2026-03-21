export interface SSEChunk {
  content: string;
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

/**
 * Sends a chat message and returns a ReadableStream reader for SSE chunks.
 * When files are provided, uses multipart/form-data; otherwise uses JSON.
 */
export async function sendChatMessage(
  conversationId: string,
  message: string,
  signal?: AbortSignal,
  files?: File[],
): Promise<ReadableStreamDefaultReader<Uint8Array>> {
  let headers: Record<string, string>;
  let body: BodyInit;

  if (files && files.length > 0) {
    // Multipart — let browser set Content-Type with boundary
    headers = { 'X-Session-Id': getSessionId() };
    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('message', message);
    for (const file of files) {
      formData.append('files', file);
    }
    body = formData;
  } else {
    headers = sessionHeaders();
    body = JSON.stringify({ conversationId, message });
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
export async function fetchConversations() {
  const response = await fetch('/api/conversations', {
    headers: { 'X-Session-Id': getSessionId() },
  });
  if (!response.ok) throw new Error('Failed to fetch conversations');
  return response.json();
}

/**
 * Creates a new conversation.
 */
export async function createConversation(id?: string) {
  const response = await fetch('/api/conversations', {
    method: 'POST',
    headers: sessionHeaders(),
    body: JSON.stringify({ id }),
  });
  if (!response.ok) throw new Error('Failed to create conversation');
  return response.json();
}

/**
 * Fetches message history for a conversation.
 */
export async function fetchMessages(conversationId: string) {
  const response = await fetch(`/api/conversations/${conversationId}/messages`, {
    headers: { 'X-Session-Id': getSessionId() },
  });
  if (!response.ok) throw new Error('Failed to fetch messages');
  return response.json();
}

/**
 * Deletes a conversation.
 */
export async function deleteConversation(id: string) {
  const response = await fetch(`/api/conversations/${id}`, {
    method: 'DELETE',
    headers: { 'X-Session-Id': getSessionId() },
  });
  if (!response.ok) throw new Error('Failed to delete conversation');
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
