import type Database from 'better-sqlite3';
import type { Message, SearchResult } from '../../types/index.js';

export class MessageRepository {
  private stmts: {
    create: Database.Statement;
    createWithSources: Database.Statement;
    updateSources: Database.Statement;
    getByConversation: Database.Statement;
    getRecentByConversation: Database.Statement;
    deleteOlderThan: Database.Statement;
  };

  constructor(private db: Database.Database) {
    this.stmts = {
      create: db.prepare(
        'INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)'
      ),
      createWithSources: db.prepare(
        'INSERT INTO messages (conversation_id, role, content, sources) VALUES (?, ?, ?, ?)'
      ),
      updateSources: db.prepare(
        'UPDATE messages SET sources = ? WHERE id = ?'
      ),
      getByConversation: db.prepare(
        'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC'
      ),
      getRecentByConversation: db.prepare(
        'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?'
      ),
      deleteOlderThan: db.prepare(`
        DELETE FROM messages
        WHERE conversation_id = ?
          AND id NOT IN (
            SELECT id FROM messages
            WHERE conversation_id = ?
            ORDER BY created_at DESC
            LIMIT ?
          )
      `),
    };
  }

  create(conversationId: string, role: 'user' | 'assistant', content: string, sources?: SearchResult[]): Message {
    const sourcesJson = sources && sources.length > 0 ? JSON.stringify(sources) : null;
    const result = sourcesJson
      ? this.stmts.createWithSources.run(conversationId, role, content, sourcesJson)
      : this.stmts.create.run(conversationId, role, content);
    return {
      id: Number(result.lastInsertRowid),
      conversation_id: conversationId,
      role,
      content,
      created_at: new Date().toISOString(),
      ...(sources && sources.length > 0 ? { sources } : {}),
    };
  }

  updateSources(messageId: number, sources: SearchResult[]): void {
    this.stmts.updateSources.run(JSON.stringify(sources), messageId);
  }

  getByConversation(conversationId: string): Message[] {
    const rows = this.stmts.getByConversation.all(conversationId) as any[];
    return rows.map(r => this.parseRow(r));
  }

  getRecent(conversationId: string, limit: number): Message[] {
    const rows = this.stmts.getRecentByConversation.all(conversationId, limit) as any[];
    return rows.map(r => this.parseRow(r)).reverse(); // Return in chronological order
  }

  private parseRow(row: any): Message {
    const msg: Message = {
      id: row.id,
      conversation_id: row.conversation_id,
      role: row.role,
      content: row.content,
      created_at: row.created_at,
    };
    if (row.sources) {
      try {
        msg.sources = JSON.parse(row.sources);
      } catch { /* ignore malformed JSON */ }
    }
    return msg;
  }

  deleteOlderThan(conversationId: string, keepCount: number): void {
    this.stmts.deleteOlderThan.run(conversationId, conversationId, keepCount);
  }
}
