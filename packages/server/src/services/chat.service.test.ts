import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mocks ──────────────────────────────────────────────────

// vi.hoisted runs before vi.mock hoisting, so the variable is available
const mockWebSearch = vi.hoisted(() => ({
  isAvailable: false,
  search: vi.fn().mockResolvedValue([] as any[]),
}));

// Mock config (loaded at module scope by chat.service)
vi.mock('../config.js', () => ({
  config: {
    chatModel: 'test-model',
    compactionModel: 'test-compact-model',
    tokenThreshold: 100,
    contextWindow: 200,
    tavilyApiKey: '',
    serperApiKey: '',
  },
}));

// Mock token counter with deterministic values
vi.mock('./token-counter.service.js', () => ({
  estimateTokens: (text: string) => (text ? text.length : 0),
  estimateMessagesTokens: (msgs: { content: string }[]) =>
    msgs.reduce((sum, m) => sum + (m.content?.length ?? 0) + 4, 0),
}));

// Mock tool definitions
vi.mock('../tools/definitions.js', () => ({
  chatTools: [
    {
      type: 'function',
      function: {
        name: 'web_search',
        description: 'Search the web',
        parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      },
    },
  ],
}));

// Mock WebSearchService — we control isAvailable and search() per test
vi.mock('./web-search.service.js', () => ({
  WebSearchService: class {
    get isAvailable() { return mockWebSearch.isAvailable; }
    search = mockWebSearch.search;
  },
}));

import { ChatService } from './chat.service.js';
import type { ConversationRepository } from '../database/repositories/conversation.repository.js';
import type { MessageRepository } from '../database/repositories/message.repository.js';
import type { KeyManager } from './key-manager.service.js';
import type { Message, Conversation } from '../types/index.js';

// ─── Helpers ────────────────────────────────────────────────

/** Collect all chunks from an async generator into an array */
async function collectChunks(gen: AsyncGenerator<string>): Promise<string[]> {
  const chunks: string[] = [];
  for await (const c of gen) {
    chunks.push(c);
  }
  return chunks;
}

/** Build a fake streaming response that yields delta chunks */
function fakeStream(text: string) {
  const chunks = text.split('');
  return {
    [Symbol.asyncIterator]: async function* () {
      for (const ch of chunks) {
        yield { choices: [{ delta: { content: ch } }] };
      }
    },
  };
}

/** Build a fake Groq client whose create() behaves differently for stream vs non-stream */
function createMockClient(opts: {
  streamText?: string;
  nonStreamMessage?: any;
  nonStreamError?: any;
  streamError?: any;
}) {
  return {
    chat: {
      completions: {
        create: vi.fn().mockImplementation((params: any) => {
          if (params.stream === true) {
            if (opts.streamError) throw opts.streamError;
            return Promise.resolve(fakeStream(opts.streamText ?? 'OK'));
          }
          // non-stream (tool-calling decision)
          if (opts.nonStreamError) throw opts.nonStreamError;
          return Promise.resolve({
            choices: [
              {
                message: opts.nonStreamMessage ?? {
                  role: 'assistant',
                  content: 'response',
                  tool_calls: null,
                },
              },
            ],
          });
        }),
      },
    },
  };
}

function makeMockConversationRepo(overrides: Partial<ConversationRepository> = {}): ConversationRepository {
  const store = new Map<string, Conversation>();
  return {
    getById: vi.fn((id: string) => store.get(id)),
    create: vi.fn((id: string) => {
      const conv: Conversation = {
        id,
        session_id: '',
        summary: '',
        total_tokens: 0,
        last_updated: new Date().toISOString(),
      };
      store.set(id, conv);
      return conv;
    }),
    updateSummary: vi.fn((id: string, summary: string) => {
      const c = store.get(id);
      if (c) c.summary = summary;
    }),
    updateTokens: vi.fn((id: string, tokens: number) => {
      const c = store.get(id);
      if (c) c.total_tokens = tokens;
    }),
    listAll: vi.fn(() => []),
    listBySession: vi.fn(() => []),
    delete: vi.fn(),
    ...overrides,
  } as unknown as ConversationRepository;
}

