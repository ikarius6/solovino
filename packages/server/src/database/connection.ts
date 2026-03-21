import Database from 'better-sqlite3';
import { config } from '../config.js';
import { runMigrations } from './schema.js';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

let db: Database.Database | null = null;

export function getDatabase(): Database.Database {
  if (!db) {
    // Ensure the data directory exists
    mkdirSync(dirname(config.dbPath), { recursive: true });

    db = new Database(config.dbPath);

    // Enable WAL mode for better concurrent read performance
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Run schema migrations
    runMigrations(db);

    console.log(`[DB] Connected to SQLite at ${config.dbPath}`);
  }
  return db;
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
    console.log('[DB] Connection closed');
  }
}
