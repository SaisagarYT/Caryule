import { useAgentStore } from '../store/useAgentStore';
import { useBrowserStore } from '../store/useBrowserStore';
import type { AgentModel } from '../types';
import type {
  AggregatedResult,
  BenchmarkMetrics,
  HITLRequest,
  HITLResolution,
  IntentRoute,
  SubTask,
  TaskRun,
  TaskRunStatus,
  TaskStep,
} from '../types/agent';

export interface IntentClassification {
  intent: IntentRoute;
  reason: string;
  resolvedUrl?: string;
}

export interface ExecuteGoalOptions {
  model?: AgentModel;
  forceBrowserExecution?: boolean;
  onRunStarted?: (run: TaskRun) => void;
  onRunCompleted?: (run: TaskRun) => void;
}

interface SubTaskBlueprint {
  title: string;
  targetApp: string;
  targetUrl: string;
  sequentialEstimateMs: number;
  summary: string;
  requiresHitl?: {
    kind: HITLRequest['kind'];
    risk: HITLRequest['risk'];
    title: string;
    description: string;
    tool: string;
    mmid?: string;
    payloadSummary: string;
    obstacleType?: HITLRequest['obstacleType'];
  };
  steps: Array<{
    phase: TaskStep['phase'];
    action: string;
    toolName: string;
    mmid?: string;
    detail: string;
    durationMs: number;
    recovered?: boolean;
  }>;
}

interface SimulatedSubTaskController {
  runId: string;
  subTaskId: string;
  blueprint: SubTaskBlueprint;
  nextStepIndex: number;
  paused: boolean;
  waitingHitl: boolean;
  cancelled: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

const activeControllers = new Map<string, SimulatedSubTaskController>();
const hitlLookup = new Map<string, { runId: string; subTaskId: string }>();

const BARE_DESTINATIONS: Record<string, string> = {
  github: 'https://github.com',
  gmail: 'https://mail.google.com',
  youtube: 'https://www.youtube.com',
  wikipedia: 'https://www.wikipedia.org',
  reddit: 'https://www.reddit.com',
  notion: 'https://www.notion.so',
  docs: 'https://docs.google.com',
  sheets: 'https://sheets.google.com',
  slides: 'https://slides.google.com',
  linear: 'https://linear.app',
  jira: 'https://www.atlassian.com/software/jira',
  chatgpt: 'https://chatgpt.com',
  x: 'https://x.com',
  twitter: 'https://x.com',
};

const nowTimeLabel = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const extractDomain = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web-session';
  }
};

const isLoopbackOrPrivateHost = (text: string): boolean =>
  /\b(127\.0\.0\.1|169\.254\.169\.254|0\.0\.0\.0|localhost|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)\b/i.test(
    text
  );

/**
 * Adaptive 3-way intent classifier matching IntentService + DestinationService.
 * Routes pure public Q&A away from heavy Playwright automation while preserving
 * isolated BrowserContext execution for multi-app and authenticated workflows.
 */
export const classifyIntent = (
  rawGoal: string,
  forceBrowserExecution = false
): IntentClassification => {
  const goal = rawGoal.trim();
  const lower = goal.toLowerCase();

  if (forceBrowserExecution) {
    return {
      intent: 'multi_task_web',
      reason: 'Live browser execution requested to verify DOM state directly.',
    };
  }

  // 1. Direct URL or bare site navigation
  const bareMatch = lower.match(/^(?:open|go to|visit|launch)\s+([a-z0-9.-]+)$/i);
  if (bareMatch) {
    const target = bareMatch[1];
    const resolvedUrl =
      BARE_DESTINATIONS[target] ||
      (target.includes('.') ? `https://${target}` : undefined);
    if (resolvedUrl) {
      return {
        intent: 'navigate',
        reason: `DestinationService resolved "${target}" directly without spawning agent planning.`,
        resolvedUrl,
      };
    }
  }
  if (/^(https?:\/\/)?[a-z0-9-]+\.[a-z]{2,}(\/.*)?$/i.test(goal) && !goal.includes(' ')) {
    const resolvedUrl = goal.startsWith('http') ? goal : `https://${goal}`;
    return {
      intent: 'navigate',
      reason: 'Direct URL navigation routed straight to active browser tab.',
      resolvedUrl,
    };
  }

  // 2. Stateful, authenticated, side-effect, or multi-app concurrent tasks
  const multiTaskSignals =
    /\b(gmail|email|inbox|slack|jira|notion|sheet|sheets|docs|slides|pdf|form|submit|send|pay|checkout|book|login|portal|dashboard|download|upload|ticket|pr|pull request|issues|calendar|captcha|2fa|simultaneously|concurrent|across|and update|and draft)\b/i;

  if (multiTaskSignals.test(goal) || isLoopbackOrPrivateHost(goal)) {
    return {
      intent: 'multi_task_web',
      reason:
        'Detected stateful/authenticated or multi-application actions requiring isolated BrowserContext execution.',
    };
  }

  // 3. Fast Q&A / public knowledge lookup
  return {
    intent: 'fast_qa',
    reason:
      'Pure informational query routed via Fast Q&A path (skips BrowserContext spin-up to save compute).',
  };
};

