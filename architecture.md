# Solovino — Architecture

A high-traffic AI chatbot powered by **Groq LLMs** with real-time streaming, SQLite long-term memory, automatic context compaction, API key rotation, web search, file uploads, and a React frontend with live markdown rendering via **streamdown**.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Monorepo** | npm workspaces (`packages/server` + `packages/web`) |
| **Backend** | Node.js ≥ 20.12, Express, TypeScript, better-sqlite3 (WAL mode) |
| **AI** | Groq SDK — Llama 4 Scout (chat), Llama 3.1 8B (compaction) |
| **Frontend** | React 18, Vite, TailwindCSS v4, streamdown |
| **Search** | Serper API (primary), Tavily API (fallback), crawl4ai (Python content extractor) |
| **File parsing** | multer, pdf-parse, mammoth |
| **Testing** | Vitest |

---

## Project Structure

```
solovino/
├── package.json                 # Root workspace config
├── tsconfig.json                # Base TypeScript config (strict, ES2022, NodeNext)
├── .env.example                 # Environment variable template
│
├── packages/
│   ├── server/                  # Backend — Express + SQLite + Groq
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── crawl.py             # Web page content extractor (crawl4ai)
│   │   └── src/
│   │       ├── index.ts         # Express app entrypoint (CORS, body parser, routes, DB init)
│   │       ├── config.ts        # Env parsing + validation (throws on missing keys)
│   │       ├── container.ts     # Dependency injection container
│   │       ├── database/
│   │       │   ├── connection.ts          # better-sqlite3 singleton, WAL mode, runs schema on connect
│   │       │   ├── schema.ts              # CREATE TABLE IF NOT EXISTS + indexes
│   │       │   └── repositories/
│   │       │       ├── conversation.repository.ts  # create, getById, updateSummary, listAll
│   │       │       └── message.repository.ts       # create, getByConversation, deleteOlderThan
│   │       ├── services/
│   │       │   ├── chat.service.ts           # Streaming + compaction + tool-calling
│   │       │   ├── key-manager.service.ts    # API key rotation + 429 cooldown
│   │       │   ├── token-counter.service.ts  # Token estimation (chars / 4 heuristic)
│   │       │   ├── web-search.service.ts     # Serper/Tavily + crawl4ai enrichment
│   │       │   └── file-processor.service.ts # File upload handling (code, text, PDF, DOCX, images)
│   │       ├── routes/
│   │       │   └── chat.routes.ts            # REST + SSE endpoints
│   │       ├── middleware/
│   │       │   ├── error-handler.ts          # Global error middleware (Groq/DB errors → JSON)
│   │       │   └── rate-limiter.ts           # In-memory per-IP rate limiting
│   │       ├── tools/
│   │       │   └── definitions.ts            # Groq function-calling tool schemas
│   │       └── types/
│   │           └── index.ts                  # Conversation, Message, ChatRequest, Config interfaces
│   │
│   └── web/                     # Frontend — Vite + React + streamdown
│       ├── package.json
│       ├── vite.config.ts       # Dev proxy: /api → localhost:5010
│       ├── index.html
│       └── src/
│           ├── main.tsx         # React 18 createRoot entrypoint
│           ├── App.tsx          # Layout: sidebar + chat window, manages activeConversationId
│           ├── index.css        # Design system (Desert Stray theme, IBM Plex typography)
│           ├── api/
│           │   └── chat.ts     # Fetch wrapper: POST /api/chat → ReadableStream, SSE parsing
│           ├── hooks/
│           │   ├── useStreamChat.ts  # Stream state, message accumulation, scroll, abort
│           │   └── useTheme.ts       # Dark/light theme toggle
│           ├── components/
│           │   ├── ChatWindow.tsx      # Main chat container (message list + input)
│           │   ├── ChatInput.tsx       # Input + send button (Enter/Shift+Enter)
│           │   ├── MessageBubble.tsx   # streamdown for assistant, plain bubble for user
│           │   ├── Sidebar.tsx         # Conversation list + "New Chat"
│           │   ├── StatusIndicator.tsx # Animated typing indicator during streaming
│           │   └── Icon.tsx
│           └── types/
│               └── index.ts
```

---

## High-Level Architecture

