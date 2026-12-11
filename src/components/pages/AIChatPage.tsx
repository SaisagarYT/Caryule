import React, { useMemo, useState } from 'react';
import {
  Bot,
  Copy,
  Check,
  Download,
  Clock,
  Layers,
  ShieldCheck,
  Search,
  ExternalLink,
  Pause,
  Play,
  Square,
  Cpu,
  BookOpen,
  Trash2,
  Columns2,
} from 'lucide-react';
import { useBrowserStore } from '../../store/useBrowserStore';
import { useAgentStore } from '../../store/useAgentStore';
import { ModelSelector } from '../common/ModelSelector';
import { SaaSComposer } from '../common/SaaSComposer';
import {
  cancelSubTask,
  executeGoal,
  pauseSubTask,
  resumeSubTask,
} from '../../services/agentApi';
import './AIChatPage.css';

const QUICK_PROMPTS = [
  'Check GitHub issues, scan Gmail deadlines, and update project sheet',
  'Compare Playwright context isolation vs single-tab agents across Wikipedia and GitHub',
  'Update Google Sheets milestone row and submit form',
];

export const AIChatPage: React.FC = () => {
  const { selectedModel, setSelectedModel, openTab, setActivePage } = useBrowserStore();
  const {
    runs,
    activeRunId,
    setActiveRunId,
    knowledgeItems,
    removeKnowledgeItem,
    securityPolicy,
    spaces,
    activeSpaceId,
    executionMode,
  } = useAgentStore();

  const [input, setInput] = useState('');
  const [knowledgeQuery, setKnowledgeQuery] = useState('');
  const [copiedMd, setCopiedMd] = useState(false);

  const activeRun = useMemo(
    () => runs.find((r) => r.id === activeRunId) || runs[0] || null,
    [runs, activeRunId]
  );
  const activeSpace = spaces.find((s) => s.id === activeSpaceId) || spaces[0];

  const filteredKnowledge = useMemo(() => {
    const q = knowledgeQuery.trim().toLowerCase();
    if (!q) return knowledgeItems;
    return knowledgeItems.filter(
      (k) =>
        k.title.toLowerCase().includes(q) ||
        k.summary.toLowerCase().includes(q) ||
        k.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [knowledgeItems, knowledgeQuery]);

  const allAuditSteps = useMemo(() => {
    if (!activeRun) return [];
    return activeRun.subTasks.flatMap((sub) =>
      sub.steps.map((st) => ({
        ...st,
        contextId: sub.contextId,
        subTaskTitle: sub.title,
      }))
    );
  }, [activeRun]);

  const handleSubmit = async (rawGoal: string) => {
    const goal = rawGoal.trim();
    if (!goal) return;
    setInput('');
    await executeGoal(goal, {
      model: selectedModel,
      forceBrowserExecution: true,
      onRunStarted: (run) => {
        setActiveRunId(run.id);
      },
    });
  };

  const handleCopyMarkdown = () => {
    if (!activeRun?.aggregatedResult?.markdown) return;
    navigator.clipboard?.writeText(activeRun.aggregatedResult.markdown);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1600);
  };

  const handleExportMarkdown = () => {
    if (!activeRun) return;
    const content =
      activeRun.aggregatedResult?.markdown ||
      `# ${activeRun.goal}\n\nStatus: ${activeRun.status}\n`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carule-console-${activeRun.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tokenUsed = activeRun?.metrics?.tokenBudgetUsed || 0;
  const tokenLimit = activeRun?.metrics?.tokenBudgetLimit || 16000;
  const tokenPercent = Math.min(100, Math.round((tokenUsed / tokenLimit) * 100));

  return (
    <div className="ai-console-shell">
      {/* Header Bar */}
      <header className="ai-chat-header">
        <div className="flex items-center gap-2 min-w-0">
          <Bot size={16} className="text-[var(--text-2)] shrink-0" />
          <span className="font-semibold text-sm text-[var(--text)]">Supervisor Console</span>
          <span className="ai-chat-status-badge">
            {executionMode === 'live' ? 'Live Port 8000' : 'Concurrent Simulator'}
          </span>
          <span className="ai-console-space-pill">Space: {activeSpace.name}</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ModelSelector variant="pills" value={selectedModel} onChange={setSelectedModel} ariaLabel="Select AI Model" />

          <button
            type="button"
            className="ai-console-action-btn"
            onClick={() => setActivePage('multi-browser')}
          >
            <Columns2 size={13} />
            <span>Open Quad Monitor</span>
          </button>
        </div>
      </header>

      {/* 3-Column Console Body */}
      <div className="ai-console-grid">
        {/* Left Column: Session History & Knowledge Archive */}
        <aside className="ai-console-left" aria-label="Session History and Knowledge Entities">
          <div className="ai-console-panel">
            <div className="ai-console-panel-head">
              <Clock size={14} />
              <span>Session History ({runs.length})</span>
            </div>
            <div className="ai-session-list">
              {runs.map((run) => {
                const isSelected = activeRun?.id === run.id;
                return (
                  <button
                    key={run.id}
                    type="button"
                    className={`ai-session-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setActiveRunId(run.id)}
                  >
                    <div className="ai-session-item-top">
                      <span className="ai-session-status">{run.status}</span>
                      <span className="ai-session-time">{run.createdAt}</span>
                    </div>
                    <div className="ai-session-goal">{run.goal}</div>
                    <div className="ai-session-meta">
                      <span>{run.subTasks.length} ctx</span>
                      {run.metrics && <span>{run.metrics.speedupPercent}% faster</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ai-console-panel ai-knowledge-panel">
            <div className="ai-console-panel-head">
              <BookOpen size={14} />
              <span>Knowledge Entities ({filteredKnowledge.length})</span>
            </div>
            <div className="ai-knowledge-search">
              <Search size={13} className="text-[var(--text-3)] shrink-0" />
              <input
                type="search"
                value={knowledgeQuery}
                onChange={(e) => setKnowledgeQuery(e.target.value)}
                placeholder="Search entities or tags..."
                aria-label="Search knowledge entities"
              />
            </div>
            <div className="ai-knowledge-list">
              {filteredKnowledge.map((item) => (
                <div key={item.id} className="ai-knowledge-card">
                  <div className="ai-knowledge-card-top">
                    <span className="ai-knowledge-title">{item.title}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="ai-icon-mini-btn"
                        title="Open source URL"
                        aria-label={`Open ${item.title}`}
                        onClick={() => {
                          openTab(item.sourceUrl, item.title);
                          setActivePage('single-browser');
                        }}
                      >
                        <ExternalLink size={11} />
                      </button>
                      <button
                        type="button"
                        className="ai-icon-mini-btn"
                        title="Remove entity"
                        aria-label={`Remove ${item.title}`}
                        onClick={() => removeKnowledgeItem(item.id)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                  <p className="ai-knowledge-summary">{item.summary}</p>
                  <div className="ai-knowledge-tags">
                    {item.tags.map((tag) => (
                      <span key={tag} className="ai-tag-chip">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Center Column: Goal Submission, Parallel Lanes & Unified Synthesis */}
        <main className="ai-console-center">
          <SaaSComposer
            compact
            orbSize="sm"
            value={input}
            onChange={(next, el) => {
              setInput(next);
              el.style.height = 'auto';
              el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
            }}
            onSubmit={() => void handleSubmit(input)}
            placeholder="Assign a compound multi-website goal..."
            ariaLabel="Compound goal input"
            submitLabel="Dispatch goal"
            leftTools={
              <ModelSelector value={selectedModel} onChange={setSelectedModel} />
            }
          />

          <div className="ai-chat-quick-prompts ai-console-quick">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                className="saas-chip"
                onClick={() => void handleSubmit(q)}
              >
                {q}
              </button>
            ))}
          </div>

          {activeRun && (
            <div className="ai-console-scroll">
              {/* Parallel Execution Lane Timeline */}
              <section className="ai-lane-card" aria-label="Parallel Execution Lane Timeline">
                <div className="ai-lane-header">
                  <div className="flex items-center gap-2">
                    <Layers size={14} />
                    <h3>Parallel Execution Lane Timeline</h3>
                  </div>
                  {activeRun.metrics && (
                    <span className="ai-lane-savings">
                      Saved {(activeRun.metrics.timeSavedMs / 1000).toFixed(1)}s vs sequential
                    </span>
                  )}
                </div>

                <div className="ai-lanes-list">
                  {activeRun.subTasks.map((sub) => {
                    const isActiveWorker =
                      sub.phase === 'planner' ||
                      sub.phase === 'browser' ||
                      sub.phase === 'critique' ||
                      sub.phase === 'recovery';
                    const isPaused = sub.phase === 'paused';
                    return (
                      <div key={sub.id} className="ai-lane-row">
                        <div className="ai-lane-row-top">
                          <div className="flex items-center gap-2 min-w-0">
                            <code className="ai-lane-ctx">{sub.contextId}</code>
                            <span className="ai-lane-title">{sub.title}</span>
                            <span className="ai-lane-app">{sub.targetApp}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="ai-lane-phase">{sub.phase}</span>
                            {(isActiveWorker || isPaused) && (
                              <>
                                <button
                                  type="button"
                                  className="ai-icon-mini-btn"
                                  aria-label={isPaused ? 'Resume worker' : 'Pause worker'}
                                  onClick={() =>
                                    isPaused
                                      ? resumeSubTask(activeRun.id, sub.id)
                                      : pauseSubTask(activeRun.id, sub.id)
                                  }
                                >
                                  {isPaused ? <Play size={11} /> : <Pause size={11} />}
                                </button>
                                <button
                                  type="button"
                                  className="ai-icon-mini-btn"
                                  aria-label="Cancel worker"
                                  onClick={() => cancelSubTask(activeRun.id, sub.id)}
                                >
                                  <Square size={10} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="ai-lane-bar-track" aria-label={`${sub.title} progress ${sub.progress}%`}>
                          <div
                            className="ai-lane-bar-fill"
                            style={{ width: `${Math.max(4, sub.progress)}%` }}
                          />
                        </div>
                        <div className="ai-lane-action-sub">
                          <span>{sub.currentAction}</span>
                          <span>Seq est: {(sub.sequentialEstimateMs / 1000).toFixed(1)}s</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Unified Aggregated Result */}
              {activeRun.aggregatedResult && (
                <section className="ai-agg-card" aria-label="Aggregated Synthesis">
                  <div className="ai-lane-header">
                    <h3>Unified Synthesis &amp; Comparison</h3>
                    <div className="flex items-center gap-2">
                      <button type="button" className="ai-copy-btn" onClick={handleCopyMarkdown}>
                        {copiedMd ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedMd ? 'Copied MD' : 'Copy MD'}</span>
                      </button>
                      <button type="button" className="ai-copy-btn" onClick={handleExportMarkdown}>
                        <Download size={12} />
                        <span>Export .md</span>
                      </button>
                    </div>
                  </div>

                  <p className="ai-message-text">{activeRun.aggregatedResult.summary}</p>

                  {activeRun.aggregatedResult.bullets.length > 0 && (
                    <ul className="ai-agg-bullets">
                      {activeRun.aggregatedResult.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}

                  {activeRun.aggregatedResult.table && (
                    <div className="ai-agg-table-wrap">
                      <table className="ai-agg-table">
                        <thead>
                          <tr>
                            {activeRun.aggregatedResult.table.columns.map((c) => (
                              <th key={c} scope="col">
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {activeRun.aggregatedResult.table.rows.map((row, idx) => (
                            <tr key={idx}>
                              {row.map((cell, cIdx) => (
                                <td key={cIdx}>{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </main>

        {/* Right Column: Live Audit Log, TokenManager & Security Policy */}
        <aside className="ai-console-right" aria-label="Execution Inspector">
          <div className="ai-console-panel">
            <div className="ai-console-panel-head">
              <Cpu size={14} />
              <span>TokenManager &amp; Benchmarks</span>
            </div>
            <div className="ai-inspector-metrics">
              <div className="ai-meter-row">
                <span>Token Budget</span>
                <span>
                  {tokenUsed.toLocaleString()} / {tokenLimit.toLocaleString()}
                </span>
              </div>
              <div className="ai-lane-bar-track">
                <div className="ai-lane-bar-fill" style={{ width: `${tokenPercent}%` }} />
              </div>

              <div className="ai-stat-grid">
                <div className="ai-stat-box">
                  <span className="ai-stat-label">Concurrent</span>
                  <strong className="ai-stat-val">
                    {activeRun?.metrics ? `${(activeRun.metrics.concurrentDurationMs / 1000).toFixed(1)}s` : '—'}
                  </strong>
                </div>
                <div className="ai-stat-box">
                  <span className="ai-stat-label">Sequential Est.</span>
                  <strong className="ai-stat-val">
                    {activeRun?.metrics ? `${(activeRun.metrics.sequentialEstimateMs / 1000).toFixed(1)}s` : '—'}
                  </strong>
                </div>
                <div className="ai-stat-box">
                  <span className="ai-stat-label">Speedup</span>
                  <strong className="ai-stat-val">
                    {activeRun?.metrics ? `${activeRun.metrics.speedupPercent}%` : '—'}
                  </strong>
                </div>
                <div className="ai-stat-box">
                  <span className="ai-stat-label">Recovered</span>
                  <strong className="ai-stat-val">
                    {activeRun?.metrics ? activeRun.metrics.recoveredSteps : 0}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <div className="ai-console-panel">
            <div className="ai-console-panel-head">
              <ShieldCheck size={14} />
              <span>URL Policy &amp; Guardrails</span>
            </div>
            <div className="ai-policy-rows">
              <div className="ai-policy-row">
                <span>SSRF / Loopback Guard</span>
                <span className="ai-policy-val">
                  {securityPolicy.ssrfGuard ? 'Enforced' : 'Disabled'}
                </span>
              </div>
              <div className="ai-policy-row">
                <span>HITL Gate Mode</span>
                <span className="ai-policy-val">{securityPolicy.hitlMode}</span>
              </div>
              <div className="ai-policy-row">
                <span>Infisical Vault</span>
                <span className="ai-policy-val">
                  {securityPolicy.infisicalConnected ? 'Connected' : 'Offline'}
                </span>
              </div>
            </div>
          </div>

          <div className="ai-console-panel ai-audit-panel">
            <div className="ai-console-panel-head">
              <span>Live TaskStep Audit Log ({allAuditSteps.length})</span>
            </div>
            <div className="ai-audit-list">
              {allAuditSteps.map((st) => (
                <div key={st.id} className="ai-audit-row">
                  <div className="ai-audit-top">
                    <span className="ai-audit-ctx">{st.contextId}</span>
                    <span className="ai-audit-phase">{st.phase}</span>
                    {st.mmid && <code className="ai-audit-mmid">{st.mmid}</code>}
                    <span className="ai-audit-dur">{st.durationMs}ms</span>
                  </div>
                  <div className="ai-audit-action">{st.action}</div>
                  <div className="ai-audit-detail">{st.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default AIChatPage;
