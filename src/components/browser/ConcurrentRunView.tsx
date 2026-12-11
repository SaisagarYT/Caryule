import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  Square,
  ExternalLink,
  Copy,
  Check,
  Download,
  Columns2,
  Terminal,
  Globe,
  Layers,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { SubTask, TaskPhase, TaskRun } from '../../types/agent';
import { cancelSubTask, pauseSubTask, resumeSubTask } from '../../services/agentApi';
import './ConcurrentRunView.css';

export interface ConcurrentRunViewProps {
  run: TaskRun;
  onOpenUrl: (url: string, title?: string) => void;
  onOpenSplitView: () => void;
  onOpenConsole: () => void;
  onVerifyLive?: (goal: string) => void;
}

interface PhaseMeta {
  label: string;
  tone: 'neutral' | 'active' | 'warning' | 'danger' | 'done';
}

const PHASE_META: Record<TaskPhase, PhaseMeta> = {
  planner: { label: 'Planner', tone: 'active' },
  browser: { label: 'Browser', tone: 'active' },
  critique: { label: 'Critique', tone: 'active' },
  recovery: { label: 'Recovery', tone: 'warning' },
  waiting_hitl: { label: 'HITL Gate', tone: 'warning' },
  paused: { label: 'Paused', tone: 'warning' },
  completed: { label: 'Verified', tone: 'done' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

const ACTIVE_PHASES: ReadonlySet<TaskPhase> = new Set([
  'planner',
  'browser',
  'critique',
  'recovery',
]);

const INTENT_LABELS: Record<TaskRun['intent'], string> = {
  fast_qa: 'Fast Q&A',
  navigate: 'Direct Nav',
  multi_task_web: 'Concurrent Web',
};

const triggerMarkdownDownload = (filename: string, markdown: string) => {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

export const ConcurrentRunView: React.FC<ConcurrentRunViewProps> = ({
  run,
  onOpenUrl,
  onOpenSplitView,
  onOpenConsole,
  onVerifyLive,
}) => {
  const [isTreeExpanded, setIsTreeExpanded] = useState(
    () => run.status === 'running' || run.status === 'waiting_hitl' || run.status === 'paused'
  );
  const [expandedStepsId, setExpandedStepsId] = useState<string | null>(null);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const isMultiTask = run.intent === 'multi_task_web' || run.subTasks.length > 1;
  const completedCount = run.subTasks.filter((s) => s.phase === 'completed').length;
  const agg = run.aggregatedResult;

  const handleCopyMarkdown = () => {
    const content =
      agg?.markdown ||
      `## ${run.goal}\n\n${run.subTasks
        .map((s) => `- **${s.targetApp} (${s.contextId})**: ${s.extractedSummary || s.currentAction}`)
        .join('\n')}`;
    navigator.clipboard?.writeText(content);
    setCopiedMarkdown(true);
    setTimeout(() => setCopiedMarkdown(false), 1800);
  };

  // Keep fast_qa and direct navigation ultra-clean without multi-agent chrome
  if (!isMultiTask) {
    const primarySub = run.subTasks[0];
    return (
      <div className="crv-minimal-wrap">
        <div className="crv-route-meta-row">
          <span className="crv-intent-pill">{INTENT_LABELS[run.intent]}</span>
          {run.metrics && (
            <span className="crv-duration-pill">
              {(run.metrics.concurrentDurationMs / 1000).toFixed(1)}s
            </span>
          )}
        </div>

        <p className="clean-assistant-intro">
          {agg?.summary || primarySub?.extractedSummary || primarySub?.currentAction || 'Processing...'}
        </p>

        {agg && agg.bullets.length > 0 && (
          <ul className="clean-section-bullets">
            {agg.bullets.map((bullet, idx) => (
              <li key={idx} className="clean-bullet-item">
                <span className="clean-bullet-dot">•</span>
                <span className="clean-bullet-content">{bullet}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="crv-minimal-actions">
          {agg?.citations.map((cit, idx) => (
            <button
              key={idx}
              type="button"
              className="crv-chip-link-btn"
              onClick={() => onOpenUrl(cit.url, cit.label)}
              title={`Open ${cit.url}`}
            >
              <Globe size={11} />
              <span>{cit.label}</span>
              <ExternalLink size={10} />
            </button>
          ))}

          {run.intent === 'fast_qa' && run.status === 'completed' && onVerifyLive && (
            <button
              type="button"
              className="crv-verify-live-btn"
              onClick={() => onVerifyLive(run.goal)}
              title="Launch isolated BrowserContexts to verify live DOM state"
            >
              <Sparkles size={11} />
              <span>Verify Live in Browser</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="crv-root">
      {/* Header summary pill for Concurrent Multi-Task Run */}
      <div className="crv-tree-card">
        <button
          type="button"
          className="crv-tree-toggle"
          onClick={() => setIsTreeExpanded((prev) => !prev)}
          aria-expanded={isTreeExpanded}
        >
          <div className="crv-tree-toggle-left">
            <Layers size={13} className="crv-icon-muted" />
            <span className="crv-tree-heading">
              Concurrent Subtasks ({completedCount}/{run.subTasks.length})
            </span>
          </div>
          <div className="crv-tree-toggle-right">
            {run.metrics && run.metrics.speedupPercent > 0 && (
              <span className="crv-speedup-pill">-{run.metrics.speedupPercent}% time</span>
            )}
            {isTreeExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </div>
        </button>

        {isTreeExpanded && (
          <div className="crv-subtasks-list">
            {run.subTasks.map((sub: SubTask) => {
              const meta = PHASE_META[sub.phase] || PHASE_META.planner;
              const isActive = ACTIVE_PHASES.has(sub.phase);
              const isPaused = sub.phase === 'paused';
              const canStop = isActive || isPaused || sub.phase === 'waiting_hitl';
              const isStepsOpen = expandedStepsId === sub.id;
              const mmidSteps = sub.steps.filter((st) => Boolean(st.mmid));

              return (
                <div key={sub.id} className={`crv-subtask-card tone-${meta.tone}`}>
                  <div className="crv-subtask-top">
                    <div className="crv-subtask-identity">
                      <span className="crv-context-badge">{sub.contextId}</span>
                      <span className="crv-app-name" title={sub.title}>
                        {sub.targetApp}
                      </span>
                    </div>
                    <span className={`crv-phase-badge tone-${meta.tone}`}>
                      {sub.phase === 'waiting_hitl' && <ShieldAlert size={10} />}
                      {sub.phase === 'recovery' && <Wrench size={10} />}
                      {meta.label}
                    </span>
                  </div>

                  <p className="crv-subtask-title">{sub.title}</p>

                  {/* Progress Track */}
                  <div className="crv-progress-track" aria-hidden="true">
                    <div
                      className={`crv-progress-fill tone-${meta.tone}`}
                      style={{ width: `${Math.max(6, sub.progress)}%` }}
                    />
                  </div>

                  <div className="crv-subtask-status-line">
                    <span className="crv-current-action">{sub.currentAction}</span>
                    <span className="crv-pct-text">{sub.progress}%</span>
                  </div>

                  {/* Recent mmid DOM grounding chips */}
                  {mmidSteps.length > 0 && (
                    <div className="crv-mmid-row">
                      {mmidSteps.slice(-3).map((st) => (
                        <span key={st.id} className="crv-mmid-chip" title={st.detail}>
                          {st.toolName.split('.').pop()} [{st.mmid}]
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Per-subtask actions */}
                  <div className="crv-subtask-actions">
                    <div className="crv-subtask-controls-left">
                      {isActive && (
                        <button
                          type="button"
                          className="crv-mini-btn"
                          onClick={() => pauseSubTask(run.id, sub.id)}
                          title="Pause this worker"
                          aria-label={`Pause ${sub.contextId}`}
                        >
                          <Pause size={11} />
                          <span>Pause</span>
                        </button>
                      )}
                      {isPaused && (
                        <button
                          type="button"
                          className="crv-mini-btn is-accent"
                          onClick={() => resumeSubTask(run.id, sub.id)}
                          title="Resume this worker"
                          aria-label={`Resume ${sub.contextId}`}
                        >
                          <Play size={11} />
                          <span>Resume</span>
                        </button>
                      )}
                      {canStop && (
                        <button
                          type="button"
                          className="crv-mini-btn is-danger"
                          onClick={() => cancelSubTask(run.id, sub.id)}
                          title="Cancel this worker"
                          aria-label={`Cancel ${sub.contextId}`}
                        >
                          <Square size={10} />
                          <span>Stop</span>
                        </button>
                      )}
                      {sub.steps.length > 0 && (
                        <button
                          type="button"
                          className="crv-mini-btn"
                          onClick={() => setExpandedStepsId(isStepsOpen ? null : sub.id)}
                          aria-expanded={isStepsOpen}
                        >
                          <span>{isStepsOpen ? 'Hide steps' : `${sub.steps.length} steps`}</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className="crv-mini-btn"
                      onClick={() => onOpenUrl(sub.targetUrl, sub.targetApp)}
                      title={`Open ${sub.targetUrl} in browser tab`}
                    >
                      <span>Open Tab</span>
                      <ExternalLink size={10} />
                    </button>
                  </div>

                  {/* Expandable Live Step Log */}
                  {isStepsOpen && sub.steps.length > 0 && (
                    <div className="crv-steps-drawer">
                      {sub.steps.map((st) => (
                        <div key={st.id} className="crv-step-row">
                          <span className="crv-step-phase">{st.phase}</span>
                          <span className="crv-step-detail">
                            <strong>{st.action}</strong>
                            {st.mmid ? ` (${st.mmid})` : ''} — {st.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Aggregated Synthesis Card Adapted for Narrow Drawer (Stacked Worker Cards, Zero Cramped Tables) */}
      {agg && (
        <div className="crv-agg-card">
          <p className="clean-assistant-intro">{agg.summary}</p>

          {agg.bullets.length > 0 && (
            <ul className="clean-section-bullets">
              {agg.bullets.map((b, idx) => (
                <li key={idx} className="clean-bullet-item">
                  <span className="clean-bullet-dot">•</span>
                  <span className="clean-bullet-content">{b}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Stacked key-value comparison cards (mobile/drawer-safe) */}
          {agg.table && agg.table.rows.length > 0 && (
            <div className="crv-kv-stack">
              {agg.table.rows.map((row, rIdx) => {
                const [ctxLabel, appLabel, outputText, statusLabel] = row;
                const matchedSub = run.subTasks[rIdx];
                return (
                  <div key={`${ctxLabel}-${rIdx}`} className="crv-kv-card">
                    <div className="crv-kv-header">
                      <span className="crv-kv-app">
                        <code>{ctxLabel}</code> · {appLabel}
                      </span>
                      <span
                        className={`crv-kv-status ${
                          statusLabel === 'Verified' ? 'is-done' : 'is-muted'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="crv-kv-summary">{outputText}</p>
                    {matchedSub?.targetUrl && (
                      <button
                        type="button"
                        className="crv-kv-open-link"
                        onClick={() => onOpenUrl(matchedSub.targetUrl, matchedSub.targetApp)}
                      >
                        <span>Inspect {matchedSub.targetApp}</span>
                        <ExternalLink size={10} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Citations Row */}
          {agg.citations.length > 0 && (
            <div className="crv-citations-row">
              {agg.citations.map((cit, cIdx) => (
                <button
                  key={cIdx}
                  type="button"
                  className="crv-chip-link-btn"
                  onClick={() => onOpenUrl(cit.url, cit.label)}
                  title={cit.url}
                >
                  <Globe size={11} />
                  <span>{cit.label}</span>
                  <ExternalLink size={10} />
                </button>
              ))}
            </div>
          )}

          {/* Aggregation Utility Footer */}
          <div className="crv-agg-footer">
            <button
              type="button"
              className="crv-mini-btn"
              onClick={handleCopyMarkdown}
              title="Copy Markdown synthesis"
            >
              {copiedMarkdown ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedMarkdown ? 'Copied' : 'Copy MD'}</span>
            </button>
            <button
              type="button"
              className="crv-mini-btn"
              onClick={() =>
                triggerMarkdownDownload(
                  `carule-${run.id}.md`,
                  agg.markdown || `# ${run.goal}\n\n${agg.summary}`
                )
              }
              title="Export synthesis as Markdown"
            >
              <Download size={11} />
              <span>Export</span>
            </button>
            <button
              type="button"
              className="crv-mini-btn"
              onClick={onOpenConsole}
              title="Open full table & benchmark timeline in Agent Console"
            >
              <Terminal size={11} />
              <span>Console</span>
            </button>
            <button
              type="button"
              className="crv-mini-btn"
              onClick={onOpenSplitView}
              title="Inspect contexts side-by-side in Split View"
            >
              <Columns2 size={11} />
              <span>Split</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConcurrentRunView;
