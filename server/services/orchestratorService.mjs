import crypto from 'node:crypto';
import { ENV_DEFAULTS } from '../config/settings.mjs';
import { appendTaskStep, saveRun } from '../db/repositories/runRepo.mjs';
import {
  getProviderConfig,
  loadSettings,
  saveProviderConfig,
  saveSetting,
} from '../db/repositories/settingsRepo.mjs';
import { findMatchingSkill } from '../db/repositories/skillRepo.mjs';
import { generateJson, generateText, warmUpProvider } from '../providers/llmProvider.mjs';
import { getProviderSpec } from '../providers/providerRegistry.mjs';
import { checkUrlPolicy } from '../security/urlPolicy.mjs';
import { requestHitlApproval } from './hitlService.mjs';
import { emitSseEvent } from './sseBroker.mjs';
import { runIsolatedWorker } from './triAgentService.mjs';

const activeRuns = new Map();
let runtimeConfig = null;

function resolveProviderCredentials(providerId) {
  const spec = getProviderSpec(providerId);
  const perProvider = getProviderConfig(providerId);
  const envKey = spec?.envKeyName ? process.env[spec.envKeyName] || '' : '';
  const envUrl = spec?.envBaseUrlName ? process.env[spec.envBaseUrlName] || '' : '';
  return {
    apiKey: perProvider?.apiKey || envKey || '',
    baseUrl: perProvider?.baseUrl || envUrl || spec?.defaultBaseUrl || '',
    defaultModel: perProvider?.defaultModel || '',
  };
}

export function initRuntimeConfig() {
  const persisted = loadSettings();
  const provider = process.env.CARULE_PROVIDER || persisted.provider || ENV_DEFAULTS.provider;
  const resolved = resolveProviderCredentials(provider);
  runtimeConfig = {
    provider,
    apiKey: resolved.apiKey || ENV_DEFAULTS.apiKey || persisted.apiKey || '',
    baseUrl: resolved.baseUrl || '',
    model: process.env.CARULE_MODEL || resolved.defaultModel || persisted.model || ENV_DEFAULTS.model,
  };
  warmUpProvider(runtimeConfig.provider);
  return runtimeConfig;
}

function getConfig() {
  return runtimeConfig || initRuntimeConfig();
}

export function setRuntimeSettings({ provider, apiKey, openrouterApiKey, baseUrl, model }) {
  const cfg = getConfig();
  if (typeof provider === 'string' && provider.trim()) {
    cfg.provider = provider.trim();
    saveSetting('provider', cfg.provider);
    const resolved = resolveProviderCredentials(cfg.provider);
    cfg.apiKey = resolved.apiKey || '';
    cfg.baseUrl = resolved.baseUrl || '';
    if (resolved.defaultModel) {
      cfg.model = resolved.defaultModel;
      saveSetting('model', cfg.model);
    }
    warmUpProvider(cfg.provider);
  }
  const incomingKey = typeof apiKey === 'string' ? apiKey : openrouterApiKey;
  if (typeof incomingKey === 'string') {
    cfg.apiKey = incomingKey.trim();
    saveSetting('apiKey', cfg.apiKey);
    saveProviderConfig(cfg.provider, { apiKey: cfg.apiKey });
  }
  if (typeof baseUrl === 'string') {
    cfg.baseUrl = baseUrl.trim();
    saveProviderConfig(cfg.provider, { baseUrl: cfg.baseUrl });
  }
  if (typeof model === 'string') {
    cfg.model = model.trim();
    saveSetting('model', cfg.model);
    saveProviderConfig(cfg.provider, { defaultModel: cfg.model });
  }
}

export function getFullRuntimeConfig() {
  const cfg = getConfig();
  return { ...cfg };
}

export function getRuntimeSettings() {
  const cfg = getConfig();
  const k = cfg.apiKey;
  return {
    provider: cfg.provider,
    hasApiKey: Boolean(k),
    maskedKey: k ? `${k.slice(0, 6)}...${k.slice(-4)}` : '',
    baseUrl: cfg.baseUrl || '',
    model: cfg.model,
  };
}

