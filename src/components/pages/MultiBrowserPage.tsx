import React, { useMemo, useState } from 'react';
import { ChevronRight, RotateCcw, X } from 'lucide-react';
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
import { WatchChatPane } from '../canvas/WatchChatPane';
import type { SubTask } from '../../types/agent';
import '../canvas/OrchestrationCanvas.css';

export const MultiBrowserPage: React.FC = () => {
  const { openTab, setActivePage, selectedModel } = useBrowserStore();
  const { runs, activeRunId, setActiveRunId, spaces, activeSpaceId } = useAgentStore();

  const activeRun = useMemo(
    () => (activeRunId ? runs.find((r) => r.id === activeRunId) || null : null),
    [runs, activeRunId]
  );
  const activeSpace = spaces.find((s) => s.id === activeSpaceId) || spaces[0];

  const [watchingSubTaskId, setWatchingSubTaskId] = useState<string | null>(null);
  const [inspectTarget, setInspectTarget] = useState<{
    subTaskId: string;
    section: NodeMenuSection;
  } | null>(null);

  const watchingSubTask = useMemo(
    () => activeRun?.subTasks.find((s) => s.id === watchingSubTaskId) || null,
    [activeRun, watchingSubTaskId]
  );

  const inspectedSubTask = useMemo(
    () => (inspectTarget ? activeRun?.subTasks.find((s) => s.id === inspectTarget.subTaskId) || null : null),
    [activeRun, inspectTarget]
  );

  const handleDispatchGoal = async (goalText: string) => {
    setWatchingSubTaskId(null);
    setInspectTarget(null);
    await executeGoal(goalText, {
      model: selectedModel,
      forceBrowserExecution: true,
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

  return (
    <div className="ex-screen-shell">
      {/* Minimal Breadcrumb Header Chrome */}
      <header className="ex-topbar">
        <nav className="ex-topbar-left" aria-label="Breadcrumb">
          <span className="ex-topbar-crumb">Orchestrator</span>
          <ChevronRight size={13} className="text-[var(--text-3)]" aria-hidden="true" />
          <span className="ex-topbar-title">{topologyLabel}</span>
        </nav>

        <div className="ex-topbar-right">
          {!activeRun && runs.length > 0 && (
            <button
              type="button"
              className="ex-ghost-btn"
              onClick={() => setActiveRunId(runs[0].id)}
            >
              <RotateCcw size={12} />
              <span>Last Run</span>
            </button>
          )}
          {activeRun && (
            <button
              type="button"
              className="ex-ghost-btn"
              onClick={() => {
                setActiveRunId(null);
                setWatchingSubTaskId(null);
                setInspectTarget(null);
              }}
            >
              <RotateCcw size={12} />
              <span>Clear</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      <div className={`ex-workspace-body ${watchingSubTask ? 'has-watch' : ''}`}>
        {watchingSubTask && activeRun ? (
          <>
            <WatchChatPane
              run={activeRun}
              subTask={watchingSubTask}
              onBackToCanvas={() => setWatchingSubTaskId(null)}
              onOpenInMainTab={handleOpenInMainTab}
            />
            <BrowserWatchPanel
              subTask={watchingSubTask}
              onClose={() => setWatchingSubTaskId(null)}
              onOpenInMainTab={handleOpenInMainTab}
            />
          </>
        ) : (
          <div className="ex-left-column">
            <div className={`ex-flow-scroll ${!activeRun ? 'is-standby' : ''}`}>
              {!activeRun ? (
                <div className="ex-standby-stage">
                  <div className="ex-standby-hero">
                    <div className="ex-standby-emblem" aria-hidden="true">
                      <CaruleMark size={44} />
                    </div>
                    <h1 className="ex-standby-heading">What should Carule orchestrate?</h1>
                  </div>
                  <div className="ex-standby-dock-slot">
                    <AntigravityPromptBar
                      onSubmitGoal={(goal) => void handleDispatchGoal(goal)}
                    />
                  </div>
                </div>
              ) : (
                <>
                  {activeRun.subTasks.length > 1 && (
                    <>
                      <div className="saas-tray ex-orchestrator-tray">
                        <div className="saas-tray-header">
                          <span className="saas-kicker saas-metric-num">
                            Orchestrator Agent · {activeSpace.name} · {activeRun.subTasks.length} workers
                          </span>
                        </div>
                        <div className="saas-tray-card ex-orchestrator-goal-card">
                          <div className="ex-orchestrator-goal" title={activeRun.goal}>
                            {activeRun.goal}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`ex-flow-connector is-fanout ${
                          activeRun.subTasks.length === 2
                            ? 'cols-2'
                            : activeRun.subTasks.length === 3
                            ? 'cols-3'
                            : 'cols-4'
                        }`}
                        aria-hidden="true"
                      >
                        <span className="ex-flow-stem" />
                        <div className="ex-flow-arms">
                          {activeRun.subTasks.length % 2 === 1 && <span className="ex-flow-center-arm" />}
                        </div>
                      </div>
                    </>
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

                  <div
                    className={`ex-flow-connector is-merge ${
                      activeRun.subTasks.length <= 1
                        ? 'cols-1'
                        : activeRun.subTasks.length === 2
                        ? 'cols-2'
                        : activeRun.subTasks.length === 3
                        ? 'cols-3'
                        : 'cols-4'
                    }`}
                    aria-hidden="true"
                  >
                    {activeRun.subTasks.length > 1 && (
                      <div className="ex-flow-arms">
                        {activeRun.subTasks.length % 2 === 1 && <span className="ex-flow-center-arm" />}
                      </div>
                    )}
                    <span className="ex-flow-stem" />
                  </div>

                  <EndSummaryCard run={activeRun} />
                </>
              )}
            </div>

            {activeRun && (
              <div className="ex-active-dock-wrap">
                <AntigravityPromptBar
                  compact
                  onSubmitGoal={(goal) => void handleDispatchGoal(goal)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Node Menu Inspector Drawer */}
      {inspectTarget && inspectedSubTask && (
        <section className="ex-inspector-drawer" aria-label="Agent Node Details">
          <div className="ex-inspector-head">
            <span className="text-xs font-semibold text-[var(--text)]">
              {inspectedSubTask.contextId} · {inspectedSubTask.targetApp} —{' '}
              {inspectTarget.section === 'plan'
                ? 'Plan of action'
                : inspectTarget.section === 'tokens'
                ? 'Tokens used'
                : inspectTarget.section === 'recording'
                ? 'Recording'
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

            {(inspectTarget.section === 'recording' || inspectTarget.section === 'logs') && (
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
