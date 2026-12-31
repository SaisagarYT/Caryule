import { normalizeMarkdownLayout } from '../components/common/MarkdownView';
import { useAgentStore } from '../store/useAgentStore';
import { useBrowserStore } from '../store/useBrowserStore';
import type { AgentModel } from '../types';
import type {
  AggregatedResult,
  BenchmarkMetrics,
  HITLRequest,
  HITLResolution,
  IntentRoute,
  OrchestrationSiteSpec,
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
  reasoningMode?: 'ask' | 'think' | 'act';
  attachedContext?: string;
  appendToRunId?: string;
  skillId?: string;
  onRunStarted?: (run: TaskRun) => void;
  onRunCompleted?: (run: TaskRun) => void;
}

interface SubTaskBlueprint {
  title: string;
  targetApp: string;
  targetUrl: string;
  stage?: number;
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
  stage?: number;
  waitingDependency?: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

const activeControllers = new Map<string, SimulatedSubTaskController>();
const hitlLookup = new Map<string, { runId: string; subTaskId: string }>();

const BARE_DESTINATIONS: Record<string, string> = {
  google: 'https://www.google.com',
  amazon: 'https://www.amazon.com',
  github: 'https://github.com',
  gmail: 'https://mail.google.com',
  youtube: 'https://www.youtube.com',
  wikipedia: 'https://www.wikipedia.org',
  reddit: 'https://www.reddit.com',
  linkedin: 'https://www.linkedin.com',
  netflix: 'https://www.netflix.com',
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

  if (
    /^(?:hi+|hello+|hey+|yo|hola|namaste|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|ok|okay|ping)[!.\s?]*$/i.test(
      lower
    )
  ) {
    return {
      intent: 'fast_qa',
      reason: 'Conversational greeting handled directly without spawning browser workers.',
    };
  }

  if (forceBrowserExecution) {
    return {
      intent: 'multi_task_web',
      reason: 'Live browser execution requested to verify DOM state directly.',
    };
  }

  // 1. Direct URL or bare site navigation (known sites or explicit domains)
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

const detectBlueprintsForGoal = (
  goal: string,
  allowSingleWorker = false
): SubTaskBlueprint[] => {
  const lower = goal.toLowerCase();
  const list: SubTaskBlueprint[] = [];

  // Multi-bracket shopping fan-out (e.g., "find 10 phones for each budget range from 20k to 50k")
  const simRangeMatch = goal.match(/from\s+(\d+)(k?)\s*(?:to|-|–)\s*(\d+)(k?)/i);
  if (simRangeMatch && /\b(each|every|budget|range|ranges|bracket|tier)\b/i.test(lower)) {
    const startRaw = Number(simRangeMatch[1]);
    const endRaw = Number(simRangeMatch[3]);
    const isK = Boolean(simRangeMatch[2] || simRangeMatch[4]);
    const isInr = isK || /₹|\binr\b|\brupee/i.test(lower);
    const amazonHost = lower.includes('flipkart')
      ? 'https://www.flipkart.com'
      : isInr
        ? 'https://www.amazon.in'
        : 'https://www.amazon.com';
    const appLabel = lower.includes('flipkart') ? 'Flipkart' : isInr ? 'Amazon.in' : 'Amazon';
    const step = endRaw - startRaw >= 20 && isK ? 10 : Math.max(1, Math.ceil((endRaw - startRaw) / 3));

    for (let low = startRaw; low < endRaw && list.length < 3; low += step) {
      const high = Math.min(endRaw, low + step);
      const label = `${low}${isK ? 'k' : ''} to ${high}${isK ? 'k' : ''}`;
      list.push({
        title: `Find top phones (${label})`,
        targetApp: appLabel,
        targetUrl: amazonHost,
        stage: 1,
        sequentialEstimateMs: 3600,
        summary: `Extracted top smartphone listings & specs in budget ${label} from ${appLabel}.`,
        steps: [
          { phase: 'planner', action: `Target budget ${label}`, toolName: 'planner.decompose', detail: `Assign isolated context for ${label}.`, durationMs: 320 },
          { phase: 'browser', action: `Search & scroll ${appLabel}`, toolName: 'actions.type', mmid: '#08', detail: `Extracted matching devices in ${label}.`, durationMs: 920 },
          { phase: 'critique', action: 'Verify specs & price bounds', toolName: 'critique.verifyDom', detail: `Validated devices within ${label}.`, durationMs: 360 },
        ],
      });
    }
  } else if (/\b(amazon|flipkart)\b/i.test(lower)) {
    const isFlipkart = /\bflipkart\b/i.test(lower);
    const isInr = /\b\d+\s*k\b|₹|\binr\b/i.test(lower);
    const siteUrl = isFlipkart ? 'https://www.flipkart.com' : isInr ? 'https://www.amazon.in' : 'https://www.amazon.com';
    const siteName = isFlipkart ? 'Flipkart' : isInr ? 'Amazon.in' : 'Amazon';
    list.push({
      title: `Search & extract listings on ${siteName}`,
      targetApp: siteName,
      targetUrl: siteUrl,
      stage: 1,
      sequentialEstimateMs: 3500,
      summary: `Extracted product listings and specs from ${siteName}.`,
      steps: [
        { phase: 'planner', action: `Plan ${siteName} lookup`, toolName: 'planner.decompose', detail: 'Target search input & product cards.', durationMs: 320 },
        { phase: 'browser', action: `Type query & extract items`, toolName: 'actions.type', mmid: '#08', detail: 'Collected prices, ratings, and specs.', durationMs: 880 },
        { phase: 'critique', action: 'Verify product extraction', toolName: 'critique.verifyDom', detail: 'Confirmed structured list ready.', durationMs: 350 },
      ],
    });
  }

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
      targetUrl: 'https://github.com/explore',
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
    const writesForm = /\b(submit|pay|checkout|book|delete|post|update|draft|write|sync|create|prepare)\b/i.test(lower);
    const hasPriorSources = list.length > 0 || /\b(then|after|from|using|and update|into)\b/i.test(lower);
    list.push({
      title: 'Read & structure workspace document entries',
      targetApp: /\bsheet/i.test(lower) ? 'Google Sheets' : /\bportal|assignment/i.test(lower) ? 'Course Portal' : 'Google Docs',
      targetUrl: /\bsheet/i.test(lower) ? 'https://sheets.google.com' : 'https://docs.google.com',
      stage: hasPriorSources ? 2 : 1,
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
          action: 'Check Local Browser Vault permission',
          toolName: 'vault.checkPermission',
          detail: 'Verify Local Vault credential permission for domain without exposing secrets to LLM.',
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

  if (/\b(wikipedia|arxiv|research|compare|paper|articles?)\b/i.test(lower) && list.length < 3) {
    const cleanQuery =
      goal
        .replace(/\b(research|compare|search|find|check|audit|then|draft|write|summary|comparison|in|on|across|and|for|to|the|a|an|wikipedia|github|linear|notion|google docs|docs|gmail|mail)\b/gi, ' ')
        .replace(/[,.;:]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || goal;
    const encoded = encodeURIComponent(cleanQuery);
    list.push({
      title: 'Extract encyclopedic & academic references',
      targetApp: 'Wikipedia',
      targetUrl: `https://en.wikipedia.org/w/index.php?search=${encoded}`,
      stage: 1,
      sequentialEstimateMs: 3100,
      summary: `Extracted primary encyclopedic definitions and references for "${goal}".`,
      steps: [
        {
          phase: 'planner',
          action: 'Plan encyclopedic source lookup',
          toolName: 'planner.decompose',
          detail: 'Assign isolated Stage 1 context for reference verification.',
          durationMs: 320,
        },
        {
          phase: 'browser',
          action: 'Query & extract reference sections',
          toolName: 'dom.extract',
          mmid: '#06',
          detail: 'Extracted key facts and source citations.',
          durationMs: 740,
        },
        {
          phase: 'critique',
          action: 'Verify source citations',
          toolName: 'critique.verifyGoal',
          detail: 'Confirmed extracted snippets match source headings.',
          durationMs: 360,
        },
      ],
    });
  }

  if (/\blinear\b/i.test(lower) && list.length < 4) {
    list.push({
      title: 'Check Linear cycle & issues',
      targetApp: 'Linear',
      targetUrl: 'https://linear.app',
      stage: 1,
      sequentialEstimateMs: 3300,
      summary: 'Extracted active cycle tickets and blockers from Linear.',
      steps: [
        {
          phase: 'planner',
          action: 'Plan Linear context workflow',
          toolName: 'planner.decompose',
          detail: 'Bind task to isolated workspace context.',
          durationMs: 340,
        },
        {
          phase: 'browser',
          action: 'Read active sprint issues',
          toolName: 'dom.extract',
          mmid: '#18',
          detail: 'Executed action cleanly in isolated session.',
          durationMs: 820,
        },
        {
          phase: 'critique',
          action: 'Verify workspace consistency',
          toolName: 'critique.verifyDom',
          detail: 'Confirmed final state matches goal criteria.',
          durationMs: 380,
        },
      ],
    });
  }

  if (/\bnotion\b/i.test(lower) && list.length < 4) {
    const hasStageOne = list.some((item) => (item.stage ?? 1) === 1);
    const hasSeqCue = /\b(then|after|write|draft|summarize|update|into)\b/i.test(lower);
    list.push({
      title: 'Update Notion workspace page',
      targetApp: 'Notion',
      targetUrl: 'https://www.notion.so',
      stage: hasStageOne && hasSeqCue ? 2 : 1,
      sequentialEstimateMs: 3300,
      summary: 'Structured extracted findings into Notion workspace page.',
      steps: [
        {
          phase: 'planner',
          action: 'Plan Notion context workflow',
          toolName: 'planner.decompose',
          detail: 'Bind task to isolated workspace context.',
          durationMs: 340,
        },
        {
          phase: 'browser',
          action: 'Write structured blocks',
          toolName: 'workspace.writeBlocks',
          mmid: '#24',
          detail: 'Synthesized Stage 1 outputs cleanly into Notion page.',
          durationMs: 820,
        },
        {
          phase: 'critique',
          action: 'Verify workspace consistency',
          toolName: 'critique.verifyDom',
          detail: 'Confirmed final state matches goal criteria.',
          durationMs: 380,
        },
      ],
    });
  }

  // General concurrent verification fallback
  if (list.length === 0) {
    const cleanQuery =
      goal
        .replace(/\b(research|compare|search|find|check|audit|then|draft|write|summary|comparison|in|on|across|and|for|to|the|a|an|wikipedia|github|linear|notion|google docs|docs|gmail|mail)\b/gi, ' ')
        .replace(/[,.;:]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || goal;
    const encoded = encodeURIComponent(cleanQuery);
    list.push({
      title: 'Inspect primary documentation & live specifications',
      targetApp: 'Wikipedia / Docs',
      targetUrl: `https://en.wikipedia.org/w/index.php?search=${encoded}`,
      stage: 1,
      sequentialEstimateMs: 3200,
      summary: `Verified core references and structured facts for "${goal}".`,
      steps: [
        {
          phase: 'planner',
          action: 'Plan primary reference lookup',
          toolName: 'planner.decompose',
          detail: 'Allocate isolated context for encyclopedic/reference verification.',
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
    });
    if (!allowSingleWorker) {
      list.push({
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
            detail: 'Allocate isolated context for parallel code/community verification.',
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
      });
    }
  } else if (!allowSingleWorker && list.length === 1 && !isLoopbackOrPrivateHost(goal)) {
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

  const sanitizeTableCell = (raw: string, maxLen = 180): string => {
    const flat = (raw || '')
      .replace(/\r?\n+/g, ' ')
      .replace(/#{1,6}\s*/g, '')
      .replace(/\|/g, '/')
      .replace(/\s+/g, ' ')
      .trim();
    return flat.length > maxLen ? `${flat.slice(0, maxLen - 3)}...` : flat;
  };

  const rows = run.subTasks.map((sub) => [
    sanitizeTableCell(sub.contextId, 32),
    sanitizeTableCell(sub.targetApp, 48),
    sanitizeTableCell(sub.extractedSummary || sub.currentAction, 180),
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
    `# Caryule Task Aggregation`,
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

  // Check if any completed stage unlocks queued dependent stages (Sequential / Mixed DAG)
  const queuedStages = run.subTasks
    .filter((s) => {
      const ctrl = activeControllers.get(`${runId}:${s.id}`);
      return Boolean(ctrl?.waitingDependency && !ctrl.cancelled);
    })
    .map((s) => s.stage || 1);

  if (queuedStages.length > 0) {
    const nextStage = Math.min(...queuedStages);
    const priorTasks = run.subTasks.filter((s) => (s.stage || 1) < nextStage);
    const priorDone = priorTasks.every(
      (s) => s.phase === 'completed' || s.phase === 'failed' || s.phase === 'cancelled'
    );
    const anyPriorRunning = priorTasks.some(
      (s) =>
        s.phase === 'planner' ||
        s.phase === 'browser' ||
        s.phase === 'critique' ||
        s.phase === 'recovery' ||
        s.phase === 'waiting_hitl'
    );

    if (priorDone && !anyPriorRunning) {
      const handoffLabels = priorTasks
        .filter((s) => s.phase === 'completed')
        .map((s) => `${s.contextId} (${s.targetApp})`);

      const stageWorkers = run.subTasks.filter((s) => (s.stage || 1) === nextStage);
      stageWorkers.forEach((worker, idx) => {
        const key = `${runId}:${worker.id}`;
        const ctrl = activeControllers.get(key);
        if (!ctrl || ctrl.cancelled) return;
        ctrl.waitingDependency = false;
        ctrl.paused = false;

        store.updateSubTask(runId, worker.id, (curr) => ({
          ...curr,
          phase: 'planner',
          handoffFrom: handoffLabels,
          currentAction:
            handoffLabels.length > 0
              ? `Received handoff from ${handoffLabels.join(', ')}`
              : 'Starting next stage',
        }));

        if (handoffLabels.length > 0) {
          store.appendSubTaskStep(runId, worker.id, {
            id: `step-handoff-${Date.now().toString(36)}-${idx}`,
            phase: 'planner',
            action: `Ingest Stage ${nextStage - 1} handoff`,
            toolName: 'orchestrator.handoff',
            detail: `Coordinator passed structured outputs from ${handoffLabels.join(', ')} into ${worker.contextId}.`,
            status: 'verified',
            durationMs: 280,
            timestamp: nowTimeLabel(),
          });
        }

        beginWorkerLiveCapture(worker, run.spaceId);
        setTimeout(() => advanceSimulatedSubTask(key, onCompleted), 100 + idx * 60);
      });

      store.updateRun(runId, (curr) => ({ ...curr, status: 'running' }));
      return;
    }
  }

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
  const fullTokenCost = 650 + allSteps.length * 240;
  const replayedFromSkill = Boolean(run.replayedSkillId);
  const tokenBudgetUsed = replayedFromSkill
    ? Math.max(140, Math.round(fullTokenCost * 0.14))
    : fullTokenCost;
  const tokensSaved = replayedFromSkill
    ? Math.max(0, fullTokenCost - tokenBudgetUsed)
    : Math.max(0, Math.round(allSteps.length * 95));

  const metrics: BenchmarkMetrics = {
    concurrentDurationMs,
    sequentialEstimateMs,
    timeSavedMs,
    speedupPercent,
    totalSteps: allSteps.length,
    recoveredSteps,
    tokenBudgetUsed,
    tokenBudgetLimit: 16000,
    tokensSaved,
    replayedFromSkill,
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
    const finishSubTask = async () => {
      let liveStats: Record<string, string> = {};
      let liveExcerpt = '';

      if (typeof window !== 'undefined' && window.electronAPI?.neo) {
        const watchTabId = `watch-${subTaskId}`;
        try {
          const [snap, pageRead] = await Promise.all([
            window.electronAPI.neo.snapshot(watchTabId),
            window.electronAPI.neo.read(watchTabId),
          ]);
          liveStats = {
            ...(snap.title ? { 'Live Title': snap.title.slice(0, 60) } : {}),
            'AX Refs': `${snap.refsCount} interactive`,
            'Read Size': `${pageRead.charCount.toLocaleString()} chars`,
            ...(pageRead.filePath ? { 'Offload File': pageRead.filePath } : {}),
          };
          if (pageRead.markdown) {
            liveExcerpt = pageRead.markdown.replace(/\s+/g, ' ').trim().slice(0, 220);
          }
        } catch {
          // Worker tab may not be open in web-only mode; fall back cleanly
        }
      }

      const finishedAt = Date.now();
      store.updateSubTask(runId, subTaskId, (s) => ({
        ...s,
        phase: 'completed',
        progress: 100,
        finishedAt,
        currentAction: 'Verified & complete',
        extractedSummary: liveExcerpt
          ? `${blueprint.summary}\n\nLive extract: ${liveExcerpt}...`
          : blueprint.summary,
        extractedFields: {
          Context: s.contextId,
          Target: blueprint.targetApp,
          Steps: `${blueprint.steps.length} verified`,
          ...liveStats,
        },
        citations: [{ label: blueprint.targetApp, url: blueprint.targetUrl }],
      }));
      activeControllers.delete(key);
      // Allow slow real external sites slightly more time to deliver their final painted screenshot
      setTimeout(() => endWorkerLiveCapture(subTaskId), 2500);
      finalizeRunIfDone(runId, onCompleted);
    };

    void finishSubTask();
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
      humanCaption: stepTemplate.action,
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
  }, (useAgentStore.getState().runs.find((r) => r.id === runId)?.replayedSkillId ? Math.max(120, Math.round(stepTemplate.durationMs * 0.35)) : stepTemplate.durationMs));
};

let workerFrameListenerBound = false;

const ensureWorkerFrameListener = () => {
  if (
    workerFrameListenerBound ||
    typeof window === 'undefined' ||
    !window.electronAPI?.onWorkerFrame
  ) {
    return;
  }
  workerFrameListenerBound = true;
  window.electronAPI.onWorkerFrame((frame) => {
    const store = useAgentStore.getState();
    const run = store.runs.find((r) => r.subTasks.some((s) => s.id === frame.subTaskId));
    if (!run) return;
    store.updateSubTask(run.id, frame.subTaskId, (s) => ({
      ...s,
      frameDataUrl: frame.frameDataUrl || s.frameDataUrl,
      favicon: frame.favicon || s.favicon,
    }));
  });
  window.electronAPI.onHumanTakeover?.(({ subTaskId }) => {
    const store = useAgentStore.getState();
    const run = store.runs.find((r) => r.subTasks.some((s) => s.id === subTaskId));
    if (!run) return;
    const subTask = run.subTasks.find((s) => s.id === subTaskId);
    if (!subTask) return;
    if (
      subTask.phase === 'planner' ||
      subTask.phase === 'browser' ||
      subTask.phase === 'critique' ||
      subTask.phase === 'recovery'
    ) {
      pauseSubTask(run.id, subTaskId);
      store.updateSubTask(run.id, subTaskId, (s) => ({
        ...s,
        currentAction: 'Paused — human took over',
      }));
    }
  });
};

// Always bind immediately so Watch -> Back snapshots work even for existing/seeded runs
ensureWorkerFrameListener();

interface RunControl {
  paused: boolean;
  cancelled: boolean;
  resumeWaiters: Array<() => void>;
  abortController: AbortController;
}

const runControlMap = new Map<string, RunControl>();

function ensureRunControl(runId: string): RunControl {
  let ctrl = runControlMap.get(runId);
  if (!ctrl) {
    ctrl = {
      paused: false,
      cancelled: false,
      resumeWaiters: [],
      abortController: new AbortController(),
    };
    runControlMap.set(runId, ctrl);
  }
  return ctrl;
}

async function waitRunGate(runId: string): Promise<'ok' | 'cancelled'> {
  const ctrl = runControlMap.get(runId);
  if (!ctrl) return 'ok';
  if (ctrl.cancelled) return 'cancelled';
  if (!ctrl.paused) return 'ok';
  await new Promise<void>((resolve) => {
    ctrl.resumeWaiters.push(resolve);
  });
  return ctrl.cancelled ? 'cancelled' : 'ok';
}

export const pauseRun = (runId: string) => {
  const ctrl = runControlMap.get(runId);
  if (ctrl) {
    ctrl.paused = true;
  }
  const store = useAgentStore.getState();
  const run = store.runs.find((r) => r.id === runId);
  if (run) {
    run.subTasks
      .filter(
        (s) =>
          s.phase === 'planner' ||
          s.phase === 'browser' ||
          s.phase === 'critique' ||
          s.phase === 'recovery'
      )
      .forEach((s) => pauseSubTask(runId, s.id));
    store.upsertRun({ ...run, status: 'paused' });
  }
};

export const resumeRun = (runId: string) => {
  const ctrl = runControlMap.get(runId);
  if (ctrl) {
    ctrl.paused = false;
    ctrl.resumeWaiters.splice(0).forEach((fn) => fn());
  }
  const store = useAgentStore.getState();
  const run = store.runs.find((r) => r.id === runId);
  if (run) {
    run.subTasks
      .filter((s) => s.phase === 'paused')
      .forEach((s) => resumeSubTask(runId, s.id));
    store.upsertRun({ ...run, status: 'running' });
  }
};

export const cancelRun = (runId: string) => {
  const ctrl = runControlMap.get(runId);
  if (ctrl) {
    ctrl.cancelled = true;
    ctrl.paused = false;
    ctrl.abortController.abort();
    ctrl.resumeWaiters.splice(0).forEach((fn) => fn());
  }
  const store = useAgentStore.getState();
  const run = store.runs.find((r) => r.id === runId);
  if (run) {
    run.subTasks
      .filter(
        (s) =>
          s.phase === 'planner' ||
          s.phase === 'browser' ||
          s.phase === 'critique' ||
          s.phase === 'recovery' ||
          s.phase === 'paused' ||
          s.phase === 'waiting_hitl'
      )
      .forEach((s) => cancelSubTask(runId, s.id));
    store.upsertRun({
      ...run,
      status: 'cancelled',
      finishedAt: Date.now(),
    });
  }
};

const beginWorkerLiveCapture = (subTask: SubTask, spaceId: string) => {
  if (typeof window === 'undefined' || !window.electronAPI?.startWorkerCapture) return;
  ensureWorkerFrameListener();
  window.electronAPI.startWorkerCapture({
    subTaskId: subTask.id,
    url: subTask.targetUrl,
    spaceId,
  });
};

const endWorkerLiveCapture = (subTaskId: string) => {
  if (typeof window === 'undefined' || !window.electronAPI?.stopWorkerCapture) return;
  window.electronAPI.stopWorkerCapture(subTaskId);
};

const launchSubTaskControllers = (
  runId: string,
  blueprints: SubTaskBlueprint[],
  subTasks: SubTask[],
  firstStage: number,
  onRunCompleted?: (run: TaskRun) => void
) => {
  const spaceId =
    useAgentStore.getState().runs.find((r) => r.id === runId)?.spaceId ||
    useAgentStore.getState().activeSpaceId;

  blueprints.forEach((bp, index) => {
    const subTask = subTasks[index];
    const key = `${runId}:${subTask.id}`;
    const isInitialStage = (subTask.stage || 1) === firstStage;

    activeControllers.set(key, {
      runId,
      subTaskId: subTask.id,
      blueprint: bp,
      nextStepIndex: 0,
      paused: !isInitialStage,
      waitingHitl: false,
      cancelled: false,
      stage: subTask.stage || 1,
      waitingDependency: !isInitialStage,
      timer: null,
    });

    if (isInitialStage) {
      beginWorkerLiveCapture(subTask, spaceId);
      setTimeout(() => advanceSimulatedSubTask(key, onRunCompleted), 90 + index * 60);
    }
  });
};

/**
 * Executes a high-level user goal either via the live Port 8000 backend API
 * or via the local concurrent multi-agent simulator.
 */
interface LiveWorkerControl {
  paused: boolean;
  cancelled: boolean;
  resumeWaiters: Array<() => void>;
  subTask: SubTask;
  spaceId: string;
}

const liveWorkerControls = new Map<string, LiveWorkerControl>();

async function waitLiveGate(key: string): Promise<'ok' | 'cancelled'> {
  const ctrl = liveWorkerControls.get(key);
  if (!ctrl) return 'ok';
  if (ctrl.cancelled) return 'cancelled';
  if (!ctrl.paused) return 'ok';
  await new Promise<void>((resolve) => {
    ctrl.resumeWaiters.push(resolve);
  });
  return ctrl.cancelled ? 'cancelled' : 'ok';
}

async function tryVaultAutofillOnTab(tabId: string, pageUrl: string, runId?: string, subTaskId?: string) {
  if (typeof window === 'undefined' || !window.electronAPI?.vault?.autofill) return;
  const store = useAgentStore.getState();
  if (!store.securityPolicy.localVaultEnabled) return;

  let host = '';
  try {
    host = new URL(pageUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return;
  }
  const match = store.vaultCredentials.find((c) => {
    const d = c.domain.toLowerCase().replace(/^www\./, '');
    return c.permission !== 'block' && (host === d || host.endsWith(`.${d}`));
  });
  if (!match) return;

  if (match.permission === 'allow_space') {
    await window.electronAPI.vault.autofill(match.id, tabId).catch(() => {});
  } else if (match.permission === 'ask' && runId && subTaskId) {
    const hitlId = `hitl-vault-${Date.now().toString(36)}`;
    store.enqueueHitl({
      id: hitlId,
      runId,
      subTaskId,
      kind: 'sensitive_action',
      risk: 'medium',
      title: `Autofill ${match.domain} login?`,
      description: `Inject OS-encrypted credential for ${match.username} into ${match.domain} without exposing the password to the LLM.`,
      targetUrl: pageUrl,
      domain: match.domain,
      policyStatus: 'sensitive',
      actionPreview: { tool: 'vault.autofill', payloadSummary: `${match.username} @ ${match.domain}` },
      createdAt: nowTimeLabel(),
    });
  }
}

async function reportWorkerStep(
  backendUrl: string,
  runId: string,
  subTaskId: string,
  payload: {
    phase?: string;
    progress?: number;
    currentAction?: string;
    step?: { phase?: string; action: string; detail?: string; elapsedMs?: number };
    summary?: string;
    elapsedMs?: number;
  }
) {
  await fetch(`${backendUrl}/api/tasks/${runId}/subtasks/${subTaskId}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

const liveStageHitlResolvers = new Map<string, (resolution: HITLResolution) => void>();

function requestLiveStageHitl(
  runId: string,
  subTask: SubTask,
  reason: string
): Promise<HITLResolution> {
  const hitlId = `hitl-stage-${runId}-${subTask.id}-${Date.now().toString(36)}`;
  useAgentStore.getState().enqueueHitl({
    id: hitlId,
    runId,
    subTaskId: subTask.id,
    kind: 'sensitive_action',
    risk: 'high',
    title: `Confirm Stage ${subTask.stage || 2} Action`,
    description: reason,
    targetUrl: subTask.targetUrl,
    domain: extractDomain(subTask.targetUrl || 'external'),
    policyStatus: 'sensitive',
    actionPreview: { tool: 'orchestrator.stage2', payloadSummary: subTask.title },
    createdAt: nowTimeLabel(),
  });
  return new Promise((resolve) => {
    liveStageHitlResolvers.set(hitlId, resolve);
  });
}

const REF_ACTIONS = new Set([
  'click',
  'dblclick',
  'rightClick',
  'middleClick',
  'longPress',
  'hover',
  'type',
  'press',
  'select',
  'upload',
]);

const DIRECT_ACTIONS = new Set([
  'goBack',
  'goForward',
  'reload',
  'hotkey',
  'paste',
  'clickAt',
  'dblclickAt',
  'drag',
  'media',
]);

async function synthesizeTabResult(
  backendUrl: string,
  payload: {
    goal: string;
    url: string;
    title: string;
    pageMarkdown: string;
    memory: string[];
    history: string[];
  }
): Promise<string> {
  try {
    const res = await fetch(`${backendUrl}/api/browser/synthesize-result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.reply === 'string' && data.reply.trim()) {
        return data.reply.trim();
      }
    }
  } catch {
    // fallback below
  }
  if (payload.memory.length > 0) {
    return `### Findings from ${payload.title || payload.url}\n\n${payload.memory.map((item) => `- ${item}`).join('\n')}`;
  }
  return '';
}

async function executePlannedNeoAction(
  neo: NonNullable<NonNullable<Window['electronAPI']>['neo']>,
  tabId: string,
  plan: Record<string, any>,
  logs: string[],
  memory: string[],
  onNavigate?: (url: string) => void
): Promise<'continue' | 'break'> {
  if (plan.action === 'saveMemory') {
    const item = String(plan.memoryItem || plan.text || '').trim();
    if (item) {
      memory.push(item);
      logs.push(`Saved to memory (${memory.length}): ${item.slice(0, 80)}`);
    }
    return 'continue';
  }

  if (plan.action === 'navigate' && plan.url) {
    onNavigate?.(plan.url);
    await neo.navigate(plan.url, tabId);
    logs.push(`Navigated to ${plan.url}`);
    return 'continue';
  }

  if (plan.action === 'scroll') {
    const actRes = await neo.act(
      { kind: 'scroll', direction: plan.direction || 'down', amount: 800, diff: 'summary' },
      tabId
    );
    logs.push(`Scrolled ${plan.direction || 'down'} (${actRes.diff?.summary || 'done'})`);
    return 'continue';
  }

  if (DIRECT_ACTIONS.has(plan.action) || (REF_ACTIONS.has(plan.action) && plan.ref)) {
    const actRes = await neo.act(
      {
        kind: plan.action,
        ref: plan.ref,
        toRef: plan.toRef,
        x: plan.x,
        y: plan.y,
        toX: plan.toX,
        toY: plan.toY,
        text: plan.text,
        key: plan.key,
        keys: plan.keys,
        files: plan.files,
        holdMs: plan.holdMs,
        mediaAction: plan.mediaAction,
        seekSeconds: plan.seekSeconds,
        direction: plan.direction,
        diff: 'summary',
      },
      tabId
    );
    const targetTag = plan.ref ? ` [${plan.ref}]` : '';
    const detailTag = plan.text ? ` "${String(plan.text).slice(0, 40)}"` : '';
    logs.push(`${plan.action}${targetTag}${detailTag} (${actRes.diff?.summary || 'done'})`);
    if (plan.action === 'type' && plan.ref) {
      await neo.act({ kind: 'press', ref: plan.ref, key: 'Enter', diff: 'summary' }, tabId);
      logs.push(`Pressed Enter [${plan.ref}]`);
    }
    return 'continue';
  }

  return 'break';
}

async function executeWorkerOnRealBrowserView(
  runId: string,
  subTask: SubTask,
  spaceId: string,
  backendUrl: string,
  stageContext = ''
): Promise<string> {
  const neo = typeof window !== 'undefined' ? window.electronAPI?.neo : undefined;
  if (!neo) return '';

  const t0 = Date.now();
  const key = `${runId}:${subTask.id}`;
  const ctrl: LiveWorkerControl = {
    paused: false,
    cancelled: false,
    resumeWaiters: [],
    subTask,
    spaceId,
  };
  liveWorkerControls.set(key, ctrl);

  const watchTabId = `watch-${subTask.id}`;
  beginWorkerLiveCapture(subTask, spaceId);

  try {
    if ((await waitLiveGate(key)) === 'cancelled') return '';

    if (subTask.stage && subTask.stage >= 2) {
      await reportWorkerStep(backendUrl, runId, subTask.id, {
        phase: 'waiting_hitl',
        progress: 20,
        currentAction: `Awaiting confirmation for Stage ${subTask.stage}: ${subTask.title}`,
        step: { phase: 'planner', action: 'Stage 2 HITL Gate', detail: subTask.title },
      });
      const resolution = await requestLiveStageHitl(
        runId,
        subTask,
        `Approve Stage ${subTask.stage} write/export action on ${subTask.targetUrl}: "${subTask.title}"?`
      );
      if (resolution === 'reject') {
        await reportWorkerStep(backendUrl, runId, subTask.id, {
          phase: 'cancelled',
          progress: 100,
          currentAction: 'Rejected at Stage 2 guardrail',
          elapsedMs: Date.now() - t0,
          step: { phase: 'cancelled', action: 'Rejected by user', detail: subTask.title },
        });
        return '';
      }
    }

    await reportWorkerStep(backendUrl, runId, subTask.id, {
      phase: 'browser',
      progress: 30,
      currentAction: `Navigating ${subTask.targetUrl} in BrowserView`,
      step: { phase: 'browser', action: 'Navigate', detail: subTask.targetUrl },
    });

    await neo.navigate(subTask.targetUrl, watchTabId);
    await tryVaultAutofillOnTab(watchTabId, subTask.targetUrl, runId, subTask.id);

    const logs: string[] = [];
    const memory: string[] = [];
    let finalReply = '';
    const workerGoal = stageContext
      ? `${subTask.title}\n\nStage 1 Collected Data:\n${stageContext.slice(0, 8000)}`
      : subTask.title;

    for (let step = 0; step < 10; step++) {
      if ((await waitLiveGate(key)) === 'cancelled') return '';
      const [snap, pageRead] = await Promise.all([
        neo.snapshot(watchTabId),
        neo.read(watchTabId).catch(() => null),
      ]);
      const stepProgress = Math.min(78, 34 + step * 4);
      await reportWorkerStep(backendUrl, runId, subTask.id, {
        phase: 'planner',
        progress: stepProgress,
        currentAction: `Thinking (Step ${step + 1}/10) — analyzing ${snap.title || subTask.targetApp}`,
      });
      const planRes = await fetch(`${backendUrl}/api/browser/plan-step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: workerGoal,
          url: snap.url,
          title: snap.title,
          snapshotTree: snap.treeText,
          pageMarkdown: (pageRead?.markdown || '').slice(0, 8000),
          history: logs.slice(-8),
          memory: memory.slice(-8),
          step,
          maxSteps: 10,
        }),
      });
      const plan = await planRes.json();
      if (plan.action === 'done') {
        finalReply = String(plan.reply || '').trim();
        break;
      }
      const actionLabel =
        plan.action === 'saveMemory'
          ? `Saving note: "${String(plan.memoryItem || '').slice(0, 36)}"`
          : `${plan.action}${plan.text ? `: "${String(plan.text).slice(0, 32)}"` : plan.ref ? ` [${plan.ref}]` : ''}`;
      await reportWorkerStep(backendUrl, runId, subTask.id, {
        phase: 'browser',
        progress: Math.min(82, stepProgress + 2),
        currentAction: actionLabel,
        step: {
          phase: 'browser',
          action: plan.action,
          detail: String(plan.text || plan.url || plan.ref || plan.direction || plan.memoryItem || ''),
        },
      });
      const outcome = await executePlannedNeoAction(neo, watchTabId, plan, logs, memory);
      if (outcome === 'break') {
        finalReply = String(plan.reply || '').trim();
        break;
      }
    }

    await reportWorkerStep(backendUrl, runId, subTask.id, {
      phase: 'critique',
      progress: 85,
      currentAction: 'Extracting final BrowserView state',
    });

    const [finalSnap, finalRead] = await Promise.all([
      neo.snapshot(watchTabId).catch(() => null),
      neo.read(watchTabId).catch(() => null),
    ]);

    const excerpt = (finalRead?.markdown || '').replace(/\s+/g, ' ').trim().slice(0, 260);
    const hitAuthWall =
      /accounts\.google\.com/i.test(finalSnap?.url || '') ||
      /sign in to continue to google/i.test(finalRead?.markdown || '');
    if (!hitAuthWall && !finalReply) {
      finalReply = await synthesizeTabResult(backendUrl, {
        goal: workerGoal,
        url: finalSnap?.url || subTask.targetUrl,
        title: finalSnap?.title || subTask.title,
        pageMarkdown: finalRead?.markdown || '',
        memory,
        history: logs,
      });
    }
    const summary =
      hitAuthWall && stageContext
        ? `Google Sign-In required in browser before writing to Google Sheets. Extracted Stage 1 data preserved below:\n\n${stageContext.slice(0, 3500)}`
        : finalReply ||
          (memory.length > 0 ? memory.join('\n') : '') ||
          `[${subTask.contextId}] ${finalSnap?.title || subTask.targetUrl} (${finalSnap?.refsCount ?? 0} AX refs, ${finalRead?.charCount ?? 0} chars): ${excerpt}`;

    await reportWorkerStep(backendUrl, runId, subTask.id, {
      phase: 'completed',
      progress: 100,
      currentAction: `Verified (${finalSnap?.refsCount ?? 0} AX refs in ${Date.now() - t0}ms)`,
      elapsedMs: Date.now() - t0,
      summary,
      step: {
        phase: 'critique',
        action: 'Verified via CDP',
        detail: `${finalRead?.charCount ?? 0} chars`,
        elapsedMs: Date.now() - t0,
      },
    });
    return summary;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'BrowserView execution failed';
    await reportWorkerStep(backendUrl, runId, subTask.id, {
      phase: 'failed',
      progress: 100,
      currentAction: `Failed: ${msg}`,
      elapsedMs: Date.now() - t0,
      step: { phase: 'recovery', action: 'CDP Error', detail: msg },
    });
    return '';
  } finally {
    liveWorkerControls.delete(key);
    setTimeout(() => endWorkerLiveCapture(subTask.id), 2500);
  }
}

export const executeGoal = async (
  rawGoal: string,
  options: ExecuteGoalOptions = {}
): Promise<TaskRun> => {
  const goal = rawGoal.trim();
  const agentStore = useAgentStore.getState();
  const browserStore = useBrowserStore.getState();
  const model = options.model || browserStore.selectedModel;
  const startedAt = Date.now();

  // Live mid-run append: add new parallel worker(s) directly onto currently executing run
  if (options.appendToRunId && agentStore.executionMode !== 'live') {
    const existingRun = agentStore.runs.find((r) => r.id === options.appendToRunId);
    if (existingRun && existingRun.status === 'running') {
      const appendedBlueprints = detectBlueprintsForGoal(goal, true);
      const startIndex = existingRun.subTasks.length;
      const batchTag = Date.now().toString(36).slice(-4);

      const appendedTasks: SubTask[] = appendedBlueprints.map((bp, index) => ({
        id: `${existingRun.id}-sub-${startIndex + index + 1}-${batchTag}`,
        title: bp.title,
        targetApp: bp.targetApp,
        targetUrl: bp.targetUrl,
        contextId: `ctx-${startIndex + index + 1}`,
        spaceId: agentStore.activeSpaceId,
        stage: 1,
        phase: 'planner',
        progress: 8,
        steps: [],
        currentAction: 'Initializing isolated BrowserContext...',
        startedAt,
        sequentialEstimateMs: bp.sequentialEstimateMs,
      }));

      agentStore.updateRun(existingRun.id, (curr) => ({
        ...curr,
        goal: curr.goal.includes(goal) ? curr.goal : `${curr.goal} · ${goal}`,
        status: 'running',
        topology: curr.topology === 'coordinated' ? 'coordinated' : 'parallel',
        aggregatedResult: undefined,
        metrics: undefined,
        subTasks: [...curr.subTasks, ...appendedTasks],
      }));

      launchSubTaskControllers(
        existingRun.id,
        appendedBlueprints,
        appendedTasks,
        1,
        options.onRunCompleted
      );

      return useAgentStore.getState().runs.find((r) => r.id === existingRun.id) || existingRun;
    }
  }

  const isChatOnlyMode = options.reasoningMode === 'ask' || options.reasoningMode === 'think';
  const classification = isChatOnlyMode
    ? {
        intent: 'fast_qa' as IntentRoute,
        reason:
          options.reasoningMode === 'think'
            ? 'Think mode: deep reasoning handled directly without browser automation.'
            : 'Ask mode: conversational response handled directly without browser automation.',
      }
    : classifyIntent(goal, options.forceBrowserExecution);
  const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

  // Fast Navigation: open/navigate the active browser tab directly in both Live and Simulation modes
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
      subTasks: [],
      createdAt: nowTimeLabel(),
      startedAt,
      finishedAt: Date.now(),
      aggregatedResult: {
        summary: `Opened ${classification.resolvedUrl} in the active tab.`,
        bullets: [`URL: ${classification.resolvedUrl}`],
        citations: [{ label: extractDomain(classification.resolvedUrl), url: classification.resolvedUrl }],
        markdown: `Opened [${classification.resolvedUrl}](${classification.resolvedUrl}) in the active browser tab.`,
      },
    };
    agentStore.upsertRun(navRun);
    options.onRunStarted?.(navRun);
    options.onRunCompleted?.(navRun);
    return navRun;
  }

  // Live In-Caryule Browser Action Loop (drives active BrowserView via real CDP mouse/keyboard + neo.snapshot/read)
  const activeHttpTab = browserStore.tabs.find((t) => t.id === browserStore.activeTabId)?.url?.startsWith('http');
  const isMultiRangeWorkflow =
    /\bfrom\s+\d+k?\s*(?:to|-|–)\s*\d+k?\b/i.test(goal) && /\b(each|every|budget|range)\b/i.test(goal);
  const isExplicitMultiSite =
    /\b(simultaneously|concurrent|parallel|across\s+\w+\s+and\s+\w+|and\s+(?:write|paste|save|export|add)\s+(?:to|in|into)\s+(?:google\s+)?(?:sheets|docs|notion))\b/i.test(
      goal
    );
  const isActionGoal =
    !isMultiRangeWorkflow &&
    !isExplicitMultiSite &&
    (/\b(search|click|double[- ]click|right[- ]click|hover|scroll|drag|drop|type|fill|submit|select|upload|play|pause|mute|copy|paste|go back|go forward|reload|refresh|go through|review|login|log in|sign in|open .+ and |find .+ under|top \d+)\b/i.test(
      goal
    ) ||
      (Boolean(activeHttpTab) && /^(?:open|view|show)\s+/i.test(goal)) ||
      (Boolean(activeHttpTab) && /\b(you do it|do it|check|read|analyze|reviews?)\b/i.test(goal)));
  if (
    !isChatOnlyMode &&
    agentStore.executionMode === 'live' &&
    !options.forceBrowserExecution &&
    isActionGoal &&
    typeof window !== 'undefined' &&
    window.electronAPI?.neo
  ) {
    const activeTab = browserStore.tabs.find((t) => t.id === browserStore.activeTabId);
    if (activeTab) {
      const actionRun: TaskRun = {
        id: runId,
        goal,
        intent: 'fast_qa',
        intentReason: 'Executing directly inside the active Caryule BrowserView.',
        model,
        spaceId: agentStore.activeSpaceId,
        status: 'running',
        subTasks: [],
        createdAt: nowTimeLabel(),
        startedAt,
      };
      agentStore.upsertRun(actionRun);
      options.onRunStarted?.(actionRun);

      try {
        // Handle "open <site> and <action>" by navigating active tab first (use amazon.in for ₹/k queries)
        const openAndMatch = goal.match(/^(?:open|go to|visit)\s+([a-z0-9.-]+)\s+and\s+/i);
        if (openAndMatch) {
          const target = openAndMatch[1].toLowerCase();
          const url =
            target === 'amazon' && /\b\d+k\b|₹|inr|rupee/i.test(goal)
              ? 'https://www.amazon.in'
              : BARE_DESTINATIONS[target] ||
                (target.includes('.') ? `https://${target}` : `https://www.${target}.com`);
          browserStore.navigateActiveTab(url);
          await window.electronAPI.neo.navigate(url, activeTab.id);
        } else if (!activeTab.url.startsWith('http')) {
          const fallbackUrl = 'https://www.google.com';
          browserStore.navigateActiveTab(fallbackUrl);
          await window.electronAPI.neo.navigate(fallbackUrl, activeTab.id);
        }

        const runCtrl = ensureRunControl(runId);
        const actionLogs: string[] = [];
        const memory: string[] = [];
        let finalReply = '';
        let lastSig = '';
        let repeatCount = 0;
        const maxSteps = /\b(slides?|presentation|deck|powerpoint|pptx|google\s+docs?)\b/i.test(goal)
          ? 30
          : 18;
        for (let step = 0; step < maxSteps; step++) {
          if ((await waitRunGate(runId)) === 'cancelled') {
            finalReply = 'Stopped by user.';
            break;
          }
          const [snap, pageRead] = await Promise.all([
            window.electronAPI.neo.snapshot(activeTab.id),
            window.electronAPI.neo.read(activeTab.id).catch(() => null),
          ]);
          const planRes = await fetch(`${agentStore.backendUrl}/api/browser/plan-step`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: runCtrl.abortController.signal,
            body: JSON.stringify({
              goal,
              url: snap.url,
              title: snap.title,
              snapshotTree: snap.treeText,
              pageMarkdown: (pageRead?.markdown || '').slice(0, 8000),
              history: actionLogs.slice(-8),
              memory: memory.slice(-8),
              step,
              maxSteps,
            }),
          });
          const plan = await planRes.json();
          if (plan.action === 'done') {
            finalReply = String(plan.reply || '').trim();
            break;
          }
          const sig = `${plan.action}:${plan.ref || ''}:${plan.text || ''}:${plan.direction || ''}`;
          repeatCount = sig === lastSig ? repeatCount + 1 : 1;
          lastSig = sig;
          if (repeatCount >= 3) {
            break;
          }
          const outcome = await executePlannedNeoAction(
            window.electronAPI.neo,
            activeTab.id,
            plan,
            actionLogs,
            memory,
            (nextUrl) => browserStore.navigateActiveTab(nextUrl)
          );
          if (outcome === 'break') {
            finalReply = String(plan.reply || '').trim();
            break;
          }
        }

        const finalPage = await window.electronAPI.neo.read(activeTab.id).catch(() => null);
        if (!finalReply) {
          finalReply = await synthesizeTabResult(agentStore.backendUrl, {
            goal,
            url: finalPage?.url || activeTab.url,
            title: finalPage?.title || activeTab.title,
            pageMarkdown: finalPage?.markdown || '',
            memory,
            history: actionLogs,
          });
        }
        const summaryText =
          finalReply ||
          (memory.length > 0
            ? `### Findings from ${finalPage?.title || activeTab.title}\n\n${memory.map((item) => `- ${item}`).join('\n')}`
            : `Checked **${finalPage?.title || activeTab.title}** (${actionLogs.length} actions completed).`);

        const doneRun: TaskRun = {
          ...actionRun,
          status: 'completed',
          finishedAt: Date.now(),
          aggregatedResult: {
            summary: summaryText,
            bullets: actionLogs,
            citations: [{ label: finalPage?.title || activeTab.title, url: finalPage?.url || activeTab.url }],
            markdown: summaryText,
          },
        };
        agentStore.upsertRun(doneRun);
        options.onRunCompleted?.(doneRun);
        return doneRun;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Action failed';
        const failRun: TaskRun = {
          ...actionRun,
          status: 'failed',
          finishedAt: Date.now(),
          aggregatedResult: {
            summary: `In-tab action error: ${msg}`,
            bullets: [msg],
            citations: [],
            markdown: `In-tab action error: ${msg}`,
          },
        };
        agentStore.upsertRun(failRun);
        options.onRunCompleted?.(failRun);
        return failRun;
      }
    }
  }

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
      const activeTab = browserStore.tabs.find((t) => t.id === browserStore.activeTabId);
      let activeTabMarkdown = '';
      if (
        activeTab?.url?.startsWith('http') &&
        typeof window !== 'undefined' &&
        window.electronAPI?.neo?.read
      ) {
        try {
          const page = await window.electronAPI.neo.read(activeTab.id);
          activeTabMarkdown = (page?.markdown || '').slice(0, 14000);
        } catch {
          // ignore if active tab is blank/unloaded
        }
      }

      const isClientDriven = Boolean(
        options.forceBrowserExecution &&
          classification.intent !== 'fast_qa' &&
          typeof window !== 'undefined' &&
          window.electronAPI?.neo
      );

      const combinedTabMarkdown = options.attachedContext
        ? `${activeTabMarkdown ? `${activeTabMarkdown}\n\n` : ''}${options.attachedContext}`
        : activeTabMarkdown;

      const response = await fetch(`${agentStore.backendUrl}/api/tasks/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId,
          goal,
          model,
          reasoningMode: options.reasoningMode || (options.forceBrowserExecution ? 'act' : 'ask'),
          thinking: options.reasoningMode === 'think',
          spaceId: agentStore.activeSpaceId,
          securityPolicy: agentStore.securityPolicy,
          elementTarget: agentStore.selectedElementTarget,
          clientDriven: isClientDriven,
          activeTabUrl: activeTab?.url || '',
          activeTabMarkdown: combinedTabMarkdown,
        }),
      });
      if (!response.ok) {
        throw new Error(`Backend responded with HTTP ${response.status}`);
      }
      const data = await response.json();
      const latestRunState = useAgentStore.getState().runs.find((r) => r.id === runId);
      if (latestRunState?.status === 'cancelled') {
        return latestRunState;
      }
      if (data?.run && data.run.status !== 'running') {
        const directSummary = String(data.run.aggregatedSummary || '').trim();
        const mappedDirectRun: TaskRun = {
          ...initialRun,
          ...data.run,
          id: data.run.id || initialRun.id,
          customTitle: data.run.runTitle || data.run.customTitle || initialRun.customTitle,
          orchestratorThought: data.run.orchestratorThought || initialRun.orchestratorThought,
          intentReason: data.run.orchestratorThought || initialRun.intentReason,
          aggregatedResult:
            data.run.aggregatedResult ||
            (directSummary
              ? {
                  summary: directSummary,
                  bullets: [],
                  citations: [],
                  markdown: directSummary,
                }
              : initialRun.aggregatedResult),
        };
        agentStore.upsertRun(mappedDirectRun);
        if (options.reasoningMode === 'act' && directSummary) {
          const urlMatch = directSummary.match(/https?:\/\/[^\s)\]"'>]+/i);
          if (urlMatch) {
            useBrowserStore.getState().navigateActiveTab(urlMatch[0]);
          }
        }
        options.onRunCompleted?.(mappedDirectRun);
        return mappedDirectRun;
      }

      if (data?.runId && data?.streamUrl && typeof EventSource !== 'undefined') {
        const mappedSubTasks: SubTask[] = (data.subTasks || []).map((st: any) => ({
          id: st.id,
          title: st.title,
          targetApp: extractDomain(st.targetUrl || ''),
          targetUrl: st.targetUrl,
          contextId: st.contextId || 'ctx-1',
          spaceId: agentStore.activeSpaceId,
          stage: Number(st.stage) || 1,
          phase: st.phase || 'queued',
          progress: st.progress ?? 0,
          steps: [],
          currentAction: st.currentAction || 'Queued',
          startedAt,
          sequentialEstimateMs: 4200,
        }));

        const liveRun: TaskRun = {
          ...initialRun,
          id: data.runId,
          customTitle: data.runTitle || data.run?.runTitle || initialRun.customTitle,
          orchestratorThought:
            data.orchestratorThought || data.run?.orchestratorThought || initialRun.orchestratorThought,
          topology: mappedSubTasks.some((s) => (s.stage || 1) > 1)
            ? 'coordinated'
            : mappedSubTasks.length > 1
              ? 'parallel'
              : 'separate',
          subTasks: mappedSubTasks,
        };
        agentStore.upsertRun(liveRun);
        options.onRunStarted?.(liveRun);

        // In Act/Play mode from the single-tab sidebar, always open the target URL
        // in the visible active tab so the user sees the site immediately (both Web & Electron).
        if (
          options.reasoningMode === 'act' &&
          mappedSubTasks.length === 1 &&
          /^https?:\/\//i.test(mappedSubTasks[0].targetUrl || '')
        ) {
          useBrowserStore.getState().navigateActiveTab(mappedSubTasks[0].targetUrl);
        }

        const sse = new EventSource(`${agentStore.backendUrl}${data.streamUrl}`);

        if (isClientDriven && mappedSubTasks.length > 0) {
          void (async () => {
            const stages = [...new Set(mappedSubTasks.map((s) => s.stage || 1))].sort((a, b) => a - b);
            let stageContext = '';
            for (const stageNum of stages) {
              const stageWorkers = mappedSubTasks.filter(
                (st) => (st.stage || 1) === stageNum && st.phase !== 'waiting_hitl'
              );
              const stageOutputs = await Promise.all(
                stageWorkers.map((st) =>
                  executeWorkerOnRealBrowserView(
                    data.runId,
                    st,
                    agentStore.activeSpaceId,
                    agentStore.backendUrl,
                    stageContext
                  )
                )
              );
              const collected = stageOutputs.filter(Boolean);
              if (collected.length > 0) {
                stageContext = [stageContext, collected.join('\n\n')].filter(Boolean).join('\n\n');
              }
            }
          })();
        }

        const finalizeLiveRun = (completed: any) => {
          const finishedAt = Date.now();
          useAgentStore.getState().updateRun(data.runId, (curr) => {
            const nextSubTasks = curr.subTasks.map((sub) => {
              const remote = (completed?.subTasks || []).find((r: any) => r.id === sub.id);
              return remote
                ? {
                    ...sub,
                    phase: remote.phase,
                    progress: remote.progress,
                    currentAction: remote.currentAction,
                    extractedSummary: remote.summary || sub.extractedSummary,
                    finishedAt,
                  }
                : sub;
            });
            const singleSummary =
              completed?.subTasks?.length === 1 && completed.subTasks[0]?.summary
                ? completed.subTasks[0].summary
                : completed?.aggregatedSummary || 'Completed via Port 8000 backend.';

            const normalizedSummary = normalizeMarkdownLayout(singleSummary);

            const extractTables = (md: string) => {
              const mdLines = md.split('\n');
              let columns: string[] = [];
              const rows: string[][] = [];
              let idx = 0;
              while (idx < mdLines.length) {
                const headerLine = mdLines[idx]?.trim() || '';
                const divLine = mdLines[idx + 1]?.trim() || '';
                if (
                  headerLine.includes('|') &&
                  /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(divLine)
                ) {
                  const hdr = headerLine
                    .replace(/^\|/, '')
                    .replace(/\|$/, '')
                    .split('|')
                    .map((c) => c.trim());
                  if (columns.length === 0) columns = hdr;
                  idx += 2;
                  while (idx < mdLines.length && mdLines[idx].trim().includes('|')) {
                    const rowCells = mdLines[idx]
                      .trim()
                      .replace(/^\|/, '')
                      .replace(/\|$/, '')
                      .split('|')
                      .map((c) => c.trim());
                    if (rowCells.length > 0 && rowCells.some(Boolean)) {
                      rows.push(rowCells);
                    }
                    idx++;
                  }
                  continue;
                }
                idx++;
              }
              return columns.length > 0 && rows.length > 0 ? { columns, rows } : undefined;
            };

            const extractedTable = extractTables(normalizedSummary);

            return {
              ...curr,
              customTitle: completed?.runTitle || curr.customTitle,
              orchestratorThought: completed?.orchestratorThought || curr.orchestratorThought,
              intentReason: completed?.orchestratorThought || curr.intentReason,
              subTasks: nextSubTasks,
              status: completed?.status === 'completed' ? 'completed' : 'failed',
              finishedAt,
              aggregatedResult: {
                summary: normalizedSummary,
                bullets: (completed?.subTasks || []).map((s: any) => `${s.title}: ${s.summary || s.phase}`),
                ...(extractedTable ? { table: extractedTable } : {}),
                citations: (completed?.subTasks || []).map((s: any) => ({
                  label: s.title,
                  url: s.targetUrl,
                })),
                markdown: normalizedSummary,
              },
            };
          });
          const finalRun = useAgentStore.getState().runs.find((r) => r.id === data.runId) || liveRun;
          options.onRunCompleted?.(finalRun);
          sse.close();
        };

        sse.addEventListener('snapshot', (ev: MessageEvent) => {
          const payload = JSON.parse(ev.data);
          const snapRun = payload.run;
          if (!snapRun) return;
          if (snapRun.status !== 'running') {
            finalizeLiveRun(snapRun);
          }
        });

        sse.addEventListener('subtask_update', (ev: MessageEvent) => {
          const payload = JSON.parse(ev.data);
          const st = payload.subTask;
          if (!st) return;
          useAgentStore.getState().updateSubTask(data.runId, st.id, (curr) => ({
            ...curr,
            phase: st.phase,
            progress: st.progress,
            currentAction: st.currentAction,
            extractedSummary: st.summary || curr.extractedSummary,
            steps: Array.isArray(st.steps)
              ? st.steps.map((stepItem: any, idx: number) => ({
                  id: curr.steps[idx]?.id || `${st.id}-step-${idx}`,
                  phase: stepItem.phase || st.phase,
                  action: stepItem.action || '',
                  detail: stepItem.detail || '',
                  timestamp: curr.steps[idx]?.timestamp || nowTimeLabel(),
                }))
              : curr.steps,
          }));
        });

        sse.addEventListener('hitl_required', (ev: MessageEvent) => {
          const payload = JSON.parse(ev.data);
          useAgentStore.getState().enqueueHitl({
            id: payload.hitlId,
            runId: data.runId,
            subTaskId: payload.subTaskId,
            kind: 'sensitive_action',
            risk: 'high',
            title: 'Live Backend Guardrail',
            description: payload.reason || 'Approval required by backend policy.',
            targetUrl: '',
            domain: 'carule-backend',
            policyStatus: 'sensitive',
            actionPreview: {
              tool: 'orchestrator',
              payloadSummary: payload.reason || 'Confirm action',
            },
            createdAt: nowTimeLabel(),
          });
        });

        sse.addEventListener('run_completed', (ev: MessageEvent) => {
          const payload = JSON.parse(ev.data);
          finalizeLiveRun(payload.run);
        });

        sse.onerror = () => {
          sse.close();
        };

        return liveRun;
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach Caryule orchestrator backend.';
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
        tokensSaved: 420,
        replayedFromSkill: false,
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

  // Detect matching Local Skill for 0/low-token fast replay
  const normalizedGoal = goal.toLowerCase();
  const matchedSkill = options.skillId
    ? agentStore.savedSkills.find((s) => s.id === options.skillId)
    : agentStore.savedSkills.find(
        (s) =>
          s.goalTemplate.toLowerCase() === normalizedGoal ||
          normalizedGoal.includes(s.name.toLowerCase())
      );

  // Simulation path: Automatic AI-Planned Concurrent + Staged Execution (Core Caryule Novelty)
  const blueprints = detectBlueprintsForGoal(goal);
  const stages = [...new Set(blueprints.map((b) => b.stage || 1))].sort((a, b) => a - b);
  const firstStage = stages[0] ?? 1;

  const subTasks: SubTask[] = blueprints.map((bp, index) => {
    const stg = bp.stage || 1;
    const isInitialStage = stg === firstStage;
    return {
      id: `${runId}-sub-${index + 1}`,
      title: bp.title,
      targetApp: bp.targetApp,
      targetUrl: bp.targetUrl,
      contextId: `ctx-${index + 1}`,
      spaceId: agentStore.activeSpaceId,
      stage: stg,
      phase: isInitialStage ? 'planner' : 'paused',
      progress: isInitialStage ? 8 : 0,
      steps: [],
      currentAction: matchedSkill
        ? `Replaying local skill "${matchedSkill.name}"...`
        : isInitialStage
        ? 'Initializing isolated BrowserContext...'
        : `Queued for Stage ${stg} (waiting for Stage ${stg - 1} handoff)`,
      startedAt,
      sequentialEstimateMs: bp.sequentialEstimateMs,
    };
  });

  const multiRun: TaskRun = {
    id: runId,
    goal,
    intent: 'multi_task_web',
    intentReason: matchedSkill
      ? `Replayed cached local skill "${matchedSkill.name}" (fast deterministic path, ~86% fewer tokens).`
      : stages.length > 1
      ? `Supervisor auto-planned ${stages.length} coordinated stages across ${blueprints.length} websites (Parallel + Sequential Handoff).`
      : classification.reason,
    topology: stages.length > 1 ? 'coordinated' : 'parallel',
    replayedSkillId: matchedSkill?.id,
    replayedSkillName: matchedSkill?.name,
    model,
    spaceId: agentStore.activeSpaceId,
    status: 'running',
    subTasks,
    createdAt: nowTimeLabel(),
    startedAt,
  };

  if (matchedSkill) {
    agentStore.markSkillReplayed(matchedSkill.id);
  }

  agentStore.upsertRun(multiRun);
  options.onRunStarted?.(multiRun);

  // Launch Stage 1 workers concurrently; Stage 2+ wake automatically after prior stage finishes
  launchSubTaskControllers(runId, blueprints, subTasks, firstStage, options.onRunCompleted);

  return multiRun;
};

export const pauseSubTask = (runId: string, subTaskId: string) => {
  const key = `${runId}:${subTaskId}`;
  const liveCtrl = liveWorkerControls.get(key);
  if (liveCtrl) {
    liveCtrl.paused = true;
    void reportWorkerStep(useAgentStore.getState().backendUrl, runId, subTaskId, {
      phase: 'paused',
      currentAction: 'Paused by user',
    });
  }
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
  const liveCtrl = liveWorkerControls.get(key);
  if (liveCtrl && !liveCtrl.cancelled) {
    liveCtrl.paused = false;
    const waiters = liveCtrl.resumeWaiters.splice(0);
    waiters.forEach((fn) => fn());
    void reportWorkerStep(useAgentStore.getState().backendUrl, runId, subTaskId, {
      phase: 'browser',
      currentAction: 'Resumed BrowserView execution',
    });
    return;
  }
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
  const liveCtrl = liveWorkerControls.get(key);
  if (liveCtrl) {
    liveCtrl.cancelled = true;
    liveCtrl.paused = false;
    liveCtrl.resumeWaiters.splice(0).forEach((fn) => fn());
    void reportWorkerStep(useAgentStore.getState().backendUrl, runId, subTaskId, {
      phase: 'cancelled',
      progress: 100,
      currentAction: 'Cancelled by user',
      step: { phase: 'cancelled', action: 'Cancelled by user' },
    });
  }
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
  endWorkerLiveCapture(subTaskId);
  finalizeRunIfDone(runId, onCompleted);
};

export const retrySubTask = (
  runId: string,
  subTaskId: string,
  onCompleted?: (run: TaskRun) => void
) => {
  const store = useAgentStore.getState();
  const run = store.runs.find((r) => r.id === runId);
  const sub = run?.subTasks.find((s) => s.id === subTaskId);
  if (!run || !sub) return;

  const key = `${runId}:${subTaskId}`;
  const existingCtrl = activeControllers.get(key);
  if (existingCtrl?.timer) {
    clearTimeout(existingCtrl.timer);
  }

  const bp: SubTaskBlueprint = {
    title: sub.title,
    targetApp: sub.targetApp,
    targetUrl: sub.targetUrl,
    stage: sub.stage || 1,
    sequentialEstimateMs: sub.sequentialEstimateMs || 3000,
    summary: sub.extractedSummary || `Re-verified "${sub.title}" on ${sub.targetApp}.`,
    steps: [
      {
        phase: 'planner',
        action: `Re-plan ${sub.targetApp} execution`,
        toolName: 'planner.decompose',
        detail: `Re-initializing isolated ${sub.contextId} context.`,
        durationMs: 360,
      },
      {
        phase: 'browser',
        action: `Re-run DOM actions on ${sub.targetApp}`,
        toolName: 'dom.execute',
        mmid: '#14',
        detail: `Executed fresh verification pass on ${sub.targetUrl}.`,
        durationMs: 780,
      },
      {
        phase: 'critique',
        action: 'Verify fresh outcome',
        toolName: 'critique.verifyDom',
        detail: 'Confirmed updated state cleanly.',
        durationMs: 420,
      },
    ],
  };

  store.updateSubTask(runId, subTaskId, (s) => ({
    ...s,
    phase: 'planner',
    progress: 10,
    steps: [],
    error: undefined,
    finishedAt: undefined,
    currentAction: 'Restarting worker...',
  }));
  store.updateRun(runId, (r) => ({ ...r, status: 'running', finishedAt: undefined }));

  if (store.executionMode === 'live' && typeof window !== 'undefined' && window.electronAPI?.neo) {
    void executeWorkerOnRealBrowserView(runId, sub, run.spaceId, store.backendUrl);
    return;
  }

  activeControllers.set(key, {
    runId,
    subTaskId,
    blueprint: bp,
    nextStepIndex: 0,
    paused: false,
    waitingHitl: false,
    cancelled: false,
    stage: sub.stage || 1,
    waitingDependency: false,
    timer: null,
  });

  beginWorkerLiveCapture(sub, run.spaceId);
  setTimeout(() => advanceSimulatedSubTask(key, onCompleted), 80);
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

  if (hitlId.startsWith('hitl-stage-')) {
    const resolver = liveStageHitlResolvers.get(hitlId);
    if (resolver) {
      liveStageHitlResolvers.delete(hitlId);
      resolver(resolution);
    }
    return;
  }

  if (hitlId.startsWith('hitl-vault-')) {
    if (resolution === 'approve' && item?.domain && typeof window !== 'undefined' && window.electronAPI?.vault?.autofill) {
      const cred = store.vaultCredentials.find(
        (c) => c.domain.toLowerCase() === item.domain.toLowerCase()
      );
      if (cred) {
        await window.electronAPI.vault.autofill(cred.id, `watch-${coords.subTaskId}`).catch(() => {});
      }
    }
    return;
  }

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

/**
 * Executes a user-defined multi-site coordinated workflow supporting:
 * - Different tasks assigned per website
 * - Concurrent execution within the same stage (Parallel)
 * - Ordered execution across stages (Sequential / Stage 1 -> Stage 2 -> Stage 3)
 * - Cross-site structured handoff via the Supervisory Orchestrator
 */
export const executeCoordinatedWorkflow = async (
  rawGoal: string,
  sites: OrchestrationSiteSpec[],
  options: ExecuteGoalOptions = {}
): Promise<TaskRun> => {
  const goal = rawGoal.trim() || 'Coordinated Multi-Website Workflow';
  const agentStore = useAgentStore.getState();
  const browserStore = useBrowserStore.getState();
  const model = options.model || browserStore.selectedModel;

  const validSites = sites.filter((s) => s.targetUrl.trim() && s.taskPrompt.trim());
  if (validSites.length === 0) {
    return executeGoal(goal, { ...options, forceBrowserExecution: true });
  }

  const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const startedAt = Date.now();
  const sortedStages = [...new Set(validSites.map((s) => s.stage))].sort((a, b) => a - b);
  const firstStage = sortedStages[0] ?? 1;

  const blueprints: SubTaskBlueprint[] = validSites.map((site) => {
    const normalizedUrl = site.targetUrl.startsWith('http') || site.targetUrl.startsWith('carule://')
      ? site.targetUrl
      : `https://${site.targetUrl}`;
    const appName = site.siteLabel.trim() || extractDomain(normalizedUrl);
    const sendsOrSubmits = /\b(submit|send|pay|checkout|delete|update|write|publish|book)\b/i.test(
      site.taskPrompt
    );
    const ssrf = isLoopbackOrPrivateHost(normalizedUrl) && !agentStore.securityPolicy.allowLoopbackDev;

    return {
      title: site.taskPrompt.trim(),
      targetApp: appName,
      targetUrl: normalizedUrl,
      sequentialEstimateMs: 3200,
      summary: `${appName}: Completed "${site.taskPrompt.trim()}" in Stage ${site.stage}.`,
      requiresHitl: ssrf
        ? {
            kind: 'url_policy',
            risk: 'critical',
            title: `SSRF / Loopback Blocked on ${appName}`,
            description: 'Target resolves to a local/private address under url-policy.js.',
            tool: 'urlPolicy.validate',
            payloadSummary: normalizedUrl,
          }
        : sendsOrSubmits && agentStore.securityPolicy.hitlMode !== 'minimal'
        ? {
            kind: 'sensitive_action',
            risk: 'high',
            title: `Approve Mutation on ${appName}`,
            description: `Worker is ready to execute "${site.taskPrompt.trim()}" inside isolated context.`,
            tool: 'actions.submit',
            mmid: '#31',
            payloadSummary: `${appName}: ${site.taskPrompt.trim()}`,
          }
        : undefined,
      steps: [
        {
          phase: 'planner',
          action: `Plan task on ${appName}`,
          toolName: 'planner.decompose',
          detail: `Stage ${site.stage}: Prepare DOM strategy for "${site.taskPrompt.trim()}".`,
          durationMs: 420,
        },
        {
          phase: 'browser',
          action: `Navigate & execute on ${appName}`,
          toolName: 'dom.execute',
          mmid: '#14',
          detail: `Executed isolated actions on ${normalizedUrl}.`,
          durationMs: 920,
        },
        {
          phase: 'critique',
          action: `Verify outcome & publish to coordinator`,
          toolName: 'critique.verifyGoal',
          detail: `Validated output for ${appName} and emitted handoff payload to orchestrator.`,
          durationMs: 480,
        },
      ],
    };
  });

  const subTasks: SubTask[] = validSites.map((site, idx) => {
    const bp = blueprints[idx];
    const isInitialStage = site.stage === firstStage;
    const prevStageIds = validSites
      .filter((other) => other.stage < site.stage)
      .map((other) => `sub-${runId}-${other.id}`);

    return {
      id: `sub-${runId}-${site.id}`,
      title: bp.title,
      targetApp: bp.targetApp,
      targetUrl: bp.targetUrl,
      contextId: `ctx-${idx + 1}`,
      spaceId: site.spaceId || agentStore.activeSpaceId,
      stage: site.stage,
      dependsOn: prevStageIds,
      phase: isInitialStage ? 'planner' : 'paused',
      progress: 0,
      steps: [],
      currentAction: isInitialStage
        ? `Booting isolated ctx-${idx + 1}...`
        : `Queued for Stage ${site.stage} (waits for Stage ${site.stage - 1})`,
      startedAt,
      sequentialEstimateMs: bp.sequentialEstimateMs,
    };
  });

  const multiRun: TaskRun = {
    id: runId,
    goal,
    intent: 'multi_task_web',
    intentReason: `Coordinated ${sortedStages.length}-stage workflow across ${validSites.length} isolated contexts (${
      sortedStages.length > 1 ? 'Parallel + Sequential Handoff' : 'Full Parallel Dispatch'
    }).`,
    model,
    spaceId: agentStore.activeSpaceId,
    status: 'running',
    subTasks,
    createdAt: nowTimeLabel(),
    startedAt,
  };

  agentStore.upsertRun(multiRun);
  options.onRunStarted?.(multiRun);

  subTasks.forEach((sub, index) => {
    const bp = blueprints[index];
    const key = `${runId}:${sub.id}`;
    const isInitialStage = (sub.stage || 1) === firstStage;

    activeControllers.set(key, {
      runId,
      subTaskId: sub.id,
      blueprint: bp,
      nextStepIndex: 0,
      paused: !isInitialStage,
      waitingHitl: false,
      cancelled: false,
      stage: sub.stage || 1,
      waitingDependency: !isInitialStage,
      timer: null,
    });

    if (isInitialStage) {
      setTimeout(() => advanceSimulatedSubTask(key, options.onRunCompleted), 90 + index * 60);
    }
  });

  return multiRun;
};
