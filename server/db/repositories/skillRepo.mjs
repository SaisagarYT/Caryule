import { getDb } from '../client.mjs';

export function saveSkill({ id, name, goalPattern, subTasks }) {
  const db = getDb();
  const cleanSubTasks = (subTasks || []).map((s) => ({
    title: s.title,
    targetUrl: s.targetUrl,
    sensitiveAction: Boolean(s.sensitiveAction),
  }));
  db.prepare(`
    INSERT INTO skills (id, name, goal_pattern, subtasks_json, use_count, created_at)
    VALUES (?, ?, ?, ?, 0, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      subtasks_json = excluded.subtasks_json
  `).run(id, name, goalPattern, JSON.stringify(cleanSubTasks), new Date().toISOString());
}

export function findMatchingSkill(goal) {
  const db = getDb();
  const lower = (goal || '').toLowerCase().trim();
  const skills = db.prepare('SELECT * FROM skills ORDER BY use_count DESC').all();
  for (const sk of skills) {
    const pattern = sk.goal_pattern.toLowerCase();
    if (lower === pattern || lower.includes(pattern)) {
      db.prepare('UPDATE skills SET use_count = use_count + 1 WHERE id = ?').run(sk.id);
      return {
        id: sk.id,
        name: sk.name,
        subTasks: JSON.parse(sk.subtasks_json),
      };
    }
  }
  return null;
}

export function deleteSkill(id) {
  const db = getDb();
  db.prepare('DELETE FROM skills WHERE id = ?').run(id);
}

export function listSkills() {
  const db = getDb();
  return db
    .prepare('SELECT id, name, goal_pattern, subtasks_json, use_count, created_at FROM skills ORDER BY created_at DESC')
    .all()
    .map((row) => {
      let subTasks = [];
      try {
        subTasks = JSON.parse(row.subtasks_json || '[]');
      } catch {
        subTasks = [];
      }
      return {
        id: row.id,
        name: row.name,
        goal_pattern: row.goal_pattern,
        subTasks,
        use_count: row.use_count,
        created_at: row.created_at,
      };
    });
}