function makeMockMessageRepo(overrides: Partial<MessageRepository> = {}): MessageRepository {
  let idCounter = 0;
  const messages: Message[] = [];

  return {
    create: vi.fn((convId: string, role: string, content: string, sources?: any) => {
      const msg: Message = {
        id: ++idCounter,
        conversation_id: convId,
        role: role as 'user' | 'assistant',
        content,
        created_at: new Date().toISOString(),
        ...(sources && sources.length > 0 ? { sources } : {}),
      };
      messages.push(msg);
      return msg;
    }),
    getByConversation: vi.fn((convId: string) =>
      messages.filter(m => m.conversation_id === convId),
    ),
    getRecent: vi.fn((convId: string, limit: number) => {
      const conv = messages.filter(m => m.conversation_id === convId);
      return conv.slice(-limit);
    }),
    deleteOlderThan: vi.fn((convId: string, keepCount: number) => {
      const conv = messages.filter(m => m.conversation_id === convId);
      const toDelete = conv.slice(0, Math.max(0, conv.length - keepCount));
      for (const m of toDelete) {
        const idx = messages.indexOf(m);
        if (idx >= 0) messages.splice(idx, 1);
      }
    }),
    updateSources: vi.fn(),
    ...overrides,
  } as unknown as MessageRepository;
}

function makeMockKeyManager(client: any): KeyManager {
  return {
    getNextClient: vi.fn(() => ({ client, key: 'test-key' })),
    markAsRateLimited: vi.fn(),
    get availableCount() { return 1; },
  } as unknown as KeyManager;
}

// ─── Tests ──────────────────────────────────────────────────

