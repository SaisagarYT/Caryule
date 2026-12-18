import { listHitlEvents } from '../db/repositories/auditRepo.mjs';
import { clearCompletedRunsDb, deleteRunsByIds, listRecentRuns } from '../db/repositories/runRepo.mjs';
import { readJsonBody, sendJson } from '../middleware/http.mjs';
import { getRun } from '../services/orchestratorService.mjs';

export async function handleRunRoutes(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/runs') {
    sendJson(res, 200, { runs: listRecentRuns(40) });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/runs/clear-completed') {
    const removed = clearCompletedRunsDb();
    sendJson(res, 200, { ok: true, removed });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/runs/delete') {
    const body = await readJsonBody(req);
    const removed = deleteRunsByIds(Array.isArray(body?.ids) ? body.ids : []);
    sendJson(res, 200, { ok: true, removed });
    return true;
  }

  if (req.method === 'GET' && /^\/api\/runs\/[^/]+\/audit$/.test(url.pathname)) {
    const runId = url.pathname.split('/')[3];
    sendJson(res, 200, { hitlEvents: listHitlEvents(runId) });
    return true;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/runs/')) {
    const runId = url.pathname.replace('/api/runs/', '');
    const run = getRun(runId) || listRecentRuns(50).find((r) => r.id === runId);
    sendJson(res, run ? 200 : 404, run || { error: 'Run not found' });
    return true;
  }

  return false;
}
