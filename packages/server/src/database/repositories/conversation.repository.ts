import type Database from 'better-sqlite3';
import type { Conversation } from '../../types/index.js';

export class ConversationRepository {
  private stmts: {
    create: Database.Statement;
    getById: Database.Statement;
    listAll: Database.Statement;
    listBySession: Database.Statement;
    updateSummary: Database.Statement;
    updateTokens: Database.Statement;
    delete: Database.Statement;
  };

  constructor(private db: Database.Database) {
    this.stmts = {
      create: db.prepare(
        'INSERT INTO conversations (id, session_id) VALUES (?, ?)'
      ),
      getById: db.prepare(
        'SELECT * FROM conversations WHERE id = ?'
      ),
      listAll: db.prepare(
        'SELECT * FROM conversations ORDER BY last_updated DESC'
      ),
      listBySession: db.prepare(
        'SELECT * FROM conversations WHERE session_id = ? ORDER BY last_updated DESC'
      ),
      updateSummary: db.prepare(
        'UPDATE conversations SET summary = ?, last_updated = CURRENT_TIMESTAMP WHERE id = ?'
      ),
      updateTokens: db.prepare(
        'UPDATE conversations SET total_tokens = ?, last_updated = CURRENT_TIMESTAMP WHERE id = ?'
      ),
      delete: db.prepare(
        'DELETE FROM conversations WHERE id = ?'
      ),
    };
  }

  create(id: string, sessionId: string = ''): Conversation {
    this.stmts.create.run(id, sessionId);
    return this.getById(id)!;
  }

  getById(id: string): Conversation | undefined {
    return this.stmts.getById.get(id) as Conversation | undefined;
  }

  listAll(): Conversation[] {
    return this.stmts.listAll.all() as Conversation[];
  }

  listBySession(sessionId: string): Conversation[] {
    return this.stmts.listBySession.all(sessionId) as Conversation[];
  }

  updateSummary(id: string, summary: string): void {
    this.stmts.updateSummary.run(summary, id);
  }

  updateTokens(id: string, tokens: number): void {
    this.stmts.updateTokens.run(tokens, id);
  }

  delete(id: string): void {
    this.stmts.delete.run(id);
  }
}