const detectBlueprintsForGoal = (goal: string): SubTaskBlueprint[] => {
  const lower = goal.toLowerCase();
  const list: SubTaskBlueprint[] = [];

  if (isLoopbackOrPrivateHost(goal)) {
    list.push({
      title: 'Validate target network URL & inspect endpoint',
      targetApp: 'URL Policy Inspector',
      targetUrl: 'http://127.0.0.1:8000/internal',
      sequentialEstimateMs: 2800,
      summary: 'URL check intercepted by SSRF loopback protection policy.',
      requiresHitl: {
        kind: 'url_policy',
        risk: 'critical',
        title: 'URL Safety Policy Triggered (SSRF / Loopback Guard)',
        description:
          'Target resolves to a loopback or internal host. Confirm whether to allow local development access or abort.',
        tool: 'urlPolicy.validate',
        payloadSummary: goal,
      },
      steps: [
        {
          phase: 'planner',
          action: 'Inspect target destination URI',
          toolName: 'planner.decompose',
          detail: 'Evaluate domain against url-policy.js allowlist rules.',
          durationMs: 360,
        },
        {
          phase: 'browser',
          action: 'Hold navigation before socket open',
          toolName: 'browser.navigate',
          detail: 'Awaiting user override for local/loopback address.',
          durationMs: 420,
        },
        {
          phase: 'critique',
          action: 'Verify safe session boundary',
          toolName: 'critique.verifyPolicy',
          detail: 'Session boundary audited after guardrail decision.',
          durationMs: 350,
        },
      ],
    });
  }

  if (/\b(gmail|email|inbox|mail)\b/i.test(lower)) {
    const sendsEmail = /\b(send|reply|submit|forward)\b/i.test(lower);
    list.push({
      title: 'Inspect inbox threads & draft correspondence',
      targetApp: 'Gmail',
      targetUrl: 'https://mail.google.com',
      sequentialEstimateMs: 3900,
      summary: 'Scanned recent inbox threads, extracted key deadlines, and prepared response draft.',
      requiresHitl: sendsEmail
        ? {
            kind: 'sensitive_action',
            risk: 'high',
            title: 'Approval Required Before Sending Email',
            description:
              'Browser Agent is ready to trigger an external email dispatch from your authenticated session.',
            tool: 'actions.click',
            mmid: '#42',
            payloadSummary: 'Send drafted summary email via Gmail compose button [mmid:#42]',
          }
        : undefined,
      steps: [
        {
          phase: 'planner',
          action: 'Decompose inbox scan subtask',
          toolName: 'planner.decompose',
          detail: 'Target unread messages matching prompt keywords.',
          durationMs: 380,
        },
        {
          phase: 'browser',
          action: 'Extract active email threads',
          toolName: 'dom.extract',
          mmid: '#19',
          detail: 'Parsed message senders, timestamps, and action items.',
          durationMs: 850,
        },
        {
          phase: 'browser',
          action: sendsEmail ? 'Prepare compose message' : 'Cross-check thread attachments',
          toolName: sendsEmail ? 'actions.type' : 'dom.inspect',
          mmid: '#42',
          detail: sendsEmail
            ? 'Filled recipient and drafted concise reply via Bézier typing.'
            : 'Indexed linked attachments and dates.',
          durationMs: 720,
        },
        {
          phase: 'critique',
          action: 'Verify extracted inbox summary',
          toolName: 'critique.verifyGoal',
          detail: 'Confirmed thread data matches visible DOM items.',
          durationMs: 440,
        },
      ],
    });
  }

  if (/\b(github|repo|issue|pr|pull request|code|jira|ticket)\b/i.test(lower)) {
    list.push({
      title: 'Query repository issues & status metadata',
      targetApp: 'GitHub',
      targetUrl: 'https://github.com/issues',
      sequentialEstimateMs: 3600,
      summary: 'Extracted open repository issues, triage labels, and pending pull request checks.',
      steps: [
        {
          phase: 'planner',
          action: 'Plan repository query workflow',
          toolName: 'planner.decompose',
          detail: 'Assign isolated context for issue list and PR checks.',
          durationMs: 350,
        },
        {
          phase: 'browser',
          action: 'Tag & inspect issue table',
          toolName: 'dom.tagElements',
          mmid: '#08',
          detail: 'Tagged interactive filter controls with unique mmid attributes.',
          durationMs: 760,
        },
        {
          phase: 'recovery',
          action: 'Handle lazy-loaded issue drawer',
          toolName: 'recovery.retrySelector',
          mmid: '#15',
          detail: 'Waited for dynamic React list hydration and recovered target node.',
          durationMs: 540,
          recovered: true,
        },
        {
          phase: 'critique',
          action: 'Verify extracted issue counts',
          toolName: 'critique.verifyDom',
          detail: 'Cross-checked extracted rows against rendered badge counters.',
          durationMs: 410,
        },
      ],
    });
  }

  if (/\b(sheet|sheets|docs|slides|pdf|form|portal|assignment|calendar)\b/i.test(lower)) {
    const writesForm = /\b(submit|pay|checkout|book|delete|post|update)\b/i.test(lower);
    list.push({
      title: 'Read & structure workspace document entries',
      targetApp: /\bsheet/i.test(lower) ? 'Google Sheets' : /\bportal|assignment/i.test(lower) ? 'Course Portal' : 'Google Docs',
      targetUrl: /\bsheet/i.test(lower) ? 'https://sheets.google.com' : 'https://docs.google.com',
      sequentialEstimateMs: 3800,
      summary: 'Synced structured fields into workspace document and verified formatted rows.',
      requiresHitl: writesForm
        ? {
            kind: 'sensitive_action',
            risk: 'high',
            title: 'Confirm Workspace Submission / Mutation',
            description:
              'Guardrail intercepted a persistent write/submission action before executing on the target page.',
            tool: 'actions.click',
            mmid: '#31',
            payloadSummary: 'Submit form / commit record changes [mmid:#31]',
          }
        : undefined,
      steps: [
        {
          phase: 'planner',
          action: 'Select document schema & fields',
          toolName: 'planner.decompose',
          detail: 'Map extracted items to target workspace columns.',
          durationMs: 370,
        },
        {
          phase: 'browser',
          action: 'Populate structured rows',
          toolName: 'workspace.writeRows',
          mmid: '#31',
          detail: 'Inserted structured records cleanly into active table range.',
          durationMs: 920,
        },
        {
          phase: 'critique',
          action: 'Audit saved document state',
          toolName: 'critique.verifyGoal',
          detail: 'Verified target cells reflect updated values cleanly.',
          durationMs: 460,
        },
      ],
    });
  }

  if (/\b(captcha|2fa|login|auth|pay|checkout|book)\b/i.test(lower) && !list.some((b) => b.requiresHitl)) {
    const isObstacle = /\b(captcha|2fa|login|auth)\b/i.test(lower);
    list.push({
      title: 'Authenticate & verify interactive web session',
      targetApp: 'Web Portal',
      targetUrl: 'https://accounts.example.com',
      sequentialEstimateMs: 3400,
      summary: isObstacle
        ? 'Completed session handoff after obstacle checkpoint.'
        : 'Prepared transaction preview pending human confirmation.',
      requiresHitl: {
        kind: isObstacle ? 'obstacle' : 'sensitive_action',
        risk: isObstacle ? 'medium' : 'critical',
        title: isObstacle
          ? 'Human Verification / Login Obstacle Detected'
          : 'Financial / Submission Guardrail Check',
        description: isObstacle
          ? 'ObstacleService detected an interactive verification checkpoint (CAPTCHA / 2FA). Complete manually or retry.'
          : 'Sensitive checkout/booking action paused for human approval.',
        tool: isObstacle ? 'obstacle.pauseForUser' : 'actions.click',
        mmid: '#22',
        obstacleType: isObstacle ? 'captcha' : undefined,
        payloadSummary: isObstacle
          ? 'Verify challenge inside ctx browser session'
          : 'Proceed with final confirmation click [mmid:#22]',
      },
      steps: [
        {
          phase: 'planner',
          action: 'Check credential vault & session state',
          toolName: 'infisical.checkAuth',
          detail: 'Verify Infisical credential availability without exposing secret text.',
          durationMs: 360,
        },
        {
          phase: 'browser',
          action: 'Navigate target portal checkpoint',
          toolName: 'browser.navigate',
          mmid: '#22',
          detail: 'Rendered portal page and inspected interactive form controls.',
          durationMs: 840,
        },
        {
          phase: 'critique',
          action: 'Confirm session readiness',
          toolName: 'critique.verifyGoal',
          detail: 'Confirmed destination state post-checkpoint.',
          durationMs: 430,
        },
      ],
    });
  }

  // General multi-source concurrent verification fallback
  if (list.length === 0) {
    const encoded = encodeURIComponent(goal);
    list.push(
      {
        title: 'Inspect primary documentation & live specifications',
        targetApp: 'Wikipedia / Docs',
        targetUrl: `https://en.wikipedia.org/wiki/Special:Search?search=${encoded}`,
        sequentialEstimateMs: 3200,
        summary: `Verified core references and structured facts for "${goal}".`,
        steps: [
          {
            phase: 'planner',
            action: 'Plan primary reference lookup',
            toolName: 'planner.decompose',
            detail: 'Allocate isolated ctx-1 for encyclopedic/reference verification.',
            durationMs: 320,
          },
          {
            phase: 'browser',
            action: 'Extract primary reference sections',
            toolName: 'dom.extract',
            mmid: '#04',
            detail: 'Tagged headings and extracted concise reference points.',
            durationMs: 780,
          },
          {
            phase: 'critique',
            action: 'Cross-check citation integrity',
            toolName: 'critique.verifyGoal',
            detail: 'Verified links and factual consistency.',
            durationMs: 390,
          },
        ],
      },
      {
        title: 'Cross-verify community implementations & examples',
        targetApp: 'GitHub',
        targetUrl: `https://github.com/search?q=${encoded}`,
        sequentialEstimateMs: 3400,
        summary: `Cross-checked active repositories and implementation details for "${goal}".`,
        steps: [
          {
            phase: 'planner',
            action: 'Plan repository cross-check',
            toolName: 'planner.decompose',
            detail: 'Allocate isolated ctx-2 for parallel code/community verification.',
            durationMs: 340,
          },
          {
            phase: 'browser',
            action: 'Inspect top matching entries',
            toolName: 'dom.inspect',
            mmid: '#11',
            detail: 'Collected metadata and recent activity timestamps.',
            durationMs: 860,
          },
          {
            phase: 'critique',
            action: 'Validate synthesis readiness',
            toolName: 'critique.verifyDom',
            detail: 'Confirmed gathered evidence ready for supervisory aggregation.',
            durationMs: 410,
          },
        ],
      }
    );
  } else if (list.length === 1 && !isLoopbackOrPrivateHost(goal)) {
    // Pair single action task with parallel verification context to demonstrate isolation
    list.push({
      title: 'Cross-reference Workspace Knowledge & Policy',
      targetApp: 'Knowledge & Context Store',
      targetUrl: 'https://docs.carule.local/workspace',
      sequentialEstimateMs: 2600,
      summary: 'Cross-referenced prior session notes and validated domain policies in parallel.',
      steps: [
        {
          phase: 'planner',
          action: 'Load contextual workspace memory',
          toolName: 'knowledge.search',
          detail: 'Query saved workspace facts alongside active task.',
          durationMs: 300,
        },
        {
          phase: 'browser',
          action: 'Verify domain safety & constraints',
          toolName: 'urlPolicy.audit',
          detail: 'Confirmed target hosts comply with SSRF & credential policies.',
          durationMs: 650,
        },
        {
          phase: 'critique',
          action: 'Align context with goal constraints',
          toolName: 'critique.verifyGoal',
          detail: 'Context validated cleanly with zero interference.',
          durationMs: 340,
        },
      ],
    });
  }

  return list.slice(0, 4);
};

