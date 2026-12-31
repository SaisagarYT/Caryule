import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Pencil, Pin, Plus, RotateCw, Search, Trash2, Undo2, X } from '../common/AppPixelIcon';
import type { TaskRun } from '../../types/agent';
import { ConfirmDialog } from '../modals/ConfirmDialog';

interface RunsDrawerProps {
  runs: TaskRun[];
  activeRunId: string | null;
  onSelectRun: (runId: string) => void;
  onNewRun: () => void;
  onRerunGoal: (goal: string) => void;
  onDeleteRun: (run: TaskRun) => void;
  onClearFinished: () => void;
  onTogglePin: (runId: string) => void;
  onRenameRun: (runId: string, title: string) => void;
  onUndoRestore: (runsToRestore: TaskRun[], selectRunId: string | null) => void;
  onCloseDrawer: () => void;
}

type RunFilter = 'all' | 'live' | 'attention' | 'done';

const formatRelativeTime = (startedAt: number): string => {
  const diffSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
};

const isRunActive = (run: TaskRun): boolean =>
  run.status === 'running' || run.status === 'waiting_hitl' || run.status === 'paused';

const runNeedsLook = (run: TaskRun): boolean =>
  run.status === 'waiting_hitl' ||
  run.status === 'paused' ||
  run.subTasks.some((s) => s.phase === 'waiting_hitl' || s.phase === 'paused');

const isToday = (ts: number): boolean => {
  const d = new Date(ts);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};

const getAverageProgress = (run: TaskRun): number => {
  if (run.subTasks.length === 0) return run.status === 'completed' ? 100 : 0;
  const sum = run.subTasks.reduce((acc, s) => acc + s.progress, 0);
  return Math.round(sum / run.subTasks.length);
};

const formatAppSummary = (run: TaskRun): string => {
  const apps = Array.from(new Set(run.subTasks.map((s) => s.targetApp)));
  if (apps.length === 0) return `${run.subTasks.length} worker`;
  if (apps.length <= 3) return apps.join(' · ');
  return `${apps.slice(0, 3).join(' · ')} +${apps.length - 3}`;
};

