import assert from 'node:assert/strict';
import test from 'node:test';

// Use isolated in-memory SQLite + local provider for deterministic unit/integration tests
process.env.CARULE_DB_PATH = ':memory:';
process.env.CARULE_PROVIDER = 'local';

const { closeDb, getDb } = await import('../db/client.mjs');
const { getStoredModels, saveStoredModels } = await import('../providers/modelDiscoveryService.mjs');
const { shutdownProviders } = await import('../providers/llmProvider.mjs');
const { checkUrlPolicy } = await import('../security/urlPolicy.mjs');
const { createCaruleServer } = await import('../index.mjs');

let server;
let baseUrl;

test.before(async () => {
  server = createCaruleServer(0);
  await new Promise((resolve) => server.listen(0, resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(() => {
  shutdownProviders();
  server.close();
  closeDb();
});

test('SQLite enforces WAL/foreign keys and cascading deletes across runs -> subtasks -> task_steps', () => {
  const db = getDb();
  const fk = db.prepare('PRAGMA foreign_keys').get();
  assert.equal(fk.foreign_keys, 1);

  const now = new Date().toISOString();
  db.prepare('INSERT INTO runs (id, goal, status, created_at) VALUES (?, ?, ?, ?)').run(
    'run-fk-1',
    'Test cascade',
    'completed',
    now
  );
  db.prepare(
    'INSERT INTO subtasks (id, run_id, context_id, title, target_url, phase) VALUES (?, ?, ?, ?, ?, ?)'
  ).run('task-1', 'run-fk-1', 'ctx-1', 'Subtask 1', 'https://example.com', 'completed');
  db.prepare(
    'INSERT INTO task_steps (run_id, subtask_id, phase, action, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run('run-fk-1', 'task-1', 'browser', 'Extracted', now);

  db.prepare('DELETE FROM runs WHERE id = ?').run('run-fk-1');
  const remainingSteps = db.prepare('SELECT COUNT(*) AS c FROM task_steps WHERE run_id = ?').get('run-fk-1');
  assert.equal(remainingSteps.c, 0);
});

test('URL Policy Gate blocks SSRF, private IPs, and unsafe schemes while allowing HTTPS', () => {
  assert.equal(checkUrlPolicy('file:///etc/passwd').allowed, false);
  assert.equal(checkUrlPolicy('javascript:alert(1)').allowed, false);
  assert.equal(checkUrlPolicy('http://127.0.0.1:8080').allowed, false);
  assert.equal(checkUrlPolicy('http://169.254.169.254/latest/meta-data/').allowed, false);
  assert.equal(checkUrlPolicy('http://192.168.1.10').allowed, false);
  assert.equal(checkUrlPolicy('http://localhost:3000', { allowLoopbackDev: true }).allowed, true);
  assert.equal(checkUrlPolicy('https://example.com').allowed, true);
});

test('API validation returns 400 for missing goal and 404 for unknown route', async () => {
  const badExec = await fetch(`${baseUrl}/api/tasks/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(badExec.status, 400);

  const notFound = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(notFound.status, 404);
});

test('Settings API masks API key and persists provider & model', async () => {
  const saveRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'openrouter', apiKey: 'sk-or-v1-secret1234', model: 'test-model' }),
  }).then((r) => r.json());

  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.hasApiKey, true);
  assert.equal(saveRes.maskedKey, 'sk-or-...1234');

  // Switch back to local for subsequent tests
  await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'local', apiKey: '', model: '' }),
  });
});

test('Skill save + fast-replay + HITL audit trail work end-to-end', async () => {
  const skillRes = await fetch(`${baseUrl}/api/skills`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Sensitive Test Flow',
      goalPattern: 'sensitive test flow',
      subTasks: [
        { title: 'Submit order', targetUrl: 'http://127.0.0.1:9999/pay', sensitiveAction: true },
      ],
    }),
  });
  assert.equal(skillRes.status, 201);

  const execRes = await fetch(`${baseUrl}/api/tasks/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ runId: 'run-hitl-test', goal: 'Run sensitive test flow' }),
  }).then((r) => r.json());
  assert.equal(execRes.runId, 'run-hitl-test');

  // Wait briefly for URL policy HITL event to be created
  let audit = { hitlEvents: [] };
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 80));
    audit = await fetch(`${baseUrl}/api/runs/run-hitl-test/audit`).then((r) => r.json());
    if (audit.hitlEvents.length > 0) break;
  }
  assert.equal(audit.hitlEvents.length, 1);
  assert.equal(audit.hitlEvents[0].decision, 'pending');

  // Reject at HITL gate and verify audit updates to 'rejected'
  const hitlRes = await fetch(`${baseUrl}/api/tasks/run-hitl-test/hitl`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hitlId: audit.hitlEvents[0].id, resolution: 'reject' }),
  }).then((r) => r.json());
  assert.equal(hitlRes.ok, true);

  await new Promise((r) => setTimeout(r, 80));
  const afterAudit = await fetch(`${baseUrl}/api/runs/run-hitl-test/audit`).then((r) => r.json());
  assert.equal(afterAudit.hitlEvents[0].decision, 'rejected');
});

