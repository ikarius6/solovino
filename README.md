# 🐕 Solovino by Mr Jack

A high-traffic AI chatbot powered by **Groq LLMs** with real-time streaming, SQLite long-term memory, automatic context compaction, web search, file uploads, and a React frontend with live markdown rendering and apikey rotation.

Screen
![Screen](demo.webp)

---

## Features

- **Streaming responses** — Server-Sent Events (SSE) pipe Groq tokens to the browser in real time
- **Long-term memory** — SQLite stores conversation history; automatic summarization compacts context when it exceeds the token threshold
- **API key rotation** — Multiple Groq keys rotate with cooldown on 429 rate limits for high availability
- **Web search** — Tool-calling with Serper (primary) and Tavily (fallback) APIs; results enriched via `crawl4ai`
- **File uploads** — Supports code, text, PDF, DOCX, and images (vision) up to 5 files per message
- **Auto-generated titles** — Conversations get short titles from the first message
- **Session-based isolation** — Each browser tab gets a UUID session; conversations are scoped to sessions
- **Dark/light theme** — Desert Stray design system with IBM Plex typography
- **Live markdown** — [streamdown](https://www.npmjs.com/package/streamdown) renders streaming markdown without broken syntax artifacts
- **Text to speech** — Converts the response to speech using the browser's speech synthesis API
---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Monorepo** | npm workspaces |
| **Backend** | Node.js, Express, TypeScript, better-sqlite3 |
| **AI** | Groq SDK (Llama 4 Scout / Llama 3.1 8B) |
| **Frontend** | React 18, Vite, TailwindCSS v4, streamdown |
| **Search** | Serper API, Tavily API, crawl4ai (Python) |
| **File parsing** | multer, pdf-parse, mammoth |
| **Testing** | Vitest |

---

## Project Structure

```
solovino/
├── package.json                 # Root workspace config
├── tsconfig.json                # Base TypeScript config
├── .env.example                 # Environment variable template
│
├── packages/
│   ├── server/                  # Backend — Express + SQLite + Groq
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── crawl.py             # Web page content extractor (crawl4ai)
│   │   └── src/
│   │       ├── index.ts         # Express app entrypoint
│   │       ├── config.ts        # Env parsing + validation
│   │       ├── container.ts     # Dependency injection container
│   │       ├── database/
│   │       │   ├── connection.ts
│   │       │   ├── schema.ts
│   │       │   └── repositories/
│   │       │       ├── conversation.repository.ts
│   │       │       └── message.repository.ts
│   │       ├── services/
│   │       │   ├── chat.service.ts           # Streaming + compaction + tool-calling
│   │       │   ├── key-manager.service.ts    # API key rotation + cooldown
│   │       │   ├── token-counter.service.ts  # Token estimation
│   │       │   ├── web-search.service.ts     # Serper/Tavily + crawl4ai
│   │       │   └── file-processor.service.ts # File upload handling
│   │       ├── routes/
│   │       │   └── chat.routes.ts            # REST + SSE endpoints
│   │       ├── middleware/
│   │       │   ├── error-handler.ts
│   │       │   └── rate-limiter.ts
│   │       ├── tools/
│   │       │   └── definitions.ts            # Groq function-calling tool schemas
│   │       └── types/
│   │           └── index.ts
│   │
│   └── web/                     # Frontend — Vite + React + streamdown
│       ├── package.json
│       ├── vite.config.ts       # Dev proxy to backend
│       ├── index.html
│       └── src/
│           ├── main.tsx
│           ├── App.tsx
│           ├── index.css        # Design system (Desert Stray theme)
│           ├── api/
│           │   └── chat.ts      # Fetch wrapper (SSE streaming)
│           ├── hooks/
│           │   ├── useStreamChat.ts
│           │   └── useTheme.ts
│           ├── components/
│           │   ├── ChatWindow.tsx
│           │   ├── ChatInput.tsx
│           │   ├── MessageBubble.tsx
│           │   ├── Sidebar.tsx
│           │   ├── StatusIndicator.tsx
│           │   └── Icon.tsx
│           └── types/
│               └── index.ts
```

---

## Prerequisites

| Requirement | Minimum Version | Notes |
|-------------|-----------------|-------|
| **Node.js** | `>= 20.12.0` | Uses `process.loadEnvFile()` (no dotenv needed) |
| **npm** | `>= 9.0.0` | Workspace support required |
| **Python** | `>= 3.10` | Only needed for web search (`crawl4ai`) - Optional |
| **Groq API key(s)** | — | At least 1 key; 2–3 recommended for rotation |

### Optional API keys

| Key | Purpose |
|-----|---------|
| `SERPER_API_KEY` | Google search results via [serper.dev](https://serper.dev) |
| `TAVILY_API_KEY` | Fallback web search via [tavily.com](https://tavily.com) |

> Web search is **fully optional**. Without these keys, the chatbot works normally but cannot look up real-time information.

## Architecture

For detailed architecture information, see [architecture.md](./architecture.md).

---

## Local Development

### 1. Clone the repository

```bash
git clone https://github.com/ikarius6/solovino.git
cd solovino
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
GROQ_API_KEYS=gsk_your_key_1,gsk_your_key_2
PORT=5010
DB_PATH=./packages/server/data/solovino.db
TOKEN_THRESHOLD=100000
CONTEXT_WINDOW=131072
COMPACTION_MODEL=llama-3.1-8b-instant
CHAT_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
SERPER_API_KEY=your_serper_key       # optional
TAVILY_API_KEY=tvly-your_key         # optional
PYTHON_PATH=python                   # or python3
```

### 3. Install dependencies

```bash
npm install
```

This installs dependencies for both `packages/server` and `packages/web` via workspaces.

### 4. (Optional) Set up Python for web search

If you want web search with full-page content extraction:

```bash
pip install crawl4ai
```

Verify it works:

```bash
python packages/server/crawl.py https://example.com
```

### 5. Start the development servers

```bash
npm run dev
```

This runs both servers concurrently:

| Service | URL | Description |
|---------|-----|-------------|
| **Backend** | `http://localhost:5010` | Express API server |
| **Frontend** | `http://localhost:5173` | Vite dev server (proxies `/api` → backend) |

You can also start them individually:

```bash
npm run dev:server   # Backend only
npm run dev:web      # Frontend only
```

### 6. Open the app

Navigate to **http://localhost:5173** in your browser.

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

## Production Deployment

### 1. Build the project

```bash
npm run build
```

This compiles TypeScript in both packages:
- **Server** → `packages/server/dist/`
- **Web** → `packages/web/dist/`

### 2. Type checking (optional)

```bash
npm run typecheck
```

### 3. Set up environment

Create the `.env` file on your server with production values. Make sure `DB_PATH` points to a persistent directory:

```env
GROQ_API_KEYS=gsk_key1,gsk_key2,gsk_key3
PORT=5010
DB_PATH=/var/data/solovino/solovino.db
TOKEN_THRESHOLD=100000
CONTEXT_WINDOW=131072
COMPACTION_MODEL=llama-3.1-8b-instant
CHAT_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
SERPER_API_KEY=your_production_key
TAVILY_API_KEY=tvly-your_production_key
PYTHON_PATH=python3
```

### 4. Serve the frontend as static files

In production, serve the built frontend through Express or a reverse proxy (nginx, Caddy, etc.).

#### Option A: Serve via nginx (recommended)

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # Frontend static files
    location / {
        root /path/to/solovino/packages/web/dist;
        try_files $uri $uri/ /index.html;
    }

    # Proxy API requests to Node.js backend
    location /api/ {
        proxy_pass http://127.0.0.1:5010;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;

        # SSE support
        proxy_buffering off;
        proxy_set_header X-Accel-Buffering no;
    }

    location /health {
        proxy_pass http://127.0.0.1:5010;
    }
}
```

#### Option B: Serve static files from Express

Add static file serving to the Express app or use a simple `express.static` setup pointing to `packages/web/dist`.

### 5. Start the production server

```bash
cd packages/server
node dist/index.js
```

### 6. Process management (recommended)

Use a process manager to keep the server running:

#### Using PM2

```bash
npm install -g pm2

pm2 start packages/server/dist/index.js --name solovino
pm2 save
pm2 startup
```

#### Using systemd

```ini
[Unit]
Description=Solovino Chatbot
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/path/to/solovino
ExecStart=/usr/bin/node packages/server/dist/index.js
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable solovino
sudo systemctl start solovino
```

---

## Architecture Overview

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

### Context Compaction

When the estimated token count exceeds `TOKEN_THRESHOLD`, the system:
1. Sends the full message history to a lightweight model (e.g., `llama-3.1-8b-instant`)
2. Generates a dense summary preserving key facts and preferences
3. Stores the summary in the `conversations` table
4. Trims old messages, keeping only the 5 most recent
5. Subsequent requests use the summary as system context + recent messages

This allows effectively **unlimited conversation length** within a fixed context window.

---

## Running Tests

```bash
# Run all tests once
npm run test --workspace=packages/server

# Watch mode
npm run test:watch --workspace=packages/server

# With coverage
npm run test:coverage --workspace=packages/server
```

### Testing API Keys

```bash
node test-keys.mjs
```

---

## Supported File Types

| Category | Extensions |
|----------|-----------|
| **Code** | `.ts`, `.tsx`, `.js`, `.jsx`, `.py`, `.java`, `.c`, `.cpp`, `.h`, `.rs`, `.go`, `.rb`, `.php`, `.svelte`, `.vue` |
| **Text** | `.txt`, `.md`, `.html`, `.css`, `.json`, `.xml`, `.yaml`, `.yml`, `.csv`, `.sql`, `.sh`, `.env`, `.log`, `.toml`, `.ini`, `.cfg`, `.conf` |
| **Documents** | `.pdf`, `.docx` |
| **Images** | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` (sent to vision model) |

---

## Environment Variables Reference

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GROQ_API_KEYS` | **Yes** | — | Comma-separated Groq API keys |
| `PORT` | No | `5010` | Backend server port |
| `DB_PATH` | **Yes** | — | Path to SQLite database file |
| `TOKEN_THRESHOLD` | No | `6000` | Token count that triggers context compaction |
| `CONTEXT_WINDOW` | No | `8192` | Maximum context window size |
| `COMPACTION_MODEL` | No | `llama3-8b-8192` | Model used for summarization |
| `CHAT_MODEL` | No | `llama-3.3-70b-versatile` | Model used for chat responses |
| `SERPER_API_KEY` | No | — | Serper API key for web search |
| `TAVILY_API_KEY` | No | — | Tavily API key (fallback search) |
| `PYTHON_PATH` | No | `python` | Path to Python executable for crawl4ai |

---

## License

This project is private and not currently published under an open-source license.