export function resolveModelTarget(rawModel, fallbackCfg = getConfig()) {
  const trimmed = String(rawModel || '').trim();
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0) {
    const maybeProvider = trimmed.slice(0, colonIdx);
    const maybeModel = trimmed.slice(colonIdx + 1);
    if (getProviderSpec(maybeProvider) && maybeModel) {
      const creds = resolveProviderCredentials(maybeProvider);
      return {
        provider: maybeProvider,
        apiKey: creds.apiKey || '',
        baseUrl: creds.baseUrl || '',
        model: maybeModel,
      };
    }
  }
  return {
    provider: fallbackCfg.provider,
    apiKey: fallbackCfg.apiKey,
    baseUrl: fallbackCfg.baseUrl,
    model: trimmed || fallbackCfg.model,
  };
}

export function getRun(runId) {
  return activeRuns.get(runId) || null;
}

function isConversationalQa(goal) {
  const trimmed = (goal || '').trim();
  if (/https?:\/\//i.test(trimmed)) return false;
  if (
    /\b(github|wikipedia|hacker news|hn|amazon|flipkart|google sheets|sheets|google docs|docs|slides|notion|gmail|mail|emails?|inbox|outlook|youtube|linear|slack|jira)\b/i.test(
      trimmed
    )
  ) {
    return false;
  }
  if (
    /\b(compare|scrape|crawl|budget\s*range|open|go to|visit|browse|search|find|check my|summarize my|latest \d+)\b/i.test(
      trimmed
    )
  ) {
    return false;
  }
  if (/\bfrom\s+\d+k?\s+(?:to|-|–)\s+\d+k?\b/i.test(trimmed)) return false;
  return true;
}

function resolveSiteUrl(chunk, fullGoal = '') {
  const urlMatch = chunk.match(/https?:\/\/[^\s]+/i);
  if (urlMatch) return urlMatch[0];

  const lower = chunk.toLowerCase();
  const fullLower = fullGoal.toLowerCase();
  const isInr = /\b\d+\s*k\b|₹|inr|rupee|flipkart|india/i.test(fullLower);

  if (lower.includes('amazon')) return isInr ? 'https://www.amazon.in' : 'https://www.amazon.com';
  if (lower.includes('flipkart')) return 'https://www.flipkart.com';
  if (lower.includes('google sheets') || /\bsheets?\b/.test(lower)) return 'https://sheets.google.com';
  if (lower.includes('notion')) return 'https://www.notion.so';
  if (lower.includes('outlook')) return 'https://outlook.live.com';
  if (lower.includes('gmail') || /\b(mail|emails?|inbox)\b/.test(lower)) return 'https://mail.google.com';
  if (lower.includes('youtube')) return 'https://www.youtube.com';
  if (lower.includes('github')) return 'https://github.com';
  if (lower.includes('wikipedia')) return 'https://en.wikipedia.org';
  if (lower.includes('hacker news') || /\bhn\b/.test(lower)) return 'https://news.ycombinator.com';
  return `https://www.google.com/search?q=${encodeURIComponent(chunk)}`;
}

function buildBudgetRanges(goal) {
  const rangeMatch = goal.match(/from\s+(\d+)(k?)\s*(?:to|-|–)\s*(\d+)(k?)/i);
  const perRange = /\b(each|every|budget|range|ranges|bracket|tier)\b/i.test(goal);
  if (!rangeMatch || !perRange) return null;

  const startRaw = Number(rangeMatch[1]);
  const endRaw = Number(rangeMatch[3]);
  const isK = Boolean(rangeMatch[2] || rangeMatch[4]);
  if (!Number.isFinite(startRaw) || !Number.isFinite(endRaw) || endRaw <= startRaw) return null;

  const step = endRaw - startRaw >= 20 && isK ? 10 : Math.max(1, Math.ceil((endRaw - startRaw) / 3));
  const ranges = [];
  for (let low = startRaw; low < endRaw && ranges.length < 4; low += step) {
    const high = Math.min(endRaw, low + step);
    ranges.push(`${low}${isK ? 'k' : ''} to ${high}${isK ? 'k' : ''}`);
  }
  return ranges.length > 1 ? ranges : null;
}

function decomposeDeterministic(goal) {
  const stage2Match = goal.match(
    /\s+(?:and\s+(?:then\s+)?|then\s+)((?:add|write|paste|save|insert|export|put|log|append|send|email|update)\b.+)$/i
  );
  const stage1Goal = stage2Match ? goal.slice(0, stage2Match.index).trim() : goal.trim();
  const stage2Clause = stage2Match ? stage2Match[1].trim() : '';

  const budgets = buildBudgetRanges(stage1Goal);
  const tasks = [];

  if (budgets) {
    const sourceUrl = resolveSiteUrl(stage1Goal, goal);
    const cleanSubject = stage1Goal
      .replace(/^(?:open|go to|visit)\s+[a-z0-9.-]+\s+and\s+/i, '')
      .replace(/\bfor\s+(?:each|every)\s+budget\s+ranges?\b/i, '')
      .replace(/\bfrom\s+\d+k?\s*(?:to|-|–)\s*\d+k?\b/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    for (const bracket of budgets) {
      tasks.push({
        title: `${cleanSubject || 'Find items'} (${bracket})`.slice(0, 80),
        targetUrl: sourceUrl,
        stage: 1,
        sensitiveAction: false,
      });
    }
  } else {
    const parts = stage1Goal
      .split(
        /,\s*|;\s*|\s+then\s+|\s+and\s+(?=(?:open|find|search|check|compare|visit|go\s+to|get|extract|look\s+up|fetch|read|browse|amazon|flipkart|github|wikipedia|hacker\s+news|youtube|notion|gmail|google|https?:\/\/)\b)/i
      )
      .map((p) => p.trim())
      .filter(Boolean);
    const chunks = parts.length > 0 ? parts.slice(0, 4) : [stage1Goal];

    for (const chunk of chunks) {
      tasks.push({
        title: chunk.slice(0, 80),
        targetUrl: resolveSiteUrl(chunk, goal),
        stage: 1,
        sensitiveAction: /\b(pay|purchase|delete|submit|send email|transfer)\b/i.test(chunk),
      });
    }
  }

  if (stage2Clause) {
    tasks.push({
      title: stage2Clause.slice(0, 80),
      targetUrl: resolveSiteUrl(stage2Clause, goal),
      stage: 2,
      sensitiveAction: true,
    });
  }

  return tasks;
}

const CARULE_GROUNDED_IDENTITY =
  'Caryule Capabilities (facts only, never invent features): ' +
  '(1) Single-Browser Tab Assistant: reads active tab DOM/Markdown and executes real mouse/keyboard/scroll actions via CDP. ' +
  '(2) Multi-Agent Orchestrator: decomposes goals into Parallel (independent stage-1) or Coordinated (stage-1 -> stage-2 handoff) isolated BrowserView workers. ' +
  '(3) Live Watch & Take Over: zero-reload full-screen BrowserView inspection where users can pause, Take over manually, and Resume Caryule. ' +
  '(4) Local-First Security & Persistence: OS safeStorage Credential Vault (never sent to LLMs), SSRF/loopback policy, HITL Guardrail approvals, SQLite history (carule.db), and Save as Skill fast-replay. ' +
  '(5) Multi-Provider: supports Antigravity CLI, Claude Code CLI, Codex CLI, OpenRouter, Anthropic, and OpenAI.';

async function decomposeWithLLM(goal) {
  const cfg = getConfig();
  const parsed = await generateJson({
    provider: cfg.provider,
    apiKey: cfg.apiKey,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    systemPrompt:
      `${CARULE_GROUNDED_IDENTITY}\n\n` +
      'You are Caryule Orchestrator Planner (the supervisory brain). Analyze the user goal semantically and return ONLY JSON: ' +
      '{ "runTitle": string, "directReply"?: string, "planSummary": string, "subtasks": [{ "title": string, "targetUrl": string, "stage": number, "sensitiveAction": boolean }] }. ' +
      'Rules: (1) Always include "runTitle" as a crisp 3-6 word title-case summary like ChatGPT/Claude (e.g. "Sony WH-1000XM5 Price Comparison", "Phone Budget Sheets Pipeline"). ' +
      '(2) Always include "planSummary" as a concise 1-sentence summary of your orchestration plan (how many workers, which sites, and whether stages depend on each other). ' +
      '(3) If the user is asking about Caryule, its capabilities, or a purely conversational/general question that does NOT require browsing a website, return { "runTitle": "...", "directReply": "<helpful Markdown answer>", "planSummary": "Answering directly without launching browser workers.", "subtasks": [] }. ' +
      '(4) If the user wants one action on one site (e.g. "login to github" -> "https://github.com/login"), return 1 subtask. ' +
      '(5) If multiple independent sites/searches/brackets are needed simultaneously, return multiple stage: 1 subtasks. ' +
      '(6) If a later step depends on earlier findings (e.g. research then write to Docs/Sheets/Notion/email), put read tasks in stage: 1 and write/export in stage: 2.',
    userPrompt: goal,
  });
  if (parsed && typeof parsed.directReply === 'string' && parsed.directReply.trim() && (!Array.isArray(parsed.subtasks) || parsed.subtasks.length === 0)) {
    return {
      runTitle: typeof parsed.runTitle === 'string' ? parsed.runTitle.trim() : '',
      directReply: parsed.directReply.trim(),
      planSummary: String(parsed.planSummary || 'Direct response without browser workers.').trim(),
      subtasks: [],
    };
  }
  return Array.isArray(parsed?.subtasks) && parsed.subtasks.length > 0
    ? {
        runTitle: typeof parsed.runTitle === 'string' ? parsed.runTitle.trim() : '',
        directReply: '',
        planSummary: typeof parsed.planSummary === 'string' ? parsed.planSummary.trim() : '',
        subtasks: parsed.subtasks,
      }
    : null;
}

export async function planNextBrowserAction({
  goal,
  url,
  title,
  snapshotTree,
  pageMarkdown,
  history = [],
  memory = [],
  step = 0,
  maxSteps = 18,
  model,
}) {
  const cfg = resolveModelTarget(model, getConfig());
  let planError = '';
  const stepNum = Number.isFinite(Number(step)) ? Number(step) + 1 : 1;
  const totalSteps = Number.isFinite(Number(maxSteps)) && Number(maxSteps) > 0 ? Number(maxSteps) : 18;
  const recentHistory = Array.isArray(history) ? history.slice(-8) : [];
  const recentMemory = Array.isArray(memory) ? memory.slice(-8) : [];
  const lastTwo = recentHistory.slice(-2).map((h) => String(h).split(' (')[0]);
  const repeatedAction = lastTwo.length === 2 && lastTwo[0] === lastTwo[1];
  const hints = [];
  if (stepNum >= totalSteps - 2) {
    hints.push('Approaching step limit: wrap up any last saveMemory or return "done" with your structured Markdown "reply" now.');
  }
  if (repeatedAction) {
    hints.push(`Avoid repeating "${lastTwo[1]}" — scroll, inspect another item, or return "done" with collected findings.`);
  }

  const parsed = await generateJson({
    provider: cfg.provider,
    apiKey: cfg.apiKey,
    model: cfg.model,
    systemPrompt:
      'You control Caryule internal BrowserView using full human mouse/keyboard/navigation actions. Given the goal, action history, memory scratchpad, [ref=eN] accessibility snapshot, and visible page markdown, return ONLY JSON: { "action": "navigate"|"click"|"dblclick"|"rightClick"|"middleClick"|"longPress"|"clickAt"|"dblclickAt"|"hover"|"drag"|"type"|"press"|"hotkey"|"paste"|"scroll"|"select"|"goBack"|"goForward"|"reload"|"upload"|"media"|"saveMemory"|"done", "url"?: string, "ref"?: string, "toRef"?: string, "x"?: number, "y"?: number, "toX"?: number, "toY"?: number, "text"?: string, "key"?: string, "keys"?: string[], "files"?: string[], "holdMs"?: number, "mediaAction"?: "play"|"pause"|"mute"|"unmute"|"seek", "seekSeconds"?: number, "direction"?: "up"|"down"|"left"|"right", "memoryItem"?: string, "reply"?: string }. Rules: (1) To search on a page, use "type" on the searchbox ref (Caryule auto-submits Enter). (2) Use "scroll" ("down"/"up"/"left"/"right") to reveal more items, and use "saveMemory" with "memoryItem" to store collected rows/facts across steps. (3) Use "paste" with tab-separated rows ("text") for Google Sheets or spreadsheet grids, or "hotkey" e.g. ["Control","v"]. (4) For canvas/SVG editors like Google Slides or Docs: use "dblclickAt" with the [at x=..., y=...] coordinates from canvasEditorTargets (or press "Escape" then "Tab" then "Enter" to focus a shape), then "hotkey" ["Control","a"], then "paste" to replace placeholder text. (5) Once enough evidence or edits are completed, return "done" with "reply" formatted in clean, well-spaced Markdown.',
    userPrompt: `Goal: ${goal}\nStep: ${stepNum}/${totalSteps}${hints.length ? `\nHints: ${hints.join(' ')}` : ''}\nURL: ${url}\nTitle: ${title}\nHistory (${recentHistory.length}/${history.length}): ${recentHistory.join(' -> ') || 'none'}\nMemory Scratchpad (${recentMemory.length}/${memory.length}):\n${recentMemory.join('\n') || 'empty'}\n\nSnapshot:\n${(snapshotTree || '').slice(0, 6500)}\n\nPage Markdown:\n${(pageMarkdown || '').slice(0, 5000)}`,
  }).catch((err) => {
    planError = err instanceof Error ? err.message : String(err || '');
    return null;
  });

  if (parsed?.action) return parsed;
  return {
    action: 'done',
    reply: planError ? `**Provider Error (${cfg.provider}):** ${planError}` : '',
  };
}

export async function synthesizeBrowserResult({
  goal,
  url,
  title,
  pageMarkdown = '',
  memory = [],
  history = [],
}) {
  const cfg = getConfig();
  const synthesized = await generateText({
    provider: cfg.provider,
    apiKey: cfg.apiKey,
    model: cfg.model,
    systemPrompt:
      'You are Caryule Result Synthesis Agent. Using the user goal, collected Memory Scratchpad items, visible Page Markdown, and action context, produce the final answer in clean, well-structured Markdown. Dynamically choose the clearest layout for the task (e.g., Markdown table for schedules/lists/comparisons, ### headings + concise bullets for findings or reviews, direct answer + evidence bullets for checks). Never output raw UI click/DOM selector logs (such as "click [e3] (+1 added)") unless reporting an actual error.',
    userPrompt: `Goal: ${goal}\nFinal URL: ${url}\nPage Title: ${title}\nCollected Memory Items (${memory.length}):\n${memory.map((item, idx) => `${idx + 1}. ${item}`).join('\n') || 'none'}\n\nAction Context:\n${history.slice(-10).join('\n') || 'none'}\n\nVisible Page Content:\n${String(pageMarkdown || '').slice(0, 14000)}`,
  }).catch(() => null);

  if (typeof synthesized === 'string' && synthesized.trim()) {
    return { reply: synthesized.trim(), source: 'llm' };
  }
  if (memory.length > 0) {
    return {
      reply: `### Findings from ${title || url || 'active tab'}\n\n${memory.map((item) => `- ${item}`).join('\n')}`,
      source: 'memory_fallback',
    };
  }
  return {
    reply: `Checked **${title || url || 'the active tab'}**, though no structured answer could be synthesized automatically.`,
    source: 'fallback',
  };
}

export async function reportSubTaskProgress({
  runId,
  subTaskId,
  phase,
  progress,
  currentAction,
  step,
  summary,
  elapsedMs,
}) {
  const run = activeRuns.get(runId);
  if (!run) return null;
  const subTask = run.subTasks.find((s) => s.id === subTaskId);
  if (!subTask) return null;

  if (phase) subTask.phase = phase;
  if (typeof progress === 'number') subTask.progress = progress;
  if (typeof currentAction === 'string') subTask.currentAction = currentAction;
  if (typeof summary === 'string') subTask.summary = summary;
  if (typeof elapsedMs === 'number') subTask.elapsedMs = elapsedMs;

  if (step && step.action) {
    const stepRecord = {
      phase: step.phase || subTask.phase,
      action: step.action,
      detail: step.detail || '',
      elapsedMs: step.elapsedMs || 0,
    };
    subTask.steps = subTask.steps || [];
    subTask.steps.push(stepRecord);
    appendTaskStep({
      runId,
      subTaskId,
      ...stepRecord,
    });
  }

  saveRun(run);
  emitSseEvent(runId, 'subtask_update', { runId, subTask: { ...subTask } });

  const terminal = new Set(['completed', 'failed', 'cancelled']);
  if (run.subTasks.every((s) => terminal.has(s.phase)) && run.status === 'running' && !run._finalizing) {
    run._finalizing = true;
    const completed = run.subTasks.filter((s) => s.phase === 'completed');

    const cfg = getConfig();
    const normalizeSummary = (txt) =>
      String(txt || '')
        .replace(/\r\n/g, '\n')
        .replace(/([.:!?])\s+(\|[^|\n]+\|)/g, '$1\n\n$2')
        .replace(/\|\s+\|(?=\s*[-:]|\s*\d|\s*[A-Za-z₹$*])/g, '|\n|')
        .trim();

    const joined = completed
      .map((s) => `### ${s.title} (${s.targetUrl})\n${normalizeSummary(s.summary)}`)
      .join('\n\n');
    const hasUsefulOutput = completed.some((s) => s.summary && !/\*\*Provider Error/i.test(s.summary));
    const synthesized =
      completed.length > 1 && hasUsefulOutput
        ? await Promise.race([
            generateText({
              provider: cfg.provider,
              apiKey: cfg.apiKey,
              baseUrl: cfg.baseUrl,
              model: cfg.model,
              systemPrompt:
                'You are Caryule End Summary Agent. Dynamically choose the cleanest, most readable Markdown format for the user goal and worker outputs: use ### section headings + valid multi-line Markdown tables for product/price/spec comparisons (always put every table row on its own line starting with |), use numbered steps for sequential actions/workflows, and use concise bullet takeaways + final sheet/action confirmation at the top or bottom. Never output raw single-line pipe dumps or a wall of text.',
              userPrompt: `Goal: ${run.goal}\n\nWorker Results:\n${joined.slice(0, 18000)}`,
            }).catch(() => null),
            new Promise((resolve) => setTimeout(() => resolve(null), 20_000)),
          ])
        : null;

    run.status = completed.length === run.subTasks.length ? 'completed' : 'partial';
    run.aggregatedSummary = normalizeSummary(
      synthesized ||
        (completed.length === 1 && completed[0].summary
          ? completed[0].summary
          : joined || `Executed ${completed.length}/${run.subTasks.length} isolated BrowserView workers concurrently.`)
    );
    saveRun(run);
    emitSseEvent(runId, 'run_completed', { run });
  }

  return run;
}

export async function startOrchestration({
  runId: clientRunId,
  sessionId = null,
  spaceId = 'space-default',
  goal,
  policy = {},
  clientDriven = false,
  reasoningMode = 'auto',
  thinking = false,
  activeTabUrl = '',
  activeTabMarkdown = '',
}) {
  const cfg = getConfig();
  const runId = clientRunId || `run-${crypto.randomUUID().slice(0, 8)}`;
  const isChatOnly = reasoningMode === 'ask' || reasoningMode === 'think';
  const matchedSkill = isChatOnly ? null : findMatchingSkill(goal);

  // Mode 1: Direct Q&A / active-tab assistant path (strictly enforced for Ask & Think modes)
  if (isChatOnly || (!clientDriven && !matchedSkill && isConversationalQa(goal))) {
    const run = {
      id: runId,
      sessionId,
      spaceId,
      goal,
      status: 'running',
      replayedFromSkill: null,
      createdAt: new Date().toISOString(),
      subTasks: [],
      aggregatedSummary: '',
    };
    activeRuns.set(runId, run);
    saveRun(run);

    void (async () => {
      emitSseEvent(runId, 'run_started', { run });
      const cfg = getConfig();
      const contextBlock = activeTabMarkdown
        ? `\n\nActive Browser Tab (${activeTabUrl}):\n${activeTabMarkdown.slice(0, 14000)}`
        : activeTabUrl
        ? `\n\nActive Browser Tab URL: ${activeTabUrl}`
        : '';
      let llmError = '';
      const rawJson = await generateJson({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        systemPrompt:
          `${CARULE_GROUNDED_IDENTITY}\n\n` +
          (thinking
            ? 'Think mode is ON: analyze the problem carefully step by step, weigh edge cases or tradeoffs, and deliver a thorough, well-structured answer without performing browser actions. '
            : '') +
          'You are Caryule, a helpful AI browser assistant. Return ONLY JSON: ' +
          '{ "runTitle": string, "reply": string }. ' +
          'Rules: (1) "runTitle" must be a crisp 3-6 word ChatGPT/Claude-style title summarizing the topic (never just copy the raw prompt). ' +
          '(2) "reply" must use the cleanest Markdown structure for the request (table for comparisons, ### headings + bullets for lists, or short clear text).',
        userPrompt: `${goal}${contextBlock}`,
      }).catch((err) => {
        llmError = err instanceof Error ? err.message : String(err || '');
        return null;
      });

      if (rawJson?.runTitle) {
        run.runTitle = String(rawJson.runTitle).trim();
      }
      const answer =
        (rawJson?.reply ? String(rawJson.reply).trim() : null) ||
        (llmError
          ? `**Provider Error (${cfg.provider}):** ${llmError}`
          : 'I am Caryule, your multi-agent browser assistant. Configure an AI provider in Settings or give me specific URLs to inspect concurrently.');

      run.status = 'completed';
      run.orchestratorThought = 'Answered directly without spawning browser workers.';
      run.aggregatedSummary = answer;
      saveRun(run);
      emitSseEvent(runId, 'run_completed', { run });
    })();

    return run;
  }

  // Mode 2: Concurrent Multi-Website Orchestration (AI agent decomposes semantically; regex is fallback only)
  const llmPlan = matchedSkill?.subTasks ? null : await decomposeWithLLM(goal).catch(() => null);
  if (llmPlan && llmPlan.directReply && llmPlan.subtasks.length === 0) {
    const run = {
      id: runId,
      sessionId,
      spaceId,
      goal,
      runTitle: llmPlan.runTitle || '',
      orchestratorThought: llmPlan.planSummary || 'Answered directly without browser workers.',
      status: 'completed',
      replayedFromSkill: null,
      createdAt: new Date().toISOString(),
      subTasks: [],
      aggregatedSummary: llmPlan.directReply,
    };
    activeRuns.set(runId, run);
    saveRun(run);
    emitSseEvent(runId, 'run_started', { run });
    emitSseEvent(runId, 'run_completed', { run });
    return run;
  }

  const rawTasks = matchedSkill?.subTasks || llmPlan?.subtasks || decomposeDeterministic(goal);

  const subTasks = rawTasks.map((t, idx) => ({
    id: `task-${idx + 1}`,
    contextId: `ctx-${idx + 1}`,
    title: t.title,
    targetUrl: t.targetUrl,
    stage: Number(t.stage) || 1,
    sensitiveAction: Boolean(t.sensitiveAction),
    phase: 'queued',
    progress: 0,
    currentAction: matchedSkill ? `Replaying skill "${matchedSkill.name}"` : 'Queued for concurrent dispatch',
    summary: '',
    elapsedMs: 0,
    steps: [],
  }));

  const stages = Array.from(new Set(subTasks.map((s) => s.stage))).sort((a, b) => a - b);
  const hostLabels = Array.from(
    new Set(
      subTasks.map((s) => {
        try {
          return new URL(s.targetUrl).hostname.replace(/^www\./, '');
        } catch {
          return s.targetUrl;
        }
      })
    )
  ).join(', ');
  const fallbackThought = matchedSkill
    ? `Replaying saved skill "${matchedSkill.name}" across ${subTasks.length} isolated worker(s).`
    : stages.length > 1
      ? `Coordinating ${stages.length} stages (${hostLabels}) with Stage 1 -> Stage 2 data handoff.`
      : subTasks.length > 1
        ? `Dispatching ${subTasks.length} parallel workers across ${hostLabels} and merging findings.`
        : `Executing isolated single-worker task on ${hostLabels}.`;

  const run = {
    id: runId,
    sessionId,
    spaceId,
    goal,
    runTitle: llmPlan?.runTitle || '',
    status: 'running',
    orchestratorThought: llmPlan?.planSummary || fallbackThought,
    replayedFromSkill: matchedSkill?.name || null,
    createdAt: new Date().toISOString(),
    subTasks,
    aggregatedSummary: '',
  };

  activeRuns.set(runId, run);
  saveRun(run);

  if (clientDriven) {
    // Electron BrowserView workers run CDP actions concurrently and report via /report
    void (async () => {
      emitSseEvent(runId, 'run_started', { run });
      for (const st of subTasks) {
        const check = checkUrlPolicy(st.targetUrl, policy);
        if (!check.allowed) {
          st.phase = 'waiting_hitl';
          st.currentAction = `Blocked by URL Policy: ${check.reason}`;
          emitSseEvent(runId, 'subtask_update', { runId, subTask: { ...st } });
          const approved = await requestHitlApproval(runId, st.id, 'url_policy', check.reason);
          if (!approved) {
            await reportSubTaskProgress({
              runId,
              subTaskId: st.id,
              phase: 'cancelled',
              progress: 100,
              currentAction: 'Rejected by user (URL policy)',
              step: { phase: 'cancelled', action: 'URL policy rejected', detail: check.reason },
            });
          } else {
            st.phase = 'planner';
            st.currentAction = 'Approved — ready for BrowserView execution';
            emitSseEvent(runId, 'subtask_update', { runId, subTask: { ...st } });
          }
        }
      }
    })();
    return run;
  }

  void (async () => {
    emitSseEvent(runId, 'run_started', { run });
    await Promise.all(subTasks.map((st) => runIsolatedWorker(run, st, policy, cfg)));

    const completedCount = subTasks.filter((s) => s.phase === 'completed').length;
    run.status = completedCount === subTasks.length ? 'completed' : 'partial';
    run.aggregatedSummary = `Executed ${completedCount}/${subTasks.length} isolated subtasks concurrently for: "${goal}".`;
    saveRun(run);
    emitSseEvent(runId, 'run_completed', { run });
  })();

  return run;
}
