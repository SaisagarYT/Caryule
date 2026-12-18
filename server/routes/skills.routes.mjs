import crypto from 'node:crypto';
import { deleteSkill, listSkills, saveSkill } from '../db/repositories/skillRepo.mjs';
import { assertNonEmptyString, HttpError, readJsonBody, sendJson } from '../middleware/http.mjs';

export async function handleSkillRoutes(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/skills') {
    sendJson(res, 200, { skills: listSkills() });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/skills') {
    const body = await readJsonBody(req);
    const name = assertNonEmptyString(body.name, 'name');
    const goalPattern = assertNonEmptyString(body.goalPattern, 'goalPattern');
    if (!Array.isArray(body.subTasks)) {
      throw new HttpError(400, 'Missing subTasks[] array.');
    }
    const id = body.id || `skill-${crypto.randomUUID().slice(0, 8)}`;
    saveSkill({ id, name, goalPattern, subTasks: body.subTasks });
    sendJson(res, 201, { ok: true, id });
    return true;
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/skills/')) {
    const id = decodeURIComponent(url.pathname.replace('/api/skills/', ''));
    deleteSkill(id);
    sendJson(res, 200, { ok: true, id });
    return true;
  }

  return false;
}
