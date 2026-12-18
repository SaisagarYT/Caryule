import { getDb } from '../client.mjs';

export function recordHitlCreated({ id, runId, subTaskId, kind, reason }) {
  const db = getDb();
  db.prepare(`
    INSERT INTO hitl_events (id, run_id, subtask_id, kind, reason, decision, created_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).run(id, runId, subTaskId, kind, reason, new Date().toISOString());
}

export function recordHitlResolved(id, approved) {
  const db = getDb();
  db.prepare(`
    UPDATE hitl_events
    SET decision = ?, resolved_at = ?
    WHERE id = ?
  `).run(approved ? 'approved' : 'rejected', new Date().toISOString(), id);
}

export function listHitlEvents(runId) {
  const db = getDb();
  return db
    .prepare('SELECT * FROM hitl_events WHERE run_id = ? ORDER BY created_at ASC')
    .all(runId);
}
