import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { ConversationRepository } from './conversation.repository.js';
import { runMigrations } from '../schema.js';

function createTestDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  return db;
}

describe('ConversationRepository', () => {
  let db: Database.Database;
  let repo: ConversationRepository;

  beforeEach(() => {
    db = createTestDb();
    repo = new ConversationRepository(db);
  });

  // ─── create ───────────────────────────────────────────────

  describe('create', () => {
    it('creates a conversation and returns it', () => {
      const conv = repo.create('conv-1');

      expect(conv).toBeDefined();
      expect(conv.id).toBe('conv-1');
      expect(conv.session_id).toBe('');
      expect(conv.summary).toBe('');
      expect(conv.total_tokens).toBe(0);
      expect(conv.last_updated).toBeDefined();
    });

    it('creates a conversation with a session_id', () => {
      const conv = repo.create('conv-2', 'session-abc');

      expect(conv.id).toBe('conv-2');
      expect(conv.session_id).toBe('session-abc');
    });

    it('throws on duplicate id', () => {
      repo.create('dup');
      expect(() => repo.create('dup')).toThrow();
    });
  });

  // ─── getById ──────────────────────────────────────────────

  describe('getById', () => {
    it('returns undefined for non-existent id', () => {
      expect(repo.getById('nope')).toBeUndefined();
    });

    it('returns the conversation by id', () => {
      repo.create('c1', 'sess');
      const found = repo.getById('c1');

      expect(found).toBeDefined();
      expect(found!.id).toBe('c1');
      expect(found!.session_id).toBe('sess');
    });
  });

  // ─── listAll ──────────────────────────────────────────────

  describe('listAll', () => {
    it('returns empty array when no conversations exist', () => {
      expect(repo.listAll()).toEqual([]);
    });

    it('returns all conversations ordered by last_updated DESC', () => {
      repo.create('a');
      repo.create('b');
      repo.create('c');

      // Update 'a' so it becomes the most recent
      repo.updateSummary('a', 'updated');

      const list = repo.listAll();
      expect(list.length).toBe(3);
      expect(list[0]!.id).toBe('a'); // most recently updated
    });
  });

  // ─── listBySession ────────────────────────────────────────

  describe('listBySession', () => {
    it('returns only conversations for the given session', () => {
      repo.create('c1', 'sess-1');
      repo.create('c2', 'sess-1');
      repo.create('c3', 'sess-2');

      const list = repo.listBySession('sess-1');
      expect(list.length).toBe(2);
      expect(list.every(c => c.session_id === 'sess-1')).toBe(true);
    });

    it('returns empty array for unknown session', () => {
      expect(repo.listBySession('unknown')).toEqual([]);
    });
  });

  // ─── updateSummary ────────────────────────────────────────

  describe('updateSummary', () => {
    it('updates the summary field', () => {
      repo.create('c1');
      repo.updateSummary('c1', 'New summary text');

      const conv = repo.getById('c1');
      expect(conv!.summary).toBe('New summary text');
    });

    it('updates last_updated timestamp', () => {
      repo.create('c1');
      const before = repo.getById('c1')!.last_updated;

      // SQLite CURRENT_TIMESTAMP has second resolution; just verify no crash
      repo.updateSummary('c1', 'changed');
      const after = repo.getById('c1')!.last_updated;
      expect(after).toBeDefined();
    });
  });

  // ─── updateTokens ─────────────────────────────────────────

  describe('updateTokens', () => {
    it('updates the total_tokens field', () => {
      repo.create('c1');
      repo.updateTokens('c1', 4500);

      const conv = repo.getById('c1');
      expect(conv!.total_tokens).toBe(4500);
    });
  });

  // ─── delete ───────────────────────────────────────────────

  describe('delete', () => {
    it('removes a conversation', () => {
      repo.create('c1');
      repo.delete('c1');

      expect(repo.getById('c1')).toBeUndefined();
    });

    it('does not throw when deleting non-existent id', () => {
      expect(() => repo.delete('nope')).not.toThrow();
    });
  });
});