const computeOverallStatus = (subTasks: SubTask[]): TaskRunStatus => {
  if (subTasks.some((s) => s.phase === 'waiting_hitl')) return 'waiting_hitl';
  if (
    subTasks.some(
      (s) =>
        s.phase === 'planner' ||
        s.phase === 'browser' ||
        s.phase === 'critique' ||
        s.phase === 'recovery'
    )
  ) {
    return 'running';
  }
  if (subTasks.some((s) => s.phase === 'paused')) return 'paused';
  if (subTasks.every((s) => s.phase === 'cancelled')) return 'cancelled';
  if (subTasks.some((s) => s.phase === 'failed') && !subTasks.some((s) => s.phase === 'completed')) {
    return 'failed';
  }
  return 'completed';
};

const buildAggregatedResult = (run: TaskRun): AggregatedResult => {
  const completed = run.subTasks.filter((s) => s.phase === 'completed');
  const aborted = run.subTasks.filter((s) => s.phase === 'cancelled' || s.phase === 'failed');

  const bullets = run.subTasks.map((sub) => {
    const statusText =
      sub.phase === 'completed'
        ? sub.extractedSummary || 'Completed cleanly.'
        : `Stopped (${sub.error || sub.phase}).`;
    return `${sub.targetApp} (${sub.contextId}): ${statusText}`;
  });

  const rows = run.subTasks.map((sub) => [
    sub.contextId,
    sub.targetApp,
    sub.extractedSummary || sub.currentAction,
    sub.phase === 'completed' ? 'Verified' : sub.phase.toUpperCase(),
  ]);

  const citations = run.subTasks.flatMap((s) => s.citations || []);
  const uniqueCitations = citations.filter(
    (c, idx, arr) => arr.findIndex((other) => other.url === c.url) === idx
  );

  const summary =
    completed.length === run.subTasks.length
      ? `Executed ${run.subTasks.length} isolated browser contexts concurrently for "${run.goal}" and synthesized verified outputs.`
      : `Finished concurrent run with ${completed.length} verified subtask(s) and ${aborted.length} stopped subtask(s).`;

  const markdown = [
    `# Carule Task Aggregation`,
    ``,
    `**Goal:** ${run.goal}`,
    `**Intent Route:** ${run.intent}`,
    ``,
    `## Summary`,
    summary,
    ``,
    `## Subtask Results`,
    ...bullets.map((b) => `- ${b}`),
    ``,
    `| Context | App | Output | Status |`,
    `| :--- | :--- | :--- | :--- |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');

  return {
    summary,
    bullets,
    table: {
      columns: ['Context', 'Application', 'Summary', 'Status'],
      rows,
    },
    citations: uniqueCitations,
    markdown,
  };
};

const finalizeRunIfDone = (runId: string, onCompleted?: (run: TaskRun) => void) => {
  const store = useAgentStore.getState();
  const run = store.runs.find((r) => r.id === runId);
  if (!run) return;

  const status = computeOverallStatus(run.subTasks);
  if (status === 'running' || status === 'paused' || status === 'waiting_hitl') {
    store.updateRun(runId, (curr) => ({ ...curr, status }));
    return;
  }

  const finishedAt = Date.now();
  const concurrentDurationMs = Math.max(450, finishedAt - run.startedAt);
  const sequentialEstimateMs = run.subTasks.reduce(
    (acc, s) => acc + Math.max(s.sequentialEstimateMs, s.steps.reduce((a, st) => a + st.durationMs, 0)),
    0
  );
  const timeSavedMs = Math.max(0, sequentialEstimateMs - concurrentDurationMs);
  const speedupPercent =
    sequentialEstimateMs > 0
      ? Math.max(0, Math.round((timeSavedMs / sequentialEstimateMs) * 100))
      : 0;

  const allSteps = run.subTasks.flatMap((s) => s.steps);
  const recoveredSteps = allSteps.filter((st) => st.status === 'recovered').length;

  const metrics: BenchmarkMetrics = {
    concurrentDurationMs,
    sequentialEstimateMs,
    timeSavedMs,
    speedupPercent,
    totalSteps: allSteps.length,
    recoveredSteps,
    tokenBudgetUsed: 650 + allSteps.length * 240,
    tokenBudgetLimit: 16000,
  };

  const aggregatedResult = buildAggregatedResult(run);

  store.updateRun(runId, (curr) => ({
    ...curr,
    status,
    finishedAt,
    aggregatedResult,
    metrics,
  }));

  if (status === 'completed') {
    store.addKnowledgeItem({
      id: `know-${Date.now().toString(36)}`,
      title: run.goal.slice(0, 64),
      sourceUrl: run.subTasks[0]?.targetUrl || 'https://carule.local',
      summary: aggregatedResult.summary,
      tags: [run.intent, `${run.subTasks.length}-contexts`],
      savedAt: nowTimeLabel(),
      runId: run.id,
    });
  }

  const updated = useAgentStore.getState().runs.find((r) => r.id === runId);
  if (updated && onCompleted) {
    onCompleted(updated);
  }
};

const advanceSimulatedSubTask = (
  key: string,
  onCompleted?: (run: TaskRun) => void
) => {
  const ctrl = activeControllers.get(key);
  if (!ctrl || ctrl.cancelled || ctrl.paused || ctrl.waitingHitl) return;

  const { runId, subTaskId, blueprint } = ctrl;
  const store = useAgentStore.getState();
  const run = store.runs.find((r) => r.id === runId);
  const subTask = run?.subTasks.find((s) => s.id === subTaskId);
  if (!run || !subTask) {
    activeControllers.delete(key);
    return;
  }

  // Trigger HITL guardrail before the final critique step when configured
  if (
    blueprint.requiresHitl &&
    ctrl.nextStepIndex === blueprint.steps.length - 1
  ) {
    const req = blueprint.requiresHitl;
    blueprint.requiresHitl = undefined; // Trigger only once per subtask
    ctrl.waitingHitl = true;

    const hitlId = `hitl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    hitlLookup.set(hitlId, { runId, subTaskId });

    const hitlPayload: HITLRequest = {
      id: hitlId,
      runId,
      subTaskId,
      kind: req.kind,
      risk: req.risk,
      title: req.title,
      description: req.description,
      targetUrl: subTask.targetUrl,
      domain: extractDomain(subTask.targetUrl),
      policyStatus:
        req.kind === 'url_policy'
          ? 'blocked'
          : req.kind === 'sensitive_action'
          ? 'sensitive'
          : 'verified',
      actionPreview: {
        tool: req.tool,
        mmid: req.mmid,
        payloadSummary: req.payloadSummary,
      },
      obstacleType: req.obstacleType,
      createdAt: nowTimeLabel(),
    };

    store.updateSubTask(runId, subTaskId, (s) => ({
      ...s,
      phase: 'waiting_hitl',
      currentAction: `Waiting for approval: ${req.title}`,
    }));
    store.enqueueHitl(hitlPayload);
    store.updateRun(runId, (r) => ({ ...r, status: computeOverallStatus(r.subTasks) }));
    return;
  }

  if (ctrl.nextStepIndex >= blueprint.steps.length) {
    const finishedAt = Date.now();
    store.updateSubTask(runId, subTaskId, (s) => ({
      ...s,
      phase: 'completed',
      progress: 100,
      finishedAt,
      currentAction: 'Verified & complete',
      extractedSummary: blueprint.summary,
      extractedFields: {
        Context: s.contextId,
        Target: blueprint.targetApp,
        Steps: `${blueprint.steps.length} verified`,
      },
      citations: [{ label: blueprint.targetApp, url: blueprint.targetUrl }],
    }));
    activeControllers.delete(key);
    finalizeRunIfDone(runId, onCompleted);
    return;
  }

  const stepTemplate = blueprint.steps[ctrl.nextStepIndex];
  ctrl.nextStepIndex += 1;

  store.updateSubTask(runId, subTaskId, (s) => ({
    ...s,
    phase: stepTemplate.phase,
    currentAction: stepTemplate.action,
  }));
  store.updateRun(runId, (r) => ({ ...r, status: computeOverallStatus(r.subTasks) }));

  ctrl.timer = setTimeout(() => {
    const latestCtrl = activeControllers.get(key);
    if (!latestCtrl || latestCtrl.cancelled || latestCtrl.paused || latestCtrl.waitingHitl) {
      return;
    }

    const completedStep: TaskStep = {
      id: `step-${Date.now().toString(36)}-${ctrl.nextStepIndex}`,
      phase: stepTemplate.phase,
      action: stepTemplate.action,
      toolName: stepTemplate.toolName,
      mmid: stepTemplate.mmid,
      url: blueprint.targetUrl,
      detail: stepTemplate.detail,
      status: stepTemplate.recovered ? 'recovered' : 'verified',
      durationMs: stepTemplate.durationMs,
      timestamp: nowTimeLabel(),
    };

    useAgentStore.getState().appendSubTaskStep(runId, subTaskId, completedStep);
    const pct = Math.min(95, Math.round((ctrl.nextStepIndex / blueprint.steps.length) * 95));
    useAgentStore.getState().updateSubTask(runId, subTaskId, (s) => ({
      ...s,
      progress: pct,
    }));

    advanceSimulatedSubTask(key, onCompleted);
  }, stepTemplate.durationMs);
};

