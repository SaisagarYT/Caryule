import { getDb, withTransaction } from './client.mjs';

const MIGRATIONS = [
  {
    version: 1,
    name: 'initial_normalized_carule_schema',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          space_id TEXT NOT NULL DEFAULT 'space-default',
          title TEXT NOT NULL DEFAULT 'Caryule Session',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS runs (
          id TEXT PRIMARY KEY,
          session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
          goal TEXT NOT NULL,
          status TEXT NOT NULL,
          replayed_from_skill TEXT,
          aggregated_summary TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS subtasks (
          id TEXT NOT NULL,
          run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
          context_id TEXT NOT NULL,
          title TEXT NOT NULL,
          target_url TEXT NOT NULL,
          sensitive_action INTEGER NOT NULL DEFAULT 0,
          phase TEXT NOT NULL,
          progress INTEGER NOT NULL DEFAULT 0,
          elapsed_ms INTEGER NOT NULL DEFAULT 0,
          summary TEXT DEFAULT '',
          PRIMARY KEY (run_id, id)
        );

        CREATE TABLE IF NOT EXISTS task_steps (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          run_id TEXT NOT NULL,
          subtask_id TEXT NOT NULL,
          phase TEXT NOT NULL,
          action TEXT NOT NULL,
          detail TEXT DEFAULT '',
          elapsed_ms INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          FOREIGN KEY (run_id, subtask_id) REFERENCES subtasks(run_id, id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS hitl_events (
          id TEXT PRIMARY KEY,
          run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
          subtask_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          reason TEXT NOT NULL,
          decision TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL,
          resolved_at TEXT
        );

        CREATE TABLE IF NOT EXISTS skills (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          goal_pattern TEXT NOT NULL,
          subtasks_json TEXT NOT NULL,
          use_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_task_steps_subtask ON task_steps(run_id, subtask_id);
        CREATE INDEX IF NOT EXISTS idx_hitl_run ON hitl_events(run_id);
      `);
    },
  },
  {
    version: 2,
    name: 'backfill_runs_and_subtasks_columns_for_legacy_db',
    up(db) {
      // Safely add columns if an older server/data/carule.db already existed
      const runCols = new Set(db.prepare('PRAGMA table_info(runs)').all().map((c) => c.name));
      if (!runCols.has('session_id')) {
        db.exec('ALTER TABLE runs ADD COLUMN session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL;');
      }
      if (!runCols.has('replayed_from_skill')) {
        db.exec('ALTER TABLE runs ADD COLUMN replayed_from_skill TEXT;');
      }

      const subCols = new Set(db.prepare('PRAGMA table_info(subtasks)').all().map((c) => c.name));
      if (!subCols.has('sensitive_action')) {
        db.exec('ALTER TABLE subtasks ADD COLUMN sensitive_action INTEGER NOT NULL DEFAULT 0;');
      }
      if (!subCols.has('elapsed_ms')) {
        db.exec('ALTER TABLE subtasks ADD COLUMN elapsed_ms INTEGER NOT NULL DEFAULT 0;');
      }
    },
  },
  {
    version: 3,
    name: 'provider_configs_table',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS provider_configs (
          provider_id TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 1,
          api_key TEXT NOT NULL DEFAULT '',
          base_url TEXT NOT NULL DEFAULT '',
          default_model TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
];

export function runMigrations() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version)
  );

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    withTransaction(() => {
      m.up(db);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        m.version,
        m.name,
        new Date().toISOString()
      );
    });
  }
}
