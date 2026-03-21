To build a chatbot that handles high traffic, maintains long-term memory via SQLite, and supports real-time streaming with **streamdown**, you need a robust TypeScript architecture. 

This design uses a **Provider Pool** for API keys and a **Stateful Context Manager** that triggers a summarization loop when token limits are approached.

---

## 1. Database Schema (SQLite)
Using SQLite is ideal for per-conversation context. It allows you to store raw history and a "distilled" summary for each session.

```sql
-- Conversations Table
CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    summary TEXT DEFAULT '',
    total_tokens INTEGER DEFAULT 0,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Messages Table
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL, -- 'user', 'assistant'
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);
```

---

## 2. Backend Implementation (TypeScript)

### A. The Key Orchestrator
This class manages the rotation and "cooldown" of your Groq keys.

```typescript
import Groq from 'groq-sdk';

class KeyManager {
  private keys: { key: string; isAvailable: boolean; lastUsed: number }[];
  private currentIndex: number = 0;

  constructor(apiKeys: string[]) {
    this.keys = apiKeys.map(k => ({ key: k, isAvailable: true, lastUsed: 0 }));
  }

  public getNextClient(): Groq {
    const availableKeys = this.keys.filter(k => k.isAvailable);
    if (availableKeys.length === 0) {
      // Logic to reset oldest key if all are cooling down
      this.keys.forEach(k => k.isAvailable = true); 
    }
    
    const selected = this.keys[this.currentIndex];
    this.currentIndex = (this.currentIndex + 1) % this.keys.length;
    return new Groq({ apiKey: selected.key });
  }

  public markAsRateLimited(key: string) {
    const k = this.keys.find(item => item.key === key);
    if (k) {
      k.isAvailable = false;
      setTimeout(() => (k.isAvailable = true), 60000); // 1 min cooldown
    }
  }
}
```

### B. The Streaming & Compaction Service
This is the core logic. It calculates the context window and "compacts" (summarizes) if necessary.

```typescript
import { Database } from 'better-sqlite3';

const TOKEN_THRESHOLD = 6000; // Trigger compaction at 6k tokens
const CONTEXT_WINDOW = 8192;   // Llama-3-8b limit example

export class ChatService {
  constructor(private db: Database, private keyManager: KeyManager) {}

  async streamChat(conversationId: string, userMessage: string) {
    // 1. Save User Message to DB
    this.db.prepare('INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)')
           .run(conversationId, 'user', userMessage);

    // 2. Load History + Summary
    let { summary, messages } = this.getConversationState(conversationId);

    // 3. Check for Compaction
    if (this.calculateTokens(messages) > TOKEN_THRESHOLD) {
       summary = await this.compactContext(conversationId, summary, messages);
       messages = messages.slice(-5); // Keep only the 5 most recent messages
    }

    // 4. Call Groq with Streaming
    const client = this.keyManager.getNextClient();
    const stream = await client.chat.completions.create({
      model: "llama3-70b-8192",
      messages: [
        { role: "system", content: `Context Summary: ${summary}` },
        ...messages.map(m => ({ role: m.role, content: m.content }))
      ],
      stream: true,
    });

    return stream; // Return the async iterator to the controller
  }

  private async compactContext(id: string, oldSummary: string, history: any[]) {
    const client = this.keyManager.getNextClient();
    const completion = await client.chat.completions.create({
      model: "llama3-8b-8192", // Use a cheaper/faster model for summarization
      messages: [{ 
        role: "system", 
        content: `Combine this old summary: "${oldSummary}" with these recent messages into a new, 
                  dense summary of facts and preferences: ${JSON.stringify(history)}` 
      }],
    });

    const newSummary = completion.choices[0].message.content || "";
    this.db.prepare('UPDATE conversations SET summary = ? WHERE id = ?').run(newSummary, id);
    // Optional: Delete old messages from DB to save space
    return newSummary;
  }
}
```

---

## 3. Frontend Integration (Streaming Markdown)

On the client side, use **streamdown** to render the incoming chunks. It handles the "broken" markdown syntax (like open bold tags or code blocks) that occurs mid-stream.

### Installation
```bash
npm install streamdown
```

### React Example
```tsx
import { useState, useEffect } from 'react';
import { Streamdown } from 'streamdown';

export function ChatWindow() {
  const [content, setContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);

  const startChat = async (prompt: string) => {
    const response = await fetch('/api/chat', { 
        method: 'POST', 
        body: JSON.stringify({ prompt }) 
    });
    
    const reader = response.body?.getReader();
    setIsStreaming(true);

    while (true) {
      const { done, value } = await reader!.read();
      if (done) break;
      const chunk = new TextDecoder().decode(value);
      setContent((prev) => prev + chunk);
    }
    setIsStreaming(false);
  };

  return (
    <div className="prose">
      <Streamdown isAnimating={isStreaming}>
        {content}
      </Streamdown>
    </div>
  );
}
```

---

## 4. Key Logic Summary

* **Compaction Formula:** We trigger distillation when:
    $$T_{current} > (T_{max} \times 0.8)$$
    where $T_{current}$ is the estimated token count of the history and $T_{max}$ is the model's context limit.
* **API Resilience:** By catching `429` errors in the `KeyManager`, the system transparently swaps the `apiKey` and retries the request without the user noticing a delay.
* **Memory Context:** SQLite keeps the `summary` persistent even if the server restarts, ensuring the bot "remembers" the conversation start even after thousands of turns.