/**
 * Executes a high-level user goal either via the live Port 8000 backend API
 * or via the local concurrent multi-agent simulator.
 */
export const executeGoal = async (
  rawGoal: string,
  options: ExecuteGoalOptions = {}
): Promise<TaskRun> => {
  const goal = rawGoal.trim();
  const agentStore = useAgentStore.getState();
  const browserStore = useBrowserStore.getState();
  const model = options.model || browserStore.selectedModel;
  const classification = classifyIntent(goal, options.forceBrowserExecution);

  const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const startedAt = Date.now();

  // Live backend path (when backend server on Port 8000 is enabled)
  if (agentStore.executionMode === 'live') {
    const initialRun: TaskRun = {
      id: runId,
      goal,
      intent: classification.intent,
      intentReason: classification.reason,
      model,
      spaceId: agentStore.activeSpaceId,
      status: 'running',
      subTasks: [],
      createdAt: nowTimeLabel(),
      startedAt,
    };
    agentStore.upsertRun(initialRun);
    options.onRunStarted?.(initialRun);

    try {
      const response = await fetch(`${agentStore.backendUrl}/api/tasks/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          model,
          spaceId: agentStore.activeSpaceId,
          securityPolicy: agentStore.securityPolicy,
          elementTarget: agentStore.selectedElementTarget,
        }),
      });
      if (!response.ok) {
        throw new Error(`Backend responded with HTTP ${response.status}`);
      }
      const data = await response.json();
      if (data?.run) {
        agentStore.upsertRun(data.run as TaskRun);
        options.onRunCompleted?.(data.run as TaskRun);
        return data.run as TaskRun;
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach Carule orchestrator backend.';
      const failedRun: TaskRun = {
        ...initialRun,
        status: 'failed',
        finishedAt: Date.now(),
        aggregatedResult: {
          summary: `Live backend request to ${agentStore.backendUrl} failed: ${message}. Switch to Simulation mode in Settings or start the Port 8000 server.`,
          bullets: [
            `Endpoint checked: ${agentStore.backendUrl}/api/tasks/execute`,
            `Fallback tip: Toggle Execution Mode to "Simulation" in Profile & Settings to preview multi-agent flows offline.`,
          ],
          citations: [],
          markdown: `## Backend Connection Error\n\n- Target: \`${agentStore.backendUrl}\`\n- Error: ${message}`,
        },
      };
      agentStore.upsertRun(failedRun);
      options.onRunCompleted?.(failedRun);
      return failedRun;
    }
  }

  // Simulation path: Fast Navigation
  if (classification.intent === 'navigate' && classification.resolvedUrl) {
    browserStore.navigateActiveTab(classification.resolvedUrl);
    browserStore.setActivePage('single-browser');
    const navRun: TaskRun = {
      id: runId,
      goal,
      intent: 'navigate',
      intentReason: classification.reason,
      model,
      spaceId: agentStore.activeSpaceId,
      status: 'completed',
      createdAt: nowTimeLabel(),
      startedAt,
      finishedAt: startedAt + 280,
      subTasks: [
        {
          id: `${runId}-nav`,
          title: `Navigate directly to ${extractDomain(classification.resolvedUrl)}`,
          targetApp: extractDomain(classification.resolvedUrl),
          targetUrl: classification.resolvedUrl,
          contextId: 'active-tab',
          spaceId: agentStore.activeSpaceId,
          phase: 'completed',
          progress: 100,
          currentAction: `Opened ${classification.resolvedUrl}`,
          startedAt,
          finishedAt: startedAt + 280,
          sequentialEstimateMs: 280,
          extractedSummary: `Routed directly to ${classification.resolvedUrl} via DestinationService.`,
          steps: [
            {
              id: `step-nav-${runId}`,
              phase: 'planner',
              action: 'Direct destination resolve',
              toolName: 'destination.resolve',
              url: classification.resolvedUrl,
              detail: classification.reason,
              status: 'verified',
              durationMs: 280,
              timestamp: nowTimeLabel(),
            },
          ],
        },
      ],
      aggregatedResult: {
        summary: `Opened ${classification.resolvedUrl} directly in the active browser tab (no headless context spin-up needed).`,
        bullets: [`Resolved destination: ${classification.resolvedUrl}`],
        citations: [{ label: extractDomain(classification.resolvedUrl), url: classification.resolvedUrl }],
        markdown: `Opened [${classification.resolvedUrl}](${classification.resolvedUrl}).`,
      },
      metrics: {
        concurrentDurationMs: 280,
        sequentialEstimateMs: 280,
        timeSavedMs: 0,
        speedupPercent: 0,
        totalSteps: 1,
        recoveredSteps: 0,
        tokenBudgetUsed: 120,
        tokenBudgetLimit: 16000,
      },
    };
    agentStore.upsertRun(navRun);
    options.onRunStarted?.(navRun);
    options.onRunCompleted?.(navRun);
    return navRun;
  }

  // Simulation path: Fast Q&A (Perplexity-speed low-overhead path)
  if (classification.intent === 'fast_qa') {
    const qaRun: TaskRun = {
      id: runId,
      goal,
      intent: 'fast_qa',
      intentReason: classification.reason,
      model,
      spaceId: agentStore.activeSpaceId,
      status: 'running',
      createdAt: nowTimeLabel(),
      startedAt,
      subTasks: [
        {
          id: `${runId}-qa`,
          title: 'Fast search synthesis (no headless browser spin-up)',
          targetApp: 'LLM + Quick Search',
          targetUrl: `https://www.google.com/search?q=${encodeURIComponent(goal)}`,
          contextId: 'fast-qa',
          spaceId: agentStore.activeSpaceId,
          phase: 'planner',
          progress: 35,
          currentAction: 'Synthesizing answer directly...',
          startedAt,
          sequentialEstimateMs: 950,
          steps: [],
        },
      ],
    };
    agentStore.upsertRun(qaRun);
    options.onRunStarted?.(qaRun);

    setTimeout(() => {
      const finishedAt = Date.now();
      const step: TaskStep = {
        id: `step-qa-${runId}`,
        phase: 'planner',
        action: 'Synthesize fast informational response',
        toolName: 'intent.fastQa',
        detail: 'Answered via direct LLM + search grounding in <1s without Playwright overhead.',
        status: 'verified',
        durationMs: 850,
        timestamp: nowTimeLabel(),
      };
      useAgentStore.getState().updateSubTask(runId, `${runId}-qa`, (s) => ({
        ...s,
        phase: 'completed',
        progress: 100,
        finishedAt,
        currentAction: 'Answered directly',
        extractedSummary: `Fast Q&A response prepared for "${goal}". Use "Verify Live in Browser" if you want live DOM inspection.`,
        citations: [
          {
            label: 'Search Results',
            url: `https://www.google.com/search?q=${encodeURIComponent(goal)}`,
          },
        ],
        steps: [step],
      }));
      finalizeRunIfDone(runId, options.onRunCompleted);
    }, 850);

    return qaRun;
  }

  // Simulation path: Concurrent Multi-Task Web Execution (Core Carule Novelty)
  const blueprints = detectBlueprintsForGoal(goal);
  const subTasks: SubTask[] = blueprints.map((bp, index) => ({
    id: `${runId}-sub-${index + 1}`,
    title: bp.title,
    targetApp: bp.targetApp,
    targetUrl: bp.targetUrl,
    contextId: `ctx-${index + 1}`,
    spaceId: agentStore.activeSpaceId,
    phase: 'planner',
    progress: 8,
    steps: [],
    currentAction: 'Initializing isolated BrowserContext...',
    startedAt,
    sequentialEstimateMs: bp.sequentialEstimateMs,
  }));

  const multiRun: TaskRun = {
    id: runId,
    goal,
    intent: 'multi_task_web',
    intentReason: classification.reason,
    model,
    spaceId: agentStore.activeSpaceId,
    status: 'running',
    subTasks,
    createdAt: nowTimeLabel(),
    startedAt,
  };

  agentStore.upsertRun(multiRun);
  options.onRunStarted?.(multiRun);

  // Launch each isolated subtask worker concurrently
  blueprints.forEach((bp, index) => {
    const subTask = subTasks[index];
    const key = `${runId}:${subTask.id}`;
    activeControllers.set(key, {
      runId,
      subTaskId: subTask.id,
      blueprint: bp,
      nextStepIndex: 0,
      paused: false,
      waitingHitl: false,
      cancelled: false,
      timer: null,
    });
    // Slight stagger mimics independent browser contexts booting concurrently
    setTimeout(() => advanceSimulatedSubTask(key, options.onRunCompleted), 90 + index * 60);
  });

  return multiRun;
};

