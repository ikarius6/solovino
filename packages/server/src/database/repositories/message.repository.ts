import type Database from 'better-sqlite3';
import type { Message } from '../../types/index.js';

export class MessageRepository {
  private stmts: {
    create: Database.Statement;
    getByConversation: Database.Statement;
    getRecentByConversation: Database.Statement;
    deleteOlderThan: Database.Statement;
  };

  constructor(private db: Database.Database) {
    this.stmts = {
      create: db.prepare(
        'INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)'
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

  create(conversationId: string, role: 'user' | 'assistant', content: string): Message {
    const result = this.stmts.create.run(conversationId, role, content);
    return {
      id: Number(result.lastInsertRowid),
      conversation_id: conversationId,
      role,
      content,
      created_at: new Date().toISOString(),
    };
  }

  getByConversation(conversationId: string): Message[] {
    return this.stmts.getByConversation.all(conversationId) as Message[];
  }

  getRecent(conversationId: string, limit: number): Message[] {
    const rows = this.stmts.getRecentByConversation.all(conversationId, limit) as Message[];
    return rows.reverse(); // Return in chronological order
  }

  deleteOlderThan(conversationId: string, keepCount: number): void {
    this.stmts.deleteOlderThan.run(conversationId, conversationId, keepCount);
  }
}
