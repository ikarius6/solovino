import type Database from 'better-sqlite3';

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL DEFAULT '',
      summary TEXT DEFAULT '',
      total_tokens INTEGER DEFAULT 0,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conversation
      ON messages(conversation_id);

    CREATE INDEX IF NOT EXISTS idx_messages_created
      ON messages(conversation_id, created_at);
  `);

  // Migration: add session_id column to existing databases
  const columns = db.prepare("PRAGMA table_info(conversations)").all() as { name: string }[];
  if (!columns.some(c => c.name === 'session_id')) {
    db.exec("ALTER TABLE conversations ADD COLUMN session_id TEXT NOT NULL DEFAULT ''");
    console.log('[DB] Migrated: added session_id column to conversations');
  }

  // Create session index (after migration ensures column exists)
  db.exec("CREATE INDEX IF NOT EXISTS idx_conversations_session ON conversations(session_id)");

  // Migration: add sources column to messages table
  const msgColumns = db.prepare("PRAGMA table_info(messages)").all() as { name: string }[];
  if (!msgColumns.some(c => c.name === 'sources')) {
    db.exec("ALTER TABLE messages ADD COLUMN sources TEXT DEFAULT NULL");
    console.log('[DB] Migrated: added sources column to messages');
  }

  console.log('[DB] Schema migrations applied');
}