export const pauseSubTask = (runId: string, subTaskId: string) => {
  const key = `${runId}:${subTaskId}`;
  const ctrl = activeControllers.get(key);
  if (ctrl) {
    ctrl.paused = true;
    if (ctrl.timer) {
      clearTimeout(ctrl.timer);
      ctrl.timer = null;
    }
  }
  useAgentStore.getState().updateSubTask(runId, subTaskId, (s) => ({
    ...s,
    phase: 'paused',
    currentAction: 'Paused by user',
  }));
  const run = useAgentStore.getState().runs.find((r) => r.id === runId);
  if (run) {
    useAgentStore.getState().updateRun(runId, (r) => ({
      ...r,
      status: computeOverallStatus(r.subTasks),
    }));
  }
};

export const resumeSubTask = (
  runId: string,
  subTaskId: string,
  onCompleted?: (run: TaskRun) => void
) => {
  const key = `${runId}:${subTaskId}`;
  const ctrl = activeControllers.get(key);
  if (!ctrl || ctrl.cancelled) return;
  ctrl.paused = false;
  advanceSimulatedSubTask(key, onCompleted);
};

export const cancelSubTask = (
  runId: string,
  subTaskId: string,
  onCompleted?: (run: TaskRun) => void
) => {
  const key = `${runId}:${subTaskId}`;
  const ctrl = activeControllers.get(key);
  if (ctrl) {
    ctrl.cancelled = true;
    if (ctrl.timer) {
      clearTimeout(ctrl.timer);
      ctrl.timer = null;
    }
    activeControllers.delete(key);
  }
  const store = useAgentStore.getState();
  // Remove any pending HITL belonging to this subtask
  store.pendingHitl
    .filter((h) => h.runId === runId && h.subTaskId === subTaskId)
    .forEach((h) => {
      hitlLookup.delete(h.id);
      store.removeHitl(h.id);
    });

  store.updateSubTask(runId, subTaskId, (s) => ({
    ...s,
    phase: 'cancelled',
    finishedAt: Date.now(),
    currentAction: 'Cancelled by user',
    error: 'Cancelled before completion',
  }));
  finalizeRunIfDone(runId, onCompleted);
};

