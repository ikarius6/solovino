// ─── Database Models ───────────────────────────────────────────

export interface Conversation {
  id: string;
  session_id: string;
  summary: string;
  total_tokens: number;
  last_updated: string;
}

export interface Message {
  id: number;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
  sources?: SearchResult[];
}

// ─── API Types ─────────────────────────────────────────────────

export interface ChatRequest {
  conversationId: string;
  message: string;
  model?: string;
}

export interface CreateConversationRequest {
  id?: string;
}

export interface ApiError {
  error: string;
  message: string;
  statusCode: number;
}

// ─── Config ────────────────────────────────────────────────────

export interface AppConfig {
  port: number;
  dbPath: string;
  groqApiKeys: string[];
  tokenThreshold: number;
  contextWindow: number;
  compactionModel: string;
  chatModel: string;
  tavilyApiKey: string;
  serperApiKey: string;
  pythonPath: string;
}

// ─── Search Types ───────────────────────────────────────────────

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

// ─── File Processing Types ────────────────────────────────────

export interface ProcessedFile {
  filename: string;
  content: string;
  tokens: number;
  isImage?: boolean;
  mimeType?: string;
  base64DataUrl?: string;
}

// ─── Service Types ─────────────────────────────────────────────

export interface KeySlot {
  key: string;
  client: import('groq-sdk').default;
  isAvailable: boolean;
  lastUsed: number;
  cooldownTimer?: ReturnType<typeof setTimeout>;
}

export interface GroqClientHandle {
  client: import('groq-sdk').default;
  key: string;
}
