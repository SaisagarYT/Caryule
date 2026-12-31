import { getDb, withTransaction } from '../client.mjs';

export function createSession({ id, spaceId = 'space-default', title = 'Caryule Session' }) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO sessions (id, space_id, title, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `).run(id, spaceId, title, now);
}

export function saveRun(run) {
  withTransaction((db) => {
    if (run.sessionId) {
      createSession({ id: run.sessionId, spaceId: run.spaceId || 'space-default', title: run.goal.slice(0, 60) });
    }

    db.prepare(`
      INSERT INTO runs (id, session_id, goal, status, replayed_from_skill, aggregated_summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        replayed_from_skill = excluded.replayed_from_skill,
        aggregated_summary = excluded.aggregated_summary
    `).run(
      run.id,
      run.sessionId || null,
      run.goal,
      run.status,
      run.replayedFromSkill || null,
      run.aggregatedSummary || '',
      run.createdAt
    );

    const subStmt = db.prepare(`
      INSERT INTO subtasks (id, run_id, context_id, title, target_url, sensitive_action, phase, progress, elapsed_ms, summary)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(run_id, id) DO UPDATE SET
        phase = excluded.phase,
        progress = excluded.progress,
        elapsed_ms = excluded.elapsed_ms,
        summary = excluded.summary
    `);

    for (const st of run.subTasks || []) {
      subStmt.run(
        st.id,
        run.id,
        st.contextId,
        st.title,
        st.targetUrl,
        st.sensitiveAction ? 1 : 0,
        st.phase,
        st.progress ?? 0,
        st.elapsedMs ?? 0,
        st.summary || ''
      );
    }
  });
}

export function appendTaskStep({ runId, subTaskId, phase, action, detail = '', elapsedMs = 0 }) {
  const db = getDb();
  db.prepare(`
    INSERT INTO task_steps (run_id, subtask_id, phase, action, detail, elapsed_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(runId, subTaskId, phase, action, detail, elapsedMs, new Date().toISOString());
}

export function listRecentRuns(limit = 20) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM runs ORDER BY created_at DESC LIMIT ?').all(limit);
  const subStmt = db.prepare('SELECT * FROM subtasks WHERE run_id = ?');
  const stepStmt = db.prepare('SELECT phase, action, detail, elapsed_ms, created_at FROM task_steps WHERE run_id = ? AND subtask_id = ? ORDER BY id ASC');

  return rows.map((r) => ({
    id: r.id,
    sessionId: r.session_id,
    goal: r.goal,
    status: r.status,
    replayedFromSkill: r.replayed_from_skill,
    aggregatedSummary: r.aggregated_summary,
    createdAt: r.created_at,
    subTasks: subStmt.all(r.id).map((s) => ({
      id: s.id,
      contextId: s.context_id,
      title: s.title,
      targetUrl: s.target_url,
      sensitiveAction: Boolean(s.sensitive_action),
      phase: s.phase,
      progress: s.progress,
      elapsedMs: s.elapsed_ms,
      summary: s.summary,
      steps: stepStmt.all(r.id, s.id),
    })),
  }));
}

export function deleteRunsByIds(runIds = []) {
  if (!Array.isArray(runIds) || runIds.length === 0) return 0;
  let removed = 0;
  withTransaction((db) => {
    const delSteps = db.prepare('DELETE FROM task_steps WHERE run_id = ?');
    const delSubs = db.prepare('DELETE FROM subtasks WHERE run_id = ?');
    const delRun = db.prepare('DELETE FROM runs WHERE id = ?');
    for (const id of runIds) {
      delSteps.run(id);
      delSubs.run(id);
      const info = delRun.run(id);
      removed += info.changes || 0;
    }
  });
  return removed;
}

export function clearCompletedRunsDb() {
  let removed = 0;
  withTransaction((db) => {
    const rows = db.prepare("SELECT id FROM runs WHERE status IN ('completed', 'failed', 'cancelled')").all();
    if (rows.length > 0) {
      const delSteps = db.prepare('DELETE FROM task_steps WHERE run_id = ?');
      const delSubs = db.prepare('DELETE FROM subtasks WHERE run_id = ?');
      const delRun = db.prepare('DELETE FROM runs WHERE id = ?');
      for (const r of rows) {
        delSteps.run(r.id);
        delSubs.run(r.id);
        const info = delRun.run(r.id);
        removed += info.changes || 0;
      }
    }
  });
  return removed;
}
