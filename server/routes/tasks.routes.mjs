import { assertNonEmptyString, readJsonBody, sendJson } from '../middleware/http.mjs';
import { resolveHitl } from '../services/hitlService.mjs';
import {
  getRun,
  planNextBrowserAction,
  reportSubTaskProgress,
  startOrchestration,
  synthesizeBrowserResult,
} from '../services/orchestratorService.mjs';
import { subscribeToRun } from '../services/sseBroker.mjs';

export async function handleTaskRoutes(req, res, url) {
  if (req.method === 'POST' && url.pathname === '/api/browser/plan-step') {
    const body = await readJsonBody(req);
    const step = await planNextBrowserAction({
      goal: String(body.goal || ''),
      url: String(body.url || ''),
      title: String(body.title || ''),
      snapshotTree: String(body.snapshotTree || ''),
      pageMarkdown: String(body.pageMarkdown || ''),
      history: Array.isArray(body.history) ? body.history : [],
      memory: Array.isArray(body.memory) ? body.memory : [],
      step: body.step,
      maxSteps: body.maxSteps,
      model: typeof body.model === 'string' ? body.model : undefined,
    });
    sendJson(res, 200, step);
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/browser/synthesize-result') {
    const body = await readJsonBody(req);
    const result = await synthesizeBrowserResult({
      goal: String(body.goal || ''),
      url: String(body.url || ''),
      title: String(body.title || ''),
      pageMarkdown: String(body.pageMarkdown || ''),
      memory: Array.isArray(body.memory) ? body.memory : [],
      history: Array.isArray(body.history) ? body.history : [],
    });
    sendJson(res, 200, result);
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/tasks/execute') {
    const body = await readJsonBody(req);
    const goal = assertNonEmptyString(body.goal, 'goal');
    const run = await startOrchestration({
      runId: body.runId,
      sessionId: body.sessionId || null,
      spaceId: body.spaceId || 'space-default',
      goal,
      policy: body.securityPolicy || body.policy,
      clientDriven: Boolean(body.clientDriven),
      reasoningMode: body.reasoningMode,
      thinking: Boolean(body.thinking),
      activeTabUrl: body.activeTabUrl,
      activeTabMarkdown: body.activeTabMarkdown,
    });
    sendJson(res, 202, {
      runId: run.id,
      status: run.status,
      runTitle: run.runTitle || '',
      orchestratorThought: run.orchestratorThought || '',
      streamUrl: `/api/events/${run.id}`,
      subTasks: run.subTasks,
      run: run.subTasks.length === 0 ? run : undefined,
    });
    return true;
  }

  if (req.method === 'POST' && /^\/api\/tasks\/[^/]+\/subtasks\/[^/]+\/report$/.test(url.pathname)) {
    const parts = url.pathname.split('/');
    const runId = parts[3];
    const subTaskId = parts[5];
    const body = await readJsonBody(req);
    const updated = await reportSubTaskProgress({
      runId,
      subTaskId,
      phase: body.phase,
      progress: body.progress,
      currentAction: body.currentAction,
      step: body.step,
      summary: body.summary,
      elapsedMs: body.elapsedMs,
    });
    sendJson(res, updated ? 200 : 404, updated ? { ok: true, status: updated.status } : { error: 'Run or subtask not found' });
    return true;
  }

  if (
    req.method === 'POST' &&
    (url.pathname === '/api/tasks/hitl' || /^\/api\/tasks\/[^/]+\/hitl$/.test(url.pathname))
  ) {
    const body = await readJsonBody(req);
    const hitlId = assertNonEmptyString(body.hitlId, 'hitlId');
    const approved =
      typeof body.approved === 'boolean'
        ? body.approved
        : body.resolution === 'approve' || body.resolution === 'manual';
    const resolved = resolveHitl(hitlId, approved);
    sendJson(res, resolved ? 200 : 404, { ok: resolved });
    return true;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/events/')) {
    const runId = url.pathname.replace('/api/events/', '');
    const run = getRun(runId);
    if (!run) {
      sendJson(res, 404, { error: 'Run not found' });
      return true;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`event: snapshot\ndata: ${JSON.stringify({ run })}\n\n`);
    const unsubscribe = subscribeToRun(runId, res);
    req.on('close', unsubscribe);
    return true;
  }

  return false;
}