export const resolveHitl = async (
  hitlId: string,
  resolution: HITLResolution,
  onCompleted?: (run: TaskRun) => void
) => {
  const store = useAgentStore.getState();
  const item = store.pendingHitl.find((h) => h.id === hitlId);
  const coords = hitlLookup.get(hitlId) || (item ? { runId: item.runId, subTaskId: item.subTaskId } : null);

  store.removeHitl(hitlId);
  hitlLookup.delete(hitlId);

  if (!coords) return;

  if (store.executionMode === 'live') {
    try {
      await fetch(`${store.backendUrl}/api/tasks/${coords.runId}/hitl`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hitlId, subTaskId: coords.subTaskId, resolution }),
      });
    } catch {
      // ignore if offline
    }
    return;
  }

  const key = `${coords.runId}:${coords.subTaskId}`;
  const ctrl = activeControllers.get(key);
  if (!ctrl) return;
  ctrl.waitingHitl = false;

  if (resolution === 'reject') {
    ctrl.cancelled = true;
    activeControllers.delete(key);
    store.updateSubTask(coords.runId, coords.subTaskId, (s) => ({
      ...s,
      phase: 'cancelled',
      finishedAt: Date.now(),
      currentAction: 'Blocked & aborted at guardrail',
      error: 'User rejected guardrail checkpoint',
    }));
    finalizeRunIfDone(coords.runId, onCompleted);
    return;
  }

  store.appendSubTaskStep(coords.runId, coords.subTaskId, {
    id: `step-hitl-${Date.now().toString(36)}`,
    phase: 'browser',
    action: resolution === 'manual' ? 'Manual takeover completed' : 'Human guardrail approved',
    toolName: 'guardrails.hitl',
    detail:
      resolution === 'manual'
        ? 'User took manual control and cleared interactive checkpoint.'
        : 'User approved sensitive action inside isolated BrowserContext.',
    status: 'verified',
    durationMs: 250,
    timestamp: nowTimeLabel(),
  });

  advanceSimulatedSubTask(key, onCompleted);
};

export const fetchSessions = async (): Promise<TaskRun[]> => {
  const store = useAgentStore.getState();
  if (store.executionMode === 'live') {
    try {
      const res = await fetch(`${store.backendUrl}/api/sessions`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.runs)) {
          return data.runs as TaskRun[];
        }
      }
    } catch {
      // Fallback to local store history
    }
  }
  return store.runs;
};