```
┌────────────────────┐     SSE Stream      ┌─────────────────────────┐
│                    │ ──────────────────── │                         │
│   React Frontend   │    POST /api/chat    │     Express Backend     │
│   (Vite + stream-  │ ──────────────────→  │                         │
│    down)           │                      │  ┌───────────────────┐  │
│                    │                      │  │   ChatService      │  │
└────────────────────┘                      │  │  • Stream + Compact│  │
                                            │  │  • Tool Calling    │  │
                                            │  └─────┬───────┬─────┘  │
                                            │        │       │        │
                                            │  ┌─────▼──┐ ┌──▼─────┐  │
                                            │  │KeyMgr  │ │WebSearch│  │
                                            │  │(rotate) │ │(Serper │  │
                                            │  │        │ │/Tavily) │  │
                                            │  └───┬────┘ └────────┘  │
                                            │      │                  │
                                            │  ┌───▼──────────────┐   │
                                            │  │   Groq Cloud     │   │
                                            │  │  (Llama models)  │   │
                                            │  └──────────────────┘   │
                                            │                         │
                                            │  ┌──────────────────┐   │
                                            │  │  SQLite (WAL)    │   │
                                            │  │  • conversations │   │
                                            │  │  • messages      │   │
                                            │  └──────────────────┘   │
                                            └─────────────────────────┘
```

### Component Diagram (Mermaid)

```mermaid
graph TB
    subgraph Frontend["packages/web (Vite + React)"]
        UI[ChatWindow + Sidebar]
        Hook[useStreamChat Hook]
        SD[Streamdown Renderer]
        UI --> Hook
        Hook --> SD
    end

    subgraph Backend["packages/server (Express)"]
        Routes[chat.routes.ts<br/>SSE Streaming]
        CS[ChatService<br/>Stream + Compact + Tools]
        KM[KeyManager<br/>Key Rotation]
        TC[TokenCounter]
        WS[WebSearchService<br/>Serper / Tavily]
        FP[FileProcessor<br/>PDF, DOCX, Images]
        Routes --> CS
        CS --> KM
        CS --> TC
        CS --> WS
        CS --> FP
    end

    subgraph Database["SQLite (better-sqlite3, WAL)"]
        Conv[conversations table]
        Msgs[messages table]
    end

    subgraph External["External APIs"]
        LLM["Groq Cloud<br/>Llama 4 Scout (chat)<br/>Llama 3.1 8B (compaction)"]
        Search[Serper / Tavily]
        Crawl[crawl4ai]
    end

    Hook -- "POST /api/chat (SSE)" --> Routes
    CS -- "Read/Write" --> Conv
    CS -- "Read/Write" --> Msgs
    KM -- "Rotate Keys" --> LLM
    WS --> Search
    WS --> Crawl
```

---

## Core Design Concepts

### 1. API Key Rotation (KeyManager)

The `KeyManager` class maintains a pool of Groq API keys and rotates through them. When a key receives a `429 Too Many Requests` error, it enters a configurable cooldown period and the next available key is used transparently.

```typescript
// Simplified key rotation logic
class KeyManager {
  private keys: { key: string; isAvailable: boolean; lastUsed: number }[];
  private currentIndex: number = 0;

  public getNextClient(): { client: Groq; key: string } {
    // Round-robin through available keys
    // If all keys are cooling down, reset the oldest
    // Returns client + key string for error tracking
  }

  public markAsRateLimited(key: string) {
    // Set key.isAvailable = false
    // Schedule re-enable after cooldown (default 60s)
  }
}
```

**Resilience behavior:** On a `429` error the system transparently swaps the API key and retries the request without user-visible delay. If all keys are exhausted, it resets the oldest key.

### 2. Context Compaction (Long-Term Memory)

SQLite stores both raw message history and a distilled **summary** per conversation. This allows effectively **unlimited conversation length** within a fixed context window.

**Compaction is triggered when:**

$$T_{current} > T_{threshold}$$

where $T_{current}$ is the estimated token count of the message history and $T_{threshold}$ is configurable via `TOKEN_THRESHOLD`.

**Compaction steps:**

1. Send the full message history + existing summary to a lightweight model (`COMPACTION_MODEL`, e.g. `llama-3.1-8b-instant`)
2. Generate a dense summary preserving key facts and user preferences
3. Store the new summary in the `conversations` table
4. Trim old messages, keeping only the 5 most recent
5. Subsequent requests use `summary` as system context + recent messages

```typescript
// Context assembly for a chat request
const messages = [
  { role: "system", content: `Context Summary: ${summary}` },
  ...recentMessages.map(m => ({ role: m.role, content: m.content }))
];
```

### 3. Streaming Pipeline

Responses are streamed from Groq → Express → Browser using **Server-Sent Events (SSE)**.

