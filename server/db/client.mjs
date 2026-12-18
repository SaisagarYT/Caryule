import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance = null;

/**
 * Returns the singleton SQLite connection (WAL mode + foreign keys enforced).
 * Supports CARULE_DB_PATH=":memory:" or a custom file path for isolated tests.
 */
export function getDb(customPath = process.env.CARULE_DB_PATH) {
  if (dbInstance) return dbInstance;

  const dbPath = customPath || path.resolve(process.cwd(), 'server', 'data', 'carule.db');
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  dbInstance = new DatabaseSync(dbPath);
  dbInstance.exec('PRAGMA journal_mode = WAL;');
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  return dbInstance;
}

/**
 * Runs a callback inside an atomic SQLite transaction (BEGIN / COMMIT / ROLLBACK).
 */
export function withTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors if already rolled back
    }
    throw err;
  }
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
