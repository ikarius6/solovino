# Solovino — Chatbot Architecture

A high-traffic chatbot with Groq-powered streaming, SQLite long-term memory with automatic context compaction, API key rotation, and a React frontend using **streamdown** for live markdown rendering.

## User Review Required

> [!IMPORTANT]
> **Monorepo vs. Separate Repos**: This plan uses a **monorepo with workspaces** (`packages/server` + `packages/web`). If you'd prefer two separate repos or a single flat project, let me know.

> [!IMPORTANT]
> **Deployment Target**: The plan assumes a Node.js server (Express/Hono). If you're targeting serverless (Vercel Edge, Cloudflare Workers), the SQLite strategy and streaming approach would need adjustment.

> [!WARNING]
> **Groq API Keys**: You'll need at least 2–3 Groq API keys for the rotation pool to be effective. The `.env` file will hold them comma-separated.

---

## Project Structure

```
solovino/
├── package.json                  # Root workspace config
├── tsconfig.json                 # Base TS config
├── .env                          # API keys (gitignored)
├── .gitignore
├── base.md                       # Original plan (already exists)
│
├── packages/
│   ├── server/                   # Backend — Express + SQLite + Groq
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── src/
│   │   │   ├── index.ts                  # Server entrypoint (Express app)
│   │   │   ├── config.ts                 # Env parsing, constants
│   │   │   ├── database/
│   │   │   │   ├── connection.ts         # SQLite singleton via better-sqlite3
│   │   │   │   ├── schema.ts             # CREATE TABLE statements + migrations
│   │   │   │   └── repositories/
│   │   │   │       ├── conversation.repository.ts
│   │   │   │       └── message.repository.ts
│   │   │   ├── services/
│   │   │   │   ├── key-manager.service.ts    # API key rotation + cooldown
│   │   │   │   ├── chat.service.ts           # Streaming + compaction logic
│   │   │   │   └── token-counter.service.ts  # Token estimation utility
│   │   │   ├── routes/
│   │   │   │   └── chat.routes.ts            # POST /api/chat, GET /api/conversations
│   │   │   ├── middleware/
│   │   │   │   ├── error-handler.ts          # Global error handling
│   │   │   │   └── rate-limiter.ts           # Per-IP rate limiting
│   │   │   └── types/
│   │   │       └── index.ts                  # Shared interfaces & types
│   │   └── data/
│   │       └── solovino.db               # SQLite file (gitignored)
│   │
│   └── web/                      # Frontend — Vite + React + streamdown
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       ├── index.html
│       └── src/
│           ├── main.tsx                   # React entrypoint
│           ├── App.tsx                    # Router + layout
│           ├── index.css                  # Global design system
│           ├── api/
│           │   └── chat.ts               # fetch() wrapper for streaming
│           ├── hooks/
│           │   └── useStreamChat.ts       # Custom hook: manages stream state
│           ├── components/
│           │   ├── ChatWindow.tsx         # Main chat container
│           │   ├── MessageBubble.tsx      # Single message w/ streamdown
│           │   ├── ChatInput.tsx          # Input field + send button
│           │   ├── Sidebar.tsx            # Conversation list
│           │   └── StatusIndicator.tsx    # Streaming/typing indicator
│           └── types/
│               └── index.ts              # Frontend-specific types
```

---

## Proposed Changes

### Root Config

#### [NEW] [package.json](file:///d:/Aplicaciones/solovino/package.json)
Workspace root with `npm workspaces` pointing to `packages/*`. Scripts for concurrent dev startup.

#### [NEW] [tsconfig.json](file:///d:/Aplicaciones/solovino/tsconfig.json)
Base TypeScript config: `strict: true`, `ES2022` target, `NodeNext` module resolution. Extended by both packages.

#### [NEW] [.env](file:///d:/Aplicaciones/solovino/.env)
```
GROQ_API_KEYS=gsk_key1,gsk_key2,gsk_key3
PORT=5010
DB_PATH=./packages/server/data/solovino.db
TOKEN_THRESHOLD=6000
CONTEXT_WINDOW=8192
COMPACTION_MODEL=llama3-8b-8192
CHAT_MODEL=llama-3.3-70b-versatile
```

#### [NEW] [.gitignore](file:///d:/Aplicaciones/solovino/.gitignore)
Ignores `node_modules`, `dist`, `.env`, `*.db`.