```mermaid
sequenceDiagram
    participant User
    participant React as React Frontend
    participant Express as Express Server
    participant ChatSvc as ChatService
    participant KeyMgr as KeyManager
    participant DB as SQLite
    participant Groq as Groq API

    User->>React: Types message
    React->>Express: POST /api/chat {conversationId, message}
    Express->>ChatSvc: streamChat(convId, message)
    ChatSvc->>DB: Save user message
    ChatSvc->>DB: Load history + summary

    alt Token count > threshold
        ChatSvc->>KeyMgr: getNextClient()
        KeyMgr-->>ChatSvc: Groq client (compaction model)
        ChatSvc->>Groq: Summarize old context
        Groq-->>ChatSvc: New summary
        ChatSvc->>DB: Update summary, trim messages
    end

    ChatSvc->>KeyMgr: getNextClient()
    KeyMgr-->>ChatSvc: Groq client (chat model)
    ChatSvc->>Groq: Stream chat completion

    loop Each chunk
        Groq-->>ChatSvc: Token chunk
        ChatSvc-->>Express: Forward chunk
        Express-->>React: SSE data event
        React->>React: Streamdown renders markdown
    end

    ChatSvc->>DB: Save full assistant response
    React->>User: Complete message displayed
```

### 4. Web Search (Tool Calling)

When the LLM determines it needs real-time information, it uses Groq's function-calling to invoke web search:

1. **Serper API** (primary) — returns Google search results
2. **Tavily API** (fallback) — alternative search provider
3. **crawl4ai** (Python) — extracts full-page content from result URLs for richer context

Web search is fully optional; without API keys the chatbot works normally.

### 5. File Uploads

Users can attach up to 5 files per message. Supported types:

| Category | Extensions |
|----------|-----------|
| **Code** | `.ts`, `.tsx`, `.js`, `.jsx`, `.py`, `.java`, `.c`, `.cpp`, `.h`, `.rs`, `.go`, `.rb`, `.php`, `.svelte`, `.vue` |
| **Text** | `.txt`, `.md`, `.html`, `.css`, `.json`, `.xml`, `.yaml`, `.yml`, `.csv`, `.sql`, `.sh`, `.env`, `.log`, `.toml`, `.ini`, `.cfg`, `.conf` |
| **Documents** | `.pdf`, `.docx` |
| **Images** | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` (sent to vision model) |

### 6. Session Isolation

Each browser tab receives a UUID session ID (sent via `X-Session-Id` header). Conversations are scoped to sessions, preventing cross-tab data leaks.

---

## Database Schema

```sql
CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    summary TEXT DEFAULT '',
    total_tokens INTEGER DEFAULT 0,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL, -- 'user', 'assistant'
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
```

SQLite runs in **WAL mode** for concurrent read performance via `better-sqlite3`.

---

## API Endpoints

All endpoints require a valid `X-Session-Id` header (UUID v4).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/chat` | Stream a chat response (SSE). Accepts `multipart/form-data` with optional file uploads |
| `GET` | `/api/conversations` | List conversations for the current session |
| `POST` | `/api/conversations` | Create a new conversation |
| `GET` | `/api/conversations/:id/messages` | Get message history for a conversation |
| `DELETE` | `/api/conversations/:id` | Delete a conversation |
| `GET` | `/health` | Health check |

### Chat request body

```
conversationId: string   (required)
message: string          (required)
files: File[]            (optional, max 10 files, 5MB each)
```

### SSE response format

```
data: {"content": "Hello! "}        # Text chunk
data: {"status": "Buscando..."}     # Status update (e.g., web search in progress)
data: {"sources": [...]}            # Search sources (if web search was used)
data: [DONE]                        # End of stream
```

---

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GROQ_API_KEYS` | **Yes** | — | Comma-separated Groq API keys (2–3 recommended) |
| `PORT` | No | `5010` | Backend server port |
| `DB_PATH` | **Yes** | — | Path to SQLite database file |
| `TOKEN_THRESHOLD` | No | `100000` | Token count that triggers context compaction |
| `CONTEXT_WINDOW` | No | `131072` | Maximum context window size |
| `COMPACTION_MODEL` | No | `llama-3.1-8b-instant` | Model used for summarization |
| `CHAT_MODEL` | No | `meta-llama/llama-4-scout-17b-16e-instruct` | Model used for chat responses |
| `SERPER_API_KEY` | No | — | Serper API key for web search |
| `TAVILY_API_KEY` | No | — | Tavily API key (fallback search) |
| `PYTHON_PATH` | No | `python` | Path to Python executable for crawl4ai |

---

## Key Dependencies

| Package | Purpose | Location |
|---------|---------|----------|
| `groq-sdk` | Groq API client with streaming | server |
| `better-sqlite3` | Synchronous SQLite3 driver (WAL mode) | server |
| `express` | HTTP server framework | server |
| `cors` | Cross-origin support | server |
| `multer` | File upload handling | server |
| `pdf-parse` | PDF text extraction | server |
| `mammoth` | DOCX text extraction | server |
| `uuid` | Conversation/session ID generation | server |
| `react` + `react-dom` | UI framework | web |
| `streamdown` | Streaming markdown renderer | web |
| `vite` | Dev server + bundler | web |
| `tailwindcss` v4 | Utility-first CSS | web |