describe('ChatService', () => {
  let convRepo: ReturnType<typeof makeMockConversationRepo>;
  let msgRepo: ReturnType<typeof makeMockMessageRepo>;
  let keyManager: ReturnType<typeof makeMockKeyManager>;
  let mockClient: ReturnType<typeof createMockClient>;
  let service: ChatService;

  beforeEach(() => {
    vi.clearAllMocks();

    mockWebSearch.isAvailable = false;
    mockWebSearch.search.mockResolvedValue([]);

    mockClient = createMockClient({ streamText: 'Hello world' });
    convRepo = makeMockConversationRepo();
    msgRepo = makeMockMessageRepo();
    keyManager = makeMockKeyManager(mockClient);
    service = new ChatService(convRepo, msgRepo, keyManager);
  });

  // ─── Basic streaming (no tools) ──────────────────────────

  describe('streamChat — basic streaming', () => {
    it('creates conversation if it does not exist', async () => {
      const chunks = await collectChunks(service.streamChat('new-conv', 'Hi'));

      expect(convRepo.create).toHaveBeenCalledWith('new-conv');
      expect(chunks.join('')).toBe('Hello world');
    });

    it('reuses existing conversation', async () => {
      convRepo.create('existing');
      vi.mocked(convRepo.create).mockClear();

      await collectChunks(service.streamChat('existing', 'Hi'));

      // create should NOT have been called again (getById returns it)
      expect(convRepo.create).not.toHaveBeenCalled();
    });

    it('saves user message before streaming', async () => {
      await collectChunks(service.streamChat('c1', 'Hello'));

      expect(msgRepo.create).toHaveBeenCalledWith('c1', 'user', 'Hello');
    });

    it('saves assistant response after streaming completes', async () => {
      await collectChunks(service.streamChat('c1', 'Hi'));

      // First call is user message, second is assistant
      const calls = vi.mocked(msgRepo.create).mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[1]![0]).toBe('c1');         // conversationId
      expect(calls[1]![1]).toBe('assistant');   // role
      expect(calls[1]![2]).toBe('Hello world'); // content
    });

    it('updates token count after response', async () => {
      await collectChunks(service.streamChat('c1', 'Hi'));

      expect(convRepo.updateTokens).toHaveBeenCalledWith('c1', expect.any(Number));
    });

    it('streams response character by character', async () => {
      mockClient = createMockClient({ streamText: 'ABC' });
      keyManager = makeMockKeyManager(mockClient);
      service = new ChatService(convRepo, msgRepo, keyManager);

      const chunks = await collectChunks(service.streamChat('c1', 'test'));

      expect(chunks).toEqual(['A', 'B', 'C']);
    });
  });

  // ─── Compaction ───────────────────────────────────────────

  describe('streamChat — context compaction', () => {
    it('triggers compaction when tokens exceed threshold', async () => {
      // config.tokenThreshold is 100. We need estimateMessagesTokens to return > 100.
      // Our mock: estimateMessagesTokens = sum(content.length + 4).
      // Create a conversation with lots of existing messages.
      convRepo.create('c1');

      // Override getByConversation to return messages with total > 100 chars
      const longMessages: Message[] = Array.from({ length: 10 }, (_, i) => ({
        id: i + 1,
        conversation_id: 'c1',
        role: 'user' as const,
        content: 'x'.repeat(15), // 15 chars + 4 overhead = 19 per msg → 190 total > 100
        created_at: new Date().toISOString(),
      }));

      // The new user message will be added by the service, then getByConversation returns all
      vi.mocked(msgRepo.getByConversation).mockReturnValue(longMessages);

      // The compaction model returns a summary
      const compactClient = createMockClient({
        streamText: 'compacted response',
        nonStreamMessage: { role: 'assistant', content: 'Summary of conversation' },
      });

      // getNextClient returns compactClient for non-stream (compaction) and stream (final response)
      vi.mocked(keyManager.getNextClient).mockReturnValue({ client: compactClient as any, key: 'k1' });

      // After compaction, getRecent returns fewer messages
      const recentMessages = longMessages.slice(-5);
      vi.mocked(msgRepo.getRecent).mockReturnValue(recentMessages);

      await collectChunks(service.streamChat('c1', 'trigger compaction'));

      // Verify compaction happened
      expect(msgRepo.deleteOlderThan).toHaveBeenCalledWith('c1', 5);
      expect(msgRepo.getRecent).toHaveBeenCalledWith('c1', 5);
      expect(convRepo.updateSummary).toHaveBeenCalled();
    });
  });

  // ─── File attachments ─────────────────────────────────────

  describe('streamChat — file attachments', () => {
    it('saves message with file attachment note', async () => {
      const files = [
        { filename: 'readme.txt', content: 'Hello', tokens: 5, isImage: false },
      ];

      await collectChunks(service.streamChat('c1', 'Check this', files));

      expect(msgRepo.create).toHaveBeenCalledWith(
        'c1',
        'user',
        expect.stringContaining('[Archivos adjuntos: readme.txt]'),
      );
    });

    it('yields error when files exceed context window', async () => {
      // config.contextWindow is 200
      const files = [
        { filename: 'huge.txt', content: 'x'.repeat(300), tokens: 300, isImage: false },
      ];

      const chunks = await collectChunks(service.streamChat('c1', 'Check', files));

      const statusChunk = chunks.find(c => {
        try {
          const parsed = JSON.parse(c);
          return parsed.type === 'status' && parsed.content.includes('demasiado grandes');
        } catch { return false; }
      });

      expect(statusChunk).toBeDefined();
    });

    it('handles image files with multimodal content', async () => {
      const files = [
        {
          filename: 'photo.png',
          content: '',
          tokens: 10,
          isImage: true,
          mimeType: 'image/png',
          base64DataUrl: 'data:image/png;base64,abc123',
        },
      ];

      await collectChunks(service.streamChat('c1', 'What is this?', files));

      // Verify the Groq client was called (streaming)
      expect(mockClient.chat.completions.create).toHaveBeenCalled();
    });
  });

  // ─── Tool calling (web search) ────────────────────────────

  describe('streamChat — tool calling', () => {
    beforeEach(() => {
      mockWebSearch.isAvailable = true;
    });

    it('executes web_search tool call and yields sources', async () => {
      const searchResults = [
        { title: 'Result', url: 'https://example.com', snippet: 'Found it' },
      ];
      mockWebSearch.search.mockResolvedValue(searchResults);

      // First non-stream call: LLM requests a tool
      const toolCallMessage = {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'tc_1',
            type: 'function',
            function: { name: 'web_search', arguments: JSON.stringify({ query: 'test query' }) },
          },
        ],
      };

      // Second non-stream call: LLM responds without tools
      const finalMessage = {
        role: 'assistant',
        content: 'Here are the results',
        tool_calls: null,
      };

      // Track only the tool-decision calls (those with stream === false explicitly)
      let toolDecisionCount = 0;
      mockClient.chat.completions.create.mockImplementation((params: any) => {
        if (params.stream === true) {
          return Promise.resolve(fakeStream('Final answer'));
        }
        // Title-generation call has max_tokens: 15 — handle it separately
        if (params.max_tokens) {
          return Promise.resolve({ choices: [{ message: { content: 'Title' } }] });
        }
        toolDecisionCount++;
        if (toolDecisionCount === 1) {
          return Promise.resolve({ choices: [{ message: toolCallMessage }] });
        }
        return Promise.resolve({ choices: [{ message: finalMessage }] });
      });

      const chunks = await collectChunks(service.streamChat('c1', 'Search for something'));

      // Should have emitted a status message about searching
      const statusChunks = chunks.filter(c => {
        try { return JSON.parse(c).type === 'status'; } catch { return false; }
      });
      expect(statusChunks.length).toBeGreaterThanOrEqual(1);

      // Should have called webSearch.search
      expect(mockWebSearch.search).toHaveBeenCalledWith('test query');

      // Should have emitted sources
      const sourceChunk = chunks.find(c => {
        try { return JSON.parse(c).type === 'sources'; } catch { return false; }
      });
      expect(sourceChunk).toBeDefined();
      const parsed = JSON.parse(sourceChunk!);
      expect(parsed.sources).toHaveLength(1);
      expect(parsed.sources[0].title).toBe('Result');
    });

    it('streams directly when no tool calls are returned', async () => {
      // Non-stream call returns no tool_calls
      mockClient.chat.completions.create.mockImplementation((params: any) => {
        if (params.stream === true) {
          return Promise.resolve(fakeStream('Direct'));
        }
        return Promise.resolve({
          choices: [{
            message: { role: 'assistant', content: 'Direct response', tool_calls: null },
          }],
        });
      });

      const chunks = await collectChunks(service.streamChat('c1', 'Hi'));
      const text = chunks.filter(c => {
        try { JSON.parse(c); return false; } catch { return true; }
      }).join('');

      expect(text).toBe('Direct');
    });

    it('respects MAX_TOOL_ROUNDS limit (3)', async () => {
      // Always return tool calls — should stop after 3 rounds
      const toolCallMessage = {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'tc_loop',
            type: 'function',
            function: { name: 'web_search', arguments: JSON.stringify({ query: 'loop' }) },
          },
        ],
      };

      mockClient.chat.completions.create.mockImplementation((params: any) => {
        if (params.stream === true) {
          return Promise.resolve(fakeStream('Fallback'));
        }
        return Promise.resolve({ choices: [{ message: toolCallMessage }] });
      });

      const chunks = await collectChunks(service.streamChat('c1', 'Loop test'));

      // web_search should have been called exactly 3 times (MAX_TOOL_ROUNDS)
      expect(mockWebSearch.search).toHaveBeenCalledTimes(3);

      // Should still get a response (fallback after exhausting tool rounds)
      const text = chunks.filter(c => {
        try { JSON.parse(c); return false; } catch { return true; }
      }).join('');
      expect(text).toBe('Fallback');
    });
  });

  // ─── Rate-limit retries ───────────────────────────────────

  describe('streamChat — rate limiting', () => {
    it('retries on 429 during streaming and marks key', async () => {
      let attempt = 0;
      const rateLimitError = Object.assign(new Error('Rate limited'), { status: 429 });

      mockClient.chat.completions.create.mockImplementation((params: any) => {
        if (params.stream === true) {
          attempt++;
          if (attempt === 1) throw rateLimitError;
          return Promise.resolve(fakeStream('Recovered'));
        }
        // non-stream path (shouldn't be hit with isAvailable=false)
        return Promise.resolve({
          choices: [{ message: { role: 'assistant', content: 'ok' } }],
        });
      });

      const chunks = await collectChunks(service.streamChat('c1', 'Hi'));
      const text = chunks.join('');

      expect(text).toBe('Recovered');
      expect(keyManager.markAsRateLimited).toHaveBeenCalledWith('test-key');
    });

    it('throws after exhausting all retries', async () => {
      const rateLimitError = Object.assign(new Error('Rate limited'), { status: 429 });

      mockClient.chat.completions.create.mockImplementation((params: any) => {
        if (params.stream === true) throw rateLimitError;
        return Promise.resolve({
          choices: [{ message: { role: 'assistant', content: 'ok' } }],
        });
      });

      await expect(collectChunks(service.streamChat('c1', 'Hi'))).rejects.toThrow(
        'All API keys exhausted after retries',
      );
    });
  });

  // ─── Title generation ─────────────────────────────────────

  describe('streamChat — title generation', () => {
    it('generates a title for the first message in a conversation', async () => {
      // The compaction/title model is called via a non-streaming create
      // We need the title generation to resolve
      mockClient.chat.completions.create.mockImplementation((params: any) => {
        if (params.stream === true) {
          return Promise.resolve(fakeStream('Response'));
        }
        // Non-streaming call for title generation
        if (params.max_tokens === 15) {
          return Promise.resolve({
            choices: [{ message: { content: 'Generated Title' } }],
          });
        }
        return Promise.resolve({
          choices: [{ message: { role: 'assistant', content: 'ok' } }],
        });
      });

      await collectChunks(service.streamChat('c1', 'First message ever'));

      // Give the background promise a tick to resolve
      await new Promise(r => setTimeout(r, 10));

      // updateSummary should have been called with the generated title
      expect(convRepo.updateSummary).toHaveBeenCalled();
    });
  });
});