export const RunsDrawer: React.FC<RunsDrawerProps> = ({
  runs,
  activeRunId,
  onSelectRun,
  onNewRun,
  onRerunGoal,
  onDeleteRun,
  onClearFinished,
  onTogglePin,
  onRenameRun,
  onUndoRestore,
  onCloseDrawer,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<RunFilter>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [undoBanner, setUndoBanner] = useState<{
    label: string;
    snapshot: TaskRun[];
    prevActiveId: string | null;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'single'; run: TaskRun }
    | { kind: 'clear'; count: number }
    | null
  >(null);

  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  useEffect(() => {
    if (!undoBanner) return;
    const timer = window.setTimeout(() => setUndoBanner(null), 5500);
    return () => window.clearTimeout(timer);
  }, [undoBanner]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !renamingId) {
        onCloseDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCloseDrawer, renamingId]);

  const liveRunsCount = useMemo(() => runs.filter(isRunActive).length, [runs]);
  const needsLookCount = useMemo(() => runs.filter(runNeedsLook).length, [runs]);
  const clearableCount = useMemo(
    () => runs.filter((r) => !isRunActive(r) && !r.pinned).length,
    [runs]
  );

  const filterTabs: Array<{ id: RunFilter; label: string; count?: number }> = [
    { id: 'all', label: 'All' },
    { id: 'live', label: 'Active', count: liveRunsCount > 0 ? liveRunsCount : undefined },
    { id: 'attention', label: 'Review', count: needsLookCount > 0 ? needsLookCount : undefined },
    { id: 'done', label: 'Done' },
  ];

  const filteredRuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs.filter((run) => {
      const live = isRunActive(run);
      if (filter === 'live' && !live) return false;
      if (filter === 'attention' && !runNeedsLook(run)) return false;
      if (filter === 'done' && live) return false;
      if (!q) return true;
      const title = (run.customTitle || run.goal).toLowerCase();
      const inApps = run.subTasks.some((s) => s.targetApp.toLowerCase().includes(q));
      return title.includes(q) || run.goal.toLowerCase().includes(q) || inApps;
    });
  }, [runs, query, filter]);

  const groups = useMemo(() => {
    const pinned = filteredRuns.filter((r) => Boolean(r.pinned));
    const active = filteredRuns.filter((r) => !r.pinned && isRunActive(r));
    const today = filteredRuns.filter((r) => !r.pinned && !isRunActive(r) && isToday(r.startedAt));
    const earlier = filteredRuns.filter(
      (r) => !r.pinned && !isRunActive(r) && !isToday(r.startedAt)
    );
    return [
      { id: 'pinned', label: 'Pinned', items: pinned },
      { id: 'active', label: 'Active', items: active },
      { id: 'today', label: 'Today', items: today },
      { id: 'earlier', label: 'Earlier', items: earlier },
    ].filter((g) => g.items.length > 0);
  }, [filteredRuns]);

  const showFilterChrome = runs.length >= 2 || query.length > 0 || filter !== 'all';

  const commitRename = (runId: string) => {
    onRenameRun(runId, renameDraft);
    setRenamingId(null);
  };

  const handleDeleteWithUndo = (run: TaskRun) => {
    setUndoBanner({
      label: `Deleted "${(run.customTitle || run.goal).slice(0, 22)}..."`,
      snapshot: [run],
      prevActiveId: activeRunId,
    });
    onDeleteRun(run);
  };

  const handleClearWithUndo = () => {
    const toClear = runs.filter((r) => !isRunActive(r) && !r.pinned);
    if (toClear.length === 0) return;
    setUndoBanner({
      label: `Cleared ${toClear.length} run${toClear.length === 1 ? '' : 's'}`,
      snapshot: toClear,
      prevActiveId: activeRunId,
    });
    onClearFinished();
  };

  const handleConfirmDelete = () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'single') {
      handleDeleteWithUndo(confirmDelete.run);
    } else {
      handleClearWithUndo();
    }
    setConfirmDelete(null);
  };

  const renderRunRow = (run: TaskRun) => {
    const isCurrent = run.id === activeRunId;
    const live = isRunActive(run);
    const needsApproval = run.status === 'waiting_hitl';
    const progressPct = getAverageProgress(run);
    const title = run.customTitle || run.goal;
    const speedup = run.metrics?.speedupPercent ?? 0;

    const rightMetric = needsApproval
      ? 'Approval'
      : run.status === 'running'
      ? `${progressPct}%`
      : run.status === 'paused'
      ? 'Paused'
      : speedup > 0
      ? `${speedup}% faster`
      : `${run.subTasks.length}w`;

    return (
      <div
        key={run.id}
        className={`ex-run-row ${isCurrent ? 'is-active' : ''} ${live ? 'is-live' : ''} ${
          needsApproval ? 'is-hitl' : ''
        }`}
      >
        {renamingId === run.id ? (
          <form
            className="ex-run-rename-form"
            onSubmit={(e) => {
              e.preventDefault();
              commitRename(run.id);
            }}
          >
            <input
              ref={renameInputRef}
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => commitRename(run.id)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setRenamingId(null);
                }
              }}
              aria-label="Rename run title"
              className="ex-run-rename-input"
            />
          </form>
        ) : (
          <button
            type="button"
            className="ex-run-row-select"
            onClick={() => onSelectRun(run.id)}
            title={run.goal}
          >
            <div className="ex-run-row-top">
              <span className="ex-run-status-dot" aria-hidden="true" />
              <span className="ex-run-row-title">{title}</span>
              {run.pinned && <Pin size={10} className="ex-run-pin-mark" aria-hidden="true" />}
              <span className="ex-run-row-time">{formatRelativeTime(run.startedAt)}</span>
            </div>

            <div className="ex-run-row-sub">
              <span className="ex-run-row-apps">{formatAppSummary(run)}</span>
              <span className="ex-run-row-metric saas-metric-num">{rightMetric}</span>
            </div>
          </button>
        )}

        {renamingId !== run.id && (
          <div className="ex-run-row-actions">
            <button
              type="button"
              className={`ex-run-action-btn ${run.pinned ? 'is-pinned' : ''}`}
              title={run.pinned ? 'Unpin run' : 'Pin run'}
              aria-label={run.pinned ? 'Unpin run' : 'Pin run'}
              onClick={() => onTogglePin(run.id)}
            >
              <Pin size={11} />
            </button>
            <button
              type="button"
              className="ex-run-action-btn"
              title="Rename run"
              aria-label="Rename run"
              onClick={() => {
                setRenamingId(run.id);
                setRenameDraft(title);
              }}
            >
              <Pencil size={11} />
            </button>
            <button
              type="button"
              className="ex-run-action-btn"
              title="Re-run goal"
              aria-label="Re-run goal"
              onClick={() => onRerunGoal(run.goal)}
            >
              <RotateCw size={11} />
            </button>
            <button
              type="button"
              className="ex-run-action-btn is-danger"
              title="Delete run"
              aria-label="Delete run"
              onClick={() => setConfirmDelete({ kind: 'single', run })}
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}

        {live && (
          <span className="ex-run-progress-track" aria-hidden="true">
            <span
              className="ex-run-progress-fill"
              style={{ width: `${Math.max(8, progressPct)}%` }}
            />
          </span>
        )}
      </div>
    );
  };

  return (
    <aside className="ex-runs-drawer" aria-label="Orchestration runs">
      <div className="ex-runs-drawer-head">
        <button type="button" className="ex-new-run-btn" onClick={onNewRun}>
          <Plus size={14} strokeWidth={2.2} />
          <span>New Run</span>
        </button>

        {clearableCount > 0 && (
          <button
            type="button"
            className="ex-clear-history-btn"
            title={`Clear all ${clearableCount} finished unpinned run${clearableCount === 1 ? '' : 's'}`}
            aria-label={`Clear all ${clearableCount} finished runs`}
            onClick={() => setConfirmDelete({ kind: 'clear', count: clearableCount })}
          >
            <Trash2 size={12} />
            <span>Clear all</span>
          </button>
        )}

        <button
          type="button"
          className="ex-icon-btn ex-runs-mobile-close"
          title="Close history"
          aria-label="Close history"
          onClick={onCloseDrawer}
        >
          <X size={13} />
        </button>
      </div>

      {showFilterChrome && (
        <>
          <div className="ex-runs-search-wrap">
            <Search size={13} className="ex-runs-search-icon" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search runs..."
              aria-label="Search runs"
              className="ex-runs-search-input"
            />
            {query && (
              <button
                type="button"
                className="ex-runs-search-clear"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                <X size={11} />
              </button>
            )}
          </div>

          <div
            className="ex-runs-filter-tabs"
            role="group"
            aria-label="Filter run state"
          >
            {filterTabs.map((tab) => {
              const isActive = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`ex-runs-filter-btn ${isActive ? 'is-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => setFilter(tab.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="runs-filter-pill"
                      className="ex-runs-filter-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    />
                  )}
                  <span className="ex-runs-filter-label">
                    {tab.label}
                    {tab.count !== undefined ? ` ${tab.count}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {undoBanner && (
        <div className="ex-runs-undo-bar" role="status">
          <span className="ex-runs-undo-text">{undoBanner.label}</span>
          <button
            type="button"
            className="ex-runs-undo-btn"
            onClick={() => {
              onUndoRestore(undoBanner.snapshot, undoBanner.prevActiveId);
              setUndoBanner(null);
            }}
          >
            <Undo2 size={11} />
            <span>Undo</span>
          </button>
        </div>
      )}

      <div className="ex-runs-list">
        {groups.length === 0 ? (
          <div className="ex-runs-empty">
            {runs.length === 0 ? 'No orchestration runs yet.' : 'No matching runs found.'}
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.id} className="ex-runs-group">
              <div className="ex-runs-group-label">
                <span className="saas-kicker">{group.label}</span>
                <span className="saas-kicker saas-metric-num">{group.items.length}</span>
              </div>
              <div className="ex-runs-group-cards">{group.items.map(renderRunRow)}</div>
            </div>
          ))
        )}
      </div>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={
          confirmDelete?.kind === 'clear'
            ? `Clear ${confirmDelete.count} finished run${confirmDelete.count === 1 ? '' : 's'}?`
            : 'Delete orchestration run?'
        }
        message={
          confirmDelete?.kind === 'clear'
            ? 'All finished, unpinned runs and their local step logs will be removed.'
            : `"${(confirmDelete?.kind === 'single' ? confirmDelete.run.customTitle || confirmDelete.run.goal : '').slice(0, 60)}" will be permanently deleted.`
        }
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </aside>
  );
};

export default RunsDrawer;