---

### Backend (`packages/server`)

#### [NEW] [config.ts](file:///d:/Aplicaciones/solovino/packages/server/src/config.ts)
Parses `.env` using `dotenv`. Exports typed config object with validation (throws on missing keys).

#### [NEW] [connection.ts](file:///d:/Aplicaciones/solovino/packages/server/src/database/connection.ts)
Creates and exports a `better-sqlite3` `Database` singleton. Enables WAL mode for concurrent read performance. Runs `schema.ts` on first connect.

#### [NEW] [schema.ts](file:///d:/Aplicaciones/solovino/packages/server/src/database/schema.ts)
`CREATE TABLE IF NOT EXISTS` for `conversations` and `messages` tables. Uses the schema from [base.md](file:///d:/Aplicaciones/solovino/base.md) with added indexes on `conversation_id` and `created_at`.

#### [NEW] [conversation.repository.ts](file:///d:/Aplicaciones/solovino/packages/server/src/database/repositories/conversation.repository.ts)
Repository pattern for conversations: `create()`, `getById()`, `updateSummary()`, `listAll()`.

#### [NEW] [message.repository.ts](file:///d:/Aplicaciones/solovino/packages/server/src/database/repositories/message.repository.ts)
Repository pattern for messages: `create()`, `getByConversation()`, `deleteOlderThan()`.

#### [NEW] [key-manager.service.ts](file:///d:/Aplicaciones/solovino/packages/server/src/services/key-manager.service.ts)
The `KeyManager` class from [base.md](file:///d:/Aplicaciones/solovino/base.md), enhanced with:
- Proper 429 error detection and automatic cooldown
- Configurable cooldown duration
- `getNextClient()` returns `{ client: Groq, key: string }` tuple for error tracking
- Event logging for key exhaustion

#### [NEW] [chat.service.ts](file:///d:/Aplicaciones/solovino/packages/server/src/services/chat.service.ts)
The `ChatService` from [base.md](file:///d:/Aplicaciones/solovino/base.md), enhanced with:
- Retry logic wrapping `KeyManager` (try next key on 429)
- Configurable compaction threshold via `config.ts`
- Clean separation between `streamChat()` (returns `AsyncIterable`) and `compactContext()` (internal)
- Saves the assistant's full response back to DB after stream completes

#### [NEW] [token-counter.service.ts](file:///d:/Aplicaciones/solovino/packages/server/src/services/token-counter.service.ts)
Lightweight token estimation using character-based heuristic (`chars / 4`) or optionally `gpt-tokenizer` for accuracy. Exported as a pure function.

#### [NEW] [chat.routes.ts](file:///d:/Aplicaciones/solovino/packages/server/src/routes/chat.routes.ts)
Express router:
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/chat` | Accepts `{ conversationId, message }`, returns SSE stream |
| `GET` | `/api/conversations` | Lists all conversations |
| `POST` | `/api/conversations` | Creates a new conversation |
| `GET` | `/api/conversations/:id/messages` | Gets message history |

SSE streaming: sets `Content-Type: text/event-stream`, pipes Groq chunks as `data:` events.

#### [NEW] [error-handler.ts](file:///d:/Aplicaciones/solovino/packages/server/src/middleware/error-handler.ts)
Global Express error middleware. Catches Groq API errors, DB errors, and returns structured JSON responses.

#### [NEW] [rate-limiter.ts](file:///d:/Aplicaciones/solovino/packages/server/src/middleware/rate-limiter.ts)
Simple in-memory rate limiter (requests per IP per minute). Protects the `/api/chat` endpoint.

#### [NEW] [types/index.ts](file:///d:/Aplicaciones/solovino/packages/server/src/types/index.ts)
Shared interfaces: `Conversation`, `Message`, `ChatRequest`, `ChatResponse`, `Config`.

#### [NEW] [index.ts](file:///d:/Aplicaciones/solovino/packages/server/src/index.ts)
Express app setup: CORS, JSON body parser, routes, error handler. Initializes DB on startup and starts listening.

---

### Frontend (`packages/web`)

#### [NEW] [vite.config.ts](file:///d:/Aplicaciones/solovino/packages/web/vite.config.ts)
Vite config with React plugin. Proxies `/api` to the backend dev server (`localhost:5010`).

#### [NEW] [index.css](file:///d:/Aplicaciones/solovino/packages/web/src/index.css)
Design system: dark theme, CSS variables for the color palette, typography (Inter font), smooth transitions, glassmorphism cards for message bubbles.

#### [NEW] [chat.ts](file:///d:/Aplicaciones/solovino/packages/web/src/api/chat.ts)
Fetch wrapper that calls `POST /api/chat` and returns a `ReadableStream` reader. Handles SSE parsing.

#### [NEW] [useStreamChat.ts](file:///d:/Aplicaciones/solovino/packages/web/src/hooks/useStreamChat.ts)
Custom React hook encapsulating:
- Stream state (`idle`, `streaming`, `error`)
- Message accumulation per chunk
- Automatic scroll-to-bottom
- Abort controller for cancel

#### [NEW] [ChatWindow.tsx](file:///d:/Aplicaciones/solovino/packages/web/src/components/ChatWindow.tsx)
Main container: renders message list + input. Uses `useStreamChat` hook.

#### [NEW] [MessageBubble.tsx](file:///d:/Aplicaciones/solovino/packages/web/src/components/MessageBubble.tsx)
Renders a single message. For assistant messages, wraps content in `<Streamdown isAnimating={isStreaming}>` for live markdown rendering. User messages rendered as plain styled bubbles.

#### [NEW] [ChatInput.tsx](file:///d:/Aplicaciones/solovino/packages/web/src/components/ChatInput.tsx)
Text input with send button. Disables during streaming. Supports `Enter` to send, `Shift+Enter` for newline.

#### [NEW] [Sidebar.tsx](file:///d:/Aplicaciones/solovino/packages/web/src/components/Sidebar.tsx)
Lists existing conversations. "New Chat" button. Highlights active conversation.

#### [NEW] [StatusIndicator.tsx](file:///d:/Aplicaciones/solovino/packages/web/src/components/StatusIndicator.tsx)
Animated typing indicator shown while streaming is active.

#### [NEW] [App.tsx](file:///d:/Aplicaciones/solovino/packages/web/src/App.tsx)
Root layout: sidebar + chat window. Manages `activeConversationId` state.

#### [NEW] [main.tsx](file:///d:/Aplicaciones/solovino/packages/web/src/main.tsx)
React 18 `createRoot` entrypoint.

---

## Architecture Diagram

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
        CS[ChatService<br/>Stream + Compact]
        KM[KeyManager<br/>Key Rotation]
        TC[TokenCounter]
        Routes --> CS
        CS --> KM
        CS --> TC
    end

    subgraph Database["SQLite (better-sqlite3)"]
        Conv[conversations table]
        Msgs[messages table]
    end

    subgraph External["Groq Cloud"]
        LLM70[llama-3.3-70b<br/>Chat Model]
        LLM8[llama3-8b<br/>Compaction Model]
    end

    Hook -- "POST /api/chat (SSE)" --> Routes
    CS -- "Read/Write" --> Conv
    CS -- "Read/Write" --> Msgs
    KM -- "Rotate Keys" --> LLM70
    KM -- "Rotate Keys" --> LLM8
```

## Data Flow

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

---

## Key Dependencies

| Package | Purpose | Package |
|---------|---------|---------|
| `groq-sdk` | Groq API client with streaming | server |
| `better-sqlite3` | Synchronous SQLite3 driver | server |
| `express` | HTTP server framework | server |
| `cors` | Cross-origin support | server |
| `dotenv` | Environment variables | server |
| `uuid` | Conversation ID generation | server |
| `react` + `react-dom` | UI framework | web |
| `streamdown` | Streaming markdown renderer | web |
| `vite` | Dev server + bundler | web |

---

## Verification Plan

### Automated Tests
1. **TypeScript Compilation**: `npx tsc --noEmit` in both packages to verify no type errors.
2. **Server startup smoke test**: Run `npm run dev --workspace=packages/server` and confirm it starts without crashing and logs the port.

### Manual Verification  
1. Start both server and web dev servers.
2. Open the browser at `http://localhost:5173`.
3. Create a new conversation and send a message — verify the response streams in with markdown rendering.
4. Send enough messages to trigger compaction (watch server logs for "compaction triggered").
5. Restart the server and verify the conversation summary persists from SQLite.

> [!TIP]
> For initial scaffolding, I'll focus on getting all files created with the correct structure, types, and logic. We can iterate on the UI polish in a follow-up pass.
