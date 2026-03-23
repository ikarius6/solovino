// ─── Frontend Types ────────────────────────────────────────────

export interface Conversation {
  id: string;
  summary: string;
  total_tokens: number;
  last_updated: string;
}

export interface Source {
  title: string;
  url: string;
  snippet: string;
}

export interface Attachment {
  name: string;
  type: string;
  url: string;       // blob URL for local preview
  isImage: boolean;
}

export interface Message {
  id: number | string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
  sources?: Source[];
  attachments?: Attachment[];
}

export type StreamStatus = 'idle' | 'streaming' | 'error';

export interface ChatState {
  messages: Message[];
  status: StreamStatus;
  error: string | null;
}