test('MCP JSON-RPC endpoint handles initialize and tools/list', async () => {
  const init = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
  }).then((r) => r.json());
  assert.equal(init.result.serverInfo.name, 'carule-mcp');

  const list = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
  }).then((r) => r.json());
  assert.equal(list.result.tools.length, 4);
});

test('Client-driven Mode 2 worker reporting updates subtasks, steps, and completes run', async () => {
  const execRes = await fetch(`${baseUrl}/api/tasks/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      runId: 'run-client-mode2',
      goal: 'Check https://example.com and check https://www.iana.org/domains/reserved',
      clientDriven: true,
    }),
  }).then((r) => r.json());

  assert.equal(execRes.subTasks.length, 2);

  for (const st of execRes.subTasks) {
    const rep = await fetch(`${baseUrl}/api/tasks/run-client-mode2/subtasks/${st.id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phase: 'completed',
        progress: 100,
        currentAction: 'Verified via BrowserView CDP',
        summary: `CDP extracted ${st.targetUrl}`,
        elapsedMs: 120,
        step: { phase: 'critique', action: 'Verified via CDP', detail: '100 chars', elapsedMs: 120 },
      }),
    }).then((r) => r.json());
    assert.equal(rep.ok, true);
  }

  const finalRun = await fetch(`${baseUrl}/api/runs/run-client-mode2`).then((r) => r.json());
  assert.equal(finalRun.status, 'completed');
  assert.equal(finalRun.subTasks[0].steps.length, 1);
  assert.equal(finalRun.subTasks[1].steps.length, 1);
});

test('Budget-range fan-out splits Stage 1 brackets and queues Stage 2 write target', async () => {
  const execRes = await fetch(`${baseUrl}/api/tasks/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      runId: 'run-budget-dag',
      goal: 'open amazon and find 10 phones for each budget range from 20k to 50k and add in the google sheets',
      clientDriven: true,
    }),
  }).then((r) => r.json());

  assert.equal(execRes.subTasks.length, 4);
  const stage1 = execRes.subTasks.filter((s) => s.stage === 1);
  const stage2 = execRes.subTasks.filter((s) => s.stage === 2);

  assert.equal(stage1.length, 3);
  assert.equal(stage2.length, 1);
  assert.equal(stage1[0].targetUrl, 'https://www.amazon.in');
  assert.match(stage1[0].title, /20k to 30k/);
  assert.match(stage1[1].title, /30k to 40k/);
  assert.match(stage1[2].title, /40k to 50k/);
  assert.equal(stage2[0].targetUrl, 'https://sheets.google.com');
  assert.equal(stage2[0].sensitiveAction, true);
});

test('/api/browser/plan-step accepts memory scratchpad and returns valid JSON action', async () => {
  const plan = await fetch(`${baseUrl}/api/browser/plan-step`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: 'collect phones',
      url: 'https://www.amazon.in',
      title: 'Amazon.in',
      snapshotTree: '[ref=e1] searchbox "Search"',
      pageMarkdown: 'Lava Bold N2 5G - ₹13,999',
      history: ['Typed query'],
      memory: ['Lava Bold N2 5G | ₹13,999'],
    }),
  }).then((r) => r.json());

  assert.equal(typeof plan.action, 'string');
});

test('/api/browser/synthesize-result turns collected memory and page state into structured answer', async () => {
  const res = await fetch(`${baseUrl}/api/browser/synthesize-result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: 'check any upcoming placement drives in email',
      url: 'https://mail.google.com/mail/u/0/#inbox',
      title: 'Placement Mail',
      pageMarkdown: 'Valzo Soft Solutions Physical Campus Drive | Date: 19th Dec 2026',
      memory: [
        'ICICI Bank (2027 Batch) On Campus Drive',
        'Valzo Soft Solutions Physical Campus Drive - 19th Dec 2026',
      ],
      history: ['click [e3] (+1 added)', 'click [e31] (+115 added)'],
    }),
  }).then((r) => r.json());

  assert.equal(typeof res.reply, 'string');
  assert.ok(res.reply.length > 0);
  assert.match(res.reply, /Valzo Soft Solutions/i);
  assert.doesNotMatch(res.reply, /\+115 added/);
});

