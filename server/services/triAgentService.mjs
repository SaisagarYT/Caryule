import { appendTaskStep } from '../db/repositories/runRepo.mjs';
import { generateText } from '../providers/llmProvider.mjs';
import { checkUrlPolicy } from '../security/urlPolicy.mjs';
import { fetchAndExtractPage, grepMarkdown } from './browserBridge.mjs';
import { requestHitlApproval } from './hitlService.mjs';
import { emitSseEvent } from './sseBroker.mjs';

/**
 * Runs the closed-loop Tri-Agent worker (Planner -> Browser -> Recovery -> Critique)
 * inside an isolated subtask context, persisting every TaskStep to SQLite.
 */
export async function runIsolatedWorker(run, subTask, policy, runtimeConfig) {
  const workerStart = Date.now();

  const update = (patch, stepAction = null, stepDetail = '', stepMs = 0) => {
    Object.assign(subTask, patch);
    if (stepAction) {
      appendTaskStep({
        runId: run.id,
        subTaskId: subTask.id,
        phase: subTask.phase,
        action: stepAction,
        detail: stepDetail,
        elapsedMs: stepMs,
      });
    }
    emitSseEvent(run.id, 'subtask_update', { runId: run.id, subTask: { ...subTask } });
  };

  // 1. Deterministic SSRF URL Policy Gate
  const urlCheck = checkUrlPolicy(subTask.targetUrl, policy);
  if (!urlCheck.allowed) {
    update(
      { phase: 'waiting_hitl', currentAction: `Blocked by URL Policy: ${urlCheck.reason}` },
      'URL policy check',
      urlCheck.reason
    );
    const approved = await requestHitlApproval(run.id, subTask.id, 'url_policy', urlCheck.reason);
    if (!approved) {
      update({ phase: 'cancelled', currentAction: 'Rejected by user (URL policy)' }, 'Cancelled by user');
      return;
    }
  }

  // 2. Planner Phase (skip extra LLM round-trip for CLI providers)
  const tPlan = Date.now();
  update({ phase: 'planner', progress: 20, currentAction: `Planning extraction for ${subTask.targetUrl}` });
  const isCliProvider =
    runtimeConfig.provider === 'agy-cli' ||
    runtimeConfig.provider === 'claude-cli' ||
    runtimeConfig.provider === 'codex-cli';

  const planNote =
    (isCliProvider
      ? null
      : await generateText({
          provider: runtimeConfig.provider,
          apiKey: runtimeConfig.apiKey,
          model: runtimeConfig.model,
          systemPrompt:
            'You are the Caryule Planner Agent. Return one short sentence describing what to verify on this URL.',
          userPrompt: `Subtask: ${subTask.title}\nURL: ${subTask.targetUrl}`,
        }).catch(() => null)) || `Navigate to ${subTask.targetUrl}, extract Markdown, and verify goal relevance.`;
  appendTaskStep({
    runId: run.id,
    subTaskId: subTask.id,
    phase: 'planner',
    action: 'Plan generated',
    detail: planNote,
    elapsedMs: Date.now() - tPlan,
  });

  // 3. Browser Phase (real HTTP/HTML->Markdown extraction with 1 recovery retry)
  update({ phase: 'browser', progress: 50, currentAction: `Fetching & extracting ${subTask.targetUrl}` });
  let pageData = null;
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      pageData = await fetchAndExtractPage(subTask.targetUrl, policy);
      appendTaskStep({
        runId: run.id,
        subTaskId: subTask.id,
        phase: 'browser',
        action: 'Page extracted',
        detail: `${pageData.charCount} chars (${pageData.title || subTask.targetUrl})`,
        elapsedMs: pageData.elapsedMs,
      });
      break;
    } catch (err) {
      lastErr = err;
      if (attempt === 1) {
        update(
          { phase: 'recovery', progress: 45, currentAction: `Retrying fetch after error: ${err.message}` },
          'Recovery retry',
          err.message
        );
      }
    }
  }

  if (!pageData) {
    update(
      {
        phase: 'failed',
        progress: 100,
        currentAction: `Failed: ${lastErr?.message || 'Fetch error'}`,
        elapsedMs: Date.now() - workerStart,
      },
      'Worker failed',
      lastErr?.message || 'Fetch error',
      Date.now() - workerStart
    );
    return;
  }

  // 4. Sensitive Action HITL Gate
  if (subTask.sensitiveAction) {
    update(
      { phase: 'waiting_hitl', currentAction: 'Paused for sensitive-action approval' },
      'HITL gate triggered',
      subTask.title
    );
    const approved = await requestHitlApproval(
      run.id,
      subTask.id,
      'sensitive_action',
      `Confirm sensitive action: ${subTask.title}`
    );
    if (!approved) {
      update({ phase: 'cancelled', currentAction: 'Cancelled by user at HITL gate' }, 'Cancelled at HITL');
      return;
    }
  }

  // 5. Critique Phase (verify content + grep + optional LLM synthesis)
  const tCrit = Date.now();
  update({ phase: 'critique', progress: 85, currentAction: 'Critique Agent verifying extracted content' });
  const keyword = subTask.title.split(/\s+/).find((w) => w.length > 4) || '';
  const grepHits = keyword ? grepMarkdown(pageData.markdown, keyword) : [];
  const excerpt = pageData.markdown.slice(0, 260).replace(/\s+/g, ' ').trim();

  const llmSummary = await generateText({
    provider: runtimeConfig.provider,
    apiKey: runtimeConfig.apiKey,
    model: runtimeConfig.model,
    systemPrompt: 'You are the Caryule Critique Agent. Summarize the extracted page in 2 concise sentences.',
    userPrompt: `Goal: ${subTask.title}\nPlan: ${planNote}\nTitle: ${pageData.title}\nContent:\n${pageData.markdown.slice(0, 2500)}`,
  }).catch(() => null);

  const summary =
    llmSummary ||
    `[${subTask.contextId}] ${pageData.title || subTask.targetUrl} (${pageData.charCount} chars, ${grepHits.length} keyword hits): ${excerpt}`;

  update(
    {
      phase: 'completed',
      progress: 100,
      currentAction: `Verified (${pageData.charCount} chars in ${pageData.elapsedMs}ms)`,
      elapsedMs: Date.now() - workerStart,
      summary,
    },
    'Critique verified',
    `${grepHits.length} keyword hits`,
    Date.now() - tCrit
  );
}
