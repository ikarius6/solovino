import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { MessageRepository } from './message.repository.js';
import { ConversationRepository } from './conversation.repository.js';
import { runMigrations } from '../schema.js';
import type { SearchResult } from '../../types/index.js';

function createTestDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  return db;
}

describe('MessageRepository', () => {
  let db: Database.Database;
  let msgRepo: MessageRepository;
  let convRepo: ConversationRepository;

  beforeEach(() => {
    db = createTestDb();
    convRepo = new ConversationRepository(db);
    msgRepo = new MessageRepository(db);
    // Create a conversation to satisfy FK constraint
    convRepo.create('conv-1');
  });

  // ─── create ───────────────────────────────────────────────

  describe('create', () => {
    it('creates a user message and returns it', () => {
      const msg = msgRepo.create('conv-1', 'user', 'Hello');

      expect(msg.id).toBeGreaterThan(0);
      expect(msg.conversation_id).toBe('conv-1');
      expect(msg.role).toBe('user');
      expect(msg.content).toBe('Hello');
      expect(msg.created_at).toBeDefined();
      expect(msg.sources).toBeUndefined();
    });

    it('creates an assistant message', () => {
      const msg = msgRepo.create('conv-1', 'assistant', 'Hi there!');
      expect(msg.role).toBe('assistant');
      expect(msg.content).toBe('Hi there!');
    });

    it('creates a message with sources', () => {
      const sources: SearchResult[] = [
        { title: 'Result 1', url: 'https://example.com', snippet: 'Snippet 1' },
        { title: 'Result 2', url: 'https://example.org', snippet: 'Snippet 2' },
      ];

      const msg = msgRepo.create('conv-1', 'assistant', 'Here are results', sources);

      expect(msg.sources).toBeDefined();
      expect(msg.sources).toHaveLength(2);
      expect(msg.sources![0]!.title).toBe('Result 1');
      expect(msg.sources![1]!.url).toBe('https://example.org');
    });

    it('does not attach sources when array is empty', () => {
      const msg = msgRepo.create('conv-1', 'assistant', 'No sources', []);
      expect(msg.sources).toBeUndefined();
    });

    it('auto-increments message ids', () => {
      const m1 = msgRepo.create('conv-1', 'user', 'First');
      const m2 = msgRepo.create('conv-1', 'assistant', 'Second');
      expect(m2.id).toBeGreaterThan(m1.id);
    });
  });

  // ─── getByConversation ────────────────────────────────────

  describe('getByConversation', () => {
    it('returns empty array for conversation with no messages', () => {
      expect(msgRepo.getByConversation('conv-1')).toEqual([]);
    });

    it('returns messages in chronological order (ASC)', () => {
      msgRepo.create('conv-1', 'user', 'First');
      msgRepo.create('conv-1', 'assistant', 'Second');
      msgRepo.create('conv-1', 'user', 'Third');

      const messages = msgRepo.getByConversation('conv-1');

      expect(messages).toHaveLength(3);
      expect(messages[0]!.content).toBe('First');
      expect(messages[1]!.content).toBe('Second');
      expect(messages[2]!.content).toBe('Third');
    });

    it('only returns messages for the specified conversation', () => {
      convRepo.create('conv-2');

      msgRepo.create('conv-1', 'user', 'In conv-1');
      msgRepo.create('conv-2', 'user', 'In conv-2');

      const messages = msgRepo.getByConversation('conv-1');
      expect(messages).toHaveLength(1);
      expect(messages[0]!.content).toBe('In conv-1');
    });

    it('correctly parses sources from JSON', () => {
      const sources: SearchResult[] = [
        { title: 'T', url: 'https://u.com', snippet: 'S' },
      ];
      msgRepo.create('conv-1', 'assistant', 'With sources', sources);

      const messages = msgRepo.getByConversation('conv-1');
      expect(messages[0]!.sources).toBeDefined();
      expect(messages[0]!.sources![0]!.title).toBe('T');
    });
  });

  // ─── getRecent ────────────────────────────────────────────

  describe('getRecent', () => {
    it('returns the N most recent messages in chronological order', () => {
      msgRepo.create('conv-1', 'user', 'msg-1');
      msgRepo.create('conv-1', 'assistant', 'msg-2');
      msgRepo.create('conv-1', 'user', 'msg-3');
      msgRepo.create('conv-1', 'assistant', 'msg-4');
      msgRepo.create('conv-1', 'user', 'msg-5');

      const recent = msgRepo.getRecent('conv-1', 3);

      expect(recent).toHaveLength(3);
      // Should be in chronological order (reversed from DESC query)
      expect(recent[0]!.content).toBe('msg-3');
      expect(recent[1]!.content).toBe('msg-4');
      expect(recent[2]!.content).toBe('msg-5');
    });

    it('returns all messages if limit exceeds count', () => {
      msgRepo.create('conv-1', 'user', 'only');

      const recent = msgRepo.getRecent('conv-1', 100);
      expect(recent).toHaveLength(1);
      expect(recent[0]!.content).toBe('only');
    });

    it('returns empty array for conversation with no messages', () => {
      expect(msgRepo.getRecent('conv-1', 5)).toEqual([]);
    });
  });

  // ─── deleteOlderThan ──────────────────────────────────────

  describe('deleteOlderThan', () => {
    it('keeps the N most recent messages and deletes the rest', () => {
      msgRepo.create('conv-1', 'user', 'old-1');
      msgRepo.create('conv-1', 'assistant', 'old-2');
      msgRepo.create('conv-1', 'user', 'old-3');
      msgRepo.create('conv-1', 'assistant', 'keep-1');
      msgRepo.create('conv-1', 'user', 'keep-2');

      msgRepo.deleteOlderThan('conv-1', 2);

      const remaining = msgRepo.getByConversation('conv-1');
      expect(remaining).toHaveLength(2);
      expect(remaining[0]!.content).toBe('keep-1');
      expect(remaining[1]!.content).toBe('keep-2');
    });

    it('does nothing if keepCount >= total messages', () => {
      msgRepo.create('conv-1', 'user', 'a');
      msgRepo.create('conv-1', 'assistant', 'b');

      msgRepo.deleteOlderThan('conv-1', 10);

      expect(msgRepo.getByConversation('conv-1')).toHaveLength(2);
    });

    it('does not affect messages in other conversations', () => {
      convRepo.create('conv-2');

      msgRepo.create('conv-1', 'user', 'c1-old');
      msgRepo.create('conv-1', 'assistant', 'c1-new');
      msgRepo.create('conv-2', 'user', 'c2-msg');

      msgRepo.deleteOlderThan('conv-1', 1);

      expect(msgRepo.getByConversation('conv-1')).toHaveLength(1);
      expect(msgRepo.getByConversation('conv-2')).toHaveLength(1);
    });
  });

  // ─── updateSources ────────────────────────────────────────

  describe('updateSources', () => {
    it('updates sources on an existing message', () => {
      const msg = msgRepo.create('conv-1', 'assistant', 'Response');
      expect(msg.sources).toBeUndefined();

      const sources: SearchResult[] = [
        { title: 'Added', url: 'https://added.com', snippet: 'Later' },
      ];

      msgRepo.updateSources(msg.id, sources);

      const messages = msgRepo.getByConversation('conv-1');
      expect(messages[0]!.sources).toBeDefined();
      expect(messages[0]!.sources![0]!.title).toBe('Added');
    });
  });

  // ─── Edge cases ───────────────────────────────────────────

  describe('edge cases', () => {
    it('handles messages with special characters', () => {
      const content = "Hello 'world' \"test\" `code` \n\ttabs & <html>";
      const msg = msgRepo.create('conv-1', 'user', content);
      expect(msg.content).toBe(content);

      const fetched = msgRepo.getByConversation('conv-1');
      expect(fetched[0]!.content).toBe(content);
    });

    it('handles very long message content', () => {
      const longContent = 'x'.repeat(100_000);
      const msg = msgRepo.create('conv-1', 'user', longContent);
      expect(msg.content.length).toBe(100_000);
    });

    it('handles malformed JSON in sources column gracefully', () => {
      // Directly insert malformed JSON via raw SQL
      db.prepare(
        "INSERT INTO messages (conversation_id, role, content, sources) VALUES (?, ?, ?, ?)"
      ).run('conv-1', 'assistant', 'bad sources', '{not valid json');

      const messages = msgRepo.getByConversation('conv-1');
      expect(messages).toHaveLength(1);
      expect(messages[0]!.sources).toBeUndefined(); // gracefully ignored
    });
  });
});