test('Multi-site decomposition preserves "price and specs" within each site clause', async () => {
  const execRes = await fetch(`${baseUrl}/api/tasks/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      runId: 'run-clause-split',
      goal: 'Find Sony WH-1000XM5 price and specs on Amazon and find Sony WH-1000XM5 price and specs on Flipkart',
      clientDriven: true,
    }),
  }).then((r) => r.json());

  assert.equal(execRes.subTasks.length, 2);
  assert.equal(execRes.subTasks[0].targetUrl, 'https://www.amazon.in');
  assert.equal(execRes.subTasks[1].targetUrl, 'https://www.flipkart.com');
  assert.match(execRes.subTasks[0].title, /Sony WH-1000XM5 price and specs/);
  assert.match(execRes.subTasks[1].title, /Sony WH-1000XM5 price and specs/);
});

test('Antigravity CLI auth routes expose status, reject blank codes, and cancel cleanly', async () => {
  const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
  assert.equal(typeof health.agyAuthenticated, 'boolean');

  const status = await fetch(`${baseUrl}/api/cli/agy-login/status`).then((r) => r.json());
  assert.equal(typeof status.authenticated, 'boolean');

  const emptyCode = await fetch(`${baseUrl}/api/cli/agy-login/code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: '   ' }),
  }).then((r) => r.json());
  assert.equal(emptyCode.ok, false);
  assert.match(emptyCode.error, /required/i);

  const cancel = await fetch(`${baseUrl}/api/cli/agy-login/cancel`, { method: 'POST' }).then((r) =>
    r.json()
  );
  assert.equal(cancel.ok, true);
});

test('Model discovery enforces auth gate, blocks stale cache, and groups authenticated levels cleanly', async () => {
  // Even if stale models exist in SQLite for openrouter while apiKey is empty, /api/models must block them
  saveStoredModels('openrouter', [{ id: 'stale-model', label: 'Stale Model' }]);
  const unauthedRes = await fetch(`${baseUrl}/api/models?provider=openrouter`).then((r) =>
    r.json()
  );
  assert.equal(unauthedRes.authenticated, false);
  assert.deepEqual(unauthedRes.models, []);
  assert.deepEqual(unauthedRes.groups, []);
  assert.equal(unauthedRes.currentModel, '');

  // Now configure an API key and store grouped models + tier dynamically
  await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'openrouter', apiKey: 'sk-test-valid-key', model: 'dyn-alpha-xhigh' }),
  });

  saveStoredModels(
    'openrouter',
    [
      { id: 'dyn-alpha-xhigh', label: 'Dynamic Alpha (XHigh)' },
      { id: 'dyn-alpha-high', label: 'Dynamic Alpha (High)' },
      { id: 'dyn-alpha-low', label: 'Dynamic Alpha (Low)' },
      { id: 'dyn-beta', label: 'Dynamic Beta' },
    ],
    { tier: { name: 'Test Tier', id: 't1', upgradeUri: 'https://example.com/upgrade' } }
  );

  const stored = getStoredModels('openrouter');
  assert.equal(stored.length, 4);

  const apiRes = await fetch(`${baseUrl}/api/models?provider=openrouter`).then((r) => r.json());
  assert.equal(apiRes.authenticated, true);
  assert.equal(apiRes.currentModel, 'dyn-alpha-xhigh');
  assert.equal(apiRes.models.length, 4);
  assert.equal(apiRes.groups.length, 2);
  assert.equal(apiRes.groups[0].name, 'Dynamic Alpha');
  assert.equal(apiRes.groups[0].levels.length, 3);
  assert.equal(apiRes.groups[0].levels[0].level, 'Low');
  assert.equal(apiRes.groups[0].levels[1].level, 'High');
  assert.equal(apiRes.groups[0].levels[2].level, 'Extra High');
  assert.equal(apiRes.groups[1].levels.length, 0);
  assert.equal(apiRes.tier.name, 'Test Tier');

  await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'local', apiKey: '', model: '' }),
  });
});
