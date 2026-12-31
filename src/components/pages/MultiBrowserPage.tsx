import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Check, ChevronDown, ChevronRight, PanelRight, X } from '../common/AppPixelIcon';
import { CaruleMark } from '../common/CaruleMark';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import {
  cancelSubTask,
  executeGoal,
  pauseSubTask,
  resumeSubTask,
  retrySubTask,
} from '../../services/agentApi';
import { AgentCard, type NodeMenuSection } from '../canvas/AgentCard';
import { BrowserWatchPanel } from '../canvas/BrowserWatchPanel';
import { EndSummaryCard } from '../canvas/EndSummaryCard';
import { AntigravityPromptBar } from '../canvas/AntigravityPromptBar';
import { OrchestrationFlowLines } from '../canvas/OrchestrationFlowLines';
import { RunsDrawer } from '../canvas/RunsDrawer';
import type { SubTask, TaskRun } from '../../types/agent';
import '../canvas/OrchestrationCanvas.css';

export const MultiBrowserPage: React.FC = () => {
  const { openTab, setActivePage, selectedModel } = useBrowserStore();
  const {
    runs,
    activeRunId,
    setActiveRunId,
    removeRun,
    restoreRuns,
    togglePinRun,
    renameRun,
    clearCompletedRuns,
    spaces,
    activeSpaceId,
  } = useAgentStore();

  const activeRun = useMemo(
    () => (activeRunId ? runs.find((r) => r.id === activeRunId) || null : null),
    [runs, activeRunId]
  );
  const activeSpace = spaces.find((s) => s.id === activeSpaceId) || spaces[0];

  const [watchingSubTaskId, setWatchingSubTaskId] = useState<string | null>(null);
  const [workerMenuOpen, setWorkerMenuOpen] = useState(false);
  const [runsDrawerOpen, setRunsDrawerOpen] = useState(false);
  const [inspectTarget, setInspectTarget] = useState<{
    subTaskId: string;
    section: NodeMenuSection;
  } | null>(null);
  const [replayStepIndex, setReplayStepIndex] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const orchestratorRef = useRef<HTMLDivElement | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const workerMenuRef = useRef<HTMLDivElement | null>(null);

  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);

  useEffect(() => {
    if (!isElectron || watchingSubTaskId) return;
    window.electronAPI?.hideWebview();
  }, [isElectron, watchingSubTaskId]);

  useEffect(() => {
    if (!workerMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (workerMenuRef.current && !workerMenuRef.current.contains(e.target as Node)) {
        setWorkerMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWorkerMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [workerMenuOpen]);

  const watchingSubTask = useMemo(
    () => activeRun?.subTasks.find((s) => s.id === watchingSubTaskId) || null,
    [activeRun, watchingSubTaskId]
  );

  const inspectedSubTask = useMemo(
    () => (inspectTarget ? activeRun?.subTasks.find((s) => s.id === inspectTarget.subTaskId) || null : null),
    [activeRun, inspectTarget]
  );

  const [brainTick, setBrainTick] = useState(0);
  useEffect(() => {
    if (!activeRun || activeRun.status !== 'running') return;
    const id = window.setInterval(() => setBrainTick((t) => t + 1), 2500);
    return () => window.clearInterval(id);
  }, [activeRun?.id, activeRun?.status]);

  const brainMonitorText = useMemo(() => {
    if (!activeRun) return '';
    const subs = activeRun.subTasks;
    if (subs.length === 0) {
      return activeRun.status === 'running'
        ? 'Planning execution…'
        : activeRun.intentReason;
    }
    const waitingHitl = subs.filter((s) => s.phase === 'waiting_hitl');
    const paused = subs.filter((s) => s.phase === 'paused');
    const done = subs.filter((s) => s.phase === 'completed');
    const active = subs.filter(
      (s) => s.phase === 'planner' || s.phase === 'browser' || s.phase === 'critique' || s.phase === 'recovery'
    );
    const queuedStage2 = subs.filter(
      (s) => (s.stage || 1) > 1 && s.phase !== 'completed' && s.progress === 0
    );

    if (waitingHitl.length > 0) {
      return `Awaiting approval on ${waitingHitl.map((s) => s.contextId).join(', ')}`;
    }
    if (paused.length > 0 && active.length === 0) {
      return `${paused.length} worker${paused.length === 1 ? '' : 's'} paused for takeover`;
    }
    if (activeRun.status === 'running' && active.length > 0) {
      const ticker = active
        .map((s) => `${s.contextId} ${s.progress}%`)
        .join(' · ');
      const handoffNote = queuedStage2.length > 0 ? ' · Stage 2 queued' : '';
      return `Supervising ${active.length}/${subs.length} · ${ticker}${handoffNote}`;
    }
    if (done.length === subs.length) {
      return `Verified ${done.length}/${subs.length} worker${subs.length === 1 ? '' : 's'} · Complete`;
    }
    return activeRun.orchestratorThought || activeRun.intentReason;
  }, [activeRun, brainTick]);

  useEffect(() => {
    if (inspectedSubTask && inspectTarget?.section === 'recording') {
      setReplayStepIndex(Math.max(0, inspectedSubTask.steps.length - 1));
    }
  }, [inspectTarget?.subTaskId, inspectTarget?.section, inspectedSubTask?.steps.length]);

  const handleDispatchGoal = async (goalText: string) => {
    setWatchingSubTaskId(null);
    setInspectTarget(null);
    const shouldAppendToActive = Boolean(activeRun && activeRun.status === 'running');
    await executeGoal(goalText, {
      model: selectedModel,
      forceBrowserExecution: true,
      appendToRunId: shouldAppendToActive ? activeRun!.id : undefined,
      onRunStarted: (run) => {
        setActiveRunId(run.id);
      },
    });
  };

  const handleToggleWatch = (subTaskId: string) => {
    setInspectTarget(null);
    setWatchingSubTaskId((prev) => (prev === subTaskId ? null : subTaskId));
  };

  const handleToggleStartStop = (subTask: SubTask) => {
    if (!activeRun) return;
    if (
      subTask.phase === 'planner' ||
      subTask.phase === 'browser' ||
      subTask.phase === 'critique' ||
      subTask.phase === 'recovery'
    ) {
      pauseSubTask(activeRun.id, subTask.id);
    } else if (subTask.phase === 'paused') {
      resumeSubTask(activeRun.id, subTask.id);
    } else if (subTask.phase === 'completed' || subTask.phase === 'cancelled' || subTask.phase === 'failed') {
      retrySubTask(activeRun.id, subTask.id);
    } else if (subTask.phase === 'waiting_hitl') {
      cancelSubTask(activeRun.id, subTask.id);
    }
  };

  const handleOpenInMainTab = (url: string, title: string) => {
    openTab(url, title);
    setActivePage('single-browser');
  };

  const topologyLabel = activeRun
    ? activeRun.topology === 'coordinated'
      ? 'Coordinated'
      : activeRun.subTasks.length > 1
      ? 'Parallel'
      : 'Single'
    : 'Standby';

  const watchStatus = watchingSubTask
    ? watchingSubTask.phase === 'completed'
      ? { label: 'Done', tone: 'done' }
      : watchingSubTask.phase === 'paused'
      ? { label: 'Paused', tone: 'paused' }
      : watchingSubTask.phase === 'waiting_hitl'
      ? { label: 'Needs approval', tone: 'waiting' }
      : watchingSubTask.phase === 'failed' || watchingSubTask.phase === 'cancelled'
      ? { label: 'Stopped', tone: 'failed' }
      : { label: 'Running', tone: 'processing' }
    : null;

  return (
    <div className="ex-screen-shell">
      {/* Minimal Unified Breadcrumb Header Chrome */}
      <header className="ex-topbar">
        <nav className="ex-topbar-left" aria-label="Breadcrumb">
          {watchingSubTask && activeRun && (
            <>
              <button
                type="button"
                className="ex-watch-back-crumb"
                onClick={() => setWatchingSubTaskId(null)}
                aria-label="Back to orchestrator canvas"
              >
                <ArrowLeft size={13} />
                <span>Back</span>
              </button>
              <span className="ex-topbar-divider" aria-hidden="true" />
            </>
          )}
          {activeRun || watchingSubTask ? (
            <button
              type="button"
              className="ex-topbar-crumb is-link"
              onClick={() => {
                if (watchingSubTask) {
                  setWatchingSubTaskId(null);
                  setWorkerMenuOpen(false);
                } else {
                  setActiveRunId(null);
                  setInspectTarget(null);
                }
              }}
            >
              Orchestrator
            </button>
          ) : (
            <span className="ex-topbar-crumb">Orchestrator</span>
          )}
          <ChevronRight size={13} className="text-[var(--text-3)]" aria-hidden="true" />
          {activeRun ? (
            <>
              {watchingSubTask ? (
                <button
                  type="button"
                  className="ex-topbar-crumb is-link ex-topbar-run-title"
                  title={activeRun.customTitle || activeRun.goal}
                  onClick={() => {
                    setWatchingSubTaskId(null);
                    setWorkerMenuOpen(false);
                  }}
                >
                  {activeRun.customTitle || activeRun.goal}
                </button>
              ) : (
                <span
                  className="ex-topbar-title ex-topbar-run-title"
                  aria-current="page"
                  title={activeRun.customTitle || activeRun.goal}
                >
                  {activeRun.customTitle || activeRun.goal}
                </span>
              )}
              <span className="ex-topbar-mode-tag">{topologyLabel}</span>
            </>
          ) : (
            <span className="ex-topbar-title" aria-current="page">
              {topologyLabel}
            </span>
          )}
          {watchingSubTask && activeRun && (
            <>
              <ChevronRight size={13} className="text-[var(--text-3)]" aria-hidden="true" />
              <div className="ex-worker-switcher" ref={workerMenuRef}>
                <button
                  type="button"
                  className={`ex-topbar-title is-switcher ${
                    activeRun.subTasks.length > 1 ? 'has-menu' : ''
                  }`}
                  disabled={activeRun.subTasks.length <= 1}
                  aria-haspopup={activeRun.subTasks.length > 1 ? 'menu' : undefined}
                  aria-expanded={activeRun.subTasks.length > 1 ? workerMenuOpen : undefined}
                  onClick={() => setWorkerMenuOpen((v) => !v)}
                >
                  <span>
                    {watchingSubTask.contextId} · {watchingSubTask.targetApp}
                  </span>
                  {activeRun.subTasks.length > 1 && <ChevronDown size={12} aria-hidden="true" />}
                </button>

                {workerMenuOpen && activeRun.subTasks.length > 1 && (
                  <div className="ex-worker-switcher-menu" role="menu" aria-label="Switch worker browser">
                    {activeRun.subTasks.map((sub) => {
                      const active = sub.id === watchingSubTask.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`ex-worker-switcher-item ${active ? 'is-active' : ''}`}
                          onClick={() => {
                            setWatchingSubTaskId(sub.id);
                            setWorkerMenuOpen(false);
                          }}
                        >
                          <span className="ex-ctx-tag">{sub.contextId}</span>
                          <span className="ex-worker-switcher-app">{sub.targetApp}</span>
                          {active && <Check size={12} className="shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </nav>

        <div className="ex-topbar-right">
          {watchingSubTask && watchStatus ? (
            <span className={`ex-worker-status tone-${watchStatus.tone}`}>
              <span className="ex-worker-status-dot" aria-hidden="true" />
              <span>{watchStatus.label}</span>
            </span>
          ) : (
            <button
              type="button"
              className={`ex-icon-btn ex-runs-toggle-btn ${runsDrawerOpen ? 'is-open' : ''}`}
              aria-label="Toggle runs drawer"
              aria-expanded={runsDrawerOpen}
              title="Orchestration runs"
              onClick={() => setRunsDrawerOpen((v) => !v)}
            >
              <PanelRight size={14} />
              {runs.some((r) => r.status === 'running') && !runsDrawerOpen && (
                <span className="ex-runs-toggle-dot" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      <div className={`ex-workspace-body ${watchingSubTask ? 'has-watch' : ''}`}>
        <div
          className={`ex-left-column ${watchingSubTask ? 'is-watch-underlay' : ''}`}
          aria-hidden={Boolean(watchingSubTask)}
        >
          <div className={`ex-flow-scroll ${!activeRun ? 'is-standby' : ''}`}>
              {!activeRun ? (
                <div className="ex-standby-stage">
                  <div className="ex-standby-hero">
                    <div className="ex-standby-emblem" aria-hidden="true">
                      <CaruleMark size={44} />
                    </div>
                    <h1 className="ex-standby-heading">What should Caryule orchestrate?</h1>
                  </div>
                  <div className="ex-standby-dock-slot">
                    <AntigravityPromptBar
                      autoFocus
                      onSubmitGoal={(goal) => void handleDispatchGoal(goal)}
                    />
                  </div>
                </div>
              ) : (
                <div className="ex-flow-stage" ref={stageRef}>
                  {(activeRun.subTasks.length === 0 ||
                    activeRun.subTasks.some((s) => (s.stage || 1) > 1)) && (
                    <div className="saas-tray ex-orchestrator-tray" ref={orchestratorRef}>
                      <div className="saas-tray-header">
                        <span className="saas-kicker saas-metric-num ex-orchestrator-kicker">
                          <span>Orchestrator ·</span>
                          <span className="ex-space-name" title={activeSpace.name}>
                            {activeSpace.name}
                          </span>
                          <span>
                            ·{' '}
                            {activeRun.subTasks.length === 0
                              ? activeRun.status === 'running'
                                ? 'Thinking...'
                                : 'Direct'
                              : `${activeRun.subTasks.length} workers`}
                          </span>
                        </span>
                      </div>
                      <div className="saas-tray-card ex-orchestrator-goal-card">
                        <div
                          className="ex-orchestrator-goal"
                          title={
                            activeRun.customTitle ||
                            (activeRun.status === 'running' && activeRun.subTasks.length === 0
                              ? 'Orchestrator is thinking...'
                              : activeRun.goal)
                          }
                        >
                          {activeRun.customTitle ||
                            (activeRun.status === 'running' && activeRun.subTasks.length === 0
                              ? 'Orchestrator is thinking...'
                              : activeRun.goal)}
                        </div>
                        <div className="ex-orchestrator-thinking">
                          {activeRun.status === 'running' && (
                            <span className="ex-thinking-dot" aria-hidden="true" />
                          )}
                          <span
                            className={activeRun.status === 'running' ? 'ex-shimmer-text' : ''}
                            title={brainMonitorText}
                          >
                            {brainMonitorText}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="ex-cards-grid">
                    {activeRun.subTasks.map((sub) => (
                      <AgentCard
                        key={sub.id}
                        subTask={sub}
                        isWatching={false}
                        onWatch={handleToggleWatch}
                        onToggleStartStop={handleToggleStartStop}
                        onInspectSection={(subTaskId, section) =>
                          setInspectTarget((prev) =>
                            prev && prev.subTaskId === subTaskId && prev.section === section
                              ? null
                              : { subTaskId, section }
                          )
                        }
                      />
                    ))}
                  </div>

                  <div className="ex-summary-slot" ref={summaryRef}>
                    <EndSummaryCard run={activeRun} />
                  </div>

                  <OrchestrationFlowLines
                    stageRef={stageRef}
                    orchestratorRef={orchestratorRef}
                    summaryRef={summaryRef}
                    subTasks={activeRun.subTasks}
                    isRunCompleted={Boolean(activeRun.aggregatedResult)}
                  />
                </div>
              )}
            </div>

            {activeRun && (
              <div className="ex-active-dock-wrap">
                <AntigravityPromptBar
                  compact
                  autoFocus
                  onSubmitGoal={(goal) => void handleDispatchGoal(goal)}
                />
              </div>
            )}
          </div>

        <AnimatePresence mode="wait">
          {watchingSubTask && activeRun && (
            <motion.div
              key={`watch-overlay-${watchingSubTask.id}`}
              className="ex-watch-overlay"
              initial={{ opacity: 0, scale: 0.96, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            >
              <BrowserWatchPanel
                subTask={watchingSubTask}
                onOpenInMainTab={handleOpenInMainTab}
                onTakeOver={() => pauseSubTask(activeRun.id, watchingSubTask.id)}
                onResumeAgent={() => resumeSubTask(activeRun.id, watchingSubTask.id)}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {!watchingSubTask && runsDrawerOpen && (
            <motion.div
              key="runs-drawer-shell"
              className="ex-runs-drawer-shell"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 306, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            >
              <motion.div
                className="ex-runs-drawer-slide"
                initial={{ x: 24, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 24, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                <RunsDrawer
                  runs={runs.filter((r) => r.subTasks.length > 0)}
                  activeRunId={activeRunId}
                  onSelectRun={(runId) => {
                    setActiveRunId(runId);
                    setWatchingSubTaskId(null);
                    setInspectTarget(null);
                  }}
                  onNewRun={() => {
                    setActiveRunId(null);
                    setWatchingSubTaskId(null);
                    setInspectTarget(null);
                  }}
                  onRerunGoal={(goal) => {
                    setWatchingSubTaskId(null);
                    setInspectTarget(null);
                    void executeGoal(goal, {
                      model: selectedModel,
                      forceBrowserExecution: true,
                      onRunStarted: (run) => setActiveRunId(run.id),
                    });
                  }}
                  onDeleteRun={(run: TaskRun) => {
                    run.subTasks.forEach((s) => cancelSubTask(run.id, s.id));
                    if (watchingSubTaskId && run.subTasks.some((s) => s.id === watchingSubTaskId)) {
                      setWatchingSubTaskId(null);
                    }
                    removeRun(run.id);
                  }}
                  onClearFinished={clearCompletedRuns}
                  onTogglePin={togglePinRun}
                  onRenameRun={renameRun}
                  onUndoRestore={restoreRuns}
                  onCloseDrawer={() => setRunsDrawerOpen(false)}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Node Menu Inspector Drawer */}
      {inspectTarget && inspectedSubTask && (
        <section
          className={`ex-inspector-drawer ${
            inspectTarget.section === 'recording' ? 'is-recording' : ''
          }`}
          aria-label="Agent Node Details"
        >
          <div className="ex-inspector-head">
            <span className="text-xs font-semibold text-[var(--text)]">
              {inspectedSubTask.contextId} · {inspectedSubTask.targetApp} —{' '}
              {inspectTarget.section === 'plan'
                ? 'Plan of action'
                : inspectTarget.section === 'tokens'
                ? 'Tokens used'
                : inspectTarget.section === 'recording'
                ? 'Visual Replay'
                : 'Logs'}
            </span>
            <button
              type="button"
              className="ex-icon-btn"
              aria-label="Close details"
              onClick={() => setInspectTarget(null)}
            >
              <X size={13} />
            </button>
          </div>

          <div className="ex-inspector-body">
            {inspectTarget.section === 'plan' && (
              <div className="ex-inspector-list">
                <div>
                  <strong>Stage {inspectedSubTask.stage || 1}:</strong> {inspectedSubTask.title}
                </div>
                <div>Target: {inspectedSubTask.targetUrl}</div>
                {inspectedSubTask.handoffFrom && inspectedSubTask.handoffFrom.length > 0 && (
                  <div>Depends on handoff from: {inspectedSubTask.handoffFrom.join(', ')}</div>
                )}
              </div>
            )}

            {inspectTarget.section === 'tokens' && (
              <div className="ex-inspector-list">
                <div>
                  Estimated Worker Tokens:{' '}
                  <strong>{650 + inspectedSubTask.steps.length * 240} tokens</strong>
                </div>
                <div>
                  Sequential Estimate:{' '}
                  <strong>{(inspectedSubTask.sequentialEstimateMs / 1000).toFixed(1)}s</strong>
                </div>
              </div>
            )}

            {inspectTarget.section === 'recording' && (
              inspectedSubTask.steps.length === 0 ? (
                <span>No steps recorded yet.</span>
              ) : (
                (() => {
                  const safeIdx = Math.min(replayStepIndex, inspectedSubTask.steps.length - 1);
                  const activeStep = inspectedSubTask.steps[safeIdx];
                  return (
                    <div className="ex-replay-grid">
                      {/* Left Column: Visual Frame & Step Scrubber */}
                      <div className="ex-replay-stage">
                        <div className="ex-replay-viewport">
                          {inspectedSubTask.frameDataUrl ? (
                            <img
                              src={inspectedSubTask.frameDataUrl}
                              alt={`${inspectedSubTask.targetApp} captured view`}
                              className="ex-replay-img"
                            />
                          ) : (
                            <div className="ex-replay-placeholder">
                              <span className="ex-ctx-tag">{inspectedSubTask.contextId}</span>
                              <span className="ex-replay-url" title={activeStep.url || inspectedSubTask.targetUrl}>
                                {activeStep.url || inspectedSubTask.targetUrl}
                              </span>
                            </div>
                          )}
                          <span className="ex-replay-step-badge saas-metric-num">
                            Step {safeIdx + 1} / {inspectedSubTask.steps.length}
                          </span>
                        </div>

                        <div className="ex-replay-controls">
                          <button
                            type="button"
                            className="ex-ghost-btn"
                            disabled={safeIdx <= 0}
                            onClick={() => setReplayStepIndex((i) => Math.max(0, i - 1))}
                          >
                            Prev
                          </button>
                          <span className="ex-replay-active-label" title={activeStep.humanCaption || activeStep.action}>
                            {activeStep.humanCaption || activeStep.action}
                          </span>
                          <button
                            type="button"
                            className="ex-ghost-btn"
                            disabled={safeIdx >= inspectedSubTask.steps.length - 1}
                            onClick={() =>
                              setReplayStepIndex((i) =>
                                Math.min(inspectedSubTask.steps.length - 1, i + 1)
                              )
                            }
                          >
                            Next
                          </button>
                        </div>
                      </div>

                      {/* Right Column: "What happened" + Collapsible Technical Details */}
                      <div className="ex-replay-feed">
                        <div className="ex-replay-feed-title saas-kicker">What happened</div>
                        <div className="ex-replay-timeline">
                          {inspectedSubTask.steps.map((st, idx) => (
                            <button
                              key={st.id}
                              type="button"
                              className={`ex-replay-step-btn ${idx === safeIdx ? 'is-active' : ''}`}
                              onClick={() => setReplayStepIndex(idx)}
                            >
                              <span className="ex-replay-step-num saas-metric-num">{idx + 1}</span>
                              <span className="ex-replay-step-copy">
                                {st.humanCaption || st.action}
                              </span>
                              <span className="ex-replay-step-dur saas-metric-num">
                                {st.durationMs}ms
                              </span>
                            </button>
                          ))}
                        </div>

                        <details className="ex-replay-tech">
                          <summary>Technical DOM details</summary>
                          <div className="ex-replay-tech-body">
                            <div>
                              <span>Phase / Tool:</span>{' '}
                              <code>
                                {activeStep.phase} · {activeStep.toolName}
                              </code>
                            </div>
                            {activeStep.mmid && (
                              <div>
                                <span>Target mmid:</span>{' '}
                                <code className="ex-mini-mmid">{activeStep.mmid}</code>
                              </div>
                            )}
                            <div>
                              <span>Detail:</span> {activeStep.detail}
                            </div>
                          </div>
                        </details>
                      </div>
                    </div>
                  );
                })()
              )
            )}

            {inspectTarget.section === 'logs' && (
              <div className="ex-inspector-list">
                {inspectedSubTask.steps.length === 0 ? (
                  <span>No steps recorded yet.</span>
                ) : (
                  inspectedSubTask.steps.map((st) => (
                    <div key={st.id} className="ex-inspector-row">
                      <span className="ex-inspector-phase">[{st.phase}]</span>
                      <span className="flex-1 text-[var(--text)]">{st.action}</span>
                      {st.mmid && <code className="ex-mini-mmid">{st.mmid}</code>}
                      <span className="text-[var(--text-3)]">{st.durationMs}ms</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

export default MultiBrowserPage;
